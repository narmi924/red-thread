// Play the season with one thread and say whether a goal came true.
//
//   npm run judge -- --town 37 --goal t2-01 --tie mei bo
//   npm run judge -- --seed 7 --goal t3-02 --tie yuehua jiabin       (a town from npm run bench / npm run board)
//   npm run judge -- --town 37 --tie mei bo                           (no goal: print the season and what the thread changed)
//   add --json for a machine-readable verdict
//   exit code: 0 the goal is met (or no goal given), 1 the goal is not met, 2 bad arguments
import { loadSeed, play, arg, flag, benchTown } from "./lib/town.ts";
import { meetsAny, CLASSIC, type Goal } from "./lib/goals.ts";
import { loadGoals } from "./lib/goalfile.ts";

const town = process.argv.includes("--seed") ? benchTown(Number(arg("seed", "1")), Number(arg("streets", "3"))) : arg("town", "37");
const at = process.argv.indexOf("--tie");
const tie: [string, string] | null = at > 0 ? [process.argv[at + 1], process.argv[at + 2]] : null;

if (flag("events")) {
  // used by the other tools: print the season as JSON and nothing else
  process.stdout.write(JSON.stringify(play(loadSeed(town), tie ? [tie] : [])));
  process.exit(0);
}

const seed = loadSeed(town);
const ids = new Set<string>(seed.people.map((p: any) => p.id));
if (tie && (!ids.has(tie[0]) || !ids.has(tie[1]) || tie[0] === tie[1])) { console.error(`--tie needs two different people from this town (ids like ${[...ids].slice(0, 4).join(", ")})`); process.exit(2); }
const goalId = arg("goal", "");
let goal: Pick<Goal, "id" | "sig" | "mode" | "ask"> | undefined;
if (goalId) {
  goal = loadGoals(town).find((g) => g.id === goalId) ?? CLASSIC.find((g) => g.id === goalId);
  if (!goal) { console.error(`no goal ${goalId} for this town; see npm run board`); process.exit(2); }
}
const base = play(seed, []);
const events = tie ? play(seed, [tie]) : base;
const k = (e: any) => `${e.day}|${e.text}`;
const was = new Set(base.map(k));
const now = new Set(events.map(k));
const fresh = events.filter((e) => !was.has(k(e)));
const gone = base.filter((e) => !now.has(k(e)));
const ok = goal ? meetsAny(goal, events) : null;

if (flag("json")) {
  console.log(JSON.stringify({ town, tie, goal: goal?.id ?? null, ok, fresh: fresh.map((e) => `day ${e.day}: ${e.text}`), gone: gone.map((e) => `day ${e.day}: ${e.text}`) }));
} else {
  if (tie) console.log(`Tied ${tie[0]} and ${tie[1]} on day 1.\n`);
  if (fresh.length) { console.log("What happened because of it:"); for (const e of fresh) console.log(`  day ${String(e.day).padEnd(3)}${e.text}`); }
  if (gone.length) { console.log("\nWhat no longer happened:"); for (const e of gone) console.log(`  day ${String(e.day).padEnd(3)}${e.text}`); }
  if (goal) console.log(`\nGoal ${goal.id}: ${goal.ask}\n${ok ? "MET" : "NOT MET"}`);
}
process.exit(goal && !ok ? 1 : 0);
