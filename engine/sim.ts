// Run one season. Fully deterministic: the same town and the same threads always give the same history.
import type { Graph, Row } from "./graph.ts";
import type { Rule } from "./rules.ts";
import { buildTown, type Seed } from "./town.ts";

export type ThreadTie = { a: string; b: string; day: number; by?: string };

export type TownEvent = {
  id: string; n: number; day: number; kind: string; text: string; at: string;
  who: string[]; causes: string[]; key?: string;
};

export type Season = { events: TownEvent[]; ms: number; queries: number };

// News moves one step a day, from each person to everyone who trusts them.
export const NEWS = `MATCH (p:Person)-[h:HEARD]->(e:Event {spreads: true}), (q:Person)-[:TRUSTS]->(p)
WHERE h.day < $day AND p.away IS NULL AND q.away IS NULL AND NOT EXISTS { (q)-[:HEARD]->(e) }
WITH q, e, min(p.id) AS src
CREATE (q)-[:HEARD {day: $day, from: src}]->(e)`;

// The same step, written so a big town does not re-read every piece of news it has ever heard each morning.
// Anything heard before yesterday has already passed to everyone who trusts the hearer, unless one of the two
// was away that day (p.lastAway) or the trust is newer than the news (t.since; ties made during the season
// carry none). Only those cases are looked at again; the result is the same as NEWS, row for row.
// e.lastHeard marks the news someone heard yesterday, so the first part starts from a few events, not all of them.
export const NEWS_FAST = `CALL {
  MATCH (e:Event {spreads: true}) WHERE e.lastHeard = $day - 1
  MATCH (p:Person)-[h:HEARD]->(e)
  WHERE h.day = $day - 1 AND p.away IS NULL
  MATCH (q:Person)-[:TRUSTS]->(p)
  WHERE q.away IS NULL AND NOT EXISTS { (q)-[:HEARD]->(e) }
  RETURN q.id AS q, e.id AS e, p.id AS p
  UNION
  MATCH (p:Person) WHERE p.lastAway IS NOT NULL AND p.away IS NULL
  MATCH (p)-[h:HEARD]->(e:Event {spreads: true})
  WHERE h.day < p.lastAway
  MATCH (q:Person)-[:TRUSTS]->(p)
  WHERE q.away IS NULL AND NOT EXISTS { (q)-[:HEARD]->(e) }
  RETURN q.id AS q, e.id AS e, p.id AS p
  UNION
  MATCH (q:Person) WHERE q.lastAway IS NOT NULL AND q.away IS NULL
  MATCH (q)-[:TRUSTS]->(p:Person)-[h:HEARD]->(e:Event {spreads: true})
  WHERE h.day < q.lastAway AND p.away IS NULL AND NOT EXISTS { (q)-[:HEARD]->(e) }
  RETURN q.id AS q, e.id AS e, p.id AS p
  UNION
  MATCH (q:Person)-[t:TRUSTS]->(p:Person) WHERE coalesce(t.since, 99) > 0 AND q.away IS NULL AND p.away IS NULL
  MATCH (p)-[h:HEARD]->(e:Event {spreads: true})
  WHERE h.day < $day AND coalesce(t.since, 99) > h.day AND NOT EXISTS { (q)-[:HEARD]->(e) }
  RETURN q.id AS q, e.id AS e, p.id AS p
}
WITH q, e, min(p) AS src
MATCH (qp:Person {id: q}), (ev:Event {id: e})
CREATE (qp)-[:HEARD {day: $day, from: src}]->(ev)
SET ev.lastHeard = $day`;

// Remember who was away this morning, so NEWS_FAST knows whose news may still be waiting to pass on.
const MARK_AWAY = "MATCH (p:Person) WHERE p.away IS NOT NULL SET p.lastAway = $day";

