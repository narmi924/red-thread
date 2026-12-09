// Real contact records as SocioPatterns publishes them: one line "t i j ..." for every 20-second window
// [t - 20 s, t] in which two people's badges were within about 1.5 m of each other. Here they are added up
// into seconds per pair per clock hour, which is all the spread rule looks at.

export type Contact = { t: number; a: number; b: number; s: number }; // hour t, people a < b, seconds together
export type Person = { id: number; role: string };

export type World = {
  name: string;           // "ward" or "school"
  people: Person[];       // sorted by id
  contacts: Contact[];    // sorted by hour, then a, then b
  hours: number;          // t runs from 0 to hours - 1
  startHour: number;      // clock hour of t = 0, on Monday
};

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const dayOf = (w: Pick<World, "startHour">, t: number) => Math.floor((t + w.startHour) / 24);
export const hourOf = (w: Pick<World, "startHour">, t: number) => (t + w.startHour) % 24;
export const clock = (w: Pick<World, "startHour">, t: number) => `${DAYS[dayOf(w, t)]} ${String(hourOf(w, t)).padStart(2, "0")}:00`;
// the first hour of a day (Monday starts at t = 0)
export const dayStart = (w: Pick<World, "startHour">, d: number) => Math.max(0, d * 24 - w.startHour);

export const ROLE_NAMES: Record<string, string> = { PAT: "patient", NUR: "nurse or nurses' aide", MED: "doctor", ADM: "administrative staff" };

// origin: the time stamp of Monday at startHour:00, in the file's own seconds
export function readContacts(name: string, text: string, origin: number, startHour: number): World {
  const role = new Map<number, string>();
  const sums = new Map<number, number>(); // key: (t * 1e4 + a) * 1e4 + b
  let maxT = 0;
  for (const line of text.split("\n")) {
    const f = line.trim().split(/\s+/);
    if (f.length < 3) continue;
    const stamp = Number(f[0]), i = Number(f[1]), j = Number(f[2]);
    if (f[3]) role.set(i, f[3]);
    if (f[4]) role.set(j, f[4]);
    const t = Math.floor((stamp - 20 - origin) / 3600); // the hour the 20-second window starts in
    const a = Math.min(i, j), b = Math.max(i, j);
    const k = (t * 1e4 + a) * 1e4 + b;
    sums.set(k, (sums.get(k) ?? 0) + 20);
    if (t > maxT) maxT = t;
  }
  const contacts: Contact[] = [...sums].map(([k, s]) => ({ t: Math.floor(k / 1e8), a: Math.floor(k / 1e4) % 1e4, b: k % 1e4, s }))
    .sort((x, y) => x.t - y.t || x.a - y.a || x.b - y.b);
  const people = [...role].map(([id, r]) => ({ id, role: r })).sort((x, y) => x.id - y.id);
  return { name, people, contacts, hours: maxT + 1, startHour };
}

// The compact form the page loads: [t, a, b, seconds] rows.
export const packWorld = (w: World) => ({ name: w.name, startHour: w.startHour, hours: w.hours, people: w.people.map((p) => [p.id, p.role]), contacts: w.contacts.map((c) => [c.t, c.a, c.b, c.s]) });
export const unpackWorld = (j: any): World => ({
  name: j.name, startHour: j.startHour, hours: j.hours,
  people: j.people.map(([id, role]: [number, string]) => ({ id, role })),
  contacts: j.contacts.map(([t, a, b, s]: number[]) => ({ t, a, b, s })),
});
