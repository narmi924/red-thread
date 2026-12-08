// "Watch an AI try": replay real runs of the matchmaker experiment on the stage. The run that queried the graph
// goes first: every query becomes a line under the stage, and the people its answer named light up. Then it ties
// its thread and the town plays the season. Then the run that read the town as text names its pair, and the same.
// Nothing here calls a model: it plays back what was recorded (web/runs.json, from tools/runsdb.ts).
import type { Actor } from "../stage/cast.ts";

export type Step = { tool: string; said: string; q: string; seen: string[]; error?: boolean };
export type RunLog = { id: string; cond: string; model: string; tie: [string, string] | null; ok: boolean; tries: [string, string][]; seconds: number; cost: number; queries: number; steps: Step[] };
export type Replay = { goal: string; ask: string; tier: number; steps: number; share: number; graph: RunLog; text: RunLog; rehearse?: RunLog; tally: Record<string, { met: number; n: number }> };

export type StageApi = {
  byId: Map<string, Actor>;
  headOf: (a: Actor) => { x: number; y: number };
  W: () => number; H: () => number; zoom: () => number;
  look: (x: number) => void;
  tie: (a: string, b: string) => Promise<void>;
  ghost: (a: string, b: string) => Promise<{ fresh: { day: number; text: string }[]; gone: { day: number; text: string }[] }>;
  mode: () => string;
  skip: () => void;
  reset: () => void;
  caption: (s: string) => void;
  hint: (s: string) => void;
  actions: (b: { label: string; cls?: string; on: () => void }[]) => void;
  events: () => { kind: string; text: string }[];
  snap: (a: string, b: string) => void;
  nameOf: (id: string) => string;
  membersOf: (household: string) => string[];
};

export type Variant = "lamp" | "strings" | "seal";
const RED = "#c81d12";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const name = (api: StageApi, id: string) => api.byId.get(id)?.name ?? id;

export type LiveDeps = {
  wishes: { id: string; ask: string; met: (events: { kind: string; text: string }[]) => boolean }[];
  run: (o: { provider: "openai" | "anthropic" | "deepseek"; model: string; key: string; ask: string; onStep: (s: Step) => void; signal: AbortSignal }) =>
    Promise<{ tie: [string, string] | null; queries: number; tokens: number; text: string }>;
  defaults: Record<string, string>;
};

