// The street behind the cloth: buildings, willows, the bridge and the river, cut from leather and
// pre-drawn once into one long strip. World units: ground at y = 0, up is negative.
import type { Ctx } from "./leather.ts";

export const PLACE_GAP = 560;
export const WORLD_W = PLACE_GAP * 10 + 200;
export const placeX = (i: number) => 260 + i * PLACE_GAP;

export const BRIDGE = { x0: 0, x1: 0, h: 105 }; // filled in by layout()

export type PlaceDef = { id: string; name: string; x: number; sign?: string };

const DARK = "#2b160c";
const OX = "#5e2c13";
const LEAF = "#3c5f2e";

let seed = 11;
const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rr = (a: number, b: number) => a + (b - a) * R();

export function layout(places: { id: string; x: number }[]) {
  const b = places.find((p) => p.id === "bridge")!;
  BRIDGE.x0 = placeX(b.x) - 175;
  BRIDGE.x1 = placeX(b.x) + 175;
}

// Height of the walking surface at x: the street, or the arch of the bridge.
export function groundAt(x: number) {
  if (x <= BRIDGE.x0 || x >= BRIDGE.x1) return 0;
  const t = (x - BRIDGE.x0) / (BRIDGE.x1 - BRIDGE.x0);
  return -BRIDGE.h * 4 * t * (1 - t);
}

const SIGNS: Record<string, string> = {
  herbshop: "药", riceshop: "米", teahouse: "茶", clothshop: "布", lanternshop: "灯", wineshop: "酒", temple: "寺", pier: "船",
};

