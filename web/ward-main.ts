// The ward: a real week of contacts on a geriatric ward in Lyon (6 to 10 December 2010), drawn as a temperature
// chart. Hours run left to right, one lane for each role. Whoever turns positive stands on the hour they did, and a
// red thread drops to them from the person who passed it on; everyone else waits in the column just past the present
// hour. The week itself is played by the spread rule inside Relate, in this tab (web/ward.worker.ts); this file only
// draws it and lets the visitor ask.
import data from "./ward.json";
import * as sound from "./sound.ts";
import { paintCloth, paintVignette } from "../stage/scene.ts";
import { wardRig, figure, poseFor, type WardRig } from "../stage/ward-rigs.ts";
import { Week, DAYS, DAY_NAMES, ROLE_WORD, ROLE_PLURAL, cap, minutes, compare, type WardWorld, type Role } from "./ward-play.ts";
import { Ward } from "./ward.ts";
import { initWardDrawer } from "./ward-drawer.ts";
import { RED, SERIF, threadCurve, partOf, knot, looseKnot, slip, text, seal } from "./ward-ink.ts";
import type { WardData } from "./ward-charts.ts";
import type { Case, Away, Params } from "../engine/spread.ts";

type Step = { tool: string; said: string; q: string; seen: number[]; error?: boolean };
type RunLog = { id: string; cond: string; model: string; away: string | null; ok: boolean; tries: string[]; seconds: number; alone: number; queries: number; steps: Step[] };
type Replay = { goal: string; tier: number; step: number; obvious: boolean; index: number; target: number; answers: string[]; chain: number[]; graph?: RunLog; text?: RunLog; rehearse?: RunLog; tally: Record<string, { met: number; n: number }> };
const shipped = data as unknown as WardData & { replays: Replay[] };

const cv = document.getElementById("stage") as HTMLCanvasElement;
const g = cv.getContext("2d")!;
const hintEl = document.getElementById("hint")!;
const captionEl = document.getElementById("caption")!;
const actionsEl = document.getElementById("actions")!;
const aiQueryEl = document.getElementById("aiQuery")!;
const pickerEl = document.getElementById("wishes")!;
const graphEl = document.getElementById("graph")!;

const ward = new Ward();
const ROLES: Role[] = ["PAT", "NUR", "MED", "ADM"];
const LANE: Record<Role, string> = { PAT: "Patients", NUR: "Nurses", MED: "Doctors", ADM: "Office" };
const MODEL: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "deepseek-flash": "DeepSeek Flash", "gpt-6-luna": "GPT-6 Luna" };
// the puppets are cut off at the hip: a bust from the top of the head (rig units above the feet) to the cut
const SIZE = 0.44, BUST_TOP = 238, BUST_CUT = 96, HALF = 50;

// ---------- the ward and the week being shown
let world: WardWorld | null = null;
let week: Week | null = null;
let people: { id: number; role: Role }[] = [];
let index: number | null = null;
let asPlayed: Case[] = [];          // the week from this index case with everyone at work, to compare against
let ghosts: Case[] = [];            // positive then, not now (after keeping someone away): drawn as rubbed-out pencil
let away: Away | null = null;
let result: ReturnType<typeof compare> | null = null;
let target: number | null = null;   // the patient the visitor (or the AI's question) wants kept clear
let traced: { ids: number[]; hours: number[]; seconds: number[] } | null = null;
let rule: Params = { seconds: 300, delay: 6 };
let ruleText: string | undefined;   // set when the visitor edits the query in the drawer
let lastClicked: number | null = null;
let shippedRule = "";
const busy = new Map<number, number>(); // person -> hours of the week they were near someone

type Mode = "loading" | "idle" | "busy" | "playing" | "done" | "pickAway" | "ai";
let mode: Mode = "loading";
let T = 0;                           // the clock, in hours from Monday 13:00
let pace = 1;
let onDone: (() => void) | null = null;
const arrived = new Map<number, number>(); // case id -> when it was put on the chart (seconds)
const seals = new Map<number, number>();   // person -> when an AI's query looked at them
const roleOf = (id: number) => week?.roleOf.get(id) ?? "PAT";
const who = (id: number) => `${ROLE_WORD[roleOf(id)]} ${id}`;
const hours = () => world?.hours ?? 97;

// ---------- sizing
let W = 0, H = 0, z = 1, cloth: HTMLCanvasElement, vignette: HTMLCanvasElement, paper: HTMLCanvasElement | null = null;
let CX0 = 0, CX1 = 0, CY0 = 0, CY1 = 0, LEDGE = 0, colW = 25;
const bustH = () => (BUST_TOP - BUST_CUT) * SIZE * z;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.floor(innerWidth * dpr); H = Math.floor(innerHeight * dpr);
  cv.width = W; cv.height = H;
  z = H / 900;
  cloth = paintCloth(W, H);
  vignette = paintVignette(W, H);
  sprites.clear();
  relayout(true);
}
addEventListener("resize", resize);

// ---------- the puppets, each cut once and kept as a small picture (facing right on the chart, left in the crowd)
const rigs = new Map<number, WardRig>();
const sprites = new Map<string, { img: HTMLCanvasElement; ax: number; ay: number }>();
function sprite(id: number, dir: 1 | -1, held: boolean) {
  const key = `${id}|${dir}|${held ? 1 : 0}`;
  let s = sprites.get(key);
  if (s) return s;
  const size = SIZE * z, pad = Math.ceil(10 * z);
  const w = Math.ceil(HALF * 2 * size) + pad * 2, h = Math.ceil((BUST_TOP - BUST_CUT) * size) + pad;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const cg = c.getContext("2d")!;
  const fx = pad + HALF * size, fy = pad + BUST_TOP * size;
  cg.beginPath(); cg.rect(0, 0, w, h); cg.clip();
  let rig = rigs.get(id);
  if (!rig) { rig = wardRig(roleOf(id), id); rigs.set(id, rig); }
  for (const pass of ["shadow", "body"] as const) { cg.globalCompositeOperation = "multiply"; figure(cg, rig, poseFor(roleOf(id), id), fx, fy, dir, size, pass, held); }
  s = { img: c, ax: fx, ay: h };
  sprites.set(key, s);
  return s;
}

