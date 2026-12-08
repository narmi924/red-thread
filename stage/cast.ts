// The people of the town as puppets: who wears what, where they stand, how they move.
import { makeRig, REST, type Costume, type Hat, type Look, type Pose, type Rig } from "./puppet.ts";
import { placeX, groundAt } from "./scene.ts";

export const HOUSE_COLOR: Record<string, string> = {
  green: "#3f7a3a", blue: "#2c5a8c", ochre: "#c08a2a", umber: "#83502a",
  ink: "#3a302a", teal: "#2a7a72", orange: "#d47a1e", grey: "#7a7066",
};

const HATS: Record<string, Hat> = {
  fu: "cap", mei: "pin", tao: "tuft", lu: "elder", ying: "bun",
  hong: "band", bo: "straw", shan: "straw", ru: "bun", kai: "band",
  wen: "cap", jun: "cap", lian: "pin", su: "bun", pei: "cap",
  tian: "cap", hao: "band", nan: "pin", jia: "bun", dong: "band",
  gui: "band", yan: "pin", sheng: "band", chun: "bun",
  ling: "elder", lan: "pin", ping: "band", shu: "cap",
  ming: "bun", an: "cap", fen: "pin", ding: "tuft",
  hua: "bun", gu: "official", ning: "bun", jing: "bald", mo: "elder",
};

export type Action = "rest" | "walk" | "bow" | "talk" | "argue" | "point" | "brood" | "panic" | "cheer" | "fight" | "kneel" | "weep";

export type Actor = {
  id: string; name: string; role: string; house: string;
  rig: Rig; size: number;
  home: number;          // where they stand when nothing is happening
  x: number; target: number; dir: 1 | -1; face: 1 | -1 | 0;
  action: Action; since: number; phase: number;
  alpha: number; gone: boolean;
};

export function makeCast(seed: any, look: Look): Actor[] {
  const houses = new Map<string, any>(seed.households.map((h: any) => [h.id, h]));
  const places = new Map<string, any>(seed.places.map((p: any) => [p.id, p]));
  // Everyone stands at least a puppet's width apart, centred on their own house.
  const SPACING = 96;
  const count = new Map<string, number>();
  for (const p of seed.people) { const pl = houses.get(p.house).place; count.set(pl, (count.get(pl) ?? 0) + 1); }
  const byPlace = new Map<string, number>();
  return seed.people.map((p: any, i: number) => {
    const h = houses.get(p.house);
    const pl = places.get(h.place);
    const k = byPlace.get(pl.id) ?? 0;
    byPlace.set(pl.id, k + 1);
    const n = count.get(pl.id)!;
    const home = placeX(pl.x) + (k - (n - 1) / 2) * SPACING + (pl.id === "pier" ? 60 : 0);
    const costume: Costume = {
      color: HOUSE_COLOR[h.color], hat: HATS[p.id] ?? "cap", female: p.sex === "f",
      child: p.age < 16, old: p.age >= 60,
    };
    return {
      id: p.id, name: p.name, role: p.role, house: p.house,
      rig: makeRig(costume, look), size: 0.86,
      home, x: home, target: home, dir: (i % 2 ? -1 : 1) as 1 | -1, face: 0,
      action: "rest" as Action, since: 0, phase: (i * 0.37) % 1, alpha: 1, gone: false,
    };
  });
}

const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));

