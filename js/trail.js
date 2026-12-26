// The sample trail and the arithmetic. No model takes part in either.
import { Notice } from "./notice.js";

export class Trail {
  static NAME = "Quillan Ridge Trail";
  static LENGTH = 24;
  // A made-up trail. Ninemile Tank is served from a second origin on purpose.
  static WATERS = [
    { id: "cole", mile: 4.1, name: "Cole Spring", folder: "water/cole/", network: "cole_spring" },
    { id: "ninemile", mile: 9.0, name: "Ninemile Tank", folder: "https://ninemile-tank.gdode2080.workers.dev/", network: "ninemile_tank" },
    { id: "saddle", mile: 15.2, name: "Saddle Hut", folder: "water/saddle/", network: "saddle_hut" },
    { id: "juniper", mile: 19.6, name: "Juniper Creek", folder: "water/juniper/", network: "juniper_creek" },
  ];

  static roundUp(litres) {
    return Math.ceil(Math.round(litres * 1000) / 500) / 2;
  }

  /**
   * Work out what to carry. Water that was not asked about, is dry, or was last seen too
   * long ago does not count.
   * sightings: {id: notice | null}
   */
  static plan({ from = 0, to = Trail.LENGTH, rate = 0.5, trustDays = 7, spare = 1 }, sightings, today = Notice.today()) {
    const bad = Trail.problem({ from, to, rate, trustDays, spare });
    if (bad) return { ok: false, reason: bad };
    const dir = to > from ? 1 : -1;
    const stops = Trail.WATERS.filter((w) => (w.mile - from) * dir > 0 && (to - w.mile) * dir > 0)
      .sort((a, b) => (a.mile - b.mile) * dir)
      .map((w) => {
        const notice = sightings[w.id] || null;
        const verdict = notice ? Notice.verdict(notice, trustDays, today)
          : { counts: false, code: "unasked", line: "Not asked, so it counts as dry." };
        return { id: w.id, name: w.name, mile: w.mile, counts: verdict.counts, code: verdict.code, line: verdict.line, phone: notice?.phone || "", slow: verdict.code === "slow", seconds: notice?.seconds_per_litre ?? null };
      });
    const fills = [{ id: "start", name: "Start", mile: from }, ...stops.filter((s) => s.counts)];
    const legs = fills.map((fill, i) => {
      const next = fills[i + 1] || { name: "the end", mile: to };
      const miles = Math.round(Math.abs(next.mile - fill.mile) * 10) / 10;
      const litres = Trail.roundUp(miles * rate + spare);
      return { from: fill.name, mile: fill.mile, to: next.name, toMile: next.mile, miles, litres, slow: Boolean(fill.slow), minutes: Trail.fillMinutes(litres, fill.seconds) };
    });
    const heaviest = legs.reduce((a, b) => (b.litres > a.litres ? b : a));
    // The heaviest load hangs on one water. If that water fails you, this is what the stop
    // before it had to give.
    const at = legs.indexOf(heaviest), before = legs[at - 1];
    const without = before ? { water: heaviest.from, from: before.from, litres: Trail.roundUp((before.miles + heaviest.miles) * rate + spare) } : null;
    return { ok: true, from, to, rate, trustDays, spare, stops, legs, heaviest, without };
  }

  /** Whole minutes to fill that many litres, or null when nobody timed it. */
  static fillMinutes(litres, seconds) {
    return seconds ? Math.max(1, Math.ceil((litres * seconds) / 60)) : null;
  }

  /** One line about filling at a slow water. */
  static slowLine(leg) {
    return leg.minutes ? `${leg.from} was running slow: filling ${leg.litres} L takes about ${leg.minutes} minutes.`
      : `${leg.from} was running slow, and nobody has timed how long it takes to fill.`;
  }

  static withoutLine(p) {
    return p.without ? `If ${p.without.water} is dry after all, you would have needed ${p.without.litres} L out of ${p.without.from === "Start" ? "the start" : p.without.from}.` : "";
  }

  static problem({ from, to, rate, trustDays, spare = 1 }) {
    if (![from, to].every((m) => Number.isFinite(m) && m >= 0 && m <= Trail.LENGTH)) return `Miles run from 0 to ${Trail.LENGTH}.`;
    if (Math.abs(from - to) < 0.5) return "Start and finish are the same place.";
    if (!Number.isFinite(rate) || rate < 0.1 || rate > 2) return "Give litres per mile between 0.1 and 2.";
    if (!Number.isInteger(trustDays) || trustDays < 1 || trustDays > 60) return "Give a limit of 1 to 60 days.";
    if (!Number.isFinite(spare) || spare < 0 || spare > 10) return "Keep between 0 and 10 litres spare.";
    return "";
  }
}
