// Change a rule and watch the town replay: the drawer's rule editor, its one-click changes, and the ledger
// recounted under the visitor's rules in background workers.
import type { Town } from "./town.ts";
import type { ThreadTie, TownEvent } from "../engine/sim.ts";
import { files, original, NEWS_FILE, type Edits } from "./rulebook.ts";
import { renderLedger, tally, type Ledger, type Ending } from "./ledger-core.ts";
import { NEWS } from "../engine/sim.ts";
import seed from "../town/seed.json";

// The first WHERE of a rule's query made false: the rule never fires.
const never = (file: string, why: string) => original[file].replace(/^(\/\/ spreads:.*\n)/m, `$1// Changed: ${why}\n`).replace(/\bWHERE /, "WHERE false AND ");
const PRESETS: { label: string; edits: () => Edits; show: string }[] = [
  { label: "No debt is called in early", show: "30-call-in.cypher", edits: () => ({ "30-call-in.cypher": never("30-call-in.cypher", "a grudge is never settled by calling in a debt.") }) },
  {
    label: "News travels two steps a day", show: NEWS_FILE,
    edits: () => ({ [NEWS_FILE]: `${original[NEWS_FILE]};\n\n// Changed: a second step the same morning, passing on what was heard at dawn.\n${NEWS.replace("h.day < $day", "h.day <= $day")}` }),
  },
  { label: "The constable never looks away", show: "42-blind-eye.cypher", edits: () => ({ "42-blind-eye.cypher": never("42-blind-eye.cypher", "the constable takes in anyone, friend or not.") }) },
];

