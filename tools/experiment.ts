// The matchmaker experiment, and the same test on the real ward: the same model, the same question, four ways of
// getting at the world.
//
//   text      the whole world written out, all at once
//   search    the same facts cut into passages, in Relate with a vector index and a full-text index; a search tool
//   graph     the world as a graph, served read-only by Relate's own MCP server (rules included, as Cypher)
//   rehearse  graph, plus a tool that plays it again on a throwaway copy with one change (at most 3 times)
//
// and, to tell the graph's share from the rehearsal's (12-10), the same rehearse tool without the graph:
//
//   text-rehearse    text, plus the rehearse tool
//   search-rehearse  search, plus the rehearse tool
//
// Every answer is played out and counts only if it works: in the town, the season with the agent's thread must make
// the wish come true; in the ward, the week with the agent's person kept away for a day must keep the patient clear.
//
//   node --env-file=.env tools/experiment.ts --plan pilot            run a plan (see PLANS), skipping runs already on disk
//   node --env-file=.env tools/experiment.ts --plan pilot --dry      list what would run and what it would cost
//   options: --lanes openai=8,anthropic=4,deepseek=8   --only <model>   --reps 1 (only that round of the plan)
//
// Each run is written to runs/<model>.jsonl the moment it ends. Runs stop after 15 minutes ("timeout": no answer,
// counted as a miss). Spending is tallied from token counts at list prices and capped per provider (CAP, and the
// lower caps in .cache/caps.json).
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { root, loadSeed, arg, flag, rules } from "./lib/town.ts";
import { meetsAny, CLASSIC, type Goal } from "./lib/goals.ts";
import { loadGoals } from "./lib/goalfile.ts";
import { SYSTEM, REHEARSE, goalMessage, townAsText, parseTie } from "./lib/brief.ts";
import { ask, cost, listCost, provider, KEY, type Tool, type Usage } from "./lib/models.ts";
import { season, changes } from "./lib/plays.ts";
import { openSearch } from "./lib/search.ts";
import { readWorld } from "../ward/read.ts";
import { DAYS } from "../engine/contacts.ts";
import { SYSTEM_WARD, REHEARSE_WARD, questionText, parseAway } from "./lib/wardbrief.ts";
import type { Question } from "./lib/wardgoals.ts";

// Hard ceilings per provider, in the tally's dollars since 12-01 (the tally counts every run in runs/ plus BEFORE).
// 12-09: what was on the books then plus what the ward chapter may spend (OpenAI 4.5, Anthropic 34); DeepSeek is
// stopped by its real balance instead (below 8 CNY). Lower caps can be set while a plan runs, in .cache/caps.json.
// 12-10: rehearsal without the graph may spend 9.5 more on Anthropic (82.55 on the books that morning); OpenAI stays
// at 63.0, which leaves 3.4 for it; DeepSeek is not run.
export const CAP: Record<string, number> = { openai: 63.0, anthropic: 92.0, deepseek: 40 };
// spent outside runs/: the three one-off checks of 12-01 and the first bench test (rounded up)
// plus the runs in flight when a runner was stopped by hand on 12-01 evening (not written down; estimated)
// plus the README's report card of 12-10 (npm run bench --cond all on the ward, Claude Haiku 5.5: $0.59 billed)
const BEFORE: Record<string, number> = { openai: 1.5, anthropic: 2.2, deepseek: 1.1 };
const LIMIT_MS = 15 * 60 * 1000;
const RELATE = process.env.RELATE_BIN ?? "relate";
const RUNS = join(root, "runs");

export type Cond = "text" | "search" | "graph" | "rehearse" | "text-rehearse" | "search-rehearse";
const rehearses = (c: Cond) => c.endsWith("rehearse");
// out: where the record goes (runs/<model>.jsonl unless given; npm run bench writes elsewhere)
export type Cell = { plan: string; model: string; cond: Cond; town: string; goal: Goal | Question; rep: number; out?: string };
const SOL = "gpt-6.2-sol", SONNET = "claude-sonnet-5-5", DEEPSEEK = "deepseek-flash", HAIKU = "claude-haiku-5-5", LUNA = "gpt-6-luna";
export const isWorld = (town: string) => town === "ward" || town === "school";
export const isPilot = (plan: string) => plan === "pilot" || plan.endsWith("-pilot") || /^(smoke|pilot-)/.test(plan);

