// Every query the README gives judges to paste runs on the file it names and returns something.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { root } from "../tools/lib/town.ts";

const readme = readFileSync(join(root, "README.md"), "utf8");
// relate --load <file> "<query>"   (one line each; the query sits in double quotes)
const queries = [...readme.matchAll(/^relate --load (\S+\.rl) "(.+)"\s*$/gm)].filter((m) => !m[1].includes("://")) // the line that reads from GitHub needs the published repo
  .map((m) => ({ file: m[1], query: m[2] }));

function relateBin(): string | null {
  for (const bin of [process.env.RELATE_BIN, "relate"].filter(Boolean) as string[]) {
    try { execFileSync(bin, ["--version"], { stdio: "ignore" }); return bin; } catch { /* try the next */ }
  }
  return null;
}
const bin = relateBin();
const require = createRequire(import.meta.url);

function rows(file: string, query: string): unknown[] {
  if (bin) {
    const out = execFileSync(bin, ["--load", join(root, file), "--mode", "envelope", "--max-rows", "0", query], { encoding: "utf8", env: { ...process.env, RELATE_TELEMETRY: "0", DO_NOT_TRACK: "1" } });
    return JSON.parse(out.trim().split("\n").at(-1)!).rows;
  }
  const { Database } = require("@relate/relate");
  return Database.open(join(root, file), { readOnly: true }).connect().query(query).rows;
}

test("the README has queries for town.rl", () => assert.ok(queries.filter((q) => q.file === "town.rl").length >= 3));
test("the README has queries for ward.rl", () => assert.ok(queries.filter((q) => q.file === "ward.rl").length >= 3));

for (const { file, query } of queries) {
  test(`README query on ${file}: ${query.slice(0, 70)}`, { skip: !existsSync(join(root, file)) && `${file} not built yet` }, () => {
    assert.ok(rows(file, query).length > 0, "no rows");
  });
}
