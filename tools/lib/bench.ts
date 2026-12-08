// A test town of your own: grown from a seed number, with its own goals, so a model cannot have seen the answers.
// Shared by npm run bench (a model takes the test) and npm run board (serve the town to your own agent).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { root, loadSeed, benchTown } from "./town.ts";
import { goalFile } from "./goalfile.ts";
import type { Goal } from "./goals.ts";

export type Bench = { town: string; dir: string; people: number; goals: Goal[]; board: () => string };

export async function prepareBench(seedNumber: number, streets: number, o: { perTier?: number; perDistrict?: number; workers?: number; log?: (s: string) => void } = {}): Promise<Bench> {
  const log = o.log ?? ((s: string) => console.error(s));
  const town = benchTown(seedNumber, streets);
  const file = goalFile(town);
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true });
  const seed = loadSeed(town);
  let goals: Goal[];
  if (existsSync(file)) goals = JSON.parse(readFileSync(file, "utf8")).goals;
  else {
    log(`Making goals for a town of ${seed.people.length} people (seed ${seedNumber}, ${streets} new streets). This plays a few thousand seasons and takes a few minutes; it is done once per town.`);
    const { makeGoals } = await import("../goals.ts");
    const res = await makeGoals(town, { perTier: o.perTier ?? 2, perDistrict: o.perDistrict ?? 120, workers: o.workers ?? 4, log });
    writeFileSync(file, JSON.stringify({ ...res, made: new Date().toISOString().slice(0, 10) }, null, 1));
    goals = res.goals;
  }
  const board = () => {
    const f = join(dir, "board.rl");
    if (!existsSync(f)) execFileSync(process.execPath, [join(root, "tools", "season.ts"), "--town", town, "--days", "0", "--save", f], { stdio: "ignore" });
    return f;
  };
  return { town, dir, people: seed.people.length, goals, board };
}