// ---- the goals of a town: the generated ones, and for the 37-person town also the eight written by hand
function goalsOf(town: string, which: "generated" | "classic" | "pilot"): Goal[] {
  if (which === "classic") return CLASSIC.map((c) => ({ ...c, town, group: "classic", tier: 0, steps: 0, kind: c.id, where: "old town", solutions: 0, tried: 0, share: 0, example: ["", ""] }) as Goal);
  const gs = loadGoals(town);
  if (!gs.length) throw new Error(`no goals for town ${town}; run tools/goals.ts first`);
  return which === "pilot" ? gs.filter((g) => /-0[12]$/.test(g.id)) : gs;
}
// ---- the questions of the ward and the school (goals/ward.json, goals/school.json)
export function questionsOf(world: string): Question[] {
  const f = join(root, "goals", `${world}.json`);
  if (!existsSync(f)) throw new Error(`no questions for ${world}; run npm run ward -- --world ${world} --questions`);
  return JSON.parse(readFileSync(f, "utf8")).questions;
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
  // questions with the same index case run next to each other, so their prompts can be cached
  const addWard = (models: string[], conds: Cond[], world: string, reps: number[], pick = (q: Question[]) => q) => {
    const qs = pick(questionsOf(world)).sort((a, b) => a.index - b.index || a.id.localeCompare(b.id));
    for (const rep of reps) for (const goal of qs) for (const model of models) for (const cond of conds) out.push({ plan, model, cond, town: world, goal, rep });
  };
  const ALL4 = ["37", "326", "922", "2000"];
  const W4: Cond[] = ["text", "search", "graph", "rehearse"], W3: Cond[] = ["text", "graph", "rehearse"];
  // the questions where the obvious move fails first, so they are done if money runs out
  const hardFirst = (qs: Question[]) => [...qs.filter((q) => !q.naive), ...qs.filter((q) => q.naive)];
  switch (plan) {
    case "smoke": add([SOL], ["text", "search", "graph", "rehearse"], ["37"], "generated", 1, (g) => g.filter((x) => x.id === "t2-01")); break;
    case "smoke-others": add([SONNET, DEEPSEEK], ["search", "rehearse"], ["37"], "generated", 1, (g) => g.filter((x) => x.id === "t1-01")); break;
    case "pilot": add([SOL, SONNET, DEEPSEEK], ["text", "search", "graph", "rehearse"], ["37", "922"], "pilot", 1); break;
    case "sol-text-graph": add([SOL], ["text", "graph"], ALL4, "generated", 3); break;
    case "sol-search": add([SOL], ["search"], ALL4, "generated", 3); break;
    case "others-text-graph": add([SONNET, DEEPSEEK], ["text", "graph"], ["37", "922"], "generated", 3); break;
    case "rehearse": add([SOL, SONNET, DEEPSEEK], ["rehearse"], ["37", "922"], "generated", 3, hardest2); break;
    case "classic": add([SOL], ["text", "graph"], ["37"], "classic", 3); break;
    // ---- 12-09: the ward and the school
    case "ward-pilot": {
      const two = (q: Question[]) => q.filter((x) => x.id === "w2a-01" || x.id === "w3b-01");
      addWard([HAIKU], W4, "ward", [1], two);
      addWard([DEEPSEEK, LUNA], W3, "ward", [1], two);
      addWard([HAIKU], W4, "school", [1], (q) => q.filter((x) => x.id === "s2a-01" || x.id === "s3b-01"));
      break;
    }
    case "ward-haiku": addWard([HAIKU], W4, "ward", [1, 2, 3]); break;
    case "school-haiku": addWard([HAIKU], W4, "school", [1, 2, 3]); break;
    // the same tries in two parts, so the made-up towns can run between them if money is short (12-09)
    case "school-haiku-12": addWard([HAIKU], W4, "school", [1, 2]); break;
    case "school-haiku-3": addWard([HAIKU], W4, "school", [3]); break;
    case "ward-flash": addWard([DEEPSEEK], W3, "ward", [1], hardFirst); break;
    case "ward-luna": addWard([LUNA], W3, "ward", [1], hardFirst); break;
    case "ward-flash-2": addWard([DEEPSEEK], W3, "ward", [2], hardFirst); break;
    case "ward-luna-2": addWard([LUNA], W3, "ward", [2], hardFirst); break;
    // a third try each while the money lasts, so every model has the same three tries per question as Haiku
    case "ward-flash-3": addWard([DEEPSEEK], W3, "ward", [3], hardFirst); break;
    case "ward-luna-3": addWard([LUNA], W3, "ward", [3], hardFirst); break;
    case "town-haiku": add([HAIKU], ["text", "graph", "rehearse"], ["37", "922"], "generated", 3); break;
    // ---- 12-10: the rehearse tool without the graph
    case "alone-pilot": {
      addWard([HAIKU], ["text-rehearse", "search-rehearse"], "ward", [1], (q) => q.filter((x) => x.id === "w2a-01" || x.id === "w3b-01"));
      addWard([LUNA], ["text-rehearse"], "ward", [1], (q) => q.filter((x) => x.id === "w2a-01" || x.id === "w3b-01"));
      addWard([HAIKU], ["search-rehearse"], "school", [1], (q) => q.filter((x) => x.id === "s2a-01" || x.id === "s3b-01"));
      add([HAIKU, SOL], ["text-rehearse"], ["37", "922"], "generated", 1, (g) => g.filter((x) => x.id === "t3-01"));
      break;
    }
    case "ward-alone-haiku": addWard([HAIKU], ["text-rehearse", "search-rehearse"], "ward", [1, 2, 3], hardFirst); break;
    case "ward-alone-luna": addWard([LUNA], ["text-rehearse"], "ward", [1, 2, 3], hardFirst); break;
    case "school-alone-haiku": addWard([HAIKU], ["search-rehearse"], "school", [1, 2, 3], hardFirst); break;
    // the school's week is 153k tokens as text, so this is the dearest cell: run last, one whole round of questions at a time
    case "school-alone-haiku-text": addWard([HAIKU], ["text-rehearse"], "school", [1, 2, 3], hardFirst); break;
    case "town-alone-haiku": add([HAIKU], ["text-rehearse"], ["37", "922"], "generated", 3, hardest2); break;
    // the wishes 5 or 6 causes away only, two tries each: a try on the 922-person town costs about $0.25 and
    // the account has room for 16
    case "town-alone-sol": add([SOL], ["text-rehearse"], ["37", "922"], "generated", 2, (g) => g.filter((x) => x.tier === 3)); break;
    case "fill":
    case "haiku-fill": {
      // cells where the answers split: bring them to 10 tries (12-01), or Claude Haiku 5.5's to 5 (12-09)
      const haiku = plan === "haiku-fill";
      const done = loadRuns().filter((r) => !isPilot(r.plan) && r.stop !== "budget" && (haiku ? r.model === HAIKU : r.model !== HAIKU));
      const by = new Map<string, any[]>();
      for (const r of done) { const k = `${r.model}|${r.cond}|${r.town}|${r.goal}`; by.set(k, [...(by.get(k) ?? []), r]); }
      for (const [k, rs] of by) {
        const ok = rs.filter((r) => r.ok).length;
        if (ok === 0 || ok === rs.length) continue;
        const [model, cond, town, goalId] = k.split("|");
        const goal = isWorld(town) ? questionsOf(town).find((q) => q.id === goalId)! : [...goalsOf(town, "generated"), ...(town === "37" ? goalsOf(town, "classic") : [])].find((g) => g.id === goalId)!;
        const have = new Set(rs.map((r) => r.rep));
        for (let rep = 1; rep <= (haiku ? 5 : 10); rep++) if (!have.has(rep)) out.push({ plan: rs[0].plan, model, cond: cond as Cond, town, goal, rep });
      }
      // money may run out before every split cell is filled: one more try for each cell first, smaller worlds first
      const size = (t: string) => (isWorld(t) ? (t === "ward" ? 75 : 327) : Number(t));
      out.sort((a, b) => a.rep - b.rep || size(a.town) - size(b.town));
      break;
    }
    default: throw new Error(`unknown plan ${plan}`);
  }
  return out;
}

