// The shared rules for one water notice. The trail desk, every keeper page, the kit and
// the tests use this same file, so "too old to count" means the same thing everywhere.

const DAY = 86400000;
const STATES = ["flowing", "slow", "dry"];

export class Notice {
  static STATES = STATES;
  static KEY = "lsf:pinned:";

  /** Today as YYYY-MM-DD in the visitor's own time zone. */
  static today(now = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  static shift(date, days) {
    return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
  }

  static daysBetween(from, to) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
  }

  static isDate(text) {
    if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
    const time = Date.parse(`${text}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === text;
  }

  static pretty(date) {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  }

  static clean(value, max) {
    return String(value ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|\udb40[\udc00-\udfff]/g, "").trim().slice(0, max);
  }

  /** Check an untrusted water.json. Returns {ok, problems, notice} with plain clean fields. */
  static parse(raw, today = Notice.today()) {
    const problems = [];
    const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const notice = {
      place: Notice.clean(src.place, 60),
      trail: Notice.clean(src.trail, 60),
      sample: src.sample === true,
      state: STATES.includes(src.state) ? src.state : "",
      confirmed_by: Notice.clean(src.confirmed_by, 60),
      good_for_days: Number.isInteger(src.good_for_days) && src.good_for_days >= 1 && src.good_for_days <= 60 ? src.good_for_days : 0,
      seconds_per_litre: Number.isFinite(src.seconds_per_litre) && src.seconds_per_litre > 0 && src.seconds_per_litre <= 7200 ? src.seconds_per_litre : null,
      access: Notice.clean(src.access, 160),
      animals: Notice.clean(src.animals, 160),
      phone: Notice.clean(src.phone, 30),
      notice: Notice.clean(src.notice, 700),
    };
    // Sample notices store an age, so the demo looks the same on any day.
    notice.confirmed_on = notice.sample && Number.isInteger(src.sample_days_ago) && src.sample_days_ago >= 0
      ? Notice.shift(today, -src.sample_days_ago) : src.confirmed_on;
    if (!notice.place) problems.push("Name the water.");
    if (!notice.state) problems.push("Say whether it is flowing, slow or dry.");
    if (!Notice.isDate(notice.confirmed_on)) { problems.push("Give the date someone saw it."); notice.confirmed_on = ""; }
    else if (Notice.daysBetween(notice.confirmed_on, today) < 0) problems.push("The date is in the future. Use the day someone saw the water.");
    if (!notice.confirmed_by) problems.push("Say who saw it.");
    if (!notice.good_for_days) problems.push("Say how many days a sighting stays good, from 1 to 60.");
    return { ok: problems.length === 0, problems, notice };
  }

  /** The one rule: water counts only if a person saw it running recently enough. */
  static verdict(notice, trustDays = 60, today = Notice.today()) {
    const age = Notice.daysBetween(notice.confirmed_on, today);
    const limit = Math.min(notice.good_for_days, trustDays);
    const ago = age === 0 ? "today" : age === 1 ? "yesterday" : `${age} days ago`;
    if (age < 0) return { counts: false, code: "future", age, limit, ago, line: "The sighting is dated in the future, so it is not counted." };
    if (notice.state === "dry") return { counts: false, code: "dry", age, limit, ago, line: `Dry when ${notice.confirmed_by} looked ${ago}.` };
    if (age > limit) return { counts: false, code: "old", age, limit, ago, line: `Last seen ${notice.state === "slow" ? "running slow" : "flowing"} ${ago}. That is past its ${limit}-day limit, so it counts as dry.` };
    return { counts: true, code: notice.state, age, limit, ago, line: `Seen ${notice.state === "slow" ? "running slow" : "flowing"} ${ago} by ${notice.confirmed_by}.` };
  }

  /** Load a keeper's water.json. On samples, a notice pinned in this browser wins. */
  static async load(folder, { today = Notice.today(), storage = Notice.storage() } = {}) {
    const url = new URL("water.json", folder);
    const response = await fetch(url, { credentials: "omit", redirect: "error", cache: "no-cache", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`The keeper's page answered ${response.status}.`);
    const text = await response.text();
    if (text.length > 20000) throw new Error("The keeper's notice is too long to be a notice.");
    const parsed = Notice.parse(JSON.parse(text), today);
    if (!parsed.ok) throw new Error(`The keeper's notice is incomplete. ${parsed.problems[0]}`);
    let pinnedHere = false;
    if (parsed.notice.sample && storage && url.origin === globalThis.location?.origin) {
      const saved = Notice.pinned(url.pathname, storage);
      const mine = saved ? Notice.parse({ ...parsed.notice, ...saved, sample: false }, today) : null;
      if (mine?.ok) { parsed.notice = { ...mine.notice, sample: true }; pinnedHere = true; }
    }
    return { ...parsed.notice, pinnedHere };
  }

  static storage() {
    try { return globalThis.localStorage || null; } catch { return null; }
  }

  static pinned(path, storage = Notice.storage()) {
    try { return JSON.parse(storage.getItem(Notice.KEY + path) || "null"); } catch { return null; }
  }

  static pin(path, fields, storage = Notice.storage()) {
    storage.setItem(Notice.KEY + path, JSON.stringify(fields));
  }

  static unpin(path, storage = Notice.storage()) {
    storage.removeItem(Notice.KEY + path);
  }
}
