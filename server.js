const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const auth = require('./auth');

// ---------------------------------------------------------------------------
// Configuração e pastas
// ---------------------------------------------------------------------------

const PORT = process.env.PORT || 3000;

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PDF_DIR = path.join(DATA_DIR, 'pdfs');          // PDFs enviados
const ANNOTATIONS_DIR = path.join(DATA_DIR, 'ann');   // anotações (.json) por PDF
const TRASH_DIR = path.join(DATA_DIR, 'trash');       // arquivos removidos

[PDF_DIR, ANNOTATIONS_DIR, TRASH_DIR].forEach(dir => fs.mkdirSync(dir, { recursive: true }));

const SAVE_DEBOUNCE_MS = 400;
const MAX_UPLOAD_SIZE = '500mb';
const RECENT_STROKES_TO_SCAN = 50;

const app = express();
const server = http.createServer(app);
// Só aceita WebSocket de quem está logado e vem do próprio site
const wss = new WebSocketServer({
  server,
  verifyClient: ({ req }) => auth.isAuthed(req) && auth.isSameOrigin(req),
});

// ---------------------------------------------------------------------------
// Helpers de arquivos
// ---------------------------------------------------------------------------

/** Normaliza um nome de arquivo: remove caminhos, caracteres perigosos e garante ".pdf". */
function sanitizeFileName(rawName) {
  let name = path.basename(String(rawName || ''))
    .replace(/[^\p{L}\p{N} ._()-]/gu, '_')
    .trim();

  if (!name || name.startsWith('.')) name = 'sem-nome';
  return /\.pdf$/i.test(name) ? name : name + '.pdf';
}

const pdfPath = name => path.join(PDF_DIR, name);
const annotationsPath = name => path.join(ANNOTATIONS_DIR, name + '.json');
const pdfExists = name => fs.existsSync(pdfPath(name));