// ---------- the chart: lanes, rows and where everyone stands
type LaneBox = { y0: number; y1: number; first: number; crowdRows: number };
const lanes = new Map<Role, LaneBox>();
const rowOf = new Map<number, number>();
let rowH = 0;
const tx = (t: number) => CX0 + (t / hours()) * (CX1 - CX0);
const onChart = () => {
  const m = new Map<number, Case>();
  for (const c of [...(week?.cases ?? []), ...ghosts]) if (!m.has(c.id)) m.set(c.id, c);
  return [...m.values()].sort((a, b) => a.t - b.t || a.id - b.id);
};
function relayout(snap = false) {
  LEDGE = H * 0.83;
  CY0 = H * 0.17; CY1 = LEDGE - 24 * z;
  CX0 = 168 * z; colW = 25 * z;
  const bh = bustH();
  rowOf.clear();
  const n: Record<Role, number> = { PAT: 0, NUR: 0, MED: 0, ADM: 0 };
  for (const c of onChart()) { const r = roleOf(c.id); rowOf.set(c.id, n[r]++); }
  const total = ROLES.reduce((s, r) => s + n[r], 0);
  const avail = CY1 - CY0, fixed = ROLES.length * (bh + 14 * z);
  rowH = total ? Math.min(14 * z, (avail - fixed) / total) : 0;
  const spare = avail - fixed - rowH * total;
  let y = CY0;
  for (const r of ROLES) {
    const head = people.filter((p) => p.role === r).length;
    const h = bh + 14 * z + n[r] * rowH + (spare * head) / Math.max(1, people.length);
    lanes.set(r, { y0: y, y1: y + h, first: y + bh + 2 * z, crowdRows: Math.max(1, Math.floor((h - bh - 10 * z) / (17 * z)) + 1) });
    y += h;
  }
  // the chart narrows so that whoever is still waiting always fits between the present hour and the right edge
  const right = W - 26 * z;
  let cx1 = right - 40 * z;
  if (week?.cases.length) for (let t = 1; t <= hours(); t++) cx1 = Math.min(cx1, CX0 + ((right - crowdWidth(Math.min(t, hours() - 1)) - CX0) * hours()) / t);
  CX1 = Math.max(CX0 + 320 * z, cx1);
  paper = null;
  threadsKey = "";
  if (snap) for (const p of people) pos.set(p.id, spot(p.id));
}
function crowdWidth(t: number) {
  let w = 0;
  for (const r of ROLES) {
    const left = people.filter((p) => p.role === r && !week?.isPositive(p.id, t)).length;
    w = Math.max(w, Math.ceil(left / lanes.get(r)!.crowdRows) * colW + colW * 0.5);
  }
  return w + 54 * z;
}
const rowY = (id: number) => { const L = lanes.get(roleOf(id))!; return L.first + (rowOf.get(id) ?? 0) * rowH; };
const baseOff = () => bustH() * 0.24; // the bust stands a little below its line, so the line crosses its chest
const shownCase = (id: number) => { const c = week?.byId.get(id); return c && (c.from === null ? mode !== "idle" : T >= c.t + 0.25) ? c : null; };

let crowdOrder = new Map<number, number>();
function spot(id: number) {
  const c = shownCase(id);
  if (c) return { x: tx(c.t) - 10 * z, y: rowY(id) + baseOff() };
  const L = lanes.get(roleOf(id))!;
  const i = crowdOrder.get(id) ?? 0, rows = mode === "idle" || index === null ? Math.min(L.crowdRows, 2) : L.crowdRows;
  const col = Math.floor(i / rows), row = i % rows;
  const top = L.y0 + bustH() + 4 * z, gap = rows > 1 ? Math.min(mode === "idle" ? 44 * z : 1e9, (L.y1 - 6 * z - top) / (rows - 1)) : 0;
  return { x: tx(T) + 34 * z + col * colW + (row % 2) * colW * 0.5, y: top + row * gap };
}
const pos = new Map<number, { x: number; y: number }>();

// ---------- the chart paper: hours, six-hour marks, midnights, the day heads and the lane names
function paintPaper() {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const p = c.getContext("2d")!;
  const n = hours(), sh = world?.startHour ?? 13;
  for (let t = 0; t <= n; t++) {
    const h = (t + sh) % 24, x = Math.round(tx(t)) + 0.5;
    p.strokeStyle = h === 0 ? "rgba(70,40,18,.55)" : h % 6 === 0 ? "rgba(70,40,18,.28)" : "rgba(70,40,18,.1)";
    p.lineWidth = h === 0 ? 1.6 * z : 1;
    p.beginPath(); p.moveTo(x, CY0); p.lineTo(x, CY1); p.stroke();
  }
  p.strokeStyle = "rgba(43,22,12,.7)"; p.lineWidth = 1.3 * z;
  for (const [, L] of lanes) { p.beginPath(); p.moveTo(24 * z, L.y0 + 0.5); p.lineTo(W - 24 * z, L.y0 + 0.5); p.stroke(); }
  p.beginPath(); p.moveTo(24 * z, CY1 + 0.5); p.lineTo(W - 24 * z, CY1 + 0.5); p.stroke();
  p.beginPath(); p.moveTo(CX0 + 0.5, CY0 - 30 * z); p.lineTo(CX0 + 0.5, CY1); p.stroke();
  for (let d = 0; d < 5; d++) {
    const t0 = Math.max(0, d * 24 - sh), t1 = Math.min(n, (d + 1) * 24 - sh);
    text(p, `${DAYS[d]} ${6 + d}`, (tx(t0) + tx(t1)) / 2, CY0 - 18 * z, 15 * z, { align: "center", weight: 600, color: "rgba(43,22,12,.75)" });
    for (const h of [6, 12, 18]) { const t = d * 24 + h - sh; if (t > 0 && t < n) text(p, String(h), tx(t), CY0 - 4 * z, 10.5 * z, { align: "center", color: "rgba(43,22,12,.45)" }); }
  }
  for (const r of ROLES) { const L = lanes.get(r)!; text(p, LANE[r], 32 * z, (L.y0 + L.y1) / 2 + 6 * z, 17 * z, { italic: true, color: "rgba(43,22,12,.85)" }); }
  return c;
}

