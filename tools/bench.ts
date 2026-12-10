// Give your own model the matchmaker test, on a town nobody has seen before.
//
//   npm run bench -- --model gpt-6.2-sol --seed 42 --streets 3
//   options: --cond graph (default) | text | search | rehearse | text-rehearse | search-rehearse | all | text,graph
//            --runs 1  --per-tier 2  --pairs-per-district 120  --lanes 6
//
// The seed grows a new town (the same 37 people of the stage town, plus new streets around them) and draws its
// goals by playing threads, so a different seed is a different test. Then the model gets each goal and answers
// with one thread; the season is played and the goal is met or it is not. --cond all gives the same goals every
// way in (rehearse is the graph plus three rehearsals on a copy; text-rehearse and search-rehearse give the same
// rehearsals with the text or with search) and prints the ways side by side: how many each got right, what one try
// costs and how long it takes. The tools and the prompts are the experiment's own. Results go to
// .cache/bench/<seed>-<streets>/runs.jsonl. Models: gpt-* (OPENAI_API_KEY), claude-* (ANTHROPIC_API_KEY),
// deepseek-* (DEEPSEEK_API_KEY), read from .env.
//
//   npm run bench -- --world ward --model claude-haiku-5-5 --seed 42      the real ward instead (or --world school):
//   "keep which one person away for which one day, so this patient never turns positive?" Questions are drawn from
//   every move played in Relate, with the seed; each answer is played again. Records go to .cache/bench/ward-<seed>/.
import { join } from "node:path";
import { arg } from "./lib/town.ts";
import { TIERS, type Goal } from "./lib/goals.ts";
import { provider, KEY } from "./lib/models.ts";
import { prepareBench } from "./lib/bench.ts";
import { runOne, warmUp, type Cell } from "./experiment.ts";
import { CONDS, parseConds, inLanes, printCard } from "./lib/card.ts";

const MODEL = arg("model", process.env.RT_MODEL || "gpt-6.2-sol");
const CONDS_WANTED = parseConds(arg("cond", "graph"));
const RUNS = Number(arg("runs", "1"));
const SEED = Number(arg("seed", "1"));
const STREETS = Number(arg("streets", "3"));
const LANES = Number(arg("lanes", "6"));
if (!CONDS_WANTED) { console.error(`--cond is all, or one or more of ${CONDS.join(", ")} (with commas)`); process.exit(2); }
if (!process.env[KEY[provider(MODEL)]]) { console.error(`${MODEL} needs ${KEY[provider(MODEL)]}. Put it in .env (see .env.example) and run again.`); process.exit(2); }

const WORLD = arg("world", "");
if (WORLD) {
  if (WORLD !== "ward" && WORLD !== "school") { console.error("--world is ward or school"); process.exit(2); }
  const { benchWorld } = await import("./lib/wardbench.ts");
  await benchWorld({ world: WORLD, model: MODEL, conds: CONDS_WANTED, runs: RUNS, seed: SEED, per: Number(arg("per-tier", "2")), lanes: LANES });
  process.exit(0);
}

const bench = await prepareBench(SEED, STREETS, { perTier: Number(arg("per-tier", "2")), perDistrict: Number(arg("pairs-per-district", "120")), log: console.log });
const ways = CONDS_WANTED.length > 1 ? `${CONDS_WANTED.length} ways in` : CONDS_WANTED[0];
console.log(`\nTown: seed ${SEED}, ${bench.people} people. ${bench.goals.length} goals. ${MODEL}, ${ways}, ${RUNS} run${RUNS > 1 ? "s" : ""} each.\n`);

const cells: Cell[] = [];
for (let rep = 1; rep <= RUNS; rep++) for (const goal of bench.goals) for (const cond of CONDS_WANTED)
  cells.push({ plan: "bench", model: MODEL, cond, town: bench.town, goal, rep, out: join(bench.dir, "runs.jsonl") });
await warmUp(cells);
const live = { spent: { openai: 0, anthropic: 0, deepseek: 0 } as Record<string, number> };
const t0 = Date.now();
const recs = await inLanes(cells, LANES, async (c) => {
  const g = c.goal as Goal;
  const r = await runOne(c, live);
  const tok = r.usage.input + r.usage.output;
  console.log(`${g.id.padEnd(6)} ${c.cond.padEnd(15)} tier ${g.tier} (${String(g.steps).padStart(2)} steps)  ${r.tie ? r.tie.join(" + ").padEnd(22) : `no answer (${r.stop})`.padEnd(22)} ${r.ok ? "MET   " : "missed"}  ${String(r.queries).padStart(3)} steps  ${(tok / 1000).toFixed(0).padStart(5)}k tokens  $${r.alone.toFixed(3)}  ${r.seconds}s`);
  console.log(`         ${g.ask}`);
  return r;
});
printCard(`Report card: ${MODEL}, town seed ${SEED} (${bench.people} people), ${bench.goals.length} wishes, ${RUNS} tr${RUNS > 1 ? "ies" : "y"} each`, recs, CONDS_WANTED,
  [...TIERS.map((name, i) => [name, (r: any) => r.tier === i + 1] as [string, (r: any) => boolean]), ["all", () => true]], Date.now() - t0);
console.log(`  records: ${join(bench.dir, "runs.jsonl")}`);
// the MCP clients and search stores stay open otherwise
process.exit(0);
