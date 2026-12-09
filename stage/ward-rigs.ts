// Ward costumes cut with the stage's own leather code: the same rig, pivots, lattice and hollow face as
// the town puppets, re-cut for a hospital. Colours mean something:
//   LINEN  undyed pale hide: hospital linen, so white uniforms, sheets and pillows
//   GOWN   faded green dye: the patients' gowns
//   STREET near-black hide: the admin staff's own clothes, not a uniform
//   PAPER  pale card: the admin staff's folders
import { cutPiece, place, type Ctx, type Piece, type Leather } from "./leather.ts";
import { makeRig, drawPuppet, LOOKS, REST, type Rig, type Pose, type Costume } from "./puppet.ts";
import type { Role } from "../web/ward-play.ts";

export const INK = "#1d130c";
export const LINEN = "#e4d3ad";
export const LINEN_EDGE = "#8a6a44";
export const GOWN = "#6f927a";
export const GOWN_EDGE = "#3f5a47";
export const STREET = "#2c1f16";
export const PAPER = "#f3ead2";
export const DARK = "#2b160c";
export const RED = "#c81d12";

const look = LOOKS.lantern;
const S = 2;
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

type Head = "nurse" | "nurseBun" | "doc" | "docGlasses" | "docBun" | "admBob" | "admBun" | "admMan" | "elder" | "bald" | "nightcap";

