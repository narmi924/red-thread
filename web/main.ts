// Red Thread: the stage, the play of one season, and pulling events back to the thread that caused them.
import seed from "../town/seed.json";
import ledger from "./ledger.json";
import curve from "./curve.json";
import { successChart, costChart, table, type Curve } from "./charts.ts";
import { Town, type Trace } from "./town.ts";
import { initRulesEditor } from "./rules-edit.ts";
import { renderLedger, type Ledger } from "./ledger-core.ts";
import * as sound from "./sound.ts";
import { LOOKS, drawPuppet, drawRods } from "../stage/puppet.ts";
import { makeCast, poseFor, stepCast, feetY, type Actor, type Action } from "../stage/cast.ts";
import { paintStreet, paintCloth, paintVignette, layout, placeX, WORLD_W, groundAt } from "../stage/scene.ts";
import type { TownEvent, ThreadTie } from "../engine/sim.ts";
import replays from "./runs.json";
import { makeAI, type Replay, type Variant } from "./ai.ts";
import { runLive, DEFAULT_MODEL } from "./live.ts";
import goals37 from "../goals/37.json";
import { CLASSIC, meetsAny } from "../tools/lib/goals.ts";

const cv = document.getElementById("stage") as HTMLCanvasElement;
const g = cv.getContext("2d")!;
const hintEl = document.getElementById("hint")!;
const captionEl = document.getElementById("caption")!;
const actionsEl = document.getElementById("actions")!;
const cardEl = document.getElementById("card")!;

const town = new Town();
const look = LOOKS[new URLSearchParams(location.search).get("look") ?? "lantern"] ?? LOOKS.lantern;
const cast = makeCast(seed, look);
const byId = new Map(cast.map((a) => [a.id, a]));
const placeById = new Map<string, any>(seed.places.map((p: any) => [p.id, p]));
const backstory = new Map<string, string>(seed.backstory.map((b: any) => [b.id, b.text]));
layout(seed.places);

const RED = "#c81d12";
const LABEL: Record<string, string> = {
  meet: "met", mend: "made peace", partners: "partners", mentor: "mentor", friends: "friends", proposal: "proposal",
  answer: "the answer", betrothal: "betrothed", jealousy: "jealousy", seen: "seen", confront: "a vow", elope: "eloped",
  wedding: "wedding", forgive: "debt torn up", callin: "debt called", help: "debt paid", paid: "paid", bargain: "promised away",
  default: "unpaid", fallout: "falling out", cutoff: "cut off", supplier: "new supplier", shortage: "ran out", evict: "evicted",
  ruin: "shut", peace: "peacemaker", brawl: "brawl", arrest: "the constable", fire: "fire", spread: "fire spreads",
  rescue: "the fire", illness: "illness", cure: "herbs", recover: "recovered", death: "death", festival: "twelfth night",
};
const MINOR = new Set(["cutoff", "shortage", "fallout", "arrest", "default", "paid", "supplier", "forgive", "recover", "illness", "confront", "spread", "cure"]);
// Different people in one event do different things: the one who gives in kneels, the one wronged weeps.
const ROLE: Record<string, Action[]> = {
  bargain: ["talk", "weep", "bow", "brood"], default: ["kneel", "point"], callin: ["point", "point", "brood"],
  evict: ["weep", "point"], death: ["brood", "weep"], arrest: ["point", "kneel"], help: ["talk", "bow"],
  proposal: ["bow", "talk", "talk"], answer: ["talk", "brood", "bow"], seen: ["brood", "brood", "point"],
  rescue: ["panic", "weep"], illness: ["brood", "weep"], cure: ["talk", "bow"],
};
const ACT: Record<string, Action> = {
  meet: "talk", mend: "bow", partners: "bow", mentor: "talk", friends: "bow", proposal: "talk", answer: "talk",
  betrothal: "bow", jealousy: "weep", seen: "point", confront: "argue", elope: "walk", wedding: "bow", forgive: "bow",
  callin: "point", help: "bow", paid: "bow", bargain: "kneel", default: "kneel", fallout: "argue", cutoff: "point",
  supplier: "bow", shortage: "brood", evict: "weep", ruin: "brood", peace: "argue", brawl: "fight", arrest: "point",
  fire: "panic", spread: "panic", rescue: "panic", illness: "brood", cure: "talk", recover: "cheer", death: "weep",
  festival: "cheer",
};

// ---------- sizing and painting
let W = 0, H = 0, zoom = 1, groundY = 0, street: HTMLCanvasElement, cloth: HTMLCanvasElement, vignette: HTMLCanvasElement;
const STREET_TOP = -560, STREET_H = 820;
let camX = placeX(4), camTarget = camX;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.floor(innerWidth * dpr); H = Math.floor(innerHeight * dpr);
  cv.width = W; cv.height = H;
  zoom = H / 960;
  groundY = H * 0.70;
  street = paintStreet(seed.places, zoom, STREET_TOP, STREET_H);
  cloth = paintCloth(W, H);
  vignette = paintVignette(W, H);
}
resize();
addEventListener("resize", () => { resize(); });

const sx = (wx: number) => (wx - camX) * zoom + W / 2;
const sy = (wy: number) => groundY + wy * zoom;
const wxOf = (px: number) => (px - W / 2) / zoom + camX;

// ---------- the season on the cord across the top
type Tag = { ev: TownEvent; x: number; y: number; shown: number; ghost?: boolean; fresh?: boolean };
let tags: Tag[] = [];
const cordY = () => H * 0.085;
const dayX = (d: number) => W * 0.14 + ((d - 0.5) / seed.season.days) * W * 0.78;
function layoutTags(events: TownEvent[], ghosts: TownEvent[] = []) {
  const perDay = new Map<number, number>();
  const all = [...events.map((e) => ({ e, ghost: false })), ...ghosts.map((e) => ({ e, ghost: true }))];
  return all.map(({ e, ghost }) => {
    const k = perDay.get(e.day) ?? 0;
    perDay.set(e.day, k + 1);
    return { ev: e, x: dayX(e.day), y: cordY() + 22 * zoom + k * 23 * zoom, shown: 0, ghost };
  });
}

// A word on a slip of paper, so it reads over leather and cloth alike.
function slip(text: string, x: number, y: number, font: string, ink = "rgba(43,22,12,.95)", align: "center" | "left" = "center") {
  g.save();
  g.font = font;
  const w = g.measureText(text).width + 12 * zoom, h = parseFloat(font.match(/(\d+(\.\d+)?)px/)![1]) * 1.35;
  const x0 = align === "center" ? x - w / 2 : x;
  g.fillStyle = "rgba(241,228,197,.88)";
  g.shadowColor = "rgba(40,20,8,.3)"; g.shadowBlur = 5 * zoom; g.shadowOffsetY = 2 * zoom;
  g.fillRect(x0, y - h * 0.78, w, h);
  g.shadowColor = "transparent";
  g.fillStyle = ink;
  g.textAlign = "left";
  g.fillText(text, x0 + 6 * zoom, y);
  g.restore();
}

// ---------- the ties that already exist, shown faintly around whoever the pointer is on
let ties: { a: string; b: string; type: string; amount: number | null }[] = [];
const refreshTies = () => town.ties().then((t) => (ties = t));
refreshTies();

// Coming back: replay the season from your saved thread and land on how it ended.
town.saved().then(async (saved) => {
  const t = saved[0];
  if (!t || !byId.get(t.a) || !byId.get(t.b) || mode !== "idle") return;
  restoring = true;
  await tie(byId.get(t.a)!, byId.get(t.b)!);
  finishPlay(true);
  restoring = false;
  setHint("Your town, as you left it. Click any slip above to see what caused it.");
}).catch(() => {});
const TIE_WORD: Record<string, string> = { loves: "loves", grudge: "holds a grudge", friend: "friends", married: "married", betrothed: "promised", owes: "owes", feud: "feud" };

