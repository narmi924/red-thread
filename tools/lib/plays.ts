// Playing a season takes from a fraction of a second (37 people) to most of a minute (2,000), and blocks the
// process while it runs. Long-running tools play seasons in child processes instead, and remember the result:
// the same town and the same thread always give the same season.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./town.ts";
import type { TownEvent } from "../../engine/sim.ts";

const cacheDir = join(root, ".cache", "seasons");
const inflight = new Map<string, Promise<TownEvent[]>>();
let running = 0;
const queue: (() => void)[] = [];
const MAX = 6;

// town: a name from TOWNS, or "bench:<seed>:<streets>" for a town grown on the spot
export function season(town: string, tie: [string, string] | null): Promise<TownEvent[]> {
  const key = `${town.replace(/[^a-z0-9]/gi, "_")}/${tie ? [...tie].sort().join("+") : "none"}`;
  const file = join(cacheDir, `${key}.json`);
  if (existsSync(file)) return Promise.resolve(JSON.parse(readFileSync(file, "utf8")));
  if (inflight.has(key)) return inflight.get(key)!;
  const p = new Promise<TownEvent[]>((ok, fail) => {
    const go = () => {
      running++;
      const child = spawn(process.execPath, [join(root, "tools", "judge.ts"), "--town", town, "--events", ...(tie ? ["--tie", tie[0], tie[1]] : [])], { stdio: ["ignore", "pipe", "pipe"] });
      let out = "", err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("close", (code) => {
        running--;
        queue.shift()?.();
        inflight.delete(key);
        if (code !== 0) return fail(new Error(`season ${key} failed: ${err.slice(-400)}`));
        const events = JSON.parse(out);
        mkdirSync(join(cacheDir, key.split("/")[0]), { recursive: true });
        // written whole, then moved into place, so another runner never reads half a file
        writeFileSync(`${file}.${process.pid}`, out);
        try { renameSync(`${file}.${process.pid}`, file); } catch { /* another runner put the same season there first */ }
        ok(events);
      });
    };
    running < MAX ? go() : queue.push(go);
  });
  inflight.set(key, p);
  return p;
}

// What a thread changes: the events of its season that the untouched season does not have, and the other way round.
export async function changes(town: string, tie: [string, string]) {
  const [base, ev] = await Promise.all([season(town, null), season(town, tie)]);
  const k = (e: TownEvent) => `${e.day}|${e.text}`;
  const was = new Set(base.map(k)), now = new Set(ev.map(k));
  return { events: ev, fresh: ev.filter((e) => !was.has(k(e))), gone: base.filter((e) => !now.has(k(e))) };
}
