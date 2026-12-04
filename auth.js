const crypto = require('crypto');
const express = require('express');

// ---------------------------------------------------------------------------
// Configuração (vem de variáveis de ambiente / .env)
// ---------------------------------------------------------------------------

const PASSWORD = process.env.APP_PASSWORD;
if (!PASSWORD) {
  console.error('Defina APP_PASSWORD (veja .env.example). O servidor não inicia sem senha.');
  process.exit(1);
}

let SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString('hex');
  console.warn('SESSION_SECRET não definido: todos precisarão logar de novo a cada reinício.');
}

const COOKIE_NAME = 'session';
const SESSION_DAYS = 30;
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

// ---------------------------------------------------------------------------
// Senha e sessão (cookie assinado com HMAC, sem dependências extras)
// ---------------------------------------------------------------------------

const sha256 = text => crypto.createHash('sha256').update(text).digest();
const sign = value => crypto.createHmac('sha256', SECRET).update(value).digest('hex');

/** Compara em tempo constante, para não vazar a senha por diferença de tempo. */
function passwordMatches(input) {
  return crypto.timingSafeEqual(sha256(String(input)), sha256(PASSWORD));
}

function createToken() {
  const expires = String(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  return `${expires}.${sign(expires)}`;
}

function isValidToken(token) {
  if (!token) return false;
  const [expires, signature = ''] = token.split('.');
  if (!(Number(expires) > Date.now())) return false;

  const expected = Buffer.from(sign(expires));
  const received = Buffer.from(signature);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0) cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

const isAuthed = req => isValidToken(parseCookies(req.headers.cookie)[COOKIE_NAME]);

/** Bloqueia WebSockets vindos de outro site (o Origin precisa ser o mesmo host). */
function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Limite de tentativas por IP
// ---------------------------------------------------------------------------

const attempts = new Map(); // ip -> { count, resetAt }

function isBlocked(ip) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function registerFailure(ip) {
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < Date.now()) {
    attempts.set(ip, { count: 1, resetAt: Date.now() + ATTEMPT_WINDOW_MS });
  } else {
    entry.count++;
  }
}

// ---------------------------------------------------------------------------
// Rotas públicas: /api/login, /api/logout, /api/session
// ---------------------------------------------------------------------------

const router = express.Router();

router.post('/login', express.json({ limit: '1kb' }), (req, res) => {
  if (isBlocked(req.ip)) return res.sendStatus(429);

  if (!passwordMatches(req.body?.password ?? '')) {
    registerFailure(req.ip);
    return res.sendStatus(401);
  }

  attempts.delete(req.ip);
  res.cookie(COOKIE_NAME, createToken(), {
    httpOnly: true,            // JavaScript da página não consegue ler o cookie
    sameSite: 'strict',        // não é enviado por outros sites
    secure: req.secure,        // só por HTTPS quando em produção
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
  res.sendStatus(204);
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.sendStatus(204);
});

router.get('/session', (req, res) => res.sendStatus(isAuthed(req) ? 204 : 401));

/** Middleware: deixa passar só quem estiver logado. */
const requireAuth = (req, res, next) => (isAuthed(req) ? next() : res.sendStatus(401));

module.exports = { router, requireAuth, isAuthed, isSameOrigin };
