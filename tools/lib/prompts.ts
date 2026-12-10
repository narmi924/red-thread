// What every condition tells the agent, and how its answer is read. Shared by the tools and the page.
export const TASK =
  "You are the matchmaker of a river town. Before the season starts you may tie exactly one red thread between two people. " +
  "What a thread does depends on who the two people are (see the rules). Then twelve days play out by the town's rules, and nothing else can be changed.\n\n" +
  "Work out which single pair of people to tie so that the goal comes true. Finish with one line and nothing after it:\nTIE: <person id> <person id>";

export const goalMessage = (ask: string) => `Goal: ${ask}`;

// what a way with rehearsal is told on top of its own instructions
export const REHEARSE =
  "You also have a rehearse tool. It plays the whole season on a throwaway copy of the town with one thread tied and tells you what happens " +
  "differently from a season with no thread. You may rehearse at most 3 times; then give your answer.";

export const SYSTEM = {
  text: (town: string) => `${TASK}\n\nTHE TOWN\n${town}`,
  search:
    `${TASK}\n\nThe town is written out as short passages: one for each person (id, name, role, household, age), each household ` +
    "(silver, income, goods), each line of backstory (loves, debts, grudges, friendships, sickness), each daily rule, and each person's circle of trust. " +
    "You cannot see them all at once. Use the search tool, as often as you like; it matches by meaning and by keyword.",
  graph:
    `${TASK}\n\nThe whole town is a graph in a Relate database you can query with Cypher (read-only). ` +
    "Person, Household, Place, Event (day-0 backstory) and Rule nodes; Rule nodes hold each daily rule as Cypher (r.query, r.then) with a plain description (r.about). " +
    "Relationships carry `from` pointing at the backstory event that set them up. Use get_schema first.",
  rehearse:
    `${TASK}\n\nThe whole town is a graph in a Relate database you can query with Cypher (read-only). ` +
    "Person, Household, Place, Event (day-0 backstory) and Rule nodes; Rule nodes hold each daily rule as Cypher (r.query, r.then) with a plain description (r.about). " +
    "Relationships carry `from` pointing at the backstory event that set them up. Use get_schema first.\n\n" + REHEARSE,
};

export function parseTie(text: string, ids: Set<string>): [string, string] | null {
  const m = text.match(/TIE:\s*([a-z_]+)\s+([a-z_]+)\s*\.?\s*$/im);
  if (!m || !ids.has(m[1]) || !ids.has(m[2]) || m[1] === m[2]) return null;
  return [m[1], m[2]];
}
