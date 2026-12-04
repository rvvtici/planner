import { useLayoutEffect, useRef } from 'react';
import { useAvailableWidth } from '../hooks/useAvailableWidth.js';
import Page from './Page.jsx';

const PAGE_MARGIN_PX = 16;
const MIN_PAGE_WIDTH = 200;

/** Área rolável com todas as páginas do PDF da aba atual. */
export default function Viewer({ tab, ...drawProps }) {
  const scrollRef = useRef();
  const available = useAvailableWidth(scrollRef);
  const width = Math.max(MIN_PAGE_WIDTH, (available - PAGE_MARGIN_PX) * tab.zoom);

  const scrollRatio = useRef(0);
  const firstLayout = useRef(true);

  // Ao abrir a aba, volta para onde estava; ao mudar zoom/largura, mantém a posição relativa
  useLayoutEffect(() => {
    if (!available) return;
    const el = scrollRef.current;
    el.scrollTop = firstLayout.current ? tab.scroll || 0 : scrollRatio.current * el.scrollHeight;
    firstLayout.current = false;
  }, [width]);

  const onScroll = e => {
    const el = e.currentTarget;
    tab.scroll = el.scrollTop;
    scrollRatio.current = el.scrollTop / el.scrollHeight;
  };

  return (
    <div ref={scrollRef} onScroll={onScroll} className="relative flex-1 overflow-auto">
      {available > 0 &&
        Array.from({ length: tab.pdf.numPages }, (_, i) => (
          <Page
            key={`${width}-${i}`}
            tab={tab}
            index={i}
            width={width}
            scrollRef={scrollRef}
            {...drawProps}
          />
        ))}
    </div>
  );
}
