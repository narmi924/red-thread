// Play one season in Node and print it.
//   node tools/season.ts                  (nobody ties a thread)
//   node tools/season.ts mei:bo           (tie Mei and Bo on day 1)
//   node tools/season.ts mei:bo@3 gui:tian
//   add --wasm to run on the browser build instead of the native one
//   add --save town.rl to write the town and its history to a single Relate file
//   add --days 0 to stop before the season starts (the board an agent plans on)
//   add --town 922 (or a path) to play a bigger town on the same rules
import { simulate, TRACE, type ThreadTie } from "../engine/sim.ts";
import { loadSeed, rules, openGraph, arg } from "./lib/town.ts";

export function parseTies(args: string[]): ThreadTie[] {
  return args.filter((a) => a.includes(":") && !a.includes("/") && !a.includes("\\")).map((a) => {
    const [pair, day] = a.split("@");
    const [x, y] = pair.split(":");
    return { a: x, b: y, day: day ? Number(day) : 1 };
  });
}

const args = process.argv.slice(2);
const seed = loadSeed(arg("town", "37"));
const saveAt = args.indexOf("--save");
const { g, close } = await openGraph(args.includes("--wasm") ? "wasm" : "native", saveAt >= 0 ? args[saveAt + 1] : ":memory:");
const ties = parseTies(args.filter((a, i) => !["--town", "--save", "--days"].includes(args[i - 1])));
const daysAt = args.indexOf("--days");
const s = simulate(g, seed, rules, ties, daysAt >= 0 ? { days: Number(args[daysAt + 1]) } : {});
for (const t of ties) console.log(`day ${t.day}  ~ red thread: ${t.a} - ${t.b}`);
let day = 0;
for (const e of s.events) {
  console.log(`${e.day !== day ? `day ${String(e.day).padEnd(3)}` : "       "} ${e.kind.padEnd(10)} ${e.text}`);
  day = e.day;
}
console.log(`\n${s.events.length} events, ${s.queries} queries, ${s.ms.toFixed(0)} ms`);
const last = [...s.events].reverse().find((e) => e.kind !== "festival") ?? s.events.at(-1);
if (ties.length && last) {
  const t0 = performance.now();
  const tr = g.run(TRACE, { id: last.id })[0];
  if (tr) {
    const byId = new Map(s.events.map((e) => [e.id, e]));
    console.log(`\npull "${last.text}" back to the thread (${tr.steps} knots, ${(performance.now() - t0).toFixed(1)} ms):`);
    for (const id of tr.chain) console.log(`   ${id.startsWith("t") ? "~ the red thread" : `day ${byId.get(id)!.day}: ${byId.get(id)!.text}`}`);
  }
}
close();
