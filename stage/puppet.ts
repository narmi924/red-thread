// A shadow puppet: separate leather pieces joined at waist, neck, shoulders, elbows and hips,
// worked from below by a neck rod and two hand rods. Rig units: about 210 tall, feet at y = 0.
import { cutPiece, place, Leather, type Ctx, type Piece } from "./leather.ts";

export type Hat = "bun" | "cap" | "straw" | "band" | "official" | "bald" | "tuft" | "elder" | "pin";

export type Look = {
  name: string;
  dyed: boolean;       // dyed translucent hide in the house colour, or near-black hide with a coloured sash
  headScale: number;   // bigger heads read better when the figures are small
  lattice: number;     // spacing of the punched lattice; 0 = none
  hollowFace: boolean; // traditional open face: only the outline, eye and brow are leather
};

export const LOOKS: Record<string, Look> = {
  lantern: { name: "Lantern leather", dyed: true, headScale: 1.2, lattice: 5, hollowFace: true },
  lace: { name: "Black lace", dyed: false, headScale: 1.1, lattice: 4, hollowFace: true },
  folk: { name: "Big-head folk", dyed: true, headScale: 1.55, lattice: 11, hollowFace: false },
};

export type Costume = { color: string; hat: Hat; female: boolean; child: boolean; old: boolean };

export type Pose = {
  lean: number;          // waist bend, forward positive (radians)
  nod: number;           // head bend, forward positive
  near: [number, number]; // shoulder and elbow, measured from hanging straight down, forward positive
  far: [number, number];
  legs: [number, number]; // near and far leg swing, forward positive
  bob: number;           // lift off the ground, rig units
};

export const REST: Pose = { lean: 0, nod: 0, near: [0.25, 0.35], far: [0.1, 0.25], legs: [0, 0], bob: 0 };

const INK = "#1d130c";

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

export type Rig = {
  costume: Costume;
  look: Look;
  skirt: Piece; torso: Piece; head: Piece;
  upper: Piece; fore: Piece; upperFar: Piece; foreFar: Piece;
  leg: Piece;
};

const S = 2; // pixels per rig unit inside the cut pieces; puppets are drawn at most about this size

