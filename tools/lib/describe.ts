// One plain line for each thing an agent asked: what it was looking at, read off the query itself.
const TOPICS: [RegExp, string][] = [
  [/:Rule\b|\bRule\)/, "the rules"],
  [/OWES/, "who owes whom"],
  [/LOVES/, "who loves whom"],
  [/BETROTHED|MARRIED/, "who is promised or married"],
  [/GRUDGE/, "old grudges"],
  [/FEUD/, "which houses are feuding"],
  [/FRIEND/, "who is friends with whom"],
  [/TRUSTS/, "who listens to whom"],
  [/SUPPLIES|carries/, "who supplies whom"],
  [/PARTNER|KIN/, "which houses stand together"],
  [/\bill\b|illness|sick/i, "who is sick"],
  [/silver|income/, "how much silver each house has"],
  [/flammable|lamp oil/i, "what would burn"],
  [/NEXT_TO|:Place/, "which houses stand side by side"],
  [/:Event|backstory/i, "the backstory"],
  [/:Household/, "the households"],
  [/:Person/, "the people"],
];
const KINDS: Record<string, string> = {
  fire: "fire", spread: "fire spreading", elope: "elopement", wedding: "weddings", betrothal: "betrothals", proposal: "proposals",
  callin: "calling in debts", mercy: "mercy to debtors", help: "paying a friend's debt", bargain: "promising a child over a debt",
  jealousy: "jealousy", brawl: "brawls", arrest: "the constable", death: "deaths", cure: "the herbalist", evict: "evictions", ruin: "shops shutting",
  festival: "the twelfth night", reconcile: "making peace", seize: "stripping a shop", meet: "what a thread does",
};

// the ward and the school
const WARD_TOPICS: [RegExp, string][] = [
  [/:Rule\b|\bRule\)|\.query\b/, "the rule"],
  [/positive_t|index_case/, "who turned positive when"],
  [/CONTACT/, "who was close to whom"],
  [/:Person/, "the people"],
];
const isWard = (q: string) => /CONTACT|positive_t|index_case/.test(q);

export function describe(step: { tool: string; input: any }, world = "town"): string {
  if (step.tool === "rehearse" && step.input?.person !== undefined) return `It keeps ${step.input.person} at home on ${step.input.day} and plays the week again on a copy.`;
  if (step.tool === "get_schema") return world === "town" ? "It asks what the town is made of." : "It asks what the graph is made of.";
  if (step.tool === "rehearse") return `It rehearses a thread between ${step.input?.a} and ${step.input?.b} on a copy of the town.`;
  if (step.tool === "search") return `It searches the passages for "${String(step.input?.query ?? step.input ?? "").slice(0, 60)}".`;
  const q = String(typeof step.input === "string" ? step.input : step.input?.statement ?? JSON.stringify(step.input ?? ""));
  if (world !== "town" || isWard(q)) {
    let found = WARD_TOPICS.filter(([re]) => re.test(q)).map(([, s]) => s);
    if (found.length > 1) found = found.filter((s) => s !== "the people"); // every query about contacts names people
    if (found[0] === "the rule") return "It reads the rule.";
    const who = [...new Set([...q.matchAll(/\bid\s*(?::|=)\s*(\d+)|\bIN\s*\[([\d,\s]+)\]/g)].flatMap((m) => (m[1] ?? m[2]).split(/[,\s]+/).filter(Boolean)))].slice(0, 3);
    const topic = found.slice(0, 2).join(" and ") || "the week";
    return who.length ? `It looks at ${topic}, around ${who.join(", ")}.` : `It looks at ${topic}.`;
  }
  const kind = q.match(/kind\s*(?:=|:)\s*'([a-z-]+)'/)?.[1] ?? q.match(/file\s*(?:=|CONTAINS|STARTS WITH)\s*'\d*-?([a-z]+)/)?.[1];
  const found = TOPICS.filter(([re]) => re.test(q)).map(([, s]) => s);
  const who = [...new Set([...q.matchAll(/id\s*(?::|=|IN)\s*\[?'([a-z_]+)'/g)].map((m) => m[1]))].slice(0, 3);
  if (found[0] === "the rules") return kind && KINDS[kind] ? `It reads the rule about ${KINDS[kind]}.` : "It reads the rules.";
  const topic = found.slice(0, 2).join(" and ") || "the town";
  return who.length ? `It looks at ${topic}, around ${who.join(", ")}.` : `It looks at ${topic}.`;
}
