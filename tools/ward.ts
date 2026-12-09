// The ward, from the real contacts: play a week, keep someone away for a day, change the rule, save the graph.
//
//   npm run ward                                   the ward, a week from the index case 1377 (a patient)
//   npm run ward -- --index 1193                   another index case
//   npm run ward -- --away 1148:Tue                keep 1148 away on Tuesday and play the week again
//   npm run ward -- --seconds 600 --delay 12       the same, with a different rule
//   npm run ward -- --trace 1702                   how it reached 1702, pulled back to the index case in Relate
//   npm run ward -- --world school --index 171     the school instead
//   npm run ward -- --save ward.rl                 write the ward and its week to one Relate file
//   npm run ward -- --questions                    make the questions (goals/ward.json); they are fixed once made
//   npm run ward -- --check                        play every index case in Relate and in plain TypeScript, compare
//   add --json for a machine-readable answer
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readWorld, spreadRule, WORLDS } from "../ward/read.ts";
import { DAYS, clock, ROLE_NAMES, type World } from "../engine/contacts.ts";
import { spread, RULE, type Params, type Week, type Away } from "../engine/spread.ts";
import { buildWorld, playWeek, TRACE_CASE } from "../engine/ward.ts";
import { openGraph, root, arg, flag } from "./lib/town.ts";
import { makePool, drawQuestions } from "./lib/wardgoals.ts";

export const DEFAULT_INDEX: Record<string, number> = { ward: 1377, school: 171 };
const roleName = (w: World, id: number) => { const r = w.people.find((p) => p.id === id)?.role ?? "?"; return w.name === "ward" ? ROLE_NAMES[r] ?? r : `class ${r}`; };

export function parseAway(s: string): Away {
  const m = s.match(/^(\d+)[:\s]+(Mon|Tue|Wed|Thu|Fri)$/i);
  if (!m) throw new Error(`--away wants <person>:<Mon|Tue|Wed|Thu|Fri>, like 1148:Tue`);
  return { person: Number(m[1]), day: DAYS.findIndex((d) => d.toLowerCase() === m[2].toLowerCase()) };
}

// A Relate store with the world and one played week. board: leave out who passed it to whom (what an agent is given)
// The store is written by a child process and then copied compactly with the Relate CLI (a store keeps room from
// every write, and this process could not copy it while holding it open).
export function saveStore(w: World, file: string, index: number, rule: Params = RULE, opts: { board?: boolean } = {}) {
  mkdirSync(join(root, ".cache", "build"), { recursive: true });
  const tmp = join(root, ".cache", "build", `${w.name}-${index}-${process.pid}-${Date.now()}.rl`);
  const out = execFileSync(process.execPath, [join(root, "tools", "ward.ts"), "--world", w.name, "--index", String(index), "--seconds", String(rule.seconds), "--delay", String(rule.delay), "--build", tmp, ...(opts.board ? ["--no-sources"] : [])], { encoding: "utf8" });
  if (existsSync(file)) rmSync(file);
  try { execFileSync(process.env.RELATE_BIN ?? "relate", ["clone", tmp, file], { stdio: "ignore", env: { ...process.env, RELATE_TELEMETRY: "0", DO_NOT_TRACK: "1" } }); }
  catch { writeFileSync(file, readFileSync(tmp)); }
  rmSync(tmp, { force: true });
  return JSON.parse(out) as { positive: number };
}

async function buildStore(w: World, file: string, index: number, rule: Params, noSources: boolean) {
  const { g, close } = await openGraph("native", file);
  const text = spreadRule();
  buildWorld(g, w, text, rule);
  const week = playWeek(g, w, text, index, rule);
  if (noSources) g.run("MATCH ()-[r:CAUGHT_FROM]->() DELETE r");
  close();
  console.log(JSON.stringify({ positive: week.cases.length }));
}

function printWeek(w: World, week: Week) {
  let last = -1;
  for (const c of week.cases) {
    const when = c.t === last ? "         " : clock(w, c.t);
    console.log(`${when}  ${String(c.id).padEnd(5)} ${roleName(w, c.id).padEnd(22)} ${c.from === null ? "index case" : `from ${c.from}, ${c.seconds} s together that hour (step ${c.step})`}`);
    last = c.t;
  }
}

