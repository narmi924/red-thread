// The ward and the school: the rule played in Relate gives the same week as plain TypeScript and as the Python
// script in ward/, in Node and in the browser build; every question's answers keep the person clear, and the
// obvious move does or does not, as the question file says.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { openGraph, root } from "../tools/lib/town.ts";
import { readWorld, spreadRule } from "../ward/read.ts";
import { DAYS, dayOf } from "../engine/contacts.ts";
import { spread, chain, RULE, type Week } from "../engine/spread.ts";
import { buildWorld, playWeek, TRACE_CASE } from "../engine/ward.ts";
import type { Question } from "../tools/lib/wardgoals.ts";

const key = (wk: Week) => wk.cases.map((c) => `${c.id}@${c.t}<${c.from}`).join(" ");
const fast = process.env.RT_FAST_TEST === "1";
const ward = readWorld("ward");
const questions = (world: string): Question[] => JSON.parse(readFileSync(join(root, "goals", `${world}.json`), "utf8")).questions;
const awayOf = (m: string) => { const [p, d] = m.split(" "); return { person: Number(p), day: DAYS.indexOf(d) }; };

// every third index case here (npm run ward -- --check plays all 75)
test("the ward: index cases give the same week in Relate as in plain TypeScript", async () => {
  const { g, close } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, ward, text);
  const people = ward.people.filter((p, i) => i % (fast ? 10 : 3) === 0 || p.id === 1377);
  for (const p of people) assert.equal(key(playWeek(g, ward, text, p.id)), key(spread(ward, p.id)), `index ${p.id}`);
  // and with someone kept away, and with another rule
  for (const [index, away] of [[1377, "1148 Tue"], [1159, "1207 Wed"], [1393, "1207 Tue"]] as const)
    assert.equal(key(playWeek(g, ward, text, index, RULE, awayOf(away))), key(spread(ward, index, RULE, awayOf(away))), `${index} ${away}`);
  for (const rule of [{ seconds: 600, delay: 12 }, { seconds: 60, delay: 2 }])
    assert.equal(key(playWeek(g, ward, text, 1377, rule)), key(spread(ward, 1377, rule)), JSON.stringify(rule));
  close();
});

test("the school: a few index cases give the same week in Relate as in plain TypeScript", { skip: fast }, async () => {
  const school = readWorld("school");
  const { g, close } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, school, text);
  for (const index of [171, ...new Set(questions("school").map((q) => q.index))].slice(0, 4))
    assert.equal(key(playWeek(g, school, text, index)), key(spread(school, index)), `index ${index}`);
  close();
});

test("the Python script in ward/ gives the same week", { skip: (() => { try { execFileSync("python", ["--version"], { stdio: "ignore" }); return false; } catch { return "no python"; } })() }, () => {
  const py = (args: string[]) => execFileSync("python", [join(root, "ward", "spread.py"), ...args], { encoding: "utf8" })
    .split("\n").map((l) => l.trim()).filter(Boolean).join(" ");
  const ts = (wk: Week) => wk.cases.map((c) => `${c.id} ${c.t} ${c.from ?? "-"}`).join(" ");
  assert.equal(py(["ward", "1377"]), ts(spread(ward, 1377)));
  assert.equal(py(["ward", "1377", "300", "6", "1148", "1"]), ts(spread(ward, 1377, RULE, { person: 1148, day: 1 })));
  assert.equal(py(["ward", "1159", "600", "12"]), ts(spread(ward, 1159, { seconds: 600, delay: 12 })));
});

test("the browser build (WASM) plays the same ward week as Node", async () => {
  const text = spreadRule();
  const { g, close } = await openGraph("wasm");
  buildWorld(g, ward, text);
  const web = playWeek(g, ward, text, 1377);
  const again = playWeek(g, ward, text, 1377, RULE, { person: 1148, day: 1 });
  close();
  assert.equal(key(web), key(spread(ward, 1377)));
  assert.equal(key(again), key(spread(ward, 1377, RULE, { person: 1148, day: 1 })));
});

test("a positive patient pulls back to the index case in Relate, hop by hop", async () => {
  const { g, close } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, ward, text);
  const week = playWeek(g, ward, text, 1377);
  const r = g.run(TRACE_CASE, { id: 1702 })[0];
  close();
  assert.deepEqual([...r.chain].reverse(), chain(week, 1702));
});

for (const world of ["ward", "school"]) {
  test(`every ${world} question: the answers keep the person clear, nothing else is claimed wrongly`, () => {
    const w = world === "ward" ? ward : readWorld(world);
    const qs = questions(world);
    assert.equal(qs.length, world === "ward" ? 24 : 16);
    for (const q of qs) {
      const base = spread(w, q.index);
      const y = base.byId.get(q.target)!;
      assert.equal(y?.t, q.caught, `${q.id}: ${q.target} turns positive at ${q.caught}`);
      assert.deepEqual(chain(base, q.target), q.chain, q.id);
      assert.ok(q.works.length >= 1 && q.works.length <= 4, q.id);
      for (const m of q.works) assert.ok(!spread(w, q.index, RULE, awayOf(m), base).byId.has(q.target), `${q.id}: ${m}`);
      // the obvious move: whoever passed it on, kept away the day they did
      const naive = `${y.from} ${DAYS[dayOf(w, y.t)]}`;
      assert.equal(q.works.includes(naive), q.naive, `${q.id}: ${naive}`);
    }
  });
}

test("every ward question's answers, played again in Relate", { skip: fast }, async () => {
  const { g, close } = await openGraph("native");
  const text = spreadRule();
  buildWorld(g, ward, text);
  for (const q of questions("ward")) {
    assert.equal(playWeek(g, ward, text, q.index).byId.get(q.target)?.t, q.caught, q.id);
    for (const m of q.works) assert.ok(!playWeek(g, ward, text, q.index, RULE, awayOf(m)).byId.has(q.target), `${q.id}: ${m}`);
  }
  close();
});
