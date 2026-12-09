// Page-side handle on the ward worker (web/ward.worker.ts): every call is a promise.
import type { Away, Case, Params } from "../engine/spread.ts";
import type { WardWorld } from "./ward-play.ts";

export type Traced = { chain: number[]; hours: number[]; seconds: number[] } | null;

export class Ward {
  private w = new Worker(new URL("./ward.worker.ts", import.meta.url), { type: "module" });
  private n = 0;
  private waiting = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();

  constructor() {
    this.w.onmessage = (m) => {
      const p = this.waiting.get(m.data.id);
      if (!p) return;
      this.waiting.delete(m.data.id);
      m.data.ok ? p.ok(m.data.result) : p.fail(new Error(m.data.error));
    };
  }
  private ask<T>(msg: Record<string, unknown>): Promise<T> {
    const id = ++this.n;
    return new Promise((ok, fail) => {
      this.waiting.set(id, { ok, fail });
      this.w.postMessage({ id, ...msg });
    });
  }
  world() { return this.ask<WardWorld>({ type: "world" }); }
  // play the week from one index case, perhaps with one person kept away one day, perhaps under another rule
  week(index: number, away?: Away | null, rule?: Params, text?: string) { return this.ask<{ cases: Case[]; ms: number }>({ type: "week", index, away, rule, text }); }
  // the path back from one person to the index case, read from the graph (CAUGHT_FROM, variable length)
  trace(person: number) { return this.ask<Traced>({ type: "trace", person }); }
  cypher(query: string) { return this.ask<{ rows: any[]; total: number; ms: number }>({ type: "cypher", query }); }
}