export function makeRig(costume: Costume, look: Look): Rig {
  const robe = look.dyed ? costume.color : "#2a1c12";
  const trim = look.dyed ? shade(costume.color, 0.55) : costume.color;
  const far = look.dyed ? shade(costume.color, 0.72) : "#24170f";
  const L = look.lattice;
  const hemY = costume.female ? 92 : 84;

  const skirt = cutPiece({ x0: -42, y0: -2, x1: 46, y1: hemY + 4 }, S, (l) => {
    const shape = (c: Ctx) => {
      c.moveTo(-16, 0); c.lineTo(17, 0);
      c.quadraticCurveTo(27, hemY * 0.55, costume.female ? 44 : 38, hemY);
      c.lineTo(costume.female ? -40 : -34, hemY);
      c.quadraticCurveTo(-25, hemY * 0.55, -16, 0);
    };
    l.fill(robe, shape);
    l.edge(trim, 3, shape);
    if (L) l.lattice(shape, -40, 10, 44, hemY - 14, L, L * 0.32);
    l.cutLine(1.6, [[-34, hemY - 8], [38, hemY - 8]]);
    for (let x = -30; x < 36; x += 8) l.cut((c) => c.arc(x, hemY - 3.5, 1.8, 0, 7));
    if (!look.dyed) l.fill(costume.color, (c) => c.rect(-15, 0, 32, 7));
  });

  const torso = cutPiece({ x0: -22, y0: -64, x1: 22, y1: 2 }, S, (l) => {
    const shape = (c: Ctx) => {
      c.moveTo(-15, 0); c.lineTo(15, 0); c.lineTo(18, -44);
      c.quadraticCurveTo(15, -57, 6, -61); c.lineTo(-8, -61);
      c.quadraticCurveTo(-19, -55, -19, -44); c.closePath();
    };
    l.fill(robe, shape);
    l.edge(trim, 3, shape);
    if (L) l.lattice(shape, -18, -40, 18, -10, L, L * 0.32);
    l.fill(look.dyed ? trim : costume.color, (c) => c.rect(-16, -8, 33, 8)); // belt
    l.cutLine(1.4, [[-14, -4], [16, -4]]);
    l.cutLine(1.6, [[-4, -60], [12, -36]]); // crossed collar
    l.cutLine(1.6, [[8, -60], [2, -46]]);
  });

  const hs = look.headScale * (costume.child ? 1.12 : 1);
  const head = cutPiece({ x0: -34 * hs, y0: -82 * hs, x1: 34 * hs, y1: 6 }, S, (l) => {
    l.c.scale(hs, hs);
    const head = (c: Ctx) => {
      c.moveTo(-6, 3); c.lineTo(-7, -8);
      c.quadraticCurveTo(-17, -20, -14, -32);
      c.quadraticCurveTo(-8, -43, 4, -40);
      c.quadraticCurveTo(11, -37, 12, -29);
      c.lineTo(17.5, -19.5); c.lineTo(13.5, -17);
      c.lineTo(14.2, -14.8); c.lineTo(12.6, -13.6); c.lineTo(13.6, -12);
      c.quadraticCurveTo(13, -7.5, 9.5, -6.5);
      c.quadraticCurveTo(5, -5, 4.5, 3);
      c.closePath();
    };
    l.fill(INK, head);
    if (look.hollowFace) {
      // the open face: light passes through, only a fine rim of leather draws the profile
      l.cut((c) => {
        c.moveTo(-3, -33); c.lineTo(9.6, -31); c.lineTo(15.4, -19.9); c.lineTo(11.9, -17.6);
        c.lineTo(12.5, -14.7); c.lineTo(11.1, -13.4); c.lineTo(11.9, -12.1);
        c.quadraticCurveTo(11.3, -9, 8.6, -8.3); c.quadraticCurveTo(3, -7.6, 0, -11);
        c.quadraticCurveTo(-3, -16, -3, -22); c.closePath();
      });
      l.fill(INK, (c) => c.ellipse(-1.5, -20, 2.2, 3.4, 0, 0, 7)); // ear
      l.stroke(INK, 1.5, [[3, -27.5], [9.5, -28.2]]); // brow
      l.fill(INK, (c) => { c.moveTo(3.5, -24.6); c.quadraticCurveTo(6.5, -26.4, 9.6, -24.4); c.quadraticCurveTo(6.5, -23.4, 3.5, -24.6); }); // eye
      l.stroke(INK, 1, [[9.5, -13.4], [12, -13.5]]); // mouth
    } else {
      l.cut((c) => c.ellipse(6, -24.5, 2.6, 1.3, 0, 0, 7));
      l.cutLine(1.2, [[2, -28], [10, -29]]);
    }
    if (costume.old) l.fill(INK, (c) => { c.moveTo(4, -10); c.quadraticCurveTo(14, -4, 6, 12); c.quadraticCurveTo(4, 2, 0, -6); });
    drawHat(l, costume, robe, trim);
  });

  const sleeve = (color: string, edge: string) => (l: Leather) => {
    const s = (c: Ctx) => { c.moveTo(-6, -3); c.lineTo(6, -3); c.lineTo(7, 31); c.lineTo(-7, 31); c.closePath(); };
    l.fill(color, s);
    l.edge(edge, 2.5, s);
    l.cutLine(1.3, [[-4, 24], [5, 24]]);
  };
  const forearm = (color: string, edge: string) => (l: Leather) => {
    const s = (c: Ctx) => { c.moveTo(-6, -3); c.lineTo(6, -3); c.lineTo(10, 24); c.quadraticCurveTo(0, 29, -9, 24); c.closePath(); };
    l.fill(color, s);
    l.edge(edge, 2.5, s);
    l.cutLine(1.2, [[-6, 20], [8, 20]]);
    l.fill(INK, (c) => { c.ellipse(1, 30, 3.6, 4.6, 0, 0, 7); }); // hand
  };
  const upper = cutPiece({ x0: -9, y0: -5, x1: 9, y1: 33 }, S, sleeve(robe, trim));
  const fore = cutPiece({ x0: -11, y0: -5, x1: 12, y1: 36 }, S, forearm(robe, trim));
  const upperFar = cutPiece({ x0: -9, y0: -5, x1: 9, y1: 33 }, S, sleeve(far, shade(far, 0.7)));
  const foreFar = cutPiece({ x0: -11, y0: -5, x1: 12, y1: 36 }, S, forearm(far, shade(far, 0.7)));

  // Only the shin and boot: the robe hides the rest, and translucent leather would show a dark bar through it.
  const leg = cutPiece({ x0: -9, y0: 66, x1: 20, y1: 96 }, S, (l) => {
    l.fill(INK, (c) => { c.moveTo(-5, 70); c.lineTo(5, 70); c.lineTo(6, 84); c.lineTo(17, 88); c.quadraticCurveTo(19, 93, 12, 93); c.lineTo(-7, 93); c.closePath(); });
    l.cutLine(1.2, [[-4, 81], [5, 81]]);
  });

  return { costume, look, skirt, torso, head, upper, fore, upperFar, foreFar, leg };
}