// ---------- the threads already tied, kept on their own layer (their shadows are costly to draw every frame)
let threadsLayer: HTMLCanvasElement | null = null, threadsKey = "";
const threadOf = (c: Case) => {
  const a = { x: tx(c.t), y: rowY(c.from!) }, b = { x: tx(c.t), y: rowY(c.id) };
  const bow = roleOf(c.from!) !== roleOf(c.id) ? -22 * z : 12 * z;
  return { a, c: { x: a.x + bow, y: (a.y + b.y) / 2 }, b };
};
const inChain = (id: number) => !traced || traced.ids.includes(id);
function drawThreads(now: number) {
  if (!week) return;
  const settled = week.cases.filter((c) => c.from !== null && shownCase(c.id) && now - (arrived.get(c.id) ?? 0) > 0.7);
  const key = `${W}|${CX1}|${settled.map((c) => c.id).join(",")}|${traced?.ids.join(",") ?? ""}`;
  if (key !== threadsKey) {
    threadsKey = key;
    threadsLayer ??= document.createElement("canvas");
    if (threadsLayer.width !== W || threadsLayer.height !== H) { threadsLayer.width = W; threadsLayer.height = H; }
    const t = threadsLayer.getContext("2d")!;
    t.clearRect(0, 0, W, H);
    for (const c of settled) { const th = threadOf(c); threadCurve(t, th.a, th.c, th.b, (inChain(c.id) && traced ? 3.4 : 2.4) * z, z, { alpha: inChain(c.id) ? 1 : 0.16 }); }
  }
  g.drawImage(threadsLayer!, 0, 0);
  // threads still being drawn, from whoever passed it on down to the one who caught it
  for (const c of week.cases) {
    if (c.from === null || !shownCase(c.id)) continue;
    const k = (now - (arrived.get(c.id) ?? now)) / 0.6;
    if (k > 0.7 / 0.6) continue;
    const th = threadOf(c), part = partOf(th.a, th.c, th.b, Math.min(1, Math.max(0.02, k)));
    threadCurve(g, part.a, part.c, part.b, 2.4 * z, z, { shadow: false });
  }
}