// ---- the record of every run so far
// A try that failed on the provider's side ("error": a server error, not an answer) is run again; its record stays
// in runs/ (its tokens were paid for) but once the try has been run again only the new record counts.
export function loadRuns(opts: { all?: boolean } = {}): any[] {
  if (!existsSync(RUNS)) return [];
  const rs = readdirSync(RUNS).filter((f) => f.endsWith(".jsonl"))
    .flatMap((f) => readFileSync(join(RUNS, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  return opts.all ? rs : current(rs);
}
export function current(rs: any[]) {
  const again = new Set(rs.filter((r) => r.stop !== "error").map((r) => r.id));
  return rs.filter((r) => r.stop !== "error" || !again.has(r.id));
}
const keyOf = (c: { plan: string; model: string; cond: string; town: string; goal: string | Goal | Question; rep: number }) =>
  `${isPilot(c.plan) ? c.plan : "main"}|${c.model}|${c.cond}|${c.town}|${typeof c.goal === "string" ? c.goal : c.goal.id}|${c.rep}`;

// ---- the tools for each condition
// board: a town's name ("bench:<seed>:<streets>" too), or "ward-<index case>" / "school-<index case>"
const boardOf = (board: string) => {
  const f = join(root, ".cache", "boards", `${board.replace(/[^a-z0-9-]/gi, "_")}.rl`);
  if (!existsSync(f)) {
    mkdirSync(join(root, ".cache", "boards"), { recursive: true });
    const m = board.match(/^(ward|school)-(\d+)$/);
    if (m) execFileSync(process.execPath, [join(root, "tools", "ward.ts"), "--world", m[1], "--index", m[2], "--board", f], { stdio: "ignore" });
    else execFileSync(process.execPath, [join(root, "tools", "season.ts"), "--town", board, "--days", "0", "--save", f], { stdio: "ignore" });
  }
  return f;
};
let capChars = 30000;
const clip = (s: string) => (s.length > capChars ? `${s.slice(0, capChars)}\n[cut at ${capChars} characters of ${s.length}; ask for less, e.g. with LIMIT]` : s);

async function withMcp<T>(board: string, f: (tools: Tool[], call: (n: string, i: any) => Promise<string>) => Promise<T>, chars = 30000) {
  const transport = new StdioClientTransport({ command: RELATE, args: ["serve", "--database", ":memory:", "--load", boardOf(board), "--read-only", "--mcp", "stdio"], stderr: "ignore" });
  const mcp = new Client({ name: "red-thread-matchmaker", version: "2.0.0" });
  await mcp.connect(transport);
  try {
    const listed = await mcp.listTools();
    const tools: Tool[] = listed.tools.filter((t) => t.name !== "write_cypher")
      .map((t) => ({ name: t.name, description: t.description ?? "", schema: t.inputSchema as Record<string, unknown> }));
    const call = async (name: string, input: any) => {
      const r = await mcp.callTool({ name, arguments: input ?? {} }, undefined, { timeout: 120000 });
      const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
      const cut = (s: string) => (s.length > chars ? `${s.slice(0, chars)}\n[cut at ${chars} characters of ${s.length}; ask for less, e.g. with LIMIT]` : s);
      if (r.isError) throw new Error(cut(text));
      return cut(text);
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
const SEARCH_TOOL_WARD: Tool = {
  name: "search", description: "Search the passages (each person's contacts on each day, hour by hour with seconds; the rule; who turned positive when). Returns up to k passages that best match the query by meaning or by keyword.",
  schema: { type: "object", properties: { query: { type: "string" }, k: { type: "integer", description: "how many passages, 1-20 (default 8)" } }, required: ["query"] },
};
const REHEARSE_TOOL: Tool = {
  name: "rehearse", description: "Play the whole season on a throwaway copy of the town with a red thread tied between two people on day 1, and list what happens differently from a season with no thread. At most 3 rehearsals.",
  schema: { type: "object", properties: { a: { type: "string", description: "person id" }, b: { type: "string", description: "person id" } }, required: ["a", "b"] },
};
const REHEARSE_TOOL_WARD: Tool = {
  name: "rehearse", description: "Play the week again on a throwaway copy with one person kept away for one whole day (all their contacts that day never happen). Says whether the person to keep clear stays clear, and how many people turn positive. At most 3 rehearsals.",
  schema: { type: "object", properties: { person: { type: "integer", description: "person id" }, day: { type: "string", enum: DAYS } }, required: ["person", "day"] },
};

// ---- one week of the ward or the school played again in Relate with one person away, in a child process
// (a week of the school takes seconds and would hold up the other lanes); the same move always gives the same week
const wardPlays = new Map<string, Promise<{ before: number; after: number; cases: [number, number][] }>>();
let playing = 0;
const waiting: (() => void)[] = [];
export function playAway(world: string, index: number, away: { person: number; day: number }) {
  const key = `${world}-${index}-${away.person}-${DAYS[away.day]}`;
  const file = join(root, ".cache", "ward-plays", `${key}.json`);
  if (existsSync(file)) return Promise.resolve(JSON.parse(readFileSync(file, "utf8")));
  if (wardPlays.has(key)) return wardPlays.get(key)!;
  const p = new Promise<any>((ok, fail) => {
    const go = () => {
      playing++;
      execFile(process.execPath, [join(root, "tools", "ward.ts"), "--world", world, "--index", String(index), "--away", `${away.person}:${DAYS[away.day]}`, "--json"], { maxBuffer: 1 << 24 }, (err, out) => {
        playing--;
        waiting.shift()?.();
        if (err) return fail(err);
        const j = JSON.parse(out);
        const r = { before: j.before, after: j.after, cases: j.cases };
        mkdirSync(join(root, ".cache", "ward-plays"), { recursive: true });
        // written whole, then moved into place, so another runner never reads half a file
        writeFileSync(`${file}.${process.pid}`, JSON.stringify(r));
        try { renameSync(`${file}.${process.pid}`, file); } catch { /* another runner put the same week there first */ }
        ok(r);
      });
    };
    playing < 6 ? go() : waiting.push(go);
  });
  wardPlays.set(key, p);
  return p;
}

// ---- the spending tally
const spent: Record<string, number> = { ...BEFORE };
function tallyFromDisk() {
  for (const k of Object.keys(spent)) spent[k] = BEFORE[k];
  for (const r of loadRuns({ all: true })) spent[provider(r.model)] += r.cost;
}
const capsNow = () => ({ ...CAP, ...(existsSync(join(root, ".cache", "caps.json")) ? JSON.parse(readFileSync(join(root, ".cache", "caps.json"), "utf8")) : {}) }) as Record<string, number>;
const capOf = (p: string) => Math.min(CAP[p], capsNow()[p] ?? Infinity);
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
  if (isWorld(c.town)) return provider(c.model) === "deepseek" ? 0.1 : c.town === "school" && c.cond.startsWith("text") ? 0.15 : 0.05;
  const towns = pool.filter((r) => !isWorld(r.town));
  if (towns.length) {
    const near = [...new Set(towns.map((r) => r.town))].sort((a, b) => Math.abs(loadSeed(a).people.length - loadSeed(c.town).people.length) - Math.abs(loadSeed(b).people.length - loadSeed(c.town).people.length))[0];
    const rs = towns.filter((r) => r.town === near);
    const m = rs.reduce((s, r) => s + r.cost, 0) / rs.length;
    return c.cond === "text" ? m * chars(c.town) / chars(near) : m * Math.max(1, Math.log10(loadSeed(c.town).people.length) / Math.log10(loadSeed(near).people.length));
  }
  return provider(c.model) === "deepseek" ? 0.3 : c.model === HAIKU || c.model === LUNA ? 0.1 : 1.5;
}

// ---- one run
const ruleMarks = rules.map((r) => [r.file, r.about.slice(0, 40)] as [string, string]);
const searches = new Map<string, ReturnType<typeof openSearch>>();
export async function runOne(c: Cell, live: { spent: Record<string, number> }) {
  if (isWorld(c.town)) return runWard(c, live);
  const goal = c.goal as Goal;
  const seed = loadSeed(c.town);
  const ids = new Set<string>(seed.people.map((p: any) => p.id));
  const known = new Set<string>([...ids, ...seed.households.map((h: any) => h.id)]);
  const seen = (text: string) => [...new Set((text.match(/[a-z][a-z0-9_]*/g) ?? []).filter((w) => known.has(w) && (w.length > 2 || text.includes(`"${w}"`) || text.includes(`(${w})`) || text.includes(`${w}:`))))];
  // a rule counts as read when its file name or the start of its description comes back
  const rulesIn = (text: string) => {
    const t = text.replace(/\\"/g, '"');
    return ruleMarks.filter(([file, about]) => t.includes(file) || t.includes(about)).map(([file]) => file);
  };
  const tries: [string, string][] = [];
  // the rehearse tool, the same whichever way it comes with
  const rehearse = async (input: any) => {
    if (tries.length >= 3) throw new Error("no rehearsals left; give your answer");
    const a = String(input?.a ?? ""), b = String(input?.b ?? "");
    if (!ids.has(a) || !ids.has(b) || a === b) throw new Error("a and b must be two different person ids");
    tries.push([a, b]);
    const ch = await changes(c.town, [a, b]);
    const lines = (es: any[]) => es.slice(0, 80).map((e) => `day ${e.day}: ${e.text}`).join("\n") + (es.length > 80 ? `\n(${es.length - 80} more)` : "");
    return `Rehearsal ${tries.length} of 3, thread between ${a} and ${b}.\nWhat happens that would not have happened:\n${lines(ch.fresh) || "(nothing)"}\n\nWhat no longer happens:\n${lines(ch.gone) || "(nothing)"}`;
  };
  const withNote = (system: string) => (rehearses(c.cond) ? `${system}\n\n${REHEARSE}` : system);
  return session(c, live, (text) => ({ seen: seen(text), rules: rulesIn(text) }), async (s) => {
    const goalText = goalMessage(goal.ask);
    if (c.cond === "text") return ask(c.model, SYSTEM.text(townAsText(seed)), goalText, [], null, s.opts);
    if (c.cond === "text-rehearse") return ask(c.model, withNote(SYSTEM.text(townAsText(seed))), goalText, [REHEARSE_TOOL], s.logged((_n, i) => rehearse(i)), s.opts);
    if (c.cond === "search" || c.cond === "search-rehearse") {
      if (!searches.has(c.town)) searches.set(c.town, openSearch(c.town));
      const search = await searches.get(c.town)!;
      const call = s.logged(async (name, i) => {
        if (name === "rehearse") return rehearse(i);
        const rs = await search(String(i?.query ?? ""), i?.k);
        return rs.map((r) => `[${r.id}] ${r.text}`).join("\n") || "(nothing found)";
      });
      return ask(c.model, withNote(SYSTEM.search), goalText, rehearses(c.cond) ? [SEARCH_TOOL, REHEARSE_TOOL] : [SEARCH_TOOL], call, s.opts);
    }
    return withMcp(c.town, async (tools, mcpCall) => {
      const all = c.cond === "rehearse" ? [...tools, REHEARSE_TOOL] : tools;
      const call = s.logged((name, input) => (name === "rehearse" ? rehearse(input) : mcpCall(name, input)));
      return ask(c.model, c.cond === "rehearse" ? SYSTEM.rehearse : SYSTEM.graph, goalText, all, call, s.opts);
    });
  }, async (ans) => {
    const tie = ans ? parseTie(ans.text, ids) : null;
    let ok = false;
    if (tie) ok = meetsAny(goal, await season(c.town, tie));
    return { people: seed.people.length, group: goal.group, tier: goal.tier, goalSteps: goal.steps, tie, ok, tries };
  });
}

// The ward and the school: the agent names one person and one day; the week is played again in Relate without that
// person's contacts that day, and the answer counts if the patient (or student) never turns positive.
async function runWard(c: Cell, live: { spent: Record<string, number> }) {
  const q = c.goal as Question;
  const w = readWorld(c.town);
  const ids = new Set(w.people.map((p) => p.id));
  // people whose ids come back in a tool's answer, leaving out numbers that are hours, seconds or counts
  const seen = (text: string) => {
    const t = text.replace(/"[A-Za-z_]*(?:sec|time|hour|expo|total|sum|dur|count|cnt|len|step|^t)[A-Za-z_]*"\s*:\s*-?\d+/gi, "")
      .replace(/"t"\s*:\s*\d+|"positive_t"\s*:\s*\d+|\bt\s*=\s*\d+|\b\d+\s*s\b|\d\d:\d\d/g, "");
    return [...new Set((t.match(/\b\d{1,4}\b/g) ?? []).map(Number).filter((n) => ids.has(n)))];
  };
  const tries: string[] = [];
  const name = (d: number) => DAYS[d];
  // the rehearse tool, the same whichever way it comes with
  const rehearse = async (input: any) => {
    if (tries.length >= 3) throw new Error("no rehearsals left; give your answer");
    const person = Number(input?.person), day = DAYS.indexOf(String(input?.day ?? "").slice(0, 3));
    if (!ids.has(person) || day < 0) throw new Error("person must be a person id and day one of Mon, Tue, Wed, Thu, Fri");
    if (person === q.index || person === q.target) throw new Error("not allowed: pick someone other than the index case and the person to keep clear");
    tries.push(`${person} ${name(day)}`);
    const r = await playAway(c.town, q.index, { person, day });
    const now = r.cases.find(([id]: [number, number]) => id === q.target);
    return `Rehearsal ${tries.length} of 3: with ${person} kept away on ${name(day)}, ${q.target} ${now ? `still turns positive, at t=${now[1]}` : "stays clear all week"}. ${r.after} people positive by the end (${r.before} as it happened).`;
  };
  const withNote = (system: string) => (rehearses(c.cond) ? `${system}\n\n${REHEARSE_WARD(w)}` : system);
  return session(c, live, (text) => ({ seen: seen(text), rules: /CONTACT \{t: \$t\}|spread/.test(text) ? ["spread"] : [] }), async (s) => {
    if (c.cond === "text") return ask(c.model, SYSTEM_WARD.text(w), questionText(w, q, true), [], null, s.opts);
    if (c.cond === "text-rehearse") return ask(c.model, withNote(SYSTEM_WARD.text(w)), questionText(w, q, true), [REHEARSE_TOOL_WARD], s.logged((_n, i) => rehearse(i)), s.opts);
    if (c.cond === "search" || c.cond === "search-rehearse") {
      const key = `${c.town}:${q.index}`;
      if (!searches.has(key)) searches.set(key, openSearch(key));
      const search = await searches.get(key)!;
      const call = s.logged(async (tool, i) => {
        if (tool === "rehearse") return rehearse(i);
        const rs = await search(String(i?.query ?? ""), i?.k);
        return rs.map((r) => `[${r.id}] ${r.text}`).join("\n") || "(nothing found)";
      });
      return ask(c.model, withNote(SYSTEM_WARD.search(w)), questionText(w, q, false), rehearses(c.cond) ? [SEARCH_TOOL_WARD, REHEARSE_TOOL_WARD] : [SEARCH_TOOL_WARD], call, s.opts);
    }
    return withMcp(`${c.town}-${q.index}`, async (tools, mcpCall) => {
      const all = c.cond === "rehearse" ? [...tools, REHEARSE_TOOL_WARD] : tools;
      const call = s.logged((tool, input) => (tool === "rehearse" ? rehearse(input) : mcpCall(tool, input)));
      return ask(c.model, c.cond === "rehearse" ? SYSTEM_WARD.rehearse(w) : SYSTEM_WARD.graph(w), questionText(w, q, false), all, call, s.opts);
    }, 12000);
  }, async (ans) => {
    const away = ans ? parseAway(ans.text, ids) : null;
    let ok = false, illegal = false;
    if (away) {
      illegal = away.person === q.index || away.person === q.target;
      if (!illegal) ok = !(await playAway(c.town, q.index, away)).cases.some(([id]: [number, number]) => id === q.target);
    }
    return {
      world: c.town, people: w.people.length, group: "ward", tier: q.tier, goalSteps: q.step, naive: q.naive, index: q.index, target: q.target,
      away: away ? `${away.person} ${name(away.day)}` : null, illegal: illegal || undefined, tie: null, ok, tries,
    };
  });
}

// What every run shares: the clock, the tally, the step log, and the record written the moment it ends.
type Session = { opts: { signal: AbortSignal; onUsage: (d: Usage) => void }; logged: (call: (n: string, i: any) => Promise<string>) => (n: string, i: any) => Promise<string> };
async function session(c: Cell, live: { spent: Record<string, number> }, look: (text: string) => { seen: any[]; rules: string[] }, go: (s: Session) => Promise<any>, judge: (ans: any) => Promise<Record<string, any>>) {
  const p = provider(c.model);
  const steps: any[] = [];
  const usage: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), LIMIT_MS);
  const t0 = Date.now();
  // cost: what was billed. alone: what this try would cost run on its own, the same whichever order the tries ran in:
  // a prompt that the first request found already cached (sent by an earlier try) is priced as if sent fresh (written
  // to the cache, for Anthropic); later requests reuse what this try itself sent, as billed. list: no cache at all.
  let running = 0, list = 0, alone = 0, first = true;
  const cap = capOf(p);
  const onUsage = (d: Usage) => {
    for (const k of Object.keys(usage) as (keyof Usage)[]) usage[k] += d[k];
    const add = cost(c.model, d);
    running += add;
    list += listCost(c.model, d);
    alone += first && d.cached ? cost(c.model, { ...d, cached: 0, cacheWrite: p === "anthropic" ? d.cached + d.cacheWrite : 0 }) : add;
    first = false;
    live.spent[p] += add;
    if (live.spent[p] > cap) ac.abort();
  };
  const logged = (call: (n: string, i: any) => Promise<string>) => async (name: string, input: any) => {
    const s0 = Date.now();
    const step: any = { tool: name, input: input?.statement ?? input?.query ?? input ?? null };
    try {
      const out = await call(name, input);
      Object.assign(step, { ms: Date.now() - s0, chars: out.length, ...look(out) });
      steps.push(step);
      return out;
    } catch (e: any) {
      Object.assign(step, { ms: Date.now() - s0, error: String(e?.message ?? e).slice(0, 300) });
      steps.push(step);
      throw e;
    }
  };
  let ans: any, stop = "", error: string | undefined;
  try {
    ans = await go({ opts: { signal: ac.signal, onUsage }, logged });
    stop = ans.stop;
    // a provider whose stream simply ends when the run is stopped still counts as stopped
    if (ac.signal.aborted) { stop = live.spent[p] > cap ? "budget" : "timeout"; ans = null; }
  } catch (e: any) {
    if (ac.signal.aborted) stop = live.spent[p] > cap ? "budget" : "timeout";
    else { stop = "error"; error = String(e?.message ?? e).slice(0, 500); }
  }
  clearTimeout(timer);
  const seconds = Math.round((Date.now() - t0) / 1000);
  const verdict = await judge(ans);
  const rec: Record<string, any> = {
    id: `${keyOf(c)}`, plan: c.plan, date: new Date().toISOString(), model: c.model, provider: p, effort: "high", cond: c.cond,
    town: c.town, goal: c.goal.id, rep: c.rep, ...verdict, stop, error, steps, queries: steps.length,
    usage, cost: Number(running.toFixed(5)), alone: Number(alone.toFixed(5)), list: Number(list.toFixed(5)), seconds, turns: ans?.turns ?? null, waits: ans?.waits ?? 0,
    answer: ans?.text ? ans.text.slice(-1200) : null,
  };
  mkdirSync(RUNS, { recursive: true });
  appendFileSync(c.out ?? join(RUNS, `${c.model}.jsonl`), JSON.stringify(rec) + "\n");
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

// Get ready what the runs share before they start: boards, search stores, the untouched seasons.
export async function warmUp(todo: Cell[]) {
  for (const c of todo) {
    if (isWorld(c.town)) {
      const q = c.goal as Question;
      if (c.cond === "graph" || c.cond === "rehearse") boardOf(`${c.town}-${q.index}`);
      if (c.cond.startsWith("search") && !searches.has(`${c.town}:${q.index}`)) searches.set(`${c.town}:${q.index}`, openSearch(`${c.town}:${q.index}`));
    }
  }
  await Promise.all(searches.values());
  for (const town of new Set(todo.filter((c) => !isWorld(c.town)).map((c) => c.town))) {
    if (todo.some((c) => c.town === town && (c.cond === "graph" || c.cond === "rehearse"))) boardOf(town);
    if (todo.some((c) => c.town === town && c.cond.startsWith("search"))) {
      if (!searches.has(town)) searches.set(town, openSearch(town));
      await searches.get(town);
    }
    if (todo.some((c) => c.town === town && rehearses(c.cond))) await season(town, null);
  }
}

// ---- run a plan: lanes per provider, resume, stop at the cap
async function main() {
  const plan = arg("plan", "pilot");
  const lanes = Object.fromEntries(arg("lanes", "openai=8,anthropic=4,deepseek=8").split(",").map((x) => x.split("=")).map(([k, v]) => [k, Number(v)]));
  const only = arg("only", "");
  // --reps 1 or --reps 1,2: only those rounds of the plan (a dear plan can then go one whole round at a time)
  const reps = arg("reps", "") ? arg("reps", "").split(",").map(Number) : null;
  const history = loadRuns();
  const done = new Set(history.filter((r) => r.stop !== "error").map((r) => r.id));
  let todo = plan.split(",").flatMap((p) => cells(p)).filter((c) => !done.has(keyOf(c)) && (!only || c.model === only) && (!reps || reps.includes(c.rep)));
  tallyFromDisk();
  const est: Record<string, number> = {};
  for (const c of todo) est[c.model] = (est[c.model] ?? 0) + estimate(c, history);
  console.log(`${plan}: ${todo.length} runs to go. Spent so far: ${Object.entries(spent).map(([k, v]) => `${k} $${v.toFixed(2)}/${capOf(k)}`).join(", ")}`);
  console.log(`  estimated: ${Object.entries(est).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(", ")}`);
  if (flag("dry")) {
    const by = new Map<string, { n: number; usd: number }>();
    for (const c of todo) { const k = `${c.model} ${c.town} ${c.cond}`; const v = by.get(k) ?? { n: 0, usd: 0 }; v.n++; v.usd += estimate(c, history); by.set(k, v); }
    for (const [k, v] of [...by].sort()) console.log(`  ${k.padEnd(40)} ${String(v.n).padStart(4)} runs  ~$${v.usd.toFixed(2)}`);
    return;
  }
  for (const m of new Set(todo.map((c) => c.model))) if (!process.env[KEY[provider(m)]]) { console.error(`${m} needs ${KEY[provider(m)]}`); process.exit(1); }
  await warmUp(todo);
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
      // .cache/stop ends every lane after its current run
      if (existsSync(join(root, ".cache", "stop"))) { stopped.add(p); console.log(`STOP ${p}: asked to stop`); return; }
      if (p === "deepseek" && (await deepseekBalance()) < 8) { stopped.add(p); console.log("STOP deepseek: account balance below 8 CNY"); return; }
      if (live.spent[p] + estimate(c, history) * 1.5 > capOf(p)) {
        stopped.add(p);
        console.log(`STOP ${p}: $${live.spent[p].toFixed(2)} spent, the next run could pass the $${capOf(p)} cap`);
        return;
      }
      const r = await runOne(c, live);
      history.push(r);
      n++;
      const said = r.tie ? r.tie.join("+") : r.away ?? `(${r.stop})`;
      console.log(`[${n}/${total}] ${r.model.padEnd(18)} ${r.cond.padEnd(8)} ${r.town.padStart(6)} ${r.goal.padEnd(7)} #${r.rep}  ${String(said).padEnd(20)} ${r.ok ? "MET " : "miss"}  ${r.queries} steps  $${r.cost.toFixed(3)} (alone $${r.alone.toFixed(3)})  ${r.seconds}s  | ${p} $${live.spent[p].toFixed(2)}`);
    }
  };
  await Promise.all([...byProvider].flatMap(([p, q]) => Array.from({ length: lanes[p] ?? 4 }, () => lane(p, q))));
  console.log(`done. Spent: ${Object.entries(spent).map(([k, v]) => `${k} $${v.toFixed(2)}`).join(", ")}`);
}

if (process.argv[1].endsWith("experiment.ts")) await main();
