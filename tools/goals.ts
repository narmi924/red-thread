// Make the goals for the matchmaker test, by playing threads and seeing what each one changes.
//
//   node tools/goals.ts --town 37            every one of the 666 possible threads
//   node tools/goals.ts --town 922           bigger towns: every thread between people on the same or the next street,
//                                            played on that stretch of town; old-town goals come from the 37-person run
//   options: --per-tier 4  --workers 14  --out goals/<town>.json  --raw <file>  --pairs-per-district <n> (sample)
//
// 1. Play each thread. Anything in that season that does not happen without a thread is a candidate goal
//    ("make it happen"); anything that happens without a thread and stops happening is one too ("stop it").
// 2. For each candidate, note how many threads meet it and the shortest chain of causes from the event back to
//    the thread. Chains of 1-2, 3-4, 5-6 and 7+ steps are the four tiers.
// 3. Draw goals per tier with a fixed seed, threads that less than 1% of threads meet first.
// 4. In a bigger town, play one thread that meets each drawn goal in the whole town, and keep it only if the goal
//    is met there and is not met with no thread.
// The goals are fixed before any model is asked, written to goals/, and never changed afterwards.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { loadSeed, play, arg, root, TOWNS } from "./lib/town.ts";
import { sigsOf, depths, subjectOf, sentence, tierOf, usable, meets, rng, type Goal } from "./lib/goals.ts";
import type { TownEvent } from "../engine/sim.ts";

type Diff = { a: string; b: string; happen: [string, number][]; prevent: [string, number][] };

// ---- what one thread changes, compared with the untouched season
export function diff(base: TownEvent[], events: TownEvent[], a: string, b: string): Diff {
  const baseSigs = new Set(base.flatMap(sigsOf));
  const d = depths(events);
  const now = new Map<string, number>();
  for (const e of events) for (const s of sigsOf(e)) now.set(s, Math.min(now.get(s) ?? Infinity, d.get(e.id)!));
  const happen: [string, number][] = [];
  for (const [s, dep] of now) if (!baseSigs.has(s) && usable(s, "happen") && dep < Infinity) happen.push([s, dep]);
  const prevent: [string, number][] = [];
  const caused = events.filter((e) => d.get(e.id)! < Infinity);
  const maxDepth = Math.max(0, ...caused.map((e) => d.get(e.id)!));
  for (const s of baseSigs) {
    if (now.has(s) || !usable(s, "prevent")) continue;
    // the nearest event of this season, caused by the thread, that touches whoever the goal is about
    const subj = new Set(subjectOf(s));
    const touching = caused.filter((e) => e.who.some((w) => subj.has(w)) || subj.has(e.at) || (e.key ?? "").split(/[+>~]/).some((k) => subj.has(k)));
    prevent.push([s, touching.length ? Math.min(...touching.map((e) => d.get(e.id)!)) : maxDepth + 1]);
  }
  return { a, b, happen, prevent };
}

// ---- a stretch of a bigger town: the old town plus a few neighbouring streets
const streetOf = (id: string) => { const m = id.match(/^s(\d+)_/); return m ? Number(m[1]) : 0; };
export function stretch(big: any, streets: Set<number>) {
  const houses = big.households.filter((h: any) => streets.has(streetOf(h.id)));
  const hid = new Set(houses.map((h: any) => h.id));
  const people = big.people.filter((p: any) => hid.has(p.house));
  const ids = new Set([...hid, ...people.map((p: any) => p.id)]);
  return {
    ...big,
    places: big.places.filter((p: any) => streets.has(streetOf(p.id))),
    next: big.next.filter((n: string[]) => streets.has(streetOf(n[0])) && streets.has(streetOf(n[1]))),
    households: houses,
    people,
    backstory: big.backstory.map((b: any) => ({
      ...b,
      rels: (b.rels ?? []).filter((r: any) => ids.has(r.a) && ids.has(r.b)),
      set: (b.set ?? []).filter((s: any) => ids.has(s.id)),
    })),
    trust: big.trust.filter((t: string[]) => ids.has(t[0]) && ids.has(t[1])),
  };
}

// ---- child process: play a batch of threads on one town or stretch and report the differences
if (process.argv.includes("--job")) {
  const job = JSON.parse(readFileSync(arg("job", ""), "utf8"));
  const big = loadSeed(job.town);
  const seed = job.streets ? stretch(big, new Set(job.streets)) : big;
  const base = play(seed, []);
  const out: Diff[] = job.pairs.map(([a, b]: [string, string]) => diff(base, play(seed, [[a, b]]), a, b));
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
}

