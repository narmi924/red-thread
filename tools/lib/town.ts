// Shared by the command-line tools: the rules, the towns, and a fresh Relate graph to play a season in.
import { readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, basename } from "node:path";
import { nodeGraph, wasmGraph, type Graph } from "../../engine/graph.ts";
import { loadRules } from "../../engine/rules.ts";
import { simulate, type ThreadTie, type TownEvent } from "../../engine/sim.ts";
import { growTown } from "./grow.ts";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);

export const rules = loadRules(
  Object.fromEntries(readdirSync(join(root, "rules")).filter((f) => f.endsWith(".cypher"))
    .map((f) => [f, readFileSync(join(root, "rules", f), "utf8")])),
);

// The towns of the experiment, by name. Each is a seed file; the bigger ones are grown by tools/bigtown.ts.
export const TOWNS: Record<string, string> = {
  "37": "town/seed.json",
  "326": "town/streets-10.json",
  "922": "town/streets-30.json",
  "2000": "town/streets-66.json",
};

const seeds = new Map<string, any>();
// town: a name from TOWNS, a path to a seed file, or "bench:<seed>:<streets>" for a town grown on the spot
export function loadSeed(town = "37"): any {
  if (town.startsWith("bench:")) {
    if (!seeds.has(town)) {
      const [, n, streets] = town.split(":").map(Number);
      seeds.set(town, growTown(loadSeed("37"), streets, n));
    }
    return seeds.get(town);
  }
  const path = TOWNS[town] ? join(root, TOWNS[town]) : town;
  if (!seeds.has(path)) seeds.set(path, JSON.parse(readFileSync(path, "utf8")));
  return seeds.get(path);
}
export const benchTown = (seed: number, streets: number) => `bench:${seed}:${streets}`;
export const townName = (path: string) => Object.entries(TOWNS).find(([, p]) => basename(p) === basename(path))?.[0] ?? basename(path, ".json");

let wasmMod: any;
export async function openGraph(kind: "native" | "wasm", path = ":memory:"): Promise<{ g: Graph; close(): void }> {
  if (kind === "wasm") {
    if (!wasmMod) {
      wasmMod = await import("@relate/relate-wasm");
      await wasmMod.default({ module_or_path: readFileSync(require.resolve("@relate/relate-wasm/relate_bg.wasm")) });
    }
    const db = new wasmMod.RelateDb();
    return { g: wasmGraph(db), close: () => db.free() };
  }
  const { Database } = require("@relate/relate");
  if (path !== ":memory:" && existsSync(path)) rmSync(path, { recursive: true, force: true });
  const db = Database.open(path);
  return { g: nodeGraph(db.connect()), close: () => { if (path !== ":memory:") db.checkpoint(); } };
}

// Play one season in a fresh in-memory graph.
export function play(seed: any, ties: ThreadTie[] | [string, string][], opts: { news?: string[] } = {}): TownEvent[] {
  const { Database } = require("@relate/relate");
  const db = Database.open(":memory:");
  const g = nodeGraph(db.connect());
  const threads = ties.map((t: any) => (Array.isArray(t) ? { a: t[0], b: t[1], day: 1 } : t));
  const events = simulate(g, seed, rules, threads, opts).events;

  return events;
}

export const arg = (name: string, d: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : d; };
export const flag = (name: string) => process.argv.includes(`--${name}`);
