// Build the town from its seed: places, households, people, and the backstory that every
// starting relationship points back to. After this, everything lives in the graph.
import type { Graph } from "./graph.ts";

export type Seed = any;

const PRONOUNS: Record<string, Record<string, string>> = {
  f: { sub: "she", Sub: "She", obj: "her", pos: "her", Pos: "Her" },
  m: { sub: "he", Sub: "He", obj: "him", pos: "his", Pos: "His" },
};

export function buildTown(g: Graph, seed: Seed) {
  for (const l of ["Person", "Household", "Place", "Event", "Thread"])
    g.run(`CREATE CONSTRAINT IF NOT EXISTS FOR (n:${l}) REQUIRE n.id IS UNIQUE`);

  g.run("UNWIND $rows AS r CREATE (:Place {id: r.id, name: r.name, x: r.x})", { rows: seed.places });
  g.run("UNWIND $rows AS r MATCH (a:Place {id: r[0]}), (b:Place {id: r[1]}) CREATE (a)-[:NEXT_TO]->(b)", { rows: seed.next });

  g.run(
    `UNWIND $rows AS r MATCH (pl:Place {id: r.place})
     CREATE (h:Household {id: r.id, name: r.name, Name: r.Name, place: r.place, color: r.color, silver: coalesce(r.silver, 0),
       income: coalesce(r.income, 0), lane: coalesce(r.lane, false), flammable: coalesce(r.flammable, false),
       carries: coalesce(r.carries, [])})-[:BASED_AT]->(pl)`,
    { rows: seed.households.map((h: any) => ({ ...h, Name: h.name[0].toUpperCase() + h.name.slice(1) })) },
  );

  const houses = new Map<string, any>(seed.households.map((h: any) => [h.id, h]));
  const people = seed.people.map((p: any) => ({
    ...p, head: !!p.head, home: houses.get(p.house).place, ...PRONOUNS[p.sex],
  }));
  g.run(
    `UNWIND $rows AS r MATCH (h:Household {id: r.house})
     CREATE (p:Person {id: r.id, name: r.name, role: r.role, age: r.age, sex: r.sex, head: r.head, home: r.home,
       sub: r.sub, Sub: r.Sub, obj: r.obj, pos: r.pos, Pos: r.Pos})-[:OF]->(h)`,
    { rows: people },
  );

  // Backstory: day-0 events. Every starting relationship carries `from`, so causes can be traced to it.
  g.run("UNWIND $rows AS r CREATE (:Event {id: r.id, n: 0, day: 0, kind: 'backstory', text: r.text, spreads: false})", {
    rows: seed.backstory,
  });
  for (const b of seed.backstory) {
    for (const r of b.rels ?? []) {
      g.run(
        `MATCH (a {id: $a}), (b {id: $b}) WHERE (a:Person OR a:Household) AND (b:Person OR b:Household)
         CREATE (a)-[x:${r.type}]->(b) SET x += $props, x.since = 0, x.from = $from`,
        { a: r.a, b: r.b, props: r.props ?? {}, from: b.id },
      );
    }
    for (const s of b.set ?? []) g.run("MATCH (n:Person {id: $id}) SET n += $props", { id: s.id, props: s.props });
  }

  // Who believes whom. News flows from p to q along (q)-[:TRUSTS]->(p).
  g.run("MATCH (a:Person)-[:OF]->(:Household)<-[:OF]-(b:Person) WHERE a <> b CREATE (a)-[:TRUSTS {since: 0}]->(b)");
  g.run(
    `UNWIND $rows AS r MATCH (a:Person {id: r[0]}), (b:Person {id: r[1]})
     CREATE (a)-[:TRUSTS {since: 0}]->(b), (b)-[:TRUSTS {since: 0}]->(a)`,
    { rows: seed.trust },
  );
}
