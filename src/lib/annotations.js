/**
 * Aplica no objeto de anotações ({ [página]: Traço[] }) uma mensagem
 * recebida de outro usuário pelo WebSocket.
 *   seg -> adiciona pontos a um traço (criando-o se preciso)
 *   del -> remove um traço
 */
export function applyRemoteMessage(annotations, msg) {
  const strokes = annotations[msg.pg] || (annotations[msg.pg] = []);

  if (msg.t === 'seg') {
    let stroke = strokes.find(s => s.id === msg.id);
    if (!stroke) {
      stroke = { id: msg.id, c: msg.c, w: msg.w, h: msg.h, p: [] };
      strokes.push(stroke);
    }
    stroke.p.push(...msg.p);
  } else if (msg.t === 'del') {
    const index = strokes.findIndex(s => s.id === msg.id);
    if (index >= 0) strokes.splice(index, 1);
  }
}

/** Troca o conteúdo de `target` por `fresh`, mantendo a mesma referência de objeto. */
export function replaceAnnotations(target, fresh) {
  Object.keys(target).forEach(key => delete target[key]);
  Object.assign(target, fresh);
}
