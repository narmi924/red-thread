// One agent loop over three providers. Every call is streamed, the SDKs' own retries are off (a retried
// request can be billed twice), rate limits are waited out here, and a run can be stopped at any moment.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

export type Tool = { name: string; description: string; schema: Record<string, unknown> };
export type Call = (name: string, input: any) => Promise<string>;
export type Usage = { input: number; cached: number; cacheWrite: number; output: number };
export type Answer = { text: string; usage: Usage; stop: string; turns: number; waits: number; error?: string };

export const provider = (model: string) =>
  model.startsWith("claude-") ? "anthropic" : model.startsWith("deepseek-") ? "deepseek" : "openai";
export const KEY: Record<string, string> = { openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY", deepseek: "DEEPSEEK_API_KEY" };

// US dollars per million tokens, from each provider's price page (2026-12-01; Claude Haiku 5.5 and GPT-6 Luna on
// 2026-12-09). DeepSeek is billed at its peak-hour rate throughout, so the tally never runs low.
// `over`: a request whose prompt is longer than `tokens` is priced at these rates instead (Claude Haiku 5.5).
type Rates = { input: number; cached: number; cacheWrite: number; output: number };
export const PRICE: Record<string, Rates & { over?: Rates & { tokens: number } }> = {
  "gpt-6.2-sol": { input: 2, cached: 0.1, cacheWrite: 2, output: 10 },
  "gpt-6-luna": { input: 0.1, cached: 0.01, cacheWrite: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, cached: 0.1, cacheWrite: 2.5, output: 10 },
  "claude-opus-5-5": { input: 4, cached: 0.2, cacheWrite: 5, output: 20 },
  "claude-haiku-5-5": { input: 0.1, cached: 0.01, cacheWrite: 0.125, output: 0.5, over: { tokens: 100000, input: 0.5, cached: 0.05, cacheWrite: 0.625, output: 2.5 } },
  "deepseek-flash": { input: 0.3, cached: 0.006, cacheWrite: 0.3, output: 1.2 },
};
const rates = (model: string, u: Usage): Rates => {
  const p = PRICE[model];
  if (!p) throw new Error(`no price for ${model}`);
  return p.over && u.input > p.over.tokens ? p.over : p;
};
// The cost of one request. `input` counts every prompt token, cached or not; `cached` is the part read from cache,
// `cacheWrite` the part written to it. (Summed usage of several requests is priced right only without `over`.)
export function cost(model: string, u: Usage) {
  const p = rates(model, u);
  return ((u.input - u.cached - u.cacheWrite) * p.input + u.cached * p.cached + u.cacheWrite * p.cacheWrite + u.output * p.output) / 1e6;
}
// The same request at list price with no cache discount: what is reported as "a try costs", the same whichever
// order the tries ran in.
export function listCost(model: string, u: Usage) {
  const p = rates(model, u);
  return (u.input * p.input + u.output * p.output) / 1e6;
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((ok, fail) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); fail(new Error("aborted")); }, { once: true });
});

// Wait out rate limits and brief outages; give up on anything else.
async function retrying<T>(f: () => Promise<T>, signal: AbortSignal, onWait: () => void): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await f();
    } catch (e: any) {
      if (signal.aborted) throw e;
      const status = e?.status ?? e?.statusCode;
      const transient = status === 429 || status === 408 || status === 409 || status === 529 || (status >= 500 && status < 600) ||
        /ECONNRESET|ETIMEDOUT|socket hang up|fetch failed|terminated|overloaded|Connection error|An error occurred while processing your request|server_error|Internal server error|Service Unavailable|Bad Gateway/i.test(String(e?.message));
      if (!transient || attempt >= 8) throw e;
      const after = Number(e?.headers?.get?.("retry-after") ?? e?.headers?.["retry-after"]);
      onWait();
      await sleep((Number.isFinite(after) && after > 0 ? after : Math.min(120, 15 * 2 ** attempt)) * 1000, signal);
    }
  }
}

export type AskOpts = { signal: AbortSignal; onUsage?: (u: Usage) => void; maxTurns?: number; effort?: string };

