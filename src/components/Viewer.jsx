import { useLayoutEffect, useRef, useState } from 'react';
import { useAvailableWidth } from '../hooks/useAvailableWidth.js';
import Page from './Page.jsx';
 
const PAGE_MARGIN_PX = 16;
const PAGE_GAP_PX = 8;
const MIN_PAGE_WIDTH = 200;
const EXTERNAL_URL = /^(https?:|mailto:)/i; // ignora esquemas perigosos (ex.: javascript:)
 
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
 
/** Área rolável com todas as páginas do PDF da aba atual + seletor de página. */
export default function Viewer({ tab, ...drawProps }) {
  const scrollRef = useRef();
  const available = useAvailableWidth(scrollRef);
  const width = Math.max(MIN_PAGE_WIDTH, (available - PAGE_MARGIN_PX) * tab.zoom);
  const total = tab.pdf.numPages;
 
  const scrollRatio = useRef(0);
  const firstLayout = useRef(true);
 
  const [page, setPage] = useState(1);   // página atual (1 a total)
  const [draft, setDraft] = useState(null); // texto digitado no seletor (null = mostra a página atual)
 
  // ------------------------------------------------------------- página atual
  /** Página atual = a última cujo topo já passou de 40% da altura da tela. */
  function detectCurrentPage() {
    const el = scrollRef.current;
    const pages = el.children;
    if (!pages.length) return;
 
    const probe = el.scrollTop + el.clientHeight * 0.4;
    let lo = 0;
    let hi = pages.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pages[mid].offsetTop <= probe) lo = mid;
      else hi = mid - 1;
    }
    setPage(lo + 1);
  }
 
  // Ao abrir a aba, volta para onde estava; ao mudar zoom/largura, mantém a posição relativa
  useLayoutEffect(() => {
    if (!available) return;
    const el = scrollRef.current;
    el.scrollTop = firstLayout.current ? tab.scroll || 0 : scrollRatio.current * el.scrollHeight;
    firstLayout.current = false;
    detectCurrentPage();
  }, [width]);
 
  const onScroll = e => {
    const el = e.currentTarget;
    tab.scroll = el.scrollTop;
    scrollRatio.current = el.scrollTop / el.scrollHeight;
    detectCurrentPage();
  };
 
  // ---------------------------------------------------------------- navegação
  /** Rola até a página (índice a partir de 0), com um deslocamento opcional em px. */
  function scrollToPage(index, offset = 0) {
    const el = scrollRef.current;
    const target = el.children[clamp(index, 0, total - 1)];
    if (target) el.scrollTop = target.offsetTop + offset - PAGE_GAP_PX;
  }
 
  const goToPageNumber = n => scrollToPage(clamp(n, 1, total) - 1);
 
  function commitDraft() {
    const n = parseInt(draft, 10);
    if (Number.isFinite(n)) goToPageNumber(n);
    setDraft(null);
  }
 
  /** Destino interno: nome (texto) ou lista [página, modo, ...]. */
  async function goToDestination(dest) {
    const explicit = typeof dest === 'string' ? await tab.pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicit)) return;
 
    const [ref, mode, ...args] = explicit;
    const pageIndex = Number.isInteger(ref) ? ref : await tab.pdf.getPageIndex(ref);
 
    // XYZ traz [esquerda, topo, zoom]; FitH/FitBH trazem [topo]
    const name = mode?.name;
    const top = name === 'XYZ' ? args[1] : name === 'FitH' || name === 'FitBH' ? args[0] : null;
 
    let offset = 0;
    if (typeof top === 'number') {
      const pdfPage = await tab.pdf.getPage(pageIndex + 1);
      const scale = width / pdfPage.getViewport({ scale: 1 }).width;
      offset = pdfPage.getViewport({ scale }).convertToViewportPoint(0, top)[1];
    }
    scrollToPage(pageIndex, offset);
  }
 
  async function followLink(link) {
    try {
      if (link.url) {
        if (EXTERNAL_URL.test(link.url)) window.open(link.url, '_blank', 'noopener,noreferrer');
      } else if (link.dest) {
        await goToDestination(link.dest);
      } else if (link.action === 'NextPage') goToPageNumber(page + 1);
      else if (link.action === 'PrevPage') goToPageNumber(page - 1);
      else if (link.action === 'FirstPage') goToPageNumber(1);
      else if (link.action === 'LastPage') goToPageNumber(total);
    } catch {
      // destino inválido no PDF: ignora o clique
    }
  }
 
  // --------------------------------------------------------------------- tela
  const navButton = 'cursor-pointer rounded-full px-2 py-0.5 hover:bg-zinc-200 dark:hover:bg-zinc-800';
 
  return (
    <div className="relative min-w-0 flex-1">
      <div ref={scrollRef} onScroll={onScroll} className="absolute inset-0 overflow-auto">
        {available > 0 &&
          Array.from({ length: total }, (_, i) => (
            <Page
              key={`${width}-${i}`}
              tab={tab}
              index={i}
              width={width}
              scrollRef={scrollRef}
              onLink={followLink}
              {...drawProps}
            />
          ))}
      </div>
 
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-zinc-300 bg-zinc-50/90 px-1.5 py-1 text-xs shadow-md backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/90">
        <button className={navButton} aria-label="Página anterior" onClick={() => goToPageNumber(page - 1)}>‹</button>
        <input
          value={draft ?? page}
          inputMode="numeric"
          aria-label="Ir para a página"
          onFocus={e => e.target.select()}
          onChange={e => setDraft(e.target.value.replace(/\D/g, ''))}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              commitDraft();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setDraft(null);
              e.currentTarget.blur();
            }
          }}
          onBlur={() => setDraft(null)}
          className="w-11 rounded border border-zinc-300 bg-transparent py-0.5 text-center dark:border-zinc-700"
        />
        <span>/ {total}</span>
        <button className={navButton} aria-label="Próxima página" onClick={() => goToPageNumber(page + 1)}>›</button>
      </div>
    </div>
  );
}
 