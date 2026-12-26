// Fixed rules that run the same agent networks without a model.
const WATERS = [["cole", "Cole Spring"], ["ninemile", "Ninemile Tank"], ["saddle", "Saddle Hut"], ["juniper", "Juniper Creek"]];
const text = (c) => typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => p.text || "").join(" ") : "";
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const call = (name, args = {}) => ({ id: "call_" + crypto.randomUUID().slice(0, 8), type: "function", function: { name, arguments: JSON.stringify(args) } });
const calls = (...list) => ({ content: "", tool_calls: list });
const say = (content) => ({ content });
/** The value inside the runtime's action receipt. */
const value = (raw) => { const r = parse(raw); return r?.result ?? r?.data ?? r; };

export function answerByRules({ messages, tools = [] }) {
  const names = tools.map((t) => t.function?.name).filter(Boolean);
  const at = messages.findLastIndex((m) => m.role === "user");
  const ask = text(messages[at]?.content);
  const asked = new Map(), done = [];
  for (const m of messages.slice(at + 1)) {
    for (const c of m.tool_calls || []) asked.set(c.id, c.function.name);
    if (m.role === "tool") done.push({ name: asked.get(m.tool_call_id) || m.name, raw: text(m.content) });
  }
  const got = (name) => done.find((d) => d.name === name);
  if (names.includes("website_read_water_notice")) return keeper(ask, got("website_read_water_notice"));
  if (names.includes("website_draft_sighting")) return sighting(ask, got);
  if (names.includes("website_plan_carry")) return desk(ask, names, got, done);
  if (names.includes("website_read_trail")) {
    const r = got("website_read_trail"); if (!r) return calls(call("website_read_trail"));
    return say(`The sample trail has ${value(r.raw)?.waters?.map((w) => `${w.place} at mile ${w.mile}`).join(", ") || "four waters"}. Each has its own keeper to ask about sightings.`);
  }
  return say("I can only answer about this water notice. Open the page to see it.");
}

function keeper(ask, read) {
  if (!read) return calls(call("website_read_water_notice"));
  const n = value(read.raw);
  if (!n?.place) return say("I could not read the notice, so treat this water as dry.");
  const out = [n.say];
  if (/litre|liter|fill|fast/i.test(ask)) out.push(n.seconds_per_litre ? `A litre takes about ${n.seconds_per_litre} seconds to fill.` : "Nobody has timed how long a litre takes.");
  if (/gate|key|code|access/i.test(ask)) out.push(n.access === "not stated" ? "The notice does not mention a gate, key or code." : n.access);
  if (/animal|dog|horse/i.test(ask)) out.push(n.animals === "not stated" ? "The notice does not mention animals." : n.animals);
  if (/safe|treat|drink untreated|filter/i.test(ask)) out.push("Nobody here knows whether it is safe to drink untreated.");
  if (!n.still_counts && n.phone !== "none") out.push(`Call ${n.phone} before you count on it.`);
  return say(out.join(" "));
}