async function main() {
  const name = arg("world", "ward");
  if (!WORLDS[name]) { console.error(`--world is ward or school`); process.exit(2); }
  const w = readWorld(name);
  const rule: Params = { seconds: Number(arg("seconds", String(RULE.seconds))), delay: Number(arg("delay", String(RULE.delay))) };
  const index = Number(arg("index", String(DEFAULT_INDEX[name])));
  const ids = new Set(w.people.map((p) => p.id));
  if (!ids.has(index)) { console.error(`no person ${index} in the ${name}`); process.exit(2); }

  if (flag("questions")) return makeQuestionFile(w, rule);
  if (flag("check")) return check(w, rule);
  if (arg("build", "")) return buildStore(w, arg("build", ""), index, rule, flag("no-sources"));

  const save = arg("save", "");
  const board = arg("board", "");
  if (save || board) {
    const week = saveStore(w, save || board, index, rule, { board: !!board });
    console.log(`${save || board}: ${w.people.length} people, ${w.contacts.length} hourly contacts, a week from ${index} with ${week.positive} positive${board ? " (board: who passed it to whom left out)" : ""}`);
    return;
  }

  // everything else is played in Relate
  const { g } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, w, text, rule);
  const t0 = performance.now();
  const week = playWeek(g, w, text, index, rule);
  const ms = performance.now() - t0;
  const awayArg = arg("away", "");
  const away = awayArg ? parseAway(awayArg) : null;
  if (away && (!ids.has(away.person) || away.person === index)) { console.error(`--away needs someone other than the index case`); process.exit(2); }

  const trace = arg("trace", "");
  if (trace) {
    const rows = g.run(TRACE_CASE, { id: Number(trace) });
    if (flag("json")) { console.log(JSON.stringify(rows[0] ?? null)); return; }
    if (!rows.length) { console.log(`${trace} does not turn positive in this week`); return; }
    const r = rows[0];
    console.log(`How it reached ${trace}, pulled back to the index case:`);
    for (let i = r.chain.length - 1; i >= 0; i--) console.log(`  ${String(r.chain[i]).padEnd(5)} ${roleName(w, r.chain[i]).padEnd(22)} ${i < r.chain.length - 1 ? `caught it ${clock(w, r.hours[i])} from ${r.chain[i + 1]}, ${r.seconds[i]} s together that hour` : "index case"}`);
    return;
  }

  if (!away) {
    if (flag("json")) { console.log(JSON.stringify({ world: name, index, rule, positive: week.cases })); return; }
    console.log(`The ${name}: ${w.people.length} people, ${w.contacts.length} hourly contacts. Index case ${index} (${roleName(w, index)}), from ${clock(w, 0)}.`);
    console.log(`Rule: ${rule.seconds} s of contact within a clock hour with someone who can pass it on; they can from ${rule.delay} h after turning positive.\n`);
    printWeek(w, week);
    console.log(`\n${week.cases.length} of ${w.people.length} positive by the end, played in Relate in ${(ms / 1000).toFixed(2)} s.`);
    return;
  }
  const again = playWeek(g, w, text, index, rule, away);
  const kept = week.cases.filter((c) => !again.byId.has(c.id));
  const later = again.cases.filter((c) => week.byId.has(c.id) && week.byId.get(c.id)!.t !== c.t);
  if (flag("json")) {
    const target = Number(arg("target", "0"));
    console.log(JSON.stringify({ world: name, index, rule, away: { person: away.person, day: DAYS[away.day] }, before: week.cases.length, after: again.cases.length, kept: kept.map((c) => c.id), later: later.map((c) => c.id), ...(target ? { target, clear: !again.byId.has(target), caught: again.byId.get(target)?.t ?? null } : {}), cases: again.cases.map((c) => [c.id, c.t]) }));
    return;
  }
  console.log(`Index case ${index}. Keep ${away.person} (${roleName(w, away.person)}) away on ${DAYS[away.day]}, and the week plays again:\n`);
  console.log(`${week.cases.length} positive as it happened, ${again.cases.length} now.`);
  if (kept.length) console.log(`No longer positive: ${kept.map((c) => `${c.id} (${roleName(w, c.id)})`).join(", ")}`);
  if (later.length) console.log(`Later than before: ${later.map((c) => `${c.id} ${clock(w, week.byId.get(c.id)!.t)} -> ${clock(w, c.t)}`).join(", ")}`);
}

