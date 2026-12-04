import { useEffect, useRef, useState } from 'react';
import { onRedraw } from '../lib/bus.js';
import { drawIncrement, drawStrokes } from '../lib/draw.js';
 
const ERASER_RADIUS_PX = 12;
const FLUSH_INTERVAL_MS = 40;
const TAP_SLOP_PX = 6; // movimento menor que isso conta como toque (não como arrastar)
 
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const round4 = n => +n.toFixed(4);
 
/** Links do PDF (externos e internos), com a área clicável em px na escala da página. */
async function loadLinks(page, viewport) {
  try {
    const annotations = await page.getAnnotations();
    return annotations
      .filter(a => a.subtype === 'Link' && (a.url || a.dest || a.action))
      .map(a => {
        const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(a.rect);
        return {
          x: Math.min(x1, x2), y: Math.min(y1, y2),
          w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
          url: a.url, dest: a.dest, action: a.action,
        };
      });
  } catch {
    return [];
  }
}
 
/**
 * Uma página do PDF: um canvas com o PDF e outro por cima com os traços.
 * O desenho acontece direto no canvas (sem estado do React) para ser rápido.
 */
export default function Page({
  tab, index, width, scrollRef,
  tool, color, strokeWidth, fingerDraws,
  send, onStrokeDone, onLink,
}) {
  const wrapRef = useRef();
  const pdfCanvas = useRef();
  const overlay = useRef();
  const size = useRef(null); // { w, h } em px, definido quando a página é renderizada
  const links = useRef([]);
  const [height, setHeight] = useState(width * tab.aspect);
 
  // Estado mutável do gesto em andamento
  const gesture = useRef({ stroke: null, pending: [], lastFlush: 0, erasing: false, drag: null });
 
  const getStrokes = () => tab.ann[index] || (tab.ann[index] = []);
  const repaint = () => size.current && drawStrokes(overlay.current, getStrokes(), size.current);
 
  // Renderiza o PDF só quando a página chega perto da área visível
  useEffect(() => {
    let started = false;
 
    async function renderPdfPage() {
      const page = await tab.pdf.getPage(index + 1);
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const dpr = window.devicePixelRatio || 1;
 
      size.current = { w: viewport.width, h: viewport.height };
      setHeight(viewport.height);
 
      for (const canvas of [pdfCanvas.current, overlay.current]) {
        canvas.width = viewport.width * dpr;
        canvas.height = viewport.height * dpr;
        canvas.style.width = viewport.width + 'px';
        canvas.style.height = viewport.height + 'px';
      }
 
      loadLinks(page, viewport).then(found => (links.current = found));
 
      await page.render({
        canvasContext: pdfCanvas.current.getContext('2d'),
        viewport,
        transform: [dpr, 0, 0, dpr, 0, 0],
      }).promise;
      repaint();
    }
 
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started) {
          started = true;
          renderPdfPage();
        }
      },
      { root: scrollRef.current, rootMargin: '800px' },
    );
    observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, []); // a página é recriada (key) quando a largura muda
 
  // Redesenha quando alguém (outro usuário, desfazer, reconexão) altera os traços
  useEffect(
    () => onRedraw(({ name, page }) => name === tab.name && page === index && repaint()),
    [tab],
  );
 
  // ----------------------------------------------------------------- desenho
  const pointFrom = ev => {
    const r = overlay.current.getBoundingClientRect();
    return [round4((ev.clientX - r.left) / r.width), round4((ev.clientY - r.top) / r.height)];
  };
 
  /** Envia ao servidor os pontos acumulados do traço atual. */
  const flush = () => {
    const g = gesture.current;
    if (!g.stroke || !g.pending.length) return;
    const { id, c, w, h } = g.stroke;
    send({ t: 'seg', f: tab.name, pg: index, id, c, w, h, p: g.pending });
    g.pending = [];
  };
 
  const addPoints = e => {
    const g = gesture.current;
    const stroke = g.stroke;
    const native = e.nativeEvent;
    const coalesced = native.getCoalescedEvents?.();
    const events = coalesced?.length ? coalesced : [native];
 
    for (const ev of events) {
      const [x, y] = pointFrom(ev);
      if (!stroke.h) drawIncrement(overlay.current, stroke, size.current, x, y);
      stroke.p.push(x, y);
      g.pending.push(x, y);
    }
    if (stroke.h) repaint(); // marca-texto é translúcido: precisa redesenhar tudo
 
    if (Date.now() - g.lastFlush > FLUSH_INTERVAL_MS) {
      flush();
      g.lastFlush = Date.now();
    }
  };
 
  const erase = e => {
    const [x, y] = pointFrom(e.nativeEvent);
    const { w, h } = size.current;
    const strokes = getStrokes();
 
    for (let i = strokes.length - 1; i >= 0; i--) {
      const q = strokes[i].p;
      for (let k = 0; k < q.length; k += 2) {
        if (Math.hypot((q[k] - x) * w, (q[k + 1] - y) * h) < ERASER_RADIUS_PX) {
          send({ t: 'del', f: tab.name, pg: index, id: strokes[i].id });
          strokes.splice(i, 1);
          repaint();
          break;
        }
      }
    }
  };
 
  /** Link do PDF sob o ponteiro, se houver. */
  const linkAt = e => {
    const r = overlay.current.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return links.current.find(l => x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h);
  };
 
  const onPointerDown = e => {
    if (!size.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const g = gesture.current;
 
    // Ferramenta "Navegar" ou dedo sem "dedo desenha": arrasta para rolar, toque segue links
    if (tool === 'view' || (e.pointerType === 'touch' && !fingerDraws)) {
      const el = scrollRef.current;
      g.drag = { x: e.clientX, y: e.clientY, top: el.scrollTop, left: el.scrollLeft, moved: false };
      return;
    }
    e.preventDefault();
 
    if (tool === 'eraser') {
      g.erasing = true;
      erase(e);
      return;
    }
 
    const highlight = tool === 'hl';
    g.stroke = {
      id: uid(),
      c: color,
      w: strokeWidth * (highlight ? 4 : 1),
      h: highlight ? 1 : 0,
      p: [],
    };
    getStrokes().push(g.stroke);
    addPoints(e);
  };
 
  const onPointerMove = e => {
    const g = gesture.current;
    if (g.drag) {
      if (Math.hypot(e.clientX - g.drag.x, e.clientY - g.drag.y) > TAP_SLOP_PX) g.drag.moved = true;
      scrollRef.current.scrollTop = g.drag.top - (e.clientY - g.drag.y);
      scrollRef.current.scrollLeft = g.drag.left - (e.clientX - g.drag.x);
    } else if (g.erasing) erase(e);
    else if (g.stroke) addPoints(e);
    else overlay.current.style.cursor = tool === 'view' && linkAt(e) ? 'pointer' : '';
  };
 
  const onPointerEnd = () => {
    const g = gesture.current;
    g.drag = null;
    g.erasing = false;
    if (g.stroke) {
      flush();
      onStrokeDone(tab.name, index, g.stroke.id);
      g.stroke = null;
    }
  };
 
  const onPointerUp = e => {
    const tapped = gesture.current.drag && !gesture.current.drag.moved;
    onPointerEnd();
    if (tapped) {
      const link = linkAt(e);
      if (link) onLink(link);
    }
  };
 
  return (
    <div
      ref={wrapRef}
      className="relative mx-auto my-2 bg-white shadow-md"
      style={{ width, height }}
    >
      <canvas ref={pdfCanvas} className="absolute top-0 left-0" />
      <canvas
        ref={overlay}
        className={`absolute top-0 left-0 touch-none ${tool === 'view' ? 'cursor-grab' : 'cursor-crosshair'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerEnd}
      />
    </div>
  );
}
 