export async function ask(model: string, system: string, user: string, tools: Tool[], call: Call | null, o: AskOpts): Promise<Answer> {
  const p = provider(model);
  return p === "openai" ? askOpenAI(model, system, user, tools, call, o) : p === "anthropic" ? askAnthropic(model, system, user, tools, call, o) : askDeepSeek(model, system, user, tools, call, o);
}

const add = (u: Usage, d: Usage) => { u.input += d.input; u.cached += d.cached; u.cacheWrite += d.cacheWrite; u.output += d.output; };

async function runTools<T>(calls: { id: string; name: string; args: string | object }[], call: Call) {
  const out: { id: string; ok: boolean; text: string }[] = [];
  for (const c of calls) {
    let input: any = c.args;
    if (typeof input === "string") { try { input = JSON.parse(input || "{}"); } catch { out.push({ id: c.id, ok: false, text: "error: the arguments were not valid JSON" }); continue; } }
    try { out.push({ id: c.id, ok: true, text: await call(c.name, input) }); } catch (e: any) { out.push({ id: c.id, ok: false, text: `error: ${String(e?.message ?? e)}` }); }
  }
  return out;
}

// ---- OpenAI: Responses API, previous_response_id carries the conversation.
async function askOpenAI(model: string, system: string, user: string, tools: Tool[], call: Call | null, o: AskOpts): Promise<Answer> {
  const client = new OpenAI({ maxRetries: 0, timeout: 20 * 60 * 1000 });
  const usage: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
  let input: OpenAI.Responses.ResponseInput = [{ role: "user", content: user }];
  let prev: string | undefined;
  let waits = 0;
  for (let turn = 1; turn <= (o.maxTurns ?? 40); turn++) {
    const res = await retrying(() => client.responses.stream({
      model,
      instructions: system,
      input,
      ...(prev ? { previous_response_id: prev } : {}),
      ...(tools.length ? { tools: tools.map((t) => ({ type: "function" as const, name: t.name, description: t.description, parameters: t.schema, strict: false })) } : {}),
      reasoning: { effort: (o.effort ?? "high") as "high" },
      max_output_tokens: 64000,
    }, { signal: o.signal }).finalResponse(), o.signal, () => waits++);
    const d: Usage = {
      input: res.usage?.input_tokens ?? 0, cached: res.usage?.input_tokens_details?.cached_tokens ?? 0, cacheWrite: 0,
      output: res.usage?.output_tokens ?? 0,
    };
    add(usage, d); o.onUsage?.(d);
    const calls = (res.output as any[]).filter((x) => x.type === "function_call") as OpenAI.Responses.ResponseFunctionToolCall[];
    if (!calls.length || !call) return { text: res.output_text ?? "", usage, stop: res.status === "incomplete" ? `incomplete:${res.incomplete_details?.reason}` : "end", turns: turn, waits };
    const outs = await runTools(calls.map((c) => ({ id: c.call_id, name: c.name, args: c.arguments })), call);
    input = outs.map((r) => ({ type: "function_call_output" as const, call_id: r.id, output: r.text }));
    prev = res.id;
  }
  return { text: "", usage, stop: "turn_limit", turns: o.maxTurns ?? 40, waits };
}