// ---------- the frame
let mouse = { x: -1, y: -1 }, hover: number | null = null;
let hits: { id: number; x0: number; y0: number; x1: number; y1: number }[] = [];
let last = performance.now() / 1000;
const born = last;
function frame() {
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, now - last);
  last = now;
  if (mode === "playing") advance(dt, now);
  const h = Math.max(0, Math.min(hours() - 1, Math.floor(T)));

  // who waits in the crowd, in a steady order, and everyone easing towards where they stand
  const waiting = people.filter((p) => !shownCase(p.id));
  crowdOrder = new Map();
  for (const r of ROLES) waiting.filter((p) => p.role === r).forEach((p, i) => crowdOrder.set(p.id, i));
  const ease = 1 - Math.exp(-dt * 7);
  for (const p of people) {
    const s = spot(p.id), q = pos.get(p.id);
    if (!q) pos.set(p.id, s); else { q.x += (s.x - q.x) * ease; q.y += (s.y - q.y) * ease; }
  }

  g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  g.drawImage(cloth, 0, 0);
  if (!world) return requestAnimationFrame(frame);
  paper ??= paintPaper();
  g.globalCompositeOperation = "multiply";
  g.drawImage(paper, 0, 0);
  g.globalCompositeOperation = "source-over";
  // the hours still to come, under a veil
  g.fillStyle = "rgba(247,234,204,.5)";
  g.fillRect(tx(T), CY0 - 30 * z, W - 24 * z - tx(T), CY1 - CY0 + 30 * z);

  const on = !!week && mode !== "idle" && index !== null;
  const offToday = (id: number) => !!away && away.person === id && week!.dayOf(h) === away.day && mode !== "done";
  // red pencil along each row: dashed while they cannot pass it on yet, solid once they can; rubbed-out pencil
  // where someone was positive before and is not now
  if (on) {
    g.save();
    g.lineCap = "round";
    for (const c of ghosts) {
      if (T < c.t) continue;
      const y = rowY(c.id);
      g.strokeStyle = "rgba(43,22,12,.32)"; g.lineWidth = 1.4 * z; g.setLineDash([3 * z, 4 * z]);
      g.beginPath(); g.moveTo(tx(c.t), y); g.lineTo(tx(T), y); g.stroke();
    }
    for (const c of week!.cases) {
      if (!shownCase(c.id)) continue;
      const y = rowY(c.id), from = c.from === null ? c.t : c.t + rule.delay;
      g.globalAlpha = inChain(c.id) ? 1 : 0.22;
      g.strokeStyle = RED;
      if (c.from !== null && T > c.t) { g.lineWidth = 1.5 * z; g.setLineDash([4 * z, 3.5 * z]); g.beginPath(); g.moveTo(tx(c.t), y); g.lineTo(tx(Math.min(from, T)), y); g.stroke(); }
      if (T > from) { g.lineWidth = 2.2 * z; g.setLineDash([]); g.beginPath(); g.moveTo(tx(from), y); g.lineTo(tx(T), y); g.stroke(); }
    }
    g.restore();
  }

  // the busts on the chart, then the threads over them, then the knots
  hits = [];
  const bh = bustH(), half = HALF * SIZE * z * 0.55;
  g.save();
  g.globalCompositeOperation = "multiply";
  if (on) for (const c of week!.cases) {
    if (!shownCase(c.id)) continue;
    const p = pos.get(c.id)!, s = sprite(c.id, 1, offToday(c.id));
    g.globalAlpha = inChain(c.id) ? 1 : 0.3;
    g.drawImage(s.img, p.x - s.ax, p.y - s.ay);
    hits.push({ id: c.id, x0: p.x - half, y0: p.y - bh, x1: p.x + half, y1: p.y });
  }
  g.restore();
  if (on) {
    drawThreads(now);
    for (const c of ghosts) if (T >= c.t) looseKnot(g, tx(c.t), rowY(c.id), 0.4 * z, "rgba(43,22,12,.4)");
    for (const c of week!.cases) {
      if (!shownCase(c.id)) continue;
      g.globalAlpha = inChain(c.id) ? 1 : 0.25;
      if (week!.canPass(c.id, h, rule.delay) || T >= hours()) knot(g, tx(c.t), rowY(c.id), 0.42 * z); else looseKnot(g, tx(c.t), rowY(c.id), 0.42 * z);
      g.globalAlpha = 1;
    }
  }

  // this hour's contacts: thin ink between where people are now, darker the longer they were together
  const present = new Set<number>();
  if (mode === "playing" && week) {
    const frac = T - Math.floor(T), flick = Math.min(1, frac * 5) * Math.min(1, (1 - frac) * 5);
    const at = (id: number) => (shownCase(id) ? { x: tx(T), y: rowY(id) } : { x: pos.get(id)!.x, y: pos.get(id)!.y - bh * 0.66 });
    g.save();
    g.lineCap = "round";
    for (const [a, b, s] of week.contactsAt(h)) {
      if (offToday(a) || offToday(b)) continue;
      present.add(a); present.add(b);
      const p = at(a), q = at(b), k = Math.min(1, s / 600);
      g.strokeStyle = `rgba(43,22,12,${(0.12 + 0.45 * k) * flick})`;
      g.lineWidth = (0.7 + 1.4 * k) * z;
      const bow = Math.min(50 * z, Math.abs(q.y - p.y) * 0.12 + 8 * z);
      g.beginPath(); g.moveTo(p.x, p.y); g.quadraticCurveTo((p.x + q.x) / 2 + bow, (p.y + q.y) / 2, q.x, q.y); g.stroke();
    }
    g.restore();
  }
  // everyone not positive, waiting past the present hour: soft when they had no contact this hour
  g.save();
  g.globalCompositeOperation = "multiply";
  for (const p of waiting) {
    const q = pos.get(p.id)!, held = (mode === "playing" && !present.has(p.id)) || offToday(p.id);
    const s = sprite(p.id, -1, held);
    g.drawImage(s.img, q.x - s.ax, q.y - s.ay);
    hits.push({ id: p.id, x0: q.x - half, y0: q.y - bh, x1: q.x + half, y1: q.y });
  }
  g.restore();

  // the present hour, and the clock over it
  const nx = tx(T);
  g.save();
  g.strokeStyle = "rgba(29,19,12,.9)"; g.lineWidth = 2 * z;
  g.beginPath(); g.moveTo(nx, CY0 - 34 * z); g.lineTo(nx, CY1 + 6 * z); g.stroke();
  g.restore();
  const clock = !week ? "Mon 13:00" : T >= hours() ? "Fri 14:00" : week.clock(h);
  text(g, clock, Math.max(nx, CX0 + 40 * z), CY0 - 42 * z, 22 * z, { align: "center", weight: 600, color: "rgba(43,22,12,.95)" });

  text(g, "Contacts are real records from a hospital ward in Lyon, 2010. Where people stand on the chart is drawn.", W - 26 * z, CY1 + 17 * z, 12 * z, { align: "right", italic: true, color: "rgba(43,22,12,.6)" });
  g.globalCompositeOperation = "source-over";
  g.drawImage(vignette, 0, 0);

  // a seal on everyone the AI's last queries looked at
  for (const [id, at] of seals) { const p = pos.get(id); if (p) seal(g, p.x, p.y - bh * 0.62, 12 * z, Math.max(0.35, 1 - (now - at) / 6)); }
  placed.length = 0;
  // words on slips: the index case, the patient to keep clear, who stayed at home, the path pulled back, the pointer
  if (on && index !== null) label(index, `${index}, brought it in`);
  if (target !== null && week) label(target, `${target}, keep clear`);
  if (away && week) label(away.person, `${away.person}, home ${DAYS[away.day]}`);
  if (traced && week) traced.ids.forEach((id, i) => { if (i > 0) label(id, `${DAYS[week!.dayOf(traced!.hours[i - 1])]} ${String(week!.hourOf(traced!.hours[i - 1])).padStart(2, "0")}:00, ${minutes(traced!.seconds[i - 1]).replace(" minutes", " min")}`); });
  if (hover !== null && week) label(hover, hoverText(hover), true);
  if (result && away && week) compareCard();

  // the stage ledge, as in the town
  const lg = g.createLinearGradient(0, LEDGE, 0, H);
  lg.addColorStop(0, "#2a170b"); lg.addColorStop(0.08, "#1a0e07"); lg.addColorStop(1, "#120a05");
  g.fillStyle = lg; g.fillRect(0, LEDGE, W, H - LEDGE);
  g.fillStyle = "rgba(120,72,34,.5)"; g.fillRect(0, LEDGE, W, 2 * z);

  const lamp = Math.min(1, (now - born) / 1.6);
  if (lamp < 1) { g.fillStyle = `rgba(12,7,3,${0.95 * (1 - lamp)})`; g.fillRect(0, 0, W, H); }
  requestAnimationFrame(frame);
}

