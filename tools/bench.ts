// Give your own model the matchmaker test, on a town nobody has seen before.
//
//   npm run bench -- --model gpt-6.2-sol --seed 42 --streets 3
//   options: --cond graph|text|search|rehearse (default graph)  --runs 1  --per-tier 2  --pairs-per-district 120
//
// The seed grows a new town (the same 37 people of the stage town, plus new streets around them) and draws its
// goals by playing threads, so a different seed is a different test. Then the model gets each goal and answers
// with one thread; the season is played and the goal is met or it is not. Results go to
// .cache/bench/<seed>-<streets>/runs.jsonl. Models: gpt-* (OPENAI_API_KEY), claude-* (ANTHROPIC_API_KEY),
// deepseek-* (DEEPSEEK_API_KEY), read from .env.
//
//   npm run bench -- --world ward --model claude-haiku-5-5 --seed 42      the real ward instead (or --world school):
//   "keep which one person away for which one day, so this patient never turns positive?" Questions are drawn from
//   every move played in Relate, with the seed; each answer is played again. Records go to .cache/bench/ward-<seed>/.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { loadSeed, arg } from "./lib/town.ts";
import { meetsAny, TIERS, type Goal } from "./lib/goals.ts";
import { SYSTEM, goalMessage, townAsText, parseTie } from "./lib/brief.ts";
import { ask, cost, provider, KEY, type Tool, type Usage } from "./lib/models.ts";
import { season, changes } from "./lib/plays.ts";
import { prepareBench } from "./lib/bench.ts";

const MODEL = arg("model", process.env.RT_MODEL || "gpt-6.2-sol");
const COND = arg("cond", "graph") as "text" | "search" | "graph" | "rehearse";
const RUNS = Number(arg("runs", "1"));
const SEED = Number(arg("seed", "1"));
const STREETS = Number(arg("streets", "3"));
const RELATE = process.env.RELATE_BIN ?? "relate";
if (!["text", "search", "graph", "rehearse"].includes(COND)) { console.error("--cond must be text, search, graph or rehearse"); process.exit(2); }
if (!process.env[KEY[provider(MODEL)]]) { console.error(`${MODEL} needs ${KEY[provider(MODEL)]}. Put it in .env (see .env.example) and run again.`); process.exit(2); }

const WORLD = arg("world", "");
if (WORLD) {
  if (WORLD !== "ward" && WORLD !== "school") { console.error("--world is ward or school"); process.exit(2); }
  const { benchWorld } = await import("./lib/wardbench.ts");
  await benchWorld({ world: WORLD, model: MODEL, cond: COND, runs: RUNS, seed: SEED, per: Number(arg("per-tier", "2")) });
  process.exit(0);
}

const bench = await prepareBench(SEED, STREETS, { perTier: Number(arg("per-tier", "2")), perDistrict: Number(arg("pairs-per-district", "120")), log: console.log });
const seed = loadSeed(bench.town);
const ids = new Set<string>(seed.people.map((p: any) => p.id));
console.log(`\nTown: seed ${SEED}, ${bench.people} people. ${bench.goals.length} goals. ${MODEL}, ${COND}, ${RUNS} run${RUNS > 1 ? "s" : ""} each.\n`);

const clip = (s: string) => (s.length > 30000 ? `${s.slice(0, 30000)}\n[cut at 30000 characters of ${s.length}; ask for less, e.g. with LIMIT]` : s);
async function withMcp<T>(f: (tools: Tool[], call: (n: string, i: any) => Promise<string>) => Promise<T>) {
  const mcp = new Client({ name: "red-thread-bench", version: "1.0.0" });
  await mcp.connect(new StdioClientTransport({ command: RELATE, args: ["serve", "--database", ":memory:", "--load", bench.board(), "--read-only", "--mcp", "stdio"], stderr: "ignore" }));
  try {
    const tools = (await mcp.listTools()).tools.filter((t) => t.name !== "write_cypher")
      .map((t) => ({ name: t.name, description: t.description ?? "", schema: t.inputSchema as Record<string, unknown> }));
    return await f(tools, async (name, input) => {
      const r = await mcp.callTool({ name, arguments: input ?? {} }, undefined, { timeout: 120000 });
      const text = clip((r.content as { text?: string }[]).map((c) => c.text ?? "").join("\n"));
      if (r.isError) throw new Error(text);
      return text;
    });
  } finally { await mcp.close().catch(() => {}); }
}
const REHEARSE: Tool = {
  name: "rehearse", description: "Play the whole season on a throwaway copy of the town with a red thread tied between two people on day 1, and list what happens differently from a season with no thread. At most 3 rehearsals.",
  schema: { type: "object", properties: { a: { type: "string" }, b: { type: "string" } }, required: ["a", "b"] },
};
const SEARCH: Tool = {
  name: "search", description: "Search the town's passages (people, households, backstory, rules, circles of trust). Returns up to k passages that best match the query by meaning or by keyword.",
  schema: { type: "object", properties: { query: { type: "string" }, k: { type: "integer" } }, required: ["query"] },
};