function listPdfs() {
  return fs.readdirSync(PDF_DIR)
    .filter(file => /\.pdf$/i.test(file))
    .map(file => {
      const stats = fs.statSync(pdfPath(file));
      return { name: file, size: stats.size, mtime: stats.mtimeMs };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Gera um nome livre: "arquivo.pdf" -> "arquivo (2).pdf" -> "arquivo (3).pdf"... */
function uniqueFileName(name) {
  const base = name.slice(0, -4);
  let counter = 1;
  while (pdfExists(name)) {
    counter++;
    name = `${base} (${counter}).pdf`;
  }
  return name;
}

// ---------------------------------------------------------------------------
// Anotações: cache em memória + gravação com debounce
// ---------------------------------------------------------------------------

const annotationsCache = {};   // { [pdfName]: { [page]: Stroke[] } }
const saveTimers = {};         // { [pdfName]: Timeout }

function loadAnnotations(pdfName) {
  if (!annotationsCache[pdfName]) {
    try {
      annotationsCache[pdfName] = JSON.parse(fs.readFileSync(annotationsPath(pdfName)));
    } catch {
      annotationsCache[pdfName] = {};
    }
  }
  return annotationsCache[pdfName];
}

/** Agenda a gravação em disco, agrupando várias alterações seguidas. */
function scheduleSave(pdfName) {
  clearTimeout(saveTimers[pdfName]);
  saveTimers[pdfName] = setTimeout(() => {
    fs.writeFile(annotationsPath(pdfName), JSON.stringify(annotationsCache[pdfName]), () => {});
  }, SAVE_DEBOUNCE_MS);
}

function dropAnnotationsFromMemory(pdfName) {
  delete annotationsCache[pdfName];
  clearTimeout(saveTimers[pdfName]);
}

// ---------------------------------------------------------------------------
// WebSocket: broadcast
// ---------------------------------------------------------------------------

/** Envia a mensagem a todos os clientes conectados (exceto, opcionalmente, um). */
function broadcast(message, except) {
  const payload = JSON.stringify(message);
  wss.clients.forEach(client => {
    if (client !== except && client.readyState === 1) client.send(payload);
  });
}

// ---------------------------------------------------------------------------
// Arquivos estáticos
// ---------------------------------------------------------------------------

app.set('trust proxy', 1); // atrás do proxy do Railway (HTTPS e IP real do visitante)

// Público: o app React (não contém segredos) e as rotas de login
app.use(express.static(path.join(__dirname, 'dist')));   // build do React (npm run build)
app.use('/api', auth.router);

// Daqui para baixo, só com login
app.use(['/api', '/pdf'], auth.requireAuth);
app.use('/pdf', express.static(PDF_DIR));

// ---------------------------------------------------------------------------
// API REST
// ---------------------------------------------------------------------------

app.get('/api/files', (req, res) => {
  res.json(listPdfs());
});

app.get('/api/ann/:name', (req, res) => {
  res.json(loadAnnotations(sanitizeFileName(req.params.name)));
});

app.post('/api/upload', express.raw({ type: () => true, limit: MAX_UPLOAD_SIZE }), (req, res) => {
  const looksLikePdf = Buffer.isBuffer(req.body) && req.body.slice(0, 4).toString() === '%PDF';
  if (!looksLikePdf) return res.sendStatus(400);

  const name = uniqueFileName(sanitizeFileName(req.query.name));
  fs.writeFileSync(pdfPath(name), req.body);

  res.json({ name });
  broadcast({ t: 'files' });
});

app.post('/api/rename', express.json(), (req, res) => {
  const from = sanitizeFileName(req.body.from);
  const to = sanitizeFileName(req.body.to);

  if (!pdfExists(from) || pdfExists(to)) return res.sendStatus(409);

  fs.renameSync(pdfPath(from), pdfPath(to));

  // Move as anotações para o novo nome
  const annotations = loadAnnotations(from);
  dropAnnotationsFromMemory(from);
  fs.rmSync(annotationsPath(from), { force: true });

  annotationsCache[to] = annotations;
  fs.writeFileSync(annotationsPath(to), JSON.stringify(annotations));

  res.json({ name: to });
  broadcast({ t: 'renamed', from, to });
});

app.delete('/api/files/:name', (req, res) => {
  const name = sanitizeFileName(req.params.name);
  if (!pdfExists(name)) return res.sendStatus(404);

  // Em vez de apagar, move para a lixeira com um carimbo de tempo
  const stamp = Date.now() + '-';
  fs.renameSync(pdfPath(name), path.join(TRASH_DIR, stamp + name));
  if (fs.existsSync(annotationsPath(name))) {
    fs.renameSync(annotationsPath(name), path.join(TRASH_DIR, stamp + name + '.json'));
  }
  dropAnnotationsFromMemory(name);

  res.sendStatus(204);
  broadcast({ t: 'removed', name });
  broadcast({ t: 'files' });
});

// ---------------------------------------------------------------------------
// WebSocket: desenho em tempo real
//   t: 'seg' -> adiciona pontos a um traço (cria o traço se não existir)
//   t: 'del' -> remove um traço
// ---------------------------------------------------------------------------

/** Procura um traço pelo id, olhando apenas os mais recentes (é onde ele quase sempre está). */
function findRecentStroke(strokes, id) {
  const oldestIndex = Math.max(0, strokes.length - RECENT_STROKES_TO_SCAN + 1);
  for (let i = strokes.length - 1; i >= oldestIndex; i--) {
    if (strokes[i].id === id) return strokes[i];
  }
  return null;
}

function handleSegment(strokes, msg) {
  let stroke = findRecentStroke(strokes, msg.id);

  if (!stroke) {
    stroke = {
      id: String(msg.id),
      c: String(msg.c).slice(0, 9),   // cor
      w: +msg.w || 2,                 // espessura
      h: msg.h ? 1 : 0,               // marca-texto?
      p: [],                          // pontos
    };
    strokes.push(stroke);
  }

  if (Array.isArray(msg.p)) {
    for (const value of msg.p) {
      if (Number.isFinite(value)) stroke.p.push(value);
    }
  }
}

function handleDelete(strokes, msg) {
  const index = strokes.findIndex(stroke => stroke.id === msg.id);
  if (index >= 0) strokes.splice(index, 1);
}

wss.on('connection', ws => {
  ws.on('message', data => {
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }

    const pdfName = sanitizeFileName(msg.f);
    const validType = msg.t === 'seg' || msg.t === 'del';
    if (!validType || !Number.isInteger(msg.pg) || !pdfExists(pdfName)) return;

    const annotations = loadAnnotations(pdfName);
    const strokes = annotations[msg.pg] || (annotations[msg.pg] = []);

    if (msg.t === 'seg') handleSegment(strokes, msg);
    else handleDelete(strokes, msg);

    scheduleSave(pdfName);

    msg.f = pdfName;
    broadcast(msg, ws);
  });
});

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------

server.listen(PORT, '0.0.0.0', () => {
  console.log('PDF Sync em http://localhost:' + PORT);
});
