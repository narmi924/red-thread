// Every run of the matchmaker experiment, as a graph: runs.rl. Also writes what the page shows:
// web/curve.json (success and cost by condition, town size and chain length), web/runs.json (runs to replay on stage)
// and web/ward.json (the same for the ward and the school).
//
//   node tools/runsdb.ts            rebuild runs.rl and the three files from runs/*.jsonl and goals/*.json
//
// In runs.rl:
//   (:Run)-[:BY]->(:Model), (:Run)-[:FOR]->(:Goal)-[:IN]->(:World)   a World is a made-up town (also :Town), the ward or the school
//   (:Run)-[:STEP {i}]->(:Step), (:Step)-[:NEXT]->(:Step)            every query or search, in order
//   (:Step)-[:SAW]->(:Person)                                         people whose ids came back in the answer to that step
//   (:Step)-[:READ]->(:Rule)                                          rules whose text came back
//   (:Run)-[:TIED]->(:Person), (:Run)-[:TRIED {n}]->(:Person)         town: the final thread; threads rehearsed first
//   (:Run)-[:KEPT_AWAY {day}]->(:Person), (:Run)-[:TRIED {n, day}]->  ward and school: who the agent kept away, and on which day
import { existsSync, readFileSync, readdirSync, writeFileSync, rmSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { root, loadSeed, rules, TOWNS } from "./lib/town.ts";
import { TIERS, CLASSIC } from "./lib/goals.ts";
import { townAsText } from "./lib/brief.ts";
import { describe } from "./lib/describe.ts";
import { readWorld } from "../ward/read.ts";
import { DAYS } from "../engine/contacts.ts";
import { SYSTEM_WARD } from "./lib/wardbrief.ts";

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
// a try that failed on the provider's side and was run again counts once, as the new try
const again = new Set(all.filter((r) => r.stop !== "error").map((r) => r.id));
const runs = all.filter((r) => !(r.stop === "error" && again.has(r.id))).filter((r) => (process.argv.includes("--with-smoke") || !/^(smoke|pilot-)/.test(r.plan)) && r.stop !== "budget");
const isWorld = (t: string) => t === "ward" || t === "school";
// the page draws the four ways in; the rehearse tool without the graph (text-rehearse, search-rehearse, 12-10) is in
// runs.rl and EXPERIMENT.md only
const FOUR = ["text", "search", "graph", "rehearse"];
const pilot = (plan: string) => plan === "pilot" || plan.endsWith("-pilot");
const goals = Object.keys(TOWNS).flatMap((t) => {
  const f = join(root, "goals", `${t}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).goals : [];
});
const questions = ["ward", "school"].flatMap((w) => {
  const f = join(root, "goals", `${w}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).questions : [];
});
const goalOf = new Map<string, any>(goals.map((g: any) => [`${g.town}/${g.id}`, g]));

// ---- runs.rl
// built in .cache, then copied compactly into runs.rl with the Relate CLI (a store keeps room from every write)
const file = join(root, ".cache", "runs-build.rl");
if (existsSync(file)) rmSync(file);
const { Database } = require("@relate/relate");
const db = Database.open(file);
const c = db.connect();
for (const l of ["Run", "Step", "Goal", "World", "Model", "Person", "Rule"]) c.query(`CREATE CONSTRAINT IF NOT EXISTS FOR (n:${l}) REQUIRE n.id IS UNIQUE`);
const towns = [...new Set([...runs.map((r) => r.town), ...goals.map((g: any) => g.town)])].filter((t) => !isWorld(t));
const worlds = [...new Set([...runs.map((r) => r.town), ...questions.map((q: any) => q.world)])].filter(isWorld);
c.query("UNWIND $rows AS r CREATE (:World:Town {id: r.id, kind: 'town', people: r.people, chars: r.chars})", {
  rows: towns.map((t) => { const s = loadSeed(t); return { id: t, people: s.people.length, chars: townAsText(s).length }; }),
});
c.query("UNWIND $rows AS r CREATE (:World {id: r.id, kind: r.id, people: r.people, contacts: r.contacts, chars: r.chars})", {
  rows: worlds.map((t) => { const w = readWorld(t); return { id: t, people: w.people.length, contacts: w.contacts.length, chars: SYSTEM_WARD.text(w).length }; }),
});
c.query("UNWIND $rows AS r CREATE (:Rule {id: r.file, file: r.file, about: r.about})", {
  rows: [...rules.map((r) => ({ file: r.file, about: r.about })), ...(worlds.length ? [{ file: "spread", about: "rules-ward/spread.cypher: the infection rule of the ward and the school" }] : [])],
});
c.query("UNWIND $rows AS r CREATE (:Model {id: r.name, name: r.name, provider: r.provider})", {
  rows: [...new Set(runs.map((r) => r.model))].map((m) => ({ name: m, provider: runs.find((r) => r.model === m).provider })),
});
const classic = [...new Set(runs.filter((r) => r.group === "classic").map((r) => `${r.town}/${r.goal}`))];
c.query(
  `UNWIND $rows AS r MATCH (t:World {id: r.town})
   CREATE (:Goal {id: r.id, goal: r.goal, town: r.town, group: r.group, tier: r.tier, steps: r.steps, kind: r.kind, mode: r.mode,
     place: r.where, ask: r.ask, solutions: r.solutions, tried: r.tried, share: r.share})-[:IN]->(t)`,
  { rows: [
    ...goals.map((g: any) => ({ id: `${g.town}/${g.id}`, goal: g.id, town: g.town, group: g.group, tier: g.tier, steps: g.steps, kind: g.kind, mode: g.mode, where: g.where, ask: g.ask, solutions: g.solutions, tried: g.tried, share: g.share })),
    ...classic.map((id) => { const [town, goal] = id.split("/"); const c = CLASSIC.find((x) => x.id === goal)!; return { id, goal, town, group: "classic", tier: 0, steps: null, kind: goal, mode: c.mode, where: "old town", ask: c.ask, solutions: null, tried: null, share: null }; }),
  ] },
);
// a question of the ward or the school: keep the target clear; "obvious" is whether keeping away whoever passed it
// on, the day they did, is one of the answers
c.query(
  `UNWIND $rows AS r MATCH (w:World {id: r.world})
   CREATE (:Goal {id: r.id, goal: r.goal, town: r.world, group: r.world, tier: r.tier, steps: r.step, kind: r.kind, obvious: r.naive,
     index_case: r.index, target: r.target, ask: r.ask, solutions: r.solutions, answers: r.works, tried: r.tried, share: r.share})-[:IN]->(w)`,
  { rows: questions.map((q: any) => ({
    ...q, id: `${q.world}/${q.id}`, goal: q.id, kind: q.naive ? "obvious move works" : "obvious move fails", solutions: q.works.length,
    tried: (readWorld(q.world).people.length - 2) * DAYS.length, share: q.works.length / ((readWorld(q.world).people.length - 2) * DAYS.length),
    ask: `Index case ${q.index} (${q.indexRole}). Keep ${q.target} (${q.targetRole}) clear: who stays away, which day?`,
  })) },
);
const people = new Map<string, any>();
for (const r of runs.filter((r) => isWorld(r.town))) {
  const w = readWorld(r.town);
  const role = new Map(w.people.map((p) => [p.id, p.role]));
  const ids = [r.away, ...r.tries, ...r.steps.flatMap((x: any) => x.seen ?? [])].filter((x) => x != null).map((x) => Number(String(x).split(" ")[0]));
  for (const id of ids) if (role.has(id)) people.set(`${r.town}:${id}`, { id: `${r.town}:${id}`, pid: String(id), town: r.town, name: null, role: role.get(id) });
}
for (const r of runs.filter((r) => !isWorld(r.town))) {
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
   CREATE (x:Run {id: r.id, plan: r.plan, pilot: r.pilot, date: r.date, model: r.model, cond: r.cond, town: r.town, people: r.people, goal: r.goal, tier: r.tier,
     rep: r.rep, tie: r.tieText, away: r.away, ok: r.ok, stop: r.stop, queries: r.queries, tokens: r.tokens, input: r.input, cached: r.cached, output: r.output,
     cost: r.cost, alone: r.alone, seconds: r.seconds})-[:BY]->(m), (x)-[:FOR]->(g)`,
  runs.map((r) => ({ ...r, pilot: pilot(r.plan), away: r.away ?? null, alone: r.alone ?? null, goalId: `${r.town}/${r.goal}`, tieText: r.tie ? r.tie.join("+") : null, tokens: r.usage.input + r.usage.output, input: r.usage.input, cached: r.usage.cached, output: r.usage.output })),
);
batch("UNWIND $rows AS r MATCH (x:Run {id: r.run}), (p:Person {id: r.p}) CREATE (x)-[:KEPT_AWAY {day: r.day}]->(p)",
  runs.filter((r) => isWorld(r.town) && r.away).map((r) => ({ run: r.id, p: `${r.town}:${r.away.split(" ")[0]}`, day: r.away.split(" ")[1] })));
batch("UNWIND $rows AS r MATCH (x:Run {id: r.run}), (p:Person {id: r.p}) CREATE (x)-[:TRIED {n: r.n, day: r.day}]->(p)",
  runs.filter((r) => isWorld(r.town)).flatMap((r) => r.tries.map((t: string, n: number) => ({ run: r.id, p: `${r.town}:${t.split(" ")[0]}`, n: n + 1, day: t.split(" ")[1] }))));
batch("UNWIND $rows AS r MATCH (x:Run {id: r.run}), (p:Person {id: r.p}) CREATE (x)-[:TIED]->(p)",
  runs.filter((r) => r.tie).flatMap((r) => r.tie.map((p: string) => ({ run: r.id, p: `${r.town}:${p}` }))));
batch("UNWIND $rows AS r MATCH (x:Run {id: r.run}), (p:Person {id: r.p}) CREATE (x)-[:TRIED {n: r.n}]->(p)",
  runs.filter((r) => !isWorld(r.town)).flatMap((r) => r.tries.flatMap((t: string[], n: number) => t.map((p) => ({ run: r.id, p: `${r.town}:${p}`, n: n + 1 })))));
const steps = runs.flatMap((r) => r.steps.map((s: any, i: number) => ({
  id: `${r.id}#${i + 1}`, run: r.id, i: i + 1, tool: s.tool, query: typeof s.input === "string" ? s.input : JSON.stringify(s.input),
  ms: s.ms ?? null, chars: s.chars ?? null, error: s.error ?? null, said: describe(s, isWorld(r.town) ? r.town : "town"), seen: (s.seen ?? []).map((p: string) => `${r.town}:${p}`), rules: s.rules ?? [],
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
const main = runs.filter((r) => !pilot(r.plan) && r.group === "generated" && r.rep <= 3 && FOUR.includes(r.cond));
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

// ---- web/ward.json: the ward and the school on the page: success by way in and by steps, the cost of one try by
// size (with three more real records that were only counted), and runs to replay on the ward
const wr = runs.filter((r) => isWorld(r.town) && !pilot(r.plan) && r.rep <= 3 && FOUR.includes(r.cond));
const wcells: any[] = [];
for (const k of new Set(wr.map((r) => `${r.model}|${r.cond}|${r.town}`))) {
  const [model, cond, world] = k.split("|");
  const rs = wr.filter((r) => r.model === model && r.cond === cond && r.town === world);
  wcells.push({
    model, cond, world, people: rs[0].people, ...rate(rs),
    tiers: [1, 2, 3].map((t) => rate(rs.filter((r) => r.tier === t))),
    obvious: rate(rs.filter((r) => r.naive)), notObvious: rate(rs.filter((r) => !r.naive)),
    alone: mean(rs.map((r) => r.alone ?? r.cost)), cost: mean(rs.map((r) => r.cost)), tokens: mean(rs.map((r) => r.usage.input + r.usage.output)),
    seconds: mean(rs.map((r) => r.seconds)), queries: mean(rs.map((r) => r.queries)),
    timeouts: rs.filter((r) => r.stop === "timeout").length, noAnswer: rs.filter((r) => !r.away).length, illegal: rs.filter((r) => r.illegal).length,
  });
}
const sizes = JSON.parse(readFileSync(join(root, "ward", "sizes.json"), "utf8"));
const wardRuns = wr.filter((r) => r.town === "ward");
const pickWard = (q: string, model: string, cond: string, ok?: boolean) =>
  wardRuns.filter((r) => r.goal === q && r.model === model && r.cond === cond && (ok === undefined || r.ok === ok)).sort((a, b) => a.queries - b.queries || a.rep - b.rep)[0];
const slimWard = (r: any) => r && ({
  id: r.id, cond: r.cond, model: r.model, away: r.away, ok: r.ok, tries: r.tries, seconds: r.seconds, alone: r.alone, queries: r.queries,
  steps: r.steps.map((s: any) => ({ tool: s.tool, said: describe(s, "ward"), q: typeof s.input === "string" ? s.input : JSON.stringify(s.input), seen: s.seen ?? [], error: s.error ? true : undefined })),
});
const wardReplays = questions.filter((q: any) => q.world === "ward").map((q: any) => {
  const model = "claude-haiku-5-5";
  const tally = (cond: string) => rate(wardRuns.filter((r) => r.goal === q.id && r.model === model && r.cond === cond));
  return {
    goal: q.id, tier: q.tier, step: q.step, obvious: q.naive, index: q.index, target: q.target, answers: q.works, chain: q.chain,
    graph: slimWard(pickWard(q.id, model, "graph", true) ?? pickWard(q.id, model, "graph")),
    text: slimWard(pickWard(q.id, model, "text", false) ?? pickWard(q.id, model, "text")),
    rehearse: slimWard(pickWard(q.id, model, "rehearse", true) ?? pickWard(q.id, model, "rehearse")),
    tally: { text: tally("text"), search: tally("search"), graph: tally("graph"), rehearse: tally("rehearse") },
  };
}).filter((x: any) => x.graph || x.text);
const pools = Object.fromEntries(["ward", "school"].filter((w) => existsSync(join(root, "goals", `${w}.json`))).map((w) => [w, JSON.parse(readFileSync(join(root, "goals", `${w}.json`), "utf8")).pool]));
writeFileSync(join(root, "web", "ward.json"), JSON.stringify({
  made: new Date().toISOString().slice(0, 10), pools, cells: wcells,
  towns: curve.cells.filter((x: any) => x.model === "claude-haiku-5-5"),
  sizes: sizes.worlds, replays: wardReplays,
}));
console.log(`web/ward.json: ${wcells.length} cells, ${wardReplays.length} questions to replay`);
