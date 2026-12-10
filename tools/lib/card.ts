// The report card of npm run bench: one model, the same questions, every way in side by side.
import type { Cond } from "../experiment.ts";

// the columns, in this order, and the names --cond takes
export const CONDS: Cond[] = ["text", "search", "graph", "rehearse", "text-rehearse", "search-rehearse"];
const HEAD: Record<Cond, [string, string]> = {
  text: ["text", ""], search: ["search", ""], graph: ["graph", ""],
  rehearse: ["graph", "+rehearse"], "text-rehearse": ["text", "+rehearse"], "search-rehearse": ["search", "+rehearse"],
};

// "all", one way, or several with commas ("text,graph")
export function parseConds(s: string): Cond[] | null {
  const want = s === "all" ? CONDS : s.split(",").map((x) => x.trim());
  return want.length && want.every((c) => (CONDS as string[]).includes(c)) ? CONDS.filter((c) => want.includes(c)) : null;
}

// f over every item, at most `lanes` at a time
export async function inLanes<T, R>(items: T[], lanes: number, f: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(lanes, items.length)) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await f(items[i]); }
  }));
  return out;
}

// rows: groups of questions (a row with no tries is left out); every column: right/tried, then what one try costs
// (on its own, as if no earlier try had left anything in the provider's cache) and how long it took
export function printCard(title: string, recs: Record<string, any>[], conds: Cond[], rows: [string, (r: any) => boolean][], wall: number) {
  const left = 22, col = 11;
  const line = (name: string, cells: string[]) => console.log(`  ${name.padEnd(left)}${cells.map((c) => c.padStart(col)).join("")}`.trimEnd());
  const of = (c: Cond) => recs.filter((r) => r.cond === c);
  const avg = (rs: any[], k: string) => rs.reduce((s, r) => s + (r[k] ?? 0), 0) / Math.max(1, rs.length);
  console.log(`\n${title}\n`);
  line("", conds.map((c) => HEAD[c][0]));
  if (conds.some((c) => HEAD[c][1])) line("", conds.map((c) => HEAD[c][1]));
  for (const [name, f] of rows) {
    if (!recs.some(f)) continue;
    line(name, conds.map((c) => { const rs = of(c).filter(f); return rs.length ? `${rs.filter((r) => r.ok).length}/${rs.length}` : ""; }));
  }
  line("one try", conds.map((c) => `$${avg(of(c), "alone").toFixed(3)}`));
  line("seconds a try", conds.map((c) => String(Math.round(avg(of(c), "seconds")))));
  const usd = recs.reduce((s, r) => s + (r.alone ?? 0), 0);
  const late = recs.filter((r) => r.stop === "timeout").length, failed = recs.filter((r) => r.stop === "error").length;
  const notes = [late && `${late} gave no answer within 15 minutes`, failed && `${failed} stopped on a provider error`].filter(Boolean);
  console.log(`\n  ${recs.length} tries, $${usd.toFixed(2)}, ${Math.max(1, Math.round(wall / 60000))} min${notes.length ? `; ${notes.join(", ")} (counted as missed)` : ""}`);
}