function drawTies(who: Actor, hands: Map<string, { top: { x: number; y: number } }>) {
  const seen = new Set<string>();
  g.save();
  for (const t of ties) {
    if (t.a !== who.id && t.b !== who.id) continue;
    const other = byId.get(t.a === who.id ? t.b : t.a);
    if (!other || other.gone) continue;
    const k = [t.a, t.b].sort().join() + t.type;
    if (seen.has(k)) continue;
    const mutual = ties.some((u) => u.type === t.type && u.a === t.b && u.b === t.a);
    seen.add(k);
    const p = hands.get(who.id)?.top ?? { x: sx(who.x), y: sy(-230) };
    const q = hands.get(other.id)?.top ?? { x: sx(other.x), y: sy(-230) };
    const lift = Math.min(160, 40 + Math.abs(q.x - p.x) * 0.18) * zoom;
    const mx = (p.x + q.x) / 2, my = Math.min(p.y, q.y) - lift;
    g.strokeStyle = t.type === "grudge" || t.type === "feud" ? "rgba(60,20,10,.85)" : "rgba(43,22,12,.7)";
    g.lineWidth = 2.2 * zoom;
    g.setLineDash(t.type === "owes" ? [2 * zoom, 4 * zoom] : [7 * zoom, 5 * zoom]);
    g.beginPath(); g.moveTo(p.x, p.y - 6 * zoom); g.quadraticCurveTo(mx, my, q.x, q.y - 6 * zoom); g.stroke();
    g.setLineDash([]);
    const from = byId.get(t.a)!, to = byId.get(t.b)!;
    let word = TIE_WORD[t.type] ?? t.type;
    if (t.type === "loves") word = mutual ? "in love" : `${from.name} loves ${to.name}`;
    else if (t.type === "owes") word = `${from.name} owes ${to.name} ${t.amount}`;
    else if (t.type === "grudge") word = mutual ? "grudge" : `${from.name} holds a grudge`;
    const ly = (p.y + q.y) / 4 + my / 2 - 4 * zoom;
    const lx = Math.max(90 * zoom, Math.min(W - 90 * zoom, mx));
    const offscreen = q.x < 0 || q.x > W;
    slip(offscreen ? `${word}  (${other.name}, ${other.role}) ${q.x < 0 ? "‹" : "›"}` : word, lx, ly, `italic ${14 * zoom}px Georgia, serif`);
  }
  g.restore();
}

// ---------- state
type Mode = "idle" | "tying" | "playing" | "done" | "tracing";
let mode: Mode = "idle";
let picked: Actor | null = null;
let thread: { a: Actor; b: Actor; day: number; cut?: number } | null = null;
let events: TownEvent[] = [];
let playIndex = 0, playClock = 0, playDay = 0, dayClock = 0;
let mouse = { x: 0, y: 0 };
let hover: Actor | null = null;
let hoverTag: Tag | null = null;
let rope: { pts: { x: number; y: number; tag?: Tag }[]; drawn: number; start: number } | null = null;
let fires = new Map<string, number>(); // household place -> day it burned
let shut = new Set<string>(); // places whose shop has shut or been stripped bare
let caption = "";
let focus: Set<string> | null = null;
let playHeld = 0;
let festivalFolk = new Set<string>(); // the crowd on the bridge: on stage, but not named
const born = performance.now() / 1000;
let falling: { a: { x: number; y: number }; b: { x: number; y: number }; t0: number } | null = null;
let lastEnds: { a: { x: number; y: number }; b: { x: number; y: number } } | null = null;
let boats: { t0: number; x0: number; who: Actor[] }[] = [];
let restoring = false;
let idleSince = performance.now() / 1000, everHovered = false;

const HINT_IDLE = "Click one person, then another, to tie a red thread.";
const HINT_PULL = "Click any slip above to see what caused it.";
// the words under the stage; during a season they carry the day they happened on
function setCaption(s: string, day?: number) {
  caption = s;
  if (day === undefined) { captionEl.textContent = s; return; }
  const d = document.createElement("span"); d.className = "day"; d.textContent = `Day ${day}`;
  captionEl.replaceChildren(d, document.createTextNode(s));
}
function setHint(s: string) { hintEl.textContent = s; hintEl.classList.toggle("dim", !s); }
function setActions(btns: { label: string; cls?: string; on: () => void }[]) {
  actionsEl.replaceChildren(...btns.map((b) => { const el = document.createElement("button"); el.textContent = b.label; if (b.cls) el.className = b.cls; el.onclick = b.on; return el; }));
}

// ---------- picking people
function actorAt(px: number, py: number): Actor | null {
  let best: Actor | null = null, bd = Infinity;
  for (const a of cast) {
    if (a.gone) continue;
    const x = sx(a.x), y = sy(feetY(a));
    const h = 240 * a.size * zoom * (a.rig.costume.child ? 0.75 : 1);
    if (px > x - 34 * zoom && px < x + 34 * zoom && py < y && py > y - h) {
      const d = Math.abs(px - x);
      if (d < bd) { bd = d; best = a; }
    }
  }
  return best;
}
function tagAt(px: number, py: number) {
  for (const t of tags) if (t.shown > 0.5 && Math.abs(px - t.x) < 45 * zoom && py > t.y && py < t.y + 18 * zoom) return t;
  return null;
}

cv.addEventListener("pointermove", (e) => {
  const dpr = W / innerWidth;
  mouse = { x: e.clientX * dpr, y: e.clientY * dpr };
  hover = actorAt(mouse.x, mouse.y);
  hoverTag = mode === "done" || mode === "tracing" ? tagAt(mouse.x, mouse.y) : null;
  cv.className = mode === "tying" ? "tying" : hover || hoverTag ? "over" : "";
  if (hoverTag && mode === "done") setCaption(hoverTag.ev.text, hoverTag.ev.day);
});
cv.addEventListener("pointerdown", (e) => {
  const dpr = W / innerWidth;
  const px = e.clientX * dpr, py = e.clientY * dpr;
  const a = actorAt(px, py);
  const t = tagAt(px, py);
  cardEl.hidden = true;
  if ((mode === "done" || mode === "tracing") && t) return pull(t);
  if (ai.active) return;
  if ((mode === "idle" || mode === "tying") && a) return choose(a);
  if (mode === "tying") {
    picked = null; mode = "idle"; setHint(HINT_IDLE);
    return;
  }
  if ((mode === "done" || mode === "tracing") && a) return showCard(a, e.clientX, e.clientY);
});

function choose(a: Actor) {
  if (mode === "idle") {
    picked = a; mode = "tying";
    sound.pluck(262, 0.3);
    setHint(eyes ? `Now look toward someone for ${a.name}, and hold still.` : `Now click someone for ${a.name}.`);
  } else if (mode === "tying" && a !== picked) tie(picked!, a);
}

// ---------- tie with your eyes (optional; the camera only starts when asked)
let eyes: import("./gaze.ts").HeadPointer | null = null;
let gazeOn: Actor | null = null, gazeSince = 0;
const DWELL = 2.2; // seconds of holding still before someone is picked: long enough not to pick by accident
const eyesBtn = document.getElementById("eyesBtn")!;
const eyesVideo = document.getElementById("eyesVideo")!;
eyesBtn.onclick = async () => {
  if (eyes) {
    eyes.stop(); eyes = null; eyesVideo.replaceChildren(); eyesVideo.hidden = true;
    eyesBtn.textContent = "Tie with your eyes";
    return;
  }
  eyesBtn.textContent = "Starting the camera…";
  try {
    const { HeadPointer } = await import("./gaze.ts");
    const hp = new HeadPointer();
    await hp.start();
    eyes = hp;
    hp.video.className = "mirror";
    eyesVideo.replaceChildren(hp.video);
    eyesVideo.hidden = false;
    eyesBtn.textContent = "Stop the camera";
    if (mode === "idle") setHint("Turn your head toward someone, and hold still.");
  } catch (e: any) {
    eyesBtn.textContent = "Tie with your eyes";
    setCaption(e?.name === "NotAllowedError" ? "The camera was not allowed. The mouse works just as well." : "No camera found. The mouse works just as well.");
  }
};
function eyesStep(t: number) {
  if (!eyes) return null;
  if (!eyes.seen) { gazeOn = null; return null; }
  const gx = eyes.x * W;
  // snap to the nearest person on stage
  let best: Actor | null = null, bd = 140 * zoom;
  for (const a of cast) {
    if (a.gone || a === picked) continue;
    const d = Math.abs(sx(a.x) - gx);
    if (d < bd) { bd = d; best = a; }
  }
  if (mode === "tying" || mode === "idle") mouse = { x: gx, y: best ? sy(feetY(best) - 140) : groundY - 160 * zoom };
  if (mode !== "idle" && mode !== "tying") { gazeOn = null; return null; }
  if (best !== gazeOn) { gazeOn = best; gazeSince = t; }
  if (gazeOn && t - gazeSince > DWELL) { const a = gazeOn; gazeOn = null; gazeSince = t + 0.8; choose(a); }
  return { gx, on: gazeOn, k: gazeOn ? Math.max(0, Math.min(1, (t - gazeSince - 0.4) / (DWELL - 0.4))) : 0 };
}

