// The ward lives here: the real contact file, read in the browser, built into a Relate graph running in WebAssembly,
// and the week played on it by the spread rule, one Cypher query an hour. Same code as `npm run ward`.
import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import { wasmGraph, type Graph } from "../engine/graph.ts";
import { readContacts, type World } from "../engine/contacts.ts";
import { RULE, type Away, type Params } from "../engine/spread.ts";
import { buildWorld, playWeek, TRACE_CASE } from "../engine/ward.ts";
import contactsUrl from "../ward/hospital_lyon_contacts.dat.gz?url";
import shippedRule from "../rules-ward/spread.cypher?raw";

export type WardRequest =
  | { id: number; type: "world" }
  | { id: number; type: "week"; index: number; away?: Away | null; rule?: Params; text?: string }
  | { id: number; type: "trace"; person: number }
  | { id: number; type: "cypher"; query: string };

let w: World | null = null;
let g: Graph | null = null;
let ruleText = shippedRule;
const ready = (async () => {
  await init({ module_or_path: wasmUrl });
  // the file as published, gzipped (some servers unzip it on the way: then it is text already)
  const bytes = new Uint8Array(await (await fetch(contactsUrl)).arrayBuffer());
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = gz ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text() : new TextDecoder().decode(bytes);
  w = readContacts("ward", text, 0, 13);
  g = wasmGraph(new RelateDb());
  buildWorld(g, w, ruleText);
})();

const timed = <T>(f: () => T) => { const t0 = performance.now(); const r = f(); return { r, ms: performance.now() - t0 }; };

self.onmessage = async (msg: MessageEvent<WardRequest>) => {
  const q = msg.data;
  try {
    await ready;
    let result: unknown;
    if (q.type === "world") result = { people: w!.people, contacts: w!.contacts.map((c) => [c.t, c.a, c.b, c.s]), hours: w!.hours, startHour: w!.startHour, rule: ruleText };
    else if (q.type === "week") {
      // a changed rule is tried on its own graph first: if the Cypher is broken, the ward stays as it was
      if (q.text !== undefined && q.text !== ruleText) {
        const test = wasmGraph(new RelateDb());
        buildWorld(test, w!, q.text, q.rule ?? RULE);
        playWeek(test, w!, q.text, q.index, q.rule ?? RULE, q.away);
        ruleText = q.text;
      }
      const { r, ms } = timed(() => playWeek(g!, w!, ruleText, q.index, q.rule ?? RULE, q.away));
      result = { cases: r.cases, ms };
    } else if (q.type === "trace") {
      result = g!.run(TRACE_CASE, { id: q.person })[0] ?? null;
    } else if (q.type === "cypher") {
      const { r, ms } = timed(() => g!.run(q.query));
      result = { rows: r.slice(0, 200), total: r.length, ms };
    }
    (self as any).postMessage({ id: q.id, ok: true, result });
  } catch (e: any) {
    (self as any).postMessage({ id: q.id, ok: false, error: String(e?.message ?? e) });
  }
};