async function check(w: World, rule: Params) {
  const { g } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, w, text, rule);
  const key = (wk: Week) => wk.cases.map((c) => `${c.id}@${c.t}<${c.from}`).join(" ");
  let same = 0;
  for (const p of w.people) {
    const a = playWeek(g, w, text, p.id, rule), b = spread(w, p.id, rule);
    if (key(a) === key(b)) same++; else console.log(`index ${p.id}: Relate and plain TypeScript differ`);
  }
  console.log(`${same} of ${w.people.length} index cases: the same week in Relate and in plain TypeScript, person by person and hour by hour`);
  process.exit(same === w.people.length ? 0 : 1);
}

// The questions, made once. Each kept answer is played again in Relate before the file is written.
async function makeQuestionFile(w: World, rule: Params) {
  const out = join(root, "goals", `${w.name}.json`);
  if (existsSync(out) && !flag("force")) { console.error(`${out} exists; the questions are fixed once made (add --force to make them again, before any model has answered)`); process.exit(1); }
  const isWard = w.name === "ward";
  const pool = makePool(w, { rule, targets: isWard ? (r) => r === "PAT" : () => true });
  const tiers = isWard ? [1, 2, 3] : [2, 3];
  const qs = drawQuestions(pool, tiers, 4, 7);
  const { g } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, w, text, rule);
  for (const q of qs) {
    const base = playWeek(g, w, text, q.index, rule);
    if (base.byId.get(q.target)?.t !== q.caught) throw new Error(`${q.id}: Relate does not have ${q.target} turning positive at ${q.caught}`);
    for (const m of q.works) {
      const r = playWeek(g, w, text, q.index, rule, parseAway(m));
      if (r.byId.has(q.target)) throw new Error(`${q.id}: ${m} does not keep ${q.target} clear in Relate`);
    }
    if (!q.naive && q.from !== q.index) {
      const r = playWeek(g, w, text, q.index, rule, { person: q.from, day: Math.floor((q.caught + w.startHour) / 24) });
      if (!r.byId.has(q.target)) throw new Error(`${q.id}: the obvious move keeps ${q.target} clear in Relate`);
    }
  }
  const cells = Object.fromEntries(tiers.flatMap((t) => [true, false].map((n) => [`${t}${n ? "a" : "b"}`, qs.filter((q) => q.tier === t && q.naive === n).length])));
  const file = {
    made: new Date().toISOString().slice(0, 10), world: w.name, rule,
    about: "Keep which one person away for which one day, so that this person never turns positive? A move is one person and one calendar day (Monday from the first hour); all their contacts that day never happen and the week plays again by the rule. The index case and the person to keep clear may not be picked.",
    pool: { pairs: pool.pairs, none: pool.none, some: pool.some, few: pool.few, legalMoves: pool.legalMoves, byTier: pool.byTier, cells },
    questions: qs,
  };
  mkdirSync(join(root, "goals"), { recursive: true });
  writeFileSync(out, JSON.stringify(file, null, 1) + "\n");
  console.log(`${out}: ${qs.length} questions, each answer played again in Relate. Pool: ${pool.pairs} pairs of index case and ${isWard ? "patient" : "student"}, ${pool.none} (${Math.round((100 * pool.none) / pool.pairs)}%) cannot be kept clear by any one move, ${pool.few} by one to four of the ${pool.legalMoves} moves.`);
  console.log(`per cell: ${JSON.stringify(cells)}`);
}

if (process.argv[1].endsWith("ward.ts")) await main();