// ---------- tying and playing a season
async function tie(a: Actor, b: Actor, given?: TownEvent[]) {
  thread = { a, b, day: 1 };
  if (!restoring) sound.pluck(196);
  picked = null;
  mode = "playing";
  setHint("");
  setCaption(`You tied ${a.name} and ${b.name} together.`);
  for (const x of cast) { x.gone = false; x.target = x.home; (x as any).dying = undefined; }
  fires = new Map();
  shut = new Set();
  festival = null;
  festivalFolk = new Set();
  boats = [];
  events = []; tags = []; playIndex = 0; playClock = -Infinity; // nothing plays until the season comes back from the worker
  const ties: ThreadTie[] = [{ a: a.id, b: b.id, day: 1 }];
  town.save(ties);
  const season = given ? { events: given } : await town.season(ties);
  events = season.events;
  tags = layoutTags(events);
  playIndex = 0; playClock = -1.2; playDay = 0; dayClock = 0;
  playActions();
}

function placeOf(ev: TownEvent) {
  const p = placeById.get(ev.at ?? "bridge") ?? placeById.get("bridge");
  return placeX(p.x);
}

function stage(ev: TownEvent, t: number) {
  const cx = placeOf(ev);
  camTarget = cx;
  let who = ev.who.map((id) => byId.get(id)!).filter((a) => a && !a.gone);
  // a lit twelfth night brings the whole town out onto the bridge; a dark one keeps everyone home
  if (ev.kind === "festival" && ev.text.startsWith("Lanterns")) {
    // this season's newlyweds in the middle of the bridge, the neighbours around them
    const wed = events.filter((e) => e.kind === "wedding").flatMap((e) => e.who).map((id) => byId.get(id)!).filter((a) => a && !a.gone);
    const crowd = cast.filter((a) => !a.gone && !wed.includes(a)).sort((p, q) => Math.abs(p.home - cx) - Math.abs(q.home - cx)).slice(0, 12 - wed.length);
    const left = crowd.filter((_, i) => i % 2 === 0), right = crowd.filter((_, i) => i % 2 === 1);
    who = [...left.reverse(), ...wed, ...right];
    focus = new Set(who.map((a) => a.id));
    festival = "lit";
    who.forEach((a, i) => {
      a.target = cx + (i - (who.length - 1) / 2) * 80;
      a.face = 0;
      (a as any).after = wed.includes(a) ? "bow" : "cheer";
    });
    festivalFolk = new Set(crowd.map((a) => a.id));
    return;
  }
  focus = new Set(who.map((a) => a.id));
  // the families of an eloping pair only find out in the morning: they stay home
  const movers = ev.kind === "elope" ? who.slice(0, 2) : who;
  const n = movers.length;
  movers.forEach((a, i) => {
    const off = n === 1 ? 0 : (i - (n - 1) / 2) * 96;
    a.target = Math.max(60, Math.min(WORLD_W - 60, cx + off));
    a.face = n === 1 ? 0 : off < 0 ? 1 : -1;
    (a as any).after = ROLE[ev.kind]?.[i] ?? ROLE[ev.kind]?.at(-1) ?? ACT[ev.kind] ?? "talk";
    if (Math.abs(a.target - a.x) < 3) { a.action = (a as any).after; a.since = t; if (a.face) a.dir = a.face; }
  });
  // what the event does to who is still on stage
  const first = who[0];
  if (ev.kind === "elope") {
    for (const a of who.slice(0, 2)) { a.target = placeX(placeById.get("pier").x) + 40; (a as any).leave = t + 1.6; }
    boats.push({ t0: t + 1.6, x0: placeX(placeById.get("pier").x) + 40, who: who.slice(0, 2) });
  }
  if ((ev.kind === "death" || ev.kind === "evict") && first) (first as any).leave = t + (ev.kind === "death" ? 2.6 : 1.8);
  if (ev.kind === "arrest" && /locked|chains/.test(ev.text)) { const x = byId.get(ev.who[1]); if (x) (x as any).leave = t + 2; }
  if (ev.kind === "fire" || ev.kind === "spread") fires.set(ev.at, ev.day);
  if (ev.kind === "ruin" || ev.kind === "seize") shut.add(ev.at);
  if (ev.kind === "festival") festival = ev.text.startsWith("Lanterns") ? "lit" : "dark";
  if (ev.kind === "death" && first) (first as any).dying = t;
}

function finishPlay(skip: boolean) {
  focus = null;
  if (skip) {
    for (; playIndex < events.length; playIndex++) stage(events[playIndex], performance.now() / 1000);
    for (const a of cast) if ((a as any).leave) { a.gone = true; (a as any).leave = undefined; }
    for (const a of cast) if ((a as any).dying) { a.gone = true; a.alpha = 0; }
    boats = [];
  }
  for (const t of tags) t.shown = Math.max(t.shown, 0.01);
  for (const a of cast) { a.target = a.gone ? a.x : a.home; a.face = 0; (a as any).after = "rest"; }
  camTarget = (thread ? (thread.a.home + thread.b.home) / 2 : placeX(4));
  mode = "done";
  refreshTies();
  setCaption("");
  setActions([]);
  // until someone pulls their first slip, the slip of the season's biggest event breathes, and the hint names it
  const big = pulled || !thread ? null : tags.filter((x) => !x.ghost && BIG.includes(x.ev.kind))
    .sort((a, b) => BIG.indexOf(a.ev.kind) - BIG.indexOf(b.ev.kind) || b.ev.day - a.ev.day)[0];
  pulse = big?.ev.id ?? null;
  setHint(big ? `Click the "${LABEL[big.ev.kind]}" slip above to see what caused it.` : HINT_PULL);
}
let pulse: string | null = null, pulled = false;
const BIG = ["fire", "elope", "death", "wedding", "ruin", "evict", "bargain", "brawl"];

// how fast a season plays: at 1x every line stays up long enough to read; Faster doubles it
let pace = 1;
function playActions() {
  setActions([
    { label: pace === 1 ? "Faster" : "Slower", on: () => { pace = pace === 1 ? 2 : 1; playActions(); } },
    { label: "Skip", on: () => finishPlay(true) },
  ]);
}

function playStep(dt: number, t: number) {
  dt *= pace;
  playClock += dt;
  if (playIndex >= events.length) { if (playClock > 2.5) finishPlay(false); return; }
  const ev = events[playIndex];
  if (playDay < ev.day) {
    dayClock += dt;
    if (dayClock > 0.6) { playDay++; dayClock = 0; }
    return;
  }
  if (playClock < 0) {
    // hold the next event until everyone in this one has arrived (but not for ever)
    const late = focus && [...focus].some((id) => { const a = byId.get(id)!; return !a.gone && Math.abs(a.target - a.x) > 30; });
    if (late && playClock > -0.6 && (playHeld += dt) < 2) playClock -= dt;
    return;
  }
  playHeld = 0;
  stage(ev, t);
  const tag = tags.find((x) => x.ev.id === ev.id);
  if (tag) tag.shown = 0.01;
  setCaption(ev.text, ev.day);
  sound.forEvent(ev.kind);
  playIndex++;
  // time to read the line before the next one comes
  playClock = -(MINOR.has(ev.kind) ? 1.3 + ev.text.length / 60 : Math.min(5.5, 1.9 + ev.text.length / 40));
}

