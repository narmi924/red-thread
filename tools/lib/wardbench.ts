// The ward test (or the school's) for your own model: questions drawn from the same pool with another seed, so a
// different seed is a different test. Each answer is played again in Relate and keeps the person clear or not.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./town.ts";
import { readWorld } from "../../ward/read.ts";
import { makePool, drawQuestions, type Pool } from "./wardgoals.ts";
import { runOne, warmUp, type Cond, type Cell } from "../experiment.ts";
import { inLanes, printCard } from "./card.ts";

export async function benchWorld(o: { world: string; model: string; conds: Cond[]; runs: number; seed: number; per: number; lanes: number }) {
  const w = readWorld(o.world);
  const dir = join(root, ".cache", "bench", `${o.world}-${o.seed}`);
  mkdirSync(dir, { recursive: true });
  // every move of every index case is played once and kept: the school takes a few minutes the first time
  const poolFile = join(root, ".cache", "bench", `pool-${o.world}.json`);
  let pool: Pool;
  if (existsSync(poolFile)) pool = JSON.parse(readFileSync(poolFile, "utf8"));
  else {
    console.log(`Playing every move in the ${o.world} once (kept in ${poolFile})...`);
    pool = makePool(w, { targets: o.world === "ward" ? (r) => r === "PAT" : () => true, log: console.log });
    writeFileSync(poolFile, JSON.stringify(pool));
  }
  const qs = drawQuestions(pool, o.world === "ward" ? [1, 2, 3] : [2, 3], o.per, o.seed);
  const ways = o.conds.length > 1 ? `${o.conds.length} ways in` : o.conds[0];
  console.log(`\nThe ${o.world}: seed ${o.seed}, ${qs.length} questions. ${o.model}, ${ways}, ${o.runs} run${o.runs > 1 ? "s" : ""} each.\n`);
  const cells: Cell[] = [];
  for (let rep = 1; rep <= o.runs; rep++) for (const q of qs) for (const cond of o.conds)
    cells.push({ plan: "bench", model: o.model, cond, town: o.world, goal: q, rep, out: join(dir, "runs.jsonl") });
  await warmUp(cells);
  const live = { spent: { openai: 0, anthropic: 0, deepseek: 0 } as Record<string, number> };
  const t0 = Date.now();
  const recs = await inLanes(cells, o.lanes, async (c) => {
    const q = c.goal as (typeof qs)[number];
    const r = await runOne(c, live);
    console.log(`${q.id}  ${c.cond.padEnd(15)} step ${q.step}, keep ${q.target} clear (index case ${q.index})  ${String(r.away ?? `no answer (${r.stop})`).padEnd(18)} ${r.ok ? "CLEAR " : "missed"}  ${String(r.queries).padStart(3)} steps  $${r.alone.toFixed(3)}  ${r.seconds}s`);
    return r;
  });
  printCard(`Report card: ${o.model} on the ${o.world}, seed ${o.seed}, ${qs.length} questions, ${o.runs} tr${o.runs > 1 ? "ies" : "y"} each`, recs, o.conds, [
    ["1-2 steps", (r) => r.tier === 1], ["3-4 steps", (r) => r.tier === 2], ["5+ steps", (r) => r.tier === 3],
    ["obvious move works", (r) => r.naive], ["obvious move fails", (r) => !r.naive], ["all", () => true],
  ], Date.now() - t0);
  console.log(`  records: ${join(dir, "runs.jsonl")}`);
}