function drawHat(l: Leather, k: Costume, robe: string, trim: string) {
  const hatColor = k.hat === "straw" ? "#b8892c" : INK;
  switch (k.hat) {
    case "bun":
    case "pin":
      l.fill(INK, (c) => { c.ellipse(-12, -38, 10, 9, 0.3, 0, 7); c.ellipse(-4, -42, 11, 5, 0, 0, 7); });
      l.cut((c) => c.arc(-12, -38, 2.4, 0, 7));
      l.stroke(k.hat === "pin" ? robe : trim, 1.8, [[-26, -46], [2, -34]]);
      l.fill(k.hat === "pin" ? robe : trim, (c) => c.arc(-25, -46, 2.8, 0, 7));
      break;
    case "cap":
      l.fill(INK, (c) => { c.moveTo(-15, -30); c.quadraticCurveTo(-14, -50, 2, -50); c.quadraticCurveTo(13, -48, 12, -32); c.closePath(); });
      l.stroke(INK, 3, [[-12, -36], [-30, -30]]);
      l.cutLine(1.2, [[-12, -38], [10, -38]]);
      break;
    case "straw":
      l.fill(hatColor, (c) => { c.moveTo(-32, -30); c.lineTo(-2, -58); c.lineTo(30, -30); c.quadraticCurveTo(0, -36, -32, -30); });
      for (let i = 0; i < 6; i++) l.cutLine(1, [[-2, -55], [-26 + i * 10, -32]]);
      break;
    case "band":
      l.fill(INK, (c) => { c.moveTo(-16, -30); c.quadraticCurveTo(-12, -46, 2, -44); c.quadraticCurveTo(11, -42, 11, -33); c.closePath(); });
      l.fill(robe, (c) => c.rect(-16, -36, 27, 5));
      l.stroke(robe, 2.5, [[-15, -34], [-26, -22]]);
      break;
    case "official":
      l.fill(INK, (c) => { c.moveTo(-16, -30); c.lineTo(-14, -54); c.lineTo(10, -54); c.lineTo(12, -30); c.closePath(); });
      l.stroke(INK, 2.6, [[-14, -42], [-34, -46]]);
      l.stroke(INK, 2.6, [[10, -42], [30, -46]]);
      l.fill(robe, (c) => c.rect(-13, -40, 22, 4));
      break;
    case "bald":
      l.cut((c) => c.arc(-4, -32, 1.6, 0, 7));
      break;
    case "tuft":
      l.fill(INK, (c) => { c.ellipse(-4, -44, 5, 4, 0, 0, 7); });
      l.stroke(robe, 2, [[-8, -42], [-14, -46]]);
      break;
    case "elder":
      l.fill("#d8cfb8", (c) => { c.ellipse(-10, -38, 9, 7, 0.2, 0, 7); });
      l.stroke(INK, 1.2, [[-18, -38], [-2, -38]]);
      break;
  }
}