export function initRulesEditor(o: {
  town: Town; root: HTMLElement; ledgerEl: HTMLElement; shipped: Ledger;
  threads: () => ThreadTie[]; replayStage: (events: TownEvent[]) => Promise<void>;
}) {
  let edits: Edits = {};
  const el = (tag: string, cls?: string, text?: string) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const h = el("h3", "", "Change a rule");
  const p = el("p", "", "Each rule is one Cypher file. Change one, press Replay, and the season plays again under your rules.");
  const presets = el("div", "presets");
  const sel = document.createElement("select");
  const text = document.createElement("textarea"); text.rows = 9; text.spellcheck = false;
  const run = el("div", "run");
  const replayBtn = el("button", "", "Replay") as HTMLButtonElement;
  const resetBtn = el("button", "", "Reset") as HTMLButtonElement;
  const info = el("span", "info");
  run.append(replayBtn, resetBtn, info);
  const out = el("div", "ruleDiff");
  o.root.replaceChildren(h, p, presets, sel, text, run, out);

  const all = [NEWS_FILE, ...files];
  const label = (f: string) => `${f === NEWS_FILE ? "00-news, every morning before the rules" : f.replace(/\.cypher$/, "")}${edits[f] !== undefined ? "  (changed)" : ""}`;
  for (const f of all) { const opt = document.createElement("option"); opt.value = f; opt.textContent = label(f); sel.append(opt); }
  const relabel = () => { for (const opt of sel.options) opt.textContent = label(opt.value); resetBtn.disabled = !Object.keys(edits).length; };
  const show = (f: string) => { sel.value = f; text.value = edits[f] ?? original[f]; };
  show("30b-mercy.cypher");
  relabel();
  sel.onchange = () => show(sel.value);
  text.oninput = () => {
    const f = sel.value;
    if (text.value === original[f]) delete edits[f]; else edits[f] = text.value;
    relabel();
  };
  for (const pr of PRESETS) {
    const b = el("button", "", pr.label) as HTMLButtonElement;
    b.onclick = () => { edits = { ...edits, ...pr.edits() }; relabel(); show(pr.show); replay(); };
    presets.append(b);
  }

  const list = (title: string, es: TownEvent[]) => {
    if (!es.length) return [];
    const ul = el("ul");
    for (const e of es.slice(0, 8)) ul.append(el("li", "", `Day ${e.day}. ${e.text}`));
    if (es.length > 8) ul.append(el("li", "more", `and ${es.length - 8} more`));
    return [el("h4", "", title), ul];
  };
  let busy = false;
  async function replay() {
    if (busy) return;
    busy = true; replayBtn.disabled = true;
    info.textContent = "Replaying…";
    out.replaceChildren();
    const threads = o.threads();
    try {
      const t0 = performance.now();
      const r = await o.town.replay(threads, edits);
      const k = (e: TownEvent) => `${e.day}|${e.text}`;
      const was = new Set(r.before.map(k)), now = new Set(r.after.events.map(k));
      const gone = r.before.filter((e) => !now.has(k(e))), fresh = r.after.events.filter((e) => !was.has(k(e)));
      const changed = Object.keys(edits).length;
      info.textContent = `${threads.length ? "Your thread's season" : "The season with no thread"}, ${changed ? `under ${changed === 1 ? "your rule" : `your ${changed} rules`}` : "under the town's own rules"}: ${(performance.now() - t0) / 1000 < 1 ? "under a second" : `${((performance.now() - t0) / 1000).toFixed(1)} s`} in Relate.`;
      out.replaceChildren(...list("What no longer happens", gone), ...list("What happens now", fresh));
      if (changed && !gone.length && !fresh.length) out.replaceChildren(el("p", "", threads.length ? "Nothing changes in this season. Try another thread, or another rule." : "Nothing changes in the season with no thread. Tie a thread, then replay."));
      await o.replayStage(r.after.events);
      recount();
      (window as any).__lastReplay = { gone: gone.length, fresh: fresh.length };
    } catch (e: any) {
      info.textContent = "";
      const msg = String(e?.message ?? e).split("\n--- in ---")[0];
      out.replaceChildren(el("div", "err", `That rule did not run, so the town is unchanged.\n${msg}`));
    } finally {
      busy = false; replayBtn.disabled = false;
    }
  }
  replayBtn.onclick = replay;
  resetBtn.onclick = () => { edits = {}; relabel(); show(sel.value); replay(); };

  // ---- the ledger, recounted under the visitor's rules: every pair once, spread over a few workers
  let workers: Worker[] = [];
  function recount() {
    for (const w of workers) w.terminate();
    workers = [];
    if (!Object.keys(edits).length) { renderLedger(o.ledgerEl, o.shipped); return; }
    const ids: string[] = seed.people.map((p: any) => p.id);
    const jobs: ([string, string] | null)[] = [null];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) jobs.push([ids[i], ids[j]]);
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    const snapshot = { ...edits };
    let base: Ending | null = null;
    const rows: Ending[] = [];
    let failed = "";
    const t0 = performance.now();
    renderLedger(o.ledgerEl, o.shipped, `Recounting with your rules: 0 of ${jobs.length - 1}…`);
    const note = o.ledgerEl.querySelector(".ledgerNote")!;
    const finish = () => {
      for (const w of workers) w.terminate();
      workers = [];
      const secs = Math.round((performance.now() - t0) / 1000);
      (window as any).__ledgerSeconds = secs;
      if (failed || !base) { note.textContent = `Could not recount with your rules: ${failed}`; return; }
      renderLedger(o.ledgerEl, tally(ids.length, base, rows), `Counted with your rules, all ${rows.length} threads, in ${secs} s. Reset brings back the town's own.`);
    };
    let live = n;
    for (let w = 0; w < n; w++) {
      const worker = new Worker(new URL("./ledger.worker.ts", import.meta.url), { type: "module" });
      workers.push(worker);
      worker.onmessage = (m) => {
        if (m.data.done) { if (--live === 0) finish(); return; }
        if (m.data.error) { failed ||= m.data.error; return; }
        if (m.data.pair) rows.push(m.data.ending); else base = m.data.ending;
        if (rows.length % 6 === 0) note.textContent = `Recounting with your rules: ${rows.length} of ${jobs.length - 1}…`;
      };
      worker.postMessage({ edits: snapshot, pairs: jobs.filter((_, i) => i % n === w) });
    }
  }
}
