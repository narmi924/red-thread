// Every run of the matchmaker experiment, as a graph: runs.rl. Also writes what the page shows:
// web/curve.json (success and cost by condition, town size and chain length) and web/runs.json (runs to replay on stage).
//
//   node tools/runsdb.ts            rebuild runs.rl, web/curve.json, web/runs.json from runs/*.jsonl and goals/*.json
//
// In runs.rl:
//   (:Run)-[:BY]->(:Model), (:Run)-[:FOR]->(:Goal)-[:IN]->(:Town)
//   (:Run)-[:STEP {i}]->(:Step), (:Step)-[:NEXT]->(:Step)      every query or search, in order
//   (:Step)-[:SAW]->(:Person)                                   people whose ids came back in the answer to that step
//   (:Step)-[:READ]->(:Rule)                                    rules whose text came back
//   (:Run)-[:TIED]->(:Person), (:Run)-[:TRIED {n}]->(:Person)   the final thread; threads rehearsed first
import { existsSync, readFileSync, readdirSync, writeFileSync, rmSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { root, loadSeed, rules, TOWNS } from "./lib/town.ts";
import { TIERS, CLASSIC } from "./lib/goals.ts";
import { townAsText } from "./lib/brief.ts";
import { describe } from "./lib/describe.ts";

const require = createRequire(import.meta.url);

// the store is built by a child process: this process can copy it only once nothing holds it open
if (!process.argv.includes("--build")) {
  execFileSync(process.execPath, [process.argv[1], "--build", ...process.argv.slice(2)], { stdio: "inherit" });
  const built = join(root, ".cache", "runs-build.rl"), final = join(root, "runs.rl");
  if (existsSync(final)) rmSync(final);
  try { execFileSync(process.env.RELATE_BIN ?? "relate", ["clone", built, final], { stdio: "ignore" }); } catch { copyFileSync(built, final); }
  process.exit(0);
}
const runsDir = join(root, "runs");
const all = existsSync(runsDir)
  ? readdirSync(runsDir).filter((f) => f.endsWith(".jsonl")).flatMap((f) => readFileSync(join(runsDir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)))
  : [];
// before 12-01 evening a DeepSeek run cut off at 15 minutes was recorded as "end"; it was a timeout
for (const r of all) if (!r.tie && r.seconds >= 899 && r.stop !== "timeout") r.stop = "timeout";
const runs = all.filter((r) => (process.argv.includes("--with-smoke") || !/^(smoke|pilot-)/.test(r.plan)) && r.stop !== "budget");
const goals = Object.keys(TOWNS).flatMap((t) => {
  const f = join(root, "goals", `${t}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).goals : [];
});
const goalOf = new Map<string, any>(goals.map((g: any) => [`${g.town}/${g.id}`, g]));

// ---- runs.rl
// built in .cache, then copied compactly into runs.rl with the Relate CLI (a store keeps room from every write)
const file = join(root, ".cache", "runs-build.rl");
if (existsSync(file)) rmSync(file);
const { Database } = require("@relate/relate");
const db = Database.open(file);
const c = db.connect();
for (const l of ["Run", "Step", "Goal", "Town", "Model", "Person", "Rule"]) c.query(`CREATE CONSTRAINT IF NOT EXISTS FOR (n:${l}) REQUIRE n.id IS UNIQUE`);
const towns = [...new Set([...runs.map((r) => r.town), ...goals.map((g: any) => g.town)])];
c.query("UNWIND $rows AS r CREATE (:Town {id: r.id, people: r.people, chars: r.chars})", {
  rows: towns.map((t) => { const s = loadSeed(t); return { id: t, people: s.people.length, chars: townAsText(s).length }; }),
});
c.query("UNWIND $rows AS r CREATE (:Rule {id: r.file, file: r.file, about: r.about})", { rows: rules.map((r) => ({ file: r.file, about: r.about })) });
c.query("UNWIND $rows AS r CREATE (:Model {id: r.name, name: r.name, provider: r.provider})", {
  rows: [...new Set(runs.map((r) => r.model))].map((m) => ({ name: m, provider: runs.find((r) => r.model === m).provider })),
});
const classic = [...new Set(runs.filter((r) => r.group === "classic").map((r) => `${r.town}/${r.goal}`))];
c.query(
  `UNWIND $rows AS r MATCH (t:Town {id: r.town})
   CREATE (:Goal {id: r.id, goal: r.goal, town: r.town, group: r.group, tier: r.tier, steps: r.steps, kind: r.kind, mode: r.mode,
     place: r.where, ask: r.ask, solutions: r.solutions, tried: r.tried, share: r.share})-[:IN]->(t)`,
  { rows: [
    ...goals.map((g: any) => ({ id: `${g.town}/${g.id}`, goal: g.id, town: g.town, group: g.group, tier: g.tier, steps: g.steps, kind: g.kind, mode: g.mode, where: g.where, ask: g.ask, solutions: g.solutions, tried: g.tried, share: g.share })),
    ...classic.map((id) => { const [town, goal] = id.split("/"); const c = CLASSIC.find((x) => x.id === goal)!; return { id, goal, town, group: "classic", tier: 0, steps: null, kind: goal, mode: c.mode, where: "old town", ask: c.ask, solutions: null, tried: null, share: null }; }),
  ] },
);
const people = new Map<string, any>();
for (const r of runs) {
  const s = loadSeed(r.town);
  const byId = new Map<string, any>(s.people.map((p: any) => [p.id, p]));
  const ids = [...(r.tie ?? []), ...r.tries.flat(), ...r.steps.flatMap((x: any) => x.seen ?? [])];
  for (const id of ids) if (byId.has(id)) people.set(`${r.town}:${id}`, { id: `${r.town}:${id}`, pid: id, town: r.town, name: byId.get(id).name, role: byId.get(id).role });
}
const P = [...people.values()];
for (let i = 0; i < P.length; i += 1000) c.query("UNWIND $rows AS r CREATE (:Person {id: r.id, pid: r.pid, town: r.town, name: r.name, role: r.role})", { rows: P.slice(i, i + 1000) });

const batch = (q: string, rows: any[]) => { for (let i = 0; i < rows.length; i += 500) c.query(q, { rows: rows.slice(i, i + 500) }); };
batch(
  `UNWIND $rows AS r MATCH (m:Model {id: r.model}), (g:Goal {id: r.goalId})
   CREATE (x:Run {id: r.id, plan: r.plan, date: r.date, model: r.model, cond: r.cond, town: r.town, people: r.people, goal: r.goal, tier: r.tier,
     rep: r.rep, tie: r.tieText, ok: r.ok, stop: r.stop, queries: r.queries, tokens: r.tokens, input: r.input, cached: r.cached, output: r.output,
     cost: r.cost, seconds: r.seconds})-[:BY]->(m), (x)-[:FOR]->(g)`,
  runs.map((r) => ({ ...r, goalId: `${r.town}/${r.goal}`, tieText: r.tie ? r.tie.join("+") : null, tokens: r.usage.input + r.usage.output, input: r.usage.input, cached: r.usage.cached, output: r.usage.output })),
);
batch("UNWIND $rows AS r MATCH (x:Run {id: r.run}), (p:Person {id: r.p}) CREATE (x)-[:TIED]->(p)",
  runs.filter((r) => r.tie).flatMap((r) => r.tie.map((p: string) => ({ run: r.id, p: `${r.town}:${p}` }))));
batch("UNWIND $rows AS r MATCH (x:Run {id: r.run}), (p:Person {id: r.p}) CREATE (x)-[:TRIED {n: r.n}]->(p)",
  runs.flatMap((r) => r.tries.flatMap((t: string[], n: number) => t.map((p) => ({ run: r.id, p: `${r.town}:${p}`, n: n + 1 })))));
const steps = runs.flatMap((r) => r.steps.map((s: any, i: number) => ({
  id: `${r.id}#${i + 1}`, run: r.id, i: i + 1, tool: s.tool, query: typeof s.input === "string" ? s.input : JSON.stringify(s.input),
  ms: s.ms ?? null, chars: s.chars ?? null, error: s.error ?? null, said: describe(s), seen: (s.seen ?? []).map((p: string) => `${r.town}:${p}`), rules: s.rules ?? [],
})));
batch(`UNWIND $rows AS r MATCH (x:Run {id: r.run})
  CREATE (x)-[:STEP {i: r.i}]->(:Step {id: r.id, run: r.run, i: r.i, tool: r.tool, query: r.query, said: r.said, ms: r.ms, chars: r.chars, error: r.error})`, steps);
