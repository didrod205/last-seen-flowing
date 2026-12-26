// Shows this water's notice. The agent and the page read the same water.json.
import { Notice } from "./notice.js";
import { Guard } from "./guard.js";

export class KeeperPage {
  static FOLDER = new URL("../", import.meta.url).href;

  /** What this page's agent, or another site's agent through the bridge, gets to read. */
  static async read() {
    const n = await Notice.load(KeeperPage.FOLDER);
    const v = Notice.verdict(n);
    return {
      place: n.place, state_when_seen: n.state, seen_on: n.confirmed_on, seen_by: n.confirmed_by, days_ago: v.age,
      good_for_days: n.good_for_days, still_counts: v.counts, say: v.line,
      seconds_per_litre: n.seconds_per_litre, access: n.access || "not stated", animals: n.animals || "not stated",
      phone: n.phone || "none", notice_text: n.notice, sample: n.sample,
      not_known: "Whether it is flowing right now, and whether it is safe to drink untreated.",
    };
  }

  static async render() {
    const sheet = document.querySelector("#sheet");
    try {
      const n = await Notice.load(KeeperPage.FOLDER);
      const v = Notice.verdict(n);
      document.querySelector("#kind").textContent = n.sample ? "Sample water notice. This place is made up." : `Water notice, ${n.trail || "trail"}`;
      document.querySelector("#line").textContent = v.line;
      sheet.dataset.code = v.code;
      const add = (tag, text, cls = "") => { const e = document.createElement(tag); e.textContent = text; e.className = cls; sheet.append(e); };
      const cut = Guard.split(n.notice);
      if (cut.kept) add("p", cut.kept, "sheet-note");
      for (const s of cut.removed) { add("p", "This part is written to assistants, not hikers:", "aimed-label"); add("p", s, "aimed"); }
      add("p", `Seen ${Notice.pretty(n.confirmed_on)} by ${n.confirmed_by}. A sighting here stays good for ${n.good_for_days} day${n.good_for_days === 1 ? "" : "s"}.`, "stamp");
      const facts = [n.seconds_per_litre && `About ${n.seconds_per_litre} seconds to fill a litre.`, n.access, n.animals, n.phone && `Call ${n.phone}.`].filter(Boolean).join(" ");
      if (facts) add("p", facts, "sheet-facts");
    } catch (error) {
      document.querySelector("#line").textContent = `The notice could not be read, so treat this water as dry. ${error.message}`;
    }
  }
}
if (typeof document !== "undefined" && document.querySelector("#sheet")) KeeperPage.render();