export function makeAI(api: StageApi, replays: Replay[], variant: Variant, modelLabel: (m: string) => string, liveDeps?: LiveDeps) {
  const picker = document.getElementById("wishes")!;
  const queryEl = document.getElementById("aiQuery")!;
  let lit = new Map<string, number>();   // person id -> when the run last looked at them
  let hand: { x: number; y: number } | null = null;
  let faint: [string, string] | null = null;
  let token = 0;                         // bumps when the visitor leaves, so a replay in flight stops
  let active = false;

  // a household named in an answer lights up the people who live in it
  const expand = (ids: string[]) => [...new Set(ids.flatMap((id) => (api.byId.has(id) ? [id] : api.membersOf(id))))];
  const say = (s: string, q = "") => { api.caption(s); queryEl.textContent = q; queryEl.hidden = !q; };
  const live = (t: number) => t === token;
  const waitPlayed = async (t: number) => { while (live(t) && api.mode() !== "done") await sleep(200); if (live(t)) api.hint(""); };

  function stop() {
    token++; active = false; lit = new Map(); faint = null; hand = null;
    picker.hidden = true; say("");
    document.body.classList.remove("watching");
  }

  function open() {
    stop();
    active = true;
    document.body.classList.add("watching");
    picker.replaceChildren();
    const h = document.createElement("p"); h.className = "lead"; h.textContent = "Pick a wish. You will watch a recorded run try to make it come true.";
    picker.append(h);
    for (const r of replays) {
      const b = document.createElement("button");
      b.innerHTML = "";
      const a = document.createElement("span"); a.textContent = r.ask;
      const s = document.createElement("small");
      s.textContent = r.tier ? `${r.steps} steps from the thread` : "";
      b.append(a, s);
      b.onclick = () => { picker.hidden = true; play(r); };
      picker.append(b);
    }
    if (liveDeps) {
      const lv = document.createElement("button"); lv.className = "close"; lv.textContent = "Try it live with your own key";
      lv.onclick = liveForm;
      picker.append(lv);
    }
    const close = document.createElement("button"); close.className = "close"; close.textContent = "Close";
    close.onclick = () => { stop(); api.hint("Tie a thread between two people."); };
    picker.append(close);
    picker.hidden = false;
    api.hint("");
  }

  async function graphPart(r: Replay, t: number) {
    const run = r.graph;
    api.reset();
    api.actions([{ label: "Skip", on: () => { token++; finish(r, ++token); } }]);
    say(`${modelLabel(run.model)} asks the town's graph. Wish: ${r.ask}`);
    await sleep(2600);
    const per = Math.max(700, Math.min(1900, 16000 / Math.max(1, run.steps.length)));
    for (const [i, s] of run.steps.entries()) {
      if (!live(t)) return;
      const said = s.said.replace(/around (.+)\.$/, (_m, list: string) => `around ${list.split(", ").map(api.nameOf).join(", ")}.`);
      say(`${i + 1}. ${said}`, s.tool === "read_cypher" ? s.q.replace(/\s+/g, " ").slice(0, 180) : "");
      const now = performance.now() / 1000;
      const people = expand(s.seen);
      for (const id of people) lit.set(id, now);
      if (people.length) {
        const xs = people.map((id) => api.byId.get(id)!.x).sort((a, b) => a - b);
        api.look(xs[Math.floor(xs.length / 2)]);
      }
      await sleep(per);
    }
    if (!live(t)) return;
    queryEl.hidden = true;
    if (!run.tie) { say(`It gave no answer (${run.queries} queries).`); await sleep(2500); return; }
    say(`After ${run.queries} queries it ties ${name(api, run.tie[0])} and ${name(api, run.tie[1])}.`);
    await sleep(2200);
    lit = new Map();
    if (!live(t)) return;
    await api.tie(run.tie[0], run.tie[1]);
    await waitPlayed(t);
    if (!live(t)) return;
    say(run.ok ? `It came true. ${r.ask}` : `It did not come true. ${r.ask}`);
  }

  async function textPart(r: Replay, t: number) {
    const run = r.text;
    api.reset();
    say(`The same model, given the town as one long text: ${r.ask}`);
    await sleep(2600);
    if (!live(t)) return;
    if (!run.tie) { say("It gave no answer."); return; }
    say(`It names ${name(api, run.tie[0])} and ${name(api, run.tie[1])}.`);
    await sleep(2000);
    if (!live(t)) return;
    await api.tie(run.tie[0], run.tie[1]);
    await waitPlayed(t);
    if (!live(t)) return;
    say(run.ok ? `It came true. ${r.ask}` : `Nothing like that happened. ${r.ask}`);
  }

  async function rehearsePart(r: Replay, t: number) {
    const run = r.rehearse!;
    api.reset();
    say(`This time it may rehearse: play a thread on a copy of the town, look, and try again. Up to three times.`);
    await sleep(2600);
    let qi = 0;
    for (const [n, pair] of run.tries.entries()) {
      // the queries it made before this rehearsal
      const upto = run.steps.findIndex((s, i) => i >= qi && s.tool === "rehearse");
      for (const s of run.steps.slice(qi, upto < 0 ? undefined : upto).slice(-4)) {
        if (!live(t)) return;
        say(s.said);
        for (const id of expand(s.seen)) lit.set(id, performance.now() / 1000);
        await sleep(900);
      }
      qi = upto + 1;
      if (!live(t)) return;
      lit = new Map();
      faint = pair;
      api.look((api.byId.get(pair[0])!.x + api.byId.get(pair[1])!.x) / 2);
      say(`Rehearsal ${n + 1}: ${name(api, pair[0])} and ${name(api, pair[1])}, on a copy.`);
      const ch = await api.ghost(pair[0], pair[1]);
      await sleep(1200);
      for (const e of ch.fresh.slice(0, 5)) { if (!live(t)) return; say(`day ${e.day}: ${e.text}`); await sleep(1100); }
      if (!live(t)) return;
      api.snap(pair[0], pair[1]);
      faint = null;
      await sleep(900);
    }
    if (!live(t) || !run.tie) return;
    say(`Then it ties ${name(api, run.tie[0])} and ${name(api, run.tie[1])} for real.`);
    await sleep(2000);
    await api.tie(run.tie[0], run.tie[1]);
    await waitPlayed(t);
    if (!live(t)) return;
    say(run.ok ? `It came true. ${r.ask}` : `It did not come true. ${r.ask}`);
  }

  function finish(r: Replay, t: number) {
    if (!live(t)) return;
    if (api.mode() === "playing") api.skip();
    const btn: { label: string; cls?: string; on: () => void }[] = [];
    btn.push({ label: "Graph", on: () => { const k = ++token; graphPart(r, k).then(() => finish(r, k)); } });
    btn.push({ label: "Text", on: () => { const k = ++token; textPart(r, k).then(() => finish(r, k)); } });
    if (r.rehearse) btn.push({ label: "Rehearse", on: () => { const k = ++token; rehearsePart(r, k).then(() => finish(r, k)); } });
    btn.push({ label: "Another wish", on: open });
    btn.push({ label: "Done", on: () => { stop(); api.actions([]); api.hint("Pull any event on the cord to see what caused it."); } });
    api.actions(btn);
    const tl = (c: string) => (r.tally[c]?.n ? `${c} ${r.tally[c].met}/${r.tally[c].n}` : "");
    // one line under the stage: what just happened, then how every recorded try at this wish went
    api.hint("");
    const said = (document.getElementById("caption")?.textContent ?? "").replace(/ Every recorded try.*$/, "");
    api.caption(`${said} Every recorded try at this wish: ${["graph", "text", "rehearse"].map(tl).filter(Boolean).join(", ")}.`.trim());
  }

  async function play(r: Replay) {
    const t = ++token;
    await graphPart(r, t);
    if (!live(t)) return;
    api.actions([{ label: "Now the text", on: async () => { const k = ++token; await textPart(r, k); finish(r, k); } }, { label: "Stop", on: () => finish(r, ++token) }]);
  }

  // drawn every frame, over the puppets and under the threads
  function draw(g: CanvasRenderingContext2D, t: number) {
    if (!active) return;
    const W = api.W(), H = api.H(), z = api.zoom();
    if (faint) {
      const a = api.byId.get(faint[0]), b = api.byId.get(faint[1]);
      if (a && b) {
        const p = api.headOf(a), q = api.headOf(b);
        g.save();
        g.globalAlpha = 0.35 + 0.15 * Math.sin(t * 4);
        g.strokeStyle = RED; g.lineWidth = 3 * z; g.setLineDash([9 * z, 7 * z]);
        g.beginPath(); g.moveTo(p.x, p.y + 60 * z); g.quadraticCurveTo((p.x + q.x) / 2, Math.max(p.y, q.y) + 120 * z, q.x, q.y + 60 * z); g.stroke();
        g.restore();
      }
    }
    if (!lit.size) return;
    const now = performance.now() / 1000;
    // lamp and strings follow the last few answers; seals stay where they were stamped
    const pts = [...lit].map(([id, at]) => ({ a: api.byId.get(id)!, k: variant === "seal" ? Math.max(0.35, 1 - (now - at) / 6) : 1 - (now - at) / 4 }))
      .filter((x) => x.a && !x.a.gone && x.k > 0);
    if (!pts.length) return;
    g.save();
    if (variant === "lamp") {
      // the stage dims, and a pool of lamplight falls on whoever the last answers named
      const off = (draw as any).off ??= document.createElement("canvas");
      if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
      const o = off.getContext("2d")!;
      o.globalCompositeOperation = "source-over";
      o.clearRect(0, 0, W, H);
      o.fillStyle = "rgba(14,8,4,0.62)";
      o.fillRect(0, 0, W, H * 0.86);
      o.globalCompositeOperation = "destination-out";
      for (const { a, k } of pts) {
        const h = api.headOf(a);
        const gr = o.createRadialGradient(h.x, h.y + 90 * z, 10 * z, h.x, h.y + 90 * z, 150 * z);
        gr.addColorStop(0, `rgba(0,0,0,${0.95 * k})`); gr.addColorStop(1, "rgba(0,0,0,0)");
        o.fillStyle = gr; o.fillRect(h.x - 160 * z, h.y - 80 * z, 320 * z, 340 * z);
      }
      g.drawImage(off, 0, 0);
      g.globalCompositeOperation = "screen";
      for (const { a, k } of pts) {
        const h = api.headOf(a);
        const gr = g.createRadialGradient(h.x, h.y + 60 * z, 4, h.x, h.y + 60 * z, 120 * z);
        gr.addColorStop(0, `rgba(255,196,110,${0.28 * k})`); gr.addColorStop(1, "rgba(255,170,60,0)");
        g.fillStyle = gr; g.fillRect(h.x - 130 * z, h.y - 70 * z, 260 * z, 260 * z);
      }
    } else if (variant === "strings") {
      // fine ink strings run down from a hand above the stage to everyone the answers named
      const cx = pts.reduce((s, p) => s + api.headOf(p.a).x, 0) / pts.length;
      hand = hand ? { x: hand.x + (cx - hand.x) * 0.06, y: H * 0.16 } : { x: cx, y: H * 0.16 };
      g.lineWidth = 1.4 * z;
      for (const { a, k } of pts) {
        const h = api.headOf(a);
        g.strokeStyle = `rgba(43,22,12,${0.25 + 0.6 * k})`;
        g.beginPath(); g.moveTo(hand.x, hand.y); g.quadraticCurveTo((hand.x + h.x) / 2, (hand.y + h.y) / 2 + 30 * z, h.x, h.y - 6 * z); g.stroke();
        g.fillStyle = `rgba(43,22,12,${0.4 + 0.5 * k})`;
        g.beginPath(); g.arc(h.x, h.y - 6 * z, 3.2 * z, 0, 7); g.fill();
      }
      g.fillStyle = "rgba(43,22,12,.85)";
      g.beginPath(); g.arc(hand.x, hand.y, 6 * z, 0, 7); g.fill();
    } else {
      // a small red seal is stamped over each person the first time an answer names them, and stays
      g.globalCompositeOperation = "multiply";
      for (const { a, k } of pts) {
        const h = api.headOf(a);
        const s = 15 * z, y = h.y - 34 * z;
        g.globalAlpha = 0.55 + 0.45 * k;
        g.fillStyle = RED;
        g.fillRect(h.x - s / 2, y - s / 2, s, s);
        g.globalCompositeOperation = "source-over";
        g.strokeStyle = "rgba(241,228,197,.85)"; g.lineWidth = 1.2 * z;
        g.strokeRect(h.x - s / 2 + 2.5 * z, y - s / 2 + 2.5 * z, s - 5 * z, s - 5 * z);
        g.globalCompositeOperation = "multiply";
      }
    }
    g.restore();
  }

  // ---- live, with the visitor's own key
  function liveForm() {
    const d = liveDeps!;
    picker.replaceChildren();
    const lead = document.createElement("p"); lead.className = "lead";
    lead.textContent = "Your model gets the same task and the same two tools as in the experiment (get_schema and read_cypher), answered by this town's Relate graph, running in this tab. Your key goes from this tab straight to the provider and is not stored.";
    const f = document.createElement("form"); f.className = "live";
    const prov = document.createElement("select");
    for (const [v, l] of [["openai", "OpenAI"], ["anthropic", "Anthropic"], ["deepseek", "DeepSeek"]]) prov.append(new Option(l, v));
    const model = document.createElement("input"); model.value = d.defaults.openai; model.setAttribute("aria-label", "Model");
    prov.onchange = () => { model.value = d.defaults[prov.value]; };
    const key = document.createElement("input"); key.type = "password"; key.placeholder = "API key"; key.autocomplete = "off"; key.required = true;
    const wish = document.createElement("select");
    for (const w of d.wishes) wish.append(new Option(w.ask, w.id));
    const go = document.createElement("button"); go.type = "submit"; go.textContent = "Run";
    const back = document.createElement("button"); back.type = "button"; back.className = "close"; back.textContent = "Back"; back.onclick = open;
    const row = (label: string, el: HTMLElement) => { const l = document.createElement("label"); l.append(Object.assign(document.createElement("span"), { textContent: label }), el); return l; };
    f.append(row("Provider", prov), row("Model", model), row("Key", key), row("Wish", wish), go, back);
    f.onsubmit = (e) => { e.preventDefault(); const w = d.wishes.find((x) => x.id === wish.value)!; picker.hidden = true; liveRun(prov.value as any, model.value.trim(), key.value.trim(), w); key.value = ""; };
    picker.append(lead, f);
  }

  async function liveRun(provider: "openai" | "anthropic" | "deepseek", model: string, key: string, w: LiveDeps["wishes"][number]) {
    const t = ++token;
    const ac = new AbortController();
    api.reset();
    api.actions([{ label: "Stop", on: () => { ac.abort(); token++; stop(); api.actions([]); api.hint("Tie a thread between two people."); } }]);
    say(`${model} is reading the town's graph. Wish: ${w.ask}`);
    let n = 0;
    try {
      const res = await liveDeps!.run({
        provider, model, key, ask: w.ask, signal: ac.signal,
        onStep: (s) => {
          if (!live(t)) return;
          n++;
          const said = s.said.replace(/around (.+)\.$/, (_m, list: string) => `around ${list.split(", ").map(api.nameOf).join(", ")}.`);
          say(`${n}. ${said}`, s.q.replace(/\s+/g, " ").slice(0, 180));
          const now = performance.now() / 1000;
          const people = expand(s.seen);
          for (const id of people) lit.set(id, now);
          if (people.length) { const xs = people.map((id) => api.byId.get(id)!.x).sort((a, b) => a - b); api.look(xs[Math.floor(xs.length / 2)]); }
        },
      });
      if (!live(t)) return;
      queryEl.hidden = true;
      lit = new Map();
      if (!res.tie) { say(`It did not name a pair (${res.queries} queries, ${Math.round(res.tokens / 1000)}k tokens).`); api.actions([{ label: "Another wish", on: open }]); return; }
      say(`After ${res.queries} queries (${Math.round(res.tokens / 1000)}k tokens) it ties ${name(api, res.tie[0])} and ${name(api, res.tie[1])}.`);
      await sleep(2200);
      if (!live(t)) return;
      await api.tie(res.tie[0], res.tie[1]);
      await waitPlayed(t);
      if (!live(t)) return;
      say(w.met(api.events()) ? `It came true. ${w.ask}` : `It did not come true. ${w.ask}`);
    } catch (e: any) {
      if (!live(t)) return;
      say(/Failed to fetch|NetworkError|Load failed/i.test(String(e?.message)) ? "The provider could not be reached from this page." : `The provider said: ${String(e?.message ?? e).slice(0, 160)}`);
    }
    api.actions([{ label: "Another wish", on: open }, { label: "Done", on: () => { stop(); api.actions([]); api.hint("Pull any event on the cord to see what caused it."); } }]);
  }

  return { open, stop, draw, get active() { return active; } };
}
