// What the agent is told: the task, and (for the text and search conditions) the town written out as prose.
import { rules } from "./town.ts";
export { TASK, goalMessage, SYSTEM, REHEARSE, parseTie } from "./prompts.ts";

// The town as prose, section by section. The text condition gets all of it at once; the search condition gets
// the same lines as separate passages.
export function townSections(seed: any) {
  const houses = new Map<string, any>(seed.households.map((h: any) => [h.id, h]));
  const people = seed.people.map((p: any) => ({ id: p.id, text: `${p.id}: ${p.name}, ${p.role}, ${houses.get(p.house).name}, ${p.age}` }));
  const households = seed.households.map((h: any) => ({
    id: h.id,
    text: `${h.name}: ${h.silver ?? 0} silver, +${h.income ?? 0} on market days (every ${seed.season.marketEvery} days)${h.carries?.length ? `, carries ${h.carries.join(", ")}` : ""}`,
  }));
  const backstory = seed.backstory.map((b: any) => ({ id: b.id, text: b.text }));
  const ruleLines = rules.map((r) => ({ id: r.file, text: `${r.file}: ${r.about}` }));
  return { people, households, backstory, rules: ruleLines, trust: seed.trust as string[][] };
}

export function townAsText(seed: any) {
  const s = townSections(seed);
  const lines = ["PEOPLE (id: name, role, household, age)"];
  for (const p of s.people) lines.push(`- ${p.text}`);
  lines.push("", "HOUSEHOLDS (silver on hand, income each market day)");
  for (const h of s.households) lines.push(`- ${h.text}`);
  lines.push("", "BACKSTORY");
  for (const b of s.backstory) lines.push(`- ${b.text}`);
  lines.push("", "WHO TRUSTS WHOM (news passes one step a day along these, both ways; everyone also trusts their own household)");
  lines.push(s.trust.map((t) => `${t[0]}-${t[1]}`).join(", "));
  lines.push("", "RULES (run every day in this order)");
  for (const r of s.rules) lines.push(`- ${r.text}`);
  return lines.join("\n");
}

// The same text cut into passages: one per person, household, backstory line and rule, and one per person
// listing whom they trust (the trust section, split up).
export function townPassages(seed: any) {
  const s = townSections(seed);
  const names = new Map<string, string>(seed.people.map((p: any) => [p.id, p.name]));
  const trusts = new Map<string, Set<string>>();
  for (const [a, b] of s.trust) {
    if (!trusts.has(a)) trusts.set(a, new Set());
    if (!trusts.has(b)) trusts.set(b, new Set());
    trusts.get(a)!.add(b); trusts.get(b)!.add(a);
  }
  return [
    ...s.people.map((p: any) => ({ id: `person:${p.id}`, kind: "person", text: `Person ${p.text}` })),
    ...s.households.map((h: any) => ({ id: `household:${h.id}`, kind: "household", text: `Household ${h.text}` })),
    ...s.backstory.map((b: any) => ({ id: `backstory:${b.id}`, kind: "backstory", text: `Backstory: ${b.text}` })),
    ...s.rules.map((r) => ({ id: `rule:${r.id}`, kind: "rule", text: `Rule ${r.text} (rules run every day in file order)` })),
    ...[...trusts].map(([id, set]) => ({
      id: `trust:${id}`, kind: "trust",
      text: `Trust: ${names.get(id)} (${id}) and ${[...set].map((x) => `${names.get(x)} (${x})`).join(", ")} trust each other; news passes one step a day along trust, and everyone also trusts their own household.`,
    })),
  ];
}

