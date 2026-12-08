// The town engine: same thread, same history (in Node and in the browser build); every event has a cause;
// cutting the thread takes its events away; a bigger town leaves the old 37 people alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadSeed, play, openGraph, rules, root } from "../tools/lib/town.ts";
import { growTown, checkGrown } from "../tools/lib/grow.ts";
import { simulate, NEWS, TRACE, type TownEvent } from "../engine/sim.ts";

const key = (es: TownEvent[]) => es.map((e) => `${e.day}|${e.kind}|${e.text}|${e.who.join(",")}|${e.causes.join(",")}`).join("\n");
const seed = loadSeed("37");

test("the same thread always gives the same history", () => {
  for (const ties of [[], [["mei", "bo"]]] as [string, string][][]) assert.equal(key(play(seed, ties)), key(play(seed, ties)));
});

test("the browser build (WASM) plays the same season as Node", async () => {
  for (const ties of [[], [["mei", "bo"]]] as [string, string][][]) {
    const { g, close } = await openGraph("wasm");
    const web = simulate(g, seed, rules, ties.map(([a, b]) => ({ a, b, day: 1 }))).events;
    close();
    assert.equal(key(web), key(play(seed, ties)));
  }
});

test("the quick way of passing news on gives the same history as the plain one", () => {
  for (const ties of [[["mei", "bo"]], [["mei", "hao"]], [["lu", "shu"]]] as [string, string][][])
    assert.equal(key(play(seed, ties)), key(play(seed, ties, { news: [NEWS] })), ties.join());
  const s10 = loadSeed("326");
  assert.equal(key(play(s10, [])), key(play(s10, [], { news: [NEWS] })));
});

test("every event pulls back to a thread or to a piece of backstory", () => {
  const backstory = new Set(seed.backstory.map((b: any) => b.id));
  for (const ties of [[], [["mei", "bo"]], [["ping", "yan"]]] as [string, string][][]) {
    const es = play(seed, ties);
    const byId = new Map(es.map((e) => [e.id, e]));
    const known = new Map<string, boolean>();
    const roots = (id: string): boolean => {
      if (id.startsWith("t") || backstory.has(id)) return true;
      if (known.has(id)) return known.get(id)!;
      known.set(id, false); // a cause that loops back on itself does not count
      const e = byId.get(id);
      const ok = !!e && e.causes.length > 0 && e.causes.every(roots);
      known.set(id, ok);
      return ok;
    };
    for (const e of es) assert.ok(roots(e.id), `${e.id} ${e.text}`);
  }
});

test("cut the thread, and the chain it caused does not happen", async () => {
  const { g } = await openGraph("native");
  const s = simulate(g, seed, rules, [{ a: "mei", b: "bo", day: 1 }]);
  const fire = s.events.find((e) => e.kind === "fire");
  assert.ok(fire, "Mei and Bo's season has a fire");
  const chain: string[] = g.run(TRACE, { id: fire!.id })[0].chain;
  assert.ok(chain.length >= 5);
  const untied = new Set(play(seed, []).map((e) => `${e.day}|${e.text}`));
  const byId = new Map(s.events.map((e) => [e.id, e]));
  for (const id of chain.filter((x) => !x.startsWith("t"))) assert.ok(!untied.has(`${byId.get(id)!.day}|${byId.get(id)!.text}`), byId.get(id)!.text);
});

test("a bigger town leaves the original 37 people's season unchanged", () => {
  const core = loadSeed("37");
  const grown = checkGrown(core, growTown(core, 2, 7));
  assert.ok(grown.same, grown.firstDiff);
  assert.equal(grown.bad.length, 0);
  const shipped = checkGrown(core, JSON.parse(readFileSync(join(root, "town", "streets-10.json"), "utf8")));
  assert.ok(shipped.same, shipped.firstDiff);
  assert.equal(shipped.bad.length, 0);
});

test("a different seed grows a different town", () => {
  const core = loadSeed("37");
  const a = growTown(core, 2, 7), b = growTown(core, 2, 8);
  assert.notDeepEqual(a.people.map((p: any) => p.id), b.people.map((p: any) => p.id));
  assert.deepEqual(growTown(core, 2, 7), a);
});
