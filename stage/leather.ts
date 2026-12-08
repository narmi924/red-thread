// Leather pieces: each puppet part is cut once into a small canvas (dyed hide with holes punched
// through it), plus a soft blurred copy used as its shadow on the cloth. Drawing a frame is then
// only placing these pieces, so forty puppets stay cheap.

export type Ctx = CanvasRenderingContext2D;

export type Piece = {
  img: HTMLCanvasElement;   // the dyed, pierced leather
  shadow: HTMLCanvasElement; // the same shape, blurred, for the shadow it throws on the cloth
  ox: number;               // pivot position inside the canvas, in pixels
  oy: number;
  scale: number;            // pixels per rig unit
};

const mk = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};

// Cut a piece. `draw` works in rig units with the pivot at (0,0); `box` is its extent in rig units.
export function cutPiece(
  box: { x0: number; y0: number; x1: number; y1: number },
  scale: number,
  draw: (l: Leather) => void,
  opts: { blur?: number; shadowBlur?: number } = {},
): Piece {
  const pad = 14;
  const w = (box.x1 - box.x0) * scale + pad * 2;
  const h = (box.y1 - box.y0) * scale + pad * 2;
  const ox = -box.x0 * scale + pad;
  const oy = -box.y0 * scale + pad;
  const raw = mk(w, h);
  const c = raw.getContext("2d")!;
  c.translate(ox, oy);
  c.scale(scale, scale);
  draw(new Leather(c));

  const img = mk(w, h);
  const ic = img.getContext("2d")!;
  ic.filter = `blur(${opts.blur ?? 0.6}px)`;
  ic.drawImage(raw, 0, 0);

  const sb = opts.shadowBlur ?? 6;
  const shadow = mk(w + sb * 4, h + sb * 4);
  const sc = shadow.getContext("2d")!;
  sc.filter = `blur(${sb}px) brightness(0)`;
  sc.globalAlpha = 0.5;
  sc.drawImage(raw, sb * 2, sb * 2);
  return { img, shadow, ox, oy, scale };
}

// Drawing helpers in rig units: fill dyes the hide, cut punches holes through it.
export class Leather {
  constructor(public c: Ctx) {}
  fill(color: string, path: (c: Ctx) => void) {
    const c = this.c;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = color;
    c.beginPath();
    path(c);
    c.fill();
  }
  edge(color: string, width: number, path: (c: Ctx) => void) {
    const c = this.c;
    c.globalCompositeOperation = "source-atop";
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = "round";
    c.beginPath();
    path(c);
    c.stroke();
    c.globalCompositeOperation = "source-over";
  }
  stroke(color: string, width: number, pts: number[][]) {
    const c = this.c;
    c.globalCompositeOperation = "source-over";
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
  }
  cut(path: (c: Ctx) => void) {
    const c = this.c;
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = "#000";
    c.beginPath();
    path(c);
    c.fill();
    c.globalCompositeOperation = "source-over";
  }
  cutLine(width: number, pts: number[][]) {
    const c = this.c;
    c.globalCompositeOperation = "destination-out";
    c.strokeStyle = "#000";
    c.lineWidth = width;
    c.lineCap = "round";
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
    c.globalCompositeOperation = "source-over";
  }
  // A field of small diamond holes clipped to a shape: the classic lattice of a leather robe.
  lattice(clip: (c: Ctx) => void, x0: number, y0: number, x1: number, y1: number, step: number, r: number) {
    const c = this.c;
    c.save();
    c.beginPath();
    clip(c);
    c.clip();
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = "#000";
    let row = 0;
    for (let y = y0; y <= y1; y += step * 0.86, row++) {
      for (let x = x0 + (row % 2 ? step / 2 : 0); x <= x1; x += step) {
        c.beginPath();
        c.moveTo(x, y - r);
        c.lineTo(x + r * 0.7, y);
        c.lineTo(x, y + r);
        c.lineTo(x - r * 0.7, y);
        c.fill();
      }
    }
    c.restore();
  }
}

// Place a piece with the pivot at (x, y), rotated by `rot`, mirrored when dir is -1. The shadow pass
// draws the blurred copy offset down and to the right, further for pieces further from the cloth.
export function place(g: Ctx, p: Piece, x: number, y: number, rot: number, dir: number, size: number, shadow: boolean, depth: number) {
  g.save();
  if (shadow) g.translate(depth * 0.6, depth * 0.8);
  g.translate(x, y);
  g.scale(dir * size, size);
  g.rotate(rot);
  if (shadow) {
    const sb = (p.shadow.width - p.img.width) / 2;
    g.drawImage(p.shadow, (-p.ox - sb) / p.scale, (-p.oy - sb) / p.scale, p.shadow.width / p.scale, p.shadow.height / p.scale);
  } else {
    g.drawImage(p.img, -p.ox / p.scale, -p.oy / p.scale, p.img.width / p.scale, p.img.height / p.scale);
  }
  g.restore();
}