// the profile head of puppet.ts, with hospital headwear
function cutHead(hat: Head, old: boolean, child = false) {
  const hs = look.headScale * (child ? 1.12 : 1);
  return cutPiece({ x0: -34 * hs, y0: -82 * hs, x1: 34 * hs, y1: 6 }, S, (l) => {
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
    l.cut((c) => {
      c.moveTo(-3, -33); c.lineTo(9.6, -31); c.lineTo(15.4, -19.9); c.lineTo(11.9, -17.6);
      c.lineTo(12.5, -14.7); c.lineTo(11.1, -13.4); c.lineTo(11.9, -12.1);
      c.quadraticCurveTo(11.3, -9, 8.6, -8.3); c.quadraticCurveTo(3, -7.6, 0, -11);
      c.quadraticCurveTo(-3, -16, -3, -22); c.closePath();
    });
    l.fill(INK, (c) => c.ellipse(-1.5, -20, 2.2, 3.4, 0, 0, 7)); // ear
    l.stroke(INK, 1.5, [[3, -27.5], [9.5, -28.2]]); // brow
    l.fill(INK, (c) => { c.moveTo(3.5, -24.6); c.quadraticCurveTo(6.5, -26.4, 9.6, -24.4); c.quadraticCurveTo(6.5, -23.4, 3.5, -24.6); });
    l.stroke(INK, 1, [[9.5, -13.4], [12, -13.5]]);
    if (old) {
      // lines of age: a furrowed cheek and a sunken mouth
      l.stroke(INK, 0.9, [[5, -19], [8, -15], [8.5, -11]]);
      l.stroke(INK, 0.8, [[1, -30], [8, -31]]);
    }
    switch (hat) {
      case "nurse":
      case "nurseBun": {
        if (hat === "nurseBun") { l.fill(INK, (c) => c.ellipse(-14, -30, 7, 7, 0.3, 0, 7)); l.cut((c) => c.arc(-14, -30, 1.8, 0, 7)); }
        // a folded linen cap sitting back on the crown
        const cap = (c: Ctx) => { c.moveTo(-17, -33); c.lineTo(-13, -51); c.quadraticCurveTo(-2, -56, 9, -50); c.lineTo(9, -38); c.quadraticCurveTo(-4, -43, -17, -33); };
        l.fill(LINEN, cap);
        l.edge(LINEN_EDGE, 2.2, cap);
        l.stroke(LINEN_EDGE, 1.3, [[-14, -45], [7, -46]]); // the fold
        l.cut((c) => c.arc(-2, -49, 1.4, 0, 7));
        l.cut((c) => c.arc(3, -49, 1.4, 0, 7));
        break;
      }
      case "doc":
      case "docGlasses":
        // short, combed hair: a parting cut through
        l.fill(INK, (c) => { c.moveTo(-15, -28); c.quadraticCurveTo(-13, -44, 2, -44); c.quadraticCurveTo(12, -43, 12, -33); c.quadraticCurveTo(0, -38, -15, -28); });
        l.cutLine(1.1, [[-8, -41], [6, -41]]);
        if (hat === "docGlasses") {
          l.stroke(INK, 1.3, [[2, -24.5], [-2, -22]]);
          l.stroke(INK, 1.4, [[3.2, -21.5], [3.2, -27.5], [10.5, -27.5], [10.5, -21.5], [3.2, -21.5]]);
        }
        break;
      case "docBun":
        l.fill(INK, (c) => { c.ellipse(-12, -36, 8, 8, 0.3, 0, 7); });
        l.cut((c) => c.arc(-12, -36, 2, 0, 7));
        l.stroke(INK, 1.3, [[3.2, -21.5], [3.2, -27.5], [10.5, -27.5], [10.5, -21.5], [3.2, -21.5]]);
        break;
      case "admBob":
        // a bob, cut square at the jaw
        l.fill(INK, (c) => { c.moveTo(-16, -8); c.quadraticCurveTo(-20, -40, 0, -43); c.quadraticCurveTo(11, -42, 12, -32); c.lineTo(-2, -34); c.lineTo(-4, -8); c.closePath(); });
        l.cutLine(1, [[-14, -14], [-6, -14]]);
        break;
      case "admBun":
        l.fill(INK, (c) => { c.ellipse(-13, -40, 8, 6, 0.6, 0, 7); });
        l.stroke(PAPER, 1.6, [[-22, -46], [-4, -36]]); // a pencil through the bun
        break;
      case "admMan":
        l.fill(INK, (c) => { c.moveTo(-15, -26); c.quadraticCurveTo(-12, -43, 3, -42); c.quadraticCurveTo(11, -40, 11, -34); c.quadraticCurveTo(0, -37, -15, -26); });
        l.stroke(INK, 1.3, [[3.2, -21.5], [3.2, -27.5], [10.5, -27.5], [10.5, -21.5], [3.2, -21.5]]);
        break;
      case "elder":
        // white hair pinned in a low bun
        l.fill(LINEN, (c) => { c.moveTo(-15, -25); c.quadraticCurveTo(-14, -42, 2, -42); c.quadraticCurveTo(10, -41, 11, -34); c.quadraticCurveTo(-2, -38, -15, -25); });
        l.fill(LINEN, (c) => c.ellipse(-15, -27, 6.5, 6, 0.3, 0, 7));
        l.edge(LINEN_EDGE, 1.4, (c) => c.ellipse(-15, -27, 6.5, 6, 0.3, 0, 7));
        l.cutLine(0.9, [[-12, -38], [4, -39]]);
        break;
      case "bald":
        // a fringe of white hair round the back of a bald head
        l.fill(LINEN, (c) => { c.moveTo(-15, -16); c.quadraticCurveTo(-18, -28, -12, -34); c.lineTo(-9, -31); c.quadraticCurveTo(-12, -24, -8, -14); c.closePath(); });
        l.cut((c) => c.arc(-4, -36, 1.4, 0, 7));
        break;
      case "nightcap":
        l.fill(LINEN, (c) => { c.moveTo(-16, -28); c.quadraticCurveTo(-12, -46, 4, -44); c.quadraticCurveTo(10, -42, 11, -35); c.quadraticCurveTo(-2, -39, -16, -28); });
        l.edge(LINEN_EDGE, 1.6, (c) => { c.moveTo(-16, -28); c.quadraticCurveTo(-12, -46, 4, -44); c.quadraticCurveTo(10, -42, 11, -35); c.quadraticCurveTo(-2, -39, -16, -28); });
        break;
    }
  });
}

const torsoShape = (c: Ctx) => {
  c.moveTo(-15, 0); c.lineTo(15, 0); c.lineTo(18, -44);
  c.quadraticCurveTo(15, -57, 6, -61); c.lineTo(-8, -61);
  c.quadraticCurveTo(-19, -55, -19, -44); c.closePath();
};

