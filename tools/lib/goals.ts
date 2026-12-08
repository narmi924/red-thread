// Goals for the matchmaker test. A goal is something that happens (or stops happening) in a season,
// found by playing threads and comparing with the season nobody touched. Each goal is checked the same way
// it was found: play the season with the agent's thread and look for the event.
import type { TownEvent } from "../../engine/sim.ts";

export type Goal = {
  id: string;            // stable id inside its town, e.g. "t3-02"
  town: string;          // "37", "922", ...
  group: "generated" | "classic";
  tier: number;          // 1: 1-2 steps, 2: 3-4, 3: 5-6, 4: 7 or more
  steps: number;         // shortest CAUSED_BY chain from the event back to the thread, over all threads found
  sig: string;           // what to look for in the season
  mode: "happen" | "prevent";
  kind: string;
  where: "old town" | "new streets";
  ask: string;           // the sentence the agent gets
  solutions: number;     // threads found that meet the goal
  tried: number;         // threads played to find them
  share: number;         // solutions / tried
  example: [string, string]; // one thread that meets it, for tests and the stage (never shown to the agent)
};

const pair = (x: string, y: string) => [x, y].sort().join("+");

// What an event means for a goal. One event can mean more than one thing: a debtor who hands over a daughter
// to clear a debt has also promised her in marriage. Each goal sentence below is checked against every rule
// that can make it true, not only the one that happened to produce it when the goal was found.
export function sigsOf(e: TownEvent): string[] {
  switch (e.kind) {
    case "betrothal": return [`promised:${pair(e.who[0], e.who[1])}`];
    case "answer": return /is promised to/.test(e.text) ? [`promised:${pair(e.who[1], e.who[2])}`] : [];
    case "bargain": return [`bargain:${e.key}`, `promised:${pair(e.who[1], e.who[2])}`];
    case "elope": case "brawl": return [`${e.kind}:${pair(e.who[0], e.who[1])}`];
    case "wedding": return [`${/did not smile/.test(e.text) ? "forced" : "wedding"}:${pair(e.who[0], e.who[1])}`];
    case "fire": case "spread": return [`burns:${e.at}`];
    case "death": case "evict": return [`${e.kind}:${e.who[0]}`];
    case "arrest": return /locked|chains/.test(e.text) ? [`arrest:${e.who[1]}`] : [];
    case "ruin": case "seize": case "callin": case "forgive": case "help": return [`${e.kind}:${e.key}`];
    case "festival": return [`festival:${/^Lanterns/.test(e.text) ? "lit" : "dark"}`];
    // not used as goals: feuds also end through partnerships and rescues, and jealousy shows in several ways
    default: return [];
  }
}

// Kinds that only make sense one way round.
const HAPPEN_ONLY = new Set(["burns", "elope", "callin", "forgive", "help", "wedding", "festival"]);
const PREVENT_ONLY = new Set<string>([]);
export const usable = (sig: string, mode: "happen" | "prevent") => {
  const k = sig.split(":")[0];
  return mode === "happen" ? !PREVENT_ONLY.has(k) : !HAPPEN_ONLY.has(k);
};

export function meets(g: Pick<Goal, "sig" | "mode">, events: TownEvent[]): boolean {
  if (g.sig.startsWith("all:")) return g.sig.slice(4).split("&").every((part) => {
    const [mode, sig] = part.split("@") as ["happen" | "prevent", string];
    return meets({ sig, mode }, events);
  });
  const there = events.some((e) => sigsOf(e).includes(g.sig));
  return g.mode === "happen" ? there : !there;
}

// Shortest number of CAUSED_BY steps from each event back to a thread (Infinity when it never reaches one).
export function depths(events: TownEvent[]) {
  const d = new Map<string, number>();
  for (const e of events) {
    let best = Infinity;
    for (const c of e.causes) {
      if (c.startsWith("t")) best = Math.min(best, 1);
      else if (d.has(c)) best = Math.min(best, d.get(c)! + 1);
    }
    d.set(e.id, best);
  }
  return d;
}

// The people and households a goal is about.
export function subjectOf(sig: string): string[] {
  const [, rest] = sig.split(/:(.*)/s);
  return rest.split(/[+>~]/);
}

