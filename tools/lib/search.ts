// The search condition: the town's prose cut into passages, kept in Relate with a vector index and a full-text
// index. Vectors come from a small embedding model that runs on this machine (bge-small-en-v1.5, 384 numbers per
// passage), so anyone can rebuild the store without a key.
//
//   node tools/lib/search.ts --town 922 --build      build .cache/search/922.rl
//   node tools/lib/search.ts --town 922 --q "who owes the boatyard"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { root, loadSeed, arg } from "./town.ts";
import { townPassages } from "./brief.ts";
import { wardPassages } from "./wardbrief.ts";
import { readWorld } from "../../ward/read.ts";

const require = createRequire(import.meta.url);
export const searchStore = (town: string) => join(root, ".cache", "search", `${town.replace(/[^a-z0-9]/gi, "_")}.rl`);
// town: a town's name, or "ward:<index case>" / "school:<index case>" for the contact worlds
const passagesOf = (town: string) => {
  const m = town.match(/^(ward|school):(\d+)$/);
  return m ? wardPassages(readWorld(m[1]), Number(m[2])) : townPassages(loadSeed(town));
};

let embedder: any;
async function embed(texts: string[], query = false): Promise<number[][]> {
  if (!embedder) {
    const { pipeline, env } = await import("@huggingface/transformers");
    env.cacheDir = join(root, ".cache", "models");
    embedder = await pipeline("feature-extraction", "Xenova/bge-small-en-v1.5", { dtype: "q8" });
  }
  // bge asks for this prefix on queries, not on passages
  const input = query ? texts.map((t) => `Represent this sentence for searching relevant passages: ${t}`) : texts;
  const out: number[][] = [];
  for (let i = 0; i < input.length; i += 64) {
    const t = await embedder(input.slice(i, i + 64), { pooling: "cls", normalize: true });
    out.push(...(t.tolist() as number[][]));
  }
  return out;
}

// The contact worlds share all passages but one between index cases: keep their vectors.
async function embedCached(group: string, texts: string[]) {
  const file = join(root, ".cache", "search", `vectors-${group}.json`);
  const known: Record<string, number[]> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const missing = [...new Set(texts.filter((t) => !known[t]))];
  if (missing.length) {
    const vs = await embed(missing);
    missing.forEach((t, i) => (known[t] = vs[i]));
    if (/^(ward|school)$/.test(group)) writeFileSync(file, JSON.stringify(known));
  }
  return texts.map((t) => known[t]);
}

export async function buildSearchStore(town: string, log = console.log) {
  const file = searchStore(town);
  mkdirSync(join(root, ".cache", "search"), { recursive: true });
  if (existsSync(file)) rmSync(file);
  const passages = passagesOf(town);
  const t0 = performance.now();
  const vectors = await embedCached(town.split(":")[0], passages.map((p) => p.text));
  log(`${town}: ${passages.length} passages embedded in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  const { Database } = require("@relate/relate");
  const db = Database.open(file);
  const c = db.connect();
  c.query("CREATE CONSTRAINT IF NOT EXISTS FOR (p:Passage) REQUIRE p.id IS UNIQUE");
  for (let i = 0; i < passages.length; i += 500)
    c.query("UNWIND $rows AS r CREATE (:Passage {id: r.id, kind: r.kind, text: r.text, embedding: r.v})",
      { rows: passages.slice(i, i + 500).map((p, j) => ({ ...p, v: vectors[i + j] })) });
  c.query("CREATE VECTOR INDEX passage_vec FOR (p:Passage) ON (p.embedding) OPTIONS {indexConfig: {`vector.dimensions`: 384, `vector.similarity_function`: 'cosine'}}");
  c.query("CREATE FULLTEXT INDEX passage_text FOR (p:Passage) ON EACH [p.text]");
  db.checkpoint();
  return file;
}

// One search: the k passages closest in meaning, and the k best keyword matches, interleaved without repeats.
export async function openSearch(town: string) {
  const file = searchStore(town);
  // built in a child process: a store this process has written cannot be opened again here
  if (!existsSync(file)) execFileSync(process.execPath, [join(root, "tools", "lib", "search.ts"), "--town", town, "--build"], { stdio: "inherit" });
  const { Database } = require("@relate/relate");
  const c = Database.open(file, { readOnly: true }).connect();
  return async (query: string, k = 8) => {
    k = Math.max(1, Math.min(20, Math.floor(Number(k) || 8)));
    const [v] = await embed([query], true);
    const byMeaning = c.query(
      "MATCH (p:Passage) SEARCH p IN (VECTOR INDEX passage_vec FOR $v LIMIT $k) SCORE AS s RETURN p.id AS id, p.text AS text ORDER BY s DESC",
      { v, k }).rows;
    const words = query.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter((w) => w.length > 1).join(" OR ");
    const byWord = words
      ? c.query("MATCH (p:Passage) SEARCH p IN (FULLTEXT INDEX passage_text FOR $q LIMIT $k) SCORE AS s RETURN p.id AS id, p.text AS text ORDER BY s DESC", { q: words, k }).rows
      : [];
    const out: { id: string; text: string }[] = [];
    for (let i = 0; out.length < k && (i < byMeaning.length || i < byWord.length); i++)
      for (const r of [byMeaning[i], byWord[i]]) if (r && out.length < k && !out.some((o) => o.id === r.id)) out.push(r);
    return out;
  };
}

if (process.argv[1].endsWith("search.ts")) {
  const town = arg("town", "37");
  if (process.argv.includes("--build")) { await buildSearchStore(town); process.exit(0); }
  const s = await openSearch(town);
  for (const r of await s(arg("q", "who owes money to the boatyard"), 6)) console.log(r.id.padEnd(22), r.text.slice(0, 110));
}
