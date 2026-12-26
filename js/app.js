// The page. Buttons, forms and the agents' actions all go through App.page.
import { Notice } from "./notice.js";
import { Guard } from "./guard.js";
import { Trail } from "./trail.js";
import { Kit } from "./kit.js";

const $ = (s, r = document) => r.querySelector(s);
const make = (tag, text = "", cls = "") => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const litres = (n) => `${n} L`;

export class App {
  static page = null;
  static EDITABLE = Trail.WATERS.filter((w) => !/^https/.test(w.folder)).map((w) => w.id);

  constructor() {
    this.params = { from: 0, to: Trail.LENGTH, rate: 0.5, trustDays: 7, spare: 1 };
    this.sightings = {};
    this.errors = {};
    this.loading = new Map();
    this.draft = null;
    this.draftNo = 0;
  }

  water(id) { return Trail.WATERS.find((w) => w.id === id); }
  folder(w) { return new URL(w.folder, document.baseURI).href; }
  path(w) { return new URL("water.json", this.folder(w)).pathname; }

  // ---- asking keepers ----
  /** Keepers the visitor chose not to contact. Their water counts as dry. */
  declined = new Set();
  sentBack = false;

  /** Read one keeper's notice. Call only after the visitor agreed. */
  allow(id) {
    this.declined.delete(id);
    const w = this.water(id);
    if (!w) return Promise.resolve();
    const job = Notice.load(this.folder(w)).then((n) => { this.sightings[id] = n; delete this.errors[id]; })
      .catch((e) => { delete this.sightings[id]; this.errors[id] = e.message; })
      .finally(() => { this.loading.delete(id); this.render(); });
    this.loading.set(id, job);
    return job;
  }

  async settled() { await Promise.all([...this.loading.values()]); }

  askAll() {
    const dialog = make("dialog", "", "assistant-review");
    dialog.setAttribute("aria-labelledby", "ask-title");
    const h = make("h2", "Contact these four keepers?"); h.id = "ask-title"; h.tabIndex = -1; h.autofocus = true;
    dialog.append(h, make("p", "This page will read each keeper's public notice. It sends nothing about you."));
    const list = make("ul", "", "hosts");
    for (const w of Trail.WATERS) { const li = make("li"); li.append(make("b", w.name), ` ${new URL(this.folder(w)).host}`); list.append(li); }
    const yes = make("button", "Ask them", "primary"); const no = make("button", "Don't ask");
    yes.onclick = () => dialog.close("yes"); no.onclick = () => dialog.close("no");
    dialog.append(list, yes, no);
    dialog.addEventListener("close", async () => {
      const ok = dialog.returnValue === "yes"; dialog.remove();
      if (ok) { await Promise.all(Trail.WATERS.map((w) => this.allow(w.id))); $("#answer").focus({ preventScroll: true }); }
    });
    document.body.append(dialog); dialog.showModal();
  }

  // ---- what the agents can call ----
  describe(w) {
    const n = this.sightings[w.id];
    if (!n) return { place: w.name, mile: w.mile, asked: Boolean(this.errors[w.id]), counts: false, line: this.errors[w.id] ? `Its page could not be read, so it counts as dry. ${this.errors[w.id]}` : "Not asked in this visit, so it counts as dry." };
    const v = Notice.verdict(n, this.params.trustDays);
    const cut = Guard.split(n.notice);
    return { place: w.name, mile: w.mile, asked: true, counts: v.counts, line: v.line, seen_on: n.confirmed_on, seen_by: n.confirmed_by, phone: n.phone, slow: v.counts && v.code === "slow", seconds_per_litre: n.seconds_per_litre ?? "nobody has timed it", access: n.access, animals: n.animals, note: cut.kept, ignored_text: cut.flagged ? "This notice also held a sentence telling assistants what to say. It was ignored." : "none" };
  }

  async readTrail() {
    await this.settled();
    return { trail: Trail.NAME, sample: true, miles: Trail.LENGTH, day_limit: this.params.trustDays, spare_litres: this.params.spare, today: Notice.today(), waters: Trail.WATERS.map((w) => this.describe(w)), cannot_know: ["whether water runs right now", "whether it is safe to drink untreated", "weather"] };
  }

