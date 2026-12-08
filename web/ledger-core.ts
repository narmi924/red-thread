// The matchmaker's ledger, as counted by tools/ledger.ts: tie every pair once, play the season, and count how
// each one ends compared with the season nobody touched. The page uses this to recount under edited rules.
import type { TownEvent } from "../engine/sim.ts";

const has = (es: TownEvent[], kind: string, re?: RegExp) => es.some((e) => e.kind === kind && (!re || re.test(e.text)));
export const OUTCOMES: Record<string, (es: TownEvent[]) => boolean> = {
  "a wedding for love": (es) => has(es, "wedding", /Half the street/),
  "a forced wedding": (es) => has(es, "wedding", /did not smile/),
  "an elopement": (es) => has(es, "elope"),
  "a fire": (es) => has(es, "fire"),
  "Granny Lu dies": (es) => has(es, "death"),
  "the wine shop shuts": (es) => has(es, "ruin"),
  "Ning is put out of her room": (es) => has(es, "evict"),
  "the bridge is lit on the twelfth night": (es) => has(es, "festival", /^Lanterns/),
  "someone is locked up": (es) => has(es, "arrest", /locked|chains/),
  "the constable looks away": (es) => has(es, "arrest", /looked the other way/),
};

// How the town stands on the twelfth night (same query as tools/ledger.ts).
export const END_STATE = `
MATCH (a:Person)-[r:BETROTHED|MARRIED]-(b:Person) WHERE a.id < b.id RETURN toLower(type(r)) + ' ' + a.name + ' & ' + b.name AS fact
UNION MATCH (x:Household)-[:FEUD]-(y:Household) WHERE x.id < y.id RETURN 'feud ' + x.name + ' & ' + y.name AS fact
UNION MATCH (h:Household) WHERE h.closed IS NOT NULL RETURN CASE WHEN h.burned IS NOT NULL THEN 'burned ' ELSE 'shut ' END + h.name AS fact
UNION MATCH (h:Household) WHERE h.seized IS NOT NULL RETURN 'stripped ' + h.name AS fact
UNION MATCH (p:Person) WHERE p.away IS NOT NULL AND p.away <> 'jailed' RETURN p.away + ' ' + p.name AS fact
UNION MATCH (e:Event {kind: 'festival'}) RETURN CASE WHEN e.text STARTS WITH 'Lanterns' THEN 'bridge lit' ELSE 'bridge dark' END AS fact`;

export type Ledger = { people: number; threads: number; changed: number; endings: number; flips: Record<string, number>; seconds?: number };

// One thread's season, reduced to what the ledger needs.
export type Ending = { outcomes: Record<string, boolean>; end: string[] };
export const ending = (events: TownEvent[], end: string[]): Ending => ({
  outcomes: Object.fromEntries(Object.entries(OUTCOMES).map(([k, f]) => [k, f(events)])),
  end: [...end].sort(),
});

export function tally(people: number, base: Ending, rows: Ending[]): Ledger {
  const flips: Record<string, number> = Object.fromEntries(Object.keys(OUTCOMES).map((k) => [k, 0]));
  const baseEnd = new Set(base.end);
  const signatures = new Set<string>();
  let changed = 0;
  for (const r of rows) {
    for (const k of Object.keys(OUTCOMES)) if (r.outcomes[k] !== base.outcomes[k]) flips[k]++;
    const end = new Set(r.end);
    if (r.end.some((f) => !baseEnd.has(f)) || base.end.some((f) => !end.has(f))) changed++;
    signatures.add(r.end.join("|"));
  }
  return { people, threads: rows.length, changed, endings: signatures.size, flips };
}

// What the ledger says, in words, for the drawer.
const PHRASE: Record<string, string> = {
  "a wedding for love": "end in a wedding for love", "a forced wedding": "spare Mei her forced wedding",
  "an elopement": "end in an elopement", "a fire": "end in a fire", "Granny Lu dies": "save Granny Lu",
  "the wine shop shuts": "save the wine shop", "Ning is put out of her room": "keep Ning in her room",
  "the bridge is lit on the twelfth night": "light the bridge on the twelfth night",
  "someone is locked up": "keep everyone out of the cells", "the constable looks away": "make the constable look away",
};
export function renderLedger(el: HTMLElement, ledger: Ledger, note = "") {
  const h = document.createElement("h3"); h.textContent = "The matchmaker's ledger";
  const p = document.createElement("p");
  p.textContent = `There are ${ledger.threads} ways to tie one thread between ${ledger.people} people. ${ledger.changed} of them change how the season ends, in ${ledger.endings} different ways. Out of all ${ledger.threads}:`;
  const ul = document.createElement("ul");
  for (const [k, v] of Object.entries(ledger.flips).sort((a, b) => b[1] - a[1])) {
    const li = document.createElement("li");
    li.textContent = `${v} ${PHRASE[k] ?? k}`;
    ul.append(li);
  }
  const n = document.createElement("p"); n.className = "ledgerNote"; n.textContent = note; n.hidden = !note;
  el.replaceChildren(h, n, p, ul);
}