const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
function label(id: number, s: string, top = false) {
  const p = pos.get(id);
  if (!p) return;
  const px = 12 * z;
  let y = p.y - bustH() - 4 * z;
  if (!top) for (let i = 0; i < 6 && placed.some((r) => Math.abs((r.y0 + r.y1) / 2 - (y - px * 0.3)) < px * 1.3 && r.x1 > p.x - 60 * z && r.x0 < p.x + 60 * z); i++) y -= px * 1.45;
  placed.push(slip(g, s, p.x, y, px, { weight: top ? 700 : 600 }));
}
function hoverText(id: number) {
  const c = week?.byId.get(id);
  const base = cap(who(id));
  if (mode === "pickAway") return id === index ? `${base} brought it in` : `Keep ${who(id)} at home`;
  if (mode === "idle") return `${base}, near someone in ${busy.get(id) ?? 0} of ${hours()} hours`;
  if (!c || !shownCase(id)) return mode === "done" ? `${base}, not positive` : base;
  return c.from === null ? `${base}, brought it in` : `${base}, positive ${week!.clock(c.t)}`;
}
function compareCard() {
  const px = 14.5 * z, x = W - 30 * z, y = 46 * z;
  const tg = target !== null ? asPlayed.find((c) => c.id === target) : null;
  const now = target !== null ? week!.byId.get(target) : null;
  const l1 = `Everyone at work: ${result!.before} positive${target !== null ? `, ${who(target)} ${tg ? `positive ${week!.clock(tg.t)}` : "clear"}` : ""}`;
  const l2 = `${cap(who(away!.person))} at home ${DAY_NAMES[away!.day]}: ${result!.after} positive${target !== null ? `, ${who(target)} ${now ? `positive ${week!.clock(now.t)}` : "clear"}` : ""}`;
  text(g, l1, x, y, px, { align: "right", color: "rgba(43,22,12,.7)" });
  text(g, l2, x, y + px * 1.5, px, { align: "right", weight: 700, color: "rgba(43,22,12,.95)" });
}

// ---------- playing the week
function advance(dt: number, now: number) {
  const h = Math.floor(T);
  const fresh = week!.cases.some((c) => c.t === h && c.from !== null);
  const per = (fresh ? 0.95 : week!.contactsAt(h).length ? 0.3 : 0.1) / pace;
  const before = T;
  T = Math.min(hours(), T + dt / per);
  for (const c of week!.cases) if (!arrived.has(c.id) && shownCase(c.id)) { arrived.set(c.id, now); if (c.from !== null) sound.pluck(196 * Math.pow(2, (c.step % 7) / 12), 0.3); }
  if (Math.floor(T) !== Math.floor(before) && T < hours()) setCaption(week!.caption(Math.floor(T)));
  if (T >= hours()) finish();
}
function settleAll() { const now = performance.now() / 1000; for (const c of week?.cases ?? []) if (shownCase(c.id)) arrived.set(c.id, now - 1); }
function finish() {
  T = hours();
  settleAll();
  mode = "done";
  const f = onDone; onDone = null;
  if (f) return f();
  doneActions();
}
function summary() {
  const cs = week!.cases;
  const by = ROLES.map((r) => ({ r, n: cs.filter((c) => roleOf(c.id) === r).length })).filter((x) => x.n);
  return `Fri 14:00. ${cs.length} of ${people.length} turned positive: ${by.map((x) => `${x.n} ${x.n === 1 ? ROLE_WORD[x.r] : ROLE_PLURAL[x.r]}`).join(", ")}.`;
}
function doneActions() {
  if (result && away) {
    const tg = target !== null ? week!.byId.get(target) : undefined;
    setCaption(`${cap(who(away.person))} home on ${DAY_NAMES[away.day]}: ${result.after} positive, not ${result.before}.` +
      (target !== null ? ` ${cap(who(target))} ${tg ? `still positive, ${week!.clock(tg.t)}.` : "stays clear."}` : ""));
    setHint("");
    setActions([{ label: "Try someone else", on: pickAway }, { label: "The week as it was", on: asItWas }, { label: "Start again", on: startOver }]);
    return;
  }
  setCaption(summary());
  if (asPlayed.length > 1) {
    setHint("Click anyone with a knot to pull the thread back to the first case.");
    setActions([{ label: "Keep someone away", on: pickAway }, { label: "Start again", on: startOver }]);
  } else {
    setHint("Nobody caught it from them this week. Start again with someone else, or change the rule under Show the graph.");
    setActions([{ label: "Start again", on: startOver }]);
  }
}
function playActions() {
  setActions([
    { label: pace > 1 ? "Slower" : "Faster", on: () => { pace = pace > 1 ? 1 : 4; playActions(); } },
    { label: "Skip", on: () => finish() },
  ]);
}