// Draw the whole street into a canvas at `zoom` pixels per world unit. `top` is the world y at the canvas top.
export function paintStreet(places: { id: string; x: number }[], zoom: number, top: number, height: number) {
  seed = 11;
  const W = Math.ceil(WORLD_W * zoom), H = Math.ceil(height * zoom);
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  const g = out.getContext("2d")!;
  const L = document.createElement("canvas");
  L.width = W; L.height = H;
  const l = L.getContext("2d")!;

  const toPx = () => { l.setTransform(zoom, 0, 0, zoom, 0, -top * zoom); };
  const fill = (col: string, path: () => void) => { l.globalCompositeOperation = "source-over"; l.fillStyle = col; l.beginPath(); path(); l.fill(); };
  const cut = (path: () => void) => { l.globalCompositeOperation = "destination-out"; l.fillStyle = "#000"; l.beginPath(); path(); l.fill(); l.globalCompositeOperation = "source-over"; };
  const line = (col: string, w: number, pts: number[][]) => { l.globalCompositeOperation = "source-over"; l.strokeStyle = col; l.lineWidth = w; l.lineCap = "round"; l.lineJoin = "round"; l.beginPath(); pts.forEach((p, i) => (i ? l.lineTo(p[0], p[1]) : l.moveTo(p[0], p[1]))); l.stroke(); };
  const cutLine = (w: number, pts: number[][]) => { l.globalCompositeOperation = "destination-out"; l.strokeStyle = "#000"; l.lineWidth = w; l.lineCap = "round"; l.beginPath(); pts.forEach((p, i) => (i ? l.lineTo(p[0], p[1]) : l.moveTo(p[0], p[1]))); l.stroke(); l.globalCompositeOperation = "source-over"; };
  // lay the leather layer onto the strip: a soft shadow first, then the pierced hide
  const lay = (draw: () => void, blur: number, depth: number, alpha: number) => {
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.clearRect(0, 0, W, H);
    toPx();
    draw();
    l.setTransform(1, 0, 0, 1, 0, 0);
    g.save();
    g.filter = `blur(${depth * zoom}px) brightness(0)`; g.globalAlpha = 0.28; g.drawImage(L, depth * 0.6 * zoom, depth * 0.8 * zoom);
    g.filter = `blur(${blur * zoom}px)`; g.globalAlpha = alpha; g.drawImage(L, 0, 0);
    g.restore();
  };

  function hall(x: number, w: number, h: number, o: { upper?: boolean; door?: number; col?: string; sign?: string } = {}) {
    const y = -h, col = o.col ?? DARK;
    fill(col, () => l.rect(x, y, w, h));
    fill(col, () => {
      l.moveTo(x - 46, y + 8); l.quadraticCurveTo(x - 30, y - 6, x - 8, y - 14);
      l.quadraticCurveTo(x + w * 0.3, y - 60, x + w * 0.5, y - 70); l.quadraticCurveTo(x + w * 0.7, y - 60, x + w + 8, y - 14);
      l.quadraticCurveTo(x + w + 30, y - 6, x + w + 46, y + 8); l.quadraticCurveTo(x + w + 20, y + 4, x + w, y + 10);
      l.lineTo(x, y + 10); l.quadraticCurveTo(x - 20, y + 4, x - 46, y + 8);
    });
    fill(col, () => l.rect(x + w * 0.5 - 20, y - 82, 40, 14));
    for (let r = 0; r < 3; r++) for (let i = 0; i < Math.floor(w / 16) - r * 2; i++) cut(() => l.arc(x + 16 + r * 16 + i * 16, y - 14 - r * 15, 5, Math.PI, 0));
    const n = Math.max(2, Math.round(w / 70)), ww = w / n;
    for (let i = 0; i < n; i++) {
      if (i === o.door) continue;
      const wx = x + i * ww + 12, wy = y + 30, w2 = ww - 24, h2 = h * 0.34;
      for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) cut(() => { const cx = wx + (w2 * (a + 0.5)) / 5, cy = wy + (h2 * (b + 0.5)) / 4; l.moveTo(cx, cy - 6); l.lineTo(cx + 5, cy); l.lineTo(cx, cy + 6); l.lineTo(cx - 5, cy); });
    }
    if (o.door !== undefined) { const dx = x + o.door * ww + ww * 0.5 - 22; cut(() => { l.moveTo(dx, 0); l.lineTo(dx, -78); l.quadraticCurveTo(dx + 22, -100, dx + 44, -78); l.lineTo(dx + 44, 0); }); }
    for (let i = 0; i <= n; i++) cutLine(1.6, [[x + i * ww, y + 18], [x + i * ww, -4]]);
    cutLine(2, [[x + 6, y + h * 0.5 + 26], [x + w - 6, y + h * 0.5 + 26]]);
    if (o.upper) {
      const ux = x + w * 0.2, uw = w * 0.6, uy = y - 150;
      fill(col, () => l.rect(ux, uy, uw, 90));
      fill(col, () => { l.moveTo(ux - 36, uy + 6); l.quadraticCurveTo(ux + uw * 0.3, uy - 46, ux + uw * 0.5, uy - 54); l.quadraticCurveTo(ux + uw * 0.7, uy - 46, ux + uw + 36, uy + 6); l.lineTo(ux + uw, uy + 8); l.lineTo(ux, uy + 8); });
      for (let a = 0; a < 6; a++) for (let b = 0; b < 3; b++) cut(() => l.arc(ux + 14 + (a * (uw - 28)) / 5, uy + 26 + b * 20, 5, 0, 7));
      for (let i = 0; i < Math.floor(uw / 16) - 1; i++) cut(() => l.arc(ux + 16 + i * 16, uy - 10, 5, Math.PI, 0));
    }
    if (o.sign) {
      // a hanging banner with the shop's character, cut through the leather
      const bx = x + w + 18, by = y + 20;
      line(col, 3, [[x + w, by - 4], [bx + 18, by - 4]]);
      fill(col, () => l.rect(bx, by, 36, 74));
      l.globalCompositeOperation = "destination-out";
      l.font = "30px 'STKaiti','KaiTi','Kaiti SC',serif";
      l.textAlign = "center";
      l.fillText(o.sign, bx + 18, by + 48);
      l.globalCompositeOperation = "source-over";
      for (let k = 0; k < 4; k++) line(col, 2, [[bx + 6 + k * 8, by + 74], [bx + 6 + k * 8, by + 86]]);
    }
  }
  function willow(x: number) {
    line(DARK, 16, [[x, 0], [x + 8, -110], [x - 6, -220], [x + 14, -300]]);
    line(DARK, 9, [[x - 2, -200], [x - 70, -270]]);
    line(DARK, 9, [[x + 8, -230], [x + 76, -290]]);
    for (let i = 0; i < 26; i++) {
      const sx = x + rr(-96, 100), sy = -rr(250, 310), len = rr(120, 230);
      line(LEAF, 5, [[sx, sy], [sx + rr(-10, 4), sy + len * 0.5], [sx + rr(-16, 6), sy + len]]);
      for (let k = 1; k < 6; k++) fill(LEAF, () => l.ellipse(sx + rr(-6, 6), sy + (len * k) / 6, 4, 9, rr(-0.6, 0.6), 0, 7));
    }
  }
  function lanterns(x: number, n: number, y: number) {
    for (let i = 0; i < n; i++) {
      const cx = x + i * 34;
      line(DARK, 1.5, [[cx, y - 20], [cx, y]]);
      fill("#b5541c", () => l.ellipse(cx, y + 14, 11, 15, 0, 0, 7));
      cutLine(1.2, [[cx - 9, y + 14], [cx + 9, y + 14]]);
      fill(DARK, () => { l.rect(cx - 6, y - 2, 12, 3); l.rect(cx - 6, y + 28, 12, 3); });
    }
  }
  function jars(x: number, n: number) {
    for (let i = 0; i < n; i++) {
      const cx = x + i * 30;
      fill(DARK, () => { l.moveTo(cx - 9, -36); l.quadraticCurveTo(cx - 18, -20, cx - 10, 0); l.lineTo(cx + 10, 0); l.quadraticCurveTo(cx + 18, -20, cx + 9, -36); });
      cut(() => l.rect(cx - 6, -22, 12, 7));
    }
  }

  const P = (id: string) => placeX(places.find((p) => p.id === id)!.x);

  // far layer: rooftops, trees
  lay(() => {
    willow(P("herbshop") + 230);
    willow(P("riceshop") + 230);
    willow(P("bridge") - 260);
    willow(P("lanternshop") + 240);
    willow(P("well") + 120);
    // temple: two-tier hall
    hall(P("temple") - 150, 300, 230, { upper: true, door: 1, col: OX, sign: SIGNS.temple });
    hall(P("herbshop") - 120, 230, 180, { door: 1, sign: SIGNS.herbshop });
    hall(P("riceshop") - 120, 230, 170, { door: 2, sign: SIGNS.riceshop });
    hall(P("teahouse") - 150, 270, 196, { upper: true, door: 1, sign: SIGNS.teahouse });
    hall(P("clothshop") - 120, 250, 200, { upper: true, door: 1, sign: SIGNS.clothshop });
    hall(P("lanternshop") - 110, 220, 176, { door: 0, sign: SIGNS.lanternshop });
    lanterns(P("lanternshop") - 90, 6, -176 + 26);
    hall(P("wineshop") - 120, 230, 172, { door: 2, col: OX, sign: SIGNS.wineshop });
    jars(P("wineshop") + 130, 3);
    // the well
    const wx = P("well") - 60;
    fill(DARK, () => { l.rect(wx - 30, -40, 60, 40); });
    line(DARK, 5, [[wx - 26, -40], [wx - 26, -100]]); line(DARK, 5, [[wx + 26, -40], [wx + 26, -100]]); line(DARK, 6, [[wx - 36, -100], [wx + 36, -100]]);
    cut(() => l.rect(wx - 22, -32, 44, 6));
  }, 3, 22, 0.5);

  // ground strip, broken by the canal under the bridge
  lay(() => {
    fill(DARK, () => { l.rect(0, 0, BRIDGE.x0 + 30, 26); l.rect(BRIDGE.x1 - 30, 0, WORLD_W - BRIDGE.x1 + 30, 26); });
    for (let x = 20; x < WORLD_W; x += 80) if (x < BRIDGE.x0 || x > BRIDGE.x1) cut(() => l.rect(x, 9, 44, 6));
  }, 1.6, 12, 0.92);

  // river along the front
  lay(() => {
    for (let b = 0; b < 3; b++) {
      const y = 70 + b * 46;
      fill("#245f58", () => {
        l.moveTo(0, y);
        for (let x = 0; x <= WORLD_W; x += 60) l.quadraticCurveTo(x + 30, y - 14, x + 60, y);
        l.lineTo(WORLD_W, y + 24);
        for (let x = WORLD_W; x >= 0; x -= 60) l.quadraticCurveTo(x - 30, y + 10, x - 60, y + 24);
      });
      for (let x = 30 + b * 20; x < WORLD_W; x += 60) cut(() => l.ellipse(x, y + 11, 14, 3, 0, 0, 7));
    }
  }, 2, 14, 0.5);

  // the bridge, and boats at the boatyard
  lay(() => {
    const x0 = BRIDGE.x0, x1 = BRIDGE.x1;
    fill(OX, () => {
      l.moveTo(x0 - 20, 26);
      for (let x = x0; x <= x1; x += 8) l.lineTo(x, groundAt(x));
      l.lineTo(x1 + 20, 26); l.lineTo(x1 - 70, 26);
      l.quadraticCurveTo((x0 + x1) / 2, -BRIDGE.h - 20, x0 + 70, 26);
    });
    for (let x = x0 + 30; x <= x1 - 30; x += 28) fill(OX, () => l.rect(x - 4, groundAt(x) - 44, 8, 46));
    line(OX, 8, Array.from({ length: Math.floor((x1 - x0 - 60) / 8) + 1 }, (_, i) => [x0 + 30 + i * 8, groundAt(x0 + 30 + i * 8) - 42]));
    for (let x = x0 + 44; x <= x1 - 40; x += 28) cut(() => l.ellipse(x, groundAt(x) - 18, 7, 11, 0, 0, 7));
    for (let x = x0 + 40; x < x1 - 40; x += 22) cut(() => l.arc(x, groundAt(x) + 14, 4, 0, 7));
    // boats
    const px = P("pier");
    for (const [bx, s] of [[px - 60, 1], [px + 140, 0.8]] as const) {
      fill(OX, () => { l.moveTo(bx - 110 * s, 60); l.quadraticCurveTo(bx, 110 * s + 40, bx + 120 * s, 50); l.lineTo(bx + 90 * s, 74); l.lineTo(bx - 90 * s, 78); });
      for (let x = bx - 80 * s; x < bx + 90 * s; x += 22) cut(() => l.ellipse(x, 84, 6, 3, 0, 0, 7));
      fill(DARK, () => { l.moveTo(bx - 40 * s, 62); l.quadraticCurveTo(bx, 10, bx + 40 * s, 62); });
    }
    // a boat shed on stilts
    fill(DARK, () => { l.rect(px - 130, -120, 120, 120); });
    fill(DARK, () => { l.moveTo(px - 160, -110); l.lineTo(px - 70, -170); l.lineTo(px + 20, -110); });
    for (let i = 0; i < 6; i++) cutLine(3, [[px - 120 + i * 20, -110], [px - 120 + i * 20, -10]]);
  }, 1.8, 14, 0.92);

  return out;
}

// The lamp-lit cloth, screen sized; it does not move with the camera.
export function paintCloth(W: number, H: number) {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lamp = g.createRadialGradient(W * 0.5, H * 0.42, 50, W * 0.5, H * 0.46, Math.max(W, H) * 0.72);
  lamp.addColorStop(0, "#fff5d8"); lamp.addColorStop(0.3, "#f6e0ae"); lamp.addColorStop(0.62, "#dcb06c"); lamp.addColorStop(0.88, "#9d6c34"); lamp.addColorStop(1, "#5f3b18");
  g.fillStyle = lamp; g.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 3) { g.strokeStyle = `rgba(90,55,20,${0.02 + r() * 0.05})`; g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
  for (let x = 0; x < W; x += 3) { g.strokeStyle = `rgba(255,244,214,${0.02 + r() * 0.04})`; g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
  return c;
}

export function paintVignette(W: number, H: number) {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.72);
  gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(20,10,4,.72)");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return c;
}
