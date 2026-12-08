// The matchmaker experiment: the same model, the same goal, four ways of getting at the town.
//
//   text      the whole town written out as prose, all at once
//   search    the same prose cut into passages, in Relate with a vector index and a full-text index; a search tool
//   graph     the town as a graph, served read-only by Relate's own MCP server (rules included, as Cypher)
//   rehearse  graph, plus a tool that plays the season on a throwaway copy with one thread tied (at most 3 times)
//
// Every answer is played out for a full season and counts only if the goal comes true.
//
//   node --env-file=.env tools/experiment.ts --plan pilot            run a plan (see PLANS), skipping runs already on disk
//   node --env-file=.env tools/experiment.ts --plan pilot --dry      list what would run and what it would cost
//   options: --lanes openai=8,anthropic=4,deepseek=8   --only <model>
//
// Each run is written to runs/<model>.jsonl the moment it ends. Runs stop after 15 minutes ("timeout": no answer,
// counted as a miss). Spending is tallied from token counts at list prices and capped per provider (CAP).
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { root, loadSeed, arg, flag, rules } from "./lib/town.ts";
import { meetsAny, CLASSIC, type Goal } from "./lib/goals.ts";
import { loadGoals } from "./lib/goalfile.ts";
import { SYSTEM, goalMessage, townAsText, parseTie } from "./lib/brief.ts";
import { ask, cost, provider, KEY, type Tool, type Usage } from "./lib/models.ts";
import { season, changes } from "./lib/plays.ts";
import { openSearch } from "./lib/search.ts";

export const CAP: Record<string, number> = { openai: 70, anthropic: 99, deepseek: 20 };
// spent outside runs/: the three one-off checks of 12-01 and the first bench test (rounded up)
// plus the runs in flight when a runner was stopped by hand on 12-01 evening (not written down; estimated)
const BEFORE: Record<string, number> = { openai: 1.5, anthropic: 1.6, deepseek: 1.1 };
const LIMIT_MS = 15 * 60 * 1000;
const RELATE = process.env.RELATE_BIN ?? "relate";
const RUNS = join(root, "runs");

export type Cond = "text" | "search" | "graph" | "rehearse";
type Cell = { plan: string; model: string; cond: Cond; town: string; goal: Goal; rep: number };
const SOL = "gpt-6.2-sol", SONNET = "claude-sonnet-5-5", DEEPSEEK = "deepseek-flash";

// ---- the goals of a town: the generated ones, and for the 37-person town also the eight written by hand
function goalsOf(town: string, which: "generated" | "classic" | "pilot"): Goal[] {
  if (which === "classic") return CLASSIC.map((c) => ({ ...c, town, group: "classic", tier: 0, steps: 0, kind: c.id, where: "old town", solutions: 0, tried: 0, share: 0, example: ["", ""] }) as Goal);
  const gs = loadGoals(town);
  if (!gs.length) throw new Error(`no goals for town ${town}; run tools/goals.ts first`);
  return which === "pilot" ? gs.filter((g) => /-0[12]$/.test(g.id)) : gs;
}
const hardest2 = (gs: Goal[]) => { const tiers = [...new Set(gs.map((g) => g.tier))].sort().slice(-2); return gs.filter((g) => tiers.includes(g.tier)); };

