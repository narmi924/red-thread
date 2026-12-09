// The spread rule in plain TypeScript. Relate plays it as one Cypher query (rules-ward/spread.cypher); this copy
// exists to try thousands of "keep one person away for a day" moves quickly when the questions are made, and the
// tests check that both give the same week, person by person and hour by hour.
//
//   - The index case can pass it on from the first hour.
//   - Anyone else can pass it on from `delay` hours after the hour they turned positive.
//   - Someone not positive turns positive in hour t if, within that hour, their contact with people who can pass it
//     on adds up to `seconds` or more. Everyone who turns positive in the same hour does so together, from the state
//     at the start of that hour.
//   - Once positive, always positive.
//   - Who passed it on: the one they spent longest with that hour among those who could pass it on (lower id on a tie).
import { dayOf, dayStart, type World } from "./contacts.ts";

export type Params = { seconds: number; delay: number };
export const RULE: Params = { seconds: 300, delay: 6 };
export type Away = { person: number; day: number }; // day 0 = Monday

export type Case = { id: number; t: number; from: number | null; seconds: number; step: number };
export type Week = { index: number; cases: Case[]; byId: Map<number, Case> };

type Prepared = { w: World; ids: number[]; at: Map<number, number>; hourStart: Int32Array; ca: Int32Array; cb: Int32Array; cs: Int32Array };
const prepared = new WeakMap<World, Prepared>();
function prepare(w: World): Prepared {
  let p = prepared.get(w);
  if (p) return p;
  const ids = w.people.map((x) => x.id);
  const at = new Map(ids.map((id, i) => [id, i]));
  const n = w.contacts.length;
  const ca = new Int32Array(n), cb = new Int32Array(n), cs = new Int32Array(n);
  const hourStart = new Int32Array(w.hours + 1);
  let h = 0;
  w.contacts.forEach((c, i) => {
    while (h <= c.t) hourStart[h++] = i;
    ca[i] = at.get(c.a)!; cb[i] = at.get(c.b)!; cs[i] = c.s;
  });
  while (h <= w.hours) hourStart[h++] = n;
  p = { w, ids, at, hourStart, ca, cb, cs };
  prepared.set(w, p);
  return p;
}

const NEVER = 1 << 30;

// from: replay starting at hour `fromHour`, with everyone who turned positive before it exactly as in `base`
export function spread(w: World, index: number, rule: Params = RULE, away?: Away | null, base?: Week): Week {
  const P = prepare(w);
  const n = P.ids.length;
  const since = new Int32Array(n).fill(NEVER), src = new Int32Array(n).fill(-1), step = new Int32Array(n), most = new Int32Array(n);
  const ix = P.at.get(index);
  if (ix === undefined) throw new Error(`no person ${index}`);
  const awayIx = away ? P.at.get(away.person) ?? -1 : -1;
  let t0 = 0;
  if (base && away) {
    t0 = dayStart(w, away.day);
    for (const c of base.cases) if (c.t < t0 || c.id === index) { const i = P.at.get(c.id)!; since[i] = c.id === index ? -NEVER : c.t; src[i] = c.from === null ? -1 : P.at.get(c.from)!; step[i] = c.step; most[i] = c.seconds; }
  } else since[ix] = -NEVER; // the index case can pass it on from the start
  const exp = new Int32Array(n), best = new Int32Array(n), bestSrc = new Int32Array(n).fill(-1);
  const touched: number[] = [];
  for (let t = t0; t < w.hours; t++) {
    const off = away && awayIx >= 0 && dayOf(w, t) === away.day;
    for (let k = P.hourStart[t]; k < P.hourStart[t + 1]; k++) {
      const a = P.ca[k], b = P.cb[k], s = P.cs[k];
      if (off && (a === awayIx || b === awayIx)) continue;
      for (let r = 0; r < 2; r++) {
        const x = r ? b : a, y = r ? a : b;
        if (since[y] !== NEVER || since[x] === NEVER) continue;
        if (x !== ix && t - since[x] < rule.delay) continue;
        if (exp[y] === 0) touched.push(y);
        exp[y] += s;
        if (s > best[y] || (s === best[y] && P.ids[x] < P.ids[bestSrc[y]])) { best[y] = s; bestSrc[y] = x; }
      }
    }
    for (const y of touched) {
      if (exp[y] >= rule.seconds) { since[y] = t; src[y] = bestSrc[y]; most[y] = best[y]; step[y] = step[bestSrc[y]] + 1; }
      exp[y] = 0; best[y] = 0; bestSrc[y] = -1;
    }
    touched.length = 0;
  }
  const cases: Case[] = [];
  for (let i = 0; i < n; i++) if (since[i] !== NEVER) cases.push({ id: P.ids[i], t: i === ix ? 0 : since[i], from: src[i] < 0 ? null : P.ids[src[i]], seconds: most[i], step: step[i] });
  cases.sort((a, b) => a.t - b.t || a.id - b.id);
  return { index, cases, byId: new Map(cases.map((c) => [c.id, c])) };
}

// Who passed it on, back to the index case: [index case, ..., id]
export function chain(week: Week, id: number): number[] {
  const out = [id];
  for (let c = week.byId.get(id); c && c.from !== null; c = week.byId.get(c.from)) out.push(c.from);
  return out.reverse();
}