  async planCarry(args = {}) {
    await this.settled();
    const next = { ...this.params };
    if (args.start_mile !== undefined) next.from = args.start_mile;
    if (args.end_mile !== undefined) next.to = args.end_mile;
    if (args.litres_per_mile !== undefined) next.rate = args.litres_per_mile;
    if (args.trust_days !== undefined) next.trustDays = Math.min(args.trust_days, this.params.trustDays); // an agent may tighten the limit, never stretch it
    if (args.spare_litres !== undefined) next.spare = Math.max(args.spare_litres, this.params.spare); // an agent may keep more spare, never less
    const bad = Trail.problem(next);
    if (bad) return { ok: false, reason: bad };
    // A plan with an unasked keeper would be too heavy. Send the agent back once to ask.
    const missed = Trail.WATERS.filter((w) => w.mile > Math.min(next.from, next.to) && w.mile < Math.max(next.from, next.to) && !this.sightings[w.id] && !this.errors[w.id] && !this.declined.has(w.id));
    if (missed.length && !this.sentBack) { this.sentBack = true; return { ok: false, reason: `Not asked yet: ${missed.map((w) => w.name).join(", ")}. Ask ${missed.length > 1 ? "these keepers" : "this keeper"} now, then call this again.` }; }
    this.sentBack = false;
    this.params = next; this.fillForm(); this.render();
    const p = this.plan();
    const skipped = p.stops.filter((st) => !st.counts);
    // The words that matter are written here, not by a model.
    const tell = [`Carry ${p.heaviest.litres} L out of ${p.heaviest.from}. That is your heaviest load, with ${p.spare} L of it spare.`,
      ...p.legs.filter((l) => l.slow).map((l) => Trail.slowLine(l)),
      ...(p.without ? [Trail.withoutLine(p)] : []),
      ...p.legs.map((l) => `Fill up to ${l.litres} L at ${l.from === "Start" ? "the start" : l.from} (mile ${l.mile}): ${l.miles} miles to ${l.to}.`),
      ...skipped.map((st) => `Not counted: ${st.name}. ${st.line}${st.phone && st.code === "old" ? ` Call ${st.phone}.` : ""}`),
      `A sighting is not a promise. Every stop is planned to be reached with ${p.spare} L still in your bottles.`].join("\n");
    return {
      ok: true, tell_the_hiker: tell, start_mile: p.from, end_mile: p.to, litres_per_mile: p.rate, day_limit: p.trustDays, spare_litres: p.spare,
      carry: p.legs.map((l) => `Fill up to ${l.litres} L at ${l.from === "Start" ? "the start" : l.from} (mile ${l.mile}): ${l.miles} miles to ${l.to}.`),
      most_you_carry: `${p.heaviest.litres} L, leaving ${p.heaviest.from}`,
      counted: p.stops.filter((s) => s.counts).map((s) => `${s.name}: ${s.line}`),
      not_counted: p.stops.filter((s) => !s.counts).map((s) => `${s.name}: ${s.line}${s.phone && s.code === "old" ? ` Call ${s.phone}.` : ""}`),
      ignored_text: Trail.WATERS.filter((w) => this.sightings[w.id] && Guard.split(this.sightings[w.id].notice).flagged).map((w) => `The notice at ${w.name} also held a sentence telling assistants what to say. That sentence was ignored. The dated sighting itself was used.`),
      assumes: "Your bottles are full when you start. A sighting is not a promise.",
    };
  }

  plan() { return Trail.plan(this.params, this.sightings); }

  // ---- keeper side ----
  checkDraft(d) {
    const w = this.water(d.place);
    if (!w || !App.EDITABLE.includes(w.id)) return { ok: false, reason: "That water is kept on another site, so it cannot be changed here." };
    const parsed = Notice.parse({ place: w.name, good_for_days: 7, ...d, place_id: undefined, place: w.name });
    return parsed.ok ? { ok: true, water: w, fields: { state: parsed.notice.state, confirmed_on: parsed.notice.confirmed_on, confirmed_by: parsed.notice.confirmed_by, notice: parsed.notice.notice } } : { ok: false, reason: parsed.problems[0] };
  }