function cells(plan: string): Cell[] {
  const out: Cell[] = [];
  const add = (models: string[], conds: Cond[], towns: string[], which: "generated" | "classic" | "pilot", reps: number, pick = (g: Goal[]) => g) => {
    for (let rep = 1; rep <= reps; rep++)
      for (const town of towns)
        for (const goal of pick(goalsOf(town, which)))
          for (const model of models)
            for (const cond of conds) out.push({ plan, model, cond, town, goal, rep });
  };
  const ALL4 = ["37", "326", "922", "2000"];
  switch (plan) {
    case "smoke": add([SOL], ["text", "search", "graph", "rehearse"], ["37"], "generated", 1, (g) => g.filter((x) => x.id === "t2-01")); break;
    case "smoke-others": add([SONNET, DEEPSEEK], ["search", "rehearse"], ["37"], "generated", 1, (g) => g.filter((x) => x.id === "t1-01")); break;
    case "pilot": add([SOL, SONNET, DEEPSEEK], ["text", "search", "graph", "rehearse"], ["37", "922"], "pilot", 1); break;
    case "sol-text-graph": add([SOL], ["text", "graph"], ALL4, "generated", 3); break;
    case "sol-search": add([SOL], ["search"], ALL4, "generated", 3); break;
    case "others-text-graph": add([SONNET, DEEPSEEK], ["text", "graph"], ["37", "922"], "generated", 3); break;
    case "rehearse": add([SOL, SONNET, DEEPSEEK], ["rehearse"], ["37", "922"], "generated", 3, hardest2); break;
    case "classic": add([SOL], ["text", "graph"], ["37"], "classic", 3); break;
    case "fill": {
      // cells where the answers split: bring them to 10 tries
      const done = loadRuns().filter((r) => r.plan !== "pilot" && !/^(smoke|pilot-)/.test(r.plan) && r.stop !== "budget");
      const by = new Map<string, any[]>();
      for (const r of done) { const k = `${r.model}|${r.cond}|${r.town}|${r.goal}`; by.set(k, [...(by.get(k) ?? []), r]); }
      for (const [k, rs] of by) {
        const ok = rs.filter((r) => r.ok).length;
        if (ok === 0 || ok === rs.length) continue;
        const [model, cond, town, goalId] = k.split("|");
        const goal = [...goalsOf(town, "generated"), ...(town === "37" ? goalsOf(town, "classic") : [])].find((g) => g.id === goalId)!;
        const have = new Set(rs.map((r) => r.rep));
        for (let rep = 1; rep <= 10; rep++) if (!have.has(rep)) out.push({ plan: rs[0].plan, model, cond: cond as Cond, town, goal, rep });
      }
      // money may run out before every split cell is filled: one more try for each cell first, smaller towns first
      out.sort((a, b) => a.rep - b.rep || Number(a.town) - Number(b.town));
      break;
    }
    default: throw new Error(`unknown plan ${plan}`);
  }
  return out;
}

