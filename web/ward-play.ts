// The ward's week as the stage plays it: which hour it is, who is positive by then, who was close to whom that
// hour, and one plain line for the caption. The week itself comes from Relate (web/ward.worker.ts); this only reads it.
import type { Case } from "../engine/spread.ts";

export type Role = "PAT" | "NUR" | "MED" | "ADM";
export type WardPerson = { id: number; role: Role };
export type WardWorld = { people: WardPerson[]; contacts: [number, number, number, number][]; hours: number; startHour: number; rule: string };

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
export const ROLE_WORD: Record<Role, string> = { PAT: "patient", NUR: "nurse", MED: "doctor", ADM: "clerk" };
export const ROLE_PLURAL: Record<Role, string> = { PAT: "patients", NUR: "nurses and aides", MED: "doctors", ADM: "office staff" };

export class Week {
  readonly byHour: [number, number, number][][] = [];
  readonly roleOf: Map<number, Role>;
  cases: Case[] = [];
  byId = new Map<number, Case>();
  constructor(readonly w: WardWorld) {
    this.roleOf = new Map(w.people.map((p) => [p.id, p.role]));
    for (let t = 0; t < w.hours; t++) this.byHour.push([]);
    for (const [t, a, b, s] of w.contacts) this.byHour[t].push([a, b, s]);
  }
  setCases(cases: Case[]) { this.cases = cases; this.byId = new Map(cases.map((c) => [c.id, c])); }
  get index() { return this.cases.find((c) => c.from === null)?.id ?? null; }
  dayOf(t: number) { return Math.floor((t + this.w.startHour) / 24); }
  hourOf(t: number) { return (t + this.w.startHour) % 24; }
  clock(t: number) { return `${DAYS[this.dayOf(t)]} ${String(this.hourOf(t)).padStart(2, "0")}:00`; }
  dayStart(d: number) { return Math.max(0, d * 24 - this.w.startHour); }
  who(id: number) { return `${ROLE_WORD[this.roleOf.get(id)!] ?? "person"} ${id}`; }
  // positive by the end of hour t
  positiveBy(t: number) { return this.cases.filter((c) => c.t <= t); }
  isPositive(id: number, t: number) { const c = this.byId.get(id); return !!c && c.t <= t; }
  canPass(id: number, t: number, delay = 6) { const c = this.byId.get(id); return !!c && (c.from === null || t >= c.t + delay); }
  contactsAt(t: number) { return this.byHour[Math.max(0, Math.min(this.byHour.length - 1, Math.floor(t)))] ?? []; }
  // the line under the stage for hour t
  caption(t: number) {
    const now = this.cases.filter((c) => c.t === t && c.from !== null);
    const clock = this.clock(t);
    if (t === 0 && this.index !== null) return `${clock}. ${cap(this.who(this.index))} brings it onto the ward.`;
    if (!now.length) {
      const n = this.positiveBy(t).length, k = this.contactsAt(t).length;
      return `${clock}. ${k ? `${k} contact${k === 1 ? "" : "s"}` : "No contacts"} this hour. ${n} positive so far.`;
    }
    if (now.length === 1) {
      const c = now[0];
      return `${clock}. ${cap(this.who(c.from!))} has passed it to ${this.who(c.id)}, after ${minutes(c.seconds)} together.`;
    }
    const names = now.slice(0, 4).map((c) => this.who(c.id)).join(", ");
    return `${clock}. ${words(now.length)} more turn positive: ${names}${now.length > 4 ? ", ..." : ""}.`;
  }
  // how it reached one person, from the index case forward, with the hour and the seconds of each step
  chain(id: number) {
    const out: Case[] = [];
    for (let c = this.byId.get(id); c; c = c.from === null ? undefined : this.byId.get(c.from)) out.unshift(c);
    return out;
  }
}

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const minutes = (s: number) => (s < 90 ? `${s} seconds` : `${Math.round(s / 60)} minutes`);
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
export const words = (n: number) => WORDS[n] ?? String(n);

// what keeping one person away changed: who no longer turns positive, and whether the patient stays clear
export function compare(before: Case[], after: Case[], target?: number) {
  const now = new Set(after.map((c) => c.id));
  return {
    before: before.length, after: after.length,
    spared: before.filter((c) => !now.has(c.id)).map((c) => c.id),
    clear: target === undefined ? null : !now.has(target),
  };
}
