// Grow a town: keep the 37 people of town/seed.json exactly as they are, and add streets of households
// around them, each with its own trades, debts, loves, grudges, friendships and sickness.
// The same arguments always give the same town (tools/bigtown.ts writes it to a file; tools/bench.ts grows one in memory).
import { play } from "./town.ts";

export function growTown(core: any, STREETS: number, seedNumber = 7): any {
let state = seedNumber;
  // small seeded random numbers, so the same arguments always give the same town
  const rnd = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const shuffle = <T>(xs: T[]) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  
  const STREET_NAMES = [
    "Kiln Row", "Salt Lane", "Mill Street", "Willow Bend", "Ferry Lane", "Rope Walk", "Pine Street", "Bamboo Lane", "Copper Street",
    "Lotus Lane", "Stone Steps", "Orchard Street", "Heron Lane", "Silk Alley", "Drum Tower Street", "East Dyke", "West Dyke", "Plum Lane",
    "Granary Street", "Fish Market", "Lantern Alley", "Crane Street", "Reed Lane", "Iron Bridge Street", "Cedar Lane", "Moon Gate Street",
    "Pond Lane", "Bell Street", "Clay Lane", "Hill Street", "Sparrow Lane", "Tannery Row",
  ];
  const TRADES = [
    { name: "dye works", role: "dyer", needs: "alum", flammable: false },
    { name: "smithy", role: "smith", needs: "iron", flammable: false },
    { name: "kiln", role: "potter", needs: "clay", flammable: false },
    { name: "bakery", role: "baker", needs: "flour", flammable: false },
    { name: "noodle shop", role: "noodle maker", needs: "flour", flammable: false },
    { name: "tannery", role: "tanner", needs: "bark", flammable: false },
    { name: "paper shop", role: "paper maker", needs: "bamboo", flammable: true },
    { name: "rope walk", role: "rope maker", needs: "hemp", flammable: true },
    { name: "carpenter's yard", role: "carpenter", needs: "timber", flammable: true },
    { name: "salt shop", role: "salt seller", needs: "salt", flammable: false },
    { name: "tofu shop", role: "tofu maker", needs: "beans", flammable: false },
    { name: "inn", role: "innkeeper", needs: "beans", flammable: false },
    { name: "bathhouse", role: "bathhouse keeper", needs: "timber", flammable: false },
  ];
  const LANE_ROLES = ["porter", "washerwoman", "night watchman", "fortune teller", "seamstress", "fisherman", "rag picker", "letter writer", "boatwoman", "widow", "knife grinder", "water carrier"];
  const FIRST = ["bao", "chang", "chun", "da", "de", "fu", "guo", "hai", "hong", "hui", "jia", "jin", "kang", "le", "li", "liang", "lin", "mei", "ming", "qing", "rui", "shao", "shu", "si", "song", "tian", "wen", "xiao", "xin", "ya", "yi", "yong", "yu", "yue", "zhi", "zi"];
  const SECOND = {
    f: ["lan", "hua", "ying", "xiu", "fang", "juan", "na", "qin", "yun", "zhen", "ping", "yan", "xia", "e", "lian", "rong", "yue", "jing"],
    m: ["gang", "jun", "wei", "qiang", "hao", "bin", "long", "feng", "jie", "cheng", "lei", "bo", "tao", "shan", "kai", "peng", "sheng", "dong"],
  };
  
  const taken = new Set<string>(core.people.map((p: any) => p.id));
  function name(sex: "f" | "m") {
    // two-syllable names first; a town of more than about a thousand runs out of them and adds a third
    for (let tries = 0; ; tries++) {
      const id = pick(FIRST) + pick(SECOND[sex]) + (tries >= 400 ? pick(SECOND[sex]) : "");
      if (!taken.has(id)) { taken.add(id); return { id, name: id[0].toUpperCase() + id.slice(1) }; }
    }
  }
  
  type P = { id: string; name: string; role: string; age: number; sex: "f" | "m"; house: string; head?: boolean };
  const places: any[] = [], next: string[][] = [], households: any[] = [], people: P[] = [], backstory: any[] = [], trust: string[][] = [];
  let bn = 0;
  const story = (text: string, extra: Record<string, unknown>) => backstory.push({ id: `bx${++bn}`, text, ...extra });
  
  const streets: { name: string; shops: any[]; lanes: any[]; folk: P[]; carrier: any }[] = [];
  for (let s = 0; s < STREETS; s++) {
    const street = STREET_NAMES[s % STREET_NAMES.length] + (s >= STREET_NAMES.length ? ` ${Math.floor(s / STREET_NAMES.length) + 1}` : "");
    const key = `s${s + 1}`;
    const trades = shuffle(TRADES).slice(0, 5);
    const shops: any[] = [], lanes: any[] = [], folk: P[] = [];
    const spots = [`${key}_yard`, ...trades.map((_, i) => `${key}_shop${i + 1}`), `${key}_lane`];
    spots.forEach((id, i) => places.push({ id, name: i === 0 ? `the cart yard on ${street}` : i === spots.length - 1 ? `the back lane of ${street}` : `${street}`, x: 100 + s * 10 + i }));
    for (let i = 1; i < spots.length; i++) next.push([spots[i - 1], spots[i]]);
  
    const family = (hid: string, role: string, kidsMax: number) => {
      const hs: "f" | "m" = rnd() < 0.7 ? "m" : "f";
      const head = { ...name(hs), role, age: int(40, 62), sex: hs, house: hid, head: true } as P;
      const sp = { ...name(hs === "m" ? "f" : "m"), role: `${head.name}'s ${hs === "m" ? "wife" : "husband"}`, age: head.age + int(-5, 3), sex: hs === "m" ? "f" : "m", house: hid } as P;
      const kids: P[] = [];
      for (let k = int(1, kidsMax); k > 0; k--) {
        const ks: "f" | "m" = rnd() < 0.5 ? "f" : "m";
        kids.push({ ...name(ks), role: `${role}'s ${ks === "f" ? "daughter" : "son"}`, age: int(8, 26), sex: ks, house: hid });
      }
      const out = [head, sp, ...kids];
      if (rnd() < 0.35) { const gs: "f" | "m" = rnd() < 0.6 ? "f" : "m"; out.push({ ...name(gs), role: `${head.name}'s ${gs === "f" ? "mother" : "father"}`, age: int(66, 80), sex: gs, house: hid }); }
      if (rnd() < 0.4) { const ws: "f" | "m" = rnd() < 0.5 ? "f" : "m"; out.push({ ...name(ws), role: rnd() < 0.5 ? "apprentice" : "hired hand", age: int(17, 32), sex: ws, house: hid }); }
      story(`${head.name} and ${sp.name} of ${street} have been married for ${int(15, 30)} years.`, { rels: [{ type: "MARRIED", a: head.id, b: sp.id }] });
      return out;
    };
  
    const carrierId = `${key}_carts`;
    const carrier = { id: carrierId, name: `the cart yard on ${street}`, place: spots[0], silver: int(20, 60), income: int(5, 8), color: "grey", carries: [...new Set(trades.map((t) => t.needs))] };
    households.push(carrier); shops.push(carrier);
    folk.push(...family(carrierId, "carter", 2));
  
    trades.forEach((t, i) => {
      const hid = `${key}_${t.name.replace(/[^a-z]/g, "")}`;
      const h = { id: hid, name: `the ${t.name} on ${street}`, place: spots[i + 1], silver: int(8, 110), income: int(3, 10), color: "grey", flammable: t.flammable, needs: t.needs };
      households.push(h); shops.push(h);
      folk.push(...family(hid, t.role, 3));
    });
    for (let i = int(2, 3); i > 0; i--) {
      const sx: "f" | "m" = rnd() < 0.5 ? "f" : "m";
      const nm = name(sx);
      const hid = `${key}_h_${nm.id}`;
      const h = { id: hid, name: nm.name, place: spots[spots.length - 1], lane: true, color: "grey", silver: int(1, 30) };
      households.push(h); lanes.push(h);
      folk.push({ ...nm, role: pick(LANE_ROLES), age: int(25, 78), sex: sx, house: hid, head: true });
    }
    people.push(...folk);
    streets.push({ name: street, shops, lanes, folk, carrier });
  
    // the carts bring what most of the street's shops need
    const supplied = shops.filter((h) => h.needs && rnd() < 0.75);
    if (supplied.length) story(`The carts on ${street} bring ${supplied.map((h) => `${h.needs} to ${h.name.replace(` on ${street}`, "")}`).join(", ")}.`,
      { rels: supplied.map((h) => ({ type: "SUPPLIES", a: carrierId, b: h.id, props: { goods: h.needs } })) });
  }
  
  const heads = (h: any) => people.find((p) => p.house === h.id && p.head)!;
  const young = (p: P) => p.age >= 16 && p.age <= 30 && !p.head && !/wife|husband/.test(p.role);
  const married = new Set(backstory.flatMap((b) => (b.rels ?? []).filter((r: any) => r.type === "MARRIED").flatMap((r: any) => [r.a, r.b])));
  const lovers = new Set<string>(), loved = new Set<string>();
  
  for (const [s, st] of streets.entries()) {
    const near = [st, streets[(s + 1) % streets.length]];
    // debts between shops, some due this season
    for (let i = int(2, 3); i > 0; i--) {
      const [a, b] = shuffle(near.flatMap((x) => x.shops)).slice(0, 2);
      if (!a || !b || a === b) continue;
      const amount = int(12, 45), due = rnd() < 0.65 ? int(3, 11) : 40;
      story(`${heads(a).name} of ${a.name} borrowed ${amount} strings from ${b.name}${due < 40 ? `. It is due on day ${due}` : ", to be paid next year"}.`,
        { rels: [{ type: "OWES", a: a.id, b: b.id, props: { amount, due } }] });
    }
    // rent owed by someone in the back lane
    const lane = pick(st.lanes), landlord = pick(st.shops);
    if (lane && rnd() < 0.8) {
      const amount = int(4, 9), due = int(5, 10);
      story(`${heads(lane).name} owes ${heads(landlord).name} of ${landlord.name} ${amount} strings of rent, due on day ${due}.`,
        { rels: [{ type: "OWES", a: lane.id, b: landlord.id, props: { amount, due } }] });
    }
    // two unspoken loves
    for (let i = 0; i < 2; i++) {
      const pool = shuffle(near.flatMap((x) => x.folk).filter((p) => young(p) && !married.has(p.id)));
      const a = pool.find((p) => !lovers.has(p.id) && !loved.has(p.id));
      const b = a && pool.find((p) => p.sex !== a.sex && p.house !== a.house && !loved.has(p.id) && !lovers.has(p.id) && Math.abs(p.age - a.age) <= 10);
      if (!a || !b) continue;
      lovers.add(a.id); loved.add(b.id);
      story(`${a.name} (${a.role}) has had eyes only for ${b.name} (${b.role}) since the spring fair, and means to ask for ${b.sex === "f" ? "her" : "him"}.`,
        { rels: [{ type: "LOVES", a: a.id, b: b.id, props: { propose: int(3, 8) } }] });
    }
    // an old grudge, old friendships, a feud between two shops
    const adults = st.folk.filter((p) => p.age >= 18);
    const [g1, g2] = shuffle(adults);
    if (g1 && g2 && g1.house !== g2.house) story(`${g1.name} and ${g2.name} fell out over a cart of ${pick(["firewood", "melons", "bricks", "pigs"])} two winters ago.`, { rels: [{ type: "GRUDGE", a: g1.id, b: g2.id }] });
    for (let i = int(2, 3); i > 0; i--) {
      const pool = shuffle(near.flatMap((x) => x.folk).filter((p) => p.age >= 12));
      const a = pool[0], b = pool.find((p) => p.house !== a.house);
      if (b) story(`${a.name} and ${b.name} ${pick(["fish the same stretch of river", "learned their letters together", "play chess under the bridge", "nursed each other through the flood year"])}.`,
        { rels: [{ type: "FRIEND", a: a.id, b: b.id }, { type: "FRIEND", a: b.id, b: a.id }] });
    }
    if (s % 2 === 0) {
      const [f1, f2] = shuffle(near.flatMap((x) => x.shops)).slice(0, 2);
      if (f1 && f2 && f1 !== f2) story(`${f1.name} and ${f2.name} have not spoken since a quarrel over ${pick(["a boundary wall", "a stolen apprentice", "a bad batch", "a wedding seat"])}.`, { rels: [{ type: "FEUD", a: f1.id, b: f2.id }] });
    }
    // an elder falls sick
    const elder = st.folk.find((p) => p.age >= 66);
    if (elder && rnd() < 0.6) story(`${elder.name} of ${st.name} has had a fever on and off since the rains.`, { set: [{ id: elder.id, props: { ill: int(2, 5), illFrom: `bx${bn + 1}` } }] });
    // who listens to whom on the street; every street's news passes through Old Mo at the teahouse
    for (let i = 0; i < 8; i++) {
      const [a, b] = shuffle(st.folk);
      if (a && b && a.house !== b.house) trust.push([a.id, b.id]);
    }
    trust.push(["mo", pick(st.folk.filter((p) => p.age >= 16)).id]);
  }
  
  for (const h of households) delete h.needs;
  const big = {
    ...core,
    places: [...core.places, ...places],
    next: [...core.next, ...next],
    households: shuffle([...core.households, ...households]),
    people: shuffle([...core.people, ...people]),
    backstory: shuffle([...core.backstory, ...backstory]),
    trust: shuffle([...core.trust, ...trust]),
  };
  return big;
}

// With no thread, the original town must live exactly the same season, and nothing burns or elopes.
export function checkGrown(core: any, big: any) {
  const coreIds = new Set<string>(core.people.map((p: any) => p.id));
  const small = play(core, []);
  const t0 = performance.now();
  const grown = play(big, []);
  const ms = performance.now() - t0;
  const coreOnly = (es: any[]) => es.filter((e) => e.who.length && e.who.every((w: string) => coreIds.has(w))).map((e) => `${e.day} ${e.text}`);
  const a = coreOnly(small), b = coreOnly(grown);
  const same = a.length === b.length && a.every((x, i) => x === b[i]);
  let firstDiff = "";
  if (!same) for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) { firstDiff = `small: ${a[i]}\nbig:   ${b[i]}`; break; }
  const bad = grown.filter((e) => e.kind === "fire" || e.kind === "elope");
  return { same, firstDiff, bad, events: grown, ms };
}
