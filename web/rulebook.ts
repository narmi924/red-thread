// The town's rules as the visitor may have edited them: the 46 rule files, plus the news step that runs each
// morning before them. Used by the town worker and by the ledger workers.
import { loadRules, parseRule, type Rule } from "../engine/rules.ts";
import { NEWS } from "../engine/sim.ts";

export const sources = import.meta.glob("../rules/*.cypher", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
export const files = Object.keys(sources).sort().map((k) => k.split("/").pop()!);
export const NEWS_FILE = "00-news";
export const NEWS_TEXT = `// Each morning, news moves one step: from each person to everyone who trusts them.\n// Separate statements with ";" to run more than one.\n${NEWS}`;
export const original: Record<string, string> = {
  ...Object.fromEntries(Object.entries(sources).map(([k, v]) => [k.split("/").pop()!, v.replace(/\r\n/g, "\n")])),
  [NEWS_FILE]: NEWS_TEXT,
};

export type Edits = Record<string, string>; // file -> full text, only for files that differ from the original

// Throws with a short message naming the file when an edited rule cannot be read.
export function rulebook(edits: Edits): { rules: Rule[]; news?: string[] } {
  const rules = loadRules(sources).map((r) => {
    const text = edits[r.file];
    if (text === undefined) return r;
    try { return parseRule(r.file, text); } catch (e: any) { throw new Error(`${r.file}: ${e.message}`); }
  });
  // with edited rules the news step is the plain one (NEWS_FAST leans on how the shipped rules record news)
  if (edits[NEWS_FILE] === undefined) return { rules, news: Object.keys(edits).length ? [NEWS] : undefined };
  const news = edits[NEWS_FILE].split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")
    .split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);
  if (!news.length) throw new Error("the news step is empty");
  return { rules, news };
}