async function take(goal: Goal, rep: number) {
  const usage: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
  const onUsage = (d: Usage) => { for (const k of Object.keys(usage) as (keyof Usage)[]) usage[k] += d[k]; };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15 * 60 * 1000);
  const t0 = Date.now();
  const steps: { tool: string; input: unknown }[] = [];
  const tries: [string, string][] = [];
  const o = { signal: ac.signal, onUsage };
  const msg = goalMessage(goal.ask);
  let ans: any, stop = "";
  try {
    if (COND === "text") ans = await ask(MODEL, SYSTEM.text(townAsText(seed)), msg, [], null, o);
    else if (COND === "search") {
      const { openSearch } = await import("./lib/search.ts");
      const search = await openSearch(bench.town);
      ans = await ask(MODEL, SYSTEM.search, msg, [SEARCH], async (_n, i) => {
        steps.push({ tool: "search", input: i?.query });
        return (await search(String(i?.query ?? ""), i?.k)).map((r) => `[${r.id}] ${r.text}`).join("\n") || "(nothing found)";
      }, o);
    } else ans = await withMcp((tools, call) => ask(MODEL, COND === "rehearse" ? SYSTEM.rehearse : SYSTEM.graph, msg, COND === "rehearse" ? [...tools, REHEARSE] : tools, async (name, input) => {
      steps.push({ tool: name, input: input?.statement ?? input });
      if (name !== "rehearse") return call(name, input);
      if (tries.length >= 3) throw new Error("no rehearsals left; give your answer");
      const a = String(input?.a ?? ""), b = String(input?.b ?? "");
      if (!ids.has(a) || !ids.has(b) || a === b) throw new Error("a and b must be two different person ids");
      tries.push([a, b]);
      const ch = await changes(bench.town, [a, b]);
      const lines = (es: any[]) => es.slice(0, 80).map((e) => `day ${e.day}: ${e.text}`).join("\n");
      return `Rehearsal ${tries.length} of 3, thread between ${a} and ${b}.\nWhat happens that would not have happened:\n${lines(ch.fresh) || "(nothing)"}\n\nWhat no longer happens:\n${lines(ch.gone) || "(nothing)"}`;
    }, o));
    stop = ans.stop;
  } catch (e: any) { stop = ac.signal.aborted ? "timeout" : `error: ${String(e?.message ?? e).slice(0, 200)}`; }
  clearTimeout(timer);
  const tie = ans ? parseTie(ans.text, ids) : null;
  const ok = tie ? meetsAny(goal, await season(bench.town, tie)) : false;
  const rec = { date: new Date().toISOString(), model: MODEL, cond: COND, town: bench.town, people: bench.people, goal: goal.id, tier: goal.tier, goalSteps: goal.steps, ask: goal.ask, rep, tie, ok, stop, tries, steps, usage, cost: Number(cost(MODEL, usage).toFixed(5)), seconds: Math.round((Date.now() - t0) / 1000) };
  appendFileSync(join(bench.dir, "runs.jsonl"), JSON.stringify(rec) + "\n");
  return rec;
}

const recs: Awaited<ReturnType<typeof take>>[] = [];
for (const goal of bench.goals)
  for (let rep = 1; rep <= RUNS; rep++) {
    const r = await take(goal, rep);
    recs.push(r);
    const tok = r.usage.input + r.usage.output;
    console.log(`${r.goal.padEnd(6)} tier ${r.tier} (${String(r.goalSteps).padStart(2)} steps)  ${r.tie ? r.tie.join(" + ").padEnd(22) : `no answer (${r.stop})`.padEnd(22)} ${r.ok ? "MET   " : "missed"}  ${String(r.steps.length).padStart(3)} queries  ${(tok / 1000).toFixed(0).padStart(5)}k tokens  $${r.cost.toFixed(3)}  ${r.seconds}s`);
    console.log(`         ${r.ask}`);
  }

const sum = (f: (r: (typeof recs)[number]) => number) => recs.reduce((s, r) => s + f(r), 0);
console.log(`\nReport card: ${MODEL}, ${COND}, town seed ${SEED} (${bench.people} people)`);
for (const t of [1, 2, 3, 4]) {
  const rs = recs.filter((r) => r.tier === t);
  if (rs.length) console.log(`  ${TIERS[t - 1].padEnd(10)} ${rs.filter((r) => r.ok).length}/${rs.length}`);
}
console.log(`  all        ${recs.filter((r) => r.ok).length}/${recs.length}`);
console.log(`  ${(sum((r) => r.usage.input + r.usage.output) / 1000).toFixed(0)}k tokens, $${sum((r) => r.cost).toFixed(2)} at list prices, ${sum((r) => r.seconds)} s`);
console.log(`  records: ${join(bench.dir, "runs.jsonl")}`);