async function pool(jobs: any[], workers: number, label: string): Promise<Diff[]> {
  const dir = join(root, ".cache", "goaljobs");
  mkdirSync(dir, { recursive: true });
  const results: Diff[] = [];
  let next = 0, done = 0;
  const t0 = Date.now();
  const one = () => new Promise<void>((resolve, reject) => {
    const i = next++;
    if (i >= jobs.length) return resolve();
    const file = join(dir, `${label.replace(/[^a-z0-9_-]/gi, "_")}-${i}.json`);
    const outFile = file.replace(/\.json$/, ".out.json");
    const spec = JSON.stringify(jobs[i]);
    // a batch already played with exactly this job is read back, so an interrupted run picks up where it stopped
    if (existsSync(outFile) && existsSync(file) && readFileSync(file, "utf8") === spec) {
      results.push(...JSON.parse(readFileSync(outFile, "utf8")));
      done++;
      return one().then(resolve, reject);
    }
    writeFileSync(file, spec);
    const child = spawn(process.execPath, [join(root, "tools", "goals.ts"), "--job", file], { stdio: ["ignore", "pipe", "inherit"] });
    let buf = "";
    child.stdout.on("data", (d) => (buf += d));
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`job ${i} failed`));
      writeFileSync(outFile, buf);
      results.push(...JSON.parse(buf));
      done++;
      if (done % Math.max(1, Math.floor(jobs.length / 20)) === 0 || done === jobs.length)
        console.log(`  ${label}: ${done}/${jobs.length} batches, ${Math.round((Date.now() - t0) / 1000)} s`);
      one().then(resolve, reject);
    });
  });
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, one));
  return results;
}

const chunk = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

// ---- gather candidates from the differences
type Cand = { sig: string; mode: "happen" | "prevent"; sols: [string, string, number][] };
function candidates(diffs: Diff[]) {
  const c = new Map<string, Cand>();
  for (const d of diffs)
    for (const mode of ["happen", "prevent"] as const)
      for (const [sig, dep] of d[mode]) {
        const k = `${mode}|${sig}`;
        if (!c.has(k)) c.set(k, { sig, mode, sols: [] });
        c.get(k)!.sols.push([d.a, d.b, dep]);
      }
  return c;
}

