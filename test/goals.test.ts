// Goals: each one is met by the thread it was found with and not by an untouched season, and drawing goals
// twice for the same town gives the same goals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadSeed, play, root, TOWNS } from "../tools/lib/town.ts";
import { meets, meetsAny, CLASSIC, type Goal } from "../tools/lib/goals.ts";
import { makeGoals } from "../tools/goals.ts";

test("each goal of the 37-person town is met by its example thread and not without a thread", () => {
  const seed = loadSeed("37");
  const goals: Goal[] = JSON.parse(readFileSync(join(root, "goals", "37.json"), "utf8")).goals;
  assert.ok(goals.length >= 8);
  const untied = play(seed, []);
  for (const g of goals) {
    assert.ok(!meets(g, untied), `${g.id} is already true with no thread`);
    assert.ok(meets(g, play(seed, [g.example])), `${g.id} is not met by ${g.example.join("+")}`);
  }
});

test("the goals written by hand still work as they did (Mei and Bo set the fire)", () => {
  const seed = loadSeed("37");
  const fire = CLASSIC.find((g) => g.id === "fire")!;
  assert.ok(meetsAny(fire, play(seed, [["mei", "bo"]])));
  assert.ok(!meetsAny(fire, play(seed, [])));
});

for (const town of Object.keys(TOWNS).filter((t) => t !== "37")) {
  test(`the goals of the ${town}-person town hold on the whole town`, { skip: !existsSync(join(root, "goals", `${town}.json`)) || process.env.RT_FAST_TEST === "1" }, () => {
    const seed = loadSeed(town);
    const goals: Goal[] = JSON.parse(readFileSync(join(root, "goals", `${town}.json`), "utf8")).goals;
    // one goal per tier is enough here: a season of the biggest town takes most of a minute
    const sample = [1, 2, 3, 4].map((t) => goals.find((g) => g.tier === t)).filter(Boolean) as Goal[];
    sample.splice(town === "2000" ? 1 : town === "922" ? 2 : 4);
    for (const g of sample) assert.ok(meets(g, play(seed, [g.example])), `${g.id}`);
  });
}

test("drawing goals twice for the same town gives the same goals", async () => {
  const quiet = () => {};
  const log = console.log;
  console.log = quiet; // the worker pool reports progress
  try {
    const a = await makeGoals("bench:3:1", { perTier: 1, perDistrict: 12, workers: 2, log: quiet });
    const b = await makeGoals("bench:3:1", { perTier: 1, perDistrict: 12, workers: 2, log: quiet });
    assert.ok(a.goals.length > 0);
    assert.equal(JSON.stringify(a), JSON.stringify(b));
  } finally {
    console.log = log;
  }
});