// ---------- pulling an event back to its thread
async function pull(tag: Tag) {
  pulse = null; pulled = true;
  mode = "tracing";
  setHint("");
  setActions([]);
  const tr: Trace = await town.trace(tag.ev.id);
  lastTrace = { id: tag.ev.id, text: tag.ev.text };
  if (!graphEl.hidden) { queryEl.value = EXAMPLES[0][1](); runQuery(); }
  const tagById = new Map(tags.map((x) => [x.ev.id, x]));
  if (!tr.chain) {
    const roots = tr.roots.map((r) => backstory.get(r.root)).filter(Boolean);
    rope = null;
    setCaption(`${tag.ev.text}  It was coming anyway: ${roots[0] ?? "the town was already like this."}`);
    mode = "done";
    return;
  }
  const pts = tr.chain.map((id) => {
    const tg = tagById.get(id);
    if (tg) return { x: tg.x - 38 * zoom, y: tg.y - 3 * zoom, tag: tg };
    return { x: 0, y: 0 }; // the thread itself, placed each frame
  });
  rope = { pts, drawn: 0, start: performance.now() / 1000 };
  if (thread) camTarget = (thread.a.x + thread.b.x) / 2;
  setCaption(`Pulling "${LABEL[tag.ev.kind]}" back: ${tr.steps} knots, ${tr.ms.toFixed(1)} ms in Relate.`);
}

function cutThread() {
  if (!thread) return;
  const before = events;
  thread.cut = performance.now() / 1000;
  if (lastEnds) falling = { ...lastEnds, t0: thread.cut };
  sound.snip();
  rope = null;
  setActions([]);
  setHint("");
  setCaption("Snip.");
  town.season([]).then((s) => {
    const key = (e: TownEvent) => `${e.day}|${e.text}`;
    const now = new Set(s.events.map(key));
    const was = new Set(before.map(key));
    const gone = before.filter((e) => !now.has(key(e)));
    const fresh = s.events.filter((e) => !was.has(key(e)));
    events = s.events;
    tags = layoutTags(s.events, gone);
    for (const t of tags) { t.shown = 1; if (fresh.some((f) => f.id === t.ev.id && f.text === t.ev.text)) t.fresh = true; }
    for (const a of cast) { a.gone = false; a.target = a.home; (a as any).dying = undefined; }
    fires = new Map();
    shut = new Set();
  shut = new Set();
    festival = null;
    boats = [];
    for (const e of s.events) {
      if (e.kind === "elope") e.who.forEach((id) => (byId.get(id)!.gone = true));
      if (e.kind === "death" || e.kind === "evict") byId.get(e.who[0])!.gone = true;
      if (e.kind === "fire" || e.kind === "spread") fires.set(e.at, e.day);
      if (e.kind === "ruin" || e.kind === "seize") shut.add(e.at);
      if (e.kind === "festival") festival = e.text.startsWith("Lanterns") ? "lit" : "dark";
    }
    for (const a of cast) if (a.gone) a.alpha = 0;
    const NOUN: Record<string, string> = { fire: "fire", death: "death", elope: "elopement", wedding: "wedding", ruin: "shop shut", evict: "eviction", brawl: "brawl", bargain: "broken engagement" };
    const big = (es: TownEvent[]) => [...new Set(es.filter((e) => e.kind in NOUN).map((e) => NOUN[e.kind]))];
    const lost = big(gone), got = big(fresh);
    const parts = [];
    if (gone.length) parts.push(`${gone.length} things never happened${lost.length ? ` (no ${lost.join(", no ")})` : ""}`);
    if (fresh.length) parts.push(`${fresh.length} happened instead${got.length ? ` (${got.join(", ")})` : ""}`);
    setCaption(`Without your thread: ${parts.join("; ") || "nothing changed"}.`);
    thread = null;
    town.save([]);
    refreshTies();
    mode = "idle";
    setHint("Click one person, then another, to tie a new thread.");
  });
}

// ---------- the card for one villager
async function showCard(a: Actor, cx: number, cy: number) {
  const heard = await town.heard(a.id);
  const name = (id: string | null) => (id ? byId.get(id)?.name ?? id : "");
  cardEl.innerHTML = "";
  const h = document.createElement("h3"); h.textContent = a.name;
  const r = document.createElement("p"); r.className = "role"; r.textContent = a.role;
  const ol = document.createElement("ol");
  for (const x of heard) {
    const li = document.createElement("li");
    li.textContent = x.text;
    const s = document.createElement("small");
    s.textContent = x.source ? `heard it from ${name(x.source)} on day ${x.day}` : `was there, day ${x.day}`;
    li.append(s);
    ol.append(li);
  }
  if (!heard.length) { const li = document.createElement("li"); li.textContent = "Has heard nothing yet."; ol.append(li); }
  const p = document.createElement("p"); p.textContent = "What they know, and who told them:"; p.style.margin = "0 0 6px";
  const b = document.createElement("button"); b.textContent = `Tie a new thread from ${a.name}`;
  b.onclick = () => { cardEl.hidden = true; resetForNewThread(); picked = a; mode = "tying"; setHint(`Now click someone for ${a.name}.`); };
  cardEl.append(h, r, p, ol, b);
  cardEl.style.left = `${Math.min(cx + 16, innerWidth - 360)}px`;
  cardEl.style.top = `${Math.max(16, Math.min(cy - 120, innerHeight - 420))}px`;
  cardEl.hidden = false;
}
function resetForNewThread() {
  thread = null; rope = null; tags = []; events = [];
  for (const a of cast) { a.gone = false; a.target = a.home; (a as any).dying = undefined; }
  fires = new Map();
  shut = new Set();
  // the last season's night and boats go too, so a fresh start is lit like the first one
  festival = null; festivalFolk = new Set(); boats = []; falling = null;
  setCaption("");
}

