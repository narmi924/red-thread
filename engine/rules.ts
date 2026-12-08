// A rule is a .cypher file: a header, a query that finds what happens today (one row per event),
// and, after a `// then` line, the statements that change the town because it happened.
export type Rule = {
  file: string;
  kind: string;
  spreads: boolean;
  about: string;
  when: string;
  then: string[];
};

export function parseRule(file: string, text: string): Rule {
  const [head, ...rest] = text.replace(/\r\n/g, "\n").split(/^\/\/ then\s*$/m);
  const meta: Record<string, string> = {};
  const about: string[] = [];
  for (const line of head.split("\n")) {
    const m = line.match(/^\/\/\s*(kind|spreads):\s*(.+?)\s*$/);
    if (m) meta[m[1]] = m[2];
    else if (line.startsWith("//")) about.push(line.replace(/^\/\/\s?/, ""));
  }
  const strip = (s: string) => s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n").trim();
  const then = rest.length
    ? strip(rest.join("\n")).split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)
    : [];
  if (!meta.kind) throw new Error(`${file}: missing // kind:`);
  return {
    file,
    kind: meta.kind,
    spreads: meta.spreads === "yes",
    about: about.join(" ").trim(),
    when: strip(head).replace(/;\s*$/, ""),
    then,
  };
}

export function loadRules(sources: Record<string, string>): Rule[] {
  return Object.keys(sources)
    .sort()
    .map((name) => parseRule(name.split("/").pop()!, sources[name]));
}
