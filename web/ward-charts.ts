// The ward's two charts in the drawer, in the same ink as the town's (web/charts.ts): how often each way kept the
// patient clear, by steps from the index case; and what one try costs as the number of people grows, on real
// contact records (two run, three only counted).
import { lineChart, STYLE } from "./charts.ts";

type Rate = { met: number; n: number };
export type WardCell = {
  model: string; cond: string; world: string; people: number; met: number; n: number; tiers: Rate[]; obvious: Rate; notObvious: Rate;
  alone: number; cost: number; tokens: number; seconds: number; queries: number; timeouts: number; noAnswer: number; illegal: number;
};
export type WardSize = { name: string; kind: "town" | "run" | "counted"; people: number; contacts: number | null; chars: number; tokens: number; source: string | null };
export type WardData = { cells: WardCell[]; sizes: WardSize[]; pools: Record<string, any>; replays: any[] };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const pct = (r: Rate) => (r.n ? Math.round((r.met / r.n) * 100) : null);
const CONDS = ["text", "search", "graph", "rehearse"];
export const TIERS = ["1-2 steps", "3-4 steps", "5+ steps"];
const HAIKU = { input: 0.1, output: 0.5, over: { tokens: 100000, input: 0.5, output: 2.5 } };

// how often each way kept the patient clear, by steps from the index case to the patient
export function wardSuccess(d: WardData, model: string, world: string) {
  const series = CONDS.flatMap((cond) => {
    const x = d.cells.find((c) => c.model === model && c.world === world && c.cond === cond);
    if (!x) return [];
    const points = x.tiers.map((t, i) => ({ x: i, y: pct(t), tip: `${STYLE[cond].label}, ${TIERS[i]}: ${t.met} of ${t.n} kept clear` }));
    return [{ key: cond, ...STYLE[cond], points }];
  });
  const used = TIERS.map((_, i) => d.cells.some((c) => c.world === world && c.tiers[i].n > 0));
  const first = used.indexOf(true);
  return lineChart({
    series: series.map((s) => ({ ...s, points: s.points.filter((p) => used[p.x]) })),
    x: (v) => (v - first) / Math.max(1, TIERS.length - 1 - first), xTicks: TIERS.map((label, v) => ({ v, label })).filter((t) => used[t.v]),
    yMax: 100, yTicks: [0, 25, 50, 75, 100].map((v) => ({ v, label: `${v}%` })),
  });
}

// the text way's cost from its length alone, for the records that were only counted: the prompt at list price,
// plus the answer's average cost in the tries that were run
function textEstimate(tokens: number, outputCost: number) {
  const r = tokens > HAIKU.over.tokens ? HAIKU.over : HAIKU;
  return (tokens * r.input) / 1e6 + outputCost;
}

// what one try costs as the record gets longer, Claude Haiku 5.5, real records only. Across is the length of the
// week written out as text, not the number of people: on real records the two do not go together (a primary
// school of 242 people writes out twice as long as a conference of 403), and length is what the text way pays for.
const SHORT: Record<string, string> = { ward: "ward", school: "high school" };
const shortName = (s: WardSize) => SHORT[s.name] ?? s.name.split(" (")[0];
export function wardCost(d: WardData, model = "claude-haiku-5-5") {
  const real = d.sizes.filter((s) => s.kind !== "town").sort((a, b) => a.tokens - b.tokens);
  const worldOf = (s: WardSize) => (s.name === "ward" || s.name === "school" ? s.name : null);
  const runText = d.cells.filter((c) => c.model === model && c.cond === "text");
  // the answer's share of a text try, from the tries that were run (thinking included)
  const outShare = runText.length ? runText.reduce((s, c) => s + (c.alone - textEstimate(d.sizes.find((z) => z.name === c.world)!.tokens, 0)), 0) / runText.length : 0;
  const hi = Math.ceil((real.at(-1)?.tokens ?? 250000) / 50000) * 50000;
  let yMax = 0;
  const series = CONDS.flatMap((cond) => {
    const points = real.map((s) => {
      const w = worldOf(s);
      const x = w ? d.cells.find((c) => c.model === model && c.world === w && c.cond === cond) : null;
      const what = `${shortName(s)}, ${s.people} people, ${Math.round(s.tokens / 1000)}k tokens as text`;
      if (x) { yMax = Math.max(yMax, x.alone); return { x: s.tokens, y: x.alone, tip: `${STYLE[cond].label}, ${what}: $${x.alone.toFixed(3)} a try, ${x.n} tries` }; }
      if (cond === "text" && !w) { const y = textEstimate(s.tokens, Math.max(0, outShare)); yMax = Math.max(yMax, y); return { x: s.tokens, y, tip: `text, ${what}: about $${y.toFixed(3)} a try, from its length; not run` }; }
      return { x: s.tokens, y: null, tip: "" };
    });
    return points.some((p) => p.y !== null) ? [{ key: cond, ...STYLE[cond], points }] : [];
  });
  const step = yMax > 0.4 ? 0.1 : yMax > 0.2 ? 0.05 : yMax > 0.08 ? 0.02 : 0.01;
  const top = Math.max(step, Math.ceil((yMax * 1.1) / step) * step);
  return lineChart({
    series, x: (v) => v / hi, xTicks: real.map((s, i) => ({ v: s.tokens, label: shortName(s), dy: (i % 2) * 13 })),
    yMax: top, yTicks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => ({ v: i * step, label: `$${(i * step).toFixed(2)}` })),
    note: { x: HAIKU.over.tokens, label: "past 100k tokens, Haiku costs 5 times as much" },
  });
}

export function wardTable(d: WardData, model: string) {
  const rows = d.cells.filter((x) => x.model === model).sort((a, b) => a.people - b.people || CONDS.indexOf(a.cond) - CONDS.indexOf(b.cond));
  const head = `<tr><th>Where</th><th>Way</th>${TIERS.map((t) => `<th>${t}</th>`).join("")}<th>Obvious move works</th><th>It does not</th><th>All</th><th>$ a try</th></tr>`;
  const cell = (r: Rate) => (r.n ? `${r.met}/${r.n}` : "");
  const body = rows.map((x) => `<tr><td>${esc(x.world)}</td><td>${esc(STYLE[x.cond].label)}</td>${x.tiers.map((t) => `<td>${cell(t)}</td>`).join("")}<td>${cell(x.obvious)}</td><td>${cell(x.notObvious)}</td><td>${x.met}/${x.n}</td><td>${x.alone.toFixed(3)}</td></tr>`).join("");
  return `<table>${head}${body}</table>`;
}
