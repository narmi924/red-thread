// Grow the town: keep the 37 people of town/seed.json exactly as they are, and add more streets of
// households around them. Same rules, a bigger world to search. Used by the experiment (--town).
//
//   node tools/bigtown.ts --streets 9  --out town/streets-10.json   (326 people on 10 streets)
//   node tools/bigtown.ts --streets 29 --out town/streets-30.json   (922 people on 30 streets)
//   node tools/bigtown.ts --streets 65 --out town/streets-66.json   (2,019 people on 66 streets)
//
// The new streets only meet the old town through Old Mo the storyteller, who hears everyone's news.
// Before writing, the script plays the season with no thread tied and checks that the original
// 37 people live through exactly the same events as in the small town, with no fire and no elopement.
import { writeFileSync } from "node:fs";
import { loadSeed, arg } from "./lib/town.ts";
import { growTown, checkGrown } from "./lib/grow.ts";

const STREETS = Number(arg("streets", "9"));
const OUT = arg("out", `town/streets-${STREETS + 1}.json`);
const core = loadSeed("37");
const big = growTown(core, STREETS, Number(arg("seed", "7")));
const { same, firstDiff, bad, events, ms } = checkGrown(core, big);
console.log(`${big.people.length} people, ${big.households.length} households, ${big.backstory.length} backstory lines`);
console.log(`season with no thread: ${events.length} events in ${(ms / 1000).toFixed(1)} s; the original town ${same ? "unchanged" : "CHANGED"}; ${bad.length} fires or elopements`);
const kinds: Record<string, number> = {};
for (const e of events) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
console.log(Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(", "));
if (!same) { console.log(firstDiff); process.exit(1); }
if (bad.length) { console.log(bad.map((e) => e.text).join("\n")); process.exit(1); }
writeFileSync(OUT, JSON.stringify(big));
console.log(`wrote ${OUT}`);