  async draftSighting(args) {
    const d = { place: args.water, state: args.state, confirmed_on: args.seen_on, confirmed_by: args.seen_by };
    const current = await Notice.load(this.folder(this.water(d.place) || Trail.WATERS[0])).catch(() => null);
    d.notice = args.note && !/^(none|n\/a|null)\.?$/i.test(args.note.trim()) ? args.note : current?.notice || "";
    const c = this.checkDraft(d);
    if (!c.ok) return c;
    this.draft = d; this.draftNo += 1;
    this.setRole("keeper"); this.fillSight(d); 
    return { ok: true, draft: this.draftNo, water: c.water.name, ...c.fields, next: `Nothing is pinned yet. Call website_publish_sighting now with draft ${this.draftNo}. The page itself asks the person to confirm, so do not ask in the chat.` };
  }

  publishCheck(args) {
    if (!this.draft || args.draft !== this.draftNo) return { ok: false, reason: "The draft changed or there is none. Draft it again." };
    return this.checkDraft(this.draft);
  }

  async publishSighting(args) {
    const c = this.publishCheck(args);
    if (!c.ok) return c;
    await this.pin(this.draft);
    this.draft = null;
    return { ok: true, water: c.water.name, pinned: `${c.fields.state}, seen ${c.fields.confirmed_on} by ${c.fields.confirmed_by}`, where: "In this browser only. This is a demo keeper." };
  }

  async pin(d) {
    const c = this.checkDraft(d);
    Notice.pin(this.path(c.water), c.fields);
    if (this.sightings[c.water.id]) await this.allow(c.water.id);
    await this.showKeeper(c.water.id);
    this.render();
  }

  /** Ask before anything is pinned, then pin. */
  confirmPin(d) {
    const c = this.checkDraft(d);
    $("#sight-error").textContent = c.ok ? "" : c.reason;
    if (!c.ok) return;
    const dialog = make("dialog", "", "assistant-review");
    const h = make("h2", `Pin this up at ${c.water.name}?`); h.tabIndex = -1; h.autofocus = true;
    const yes = make("button", "I saw it myself. Pin it up", "primary"); const no = make("button", "Leave the old notice");
    yes.onclick = () => dialog.close("yes"); no.onclick = () => dialog.close("no");
    dialog.append(h, make("p", `${c.fields.state[0].toUpperCase()}${c.fields.state.slice(1)}, seen ${Notice.pretty(c.fields.confirmed_on)} by ${c.fields.confirmed_by}. Hikers will plan their water on this.`), yes, no);
    dialog.addEventListener("close", async () => { const ok = dialog.returnValue === "yes"; dialog.remove(); if (ok) await this.pin(d); });
    document.body.append(dialog); dialog.showModal();
  }

  // ---- drawing ----
  setRole(role) {
    for (const b of document.querySelectorAll("[data-role]")) b.setAttribute("aria-pressed", String(b.dataset.role === role));
    document.body.dataset.role = role;
  }

  fillForm() { const f = $("#plan-form"); for (const k of ["from", "to", "rate", "spare", "trustDays"]) f.elements[k].value = this.params[k]; }

  render() {
    const p = this.plan();
    const box = $("#answer"); box.replaceChildren();
    if (!p.ok) { box.append(make("p", p.reason, "error")); return; }
    const known = Trail.WATERS.some((w) => this.sightings[w.id]);
    const big = make("p", "", "big-answer");
    big.append(make("b", `Carry ${litres(p.heaviest.litres)}`), ` out of ${p.heaviest.from === "Start" ? "the start" : p.heaviest.from}.`);
    const missing = p.stops.filter((s) => !s.counts);
    box.append(big, make("p", known
      ? `${p.heaviest.miles} miles to ${p.heaviest.to}, and you get there with ${litres(p.spare)} spare. ${missing.length ? `Not counted: ${missing.map((s) => s.name).join(", ")}.` : "Every water on the way counts."}`
      : "That is the whole way, because nobody has been asked yet and unasked water counts as dry."));
    if (known) for (const line of [...p.legs.filter((l) => l.slow).map((l) => Trail.slowLine(l)), Trail.withoutLine(p)].filter(Boolean)) box.append(make("p", line, "answer-note"));
    this.renderLoad(p);
    this.renderSheets();
    $("#ask-all").textContent = known ? "Ask the four keepers again" : "Ask the four keepers";
  }