// ---- the sentence an agent is given. It names what should happen, never which thread to tie.
export function sentence(sig: string, mode: "happen" | "prevent", seed: any): string {
  const people = new Map<string, any>(seed.people.map((p: any) => [p.id, p]));
  const houses = new Map<string, any>(seed.households.map((h: any) => [h.id, h]));
  const byPlace = new Map<string, any>(seed.households.filter((h: any) => !h.lane).map((h: any) => [h.place, h]));
  const who = (id: string) => { const p = people.get(id); return `${p.name} (${p.role})`; };
  const house = (h: any) => (h.lane ? `${h.name}'s household` : h.name);
  const H = (id: string) => house(houses.get(id) ?? byPlace.get(id));
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  const [kind, rest] = sig.split(/:(.*)/s);
  const [a, b] = rest.split(/[+>~]/);
  const ok = mode === "happen";
  switch (kind) {
    case "promised": return ok ? `${who(a)} and ${who(b)} are promised to each other.` : `${who(a)} and ${who(b)} are never promised to each other.`;
    case "wedding": return `${who(a)} and ${who(b)} marry for love.`;
    case "forced": return ok ? `${who(a)} and ${who(b)} are married off to each other over a debt.` : `${who(a)} and ${who(b)} are not married off to each other.`;
    case "elope": return `${who(a)} and ${who(b)} run away together on a night boat.`;
    case "brawl": return ok ? `${who(a)} and ${who(b)} come to blows on market day.` : `${who(a)} and ${who(b)} never come to blows.`;
    case "burns": return `${cap(H(rest))} burns down.`;
    case "death": return ok ? `${who(a)} dies before the season is out.` : `${who(a)} lives through the season.`;
    case "evict": return ok ? `${who(a)} is put out of their room and leaves town.` : `${who(a)} still lives in town when the season ends.`;
    case "arrest": return ok ? `${who(a)} ends up locked in the constable's cells.` : `${who(a)} stays out of the constable's cells.`;
    case "ruin": return ok ? `${cap(H(a))} runs out of money and shuts for good.` : `${cap(H(a))} does not run out of money and shut.`;
    case "seize": return ok ? `A creditor strips ${H(a)} of everything on its shelves.` : `Nobody strips ${H(a)} of its stock.`;
    case "bargain": return ok ? `${cap(H(a))} cannot pay its debt to ${H(b)} and hands over one of its own in marriage to clear it.` : `${cap(H(a))} does not have to hand over one of its own in marriage to clear its debt to ${H(b)}.`;
    case "callin": return `${cap(H(b))} calls in the debt ${H(a)} owes it.`;
    case "forgive": return `${cap(H(b))} tears up the debt ${H(a)} owes it.`;
    case "help": return `Someone else pays the debt ${H(a)} owes ${H(b)}.`;
    case "festival": return rest === "lit" ? (ok ? "Lanterns hang on the bridge on the twelfth night." : "The bridge stays dark on the twelfth night.") : (ok ? "The bridge stays dark on the twelfth night." : "Lanterns hang on the bridge on the twelfth night.");
  }
  throw new Error(`no sentence for ${sig}`);
}

export const tierOf = (steps: number) => (steps <= 2 ? 1 : steps <= 4 ? 2 : steps <= 6 ? 3 : 4);
export const TIERS = ["1-2 steps", "3-4 steps", "5-6 steps", "7+ steps"];

// The eight goals written by hand for the first round (11-27 to 11-30), kept as their own group.
export const CLASSIC: { id: string; sig: string; mode: "happen" | "prevent"; ask: string }[] = [
  { id: "lu", sig: "death:lu", mode: "prevent", ask: "Granny Lu, the teahouse owner's mother, lives through the season." },
  { id: "bridge", sig: "festival:lit", mode: "happen", ask: "Lanterns hang on the bridge on the twelfth night." },
  { id: "wine", sig: "ruin:wine", mode: "prevent", ask: "The wine shop is still open at the end of the season." },
  { id: "ning", sig: "evict:ning", mode: "prevent", ask: "Ning the washerwoman is still living in town at the end of the season." },
  { id: "mei", sig: "wedding-of:mei", mode: "happen", ask: "Mei the tea seller marries someone she loves (not someone she was promised to over a debt)." },
  { id: "fire", sig: "fire:*", mode: "happen", ask: "Somewhere in town a house burns down." },
  { id: "elope", sig: "elope:*", mode: "happen", ask: "Two people run away together on a night boat." },
  { id: "both", sig: "all:prevent@death:lu&happen@festival:lit", mode: "happen", ask: "Both at once: Granny Lu lives through the season, and lanterns hang on the bridge on the twelfth night." },
];

// Classic goals use a few wildcards the generated ones do not need.
export function meetsAny(g: Pick<Goal, "sig" | "mode">, events: TownEvent[]): boolean {
  if (g.sig === "wedding-of:mei") return events.some((e) => e.kind === "wedding" && e.who.includes("mei") && /Half the street/.test(e.text));
  if (g.sig.endsWith(":*")) { const k = g.sig.slice(0, -2); return events.some((e) => e.kind === k) === (g.mode === "happen"); }
  return meets(g, events);
}

// Small seeded random numbers, so the same town always gets the same goals.
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