// ---------- the graph drawer: the Cypher behind what you just saw, and a box to ask your own
const graphEl = document.getElementById("graph")!;
const queryEl = document.getElementById("query") as HTMLTextAreaElement;
const resultEl = document.getElementById("result")!;
const queryInfo = document.getElementById("queryInfo")!;
let lastTrace: { id: string; text: string } | null = null;
const EXAMPLES: [string, () => string][] = [
  ["Pull the last event you clicked back to its thread", () => lastTrace
    ? `// "${lastTrace.text}"\nMATCH p = (e:Event {id: '${lastTrace.id}'})-[:CAUSED_BY*1..30]->(t:Thread)\nRETURN [x IN nodes(p) | x.text] AS chain, length(p) AS knots\nORDER BY knots DESC LIMIT 1`
    : "MATCH p = (e:Event)-[:CAUSED_BY*1..30]->(t:Thread)\nRETURN e.day AS day, e.text AS event, length(p) AS knots\nORDER BY knots DESC LIMIT 5"],
  ["Everything your thread set off", () => "MATCH (e:Event)-[:CAUSED_BY*1..30]->(t:Thread)\nRETURN DISTINCT e.day AS day, e.kind AS kind, e.text AS event\nORDER BY day"],
  ["How news of the illness travelled", () => "MATCH (p:Person)-[h:HEARD]->(e:Event {kind: 'illness'})\nOPTIONAL MATCH (s:Person {id: h.from})\nRETURN h.day AS day, p.name AS heard, s.name AS from_whom\nORDER BY day"],
  ["Who tells whom", () => "MATCH (q:Person)-[:TRUSTS]->(p:Person)\nRETURN p.name AS tells, collect(q.name) AS listeners\nORDER BY size(listeners) DESC LIMIT 10"],
  ["What each house owes", () => "MATCH (a:Household)-[o:OWES]->(b:Household)\nRETURN a.name AS debtor, b.name AS creditor, o.amount AS strings, o.due AS due_day"],
  ["The rules, as Cypher", () => "MATCH (r:Rule)\nRETURN r.file AS rule, r.about AS what_it_does, r.query AS cypher\nORDER BY r.n"],
  ["The whole graph, counted", () => "MATCH (n) WITH labels(n)[0] AS label, count(*) AS nodes\nRETURN label, nodes ORDER BY nodes DESC"],
];
// The matchmaker's ledger, worked out ahead of time by tying every possible pair once (tools/ledger.ts),
// and the rule editor, which replays the season and recounts the ledger under the visitor's rules (rules-edit.ts).
renderLedger(document.getElementById("ledger")!, ledger as Ledger);
initRulesEditor({
  town, root: document.getElementById("rulesEdit")!, ledgerEl: document.getElementById("ledger")!, shipped: ledger as Ledger,
  threads: () => (thread ? [{ a: thread.a.id, b: thread.b.id, day: 1 }] : []),
  replayStage: async (events) => { if (!thread) return; const { a, b } = thread; restoring = true; await tie(a, b, events); finishPlay(true); restoring = false; },
});
{
  // The matchmaker experiment (tools/experiment.ts): the same model, the same goal, four ways to get at the town.
  // Two charts from web/curve.json (tools/runsdb.ts): success by chain length, and the cost of one try by town size.
  const el = document.getElementById("agents")!;
  const c = curve as unknown as Curve;
  const models = [...new Set(c.cells.map((x) => x.model))];
  let model = models.includes("gpt-6.2-sol") ? "gpt-6.2-sol" : models[0];
  let place = "all";
  const h = document.createElement("h3"); h.textContent = "An AI as matchmaker";
  const p = document.createElement("p");
  const pick = document.createElement("p"); pick.className = "pick";
  const h1 = document.createElement("h4"); h1.textContent = "How often the wish came true, by how many causes lie between it and the thread";
  const c1 = document.createElement("div");
  const h2 = document.createElement("h4"); h2.textContent = "What one try costs, by the size of the town";
  const c2 = document.createElement("div");
  const note = document.createElement("p"); note.className = "small";
  const more = document.createElement("button"); more.className = "linkish"; more.textContent = "Show the numbers";
  const tbl = document.createElement("div"); tbl.className = "numbers"; tbl.hidden = true;
  more.onclick = () => { tbl.hidden = !tbl.hidden; more.textContent = tbl.hidden ? "Show the numbers" : "Hide the numbers"; };
  const LABEL: Record<string, string> = { "gpt-6.2-sol": "GPT-6.2 Sol", "claude-sonnet-5-5": "Claude Sonnet 5.5", "deepseek-flash": "DeepSeek Flash", "claude-haiku-5-5": "Claude Haiku 5.5", "gpt-6-luna": "GPT-6 Luna" };
  const render = () => {
    const towns = ["all", ...[...c.towns].sort((a, b) => a.people - b.people).map((t) => t.town)].filter((t) => t === "all" || c.cells.some((x) => x.model === model && x.town === t));
    if (!towns.includes(place)) place = "all";
    pick.replaceChildren(
      ...models.map((m) => { const b = document.createElement("button"); b.textContent = LABEL[m] ?? m; b.className = m === model ? "on" : ""; b.onclick = () => { model = m; render(); }; return b; }),
      document.createElement("br"),
      ...towns.map((t) => { const b = document.createElement("button"); const n = c.towns.find((x) => x.town === t)?.people; b.textContent = t === "all" ? "all towns" : `${n?.toLocaleString("en")} people`; b.className = t === place ? "on" : ""; b.onclick = () => { place = t; render(); }; return b; }),
    );
    c1.innerHTML = successChart(c, model, place);
    const cc = costChart(c, model);
    c2.innerHTML = cc.svg;
    tbl.innerHTML = table(c, model);
    const n = c.cells.filter((x) => x.model === model).reduce((s, x) => s + x.n, 0);
    note.textContent = `${n} tries by ${LABEL[model] ?? model} (reasoning effort high). Each try is one goal, one model, one way in; the answer is played out for a full season and counts only if the wish comes true. ` +
      (cc.cross ? `From ${cc.cross.people.toLocaleString("en")} people on, reading the whole town as text costs more than asking the graph.` : "Reading the town as text stayed cheaper than asking the graph at every size tried.");
  };
  p.textContent = "A model is given a wish for the town and asked which one thread to tie. It gets the town one of four ways: the whole town as text; the same text cut into passages it can search (Relate's vector and full-text indexes); the graph, through Relate's MCP server; or the graph plus a rehearsal tool that plays a season on a copy, up to three times. Wishes and towns are generated; the bigger towns add streets around these 37 people.";
  if (c.cells.length) { render(); el.append(h, p, pick, h1, c1, h2, c2, note, more, tbl); }
}
const examplesEl = document.getElementById("examples")!;
for (const [label, q] of EXAMPLES) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = () => { queryEl.value = q(); runQuery(); };
  examplesEl.append(b);
}
async function runQuery() {
  resultEl.textContent = "";
  queryInfo.textContent = "running…";
  try {
    const r = await town.cypher(queryEl.value.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n"));
    queryInfo.textContent = `${r.rows.length} row${r.rows.length === 1 ? "" : "s"} in ${r.ms.toFixed(1)} ms`;
    if (!r.rows.length) return;
    const cols = Object.keys(r.rows[0]);
    const t = document.createElement("table");
    const hr = t.insertRow();
    for (const c of cols) { const th = document.createElement("th"); th.textContent = c; hr.append(th); }
    for (const row of r.rows.slice(0, 200)) {
      const tr = t.insertRow();
      for (const c of cols) {
        const v = row[c];
        tr.insertCell().textContent = Array.isArray(v) ? v.join("  ←  ") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "");
      }
    }
    resultEl.append(t);
  } catch (e: any) {
    queryInfo.textContent = "";
    const d = document.createElement("div"); d.className = "err"; d.textContent = e.message; resultEl.append(d);
  }
}
document.getElementById("runQuery")!.onclick = runQuery;
queryEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) runQuery(); });
document.getElementById("graphBtn")!.onclick = () => {
  graphEl.hidden = !graphEl.hidden;
  if (!graphEl.hidden) { queryEl.value = EXAMPLES[0][1](); runQuery(); }
};
const soundBtn = document.getElementById("soundBtn")!;
soundBtn.onclick = () => { sound.setMuted(!sound.isMuted()); soundBtn.textContent = sound.isMuted() ? "Sound off" : "Sound on"; };
document.getElementById("graphClose")!.onclick = () => { graphEl.hidden = true; };