// ---- the record of every run so far
export function loadRuns(): any[] {
  if (!existsSync(RUNS)) return [];
  return readdirSync(RUNS).filter((f) => f.endsWith(".jsonl"))
    .flatMap((f) => readFileSync(join(RUNS, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
}
const keyOf = (c: { plan: string; model: string; cond: string; town: string; goal: string | Goal; rep: number }) =>
  `${c.plan === "pilot" || /^(smoke|pilot-)/.test(c.plan) ? c.plan : "main"}|${c.model}|${c.cond}|${c.town}|${typeof c.goal === "string" ? c.goal : c.goal.id}|${c.rep}`;

// ---- the tools for each condition
const boardOf = (town: string) => {
  const f = join(root, ".cache", "boards", `${town}.rl`);
  if (!existsSync(f)) {
    mkdirSync(join(root, ".cache", "boards"), { recursive: true });
    execFileSync(process.execPath, [join(root, "tools", "season.ts"), "--town", town, "--days", "0", "--save", f], { stdio: "ignore" });
  }
  return f;
};
const CAP_CHARS = 30000;
const clip = (s: string) => (s.length > CAP_CHARS ? `${s.slice(0, CAP_CHARS)}\n[cut at ${CAP_CHARS} characters of ${s.length}; ask for less, e.g. with LIMIT]` : s);

async function withMcp<T>(town: string, f: (tools: Tool[], call: (n: string, i: any) => Promise<string>) => Promise<T>) {
  const transport = new StdioClientTransport({ command: RELATE, args: ["serve", "--database", ":memory:", "--load", boardOf(town), "--read-only", "--mcp", "stdio"], stderr: "ignore" });
  const mcp = new Client({ name: "red-thread-matchmaker", version: "2.0.0" });
  await mcp.connect(transport);
  try {
    const listed = await mcp.listTools();
    const tools: Tool[] = listed.tools.filter((t) => t.name !== "write_cypher")
      .map((t) => ({ name: t.name, description: t.description ?? "", schema: t.inputSchema as Record<string, unknown> }));
    const call = async (name: string, input: any) => {
      const r = await mcp.callTool({ name, arguments: input ?? {} }, undefined, { timeout: 120000 });
      const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
      if (r.isError) throw new Error(clip(text));
      return clip(text);
    };
    return await f(tools, call);
  } finally {
    await mcp.close().catch(() => {});
  }
}

const SEARCH_TOOL: Tool = {
  name: "search", description: "Search the town's passages (people, households, backstory, rules, circles of trust). Returns up to k passages that best match the query by meaning or by keyword.",
  schema: { type: "object", properties: { query: { type: "string" }, k: { type: "integer", description: "how many passages, 1-20 (default 8)" } }, required: ["query"] },
};
const REHEARSE_TOOL: Tool = {
  name: "rehearse", description: "Play the whole season on a throwaway copy of the town with a red thread tied between two people on day 1, and list what happens differently from a season with no thread. At most 3 rehearsals.",
  schema: { type: "object", properties: { a: { type: "string", description: "person id" }, b: { type: "string", description: "person id" } }, required: ["a", "b"] },
};

// ---- the spending tally
const spent: Record<string, number> = { ...BEFORE };
function tallyFromDisk() {
  for (const k of Object.keys(spent)) spent[k] = BEFORE[k];
  for (const r of loadRuns()) spent[provider(r.model)] += r.cost;
}
const charsOf = new Map<string, number>();
const chars = (town: string) => { if (!charsOf.has(town)) charsOf.set(town, townAsText(loadSeed(town)).length); return charsOf.get(town)!; };
// What a run will cost, from earlier runs of the same model and way in: the same town if there are any,
// otherwise the nearest town, scaled by the length of the town's text when the whole text is sent.
function estimate(c: Cell, history: any[]) {
  const all = history.filter((r) => r.model === c.model && r.cond === c.cond);
  const real = all.filter((r) => !/^(smoke|pilot-)/.test(r.plan));
  const pool = real.length ? real : all;
  const same = pool.filter((r) => r.town === c.town);
  if (same.length) return same.reduce((s, r) => s + r.cost, 0) / same.length;
  if (pool.length) {
    const near = [...new Set(pool.map((r) => r.town))].sort((a, b) => Math.abs(loadSeed(a).people.length - loadSeed(c.town).people.length) - Math.abs(loadSeed(b).people.length - loadSeed(c.town).people.length))[0];
    const rs = pool.filter((r) => r.town === near);
    const m = rs.reduce((s, r) => s + r.cost, 0) / rs.length;
    return c.cond === "text" ? m * chars(c.town) / chars(near) : m * Math.max(1, Math.log10(loadSeed(c.town).people.length) / Math.log10(loadSeed(near).people.length));
  }
  return provider(c.model) === "deepseek" ? 0.3 : 1.5;
}

// ---- one run
const ruleMarks = rules.map((r) => [r.file, r.about.slice(0, 40)] as [string, string]);
const searches = new Map<string, ReturnType<typeof openSearch>>();
export async function runOne(c: Cell, live: { spent: Record<string, number> }) {
  const seed = loadSeed(c.town);
  const ids = new Set<string>(seed.people.map((p: any) => p.id));
  const known = new Set<string>([...ids, ...seed.households.map((h: any) => h.id)]);
  const p = provider(c.model);
  const steps: any[] = [];
  const tries: [string, string][] = [];
  const usage: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), LIMIT_MS);
  const t0 = Date.now();
  let running = 0;
  const onUsage = (d: Usage) => {
    for (const k of Object.keys(usage) as (keyof Usage)[]) usage[k] += d[k];
    const add = cost(c.model, d);
    running += add;
    live.spent[p] += add;
    if (live.spent[p] > CAP[p]) ac.abort();
  };
  const seen = (text: string) => [...new Set((text.match(/[a-z][a-z0-9_]*/g) ?? []).filter((w) => known.has(w) && (w.length > 2 || text.includes(`"${w}"`) || text.includes(`(${w})`) || text.includes(`${w}:`))))];
  // a rule counts as read when its file name or the start of its description comes back
  const rulesIn = (text: string) => {
    const t = text.replace(/\\"/g, '"');
    return ruleMarks.filter(([file, about]) => t.includes(file) || t.includes(about)).map(([file]) => file);
  };
  const logged = (call: (n: string, i: any) => Promise<string>) => async (name: string, input: any) => {
    const s0 = Date.now();
    const step: any = { tool: name, input: input?.statement ?? input?.query ?? input ?? null };
    try {
      const out = await call(name, input);
      Object.assign(step, { ms: Date.now() - s0, chars: out.length, seen: seen(out), rules: rulesIn(out) });
      steps.push(step);
      return out;
    } catch (e: any) {
      Object.assign(step, { ms: Date.now() - s0, error: String(e?.message ?? e).slice(0, 300) });
      steps.push(step);
      throw e;
    }
  };
  const goalText = goalMessage(c.goal.ask);
  let ans: any, stop = "", error: string | undefined;
  try {
    if (c.cond === "text") {
      ans = await ask(c.model, SYSTEM.text(townAsText(seed)), goalText, [], null, { signal: ac.signal, onUsage });
    } else if (c.cond === "search") {
      if (!searches.has(c.town)) searches.set(c.town, openSearch(c.town));
      const search = await searches.get(c.town)!;
      const call = logged(async (_n, i) => {
        const rs = await search(String(i?.query ?? ""), i?.k);
        return rs.map((r) => `[${r.id}] ${r.text}`).join("\n") || "(nothing found)";
      });
      ans = await ask(c.model, SYSTEM.search, goalText, [SEARCH_TOOL], call, { signal: ac.signal, onUsage });
    } else {
      ans = await withMcp(c.town, async (tools, mcpCall) => {
        const all = c.cond === "rehearse" ? [...tools, REHEARSE_TOOL] : tools;
        const call = logged(async (name, input) => {
          if (name !== "rehearse") return mcpCall(name, input);
          if (tries.length >= 3) throw new Error("no rehearsals left; give your answer");
          const a = String(input?.a ?? ""), b = String(input?.b ?? "");
          if (!ids.has(a) || !ids.has(b) || a === b) throw new Error("a and b must be two different person ids");
          tries.push([a, b]);
          const ch = await changes(c.town, [a, b]);
          const lines = (es: any[]) => es.slice(0, 80).map((e) => `day ${e.day}: ${e.text}`).join("\n") + (es.length > 80 ? `\n(${es.length - 80} more)` : "");
          return `Rehearsal ${tries.length} of 3, thread between ${a} and ${b}.\nWhat happens that would not have happened:\n${lines(ch.fresh) || "(nothing)"}\n\nWhat no longer happens:\n${lines(ch.gone) || "(nothing)"}`;
        });
        return ask(c.model, c.cond === "rehearse" ? SYSTEM.rehearse : SYSTEM.graph, goalText, all, call, { signal: ac.signal, onUsage });
      });
    }
    stop = ans.stop;
    // a provider whose stream simply ends when the run is stopped still counts as stopped
    if (ac.signal.aborted) { stop = live.spent[p] > CAP[p] ? "budget" : "timeout"; ans = null; }
  } catch (e: any) {
    if (ac.signal.aborted) stop = live.spent[p] > CAP[p] ? "budget" : "timeout";
    else { stop = "error"; error = String(e?.message ?? e).slice(0, 500); }
  }
  clearTimeout(timer);
  const seconds = Math.round((Date.now() - t0) / 1000);
  const tie = ans ? parseTie(ans.text, ids) : null;
  let ok = false, events: any[] | null = null;
  if (tie) { events = await season(c.town, tie); ok = meetsAny(c.goal, events); }
  const rec = {
    id: `${keyOf(c)}`, plan: c.plan, date: new Date().toISOString(), model: c.model, provider: p, effort: "high", cond: c.cond,
    town: c.town, people: seed.people.length, goal: c.goal.id, group: c.goal.group, tier: c.goal.tier, goalSteps: c.goal.steps, rep: c.rep,
    tie, ok, stop, error, tries, steps, queries: steps.length,
    usage, cost: Number(cost(c.model, usage).toFixed(5)), seconds, turns: ans?.turns ?? null, waits: ans?.waits ?? 0,
    answer: ans?.text ? ans.text.slice(-1200) : null,
  };
  mkdirSync(RUNS, { recursive: true });
  appendFileSync(join(RUNS, `${c.model}.jsonl`), JSON.stringify(rec) + "\n");
  return rec;
}

// DeepSeek reports what is left on the account; stop before it runs dry rather than record failed runs
async function deepseekBalance() {
  try {
    const r = await fetch("https://api.deepseek.com/user/balance", { headers: { authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` } });
    const j: any = await r.json();
    return Number(j.balance_infos?.[0]?.total_balance ?? Infinity);
  } catch { return Infinity; }
}

// ---- run a plan: lanes per provider, resume, stop at the cap
async function main() {
  const plan = arg("plan", "pilot");
  const lanes = Object.fromEntries(arg("lanes", "openai=8,anthropic=4,deepseek=8").split(",").map((x) => x.split("=")).map(([k, v]) => [k, Number(v)]));
  const only = arg("only", "");
  const history = loadRuns();
  const done = new Set(history.map((r) => r.id));
  let todo = plan.split(",").flatMap((p) => cells(p)).filter((c) => !done.has(keyOf(c)) && (!only || c.model === only));
  tallyFromDisk();
  const est: Record<string, number> = {};
  for (const c of todo) est[c.model] = (est[c.model] ?? 0) + estimate(c, history);
  console.log(`${plan}: ${todo.length} runs to go. Spent so far: ${Object.entries(spent).map(([k, v]) => `${k} $${v.toFixed(2)}/${CAP[k]}`).join(", ")}`);
  console.log(`  estimated: ${Object.entries(est).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(", ")}`);
  if (flag("dry")) return;
  for (const m of new Set(todo.map((c) => c.model))) if (!process.env[KEY[provider(m)]]) { console.error(`${m} needs ${KEY[provider(m)]}`); process.exit(1); }
  // warm up what the runs share: boards, search stores, the untouched seasons
  for (const town of new Set(todo.map((c) => c.town))) {
    if (todo.some((c) => c.town === town && (c.cond === "graph" || c.cond === "rehearse"))) boardOf(town);
    if (todo.some((c) => c.town === town && c.cond === "search")) await openSearch(town);
    if (todo.some((c) => c.town === town && c.cond === "rehearse")) await season(town, null);
  }
  const live = { spent };
  const stopped = new Set<string>();
  const byProvider = new Map<string, Cell[]>();
  for (const c of todo) byProvider.set(provider(c.model), [...(byProvider.get(provider(c.model)) ?? []), c]);
  let n = 0;
  const total = todo.length;
  const lane = async (p: string, q: Cell[]) => {
    for (;;) {
      const c = q.shift();
      if (!c) return;
      if (stopped.has(p)) return;
      // lower caps can be set while a plan runs, in .cache/caps.json; .cache/stop ends every lane after its current run
      if (existsSync(join(root, ".cache", "stop"))) { stopped.add(p); console.log(`STOP ${p}: asked to stop`); return; }
      const caps = { ...CAP, ...(existsSync(join(root, ".cache", "caps.json")) ? JSON.parse(readFileSync(join(root, ".cache", "caps.json"), "utf8")) : {}) };
      if (p === "deepseek" && (await deepseekBalance()) < 8) { stopped.add(p); console.log("STOP deepseek: account balance below 8 CNY"); return; }
      if (live.spent[p] + estimate(c, history) * 1.5 > Math.min(CAP[p], caps[p])) {
        stopped.add(p);
        console.log(`STOP ${p}: $${live.spent[p].toFixed(2)} spent, the next run could pass the $${CAP[p]} cap`);
        return;
      }
      const r = await runOne(c, live);
      history.push(r);
      n++;
      console.log(`[${n}/${total}] ${r.model.padEnd(18)} ${r.cond.padEnd(8)} ${r.town.padStart(4)} ${r.goal.padEnd(7)} #${r.rep}  ${r.tie ? r.tie.join("+").padEnd(20) : `(${r.stop})`.padEnd(20)} ${r.ok ? "MET " : "miss"}  ${r.queries} steps  $${r.cost.toFixed(3)}  ${r.seconds}s  | ${p} $${live.spent[p].toFixed(2)}`);
    }
  };
  await Promise.all([...byProvider].flatMap(([p, q]) => Array.from({ length: lanes[p] ?? 4 }, () => lane(p, q))));
  console.log(`done. Spent: ${Object.entries(spent).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(", ")}`);
}

if (process.argv[1].endsWith("experiment.ts")) await main();