function sleeveLong(color: string, edge: string) {
  return {
    upper: cutPiece({ x0: -9, y0: -5, x1: 9, y1: 33 }, S, (l) => {
      const s = (c: Ctx) => { c.moveTo(-6, -3); c.lineTo(6, -3); c.lineTo(7, 31); c.lineTo(-7, 31); c.closePath(); };
      l.fill(color, s); l.edge(edge, 2.5, s); l.cutLine(1.3, [[-4, 24], [5, 24]]);
    }),
    fore: cutPiece({ x0: -11, y0: -5, x1: 12, y1: 36 }, S, (l) => {
      const s = (c: Ctx) => { c.moveTo(-6, -3); c.lineTo(6, -3); c.lineTo(9, 22); c.quadraticCurveTo(0, 26, -8, 22); c.closePath(); };
      l.fill(color, s); l.edge(edge, 2.5, s); l.cutLine(1.2, [[-6, 18], [8, 18]]);
      l.fill(INK, (c) => { c.ellipse(1, 28, 3.6, 4.6, 0, 0, 7); });
    }),
  };
}
// a short sleeve, then the bare arm in ink
function sleeveShort(color: string, edge: string) {
  return {
    upper: cutPiece({ x0: -9, y0: -5, x1: 9, y1: 33 }, S, (l) => {
      const s = (c: Ctx) => { c.moveTo(-7, -3); c.lineTo(7, -3); c.lineTo(8, 14); c.lineTo(-8, 14); c.closePath(); };
      l.fill(INK, (c) => { c.moveTo(-4.5, 10); c.lineTo(4.5, 10); c.lineTo(4, 31); c.lineTo(-4, 31); c.closePath(); });
      l.fill(color, s); l.edge(edge, 2.2, s);
    }),
    fore: cutPiece({ x0: -11, y0: -5, x1: 12, y1: 36 }, S, (l) => {
      l.fill(INK, (c) => { c.moveTo(-4, -2); c.lineTo(4, -2); c.lineTo(3.6, 25); c.lineTo(-2.8, 25); c.closePath(); });
      l.fill(INK, (c) => { c.ellipse(1, 28, 3.6, 4.6, 0, 0, 7); });
    }),
  };
}

const variantOf = (id: number) => (id * 2654435761) >>> 0;

export type WardRig = Rig & { role: Role; papers?: Piece };

