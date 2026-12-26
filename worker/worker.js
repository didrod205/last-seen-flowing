// The site's own helper behind the manifest's base_url, for visitors without a key.
// 1. A small open model on Workers AI, inside a daily limit kept by one counter object.
// 2. Fixed rules, when the limit is reached or the model fails.
// It takes OpenAI-style chat requests and runs the network's instructions: it asks keepers,
// calls the page's tools and answers from their results. It refuses requests with a key.
import { DurableObject } from "cloudflare:workers";
import { answerByRules } from "./rules.js";

const MODEL = "@cf/openai/gpt-oss-20b";
const ORIGINS = ["https://didrod205.github.io", "https://ninemile-tank.gdode2080.workers.dev"];
const LIMIT = { neuronsPerDay: 7000, modelCallsPerIpPerDay: 300, requestsPerIpPerMinute: 60, requestsPerDay: 20000, hold: 40 };
const NEURONS = { input: 18182 / 1e6, output: 27273 / 1e6 };

export class Meter extends DurableObject {
  async state() {
    const day = new Date().toISOString().slice(0, 10);
    const s = (await this.ctx.storage.get("s")) || {};
    return s.day === day ? s : { day, neurons: 0, requests: 0, ips: {}, minute: 0, perMinute: {} };
  }
  async enter(ip) {
    const s = await this.state(), minute = Math.floor(Date.now() / 60000);
    if (s.minute !== minute) { s.minute = minute; s.perMinute = {}; }
    s.requests += 1; s.perMinute[ip] = (s.perMinute[ip] || 0) + 1;
    const open = s.requests <= LIMIT.requestsPerDay && s.perMinute[ip] <= LIMIT.requestsPerIpPerMinute;
    const model = open && s.neurons + LIMIT.hold <= LIMIT.neuronsPerDay && (s.ips[ip] || 0) < LIMIT.modelCallsPerIpPerDay;
    if (model) { s.ips[ip] = (s.ips[ip] || 0) + 1; s.neurons += LIMIT.hold; }
    await this.ctx.storage.put("s", s);
    return { open, model };
  }
  async settle(used) {
    const s = await this.state();
    s.neurons = Math.max(0, s.neurons - LIMIT.hold + used);
    await this.ctx.storage.put("s", s);
  }
  async note(text) { await this.ctx.storage.put("last", { at: new Date().toISOString(), text }); }
  async report() { const s = await this.state(); return { day: s.day, neurons: Math.round(s.neurons), limit: LIMIT.neuronsPerDay, requests: s.requests, lastFallback: (await this.ctx.storage.get("last")) || null }; }
}

const cors = (origin) => ({ "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0], "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", Vary: "Origin" });

function reply(message, body, origin, by) {
  const id = "lsf-" + crypto.randomUUID(), base = { id, created: Math.floor(Date.now() / 1000), model: by };
  const finish = message.tool_calls?.length ? "tool_calls" : "stop";
  const headers = { ...cors(origin), "Cache-Control": "no-store" };
  if (!body.stream) return Response.json({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: message.content || null, ...(message.tool_calls ? { tool_calls: message.tool_calls } : {}) }, finish_reason: finish }] }, { headers });
  const delta = { role: "assistant", content: message.content || "", ...(message.tool_calls ? { tool_calls: message.tool_calls.map((t, index) => ({ index, ...t })) } : {}) };
  const line = (d, f) => `data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
  return new Response(line(delta, null) + line({}, finish) + "data: [DONE]\n\n", { headers: { ...headers, "Content-Type": "text/event-stream" } });
}

/** The model wants plain-text content. Some runtimes send lists of text parts. */
const flat = (m) => ({ ...m, content: typeof m.content === "string" ? m.content : Array.isArray(m.content) ? m.content.map((p) => p?.text || "").join("") : "" });

async function byModel(env, body, meter) {
  let used = 0;
  const names = new Set((body.tools || []).map((t) => t.function.name));
  let why = "";
  const late = new Promise((_, no) => setTimeout(no, 15000, new Error("The model took too long.")));
  try {
    // Now and then the model returns nothing. Ask it once more before the fixed rules take over.
    for (let go = 0; go < 2; go += 1) {
      const out = await Promise.race([env.AI.run(MODEL, { messages: go ? [...body.messages.map(flat), { role: "user", content: "Continue. Call the next tool your instructions name, or give the final answer." }] : body.messages.map(flat), tools: body.tools, max_tokens: 900, temperature: go ? 0.4 : 0.1, reasoning_effort: "low" }), late]);
      used += out.usage ? out.usage.prompt_tokens * NEURONS.input + out.usage.completion_tokens * NEURONS.output : LIMIT.hold;
      const m = out.choices?.[0]?.message;
      const calls = (m?.tool_calls || []).filter((c) => names.has(c.function?.name)).map((c) => ({ id: c.id || "call_" + crypto.randomUUID().slice(0, 8), type: "function", function: { name: c.function.name, arguments: typeof c.function.arguments === "string" ? c.function.arguments || "{}" : JSON.stringify(c.function.arguments || {}) } }));
      const content = (m?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (calls.length) return { content: "", tool_calls: calls };
      if (content && !content.includes("<|")) return { content };
      why = `${out.choices?.[0]?.finish_reason}, ${out.usage?.completion_tokens} tokens, tools ${(m?.tool_calls || []).map((c) => c.function?.name).join(" ").slice(0, 80) || "none"}`;
    }
    await meter.note(`empty answer twice: ${why}`); return null;
  } catch (e) { used += LIMIT.hold; await meter.note(String(e?.message || e).slice(0, 200)); return null; } finally { await meter.settle(used); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    const meter = env.METER.get(env.METER.idFromName("all"));
    if (url.pathname === "/health") return Response.json({ ok: true, model: MODEL, ...(await meter.report()) }, { headers: cors(origin) });
    if (url.pathname !== "/v1/chat/completions" || request.method !== "POST") return Response.json({ error: { message: "Not here." } }, { status: 404, headers: cors(origin) });
    if (request.headers.has("Authorization") || request.headers.has("x-api-key")) return Response.json({ error: { message: "This helper takes no keys. Send your key to your own provider." } }, { status: 400, headers: cors(origin) });
    const text = await request.text();
    let body;
    try { if (text.length > 80000) throw 0; body = JSON.parse(text); if (!Array.isArray(body.messages) || !body.messages.length) throw 0; }
    catch { return Response.json({ error: { message: "Send a chat request of up to 80,000 characters." } }, { status: 400, headers: cors(origin) }); }
    const gate = await meter.enter(request.headers.get("CF-Connecting-IP") || "none");
    if (!gate.open) return reply({ content: "This site's free helper is busy. Use the button on the page, which needs no AI, or add your own key in AI model settings." }, body, origin, "limit-reached");
    const known = (body.tools || []).some((t) => /^website_(plan_carry|read_trail|draft_sighting|read_water_notice)$/.test(t.function?.name));
    if (gate.model && known && ORIGINS.includes(origin)) {
      const m = await byModel(env, body, meter);
      if (m) return reply(m, body, origin, "gpt-oss-20b (Cloudflare Workers AI)");
    } else if (gate.model) await meter.settle(0);
    return reply(answerByRules(body), body, origin, "fixed-rules (no model)");
  },
};