// ---------- watch an AI try: recorded runs of the matchmaker experiment, replayed on this stage
let lastHands = new Map<string, { top: { x: number; y: number } }>();
const MODEL_LABEL: Record<string, string> = { "gpt-6.2-sol": "GPT-6.2 Sol", "claude-sonnet-5-5": "Claude Sonnet 5.5", "deepseek-flash": "DeepSeek Flash", "claude-haiku-5-5": "Claude Haiku 5.5", "gpt-6-luna": "GPT-6 Luna" };
const ai = makeAI({
  byId,
  headOf: (a) => lastHands.get(a.id)?.top ?? { x: sx(a.x), y: sy(feetY(a) - 230) },
  W: () => W, H: () => H, zoom: () => zoom,
  look: (x) => { camTarget = x; },
  tie: (a, b) => tie(byId.get(a)!, byId.get(b)!),
  ghost: async (a, b) => {
    const k = (e: TownEvent) => `${e.day}|${e.text}`;
    const base = await town.season([]);
    const s = await town.season([{ a, b, day: 1 }]);
    const was = new Set(base.events.map(k)), now = new Set(s.events.map(k));
    return { fresh: s.events.filter((e) => !was.has(k(e))), gone: base.events.filter((e) => !now.has(k(e))) };
  },
  mode: () => mode,
  skip: () => finishPlay(true),
  reset: () => { resetForNewThread(); mode = "idle"; picked = null; setActions([]); setHint(""); },
  caption: (s) => setCaption(s),
  hint: (s) => setHint(s),
  actions: (b) => setActions(b),
  events: () => events,
  nameOf: (id) => byId.get(id)?.name ?? seed.households.find((h: any) => h.id === id)?.name ?? id,
  membersOf: (h) => seed.people.filter((p: any) => p.house === h).map((p: any) => p.id),
  snap: (a, b) => {
    const pa = lastHands.get(a), pb = lastHands.get(b);
    if (pa && pb) falling = { a: { x: pa.top.x, y: pa.top.y + 60 * zoom }, b: { x: pb.top.x, y: pb.top.y + 60 * zoom }, t0: performance.now() / 1000 };
    sound.snip();
  },
}, replays as unknown as Replay[], (new URLSearchParams(location.search).get("ai") ?? "seal") as Variant, (m) => MODEL_LABEL[m] ?? m, {
  defaults: DEFAULT_MODEL,
  wishes: [...(goals37.goals as any[]), ...CLASSIC].map((g) => ({ id: g.id, ask: g.ask, met: (es: any[]) => meetsAny(g, es) })),
  run: (o) => runLive({
    ...o, board: (q) => town.board(q),
    ids: new Set(seed.people.map((p: any) => p.id)),
    known: new Set([...seed.people.map((p: any) => p.id), ...seed.households.map((h: any) => h.id)]),
  }),
});
document.getElementById("aiBtn")!.onclick = () => { if (mode === "playing") finishPlay(true); graphEl.hidden = true; ai.open(); };

// ---------- drawing
function drawStringPath(pts: { x: number; y: number }[], w: number, color = RED, sag = 0.08) {
  const path = (dx: number, dy: number) => {
    g.beginPath();
    g.moveTo(pts[0].x + dx, pts[0].y + dy);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      const mx = (p.x + q.x) / 2, s = Math.abs(q.x - p.x) * sag + 10 * zoom;
      g.quadraticCurveTo(mx + dx, Math.max(p.y, q.y) + s + dy, q.x + dx, q.y + dy);
    }
  };
  g.save();
  g.lineCap = "round";
  g.filter = `blur(${6 * zoom}px)`; g.globalAlpha = 0.4; g.strokeStyle = "#3a0d07"; g.lineWidth = w + 2; path(9 * zoom, 13 * zoom); g.stroke();
  g.filter = "none"; g.globalAlpha = 1; g.strokeStyle = color; g.lineWidth = w; path(0, 0); g.stroke();
  g.setLineDash([3 * zoom, 5 * zoom]); g.strokeStyle = "rgba(255,150,120,.6)"; g.lineWidth = w * 0.35; path(0, -1); g.stroke();
  g.restore();
}
function knot(x: number, y: number, s = 1) {
  g.save();
  g.strokeStyle = RED; g.lineWidth = 3 * zoom * s;
  for (const [dx, dy] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) { g.beginPath(); g.arc(x + dx * zoom * s, y + dy * zoom * s, 4.6 * zoom * s, 0, 7); g.stroke(); }
  g.restore();
}

function drawTags(t: number) {
  if (!tags.length) return;
  g.save();
  // the cord, with a bead for each day
  g.strokeStyle = "rgba(43,22,12,.75)"; g.lineWidth = 2 * zoom;
  g.beginPath(); g.moveTo(dayX(0.3), cordY()); g.lineTo(dayX(seed.season.days + 0.7), cordY()); g.stroke();
  g.font = `${11 * zoom}px Georgia, serif`; g.textAlign = "center"; g.fillStyle = "rgba(43,22,12,.7)";
  for (let d = 1; d <= seed.season.days; d++) {
    g.beginPath(); g.arc(dayX(d), cordY(), 3 * zoom, 0, 7); g.fill();
    g.fillText(`day ${d}`, dayX(d), cordY() - 9 * zoom);
  }
  if (mode === "playing") { g.fillStyle = RED; g.beginPath(); g.arc(dayX(Math.max(1, playDay)), cordY(), 6 * zoom, 0, 7); g.fill(); g.fillStyle = "rgba(43,22,12,.7)"; }
  for (const tg of tags) {
    if (tg.shown <= 0) continue;
    tg.shown = Math.min(1, tg.shown + 0.05);
    const onRope = rope?.pts.some((p, i) => p.tag === tg && i <= rope!.drawn);
    const w = 90 * zoom, h = 18 * zoom;
    g.globalAlpha = tg.shown * (tg.ghost ? 0.45 : 1);
    g.strokeStyle = "rgba(43,22,12,.45)"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(tg.x, cordY()); g.lineTo(tg.x, tg.y); g.stroke();
    g.fillStyle = tg.ghost ? "rgba(241,228,197,.35)" : onRope ? "#fff3d9" : tg === hoverTag ? "#f8ecd2" : "#ead9b4";
    g.shadowColor = "rgba(40,20,8,.35)"; g.shadowBlur = 6 * zoom; g.shadowOffsetX = 2 * zoom; g.shadowOffsetY = 3 * zoom;
    g.fillRect(tg.x - w / 2, tg.y, w, h);
    g.shadowColor = "transparent";
    if (tg.ghost) { g.setLineDash([3, 3]); g.strokeRect(tg.x - w / 2, tg.y, w, h); g.setLineDash([]); }
    if (tg.fresh) { g.strokeStyle = RED; g.strokeRect(tg.x - w / 2, tg.y, w, h); }
    if (pulse === tg.ev.id && mode === "done") {
      g.save(); g.strokeStyle = RED; g.lineWidth = 2 * zoom; g.globalAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 4));
      g.strokeRect(tg.x - w / 2 - 3 * zoom, tg.y - 3 * zoom, w + 6 * zoom, h + 6 * zoom); g.restore();
    }
    g.fillStyle = onRope ? RED : "#2b160c";
    g.font = `${(onRope ? 600 : 400)} ${12 * zoom}px Georgia, serif`;
    g.fillText(LABEL[tg.ev.kind] ?? tg.ev.kind, tg.x + 4 * zoom, tg.y + 13 * zoom);
    if (tg.ghost) { g.strokeStyle = "rgba(43,22,12,.6)"; g.beginPath(); g.moveTo(tg.x - w / 2 + 6, tg.y + h / 2); g.lineTo(tg.x + w / 2 - 6, tg.y + h / 2); g.stroke(); }
  }
  g.restore();
}

// Fire is cut from red and amber leather with flame-shaped holes; it lights the cloth from behind.
function flame(x: number, base: number, h: number, w: number, color: string, t: number, i: number) {
  const sway = Math.sin(t * 5 + i * 1.3) * w * 0.35;
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x - w, base);
  g.bezierCurveTo(x - w * 1.25, base - h * 0.45, x + sway * 0.3, base - h * 0.6, x + sway - w * 0.15, base - h);
  g.bezierCurveTo(x + w * 0.9 + sway * 0.3, base - h * 0.7, x + w * 1.3, base - h * 0.3, x + w, base);
  g.fill();
}
function drawFire(t: number) {
  for (const [at, day] of fires) {
    const x = sx(placeX(placeById.get(at).x));
    const burning = mode === "playing" && playDay - day < 2;
    const base = sy(-6);
    g.save();
    if (burning) {
      // the glow on the cloth
      g.globalCompositeOperation = "screen";
      const flick = 0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 5.3);
      const glow = g.createRadialGradient(x, sy(-120), 10 * zoom, x, sy(-120), 420 * zoom);
      glow.addColorStop(0, `rgba(255,150,60,${0.55 * flick})`);
      glow.addColorStop(1, "rgba(255,120,40,0)");
      g.fillStyle = glow;
      g.fillRect(x - 450 * zoom, sy(-560), 900 * zoom, 620 * zoom);
      g.globalCompositeOperation = "multiply";
      for (let i = 0; i < 11; i++) {
        const fx = x + (i - 5) * 26 * zoom;
        const h = 260 * zoom * (0.55 + 0.45 * Math.abs(Math.sin(t * 3.7 + i * 1.9))) * (1 - Math.abs(i - 5) / 9);
        flame(fx, base, h, 30 * zoom, i % 2 ? "#b8320f" : "#d9861a", t, i);
      }
    } else {
      // after: soot on the cloth where the house stood, and a thin smoke still rising
      g.globalCompositeOperation = "multiply";
      const soot = g.createRadialGradient(x, sy(-90), 20 * zoom, x, sy(-90), 220 * zoom);
      soot.addColorStop(0, "rgba(40,22,12,.55)");
      soot.addColorStop(1, "rgba(40,22,12,0)");
      g.fillStyle = soot;
      g.fillRect(x - 240 * zoom, sy(-330), 480 * zoom, 340 * zoom);
      g.strokeStyle = "rgba(60,45,35,.25)";
      g.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        g.lineWidth = (16 - i * 4) * zoom;
        g.beginPath();
        const x0 = x + (i - 1) * 40 * zoom;
        g.moveTo(x0, sy(-150));
        for (let k = 1; k <= 8; k++) g.lineTo(x0 + Math.sin(t * 0.8 + k * 0.9 + i) * 22 * zoom, sy(-150 - k * 40));
        g.stroke();
      }
    }
    g.restore();
  }
}