export function wardRig(role: Role, id: number): WardRig {
  const v = variantOf(id);
  const female = role === "NUR" ? v % 10 < 8 : role === "ADM" ? v % 10 < 7 : v % 2 === 0;
  const costume: Costume = { color: role === "PAT" ? GOWN : role === "ADM" ? STREET : LINEN, hat: "bald", female, child: false, old: role === "PAT" };
  const base = makeRig(costume, look);
  const L = look.lattice;
  let skirt: Piece, torso: Piece, head: Piece, arms: { upper: Piece; fore: Piece }, armsFar: { upper: Piece; fore: Piece }, leg = base.leg;
  let papers: Piece | undefined;

  if (role === "PAT") {
    const hem = 58;
    // the gown: knee length, a small printed pattern punched through, tied at the back
    skirt = cutPiece({ x0: -36, y0: -2, x1: 40, y1: hem + 4 }, S, (l) => {
      const s = (c: Ctx) => { c.moveTo(-16, 0); c.lineTo(17, 0); c.quadraticCurveTo(24, hem * 0.55, 30, hem); c.lineTo(-28, hem); c.quadraticCurveTo(-22, hem * 0.55, -16, 0); };
      l.fill(GOWN, s); l.edge(GOWN_EDGE, 3, s);
      for (let y = 8; y < hem - 6; y += 9) for (let x = -24 + ((y / 9) % 2) * 4.5; x < 28; x += 9) l.cut((c) => c.arc(x, y, 1.3, 0, 7));
      l.cutLine(1.4, [[-26, hem - 5], [28, hem - 5]]);
    });
    torso = cutPiece({ x0: -22, y0: -64, x1: 22, y1: 2 }, S, (l) => {
      l.fill(GOWN, torsoShape); l.edge(GOWN_EDGE, 3, torsoShape);
      for (let y = -52; y < -4; y += 9) for (let x = -14 + ((y / 9) % 2) * 4.5; x < 16; x += 9) l.cut((c) => c.arc(x, y, 1.3, 0, 7));
      l.cut((c) => { c.moveTo(-2, -61); c.quadraticCurveTo(6, -52, 12, -61); }); // round neck
      for (const y of [-48, -28]) l.cutLine(1.2, [[-17, y], [-12, y + 2]]); // ties at the back
    });
    head = cutHead(female ? "elder" : "bald", true);
    arms = sleeveShort(GOWN, GOWN_EDGE);
    armsFar = sleeveShort(shade(GOWN, 0.78), shade(GOWN_EDGE, 0.8));
    // bare shins and felt slippers
    leg = cutPiece({ x0: -9, y0: 50, x1: 22, y1: 96 }, S, (l) => {
      l.fill(INK, (c) => { c.moveTo(-3, 52); c.lineTo(3, 52); c.lineTo(3.5, 84); c.lineTo(-3.5, 84); c.closePath(); });
      l.fill(INK, (c) => { c.moveTo(-6, 83); c.quadraticCurveTo(6, 80, 16, 88); c.quadraticCurveTo(18, 93, 12, 93); c.lineTo(-7, 93); c.closePath(); });
      l.cutLine(1, [[-4, 88], [10, 88]]);
    });
  } else if (role === "NUR") {
    // tunic and trousers in linen, a fob watch pinned at the chest, a cap
    skirt = cutPiece({ x0: -30, y0: -2, x1: 32, y1: 90 }, S, (l) => {
      const trousers = (c: Ctx) => { c.moveTo(-15, 20); c.lineTo(15, 20); c.lineTo(16, 86); c.lineTo(-15, 86); c.closePath(); };
      l.fill(shade(LINEN, 0.94), trousers); l.edge(LINEN_EDGE, 2.4, trousers);
      l.cutLine(1.2, [[0, 34], [1, 84]]);
      const tunic = (c: Ctx) => { c.moveTo(-16, 0); c.lineTo(17, 0); c.quadraticCurveTo(21, 16, 22, 32); c.lineTo(-21, 32); c.quadraticCurveTo(-20, 16, -16, 0); };
      l.fill(LINEN, tunic); l.edge(LINEN_EDGE, 2.6, tunic);
      if (L) l.lattice(tunic, -18, 6, 20, 24, L, L * 0.3);
      l.cutLine(1.2, [[4, 12], [15, 12]]); // pocket
      l.cutLine(1.2, [[4, 12], [4, 22]]); l.cutLine(1.2, [[15, 12], [15, 22]]);
    });
    torso = cutPiece({ x0: -22, y0: -64, x1: 22, y1: 2 }, S, (l) => {
      l.fill(LINEN, torsoShape); l.edge(LINEN_EDGE, 3, torsoShape);
      if (L) l.lattice(torsoShape, -17, -38, 16, -12, L, L * 0.3);
      l.cut((c) => { c.moveTo(3, -61); c.lineTo(10, -48); c.lineTo(15, -59); c.closePath(); }); // V neck
      l.cutLine(1.3, [[-14, -4], [16, -4]]);
      // fob watch: a ring hanging from a pin
      l.stroke(INK, 1.2, [[10, -42], [11, -36]]);
      l.fill(INK, (c) => c.arc(11, -32, 4, 0, 7)); l.cut((c) => c.arc(11, -32, 2.3, 0, 7));
    });
    head = cutHead(female ? (v % 2 ? "nurseBun" : "nurse") : "nurse", false);
    arms = sleeveShort(LINEN, LINEN_EDGE);
    armsFar = sleeveShort(shade(LINEN, 0.84), shade(LINEN_EDGE, 0.85));
  } else if (role === "MED") {
    // a long white coat, open over dark clothes; stethoscope round the neck, pens in the breast pocket
    const hem = 66;
    skirt = cutPiece({ x0: -36, y0: -2, x1: 36, y1: 90 }, S, (l) => {
      l.fill(STREET, (c) => { c.moveTo(-13, 0); c.lineTo(15, 0); c.lineTo(15, 86); c.lineTo(-12, 86); c.closePath(); });
      l.cutLine(1, [[2, hem + 4], [2, 84]]);
      const coat = (c: Ctx) => { c.moveTo(-17, 0); c.lineTo(11, 0); c.quadraticCurveTo(13, hem * 0.5, 16, hem); c.lineTo(-27, hem); c.quadraticCurveTo(-22, hem * 0.5, -17, 0); };
      l.fill(LINEN, coat); l.edge(LINEN_EDGE, 2.8, coat);
      if (L) l.lattice(coat, -24, 30, 12, hem - 12, L, L * 0.3);
      l.cutLine(1.2, [[-8, 12], [7, 12]]); l.cutLine(1.2, [[-8, 12], [-8, 24]]); l.cutLine(1.2, [[7, 12], [7, 24]]);
      l.cutLine(1.3, [[-24, hem - 5], [13, hem - 5]]);
    });
    torso = cutPiece({ x0: -24, y0: -64, x1: 24, y1: 2 }, S, (l) => {
      l.fill(LINEN, torsoShape); l.edge(LINEN_EDGE, 3, torsoShape);
      // the open front: dark shirt and tie
      l.fill(STREET, (c) => { c.moveTo(5, -61); c.lineTo(15, -57); c.lineTo(18, -44); c.lineTo(15, 0); c.lineTo(11, 0); c.quadraticCurveTo(12, -30, 5, -61); });
      l.cutLine(1.4, [[6, -60], [11, -44], [11, -2]]); // lapel
      if (L) l.lattice(torsoShape, -17, -36, 6, -12, L, L * 0.3);
      // breast pocket with two pens
      l.cutLine(1.1, [[-6, -38], [4, -38]]);
      l.stroke(INK, 1.6, [[-3, -38], [-3, -44]]); l.stroke(INK, 1.6, [[1, -38], [1.5, -43]]);
      // stethoscope round the neck
      l.stroke(INK, 2.2, [[-10, -60], [-12, -52], [-4, -48], [6, -50], [12, -44], [14, -34]]);
      l.fill(INK, (c) => c.arc(14, -31, 3.8, 0, 7)); l.cut((c) => c.arc(14, -31, 1.8, 0, 7));
    });
    head = cutHead(female ? "docBun" : v % 2 ? "docGlasses" : "doc", false);
    arms = sleeveLong(LINEN, LINEN_EDGE);
    armsFar = sleeveLong(shade(LINEN, 0.84), shade(LINEN_EDGE, 0.85));
  } else {
    // admin: their own dark clothes, a pale collar, a folder of papers
    const hem = female ? 64 : 86;
    skirt = cutPiece({ x0: -34, y0: -2, x1: 36, y1: 90 }, S, (l) => {
      const s = female
        ? (c: Ctx) => { c.moveTo(-15, 0); c.lineTo(16, 0); c.quadraticCurveTo(20, hem * 0.5, 22, hem); c.lineTo(-20, hem); c.quadraticCurveTo(-18, hem * 0.5, -15, 0); }
        : (c: Ctx) => { c.moveTo(-14, 0); c.lineTo(15, 0); c.lineTo(15, 86); c.lineTo(-13, 86); c.closePath(); };
      l.fill(STREET, s);
      if (L) l.lattice(s, -18, 10, 18, hem - 12, L + 2, (L + 2) * 0.28);
      l.cutLine(1.3, [[-16, hem - 5], [18, hem - 5]]);
      if (female) l.fill(INK, (c) => { c.moveTo(-3, hem); c.lineTo(3, hem); c.lineTo(3, 84); c.lineTo(-3, 84); c.closePath(); });
    });
    torso = cutPiece({ x0: -22, y0: -64, x1: 22, y1: 2 }, S, (l) => {
      l.fill(STREET, torsoShape);
      if (L) l.lattice(torsoShape, -17, -40, 16, -12, L + 2, (L + 2) * 0.28);
      l.fill(PAPER, (c) => { c.moveTo(-2, -61); c.lineTo(8, -61); c.lineTo(11, -50); c.lineTo(4, -54); c.closePath(); }); // shirt collar
      l.cutLine(1.4, [[-14, -4], [16, -4]]);
      for (let y = -46; y < -6; y += 8) l.cut((c) => c.arc(13, y, 1.2, 0, 7)); // cardigan buttons
    });
    head = cutHead(female ? (v % 2 ? "admBob" : "admBun") : "admMan", false);
    arms = sleeveLong(STREET, shade(STREET, 0.6));
    armsFar = sleeveLong(shade(STREET, 0.85), shade(STREET, 0.6));
    papers = cutPiece({ x0: -4, y0: -30, x1: 28, y1: 8 }, S, (l) => {
      const f = (c: Ctx) => { c.moveTo(0, -26); c.lineTo(24, -28); c.lineTo(25, 4); c.lineTo(1, 6); c.closePath(); };
      l.fill(PAPER, f); l.edge(LINEN_EDGE, 2, f);
      for (let y = -20; y < 0; y += 5) l.stroke(INK, 0.9, [[5, y], [20, y - 0.6]]);
      l.cutLine(1.2, [[3, -26], [3, 5]]);
    });
  }
  return { ...base, costume, look, skirt, torso, head, upper: arms.upper, fore: arms.fore, upperFar: armsFar.upper, foreFar: armsFar.fore, leg, role, papers };
}