// Draw one puppet. pass "shadow" first for everyone, then "body", so shadows never sit on top of leather.
export function drawPuppet(g: Ctx, rig: Rig, pose: Pose, x: number, y: number, dir: 1 | -1, size: number, pass: "shadow" | "body", depth = 10) {
  const k = rig.costume;
  const sz = size * (k.child ? 0.74 : 1) * (k.old ? 0.96 : 1);
  const sh = pass === "shadow";
  const groundY = y - pose.bob * sz;
  // positions in rig units relative to the feet, then mapped to the screen
  const hip = { x: 0, y: -90 };
  const T = (px: number, py: number) => ({ x: x + dir * px * sz, y: groundY + py * sz });
  const rot = (px: number, py: number, a: number, cx: number, cy: number) => {
    const dx = px - cx, dy = py - cy, c = Math.cos(a), s = Math.sin(a);
    return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
  };
  const lean = pose.lean;
  const shoulderN = rot(4, -134, lean, hip.x, hip.y);
  const shoulderF = rot(-2, -136, lean, hip.x, hip.y);
  const neck = rot(1, -150, lean, hip.x, hip.y);
  const armPts = (sh0: { x: number; y: number }, [s, e]: [number, number]) => {
    const elbow = { x: sh0.x + Math.sin(s) * 30, y: sh0.y + Math.cos(s) * 30 };
    const hand = { x: elbow.x + Math.sin(s + e) * 30, y: elbow.y + Math.cos(s + e) * 30 };
    return { elbow, hand };
  };
  const aN = armPts(shoulderN, pose.near);
  const aF = armPts(shoulderF, pose.far);

  const put = (p: Piece, at: { x: number; y: number }, r: number) => {
    const s = T(at.x, at.y);
    place(g, p, s.x, s.y, r, dir, sz, sh, depth);
  };
  put(rig.upperFar, shoulderF, -pose.far[0]);
  put(rig.foreFar, aF.elbow, -(pose.far[0] + pose.far[1]));
  put(rig.leg, { x: hip.x - 3, y: hip.y }, -pose.legs[1]);
  put(rig.leg, { x: hip.x + 3, y: hip.y }, -pose.legs[0]);
  put(rig.skirt, hip, -(pose.legs[0] - pose.legs[1]) * 0.08);
  put(rig.torso, hip, lean);
  put(rig.head, neck, lean + pose.nod);
  put(rig.upper, shoulderN, -pose.near[0]);
  put(rig.fore, aN.elbow, -(pose.near[0] + pose.near[1]));

  return { near: T(aN.hand.x, aN.hand.y), far: T(aF.hand.x, aF.hand.y), neck: T(neck.x, neck.y), top: T(neck.x, neck.y - 70) };
}

// The rods that work a puppet from below the stage.
export function drawRods(g: Ctx, hands: { near: { x: number; y: number }; far: { x: number; y: number }; neck: { x: number; y: number } }, bottom: number, sway: number) {
  g.save();
  g.globalCompositeOperation = "multiply";
  g.strokeStyle = "rgba(30,18,10,0.42)";
  g.lineCap = "round";
  for (const [p, w, lean] of [[hands.neck, 2.2, 0.06], [hands.near, 1.5, 0.16]] as const) {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x + (bottom - p.y) * (lean + sway), bottom);
    g.stroke();
  }
  g.restore();
}