async function startWeek(id: number) {
  if (!world || !week) return;
  mode = "busy";
  index = id; target = null; traced = null; away = null; result = null; ghosts = []; lastClicked = id;
  setHint("");
  setCaption(`${cap(who(id))} brings it onto the ward on Monday at 13:00.`);
  const r = await ward.week(id, null, rule, ruleText);
  asPlayed = r.cases;
  week.setCases(r.cases);
  arrived.clear();
  T = 0;
  relayout();
  mode = "playing"; pace = 1;
  playActions();
  sound.gong("small");
}

async function pull(id: number) {
  const tr = await ward.trace(id);
  if (!tr || !week) return;
  traced = { ids: [...tr.chain].reverse(), hours: [...tr.hours].reverse(), seconds: [...tr.seconds].reverse() };
  if (roleOf(id) === "PAT" && id !== index) target = id;
  const n = traced.ids.length - 1;
  setCaption(`How it reached ${who(id)}: ${n} step${n === 1 ? "" : "s"} from ${who(index!)}.`);
  aiQueryEl.textContent = `MATCH p = (x:Person {id: ${id}})-[:CAUGHT_FROM*]->(i:Person {index_case: true}) RETURN [n IN nodes(p) | n.id], [r IN relationships(p) | r.t]`;
  aiQueryEl.hidden = false;
  sound.pluck(147, 0.4);
  setHint(target !== null ? `Can ${who(target)} be kept clear? Keep someone at home for a day.` : "");
  setActions([{ label: "Keep someone away", on: pickAway }, { label: "Let go", on: () => { traced = null; aiQueryEl.hidden = true; doneActions(); } }, { label: "Start again", on: startOver }]);
}

function pickAway() {
  if (!week || index === null) return;
  traced = null; aiQueryEl.hidden = true;
  mode = "pickAway";
  setCaption(target !== null ? `Who should stay at home, and on which day, so that ${who(target)} never turns positive?` : "Who should stay at home for a day?");
  setHint("Click the person to keep at home.");
  setActions([{ label: "Cancel", on: () => { mode = "done"; doneActions(); } }]);
}
function chooseAway(id: number) {
  if (id === index) { setHint("The first case has to come in. Pick someone else."); return; }
  if (id === target) { setHint(`That is the patient to keep clear. Pick someone else.`); return; }
  setCaption(`Keep ${who(id)} at home on which day?`);
  setHint("");
  setActions([...DAYS.map((d, i) => ({ label: d, on: () => keepAway({ person: id, day: i }) })), { label: "Cancel", on: () => { mode = "done"; doneActions(); } }]);
}
async function keepAway(a: Away, fast = 3) {
  if (!week || index === null) return;
  mode = "busy";
  traced = null; aiQueryEl.hidden = true;
  const r = await ward.week(index, a, rule, ruleText);
  result = compare(asPlayed, r.cases, target ?? undefined);
  ghosts = asPlayed.filter((c) => result!.spared.includes(c.id));
  away = a;
  week.setCases(r.cases);
  relayout();
  // the week is the same up to the day they stayed home: play it again from that morning
  T = week.dayStart(a.day);
  const now = performance.now() / 1000;
  arrived.clear();
  for (const c of r.cases) if (c.t < T) arrived.set(c.id, now - 1);
  mode = "playing"; pace = fast;
  setCaption(`${cap(who(a.person))} stays at home on ${DAY_NAMES[a.day]}. The week plays again from that morning.`);
  setHint("");
  playActions();
  sound.block(0.9);
}
async function asItWas() {
  if (!week || index === null) return;
  mode = "busy";
  await ward.week(index, null, rule, ruleText); // the graph in the worker goes back to that week too, for pulling threads
  away = null; result = null; ghosts = [];
  week.setCases(asPlayed);
  relayout();
  T = hours(); settleAll();
  mode = "done";
  doneActions();
}
function startOver() {
  stopAI();
  index = null; target = null; traced = null; away = null; result = null; ghosts = []; asPlayed = [];
  week?.setCases([]);
  arrived.clear(); T = 0;
  relayout();
  mode = "idle";
  aiQueryEl.hidden = true;
  setCaption("A hospital ward in Lyon, 6 to 10 December 2010: 75 patients and staff, every close contact recorded.");
  setHint("Click one person. They bring it in on Monday.");
  setActions([]);
}

// ---------- the words under the stage
function setCaption(s: string) { captionEl.textContent = s; }
function setHint(s: string) { hintEl.textContent = s; hintEl.classList.toggle("dim", !s); }
function setActions(btns: { label: string; cls?: string; on: () => void }[]) {
  actionsEl.replaceChildren(...btns.map((b) => { const el = document.createElement("button"); el.textContent = b.label; if (b.cls) el.className = b.cls; el.onclick = b.on; return el; }));
}

// ---------- pointer
function personAt(x: number, y: number) {
  for (let i = hits.length - 1; i >= 0; i--) { const r = hits[i]; if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return r.id; }
  return null;
}
cv.addEventListener("mousemove", (e) => {
  const d = W / innerWidth;
  mouse = { x: e.clientX * d, y: e.clientY * d };
  const can = mode === "idle" || mode === "done" || mode === "pickAway";
  hover = can ? personAt(mouse.x, mouse.y) : null;
  cv.classList.toggle("over", hover !== null);
});
cv.addEventListener("mouseleave", () => { hover = null; cv.classList.remove("over"); });
cv.addEventListener("click", (e) => {
  const d = W / innerWidth;
  const id = personAt(e.clientX * d, e.clientY * d);
  if (id === null) return;
  lastClicked = id;
  if (mode === "idle") startWeek(id);
  else if (mode === "pickAway") chooseAway(id);
  else if (mode === "done") {
    if (shownCase(id) && id !== index) pull(id);
    else setCaption(id === index ? `${cap(who(id))} brought it in.` : `${cap(who(id))} did not turn positive this week.`);
  }
});

