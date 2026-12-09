// The drawer behind the ward: what the experiment found (two charts and the numbers), the spread rule as Cypher
// with its two numbers to change, and a box to ask the ward's graph anything.
import type { Ward } from "./ward.ts";
import type { Params } from "../engine/spread.ts";
import { wardSuccess, wardCost, wardTable, type WardData } from "./ward-charts.ts";

const LABEL: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "deepseek-flash": "DeepSeek Flash", "gpt-6-luna": "GPT-6 Luna" };
const ORDER = ["claude-haiku-5-5", "deepseek-flash", "gpt-6-luna"];
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
}

export function initWardDrawer(o: {
  ward: Ward; data: WardData;
  person: () => number;
  rule: () => Params;
  replay: (rule: Params, text: string) => Promise<string>;
}) {
  document.getElementById("graphNote")!.textContent =
    "Everything on the chart is a Relate graph running in this tab: 75 people, one CONTACT for each pair of people for each hour they met (4,305), and the rule below, run once for each hour of the week. Every case points to the person it came from.";

  // ---- the experiment
  {
    const root = document.getElementById("agents")!;
    const d = o.data;
    const models = ORDER.filter((m) => d.cells.some((c) => c.model === m));
    const worlds = ["ward", "school"].filter((w) => d.cells.some((c) => c.world === w));
    let model = models[0], world = "ward";
    const pick = el("p", { className: "pick" });
    const c1 = el("div"), c2 = el("div");
    const obvious = el("p", { className: "small" });
    const note = el("p", { className: "small" });
    const tbl = el("div", { className: "numbers", hidden: true });
    const more = el("button", { className: "linkish", textContent: "Show the numbers" });
    more.onclick = () => { tbl.hidden = !tbl.hidden; more.textContent = tbl.hidden ? "Show the numbers" : "Hide the numbers"; };
    const render = () => {
      const ws = worlds.filter((w) => d.cells.some((c) => c.model === model && c.world === w));
      if (!ws.includes(world)) world = ws[0] ?? "ward";
      pick.replaceChildren(
        ...models.map((m) => { const b = el("button", { textContent: LABEL[m] ?? m, className: m === model ? "on" : "" }); b.onclick = () => { model = m; render(); }; return b; }),
        el("br"),
        ...ws.map((w) => { const b = el("button", { textContent: w === "ward" ? "the ward, 75 people" : "a high school, 327 people", className: w === world ? "on" : "" }); b.onclick = () => { world = w; render(); }; return b; }),
      );
      c1.innerHTML = wardSuccess(d, model, world);
      // the questions where keeping away whoever passed it on, the day they did, is not an answer: every model that ran
      const fails = (cond: string) => d.cells.filter((c) => c.world === world && c.cond === cond).reduce((s, c) => ({ met: s.met + c.notObvious.met, n: s.n + c.notObvious.n }), { met: 0, n: 0 });
      const WAY: Record<string, string> = { text: "text", search: "search", graph: "the graph", rehearse: "graph + rehearse" };
      const ways = ["text", "search", "graph", "rehearse"].map((c) => [c, fails(c)] as const).filter(([, r]) => r.n);
      const who = models.filter((m) => d.cells.some((c) => c.model === m && c.world === world)).map((m) => LABEL[m] ?? m);
      obvious.textContent = ways.length
        ? `Where the obvious move fails (keeping away whoever passed it to the patient, the day they did, is not an answer), ${who.length > 1 ? "over every model that ran" : who[0]}: ${ways.map(([c, r], i) => `${WAY[c]} ${r.met} of ${r.n}${i ? "" : " tries"}`).join(", ")}.`
        : "";
      c2.innerHTML = wardCost(d);
      tbl.innerHTML = wardTable(d, model);
      const n = d.cells.filter((c) => c.model === model).reduce((s, c) => s + c.n, 0);
      const pool = (d.pools as any)?.ward;
      note.textContent = `${n} tries by ${LABEL[model] ?? model}. An answer counts only if the week, played again without that person that day, leaves the patient clear.` +
        (pool ? ` Over every first case and every patient who then turns positive (${pool.pairs.toLocaleString("en")} pairs), ${Math.round((pool.none / pool.pairs) * 100)}% could not be saved by keeping any one person at home for one day; the questions are drawn from the rest.` : "");
    };
    const intro = el("p", {
      textContent: "A model is told who brought it in and which patient turns positive, and asked to keep one person at home for one day so that the patient stays clear. It gets the ward one of four ways: the whole week as text; the same text cut into passages it can search; the graph, through Relate's MCP server; or the graph plus a tool that plays the week on a copy, up to three times.",
    });
    if (d.cells.length) {
      render();
      root.append(el("h3", { textContent: "Ask an AI who should stay at home" }), intro, pick,
        el("h4", { textContent: "How often the patient was kept clear, by steps from the first case" }), c1, obvious,
        el("h4", { textContent: "What one try costs as the record gets longer, Claude Haiku 5.5" }), c2,
        el("p", { className: "small", textContent: "Five real contact records, by how long each week is when written out as text. The ward and a high school in Marseille (327 people) were run; a primary school in Lyon (242 people), an office (217) and a conference (403) were only counted, and their text cost is worked out from their length." }),
        note, more, tbl);
    }
  }

  // ---- the rule: one Cypher query, run for each hour; its two numbers are parameters
  {
    const root = document.getElementById("rulesEdit")!;
    const area = el("textarea", { rows: 15, spellcheck: false });
    const secs = el("input", { type: "number", min: "10", max: "3600", step: "10", value: String(o.rule().seconds) });
    const delay = el("input", { type: "number", min: "0", max: "48", step: "1", value: String(o.rule().delay) });
    const info = el("span", { className: "info" });
    const play = el("button", { textContent: "Play the week again" });
    const reset = el("button", { textContent: "As shipped" });
    let shipped = "";
    o.ward.world().then((w) => { shipped = w.rule; area.value = w.rule; });
    play.onclick = async () => {
      info.textContent = "playing…";
      play.disabled = true;
      try {
        info.textContent = await o.replay({ seconds: Number(secs.value) || 300, delay: Number(delay.value) || 0 }, area.value);
        document.getElementById("graph")!.hidden = true;
      } catch (e: any) {
        info.replaceChildren(el("span", { className: "err", textContent: e.message }));
      }
      play.disabled = false;
    };
    reset.onclick = () => { area.value = shipped; secs.value = "300"; delay.value = "6"; info.textContent = ""; };
    root.append(
      el("h3", { textContent: "The rule" }),
      el("p", { textContent: "One Cypher query, run for each hour of the week. $seconds is how long, within one hour, someone has to spend near people who can pass it on; $delay is how many hours after turning positive they can pass it on. Change either, or the query, and the week plays again from the same first case." }),
      el("div", { className: "nums" }, el("label", { textContent: "$seconds, within one hour" }), secs, el("label", { textContent: "$delay, in hours" }), delay),
      area,
      el("div", { className: "run" }, play, reset, info),
    );
  }

  // ---- ask the graph
  const queryEl = document.getElementById("query") as HTMLTextAreaElement;
  const resultEl = document.getElementById("result")!;
  const queryInfo = document.getElementById("queryInfo")!;
  const EXAMPLES: [string, () => string][] = [
    ["Pull the last person you clicked back to the first case", () => `MATCH p = (x:Person {id: ${o.person()}})-[:CAUGHT_FROM*]->(i:Person {index_case: true})\nRETURN [n IN nodes(p) | n.id + ' ' + n.role] AS chain,\n       [r IN relationships(p) | r.t] AS hours, [r IN relationships(p) | r.seconds] AS seconds`],
    ["Who turned positive, and from whom", () => "MATCH (p:Person) WHERE p.positive_t IS NOT NULL\nOPTIONAL MATCH (p)-[k:CAUGHT_FROM]->(s:Person)\nRETURN p.positive_t AS hour, p.id AS id, p.role AS role, s.id AS from_whom, k.seconds AS seconds\nORDER BY hour, id"],
    ["Count the ward, by role", () => "MATCH (p:Person)\nRETURN p.role AS role, count(*) AS people, count(p.positive_t) AS positive_this_week\nORDER BY people DESC"],
    ["Who spent the most time near patients", () => "MATCH (s:Person)-[c:CONTACT]-(:Person {role: 'PAT'}) WHERE s.role <> 'PAT'\nRETURN s.id AS id, s.role AS role, sum(c.seconds) AS seconds_with_patients\nORDER BY seconds_with_patients DESC LIMIT 6"],
    ["Everyone the first case met on Monday", () => "MATCH (a:Person {index_case: true})-[c:CONTACT {day: 'Mon'}]-(b:Person)\nRETURN b.id AS id, b.role AS role, sum(c.seconds) AS seconds, collect(c.at) AS hours\nORDER BY seconds DESC"],
    ["The rule, as stored in the graph", () => "MATCH (r:Rule)\nRETURN r.about AS what_it_does, r.seconds AS seconds, r.delay AS delay, r.query AS cypher"],
    ["The whole graph, counted", () => "MATCH (n) WITH labels(n)[0] AS label, count(*) AS nodes\nRETURN label, nodes ORDER BY nodes DESC"],
  ];
  const ex = document.getElementById("examples")!;
  for (const [label, q] of EXAMPLES) {
    const b = el("button", { textContent: label });
    b.onclick = () => { queryEl.value = q(); run(); };
    ex.append(b);
  }
  queryEl.value = EXAMPLES[2][1]();
  async function run() {
    resultEl.textContent = "";
    queryInfo.textContent = "running…";
    try {
      const r = await o.ward.cypher(queryEl.value.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n"));
      queryInfo.textContent = `${r.total} row${r.total === 1 ? "" : "s"} in ${r.ms.toFixed(1)} ms${r.total > r.rows.length ? `, first ${r.rows.length} shown` : ""}`;
      if (!r.rows.length) return;
      const cols = Object.keys(r.rows[0]);
      const t = document.createElement("table");
      const hr = t.insertRow();
      for (const c of cols) hr.append(el("th", { textContent: c }));
      for (const row of r.rows) {
        const tr = t.insertRow();
        for (const c of cols) { const v = row[c]; tr.insertCell().textContent = Array.isArray(v) ? v.join(", ") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? ""); }
      }
      resultEl.append(t);
    } catch (e: any) {
      queryInfo.textContent = "";
      resultEl.append(el("div", { className: "err", textContent: e.message }));
    }
  }
  document.getElementById("runQuery")!.onclick = run;
  queryEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run(); });
}
