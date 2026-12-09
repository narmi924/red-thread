// The two charts in the drawer, drawn as plain SVG in ink on paper. Red belongs to the graph (and to the
// thread); text and search are ink. Each line also has its own dash and marker, and its name at its end,
// so nothing depends on telling colours apart.
type Pt = { x: number; y: number | null; tip: string };
type Series = { key: string; label: string; color: string; dash: string; marker: "dot" | "ring" | "square" | "diamond"; points: Pt[] };

export const STYLE: Record<string, Omit<Series, "points" | "key">> = {
  graph: { label: "graph", color: "#c81d12", dash: "", marker: "dot" },
  rehearse: { label: "graph + rehearse", color: "#c81d12", dash: "6 4", marker: "ring" },
  text: { label: "text", color: "#2b160c", dash: "", marker: "square" },
  search: { label: "search", color: "#7d6247", dash: "2 4", marker: "diamond" },
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function lineChart(o: {
  series: Series[]; width?: number; height?: number;
  x: (v: number) => number; xTicks: { v: number; label: string; dy?: number }[];
  yMax: number; yTicks: { v: number; label: string }[];
  note?: { x: number; label: string };
}) {
  const W = o.width ?? 500, H = o.height ?? 230, L = 44, R = 118, T = 12, B = o.xTicks.some((t) => t.dy) ? 42 : 30;
  const px = (v: number) => L + o.x(v) * (W - L - R);
  const py = (v: number) => T + (1 - v / o.yMax) * (H - T - B);
  const parts: string[] = [];
  // recessive grid and axes
  for (const t of o.yTicks) parts.push(`<line x1="${L}" x2="${W - R}" y1="${py(t.v)}" y2="${py(t.v)}" stroke="rgba(43,22,12,.12)"/><text x="${L - 6}" y="${py(t.v) + 4}" text-anchor="end" class="tick">${esc(t.label)}</text>`);
  for (const t of o.xTicks) parts.push(`<text x="${px(t.v)}" y="${H - B + 20 + (t.dy ?? 0)}" text-anchor="middle" class="tick">${esc(t.label)}</text>`);
  parts.push(`<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="rgba(43,22,12,.45)"/>`);
  if (o.note) {
    const x = px(o.note.x);
    parts.push(`<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="rgba(43,22,12,.5)" stroke-dasharray="1 3"/><text x="${x + 4}" y="${T + 10}" class="note">${esc(o.note.label)}</text>`);
  }
  // lines, markers with their numbers on hover, and each line's name at its last point
  const ends: { y: number; s: Series }[] = [];
  for (const s of o.series) {
    const pts = s.points.filter((p) => p.y !== null);
    if (!pts.length) continue;
    const d = pts.map((p, i) => `${i ? "L" : "M"}${px(p.x).toFixed(1)},${py(p.y!).toFixed(1)}`).join(" ");
    parts.push(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-dasharray="${s.dash}" stroke-linejoin="round" stroke-linecap="round"/>`);
    for (const p of pts) {
      const x = px(p.x), y = py(p.y!);
      const m = s.marker === "dot" ? `<circle cx="${x}" cy="${y}" r="4" fill="${s.color}" stroke="#f1e4c5" stroke-width="2"/>`
        : s.marker === "ring" ? `<circle cx="${x}" cy="${y}" r="4" fill="#f1e4c5" stroke="${s.color}" stroke-width="2"/>`
        : s.marker === "square" ? `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${s.color}" stroke="#f1e4c5" stroke-width="1.5"/>`
        : `<path d="M${x},${y - 5}L${x + 5},${y}L${x},${y + 5}L${x - 5},${y}Z" fill="${s.color}" stroke="#f1e4c5" stroke-width="1.5"/>`;
      parts.push(`<g class="pt">${m}<circle cx="${x}" cy="${y}" r="11" fill="transparent"><title>${esc(p.tip)}</title></circle></g>`);
    }
    const last = pts[pts.length - 1];
    ends.push({ y: py(last.y!), s });
  }
  // keep the end labels from landing on each other
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  for (const e of ends) parts.push(`<text x="${W - R + 8}" y="${e.y + 4}" class="lab">${esc(e.s.label)}</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">${parts.join("")}</svg>`;
}

export type Curve = {
  tiers: string[]; towns: { town: string; people: number; chars: number }[];
  cells: { model: string; cond: string; town: string; people: number; met: number; n: number; tiers: { met: number; n: number }[]; cost: number; tokens: number; seconds: number; queries: number; timeouts: number; noAnswer: number }[];
  spend: Record<string, number>; runs: number;
};

const pct = (m: number, n: number) => (n ? Math.round((m / n) * 100) : null);

// Success by chain length, one line per condition, for one model and one town (or all towns together).
export function successChart(c: Curve, model: string, town: string) {
  const series: Series[] = [];
  // tiers no goal fell into (no town had a wish 7 or more causes away) are left off the axis
  const used = c.tiers.map((_, i) => c.cells.some((x) => x.tiers[i].n > 0));
  const keep = c.tiers.map((t, i) => ({ t, i })).filter((x) => used[x.i]);
  for (const cond of ["text", "search", "graph", "rehearse"]) {
    const cells = c.cells.filter((x) => x.model === model && x.cond === cond && (town === "all" || x.town === town));
    if (!cells.length) continue;
    const points = keep.map(({ t: label, i }, k) => {
      const met = cells.reduce((s, x) => s + x.tiers[i].met, 0), n = cells.reduce((s, x) => s + x.tiers[i].n, 0);
      return { x: k, y: pct(met, n), tip: `${STYLE[cond].label}, ${label}: ${met} of ${n} came true` };
    });
    series.push({ key: cond, ...STYLE[cond], points });
  }
  return lineChart({
    series, x: (v) => v / Math.max(1, keep.length - 1), xTicks: keep.map(({ t }, k) => ({ v: k, label: t })),
    yMax: 100, yTicks: [0, 25, 50, 75, 100].map((v) => ({ v, label: `${v}%` })),
  });
}

// Cost of one try against town size, one line per condition. Marks the first town where reading the whole
// town as text costs more than asking the graph.
export function costChart(c: Curve, model: string) {
  const towns = [...c.towns].sort((a, b) => a.people - b.people);
  const lx = (p: number) => Math.log10(p);
  const lo = lx(towns[0]?.people ?? 30) - 0.05, hi = lx(towns.at(-1)?.people ?? 2000) + 0.05;
  const series: Series[] = [];
  let yMax = 0;
  const costAt = (cond: string, t: string) => c.cells.find((x) => x.model === model && x.cond === cond && x.town === t);
  for (const cond of ["text", "search", "graph", "rehearse"]) {
    const points = towns.map((t) => { const x = costAt(cond, t.town); if (x) yMax = Math.max(yMax, x.cost); return { x: t.people, y: x ? x.cost : null, tip: x ? `${STYLE[cond].label}, ${t.people} people: $${x.cost.toFixed(3)} a try, ${Math.round(x.tokens / 1000)}k tokens, ${x.n} tries` : "" }; });
    if (points.some((p) => p.y !== null)) series.push({ key: cond, ...STYLE[cond], points });
  }
  const cross = towns.find((t) => { const a = costAt("text", t.town), b = costAt("graph", t.town); return a && b && a.cost > b.cost; });
  const step = yMax > 0.4 ? 0.1 : yMax > 0.2 ? 0.05 : yMax > 0.08 ? 0.02 : 0.01;
  const top = Math.max(step, Math.ceil((yMax * 1.1) / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  return {
    svg: lineChart({
      series, x: (v) => (lx(v) - lo) / (hi - lo), xTicks: towns.map((t) => ({ v: t.people, label: `${t.people.toLocaleString("en")}` })),
      yMax: top, yTicks: ticks.map((v) => ({ v, label: `$${v.toFixed(2)}` })),
      note: cross ? { x: cross.people, label: "text costs more" } : undefined,
    }),
    cross: cross ?? null,
  };
}

// The same numbers as a table, for anyone who would rather read them.
export function table(c: Curve, model: string) {
  const rows = c.cells.filter((x) => x.model === model).sort((a, b) => a.people - b.people || ["text", "search", "graph", "rehearse"].indexOf(a.cond) - ["text", "search", "graph", "rehearse"].indexOf(b.cond));
  const head = `<tr><th>Town</th><th>Way</th>${c.tiers.map((t) => `<th>${esc(t)}</th>`).join("")}<th>All</th><th>$ a try</th><th>Queries</th></tr>`;
  const body = rows.map((x) => `<tr><td>${x.people.toLocaleString("en")}</td><td>${esc(STYLE[x.cond].label)}</td>${x.tiers.map((t) => `<td>${t.n ? `${t.met}/${t.n}` : ""}</td>`).join("")}<td>${x.met}/${x.n}</td><td>${x.cost.toFixed(3)}</td><td>${x.queries.toFixed(0)}</td></tr>`).join("");
  return `<table>${head}${body}</table>`;
}
