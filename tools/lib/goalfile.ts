// Where each town's goals are kept: goals/<town>.json for the experiment's towns, .cache/bench/ for towns grown by npm run bench.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./town.ts";
import type { Goal } from "./goals.ts";

export const goalFile = (town: string) =>
  town.startsWith("bench:") ? join(root, ".cache", "bench", `${town.slice(6).replace(":", "-")}`, "goals.json") : join(root, "goals", `${town}.json`);

export function loadGoals(town: string): Goal[] {
  const f = goalFile(town);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).goals : [];
}
