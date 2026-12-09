// The ward test (or the school's) for your own model: questions drawn from the same pool with another seed, so a
// different seed is a different test. Each answer is played again in Relate and keeps the person clear or not.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./town.ts";
import { readWorld } from "../../ward/read.ts";
import { makePool, drawQuestions, type Pool } from "./wardgoals.ts";
import { runOne, type Cond } from "../experiment.ts";

export async function benchWorld(o: { world: string; model: string; cond: Cond; runs: number; seed: number; per: number }) {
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
  console.log(`\nThe ${o.world}: seed ${o.seed}, ${qs.length} questions. ${o.model}, ${o.cond}, ${o.runs} run${o.runs > 1 ? "s" : ""} each.\n`);
  const live = { spent: { openai: 0, anthropic: 0, deepseek: 0 } as Record<string, number> };
  const recs: Record<string, any>[] = [];
  for (const q of qs)
    for (let rep = 1; rep <= o.runs; rep++) {
      const r = await runOne({ plan: "bench", model: o.model, cond: o.cond, town: o.world, goal: q, rep, out: join(dir, "runs.jsonl") }, live);
      recs.push(r);
      console.log(`${q.id}  step ${q.step}, keep ${q.target} clear (index case ${q.index})  ${String(r.away ?? `no answer (${r.stop})`).padEnd(18)} ${r.ok ? "CLEAR " : "missed"}  ${String(r.queries).padStart(3)} steps  $${r.alone.toFixed(3)}  ${r.seconds}s`);
    }
  const rate = (rs: any[]) => `${rs.filter((r) => r.ok).length}/${rs.length}`;
  console.log(`\nReport card: ${o.model}, ${o.cond}, the ${o.world}, seed ${o.seed}`);
  for (const [t, name] of [[1, "1-2 steps"], [2, "3-4 steps"], [3, "5+ steps"]] as const) {
    const rs = recs.filter((r) => r.tier === t);
    if (rs.length) console.log(`  ${name.padEnd(28)} ${rate(rs)}`);
  }
  console.log(`  ${"the obvious move works".padEnd(28)} ${rate(recs.filter((r) => r.naive))}`);
  console.log(`  ${"the obvious move does not".padEnd(28)} ${rate(recs.filter((r) => !r.naive))}`);
  console.log(`  ${"all".padEnd(28)} ${rate(recs)}`);
  console.log(`  $${recs.reduce((s, r) => s + r.alone, 0).toFixed(2)} at list prices, ${recs.reduce((s, r) => s + r.seconds, 0)} s`);
  console.log(`  records: ${join(dir, "runs.jsonl")}`);
}
