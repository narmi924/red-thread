// Run the matchmaker test live, in this tab, with the visitor's own key. The model gets the same task and the
// same two tools as in the experiment (get_schema, read_cypher), answered by the pre-season town in this
// tab's Relate. The key goes from this tab straight to the provider and is never stored.
import { SYSTEM, goalMessage, parseTie } from "../tools/lib/prompts.ts";
import { describe } from "../tools/lib/describe.ts";
import type { Step } from "./ai.ts";

export type Provider = "openai" | "anthropic" | "deepseek";
export const DEFAULT_MODEL: Record<Provider, string> = { openai: "gpt-6.2-sol", anthropic: "claude-sonnet-5-5", deepseek: "deepseek-flash" };

type Board = (query: string | null) => Promise<{ rows: any[] }>;
const TOOLS = [
  { name: "get_schema", description: "Labels, relationship types, counts and property names in the graph.", schema: { type: "object", properties: {} } },
  { name: "read_cypher", description: "Run a read-only Cypher query on the town and get the rows back as JSON.", schema: { type: "object", properties: { statement: { type: "string" } }, required: ["statement"] } },
];
const CLIP = 30000;

export async function runLive(o: {
  provider: Provider; model: string; key: string; ask: string; ids: Set<string>; known: Set<string>;
  board: Board; onStep: (s: Step) => void; signal: AbortSignal;
}): Promise<{ tie: [string, string] | null; text: string; queries: number; tokens: number }> {
  let queries = 0, tokens = 0;
  const call = async (name: string, input: any) => {
    queries++;
    let out: string, ok = true;
    try {
      const r = await o.board(name === "get_schema" ? null : String(input?.statement ?? ""));
      out = JSON.stringify(r.rows);
    } catch (e: any) { out = `error: ${e?.message ?? e}`; ok = false; }
    if (out.length > CLIP) out = `${out.slice(0, CLIP)}\n[cut at ${CLIP} characters; ask for less, e.g. with LIMIT]`;
    const seen = [...new Set((out.match(/"([a-z][a-z0-9_]*)"/g) ?? []).map((w) => w.slice(1, -1)).filter((w) => o.known.has(w)))];
    const step = { tool: name, input: name === "read_cypher" ? input?.statement : {} };
    o.onStep({ tool: name, said: describe(step), q: name === "read_cypher" ? String(input?.statement ?? "") : "", seen, error: ok ? undefined : true });
    return out;
  };
  const system = SYSTEM.graph, user = goalMessage(o.ask);
  const post = async (url: string, headers: Record<string, string>, body: any) => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: o.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message ?? `${r.status} ${r.statusText}`);
    return j;
  };
  let text = "";
  if (o.provider === "openai") {
    let input: any[] = [{ role: "user", content: user }], prev: string | undefined;
    for (let turn = 0; turn < 30; turn++) {
      const j = await post("https://api.openai.com/v1/responses", { authorization: `Bearer ${o.key}` }, {
        model: o.model, instructions: system, input, ...(prev ? { previous_response_id: prev } : {}),
        tools: TOOLS.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.schema, strict: false })),
        reasoning: { effort: "high" }, max_output_tokens: 32000,
      });
      tokens += (j.usage?.input_tokens ?? 0) + (j.usage?.output_tokens ?? 0);
      const calls = (j.output ?? []).filter((x: any) => x.type === "function_call");
      text = (j.output ?? []).filter((x: any) => x.type === "message").flatMap((m: any) => m.content ?? []).map((c: any) => c.text ?? "").join("\n");
      if (!calls.length) break;
      input = [];
      for (const c of calls) { let a = {}; try { a = JSON.parse(c.arguments || "{}"); } catch {} input.push({ type: "function_call_output", call_id: c.call_id, output: await call(c.name, a) }); }
      prev = j.id;
    }
  } else if (o.provider === "anthropic") {
    const messages: any[] = [{ role: "user", content: user }];
    for (let turn = 0; turn < 30; turn++) {
      const j = await post("https://api.anthropic.com/v1/messages", {
        "x-api-key": o.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true",
      }, {
        model: o.model, max_tokens: 16000, thinking: { type: "adaptive" }, output_config: { effort: "high" }, system,
        tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })), messages,
      });
      tokens += (j.usage?.input_tokens ?? 0) + (j.usage?.output_tokens ?? 0) + (j.usage?.cache_read_input_tokens ?? 0);
      messages.push({ role: "assistant", content: j.content });
      const uses = (j.content ?? []).filter((b: any) => b.type === "tool_use");
      text = (j.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
      if (j.stop_reason !== "tool_use" || !uses.length) break;
      const results = [];
      for (const u of uses) results.push({ type: "tool_result", tool_use_id: u.id, content: await call(u.name, u.input) });
      messages.push({ role: "user", content: results });
    }
  } else {
    const messages: any[] = [{ role: "system", content: system }, { role: "user", content: user }];
    for (let turn = 0; turn < 30; turn++) {
      const j = await post("https://api.deepseek.com/chat/completions", { authorization: `Bearer ${o.key}` }, {
        model: o.model, messages, max_tokens: 32000, reasoning_effort: "high",
        tools: TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })),
      });
      tokens += (j.usage?.prompt_tokens ?? 0) + (j.usage?.completion_tokens ?? 0);
      const m = j.choices?.[0]?.message ?? {};
      text = m.content ?? "";
      const calls = m.tool_calls ?? [];
      if (!calls.length) break;
      messages.push({ role: "assistant", content: m.content ?? null, reasoning_content: m.reasoning_content, tool_calls: calls });
      for (const c of calls) { let a = {}; try { a = JSON.parse(c.function.arguments || "{}"); } catch {} messages.push({ role: "tool", tool_call_id: c.id, content: await call(c.function.name, a) }); }
    }
  }
  return { tie: parseTie(text, o.ids), text, queries, tokens };
}
