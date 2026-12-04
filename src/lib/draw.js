// Um traço: { id, c: cor, w: espessura, h: marca-texto (0|1), p: [x0, y0, x1, y1, ...] }
// Os pontos ficam normalizados (0 a 1) em relação ao tamanho da página.

function applyStyle(ctx, stroke, pageWidth) {
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = stroke.c;
  ctx.lineWidth = Math.max(0.6, (stroke.w * pageWidth) / 1000);
  ctx.globalAlpha = stroke.h ? 0.3 : 1;
  ctx.lineCap = stroke.h ? 'butt' : 'round';
  ctx.lineJoin = 'round';
}

/** Limpa o canvas e redesenha todos os traços. */
export function drawStrokes(canvas, strokes, size) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (const stroke of strokes) {
    const q = stroke.p;
    if (!q.length) continue;

    applyStyle(ctx, stroke, size.w);
    ctx.beginPath();
    ctx.moveTo(q[0] * size.w, q[1] * size.h);
    if (q.length === 2) ctx.lineTo(q[0] * size.w + 0.01, q[1] * size.h); // ponto isolado
    for (let k = 2; k < q.length; k += 2) ctx.lineTo(q[k] * size.w, q[k + 1] * size.h);
    ctx.stroke();
  }
}

/** Desenha só o novo ponto (x, y) ligado ao anterior, sem redesenhar tudo. */
export function drawIncrement(canvas, stroke, size, x, y) {
  const ctx = canvas.getContext('2d');
  const n = stroke.p.length;

  applyStyle(ctx, stroke, size.w);
  ctx.beginPath();
  if (n) ctx.moveTo(stroke.p[n - 2] * size.w, stroke.p[n - 1] * size.h);
  else ctx.moveTo(x * size.w, y * size.h);
  ctx.lineTo(x * size.w + (n ? 0 : 0.01), y * size.h);
  ctx.stroke();
}