// ---------- watch an AI try: recorded runs of the ward experiment, replayed on this chart. Nothing here calls a model.
let aiToken = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const parseAway = (s: string | null): Away | null => {
  const m = s?.match(/^(\d+)\s+(Mon|Tue|Wed|Thu|Fri)/);
  return m ? { person: Number(m[1]), day: DAYS.indexOf(m[2]) } : null;
};
// the ids in a recorded step, with their role: "around 1784" reads "around patient 1784"
const named = (s: string) => s.replace(/\b(1\d{3})\b/g, (m) => (week?.roleOf.has(Number(m)) ? who(Number(m)) : m)).replace(/ on (Mon|Tue|Wed|Thu|Fri) /, (_m, d) => ` on ${DAY_NAMES[DAYS.indexOf(d)]} `);
const ask = (r: Replay) => `${cap(who(r.index))} brought it in. Who should stay at home, and on which day, so that ${who(r.target)} never turns positive?`;
function say(s: string, q = "") { setCaption(s); aiQueryEl.textContent = q; aiQueryEl.hidden = !q; }
function stopAI() {
  aiToken++;
  seals.clear();
  pickerEl.hidden = true;
  document.body.classList.remove("watching");
}
function openAI() {
  stopAI();
  if (mode === "playing") finish();
  graphEl.hidden = true;
  document.body.classList.add("watching");
  pickerEl.replaceChildren();
  const lead = document.createElement("p"); lead.className = "lead";
  lead.textContent = shipped.replays.length
    ? "Pick a question. You will watch a recorded run of Claude Haiku 5.5 answer it, then the answer played out."
    : "The recorded runs are not in this build yet.";
  pickerEl.append(lead);
  const TIER = ["", "1 or 2 steps from the first case", "3 or 4 steps", "5 steps or more"];
  let tier = 0;
  for (const r of shipped.replays) {
    if (r.tier !== tier) { tier = r.tier; const h = document.createElement("p"); h.className = "lead"; h.textContent = TIER[tier]; pickerEl.append(h); }
    const b = document.createElement("button");
    const a = document.createElement("span"); a.textContent = `${cap(who(r.index))} brings it in. Keep ${who(r.target)} clear.`;
    const s = document.createElement("small");
    s.textContent = ["graph", "text"].map((c) => (r.tally[c]?.n ? `${c} ${r.tally[c].met}/${r.tally[c].n}` : "")).filter(Boolean).join(", ");
    b.append(a, s);
    b.onclick = () => { pickerEl.hidden = true; playReplay(r); };
    pickerEl.append(b);
  }
  const close = document.createElement("button"); close.className = "close"; close.textContent = "Close";
  close.onclick = () => { stopAI(); doneOrIdle(); };
  pickerEl.append(close);
  pickerEl.hidden = false;
  setHint("");
}
function doneOrIdle() { if (index === null) startOver(); else { mode = "done"; doneActions(); } }
const live = (t: number) => t === aiToken;
const waitPlayed = async (t: number) => { while (live(t) && mode !== "done") await sleep(150); };

