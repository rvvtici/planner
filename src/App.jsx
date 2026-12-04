import { useCallback, useEffect, useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Tabs from './components/Tabs.jsx';
import Toolbar from './components/Toolbar.jsx';
import Viewer from './components/Viewer.jsx';
import { useSocket } from './hooks/useSocket.js';
import { api } from './lib/api.js';
import { applyRemoteMessage, replaceAnnotations } from './lib/annotations.js';
import { redraw } from './lib/bus.js';
import { loadPdf } from './lib/pdf.js';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 4;

export default function App() {
  const [files, setFiles] = useState([]);
  const [tabs, setTabs] = useState([]);           // { name, pdf, ann, aspect, zoom, scroll }
  const [currentName, setCurrentName] = useState(null);

  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState('#e11d48');
  const [strokeWidth, setStrokeWidth] = useState(2.5);
  const [fingerDraws, setFingerDraws] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 700);

  const undoStack = useRef([]);                   // { f: arquivo, pg: página, id: traço }
  const tabsRef = useRef(tabs);                   // cópia sempre atual, para callbacks assíncronos
  tabsRef.current = tabs;

  const current = tabs.find(t => t.name === currentName) || null;

  // ------------------------------------------------------------------ arquivos
  const refreshFiles = useCallback(async () => setFiles(await api.files()), []);

  async function openFile(name) {
    if (!tabsRef.current.some(t => t.name === name)) {
      const [ann, pdf] = await Promise.all([api.annotations(name), loadPdf(api.pdfUrl(name))]);
      const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
      const tab = { name, pdf, ann, aspect: height / width, zoom: 1, scroll: 0 };

      tabsRef.current = [...tabsRef.current, tab];
      setTabs(tabsRef.current);
    }
    setCurrentName(name);
  }

  async function uploadFiles(fileList) {
    for (const file of fileList) {
      if (!/\.pdf$/i.test(file.name)) continue;
      const name = await api.upload(file);
      if (name) openFile(name);
    }
  }

  async function renameFile(from) {
    const to = prompt('Novo nome:', from);
    if (!to || to === from) return;
    if (!(await api.rename(from, to))) alert('Não deu para renomear (nome já existe?)');
  }

  async function deleteFile(name) {
    if (confirm(`Excluir "${name}"? (vai para data/trash)`)) await api.remove(name);
  }

  // ---------------------------------------------------------------------- abas
  async function logout() {
    await api.logout();
    location.reload();
  }

  function closeTab(name) {
    const list = tabsRef.current;
    const index = list.findIndex(t => t.name === name);
    if (index < 0) return;

    const remaining = list.filter(t => t.name !== name);
    setTabs(remaining);
    setCurrentName(cur => (cur === name ? remaining[Math.max(0, index - 1)]?.name ?? null : cur));
  }

  function renameTab(from, to) {
    setTabs(list => list.map(t => (t.name === from ? { ...t, name: to } : t)));
    setCurrentName(cur => (cur === from ? to : cur));
    undoStack.current.forEach(entry => entry.f === from && (entry.f = to));
  }

  function changeZoom(factor) {
    if (!current) return;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor));
    setTabs(list => list.map(t => (t === current ? { ...t, zoom } : t)));
  }

  // ------------------------------------------------------------------ desfazer
  function undo() {
    const entry = undoStack.current.pop();
    const tab = entry && tabsRef.current.find(t => t.name === entry.f);
    if (!tab) return;

    const strokes = tab.ann[entry.pg] || [];
    const index = strokes.findIndex(s => s.id === entry.id);
    if (index < 0) return;

    strokes.splice(index, 1);
    send({ t: 'del', f: entry.f, pg: entry.pg, id: entry.id });
    redraw(entry.f, entry.pg);
  }

  const rememberStroke = (f, pg, id) => undoStack.current.push({ f, pg, id });

  // ----------------------------------------------------------------- tempo real
  function handleMessage(msg) {
    if (msg.t === 'files') return refreshFiles();
    if (msg.t === 'renamed') {
      renameTab(msg.from, msg.to);
      return refreshFiles();
    }
    if (msg.t === 'removed') return closeTab(msg.name);

    const tab = tabsRef.current.find(t => t.name === msg.f);
    if (!tab) return;
    applyRemoteMessage(tab.ann, msg);
    redraw(tab.name, msg.pg);
  }

  /** Ao (re)conectar, busca de novo as anotações para recuperar o que foi perdido. */
  function handleSocketOpen() {
    tabsRef.current.forEach(async tab => {
      replaceAnnotations(tab.ann, await api.annotations(tab.name));
      for (let i = 0; i < tab.pdf.numPages; i++) redraw(tab.name, i);
    });
  }

  const { online, send } = useSocket({ onMessage: handleMessage, onOpen: handleSocketOpen });

  // ------------------------------------------------------- atalhos e arrastar PDF
  const latest = useRef({});
  latest.current = { undo, uploadFiles };

  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        latest.current.undo();
      }
    };
    const onDragOver = e => e.preventDefault();
    const onDrop = e => {
      e.preventDefault();
      latest.current.uploadFiles(e.dataTransfer.files);
    };

    addEventListener('keydown', onKey);
    addEventListener('dragover', onDragOver);
    addEventListener('drop', onDrop);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('dragover', onDragOver);
      removeEventListener('drop', onDrop);
    };
  }, []);

  useEffect(() => {
    refreshFiles();
  }, [refreshFiles]);

  // ---------------------------------------------------------------------- tela
  return (
    <div className="flex h-full flex-col bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
      <Toolbar
        tool={tool} onTool={setTool}
        color={color} onColor={setColor}
        strokeWidth={strokeWidth} onStrokeWidth={setStrokeWidth}
        fingerDraws={fingerDraws} onFingerDraws={setFingerDraws}
        online={online}
        onToggleSidebar={() => setSidebarOpen(open => !open)}
        onUpload={uploadFiles}
        onUndo={undo}
        onZoom={changeZoom}
        onLogout={logout}
      />
      <Tabs tabs={tabs} current={currentName} onSelect={setCurrentName} onClose={closeTab} />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          open={sidebarOpen}
          files={files}
          current={currentName}
          onOpen={openFile}
          onRename={renameFile}
          onDelete={deleteFile}
        />
        {current ? (
          <Viewer
            key={current.name}
            tab={current}
            tool={tool}
            color={color}
            strokeWidth={strokeWidth}
            fingerDraws={fingerDraws}
            send={send}
            onStrokeDone={rememberStroke}
          />
        ) : (
          <p className="mt-[20vh] flex-1 text-center opacity-60">Abra ou envie um PDF</p>
        )}
      </div>
    </div>
  );
}