export function poseFor(a: Actor, t: number): Pose {
  const T = t + a.phase * 10;
  const since = t - a.since;
  switch (a.action) {
    case "walk": {
      const w = T * 7;
      return { lean: 0.06, nod: 0.03, near: [0.2 + 0.3 * Math.sin(w), 0.35], far: [0.15 - 0.3 * Math.sin(w), 0.3], legs: [0.38 * Math.sin(w), -0.38 * Math.sin(w)], bob: Math.abs(Math.sin(w)) * 3 };
    }
    case "bow": {
      const b = ease((Math.sin(since * 2.4 - Math.PI / 2) + 1) / 2);
      return { lean: 0.42 * b, nod: 0.25 * b, near: [0.5 + 0.9 * b, 0.9 + 0.3 * b], far: [0.45 + 0.85 * b, 1.0 + 0.3 * b], legs: [0, 0], bob: 0 };
    }
    case "talk": {
      const f = Math.sin(T * 3.1);
      return { lean: 0.04, nod: 0.04 * f, near: [0.9 + 0.35 * f, 0.6 - 0.2 * f], far: [0.15, 0.3], legs: [0, 0], bob: 0 };
    }
    case "argue": {
      const f = Math.sin(T * 9);
      return { lean: 0.14 + 0.05 * f, nod: 0.05 * f, near: [2.0 + 0.45 * f, -0.5 + 0.3 * f], far: [0.5, 0.7], legs: [0.05, -0.05], bob: Math.max(0, f) * 2 };
    }
    case "fight": {
      const f = Math.sin(T * 13);
      return { lean: 0.25 + 0.1 * f, nod: 0.1 * f, near: [1.6 + 0.7 * f, -0.2], far: [1.2 - 0.6 * f, 0.2], legs: [0.25 * f, -0.25 * f], bob: Math.abs(f) * 5 };
    }
    case "point":
      return { lean: 0.08, nod: 0, near: [1.65, 0.05], far: [0.2, 0.3], legs: [0.1, -0.1], bob: 0 };
    case "brood":
      return { lean: 0.32, nod: 0.45, near: [1.3, 1.6], far: [0.1, 0.2], legs: [0, 0], bob: 0 };
    case "kneel": {
      // sink down, bow low, hands raised together: begging, or giving in
      const k = ease(since / 0.8);
      const f = Math.sin(since * 2.2);
      return { lean: 0.55 * k + 0.05 * f, nod: 0.3 * k, near: [1.4 * k + 0.3, 1.0], far: [1.3 * k + 0.2, 1.1], legs: [-0.5 * k, 0.4 * k], bob: -26 * k };
    }
    case "weep": {
      const f = Math.sin(T * 7) * 0.5 + Math.sin(T * 11) * 0.5;
      return { lean: 0.28, nod: 0.5 + 0.06 * f, near: [1.5, 1.9], far: [1.3, 1.9], legs: [0, 0], bob: Math.abs(f) * 1.5 };
    }
    case "panic": {
      const f = Math.sin(T * 11);
      return { lean: -0.05, nod: -0.15, near: [2.8 + 0.3 * f, 0.2], far: [2.6 - 0.3 * f, 0.2], legs: [0.3 * f, -0.3 * f], bob: Math.abs(f) * 6 };
    }
    case "cheer": {
      const f = Math.sin(T * 6);
      return { lean: -0.05, nod: -0.1, near: [2.7 + 0.2 * f, 0.3], far: [2.5 - 0.2 * f, 0.3], legs: [0, 0], bob: Math.max(0, f) * 4 };
    }
    default: {
      const f = Math.sin(T * 1.3);
      return { ...REST, nod: 0.02 * f, near: [0.25 + 0.03 * f, 0.35], bob: 0 };
    }
  }
}

// Move everyone one frame: walk toward their target, then turn to face whoever they are with.
export function stepCast(cast: Actor[], dt: number, t: number, speed = 150, focus: Set<string> | null = null) {
  for (const a of cast) {
    const d = a.target - a.x;
    if (Math.abs(d) > 2) {
      // someone needed across town is swung over quickly, the way a puppeteer would
      const v = focus?.has(a.id) ? Math.max(speed, Math.abs(d) * 2.2) : speed;
      a.x += Math.sign(d) * Math.min(Math.abs(d), v * dt);
      a.dir = d > 0 ? 1 : -1;
      if (a.action !== "walk") { a.action = "walk"; a.since = t; }
    } else if (a.action === "walk") {
      a.action = (a as any).after ?? "rest";
      (a as any).after = undefined;
      a.since = t;
      if (a.face) a.dir = a.face;
    }
    const want = a.gone ? 0 : focus && !focus.has(a.id) ? 0.16 : 1;
    a.alpha += (want - a.alpha) * Math.min(1, dt * 3);
  }
}

export const feetY = (a: Actor) => groundAt(a.x);
