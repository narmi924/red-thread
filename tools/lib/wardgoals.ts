// The questions for the ward (and the school): "Keep which one person away for which one day, so that this patient
// never turns positive?" Made by playing every move, fixed before any model answers.
//
// For every index case, the week is played as it happened. Then every legal move is replayed: one person kept away
// for one whole day (all their contacts that day never happen). Only people who turn positive that week, on or after
// the day they turned positive, can change anything (anyone else never passes it on, and on earlier days they were
// not yet carrying it), so the other moves are known to change nothing and are not replayed.
// A question is kept when at least one and at most four of the 365 legal moves keep the patient clear.
import { dayOf, DAYS, type World } from "../../engine/contacts.ts";
import { spread, chain, RULE, type Params, type Week } from "../../engine/spread.ts";

export type Question = {
  id: string; world: string; tier: number; step: number; naive: boolean;
  index: number; indexRole: string; target: number; targetRole: string;
  caught: number; from: number; works: string[]; chain: number[];
};

export const TIER_STEPS: Record<number, [number, number]> = { 1: [1, 2], 2: [3, 4], 3: [5, 99] };
export const tierOf = (step: number) => (step <= 2 ? 1 : step <= 4 ? 2 : 3);

export type Pool = {
  rule: Params; legalMoves: number;
  pairs: number; none: number; some: number; few: number;
  byTier: Record<number, { pairs: number; none: number; few: number; fewNaive: number; fewNotNaive: number }>;
  candidates: Question[];
};

// targets: which people count as someone to keep clear (patients in the ward, every student in the school)
export function makePool(w: World, opts: { rule?: Params; targets?: (role: string) => boolean; indexes?: number[]; log?: (s: string) => void } = {}): Pool {
  const rule = opts.rule ?? RULE;
  const isTarget = opts.targets ?? (() => true);
  const role = new Map(w.people.map((p) => [p.id, p.role]));
  const pool: Pool = { rule, legalMoves: (w.people.length - 2) * DAYS.length, pairs: 0, none: 0, some: 0, few: 0, byTier: {}, candidates: [] };
  const indexes = opts.indexes ?? w.people.map((p) => p.id);
  let done = 0;
  for (const s of indexes) {
    const base = spread(w, s, rule);
    const kept = new Map<number, string[]>(); // target -> moves that keep them clear
    for (const c of base.cases) {
      if (c.id === s) continue;
      for (let d = dayOf(w, c.t); d < DAYS.length; d++) {
        const r: Week = spread(w, s, rule, { person: c.id, day: d }, base);
        for (const y of base.cases) if (y.id !== s && y.id !== c.id && !r.byId.has(y.id)) (kept.get(y.id) ?? kept.set(y.id, []).get(y.id)!).push(`${c.id} ${DAYS[d]}`);
      }
    }
    for (const y of base.cases) {
      if (y.id === s || !isTarget(role.get(y.id)!)) continue;
      const tier = tierOf(y.step);
      const bt = (pool.byTier[tier] ??= { pairs: 0, none: 0, few: 0, fewNaive: 0, fewNotNaive: 0 });
      pool.pairs++; bt.pairs++;
      const works = kept.get(y.id) ?? [];
      if (!works.length) { pool.none++; bt.none++; continue; }
      pool.some++;
      if (works.length > 4) continue;
      pool.few++; bt.few++;
      const naive = works.includes(`${y.from} ${DAYS[dayOf(w, y.t)]}`);
      naive ? bt.fewNaive++ : bt.fewNotNaive++;
      pool.candidates.push({
        id: "", world: w.name, tier, step: y.step, naive, index: s, indexRole: role.get(s)!, target: y.id, targetRole: role.get(y.id)!,
        caught: y.t, from: y.from!, works, chain: chain(base, y.id),
      });
    }
    if (++done % 25 === 0) opts.log?.(`  ${done}/${indexes.length} index cases`);
  }
  return pool;
}

// Draw the questions: for each tier and each kind ("the obvious move works" / "it does not"), up to `per`, with a
// fixed seed, never the same patient twice while another is left, and spread over different index cases.
export function drawQuestions(pool: Pool, tiers: number[], per: number, seed = 7): Question[] {
  let x = seed;
  const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const shuffled = pool.candidates.map((q) => ({ q, k: rnd() })).sort((a, b) => a.k - b.k).map((o) => o.q);
  const usedTarget = new Map<number, number>(), usedIndex = new Map<number, number>();
  const out: Question[] = [];
  for (const tier of tiers) for (const naive of [true, false]) {
    const cell = shuffled.filter((q) => q.tier === tier && q.naive === naive);
    const picked: Question[] = [];
    while (picked.length < per) {
      // least-used patient first, then least-used index case, then the shuffled order
      const left = cell.filter((q) => !picked.includes(q) && !picked.some((p) => p.target === q.target && p.index === q.index));
      if (!left.length) break;
      left.sort((a, b) => (usedTarget.get(a.target) ?? 0) - (usedTarget.get(b.target) ?? 0) || (usedIndex.get(a.index) ?? 0) - (usedIndex.get(b.index) ?? 0));
      const q = left[0];
      picked.push(q);
      usedTarget.set(q.target, (usedTarget.get(q.target) ?? 0) + 1);
      usedIndex.set(q.index, (usedIndex.get(q.index) ?? 0) + 1);
    }
    picked.forEach((q, i) => out.push({ ...q, id: `${pool.candidates[0]?.world[0] ?? "q"}${tier}${naive ? "a" : "b"}-${String(i + 1).padStart(2, "0")}` }));
  }
  return out;
}