// Twelfth night: amber lanterns along the bridge rail if the town still has them.
let festival: "lit" | "dark" | null = null;
function drawFestival(t: number) {
  if (!festival) return;
  g.save();
  // night falls on the twelfth day either way; only the lanterns decide whether it is warm
  g.globalCompositeOperation = "multiply";
  g.fillStyle = festival === "dark" ? "rgba(52,38,28,.55)" : "rgba(70,52,36,.38)";
  g.fillRect(0, 0, W, H);
  if (festival === "dark") {
  } else {
    const b0 = placeX(placeById.get("bridge").x) - 150, b1 = b0 + 300;
    for (let i = 0; i <= 8; i++) {
      const wx = b0 + (i / 8) * (b1 - b0);
      const lx = sx(wx), ly = sy(groundAt(wx) - 92) + Math.sin(t * 1.5 + i) * 3 * zoom;
      g.globalCompositeOperation = "screen";
      const glow = g.createRadialGradient(lx, ly, 2, lx, ly, 46 * zoom);
      glow.addColorStop(0, "rgba(255,190,90,.65)"); glow.addColorStop(1, "rgba(255,170,60,0)");
      g.fillStyle = glow; g.fillRect(lx - 50 * zoom, ly - 50 * zoom, 100 * zoom, 100 * zoom);
      g.globalCompositeOperation = "multiply";
      g.strokeStyle = "rgba(43,22,12,.6)"; g.lineWidth = 1.2 * zoom;
      g.beginPath(); g.moveTo(lx, ly - 30 * zoom); g.lineTo(lx, ly - 13 * zoom); g.stroke();
      g.fillStyle = "#d8892a";
      g.beginPath(); g.ellipse(lx, ly, 10 * zoom, 13 * zoom, 0, 0, 7); g.fill();
    }
  }
  g.restore();
}

