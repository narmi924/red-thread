// The ward (or the school) as a graph in Relate, and a week played on it by the spread rule, one Cypher query an hour.
//   (:Person {id, role, index_case, positive_t})
//   (:Person)-[:CONTACT {t, day, at, seconds}]->(:Person)        one per pair per clock hour, lower id first
//   (:Person)-[:CAUGHT_FROM {t, seconds, exposure}]->(:Person)   written by the rule as people turn positive
//   (:Rule {name, query, seconds, delay, about})                 the rule itself
// Runs the same in Node (@relate/relate) and in the browser (@relate/relate-wasm).
import type { Graph } from "./graph.ts";
import { DAYS, clock, dayOf, ROLE_NAMES, type World } from "./contacts.ts";
import { RULE, type Away, type Params, type Case, type Week } from "./spread.ts";

export function ruleAbout(text: string) {
  return text.replace(/\r\n/g, "\n").split("\n").filter((l) => l.startsWith("//")).map((l) => l.replace(/^\/\/\s?/, "")).join(" ").trim();
}
export const ruleQuery = (text: string) => text.replace(/\r\n/g, "\n").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n").trim();

// Build the people and their contacts (and the rule, as a node). No week is played yet.
export function buildWorld(g: Graph, w: World, ruleText: string, rule: Params = RULE) {
  g.run("CREATE CONSTRAINT person_id IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE");
  g.run("UNWIND $rows AS r CREATE (:Person {id: r.id, role: r.role, kind: r.kind})",
    { rows: w.people.map((p) => ({ id: p.id, role: p.role, kind: ROLE_NAMES[p.role] ?? "student" })) });
  for (let i = 0; i < w.contacts.length; i += 2000)
    g.run(
      "UNWIND $rows AS r MATCH (a:Person {id: r.a}), (b:Person {id: r.b}) CREATE (a)-[:CONTACT {t: r.t, day: r.day, at: r.at, seconds: r.s}]->(b)",
      { rows: w.contacts.slice(i, i + 2000).map((c) => ({ ...c, day: DAYS[dayOf(w, c.t)], at: clock(w, c.t) })) },
    );
  g.run("CREATE (:Rule {name: 'spread', about: $about, query: $query, seconds: $seconds, delay: $delay, hours: $hours, start: $start})",
    { about: ruleAbout(ruleText), query: ruleQuery(ruleText), seconds: rule.seconds, delay: rule.delay, hours: w.hours, start: clock(w, 0) });
}

// Play the week from one index case, on a graph built by buildWorld. Clears any week played before.
// away: that person's contacts on that day are marked and the rule passes over them.
export function playWeek(g: Graph, w: World, ruleText: string, index: number, rule: Params = RULE, away?: Away | null): Week {
  g.run("MATCH ()-[r:CAUGHT_FROM]->() DELETE r");
  g.run("MATCH (p:Person) WHERE p.positive_t IS NOT NULL OR p.index_case IS NOT NULL REMOVE p.positive_t, p.index_case");
  g.run("MATCH ()-[c:CONTACT]->() WHERE c.away IS NOT NULL REMOVE c.away");
  if (away) g.run("MATCH (p:Person {id: $id})-[c:CONTACT {day: $day}]-() SET c.away = true", { id: away.person, day: DAYS[away.day] });
  const found = g.run("MATCH (p:Person {id: $id}) SET p.index_case = true, p.positive_t = 0 RETURN p.id AS id", { id: index });
  if (!found.length) throw new Error(`no person ${index}`);
  g.run("MATCH (r:Rule {name: 'spread'}) SET r.seconds = $seconds, r.delay = $delay, r.index_case = $index", { ...rule, index });
  const query = ruleQuery(ruleText);
  for (let t = 0; t < w.hours; t++) g.run(query, { t, seconds: rule.seconds, delay: rule.delay });
  return readWeek(g, index);
}

export function readWeek(g: Graph, index: number): Week {
  const rows = g.run(
    `MATCH (p:Person) WHERE p.positive_t IS NOT NULL
     OPTIONAL MATCH (p)-[k:CAUGHT_FROM]->(s:Person)
     RETURN p.id AS id, p.positive_t AS t, s.id AS src, k.seconds AS seconds ORDER BY t, id`,
  );
  const byId = new Map<number, Case>();
  const cases: Case[] = rows.map((r) => ({ id: Number(r.id), t: Number(r.t), from: r.src === null || r.src === undefined ? null : Number(r.src), seconds: Number(r.seconds ?? 0), step: 0 }));
  for (const c of cases) byId.set(c.id, c);
  for (const c of cases) { let n = 0; for (let x = c; x.from !== null; x = byId.get(x.from)!) n++; c.step = n; }
  return { index, cases, byId };
}

// Pull one person back to the index case along CAUGHT_FROM (variable-length path).
export const TRACE_CASE = `MATCH p = (x:Person {id: $id})-[:CAUGHT_FROM*]->(i:Person {index_case: true})
RETURN [n IN nodes(p) | n.id] AS chain, [r IN relationships(p) | r.t] AS hours, [r IN relationships(p) | r.seconds] AS seconds`;
