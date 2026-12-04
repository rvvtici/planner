const target = new EventTarget();

export const redraw = (name, page) =>
  target.dispatchEvent(new CustomEvent('redraw', { detail: { name, page } }));

export const onRedraw = handler => {
  const listener = e => handler(e.detail);
  target.addEventListener('redraw', listener);
  return () => target.removeEventListener('redraw', listener);
};
