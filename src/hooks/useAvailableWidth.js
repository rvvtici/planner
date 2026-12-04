import { useLayoutEffect, useState } from 'react';

const RESIZE_DEBOUNCE_MS = 300;
const MIN_CHANGE_PX = 40; // ignora variações pequenas (ex.: barra de rolagem)

/** Largura do elemento, atualizada só quando muda de verdade. */
export function useAvailableWidth(ref) {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    setWidth(el.clientWidth);

    let timer;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setWidth(prev => (Math.abs(el.clientWidth - prev) > MIN_CHANGE_PX ? el.clientWidth : prev));
      }, RESIZE_DEBOUNCE_MS);
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [ref]);

  return width;
}