// standing poses by role, so a group reads at a glance
export function poseFor(role: Role, id: number, mood: "rest" | "talk" | "lean" = "rest"): Pose {
  const v = variantOf(id) % 4;
  if (role === "ADM") return { lean: 0.03, nod: 0.08, near: [0.55, 1.55], far: [0.15, 0.3], legs: [0, 0], bob: 0 };
  if (role === "MED") {
    if (mood === "talk") return { lean: 0.05, nod: 0.05, near: [0.9 + v * 0.05, 0.5], far: [0.1, 0.2], legs: [0.04, -0.04], bob: 0 };
    return { lean: 0.02, nod: 0.03, near: [0.35, 1.1], far: [0.12, 0.25], legs: [0, 0], bob: 0 };
  }
  if (role === "NUR") {
    if (mood === "lean") return { lean: 0.28, nod: 0.2, near: [1.1, 0.5], far: [0.9, 0.6], legs: [0.06, -0.04], bob: 0 };
    if (mood === "talk") return { lean: 0.05, nod: 0.04, near: [0.95, 0.65], far: [0.2, 0.3], legs: [0, 0], bob: 0 };
    return { lean: 0.03, nod: 0.03, near: [0.3 + 0.1 * v, 0.6], far: [0.12, 0.3], legs: [0, 0], bob: 0 };
  }
  return { lean: 0.12, nod: 0.12, near: [0.2, 0.25], far: [0.1, 0.2], legs: [0, 0], bob: 0 };
}

export type Drawn = ReturnType<typeof drawPuppet>;

// One puppet. "Held back" puppets are pulled away from the cloth: soft and pale, the way a shadow goes
// when the puppeteer lifts it off the screen. Used for people with no recorded contact this hour.
export function figure(g: Ctx, rig: WardRig, pose: Pose, x: number, y: number, dir: 1 | -1, size: number, pass: "shadow" | "body", heldBack = false): Drawn {
  g.save();
  if (heldBack) { g.filter = `blur(${Math.max(1.4, size * 4.6)}px)`; g.globalAlpha *= pass === "shadow" ? 0.2 : 0.4; }
  const d = drawPuppet(g, rig, pose, x, y, dir, size, pass, pass === "shadow" ? 9 * size * 1.3 : 10);
  if (rig.papers && pass === "body") place(g, rig.papers, d.near.x - dir * 2 * size, d.near.y + 2 * size, -0.15, dir, size, false, 0);
  g.restore();
  return d;
}

export { REST, drawPuppet, place, cutPiece };
export type { Pose, Piece, Ctx, Leather };