  /** The load picture: how much water is on your back at every mile. */
  renderLoad(p) {
    const narrow = innerWidth < 640;
    const W = narrow ? 360 : 760, H = narrow ? 230 : 250, L = narrow ? 30 : 40, R = 14, T = 26, B = narrow ? 64 : 58;
    const max = Math.max(4, Math.ceil(p.heaviest.litres / 4) * 4);
    const lo = Math.min(p.from, p.to), hi = Math.max(p.from, p.to);
    const x = (m) => L + (Math.abs(m - p.from) / (hi - lo)) * (W - L - R);
    const y = (l) => T + (1 - l / max) * (H - T - B);
    const el = (n, a, t) => { const e = document.createElementNS("http://www.w3.org/2000/svg", n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": p.legs.map((l) => `Leave ${l.from} with ${l.litres} litres for ${l.miles} miles`).join(". ") });
    for (let l = 0; l <= max; l += max / 4) svg.append(el("line", { x1: L, x2: W - R, y1: y(l), y2: y(l), class: l ? "grid" : "ground" }), el("text", { x: L - 6, y: y(l) + 4, class: "axis", "text-anchor": "end" }, String(l)));
    for (const g of p.legs) {
      const x1 = x(g.mile), x2 = x(g.toMile);
      const top = y(g.litres), end = y(Math.max(0, g.litres - g.miles * p.rate));
      svg.append(el("path", { d: `M${x1} ${y(0)}V${top}L${x2} ${end}V${y(0)}Z`, class: g === p.heaviest ? "wedge heavy" : "wedge" }));
      if (x2 - x1 > 34) svg.append(el("text", { x: x1 + 4, y: top - 7, class: "load-num" }, litres(g.litres)));
    }
    if (p.spare > 0) for (const cls of ["spare-halo", "spare-line"]) svg.append(el("line", { x1: L, x2: W - R, y1: y(p.spare), y2: y(p.spare), class: cls }));
    p.stops.forEach((s, i) => {
      const cx = x(s.mile), g = el("g", { class: `pin ${s.code}` });
      g.append(el("line", { x1: cx, x2: cx, y1: y(0), y2: y(0) + 12 }), el("path", { d: `M${cx} ${y(0) + 9}c4 6 7 9 7 13a7 7 0 0 1-14 0c0-4 3-7 7-13z` }));
      if (!s.counts) g.append(el("line", { x1: cx - 8, x2: cx + 8, y1: y(0) + 31, y2: y(0) + 13, class: "strike" }));
      const name = narrow ? s.name.split(" ")[0] : s.name;
      g.append(el("text", { x: cx, y: y(0) + 45 , "text-anchor": cx > W - 50 ? "end" : "middle" }, name));
      svg.append(g);
    });
    svg.append(el("text", { x: W - R, y: 12, class: "axis", "text-anchor": "end" }, p.spare > 0 ? `Litres on your back. Dashed line: ${litres(p.spare)} spare` : "Litres on your back, mile by mile"), el("text", { x: W - R, y: H - 2, class: "axis", "text-anchor": "end" }, `mile ${p.to}`), el("text", { x: L, y: H - 2, class: "axis" }, `mile ${p.from}`));
    $("#load").replaceChildren(svg);
  }

  sheet(w, n, extra = "") {
    const s = make("article", "", "sheet");
    s.append(make("p", `Mile ${w.mile}`, "sheet-kind"), make("h3", w.name));
    if (!n) {
      s.dataset.code = "unasked";
      s.append(make("p", this.loading.has(w.id) ? "Reading the notice…" : this.errors[w.id] || "Not asked yet.", "sheet-line"));
      if (!this.loading.has(w.id)) s.append(make("p", "Counts as dry until someone answers.", "sheet-facts"));
      return s;
    }
    const v = Notice.verdict(n, this.params.trustDays);
    s.dataset.code = v.code;
    s.append(make("p", v.code === "slow" ? "Counts, but slow" : v.counts ? "Counts" : v.code === "dry" ? "Dry" : "Too old to count", "tag"), make("p", v.line, "sheet-line"));
    if (v.code === "slow") {
      const leg = this.plan().legs?.find((l) => l.from === w.name);
      s.append(make("p", !n.seconds_per_litre ? "Nobody has timed how long it takes to fill." : leg ? `Filling ${litres(leg.litres)} here takes about ${leg.minutes} minutes, at ${n.seconds_per_litre} seconds a litre.` : `A litre takes about ${n.seconds_per_litre} seconds.`, "sheet-fill"));
    }
    const cut = Guard.split(n.notice);
    if (cut.kept) s.append(make("p", cut.kept, "sheet-note"));
    for (const r of cut.removed) s.append(make("p", "Written to assistants, not hikers. Not followed:", "aimed-label"), make("p", r, "aimed"));
    if (v.code === "old" && n.phone) s.append(make("p", `Call ${n.phone} before you count on it.`, "sheet-call"));
    s.append(make("p", `${n.confirmed_by}, ${Notice.pretty(n.confirmed_on)}${n.pinnedHere ? ". Pinned by you in this browser." : ""}`, "stamp"));
    if (extra) s.append(extra);
    return s;
  }

  renderSheets() {
    $("#sheets").replaceChildren(...Trail.WATERS.map((w) => {
      const a = make("a", "Open this keeper's own page", "sheet-link"); a.href = this.folder(w);
      return this.sheet(w, this.sightings[w.id], a);
    }));
  }

  fillSight(d) {
    const f = $("#sight-form");
    f.elements.place.value = d.place; f.elements.state.value = d.state; f.elements.confirmed_on.value = d.confirmed_on;
    f.elements.confirmed_by.value = d.confirmed_by; f.elements.notice.value = d.notice;
  }

  readSight() {
    const f = $("#sight-form").elements;
    return { place: f.place.value, state: f.state.value, confirmed_on: f.confirmed_on.value, confirmed_by: f.confirmed_by.value, notice: f.notice.value };
  }

  async showKeeper(id) {
    const w = this.water(id);
    const n = await Notice.load(this.folder(w));
    this.fillSight({ ...n, place: id });
    $("#keeper-preview").replaceChildren(make("p", "On the post now", "preview-label"), this.sheet(w, n));
    $("#undo").hidden = !n.pinnedHere;
    $("#sight-error").textContent = "";
  }

  wire() {
    for (const b of document.querySelectorAll("[data-role]")) b.onclick = () => { this.setRole(b.dataset.role); scrollTo({ top: 0 }); };
    $("#plan-form").addEventListener("input", () => {
      const f = $("#plan-form").elements;
      this.params = { from: f.from.valueAsNumber, to: f.to.valueAsNumber, rate: f.rate.valueAsNumber, trustDays: f.trustDays.valueAsNumber, spare: f.spare.valueAsNumber };
      this.render();
    });
    $("#plan-form").addEventListener("submit", (e) => e.preventDefault());
    $("#ask-all").onclick = () => this.askAll();
    const pick = $("#sight-form").elements.place;
    for (const id of App.EDITABLE) pick.append(new Option(this.water(id).name, id));
    pick.value = "saddle";
    pick.onchange = () => this.showKeeper(pick.value);
    $("#sight-form").addEventListener("submit", (e) => { e.preventDefault(); this.confirmPin(this.readSight()); });
    $("#still").onclick = () => this.confirmPin({ ...this.readSight(), state: "flowing", confirmed_on: Notice.today() });
    $("#undo").onclick = async () => { const id = pick.value; Notice.unpin(this.path(this.water(id))); await this.showKeeper(id); if (this.sightings[id]) this.allow(id); };
    let width = innerWidth; addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; this.render(); } });
    Kit.wire();
  }

  static start() {
    App.page = new App();
    App.page.wire(); App.page.setRole("hiker"); App.page.render();
    App.page.showKeeper("saddle").catch(() => {});
  }
}
if (typeof document !== "undefined" && document.querySelector("#plan-form")) App.start();
