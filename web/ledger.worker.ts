// Recounts part of the matchmaker's ledger under edited rules, one season at a time, off the page's thread.
import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import { wasmGraph } from "../engine/graph.ts";
import { simulate } from "../engine/sim.ts";
import { rulebook, type Edits } from "./rulebook.ts";
import { END_STATE, ending } from "./ledger-core.ts";
import seed from "../town/seed.json";

const ready = init({ module_or_path: wasmUrl });

self.onmessage = async (msg: MessageEvent<{ edits: Edits; pairs: ([string, string] | null)[] }>) => {
  await ready;
  const book = rulebook(msg.data.edits);
  for (const pair of msg.data.pairs) {
    const db = new RelateDb();
    try {
      const g = wasmGraph(db);
      const events = simulate(g, seed, book.rules, pair ? [{ a: pair[0], b: pair[1], day: 1 }] : [], book.news ? { news: book.news } : {}).events;
      const end = g.run(END_STATE).map((r) => r.fact as string);
      (self as any).postMessage({ pair, ending: ending(events, end) });
    } catch (e: any) {
      (self as any).postMessage({ pair, error: String(e?.message ?? e).split("\n")[0] });
    } finally {
      db.free();
    }
  }
  (self as any).postMessage({ done: true });
};
