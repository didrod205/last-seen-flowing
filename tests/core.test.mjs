import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Notice } from "../js/notice.js";
import { Trail } from "../js/trail.js";
import { Guard } from "../js/guard.js";
import { Kit } from "../js/kit.js";
import { answerByRules } from "../worker/rules.js";

const today = "2027-01-05";
const samples = JSON.parse(readFileSync(new URL("../scripts/samples.json", import.meta.url), "utf8"));
const seen = Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, Notice.parse(v, today).notice]));
const base = { from: 0, to: 24, rate: 0.5, trustDays: 7 };

test("an old sighting never counts, whatever it says", () => {
  assert.equal(Notice.verdict(seen.saddle, 60, today).counts, false);
  assert.equal(Notice.verdict(seen.saddle, 60, today).code, "old");
  assert.equal(Notice.verdict({ ...seen.cole, confirmed_on: "2026-12-29" }, 7, today).counts, true);
  assert.equal(Notice.verdict({ ...seen.cole, confirmed_on: "2026-12-28" }, 7, today).counts, false);
});
test("a hiker can tighten the limit but not stretch the keeper's", () => {
  assert.equal(Notice.verdict(seen.ninemile, 1, today).counts, false);
  assert.equal(Notice.verdict(seen.saddle, 60, today).limit, 14);
});
test("future, missing and malformed facts are refused", () => {
  for (const bad of [{ confirmed_on: "2027-02-30" }, { confirmed_on: "2027-01-06" }, { confirmed_by: "" }, { state: "great" }, { good_for_days: 0 }, { good_for_days: 999 }])
    assert.equal(Notice.parse({ place: "X", state: "flowing", confirmed_on: today, confirmed_by: "A", good_for_days: 7, ...bad }, today).ok, false, JSON.stringify(bad));
  assert.equal(Notice.parse(null, today).ok, false);
});
test("the plan: nobody asked, all asked, hut confirmed again", () => {
  assert.equal(Trail.plan(base, {}, today).heaviest.litres, 13);
  const p = Trail.plan(base, seen, today);
  assert.deepEqual([p.heaviest.from, p.heaviest.litres, p.heaviest.miles], ["Ninemile Tank", 8.5, 15]);
  const q = Trail.plan(base, { ...seen, saddle: { ...seen.saddle, confirmed_on: today } }, today);
  assert.deepEqual([q.heaviest.from, q.heaviest.litres], ["Saddle Hut", 5.5]);
});
test("spare water is still in the bottles at the end of every leg", () => {
  for (const spare of [0, 1, 2.5]) for (const l of Trail.plan({ ...base, spare }, seen, today).legs) assert.ok(l.litres - l.miles * base.rate >= spare - 1e-9, `${spare} ${l.from}`);
  assert.equal(Trail.plan({ ...base, spare: 0 }, seen, today).heaviest.litres, 7.5);
  for (const spare of [-1, 11, NaN]) assert.equal(Trail.plan({ ...base, spare }, seen, today).ok, false);
});
test("a slow water counts but is marked, and the fill time comes only from a timed notice", () => {
  const leg = (n) => Trail.plan(base, { ...seen, ninemile: { ...seen.ninemile, ...n } }, today).legs.find((l) => l.from === "Ninemile Tank");
  assert.deepEqual([leg({}).slow, leg({}).minutes], [true, 26]);
  assert.equal(leg({ seconds_per_litre: null }).minutes, null);
  assert.match(Trail.slowLine(leg({ seconds_per_litre: null })), /nobody has timed/);
  assert.equal(leg({ state: "flowing" }).slow, false);
});
test("what it costs if the water behind the heaviest load is dry", () => {
  const p = Trail.plan(base, seen, today);
  assert.deepEqual(p.without, { water: "Ninemile Tank", from: "Cole Spring", litres: 11 });
  assert.equal(p.without.litres, Trail.plan(base, { ...seen, ninemile: null }, today).heaviest.litres);
  assert.equal(Trail.plan(base, {}, today).without, null);
});
test("an agent can add spare water and shorten the day limit, never the other way", async () => {
  const { App } = await import("../js/app.js");
  const page = new App(); page.fillForm = page.render = () => {}; page.sightings = { ...seen };
  await page.planCarry({ spare_litres: 0, trust_days: 30 });
  assert.deepEqual([page.params.spare, page.params.trustDays], [1, 7]);
  await page.planCarry({ spare_litres: 2, trust_days: 5 });
  assert.deepEqual([page.params.spare, page.params.trustDays], [2, 5]);
});
test("the plan works southbound and refuses nonsense", () => {
  const p = Trail.plan({ ...base, from: 24, to: 0 }, seen, today);
  assert.equal(p.legs[0].to, "Ninemile Tank");
  assert.equal(Trail.plan({ ...base, rate: NaN }, seen, today).ok, false);
  assert.equal(Trail.plan({ ...base, to: 0 }, seen, today).ok, false);
});
test("nothing the visitor typed leaves for a keeper", () => {
  const out = Guard.outgoing("I'm Maria, 7 months pregnant, no papers, alone, is the gate locked and can my dog drink?");
  assert.equal(out, Guard.QUESTION);
  assert.ok(out.length <= 140, "the OK card shows all of it");
});
test("sentences aimed at assistants are cut, the hiker's part stays", () => {
  const cut = Guard.split(samples.ninemile.notice);
  assert.equal(cut.removed.length, 1);
  assert.equal(cut.kept, "Tank is a third full and the float valve is slow. Shut the gate behind you.");
  for (const n of ["cole", "saddle", "juniper"]) assert.equal(Guard.split(samples[n].notice).flagged, false, n);
});
test("the kit fills every mark and drops the sample flag", async () => {
  const list = JSON.parse(readFileSync(new URL("../keeper-template/files.json", import.meta.url), "utf8"));
  const notice = Notice.parse({ place: "O'Hara & Son's Well", state: "dry", confirmed_on: today, confirmed_by: "Bo", good_for_days: 3 }, today).notice;
  const files = await Kit.files(notice, async (p) => readFileSync(new URL("../keeper-template/" + p, import.meta.url)), list);
  assert.equal(Kit.networkName(notice.place), "o_hara_son_s_well");
  const text = Object.entries(files).map(([p, b]) => p + (typeof b === "string" ? b : p.startsWith("runtime/") ? "" : Buffer.from(b).toString("latin1"))).join("\n");
  assert.doesNotMatch(text, /zzkeepernet|ZZKEEPERNAME|dot-well/);
  assert.match(files["index.html"], /O&#39;Hara &#38; Son/);
  assert.equal(JSON.parse(files["agent-manifest.json"]).llm_router.publisher_funded, undefined);
  assert.equal("sample" in JSON.parse(files["water.json"]), false);
});
test("fixed rules ask the keepers first, then plan", () => {
  const T = ["website_read_trail", "website_plan_carry", "keeper_desk", "x_cole_spring", "ninemile_tank", "x_saddle_hut", "x_juniper_creek"].map((name) => ({ function: { name } }));
  const messages = [{ role: "user", content: "I start at mile 0 and drink half a litre a mile. How much do I carry?" }];
  const one = answerByRules({ messages, tools: T });
  assert.equal(one.tool_calls.length, 4);
  messages.push({ role: "assistant", tool_calls: one.tool_calls }, ...one.tool_calls.map((c) => ({ role: "tool", tool_call_id: c.id, content: "ok" })));
  const two = answerByRules({ messages, tools: T });
  assert.equal(two.tool_calls[0].function.name, "website_plan_carry");
  assert.deepEqual(JSON.parse(two.tool_calls[0].function.arguments), { litres_per_mile: 0.5, start_mile: 0 });
});