// ---- Anthropic: Messages API, manual tool loop, adaptive thinking, prompt caching on the system prompt and the history.
// No server-side model fallback: every answer in the experiment comes from the model named.
async function askAnthropic(model: string, system: string, user: string, tools: Tool[], call: Call | null, o: AskOpts): Promise<Answer> {
  const client = new Anthropic({ maxRetries: 0, timeout: 20 * 60 * 1000 });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: user }];
  const usage: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
  let waits = 0;
  for (let turn = 1; turn <= (o.maxTurns ?? 40); turn++) {
    const res = await retrying(() => client.beta.messages.stream({
      model,
      max_tokens: 64000,
      thinking: { type: "adaptive" },
      output_config: { effort: (o.effort ?? "high") as "high" },
      cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      ...(tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema })) } : {}),
      messages,
    }, { signal: o.signal }).finalMessage(), o.signal, () => waits++);
    const read = res.usage.cache_read_input_tokens ?? 0, wrote = res.usage.cache_creation_input_tokens ?? 0;
    const d: Usage = { input: res.usage.input_tokens + read + wrote, cached: read, cacheWrite: wrote, output: res.usage.output_tokens };
    add(usage, d); o.onUsage?.(d);
    if (res.stop_reason === "refusal") return { text: "", usage, stop: "refusal", turns: turn, waits };
    messages.push({ role: "assistant", content: res.content });
    if (res.stop_reason === "pause_turn") continue;
    const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || !uses.length || !call) {
      const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n");
      return { text, usage, stop: res.stop_reason ?? "end", turns: turn, waits };
    }
    const outs = await runTools(uses.map((u) => ({ id: u.id, name: u.name, args: u.input as object })), call);
    messages.push({ role: "user", content: outs.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.text, ...(r.ok ? {} : { is_error: true }) })) });
  }
  return { text: "", usage, stop: "turn_limit", turns: o.maxTurns ?? 40, waits };
}

// ---- DeepSeek: Chat Completions (OpenAI-compatible), thinking on, streamed. The assistant message goes back
// as it came, reasoning included, which the API requires once tools are in play.
async function askDeepSeek(model: string, system: string, user: string, tools: Tool[], call: Call | null, o: AskOpts): Promise<Answer> {
  const client = new OpenAI({ apiKey: process.env.DEEPSEEK_API_KEY, baseURL: "https://api.deepseek.com", maxRetries: 0, timeout: 20 * 60 * 1000 });
  const usage: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };
  const messages: any[] = [{ role: "system", content: system }, { role: "user", content: user }];
  let waits = 0;
  for (let turn = 1; turn <= (o.maxTurns ?? 40); turn++) {
    const r = await retrying(async () => {
      const stream: any = await client.chat.completions.create({
        model, messages, max_tokens: 64000, stream: true, stream_options: { include_usage: true },
        reasoning_effort: "high",
        ...(tools.length ? { tools: tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}),
      } as any, { signal: o.signal });
      let content = "", reasoning = "", finish = "", u: any = null;
      const tc: { id: string; name: string; args: string }[] = [];
      for await (const ch of stream) {
        if (ch.usage) u = ch.usage;
        const c = ch.choices?.[0];
        if (!c) continue;
        if (c.finish_reason) finish = c.finish_reason;
        const dl = c.delta ?? {};
        if (dl.content) content += dl.content;
        if (dl.reasoning_content) reasoning += dl.reasoning_content;
        for (const t of dl.tool_calls ?? []) {
          const k = t.index ?? 0;
          tc[k] ??= { id: "", name: "", args: "" };
          if (t.id) tc[k].id = t.id;
          if (t.function?.name) tc[k].name += t.function.name;
          if (t.function?.arguments) tc[k].args += t.function.arguments;
        }
      }
      return { content, reasoning, finish, u, tc: tc.filter(Boolean) };
    }, o.signal, () => waits++);
    const d: Usage = { input: r.u?.prompt_tokens ?? 0, cached: r.u?.prompt_cache_hit_tokens ?? 0, cacheWrite: 0, output: r.u?.completion_tokens ?? 0 };
    add(usage, d); o.onUsage?.(d);
    if (!r.tc.length || !call) return { text: r.content, usage, stop: r.finish || "end", turns: turn, waits };
    messages.push({
      role: "assistant", content: r.content || null, reasoning_content: r.reasoning,
      tool_calls: r.tc.map((t) => ({ id: t.id, type: "function", function: { name: t.name, arguments: t.args } })),
    });
    const outs = await runTools(r.tc.map((t) => ({ id: t.id, name: t.name, args: t.args })), call);
    for (const x of outs) messages.push({ role: "tool", tool_call_id: x.id, content: x.text });
  }
  return { text: "", usage, stop: "turn_limit", turns: o.maxTurns ?? 40, waits };
}
