// The matchmaker's ledger: tie every possible pair once, play the season, and count how each one ends
// compared with the season nobody touched.
//   node tools/ledger.ts [--out web/ledger.json] [--rows every-thread.json]
import { writeFileSync } from "node:fs";
import { openGraph, loadSeed, rules, arg } from "./lib/town.ts";
const seed = loadSeed(arg("town", "37"));
import { simulate, type TownEvent } from "../engine/sim.ts";

// The outcomes worth counting, each as a test on one season's events.
const has = (es: TownEvent[], kind: string, re?: RegExp) => es.some((e) => e.kind === kind && (!re || re.test(e.text)));
const OUTCOMES: Record<string, (es: TownEvent[]) => boolean> = {
  "a wedding for love": (es) => has(es, "wedding", /Half the street/),
  "a forced wedding": (es) => has(es, "wedding", /did not smile/),
  "an elopement": (es) => has(es, "elope"),
  "a fire": (es) => has(es, "fire"),
  "Granny Lu dies": (es) => has(es, "death"),
  "the wine shop shuts": (es) => has(es, "ruin"),
  "Ning is put out of her room": (es) => has(es, "evict"),
  "the bridge is lit on the twelfth night": (es) => has(es, "festival", /^Lanterns/),
  "someone is locked up": (es) => has(es, "arrest", /locked|chains/),
  "the constable looks away": (es) => has(es, "arrest", /looked the other way/),
};

const people: string[] = seed.people.map((p: any) => p.id);
const t0 = performance.now();
// How the town stands on the twelfth night: who is promised or married to whom, which houses feud,
// which are shut or burned, who has left, and whether the bridge is lit. Two seasons "end differently"
// when any of this differs.
const END_STATE = `
MATCH (a:Person)-[r:BETROTHED|MARRIED]-(b:Person) WHERE a.id < b.id RETURN toLower(type(r)) + ' ' + a.name + ' & ' + b.name AS fact
UNION MATCH (x:Household)-[:FEUD]-(y:Household) WHERE x.id < y.id RETURN 'feud ' + x.name + ' & ' + y.name AS fact
UNION MATCH (h:Household) WHERE h.closed IS NOT NULL RETURN CASE WHEN h.burned IS NOT NULL THEN 'burned ' ELSE 'shut ' END + h.name AS fact
UNION MATCH (h:Household) WHERE h.seized IS NOT NULL RETURN 'stripped ' + h.name AS fact
UNION MATCH (p:Person) WHERE p.away IS NOT NULL AND p.away <> 'jailed' RETURN p.away + ' ' + p.name AS fact
UNION MATCH (e:Event {kind: 'festival'}) RETURN CASE WHEN e.text STARTS WITH 'Lanterns' THEN 'bridge lit' ELSE 'bridge dark' END AS fact`;

const run = async (threads: { a: string; b: string; day: number }[]) => {
  const { g } = await openGraph("native");
  const events = simulate(g, seed, rules, threads).events;
  const end = new Set<string>(g.run(END_STATE).map((r) => r.fact));
  return { events, end };
};
const baseRun = await run([]);
const base = baseRun.events;
const baseOut = Object.fromEntries(Object.entries(OUTCOMES).map(([k, f]) => [k, f(base)]));

const flips: Record<string, number> = Object.fromEntries(Object.keys(OUTCOMES).map((k) => [k, 0]));
const signatures = new Set<string>();
const rows: { a: string; b: string; changed: string[]; end: string[] }[] = [];
let errors = 0;
for (let i = 0; i < people.length; i++)
  for (let j = i + 1; j < people.length; j++) {
    try {
      const { events: es, end } = await run([{ a: people[i], b: people[j], day: 1 }]);
      const endDiff = [...[...end].filter((f) => !baseRun.end.has(f)), ...[...baseRun.end].filter((f) => !end.has(f)).map((f) => `no longer ${f}`)];
      const changed: string[] = [];
      for (const [k, f] of Object.entries(OUTCOMES)) {
        const v = f(es);
        if (v !== baseOut[k]) { flips[k]++; changed.push(`${v ? "" : "no longer: "}${k}`); }
      }
      signatures.add([...end].sort().join("|"));
      rows.push({ a: people[i], b: people[j], changed, end: endDiff });
    } catch (e: any) {
      errors++;
      console.error(people[i], people[j], e.message.split("\n")[0]);
    }
  }

const changed = rows.filter((r) => r.end.length).length;
const summary = {
  people: people.length,
  threads: rows.length,
  changed,
  endings: signatures.size,
  baseline: baseOut,
  baselineEnd: [...baseRun.end].sort(),
  flips,
  seconds: Math.round((performance.now() - t0) / 1000),
  errors,
};
console.log(`${rows.length} threads, ${changed} change how the season ends, ${signatures.size} different endings, ${errors} errors, ${summary.seconds} s`);
for (const [k, v] of Object.entries(flips)) console.log(`  ${baseOut[k] ? "prevents" : "brings  "} ${k.padEnd(40)} ${v}`);
const out = process.argv.indexOf("--out");
if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify(summary, null, 1));
const rowsAt = process.argv.indexOf("--rows");
if (rowsAt > 0) writeFileSync(process.argv[rowsAt + 1], JSON.stringify(rows));
