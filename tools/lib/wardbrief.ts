// What an agent is told about the ward (or the school), in each of the four ways in. Every way gets the same facts:
// the rule, the people and their roles, every pair's seconds together in every hour, and who turned positive when.
import { DAYS, clock, dayOf, dayStart, ROLE_NAMES, type World } from "../../engine/contacts.ts";
import { spread, RULE, type Params } from "../../engine/spread.ts";
import type { Question } from "./wardgoals.ts";

const PLACE: Record<string, (w: World) => string> = {
  ward: (w) => {
    const n = (r: string) => w.people.filter((p) => p.role === r).length;
    return `A geriatric short-stay ward of a university hospital in Lyon, France, 6-10 December 2010: ${w.people.length} people (${n("PAT")} patients, ${n("NUR")} nurses and nurses' aides, ${n("MED")} doctors, ${n("ADM")} administrative staff) wore proximity badges. Roles: PAT patient, NUR nurse or nurses' aide, MED doctor, ADM administrative staff.`;
  },
  school: (w) => `Nine classes of a high school in Marseille, France, 2-6 December 2013: ${w.people.length} students wore proximity badges. Each student's role is their class.`,
};
const WHO: Record<string, string> = { ward: "patient", school: "student" };

function hoursLine(w: World) {
  const marks = [1, 2, 3, 4].map((d) => `t = ${dayStart(w, d)} is ${["Tuesday", "Wednesday", "Thursday", "Friday"][d - 1]} 00:00`);
  return `Hours are numbered t = 0, 1, 2, ... from Monday ${String(w.startHour).padStart(2, "0")}:00; ${marks.join(", ")}; the last hour is t = ${w.hours - 1} (${clock(w, w.hours - 1)}).`;
}

export function task(w: World, rule: Params = RULE) {
  const who = WHO[w.name];
  return (
    `${PLACE[w.name](w)} A contact record says how many seconds two people spent within about 1.5 m of each other during one clock hour (real records). ${hoursLine(w)}\n\n` +
    "A flu-like infection is played over these contacts by one fixed rule:\n" +
    "- The index case can pass it on from t = 0.\n" +
    `- Anyone else who turns positive in hour t can pass it on from hour t + ${rule.delay}.\n` +
    `- A person who is not positive turns positive in hour t if, within that hour, their contact seconds with people who can pass it on add up to ${rule.seconds} or more. Everyone who turns positive in the same hour does so together.\n` +
    "- Once positive, always positive.\n\n" +
    `The task looks back at the week. Suppose one person had been kept away from everyone for one whole calendar day: all of that person's contacts on that day never happen (Monday counts from ${String(w.startHour).padStart(2, "0")}:00). ` +
    `Name the person and the day that would have kept the named ${who} from ever turning positive. Removing contacts changes who turns positive when, so everything after that day plays out again by the rule. ` +
    `You may not pick the ${who} or the index case. At least one answer exists. Finish with one line and nothing after it:\nAWAY: <person id> <Mon|Tue|Wed|Thu|Fri>`
  );
}

const roleOf = (w: World) => new Map(w.people.map((p) => [p.id, p.role]));
export const peopleText = (w: World) => w.people.map((p) => `${p.id} ${p.role}`).join(", ");
export function contactsText(w: World) {
  const byHour = new Map<number, string[]>();
  for (const c of w.contacts) (byHour.get(c.t) ?? byHour.set(c.t, []).get(c.t)!).push(`${c.a}-${c.b} ${c.s}`);
  return [...byHour].map(([t, cs]) => `t=${t} ${clock(w, t)}: ${cs.join(", ")}`).join("\n");
}
export function positivesText(w: World, index: number, rule: Params = RULE) {
  const week = spread(w, index, rule);
  return week.cases.filter((c) => c.id !== index).map((c) => `${c.id} t=${c.t}`).join(", ");
}

// The question as the agent gets it. The text way also gets who turned positive when, here; the others find it.
export function questionText(w: World, q: Pick<Question, "index" | "target">, withPositives: boolean, rule: Params = RULE) {
  const r = roleOf(w);
  const who = WHO[w.name];
  const head = `Index case: ${q.index} (${r.get(q.index)}), positive from t=0.`;
  const pos = withPositives ? `\nWho turned positive in the week as it happened (person t=hour): ${positivesText(w, q.index, rule)}` : "";
  return `${head}${pos}\n${who[0].toUpperCase()}${who.slice(1)} to keep clear: ${q.target}.`;
}