batch("UNWIND $rows AS r MATCH (a:Step {id: r.a}), (b:Step {id: r.b}) CREATE (a)-[:NEXT]->(b)",
  steps.filter((s) => s.i > 1).map((s) => ({ a: s.id.replace(/#\d+$/, `#${s.i - 1}`), b: s.id })));
batch("UNWIND $rows AS r MATCH (s:Step {id: r.s}), (p:Person {id: r.p}) CREATE (s)-[:SAW]->(p)",
  steps.flatMap((s) => s.seen.filter((p: string) => people.has(p)).map((p: string) => ({ s: s.id, p }))));
batch("UNWIND $rows AS r MATCH (s:Step {id: r.s}), (u:Rule {id: r.u}) CREATE (s)-[:READ]->(u)",
  steps.flatMap((s) => s.rules.map((u: string) => ({ s: s.id, u }))));
db.checkpoint();
const count = c.query("MATCH (n) RETURN count(n) AS n").rows[0].n;

console.log(`runs.rl: ${runs.length} runs, ${steps.length} steps, ${count} nodes`);

// ---- web/curve.json: the numbers behind the two charts
const rate = (rs: any[]) => ({ met: rs.filter((r) => r.ok).length, n: rs.length });
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
// the charts compare like with like: the first three tries of every goal. Cells whose answers split got up to
// ten tries (plan "fill"); those extra tries are in runs.rl and EXPERIMENT.md, not in the averages here.
const main = runs.filter((r) => r.plan !== "pilot" && r.group === "generated" && r.rep <= 3);
const cells: any[] = [];
const keys = new Set(main.map((r) => `${r.model}|${r.cond}|${r.town}`));
for (const k of keys) {
  const [model, cond, town] = k.split("|");
  const rs = main.filter((r) => r.model === model && r.cond === cond && r.town === town);
  cells.push({
    model, cond, town, people: rs[0].people, ...rate(rs),
    tiers: [1, 2, 3, 4].map((t) => rate(rs.filter((r) => r.tier === t))),
    cost: mean(rs.map((r) => r.cost)), tokens: mean(rs.map((r) => r.usage.input + r.usage.output)),
    seconds: mean(rs.map((r) => r.seconds)), queries: mean(rs.map((r) => r.queries)),
    timeouts: rs.filter((r) => r.stop === "timeout").length, noAnswer: rs.filter((r) => !r.tie).length,
  });
}
const curve = {
  made: new Date().toISOString().slice(0, 10),
  tiers: TIERS,
  towns: towns.filter((t) => main.some((r) => r.town === t)).map((t) => ({ town: t, people: loadSeed(t).people.length, chars: townAsText(loadSeed(t)).length })),
  cells,
  spend: Object.fromEntries([...new Set(all.map((r) => r.model))].map((m) => [m, Number(all.filter((r) => r.model === m).reduce((s, r) => s + r.cost, 0).toFixed(2))])),
  runs: all.length,
};
writeFileSync(join(root, "web", "curve.json"), JSON.stringify(curve, null, 1));
console.log(`web/curve.json: ${cells.length} cells`);

// ---- web/runs.json: runs on the stage town to replay, by goal
const stage = runs.filter((r) => r.town === "37" && r.model === "gpt-6.2-sol");
const pickRun = (goal: string, cond: string, ok?: boolean) =>
  stage.filter((r) => r.goal === goal && r.cond === cond && (ok === undefined || r.ok === ok)).sort((a, b) => a.queries - b.queries)[0];
const replay: any[] = [];
for (const gid of [...new Set(stage.map((r) => r.goal))]) {
  const g = goalOf.get(`37/${gid}`) ?? { id: gid, ask: CLASSIC.find((c) => c.id === gid)?.ask ?? gid, tier: 0 };
  const graph = pickRun(gid, "graph", true) ?? pickRun(gid, "graph");
  const text = pickRun(gid, "text", false) ?? pickRun(gid, "text");
  const rehearse = pickRun(gid, "rehearse", true) ?? pickRun(gid, "rehearse");
  if (!graph || !text) continue;
  const slim = (r: any) => r && ({
    id: r.id, cond: r.cond, model: r.model, tie: r.tie, ok: r.ok, tries: r.tries, seconds: r.seconds, cost: r.cost, queries: r.queries,
    steps: r.steps.map((s: any) => ({ tool: s.tool, said: describe(s), q: typeof s.input === "string" ? s.input : JSON.stringify(s.input), seen: s.seen ?? [], error: s.error ? true : undefined })),
  });
  const stats = (cond: string) => rate(stage.filter((r) => r.goal === gid && r.cond === cond));
  replay.push({ goal: gid, ask: g.ask, tier: g.tier, steps: g.steps, share: g.share, graph: slim(graph), text: slim(text), rehearse: slim(rehearse), tally: { graph: stats("graph"), text: stats("text"), rehearse: stats("rehearse") } });
}
// six to eight wishes for the stage: ones where the graph run met the wish and the text run did not first,
// then some both met, and keep any where the run rehearsed more than once
// (the hand-written "a house burns down" first: the first round's one clear split, played here again)
const split = replay.filter((r) => r.graph.ok && !r.text.ok).sort((a, b) => Number(b.goal === "fire") - Number(a.goal === "fire") || b.tier - a.tier);
const both = replay.filter((r) => r.graph.ok && r.text.ok);
const multi = replay.filter((r) => (r.rehearse?.tries?.length ?? 0) > 1 && !split.includes(r) && !both.slice(0, 2).includes(r));
const shown = [...new Set([...split.slice(0, 4), ...both.slice(0, 2), ...multi.slice(0, 2), ...replay])].slice(0, 8)
  .sort((a, b) => (a.tier || 9) - (b.tier || 9));
writeFileSync(join(root, "web", "runs.json"), JSON.stringify(shown));
console.log(`web/runs.json: ${replay.length} goals to replay`);