let last = performance.now() / 1000;
function frame() {
  const t = performance.now() / 1000;
  const dt = Math.min(0.05, t - last);
  last = t;
  if (mode === "playing") playStep(dt, t);
  const look = eyesStep(t);
  if (look?.on) hover = look.on;
  // a second line of help, only for someone who has not found the hover yet
  if (mode !== "idle") idleSince = t;
  if (hover) everHovered = true;
  if (mode === "idle" && !everHovered && !thread && t - idleSince > 6 && hintEl.textContent === HINT_IDLE)
    setHint("Point at anyone to see who they already love, owe, or hate.");
  if (everHovered && hintEl.textContent === "Point at anyone to see who they already love, owe, or hate.") setHint(HINT_IDLE);
  for (const a of cast) if ((a as any).leave && t > (a as any).leave) { a.gone = true; (a as any).leave = undefined; }
  stepCast(cast, dt, t, mode === "playing" ? 190 : 120, mode === "playing" ? focus : null);
  if (mode === "tying" || (eyes && mode === "idle")) {
    const edge = 0.12 * W;
    if (mouse.x < edge) camTarget -= (edge - mouse.x) * dt * 2.2 / zoom;
    if (mouse.x > W - edge) camTarget += (mouse.x - (W - edge)) * dt * 2.2 / zoom;
  }
  camTarget = Math.max(W / 2 / zoom - 40, Math.min(WORLD_W - W / 2 / zoom + 40, camTarget));
  camX += (camTarget - camX) * Math.min(1, dt * 2.2);

  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  g.drawImage(cloth, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.drawImage(street, -(camX - W / 2 / zoom) * zoom, groundY + STREET_TOP * zoom);
  drawFire(t);
  drawFestival(t);
  // a shop that has shut: two planks nailed across its windows
  for (const at of shut) {
    if (fires.has(at)) continue;
    const x = sx(placeX(placeById.get(at).x));
    g.save();
    g.globalCompositeOperation = "multiply";
    g.strokeStyle = "rgba(40,22,10,.8)";
    g.lineWidth = 11 * zoom;
    g.lineCap = "butt";
    g.beginPath();
    // boards across the windows, a little crooked, above the heads of anyone standing at the door
    g.moveTo(x - 105 * zoom, sy(-168)); g.lineTo(x + 105 * zoom, sy(-156));
    g.moveTo(x - 105 * zoom, sy(-128)); g.lineTo(x + 105 * zoom, sy(-138));
    g.stroke();
    g.restore();
  }

  const visible = cast.filter((a) => a.alpha > 0.02 && Math.abs(sx(a.x) - W / 2) < W * 0.65);
  const ease = (v: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, v)));
  const rise = new Map(cast.map((a, i) => [a.id, (1 - ease((t - born - 0.9 - (i % 9) * 0.07) / 1.1)) * 340 * zoom]));
  const fy = (a: Actor) => sy(feetY(a)) + (rise.get(a.id) ?? 0);
  g.globalCompositeOperation = "multiply";
  for (const a of visible) { g.globalAlpha = a.alpha; drawPuppet(g, a.rig, poseFor(a, t), sx(a.x), fy(a), a.dir, a.size * zoom, "shadow", 11 * zoom); }
  const hands = new Map<string, ReturnType<typeof drawPuppet>>();
  for (const a of visible) {
    g.globalAlpha = a.alpha;
    const tilt = (a as any).dying ? Math.min(1, (t - (a as any).dying) / 1.4) * 1.45 : 0;
    if (tilt) { g.save(); g.translate(sx(a.x), fy(a)); g.rotate(-tilt * a.dir); g.translate(-sx(a.x), -fy(a)); }
    const hd = drawPuppet(g, a.rig, poseFor(a, t), sx(a.x), fy(a), a.dir, a.size * zoom, "body");
    if (tilt) g.restore();
    drawRods(g, hd, H, 0.015 * Math.sin(t * 0.7 + a.phase * 9));
    hands.set(a.id, hd);
  }
  lastHands = hands;
  ai.draw(g, t);
  boats = boats.filter((b) => t - b.t0 < 9);
  for (const b of boats) {
    if (t < b.t0) continue;
    const k = t - b.t0;
    const bx = sx(b.x0 + k * 95), by = sy(88) + Math.sin(k * 2.2) * 3 * zoom;
    g.globalAlpha = Math.min(1, Math.max(0, (9 - k) / 2));
    b.who.forEach((a, i) => drawPuppet(g, a.rig, { lean: 0.05, nod: 0.05, near: [0.6, 0.6], far: [0.3, 0.4], legs: [0, 0], bob: 0 }, bx + (i ? 26 : -26) * zoom, by - 6 * zoom, 1, a.size * zoom * 0.62, "body"));
    g.fillStyle = "#5e2c13";
    g.beginPath();
    g.moveTo(bx - 95 * zoom, by - 14 * zoom); g.quadraticCurveTo(bx, by + 34 * zoom, bx + 105 * zoom, by - 20 * zoom);
    g.lineTo(bx + 78 * zoom, by + 8 * zoom); g.lineTo(bx - 76 * zoom, by + 10 * zoom); g.closePath(); g.fill();
    g.strokeStyle = "#2a170b"; g.lineWidth = 3 * zoom;
    g.beginPath(); g.moveTo(bx + 60 * zoom, by - 90 * zoom); g.lineTo(bx + 90 * zoom, by + 30 * zoom); g.stroke();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";

  // threads in front of the cloth
  const handOf = (a: Actor) => hands.get(a.id)?.near ?? { x: sx(a.x), y: sy(feetY(a) - 120) };
  if (mode === "tying" && picked) drawStringPath([handOf(picked), { x: mouse.x, y: mouse.y }], 4.5 * zoom);
  if (thread && !thread.cut) {
    const pa = handOf(thread.a), pb = handOf(thread.b);
    drawStringPath([pa, pb], 4.5 * zoom);
    knot(pa.x, pa.y); knot(pb.x, pb.y);
    lastEnds = { a: pa, b: pb };
  }
  if (falling) {
    const k = t - falling.t0;
    if (k > 2.2) falling = null;
    else {
      const m = { x: (falling.a.x + falling.b.x) / 2, y: (falling.a.y + falling.b.y) / 2 + 20 * zoom };
      const drop = 0.5 * 2200 * zoom * k * k;
      g.save();
      g.globalAlpha = Math.max(0, 1 - k / 2.2);
      for (const [end, side] of [[falling.a, -1], [falling.b, 1]] as const) {
        const tip = { x: m.x + side * (30 * zoom + k * 60 * zoom), y: m.y + drop };
        drawStringPath([end, tip], 4.2 * zoom, RED, 0.02);
      }
      g.restore();
    }
  }

  g.drawImage(vignette, 0, 0);
  const lamp = ease((t - born - 0.2) / 2.0);
  if (lamp < 1) {
    const flick = lamp < 0.35 ? 0.15 * Math.sin(t * 40) * Math.sin(t * 23) : 0;
    g.fillStyle = `rgba(12,7,3,${Math.max(0, Math.min(1, 0.96 * (1 - lamp) + flick))})`;
    g.fillRect(0, 0, W, H);
  }
  // the stage ledge: rods disappear behind it, words sit on it
  const ledge = H * 0.83;
  const lg = g.createLinearGradient(0, ledge, 0, H);
  lg.addColorStop(0, "#2a170b"); lg.addColorStop(0.08, "#1a0e07"); lg.addColorStop(1, "#120a05");
  g.fillStyle = lg; g.fillRect(0, ledge, W, H - ledge);
  g.fillStyle = "rgba(120,72,34,.5)"; g.fillRect(0, ledge, W, 2 * zoom);
  drawTags(t);

  if (rope && thread) {
    const pa = handOf(thread.a), pb = handOf(thread.b);
    const end = { x: (pa.x + pb.x) / 2, y: Math.max(pa.y, pb.y) + 30 * zoom };
    rope.pts[rope.pts.length - 1] = { ...rope.pts[rope.pts.length - 1], ...end };
    const k = Math.min(rope.pts.length - 1, Math.floor((t - rope.start) / 0.9));
    if (k > rope.drawn) {
      rope.drawn = k;
      sound.block(1 + k * 0.04);
      const p = rope.pts[k];
      setCaption(p.tag ? p.tag.ev.text : `${thread.a.name} and ${thread.b.name}: your thread.`);
      if (k === rope.pts.length - 1) {
        setActions([{ label: "Cut it", cls: "cut", on: cutThread }, { label: "Pull another", on: () => { rope = null; mode = "done"; setCaption(""); setHint(HINT_PULL); setActions([]); } }]);
        setHint("Cut the thread to see the season without it.");
      }
    }
    const shown = rope.pts.slice(0, rope.drawn + 1);
    const frac = Math.min(1, ((t - rope.start) % 0.9) / 0.9);
    if (rope.drawn < rope.pts.length - 1) {
      const p = rope.pts[rope.drawn], q = rope.pts[rope.drawn + 1];
      shown.push({ x: p.x + (q.x - p.x) * frac, y: p.y + (q.y - p.y) * frac });
    }
    if (shown.length > 1) drawStringPath(shown, 3.4 * zoom, RED, 0.015);
    for (let i = 0; i <= rope.drawn; i++) knot(rope.pts[i].x, rope.pts[i].y, 0.8);
  }

  // the grey threads the town already has: longing that was never answered, grudges never settled
  if ((mode === "idle" || mode === "tying") && !hover) {
    g.save();
    g.strokeStyle = "rgba(43,22,12,.45)";
    g.lineWidth = 1.9 * zoom;
    g.setLineDash([5 * zoom, 6 * zoom]);
    for (const t of ties) {
      if (t.type !== "loves" && t.type !== "grudge") continue;
      if (ties.some((u) => u.type === t.type && u.a === t.b && u.b === t.a)) continue;
      const a = byId.get(t.a), b = byId.get(t.b);
      const p = a && hands.get(a.id)?.top, q = b && hands.get(b.id)?.top;
      if (!p || !q) continue;
      const lift = Math.min(150, 40 + Math.abs(q.x - p.x) * 0.16) * zoom;
      g.beginPath(); g.moveTo(p.x, p.y); g.quadraticCurveTo((p.x + q.x) / 2, Math.min(p.y, q.y) - lift, q.x, q.y); g.stroke();
    }
    g.restore();
  }
  if (hover && !hover.gone && (mode === "idle" || mode === "tying" || mode === "done")) drawTies(hover, hands);
  if (look) {
    const p = look.on ? (hands.get(look.on.id)?.top ?? { x: sx(look.on.x), y: sy(-200) }) : { x: look.gx, y: groundY - 200 * zoom };
    const cy = p.y + 70 * zoom;
    g.save();
    g.strokeStyle = "rgba(200,29,18,.35)"; g.lineWidth = 3 * zoom;
    g.beginPath(); g.arc(p.x, cy, 22 * zoom, 0, 7); g.stroke();
    if (look.k > 0) { g.strokeStyle = RED; g.lineWidth = 4 * zoom; g.beginPath(); g.arc(p.x, cy, 22 * zoom, -Math.PI / 2, -Math.PI / 2 + look.k * Math.PI * 2); g.stroke(); }
    g.restore();
  }
  if (mode === "playing" && focus) {
    const placed: { x: number; y: number }[] = [];
    for (const id of focus) {
      const a = byId.get(id)!, top = hands.get(id)?.top;
      if (!top || a.gone || a === hover || (a as any).dying || festivalFolk.has(id)) continue;
      let y = top.y - 26 * zoom;
      while (placed.some((p) => Math.abs(p.x - top.x) < 70 * zoom && Math.abs(p.y - y) < 20 * zoom)) y -= 22 * zoom;
      placed.push({ x: top.x, y });
      slip(a.name, top.x, y, `600 ${14 * zoom}px Georgia, serif`);
    }
  }

  // name on hover, and the label of the person being tied from
  for (const a of [hover, picked]) {
    if (!a || a.gone) continue;
    const top = hands.get(a.id)?.top ?? { x: sx(a.x), y: sy(-260) };
    slip(`${a.name}, ${a.role}`, top.x, top.y - 26 * zoom, `600 ${16 * zoom}px Georgia, serif`);
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

(window as any).redThread = { look: (id: string) => { camTarget = byId.get(id)!.x; }, at: (id: string) => { const a = byId.get(id)!; const d = W / innerWidth; return { x: sx(a.x) / d, y: sy(feetY(a) - 120) / d }; }, tie: (a: string, b: string) => tie(byId.get(a)!, byId.get(b)!), get mode() { return mode; }, get events() { return events; }, finish: () => finishPlay(true), tagOf: (kind: string) => { const t = tags.find((x) => x.ev.kind === kind); const d = W / innerWidth; return t ? { x: t.x / d, y: (t.y + 9 * zoom) / d } : null; }, pull: (kind: string) => { const t = tags.find((x) => x.ev.kind === kind); if (t) pull(t); }, cut: () => cutThread() };
