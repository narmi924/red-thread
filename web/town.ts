// Page-side handle on the town worker: every call is a promise.
import type { Season, ThreadTie } from "../engine/sim.ts";

export type Trace = { chain: string[] | null; steps: number; ms: number; query: string; roots: { root: string; kind: string }[] };
export type Heard = { event: string; text: string; day: number; source: string | null }[];

export class Town {
  private w = new Worker(new URL("./town.worker.ts", import.meta.url), { type: "module" });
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
  season(threads: ThreadTie[]) { return this.ask<Season>({ type: "season", threads }); }
  // play under edited rules; on success they become the town's rules until replayed with none
  replay(threads: ThreadTie[], edits: Record<string, string>) { return this.ask<{ before: Season["events"]; after: Season }>({ type: "replay", threads, edits }); }
  trace(event: string) { return this.ask<Trace>({ type: "trace", event }); }
  heard(person: string) { return this.ask<Heard>({ type: "heard", person }); }
  saved() { return this.ask<ThreadTie[]>({ type: "saved" }); }
  save(threads: ThreadTie[]) { return this.ask<number>({ type: "save", threads }); }
  ties() { return this.ask<{ a: string; b: string; type: string; amount: number | null }[]>({ type: "ties" }); }
  cypher(query: string) { return this.ask<{ rows: any[]; ms: number }>({ type: "cypher", query }); }
  board(query: string | null) { return this.ask<{ rows: any[]; ms: number }>({ type: "board", query }); }
}