// what a way with rehearsal is told on top of its own instructions
export const REHEARSE_WARD = (w: World) =>
  `You also have a rehearse tool. It plays the week again on a throwaway copy with one person kept away for one whole day, and tells you whether the ${WHO[w.name]} stays clear. You may rehearse at most 3 times; then give your answer.`;

export const SYSTEM_WARD = {
  // the same for every question, so it can be cached
  text: (w: World, rule: Params = RULE) => `${task(w, rule)}\n\nPEOPLE (id role)\n${peopleText(w)}\n\nCONTACTS (by hour; a-b seconds)\n${contactsText(w)}`,
  search: (w: World, rule: Params = RULE) =>
    `${task(w, rule)}\n\nThe people, their contacts and who turned positive when are written out as short passages: one for each person and day (their contacts that day, hour by hour, with seconds), ` +
    "one with the rule, and one listing who turned positive when in the week as it happened. You cannot see them all at once. Use the search tool, as often as you like; it matches by meaning and by keyword.",
  graph: (w: World, rule: Params = RULE) =>
    `${task(w, rule)}\n\nThe people, every contact and who turned positive when are in a graph in a Relate database you can query with Cypher (read-only): ` +
    "Person nodes (id, role, positive_t = the hour they turned positive in the week as it happened, null if never; index_case), and CONTACT relationships (t, day, at, seconds), one per pair per hour, stored once with the lower id first, so match them without a direction: (a)-[c:CONTACT]-(b). " +
    "A Rule node holds the rule as Cypher (r.query) with a plain description (r.about). Use get_schema first.",
  rehearse: (w: World, rule: Params = RULE) => `${SYSTEM_WARD.graph(w, rule)}\n\n${REHEARSE_WARD(w)}`,
};

// The search way: one passage per person per day, one for the rule, one for who turned positive when.
export function wardPassages(w: World, index: number, rule: Params = RULE) {
  const r = roleOf(w);
  const name = (id: number) => (w.name === "ward" ? `${id} (${ROLE_NAMES[r.get(id)!] ?? r.get(id)})` : `${id} (class ${r.get(id)})`);
  const lines = new Map<string, Map<number, string[]>>(); // person|day -> hour -> "other seconds"
  for (const c of w.contacts) {
    const d = dayOf(w, c.t);
    for (const [x, y] of [[c.a, c.b], [c.b, c.a]]) {
      const k = `${x}|${d}`;
      const byHour = lines.get(k) ?? lines.set(k, new Map()).get(k)!;
      (byHour.get(c.t) ?? byHour.set(c.t, []).get(c.t)!).push(`${y} ${c.s} s`);
    }
  }
  const out: { id: string; kind: string; text: string }[] = [];
  for (const p of w.people) for (let d = 0; d < DAYS.length; d++) {
    const byHour = lines.get(`${p.id}|${d}`);
    const body = byHour ? [...byHour].map(([t, xs]) => `t=${t} ${clock(w, t)}: ${xs.join(", ")}`).join("; ") : "no contacts";
    out.push({ id: `contacts:${p.id}:${DAYS[d]}`, kind: "contacts", text: `Contacts of ${name(p.id)} on ${DAYS[d]}: ${body}.` });
  }
  out.push({ id: "rule", kind: "rule", text: `The rule: ${task(w, rule).split("\n\n")[1].replace(/\n/g, " ")}` });
  out.push({ id: "positives", kind: "positives", text: `Who turned positive in the week as it happened, index case ${name(index)} from t=0: ${positivesText(w, index, rule)}.` });
  return out;
}

// the last "AWAY: <id> <day>" line of the answer
export function parseAway(text: string, ids: Set<number>): { person: number; day: number } | null {
  const m = [...text.matchAll(/AWAY:\s*\**\s*(\d+)\s+(Mon|Tue|Wed|Thu|Fri)[a-z]*\s*\**\s*\.?\s*$/gim)].at(-1);
  if (!m || !ids.has(Number(m[1]))) return null;
  return { person: Number(m[1]), day: DAYS.findIndex((d) => d.toLowerCase() === m[2].slice(0, 3).toLowerCase()) };
}
