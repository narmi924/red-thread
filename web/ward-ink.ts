// What the ward draws on its chart besides the puppets: the red thread (as the town draws it), knots, slips of paper
// and plain ink lettering. Sizes are given at a 900-pixel-high stage and scaled by z.
export const RED = "#c81d12";
export const SERIF = `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`;
type Ctx = CanvasRenderingContext2D;
type P = { x: number; y: number };

// a thread from a to b bending towards c: a soft shadow on the cloth, the cord, and a dashed highlight
export function threadCurve(g: Ctx, a: P, c: P, b: P, w: number, z: number, opts: { shadow?: boolean; alpha?: number } = {}) {
  const path = (dx: number, dy: number) => { g.beginPath(); g.moveTo(a.x + dx, a.y + dy); g.quadraticCurveTo(c.x + dx, c.y + dy, b.x + dx, b.y + dy); };
  g.save();
  g.lineCap = "round";
  const k = opts.alpha ?? 1;
  if (opts.shadow !== false) {
    g.filter = `blur(${3.5 * z}px)`; g.globalAlpha = 0.34 * k; g.strokeStyle = "#3a0d07"; g.lineWidth = w + 2 * z; path(5 * z, 7 * z); g.stroke();
    g.filter = "none";
  }
  g.globalAlpha = k; g.strokeStyle = RED; g.lineWidth = w; path(0, 0); g.stroke();
  g.setLineDash([2.5 * z, 4 * z]); g.strokeStyle = "rgba(255,150,120,.6)"; g.lineWidth = w * 0.35; path(0, -0.6 * z); g.stroke();
  g.restore();
}

// the first part (0..k) of the quadratic curve a-c-b, for a thread still being drawn
export function partOf(a: P, c: P, b: P, k: number) {
  const l = (p: P, q: P) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
  const ac = l(a, c), cb = l(c, b);
  return { a, c: ac, b: l(ac, cb) };
}

// pulled tight: this person can pass it on
export function knot(g: Ctx, x: number, y: number, s: number, color = RED) {
  g.save();
  g.strokeStyle = color; g.lineWidth = 3 * s;
  for (const [dx, dy] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, 4.6 * s, 0, 7); g.stroke(); }
  g.restore();
}

// tied but not pulled tight: positive, cannot pass it on yet
export function looseKnot(g: Ctx, x: number, y: number, s: number, color = RED) {
  g.save();
  g.strokeStyle = color; g.lineWidth = 2.4 * s; g.lineCap = "round";
  g.beginPath(); g.arc(x, y, 6.5 * s, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(x + 3 * s, y + 6 * s); g.quadraticCurveTo(x + 6 * s, y + 14 * s, x + 2 * s, y + 21 * s); g.stroke();
  g.restore();
}

// a word on a slip of paper, so it reads over leather and cloth alike
export function slip(g: Ctx, text: string, x: number, y: number, px: number, o: { ink?: string; weight?: number; align?: "center" | "left" | "right" } = {}) {
  g.save();
  g.globalCompositeOperation = "source-over";
  g.font = `${o.weight ?? 600} ${px}px ${SERIF}`;
  const w = g.measureText(text).width + px * 0.8, h = px * 1.35;
  const x0 = o.align === "left" ? x : o.align === "right" ? x - w : x - w / 2;
  g.fillStyle = "rgba(241,228,197,.92)";
  g.shadowColor = "rgba(40,20,8,.3)"; g.shadowBlur = px * 0.3; g.shadowOffsetY = px * 0.15;
  g.fillRect(x0, y - h * 0.78, w, h);
  g.shadowColor = "transparent";
  g.fillStyle = o.ink ?? "rgba(43,22,12,.95)";
  g.textAlign = "left";
  g.fillText(text, x0 + px * 0.4, y);
  g.restore();
  return { x0, x1: x0 + w, y0: y - h * 0.78, y1: y - h * 0.78 + h };
}

export function text(g: Ctx, s: string, x: number, y: number, px: number, o: { color?: string; align?: CanvasTextAlign; weight?: number | string; italic?: boolean } = {}) {
  g.save();
  g.globalCompositeOperation = "source-over";
  g.font = `${o.italic ? "italic " : ""}${o.weight ?? 400} ${px}px ${SERIF}`;
  g.fillStyle = o.color ?? "rgba(43,22,12,.85)";
  g.textAlign = o.align ?? "left";
  g.fillText(s, x, y);
  g.restore();
}

// a small square seal, stamped over someone an AI's query looked at
export function seal(g: Ctx, x: number, y: number, s: number, k = 1) {
  g.save();
  g.globalCompositeOperation = "multiply";
  g.globalAlpha = 0.55 + 0.45 * k;
  g.fillStyle = RED;
  g.fillRect(x - s / 2, y - s / 2, s, s);
  g.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgba(241,228,197,.85)"; g.lineWidth = s * 0.08;
  g.strokeRect(x - s / 2 + s * 0.17, y - s / 2 + s * 0.17, s - s * 0.34, s - s * 0.34);
  g.restore();
}