// opts.news: the statements that move news each morning (default: one step along TRUSTS).
export function simulate(g: Graph, seed: Seed, rules: Rule[], threads: ThreadTie[], opts: { days?: number; news?: string[] } = {}): Season {
  const t0 = performance.now();
  let queries = 0;
  const run = (q: string, p?: Record<string, unknown>) => { queries++; return g.run(q, p); };
  buildTown(g, seed);
  // The rules live in the graph too, so anyone holding the file can read how the town moves.
  run(
    "UNWIND $rows AS r CREATE (:Rule {n: r.n, file: r.file, kind: r.kind, about: r.about, query: r.when, then: r.then})",
    { rows: rules.map((r, n) => ({ n, file: r.file, kind: r.kind, about: r.about, when: r.when, then: r.then.join(";\n") })) },
  );

  const days = opts.days ?? seed.season.days;
  const fired = new Set<string>();
  let n = 0;

  const fire = (rule: Rule, row: Row, day: number) => {
    const id = `e${++n}`;
    const causes = [...new Set((row.causes ?? []).filter((c: unknown) => typeof c === "string"))];
    run(
      `CREATE (e:Event {id: $id, n: $n, day: $day, kind: $kind, key: $key, text: $text, at: $at, spreads: $spreads, lastHeard: $day})
       SET e += $props`,
      { id, n, day, kind: rule.kind, key: String(row.key), text: row.text, at: row.at ?? null, spreads: rule.spreads, props: row.props ?? {} },
    );
    run(
      `MATCH (e:Event {id: $id}) UNWIND range(0, size($who) - 1) AS i MATCH (p:Person {id: $who[i]})
       CREATE (e)-[:INVOLVES {i: i}]->(p), (p)-[:HEARD {day: $day}]->(e)`,
      { id, who: [...new Set(row.who ?? [])], day },
    );
    if (causes.length)
      run(
        `MATCH (e:Event {id: $id}) UNWIND $causes AS c MATCH (k {id: c}) WHERE k:Event OR k:Thread
         CREATE (e)-[:CAUSED_BY]->(k)`,
        { id, causes },
      );
    if (row.at) run("MATCH (e:Event {id: $id}), (pl:Place {id: $at}) CREATE (e)-[:AT]->(pl)", { id, at: row.at });
    for (const stmt of rule.then) run(stmt, { ...row, day, e: id, market: seed.season.marketEvery, festival: seed.season.festivalDay });
  };

  for (let day = 1; day <= days; day++) {
    // People come back from a night in the cells.
    run("MATCH (p:Person) WHERE p.awayUntil IS NOT NULL AND p.awayUntil <= $day REMOVE p.away, p.awayUntil", { day });

    for (const [i, t] of threads.entries()) {
      if (t.day !== day) continue;
      run(
        `MATCH (a:Person {id: $a}), (b:Person {id: $b})
         CREATE (t:Thread {id: $id, day: $day, by: $by, text: $by + ' tied a red thread between ' + a.name + ' and ' + b.name + '.'}),
                (t)-[:BINDS]->(a), (t)-[:BINDS]->(b)`,
        { id: `t${i + 1}`, a: t.a, b: t.b, day, by: t.by ?? "You" },
      );
    }

    // Market day: shops that have what they need earn their takings.
    if (day % seed.season.marketEvery === 0)
      run(
        `MATCH (h:Household) WHERE h.income > 0 AND h.closed IS NULL AND h.short IS NULL
         SET h.silver = h.silver + h.income`,
      );

    run(MARK_AWAY, { day });
    for (const stmt of opts.news ?? [NEWS_FAST]) run(stmt, { day });

    for (const rule of rules) {
      for (let guard = 0; guard < 40; guard++) {
        const row = run(rule.when, { day, market: seed.season.marketEvery, festival: seed.season.festivalDay }).find((r) => !fired.has(`${rule.kind}|${r.key}`));
        if (!row) break;
        fired.add(`${rule.kind}|${row.key}`);
        fire(rule, row, day);
      }
    }
  }

  const events = run(
    `MATCH (e:Event) WHERE e.day > 0
     RETURN e.id AS id, e.n AS n, e.day AS day, e.kind AS kind, e.key AS key, e.text AS text, e.at AS at,
       COLLECT { MATCH (e)-[r:INVOLVES]->(p) RETURN p.id ORDER BY r.i } AS who,
       COLLECT { MATCH (e)-[:CAUSED_BY]->(c) RETURN c.id ORDER BY c.id } AS causes
     ORDER BY e.n`,
  ) as TownEvent[];
  return { events, ms: performance.now() - t0, queries };
}

// Pull an event back along CAUSED_BY to the thread at the far end of its longest chain.
export const TRACE = `MATCH p = (e:Event {id: $id})-[:CAUSED_BY*1..30]->(t:Thread)
RETURN [x IN nodes(p) | x.id] AS chain, length(p) AS steps
ORDER BY steps DESC LIMIT 1`;