// show the question: the week from its index case, already played, with the patient to keep clear marked
async function setQuestion(r: Replay) {
  if (!week) return;
  mode = "busy";
  rule = { seconds: 300, delay: 6 }; ruleText = shippedRule;
  const res = await ward.week(r.index, null, rule, ruleText);
  index = r.index; target = r.target; traced = null; away = null; result = null; ghosts = [];
  asPlayed = res.cases;
  week.setCases(res.cases);
  relayout();
  T = hours(); settleAll();
  mode = "ai";
}
async function answer(run: RunLog, r: Replay, t: number) {
  const a = parseAway(run.away);
  if (!a) { say(`It gave no answer${run.queries ? ` after ${run.queries} queries` : ""}.`); await sleep(2500); return; }
  say(`${run.queries ? `After ${run.queries} queries it` : "It"} keeps ${who(a.person)} at home on ${DAY_NAMES[a.day]}.`);
  await sleep(2400);
  if (!live(t)) return;
  seals.clear();
  await keepAway(a, 4);
  onDone = () => setActions([]);
  await waitPlayed(t);
  if (!live(t)) return;
  const kept = !week!.byId.has(r.target);
  say(`${kept ? "It worked" : "It did not work"}: ${who(r.target)} ${kept ? "stays clear all week" : `still turns positive, ${week!.clock(week!.byId.get(r.target)!.t)}`}. ${result!.after} positive instead of ${result!.before}.`);
  await sleep(3200);
}
async function graphPart(r: Replay, t: number) {
  const run = r.graph!;
  await setQuestion(r);
  if (!live(t)) return;
  say(`${MODEL[run.model] ?? run.model} gets the ward as a graph in Relate, through its MCP server. ${ask(r)}`);
  setActions([{ label: "Skip", on: () => { const k = ++aiToken; finishAI(r, k); } }]);
  await sleep(3400);
  const per = Math.max(700, Math.min(1900, 16000 / Math.max(1, run.steps.length)));
  for (const [i, s] of run.steps.entries()) {
    if (!live(t)) return;
    say(`${i + 1}. ${named(s.said)}`, s.tool === "read_cypher" ? s.q.replace(/\s+/g, " ").slice(0, 200) : "");
    const now = performance.now() / 1000;
    for (const id of s.seen) seals.set(id, now);
    await sleep(per);
  }
  if (!live(t)) return;
  await answer(run, r, t);
}
async function textPart(r: Replay, t: number) {
  const run = r.text!;
  await setQuestion(r);
  if (!live(t)) return;
  say(`The same model, given the whole week as text: every contact, hour by hour, about 42,000 tokens. ${ask(r)}`);
  setActions([{ label: "Skip", on: () => { const k = ++aiToken; finishAI(r, k); } }]);
  await sleep(3600);
  if (!live(t)) return;
  await answer(run, r, t);
}
async function rehearsePart(r: Replay, t: number) {
  const run = r.rehearse!;
  await setQuestion(r);
  if (!live(t)) return;
  say(`This time it may rehearse: keep someone at home on a copy of the ward and see what happens. Up to three times. ${ask(r)}`);
  setActions([{ label: "Skip", on: () => { const k = ++aiToken; finishAI(r, k); } }]);
  await sleep(3400);
  for (const [n, s] of run.tries.entries()) {
    const a = parseAway(s);
    if (!a || !live(t)) continue;
    const res = await ward.week(r.index, a, rule, ruleText);
    const hit = res.cases.find((c) => c.id === r.target);
    say(`Rehearsal ${n + 1}: ${who(a.person)} at home on ${DAY_NAMES[a.day]}, on a copy. ${cap(who(r.target))} ${hit ? "still turns positive" : "stays clear"}.`);
    seals.set(a.person, performance.now() / 1000);
    await sleep(2600);
  }
  if (!live(t)) return;
  await answer(run, r, t);
}
function finishAI(r: Replay, t: number) {
  if (!live(t)) return;
  if (mode === "playing") finish();
  seals.clear();
  const btn: { label: string; on: () => void }[] = [];
  if (r.graph) btn.push({ label: "Graph", on: () => { const k = ++aiToken; graphPart(r, k).then(() => finishAI(r, k)); } });
  if (r.text) btn.push({ label: "Text", on: () => { const k = ++aiToken; textPart(r, k).then(() => finishAI(r, k)); } });
  if (r.rehearse) btn.push({ label: "Rehearse", on: () => { const k = ++aiToken; rehearsePart(r, k).then(() => finishAI(r, k)); } });
  btn.push({ label: "Another question", on: openAI });
  btn.push({ label: "Done", on: () => { stopAI(); aiQueryEl.hidden = true; mode = "done"; target = r.target; doneActions(); } });
  setActions(btn);
  const tl = (c: string) => (r.tally[c]?.n ? `${c} ${r.tally[c].met}/${r.tally[c].n}` : "");
  const said = captionEl.textContent ?? "";
  say(`${said} Every recorded try at this question: ${["text", "search", "graph", "rehearse"].map(tl).filter(Boolean).join(", ")}.`);
}
async function playReplay(r: Replay) {
  const t = ++aiToken;
  document.body.classList.add("watching");
  setHint("");
  if (r.graph) await graphPart(r, t); else if (r.text) await textPart(r, t);
  if (!live(t)) return;
  if (r.graph && r.text) setActions([{ label: "Now the text", on: async () => { const k = ++aiToken; await textPart(r, k); finishAI(r, k); } }, { label: "Stop", on: () => finishAI(r, ++aiToken) }]);
  else finishAI(r, t);
}
document.getElementById("aiBtn")!.onclick = openAI;

// ---------- the drawer
initWardDrawer({
  ward, data: shipped,
  person: () => lastClicked ?? target ?? 1702,
  rule: () => rule,
  replay: async (r, text) => {
    if (index === null) { rule = r; ruleText = text; return "Saved. Click someone on the chart to play a week under it."; }
    const res = await ward.week(index, null, r, text);
    rule = r; ruleText = text;
    const before = asPlayed.length;
    asPlayed = res.cases; away = null; result = null; ghosts = []; traced = null; target = null;
    week!.setCases(res.cases);
    relayout();
    T = 0; arrived.clear();
    mode = "playing"; pace = 4;
    playActions();
    return `Played in ${res.ms.toFixed(0)} ms: ${res.cases.length} positive by Friday (${before} before).`;
  },
});
document.getElementById("graphBtn")!.onclick = () => { graphEl.hidden = !graphEl.hidden; };
document.getElementById("graphClose")!.onclick = () => { graphEl.hidden = true; };
const soundBtn = document.getElementById("soundBtn")!;
soundBtn.onclick = () => { sound.setMuted(!sound.isMuted()); soundBtn.textContent = sound.isMuted() ? "Sound off" : "Sound on"; };

// ---------- open the ward
resize();
requestAnimationFrame(frame);
setCaption("Opening the ward…");
ward.world().then((w) => {
  world = w;
  shippedRule = w.rule;
  people = w.people.map((p) => ({ id: p.id, role: p.role as Role }));
  const seen = new Set<string>();
  for (const [t, a, b] of w.contacts) for (const id of [a, b]) if (!seen.has(`${t}|${id}`)) { seen.add(`${t}|${id}`); busy.set(id, (busy.get(id) ?? 0) + 1); }
  week = new Week(w);
  relayout(true);
  startOver();
  const q = new URLSearchParams(location.search).get("index");
  if (q) startWeek(Number(q));
}).catch((e) => setCaption(`The ward could not open: ${e.message}`));

// for recording the demo
(window as any).ward = {
  get mode() { return mode; },
  get hover() { return hover; },
  start: (id: number) => startWeek(id),
  skip: () => finish(),
  pull: (id: number) => pull(id),
  away: (person: number, day: number) => keepAway({ person, day }),
  ai: (goal: string) => { const r = shipped.replays.find((x) => x.goal === goal); if (r) playReplay(r); },
  at: (id: number) => { const p = pos.get(id); const d = W / innerWidth; return p ? { x: p.x / d, y: (p.y - bustH() * 0.5) / d } : null; },
};