export async function makeGoals(town: string, opts: { perTier?: number; workers?: number; rawOut?: string; seedFile?: string; perDistrict?: number; log?: (s: string) => void } = {}) {
  const log = opts.log ?? console.log;
  const perTier = opts.perTier ?? 4;
  const workers = opts.workers ?? 14;
  const townRef = opts.seedFile ?? town;
  const seed = loadSeed(townRef);
  const core = loadSeed("37");
  const coreIds = new Set<string>([...core.people.map((p: any) => p.id), ...core.households.map((h: any) => h.id), ...core.places.map((p: any) => p.id)]);
  const big = seed.people.length > core.people.length;
  const t0 = Date.now();

  // 1. play threads
  let diffs: Diff[];
  let tried: number;
  const coreRaw = join(root, ".cache", "goals-raw-37.json");
  if (!big) {
    const ids: string[] = seed.people.map((p: any) => p.id);
    const pairs: [string, string][] = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([ids[i], ids[j]]);
    diffs = await pool(chunk(pairs, 24).map((p) => ({ town: townRef, pairs: p })), workers, `t${town}`);
    tried = pairs.length;
  } else {
    // old-town threads: the old town is the same 37 people, so its candidates come from the 37-person run
    if (!existsSync(coreRaw)) await makeGoals("37", { workers, rawOut: coreRaw, log: () => {} });
    const coreDiffs: Diff[] = JSON.parse(readFileSync(coreRaw, "utf8")).diffs;
    // street threads: each pair of neighbouring streets, played on those streets plus the ones either side
    const n = Math.max(...seed.households.map((h: any) => streetOf(h.id)));
    const jobs: any[] = [];
    const R = rng(4242);
    let streetPairs = 0;
    for (let s = 1; s <= n; s++) {
      const nb = s % n + 1;
      const on = (k: number) => seed.people.filter((p: any) => streetOf(p.house) === k).map((p: any) => p.id as string);
      const here = on(s), there = on(nb);
      let pairs: [string, string][] = [];
      for (let i = 0; i < here.length; i++) {
        for (let j = i + 1; j < here.length; j++) pairs.push([here[i], here[j]]);
        if (nb !== s) for (const y of there) pairs.push([here[i], y]);
      }
      if (opts.perDistrict && pairs.length > opts.perDistrict) {
        for (let i = pairs.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pairs[i], pairs[j]] = [pairs[j], pairs[i]]; }
        pairs = pairs.slice(0, opts.perDistrict);
      }
      streetPairs += pairs.length;
      const streets = [0, ...new Set([(s + n - 2) % n + 1, s, nb, nb % n + 1])];
      for (const p of chunk(pairs, 30)) jobs.push({ town: townRef, streets, pairs: p });
    }
    log(`${town}: ${streetPairs} street threads in ${jobs.length} batches`);
    diffs = [...coreDiffs, ...(await pool(jobs, workers, `t${town}`))];
    tried = coreDiffs.length + streetPairs;
  }
  if (opts.rawOut) writeFileSync(opts.rawOut, JSON.stringify({ town, tried, diffs }));
  log(`${town}: played ${tried} threads in ${Math.round((Date.now() - t0) / 1000)} s`);

  // 2. candidates, by tier
  const base = play(seed, []);
  const all = [...candidates(diffs).values()]
    .filter((c) => {
      // a goal that names two people is no test if tying those two is itself an answer
      const subj = subjectOf(c.sig);
      return !(subj.length === 2 && c.sols.some(([a, b]) => (a === subj[0] && b === subj[1]) || (a === subj[1] && b === subj[0])));
    })
    .map((c) => {
      const steps = Math.min(...c.sols.map((s) => s[2]));
      const where = subjectOf(c.sig).every((x) => coreIds.has(x) || ["lit", "dark"].includes(x)) ? "old town" : "new streets";
      return { ...c, steps, tier: tierOf(steps), share: c.sols.length / tried, where };
    })
    .filter((c) => meets({ sig: c.sig, mode: c.mode === "happen" ? "prevent" : "happen" }, base)); // not already true with no thread
  const byTier = [1, 2, 3, 4].map((t) => all.filter((c) => c.tier === t));
  log(`${town}: ${all.length} candidate goals; by tier ${byTier.map((x) => x.length).join(" / ")}`);

  // 3. draw, rare ones first; in a bigger town half the goals are on the new streets
  const R = rng(20261201 + Number(town.replace(/\D/g, "") || 0));
  const goals: Goal[] = [];
  for (const [ti, pool_] of byTier.entries()) {
    const shuffled = [...pool_].sort((x, y) => x.sig.localeCompare(y.sig) || x.mode.localeCompare(y.mode));
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    const order = [...shuffled.filter((c) => c.share < 0.01), ...shuffled.filter((c) => c.share >= 0.01)];
    const want = big ? { "new streets": Math.ceil(perTier / 2), "old town": Math.floor(perTier / 2) } : { "old town": perTier, "new streets": 0 };
    const picked: typeof order = [];
    const kinds = new Set<string>(), subjects = new Set<string>();
    for (const pass of [0, 1, 2]) {
      for (const c of order) {
        if (picked.length >= perTier || picked.includes(c)) continue;
        const k = c.sig.split(":")[0];
        const subj = subjectOf(c.sig).join();
        if (pass < 2 && picked.filter((p) => p.where === c.where).length >= want[c.where as keyof typeof want]) continue;
        if (pass === 0 && (kinds.has(k) || subjects.has(subj))) continue;
        if (subjects.has(subj)) continue;
        // 4. check it on the whole town with the shortest thread that meets it
        const sols = [...c.sols].sort((x, y) => x[2] - y[2] || x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
        let ok: [string, string, number] | null = null;
        for (const s of sols.slice(0, 3)) {
          const ev = big ? play(seed, [[s[0], s[1]]]) : null;
          if (!ev || meets(c, ev)) { ok = s; break; }
        }
        if (!ok) { log(`  dropped ${c.mode} ${c.sig}: not met on the whole town`); continue; }
        picked.push(c);
        kinds.add(k); subjects.add(subj);
        goals.push({
          id: `t${ti + 1}-${String(picked.length).padStart(2, "0")}`, town, group: "generated", tier: ti + 1, steps: c.steps,
          sig: c.sig, mode: c.mode, kind: k, where: c.where as Goal["where"], ask: sentence(c.sig, c.mode, seed),
          solutions: c.sols.length, tried, share: c.sols.length / tried, example: [ok[0], ok[1]],
        });
      }
    }
    if (picked.length < perTier) log(`  tier ${ti + 1}: only ${picked.length} goals found`);
  }
  return { town, people: seed.people.length, tried, candidates: all.length, byTier: byTier.map((x) => x.length), goals };
}

if (process.argv[1].endsWith("goals.ts") && !process.argv.includes("--job")) {
  const town = arg("town", "37");
  const res = await makeGoals(town, {
    perTier: Number(arg("per-tier", "4")), workers: Number(arg("workers", "15")),
    rawOut: town === "37" ? join(root, ".cache", "goals-raw-37.json") : arg("raw", "") || undefined,
    perDistrict: Number(arg("pairs-per-district", "0")) || undefined,
  });
  const out = arg("out", join(root, "goals", `${town}.json`));
  mkdirSync(join(root, "goals"), { recursive: true });
  writeFileSync(out, JSON.stringify({ ...res, made: new Date().toISOString().slice(0, 10) }, null, 1));
  for (const g of res.goals) console.log(`${g.id} ${String(g.steps).padStart(2)} steps ${(g.share * 100).toFixed(2).padStart(6)}%  ${g.mode.padEnd(7)} ${g.ask}`);
  console.log(`wrote ${out}`);
}