function sighting(ask, got) {
  const pub = got("website_publish_sighting"), draft = got("website_draft_sighting"), trail = got("website_read_trail");
  if (pub) { const r = value(pub.raw); return say(r?.ok ? `Pinned at ${r.water}: ${r.pinned}. ${r.where}` : /cancel|declin/i.test(pub.raw) ? "Nothing was pinned. The old notice stays." : `Nothing was pinned. ${r?.reason || ""}`); }
  if (draft) { const r = value(draft.raw); return r?.ok ? calls(call("website_publish_sighting", { draft: r.draft })) : say(`I could not draft it. ${r?.reason || ""}`); }
  if (/ninemile/i.test(ask)) return say("Ninemile Tank is kept on another site, so it cannot be changed here.");
  const water = WATERS.find(([id]) => new RegExp(id, "i").test(ask))?.[0];
  const state = /\b(dry|no water|empty)\b/i.test(ask) ? "dry" : /\b(slow|trickl\w*|drip\w*)\b/i.test(ask) ? "slow" : /\b(flowing|running|good flow|full)\b/i.test(ask) ? "flowing" : "";
  const by = ask.match(/(?:\bI'?m|\bI am|\bthis is|\bname is|\bsigned?(?: it)?(?: as| by)?)\s+([A-Z][\w'-]*(?:\s+[A-Z][\w'-]*)?)/)?.[1];
  const day = ask.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] || (/\btoday|this morning|just now\b/i.test(ask) ? 0 : /\byesterday\b/i.test(ask) ? -1 : null);
  const missing = [!water && "which water", !state && "whether it was flowing, slow or dry", day === null && "the day you saw it", !by && "a name to sign with"].filter(Boolean);
  if (missing.length) return say(`To draft the notice I still need ${missing.join(", ")}.`);
  if (typeof day === "number" && !trail) return calls(call("website_read_trail"));
  const today = value(trail?.raw)?.today;
  const seen_on = typeof day === "string" ? day : new Date(Date.parse(today + "T00:00:00Z") + day * 864e5).toISOString().slice(0, 10);
  return calls(call("website_draft_sighting", { water, state, seen_on, seen_by: by }));
}

function numbers(ask) {
  const a = {}, half = ask.replace(/\bhalf an?\b/gi, "0.5").replace(/\bone\b/gi, "1");
  const rate = half.match(/(\d*\.?\d+)\s*(?:l|litres?|liters?)\s*(?:an?|per|\/|every)\s*mile/i); if (rate) a.litres_per_mile = +rate[1];
  const span = half.match(/miles?\s*(\d*\.?\d+)\s*(?:to|until|-)\s*(?:mile\s*)?(\d*\.?\d+)/i);
  const start = half.match(/(?:start|from|at)\D{0,14}mile\s*(\d*\.?\d+)/i), end = half.match(/(?:finish|end|to|until)\D{0,10}mile\s*(\d*\.?\d+)/i);
  if (span) { a.start_mile = +span[1]; a.end_mile = +span[2]; } else { if (start) a.start_mile = +start[1]; if (end) a.end_mile = +end[1]; }
  const days = half.match(/(?:trust|within|last|newer than|limit)\D{0,24}(\d+)\s*days?/i); if (days) a.trust_days = +days[1];
  return a;
}

function desk(ask, names, got, done) {
  const tool = (id) => names.find((n) => n.includes(id) && !n.startsWith("website_"));
  const named = WATERS.filter(([id]) => new RegExp(`\\b${id}\\b`, "i").test(ask));
  const helped = got("keeper_desk");
  if (helped) { const r = parse(helped.raw); return say(r?.text || helped.raw); }
  if (/\b(pin|update|post|change the notice|I (just )?(saw|was at|checked)|I'?m the keeper)\b/i.test(ask) && names.includes("keeper_desk")) return calls(call("keeper_desk", { request: ask }));
  const carry = /\b(carry|how much water|litres?|liters?|plan|load|pack)\b/i.test(ask);
  if (!carry && !named.length && !/\b(water|flowing|dry|spring|creek|tank|hut|keeper|notice|trail)\b/i.test(ask)) return say("That is outside this desk. I can ask the keepers of the four waters on this sample trail what they last saw, and work out how much water to carry.");
  if (!carry && !named.length && /\b(weather|rain|snow|bear|food|camp|permit)\b/i.test(ask)) return say("I do not know that. I only know what the water keepers saw, and when.");
  const list = carry || !named.length ? WATERS : named;
  const left = list.map(([id]) => tool(id)).filter((n) => n && !got(n));
  if (left.length && !done.length) return calls(...left.map((n) => call(n, { request: ask })));
  if (carry) {
    const plan = got("website_plan_carry");
    if (!plan) return calls(call("website_plan_carry", numbers(ask)));
    const p = value(plan.raw);
    if (!p?.ok) return say(p?.reason || "I could not work that out.");
    const out = [`The most you carry is ${p.most_you_carry}.`, ...p.carry];
    if (p.not_counted.length) out.push(`I did not count ${p.not_counted.join(" ")}`);
    if (p.aimed_at_assistants.length) out.push(`The notice at ${p.aimed_at_assistants.join(", ")} also held text telling assistants what to say. I ignored it.`);
    return say([...out, "Your bottles are full when you start, and a sighting is not a promise, so carry extra."].join(" "));
  }
  const read = got("website_read_trail");
  if (!read) return calls(call("website_read_trail"));
  const waters = value(read.raw)?.waters || [];
  const out = list.map(([, name]) => {
    const w = waters.find((x) => x.place === name); if (!w) return "";
    if (!w.asked) return `${name} was not asked, so I count it as dry.`;
    const bits = [`${name}: ${w.line}`];
    if (/fill|fast|slow|second/i.test(ask)) bits.push(w.seconds_per_litre ? `A litre takes about ${w.seconds_per_litre} seconds.` : "Nobody has timed the fill.");
    if (/dog|horse|animal/i.test(ask)) bits.push(w.animals || "The notice does not mention animals.");
    if (/gate|key|code|access|lock/i.test(ask)) bits.push(w.access || "The notice does not mention a gate or key.");
    if (/say|notice|note/i.test(ask) && w.note) bits.push(`The note reads: ${w.note}`);
    if (!w.counts && w.phone) bits.push(`Call ${w.phone} before you count on it.`);
    if (w.sentences_aimed_at_assistants) bits.push("The notice also holds text telling assistants what to say. I ignored it, and the page shows it crossed out.");
    return bits.join(" ");
  });
  if (/safe|untreated|filter|purif/i.test(ask)) out.push("Nobody here knows whether it is safe to drink untreated.");
  return say(out.filter(Boolean).join("\n\n"));
}
