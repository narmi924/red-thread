// The town lives here: a Relate graph running in WebAssembly inside a worker, so the page never stalls.
import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import { wasmGraph, type Graph } from "../engine/graph.ts";
import { simulate, TRACE, type ThreadTie } from "../engine/sim.ts";
import { buildTown } from "../engine/town.ts";
import { rulebook, type Edits } from "./rulebook.ts";
import seed from "../town/seed.json";

// The rules the town runs on: the shipped ones, or the visitor's edits once a replay with them has worked.
let active = rulebook({});

let boardDb: RelateDb | null = null;
let boardG: Graph | null = null;
const SCHEMA = `MATCH (n) WITH labels(n)[0] AS label, count(*) AS count, collect(keys(n))[0] AS some_properties
RETURN 'node' AS what, label AS name, count, some_properties
UNION ALL
MATCH (a)-[r]->(b) WITH type(r) AS t, labels(a)[0] AS from, labels(b)[0] AS to, count(*) AS count, collect(keys(r))[0] AS ks
RETURN 'relationship' AS what, '(:' + from + ')-[:' + t + ']->(:' + to + ')' AS name, count, ks AS some_properties`;
let db: RelateDb | null = null;
let g: Graph | null = null;
const ready = init({ module_or_path: wasmUrl });

export type Request =
  | { id: number; type: "season"; threads: ThreadTie[] }
  | { id: number; type: "replay"; threads: ThreadTie[]; edits: Edits }
  | { id: number; type: "trace"; event: string }
  | { id: number; type: "heard"; person: string }
  | { id: number; type: "cypher"; query: string }
  | { id: number; type: "ties" }
  | { id: number; type: "saved" }
  | { id: number; type: "save"; threads: ThreadTie[] }
  | { id: number; type: "board"; query: string | null };

// Your threads are kept in a second, small Relate graph stored in the browser (OPFS), so a reload
// brings your town back: the season is replayed from them, and it always comes out the same.
let keep: RelateDb | null = null;
async function keeper() {
  if (!keep) {
    try { keep = await RelateDb.open("opfs://red-thread"); } catch { keep = new RelateDb(); }
  }
  return wasmGraph(keep);
}

// The ties between people as they stand now: who loves, owes, hates or trusts whom.
const TIES = `MATCH (a:Person)-[r:LOVES|GRUDGE|FRIEND|MARRIED|BETROTHED]->(b:Person)
WHERE a.away IS NULL AND b.away IS NULL
RETURN a.id AS a, b.id AS b, toLower(type(r)) AS type, null AS amount
UNION ALL
MATCH (ha:Household)-[r:OWES|FEUD]->(hb:Household), (a:Person {head: true})-[:OF]->(ha), (b:Person {head: true})-[:OF]->(hb)
RETURN a.id AS a, b.id AS b, toLower(type(r)) AS type, r.amount AS amount`;

const timed = <T>(f: () => T) => { const t0 = performance.now(); const r = f(); return { r, ms: performance.now() - t0 }; };

self.onmessage = async (msg: MessageEvent<Request>) => {
  const q = msg.data;
  await ready;
  try {
    let result: unknown;
    if (q.type === "season") {
      db?.free();
      db = new RelateDb();
      g = wasmGraph(db);
      result = simulate(g, seed, active.rules, q.threads, active.news ? { news: active.news } : {});
    } else if (q.type === "replay") {
      // play the season under the edited rules in a fresh graph; only if that works does it become the town
      const next = rulebook(q.edits);
      const fresh = new RelateDb();
      let after;
      try { after = simulate(wasmGraph(fresh), seed, next.rules, q.threads, next.news ? { news: next.news } : {}); }
      catch (e) { fresh.free(); throw e; }
      const ref = new RelateDb();
      const before = simulate(wasmGraph(ref), seed, rulebook({}).rules, q.threads).events;
      ref.free();
      db?.free();
      db = fresh; g = wasmGraph(db); active = next;
      result = { before, after };
    } else if (q.type === "trace") {
      const { r, ms } = timed(() => g!.run(TRACE, { id: q.event }));
      const all = g!.run(
        `MATCH p = (e:Event {id: $id})-[:CAUSED_BY*1..30]->(root)
         WHERE NOT (root)-[:CAUSED_BY]->()
         RETURN DISTINCT root.id AS root, labels(root)[0] AS kind`,
        { id: q.event },
      );
      result = { chain: r[0]?.chain ?? null, steps: r[0]?.steps ?? 0, ms, query: TRACE, roots: all };
    } else if (q.type === "heard") {
      result = g!.run(
        `MATCH (p:Person {id: $id})-[h:HEARD]->(e:Event)
         WHERE e.day > 0
         RETURN e.id AS event, e.text AS text, h.day AS day, h.from AS source
         ORDER BY h.day, e.n`,
        { id: q.person },
      );
    } else if (q.type === "saved") {
      const k = await keeper();
      result = k.run("MATCH (t:Thread) RETURN t.a AS a, t.b AS b, t.day AS day, t.by AS by ORDER BY t.n");
    } else if (q.type === "save") {
      const k = await keeper();
      k.run("MATCH (t:Thread) DETACH DELETE t");
      k.run("UNWIND range(0, size($rows) - 1) AS i WITH i, $rows[i] AS r CREATE (:Thread {n: i, a: r.a, b: r.b, day: r.day, by: coalesce(r.by, 'You'), at: $at})", { rows: q.threads, at: new Date().toISOString() });
      result = q.threads.length;
    } else if (q.type === "ties") {
      if (!g) { db = new RelateDb(); g = wasmGraph(db); buildTown(g, seed); }
      result = g.run(TIES);
    } else if (q.type === "board") {
      // the town before the season, for a model the visitor runs with their own key: read-only Cypher,
      // or (query null) a summary of what is in it, like get_schema on Relate's MCP server
      if (!boardG) { boardDb = new RelateDb(); boardG = wasmGraph(boardDb); simulate(boardG, seed, rulebook({}).rules, [], { days: 0 }); }
      if (q.query === null) result = { rows: boardG.run(SCHEMA), ms: 0 };
      else {
        if (/\b(CREATE|MERGE|SET|DELETE|REMOVE|DROP|LOAD|FOREACH)\b/i.test(q.query.replace(/'[^']*'|"[^"]*"/g, "''"))) throw new Error("Only read queries are allowed on this town.");
        const { r, ms } = timed(() => boardG!.run(q.query!));
        result = { rows: r, ms };
      }
    } else if (q.type === "cypher") {
      const { r, ms } = timed(() => g!.run(q.query));
      result = { rows: r, ms };
    }
    (self as any).postMessage({ id: q.id, ok: true, result });
  } catch (e: any) {
    (self as any).postMessage({ id: q.id, ok: false, error: String(e?.message ?? e) });
  }
};
