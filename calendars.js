/**
 * calendars.js — conversion between Gregorian and other calendar systems.
 * Uses Intl for the forward direction and a calibrated search for the inverse,
 * so any calendar Chrome's ICU supports works without hand-coded tables.
 * Exposed as globalThis.TZCal.
 */
(function (root) {
  "use strict";

  const DAY = 86400000;
  const NOON = 12 * 3600000; // sample mid-day to stay clear of DST/rounding edges

  /** Mean year length per calendar — only needs to be good enough to seed the search. */
  const YEAR_LEN = {
    gregory: 365.2425,
    persian: 365.2422,
    "islamic-umalqura": 354.36707,
    "islamic-civil": 354.36707,
    islamic: 354.36707,
    hebrew: 365.2468,
    buddhist: 365.2425,
    roc: 365.2425,
    japanese: 365.2425,
    indian: 365.2425,
    coptic: 365.25,
    ethiopic: 365.25
  };

  const LOCALE_FOR = {
    persian: "fa",
    "islamic-umalqura": "ar",
    "islamic-civil": "ar",
    islamic: "ar",
    hebrew: "he",
    gregory: undefined
  };

  const fmtCache = new Map();
  function partsFormatter(cal, opts) {
    const key = cal + JSON.stringify(opts);
    let f = fmtCache.get(key);
    if (!f) {
      f = new Intl.DateTimeFormat(`en-u-ca-${cal}-nu-latn`, { timeZone: "UTC", ...opts });
      fmtCache.set(key, f);
    }
    return f;
  }

  /** Calendar y/m/d for an instant (read in UTC). */
  function partsAt(ts, cal) {
    const p = {};
    for (const part of partsFormatter(cal, { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(
      new Date(ts)
    )) {
      p[part.type] = part.value;
    }
    // Some calendars (e.g. Hebrew) render month names rather than numbers; those
    // can't be handled numerically, so callers treat NaN as "unsupported".
    return { y: parseInt(p.year, 10), mo: +p.month, d: +p.day };
  }

  const numericParts = (p) => p && Number.isFinite(p.y) && Number.isFinite(p.mo) && Number.isFinite(p.d);

  const ordinal = (cal, y, mo, d) => {
    const L = YEAR_LEN[cal] || 365.2425;
    return y * L + (mo - 1) * (L / 12) + d;
  };

  const REF_TS = NOON; // 1970-01-01T12:00Z
  const refCache = new Map();
  function refOrdinal(cal) {
    if (!refCache.has(cal)) {
      const p = partsAt(REF_TS, cal);
      refCache.set(cal, ordinal(cal, p.y, p.mo, p.d));
    }
    return refCache.get(cal);
  }

  const supportCache = new Map();
  function supported(cal) {
    if (cal === "gregory") return true;
    if (supportCache.has(cal)) return supportCache.get(cal);
    let ok = false;
    try {
      ok =
        new Intl.DateTimeFormat(`en-u-ca-${cal}`).resolvedOptions().calendar === cal &&
        numericParts(partsAt(REF_TS, cal));
    } catch {
      ok = false;
    }
    supportCache.set(cal, ok);
    return ok;
  }

  const MAX_TS = 8.64e15;

  /** Calendar date -> Gregorian {y, mo, d}. Returns null if it can't be resolved. */
  function toGregorian(cal, y, mo, d) {
    if (!cal || cal === "gregory") return { y, mo, d };
    if (!supported(cal)) return null;
    let ts = REF_TS + Math.round(ordinal(cal, y, mo, d) - refOrdinal(cal)) * DAY;
    if (!Number.isFinite(ts) || Math.abs(ts) > MAX_TS) return null;

    for (let i = 0; i < 24; i++) {
      const p = partsAt(ts, cal);
      if (!numericParts(p)) return null;
      if (p.y === y && p.mo === mo && p.d === d) return gregorianAt(ts);
      const diff = ordinal(cal, y, mo, d) - ordinal(cal, p.y, p.mo, p.d);
      let step = Math.round(diff);
      if (step === 0) step = diff > 0 ? 1 : -1;
      ts += step * DAY;
      if (!Number.isFinite(ts) || Math.abs(ts) > MAX_TS) return null;
    }
    // Final local scan in case the estimate oscillated around the answer.
    for (let k = -20; k <= 20; k++) {
      const t = ts + k * DAY;
      const p = partsAt(t, cal);
      if (numericParts(p) && p.y === y && p.mo === mo && p.d === d) return gregorianAt(t);
    }
    return null;
  }

  function gregorianAt(ts) {
    const dt = new Date(ts);
    return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  /** Gregorian y/m/d -> calendar {y, mo, d}. */
  function fromGregorian(cal, y, mo, d) {
    if (!cal || cal === "gregory" || !supported(cal)) return { y, mo, d };
    const p = partsAt(Date.UTC(y, mo - 1, d) + NOON, cal);
    return numericParts(p) ? p : { y, mo, d };
  }

  /** Localized long month name in a calendar, e.g. persian 4 -> "تیر". */
  function monthName(cal, y, mo, d, locale) {
    const loc = locale || LOCALE_FOR[cal] || "en";
    const ts = (() => {
      const g = toGregorian(cal, y, mo, d);
      return g ? Date.UTC(g.y, g.mo - 1, g.d) + NOON : null;
    })();
    if (ts === null) return String(mo);
    const f = new Intl.DateTimeFormat(`${loc}-u-ca-${cal}-nu-latn`, { timeZone: "UTC", month: "long" });
    return f.format(new Date(ts));
  }

  /** Month-name -> number lookup for a calendar (long + short forms, several locales). */
  function monthIndex(cal, locales) {
    const map = new Map();
    for (const loc of locales) {
      for (const style of ["long", "short"]) {
        const f = new Intl.DateTimeFormat(`${loc}-u-ca-${cal}-nu-latn`, { timeZone: "UTC", month: style });
        for (let m = 1; m <= 13; m++) {
          const g = toGregorian(cal, cal === "persian" ? 1400 : cal === "gregory" ? 2024 : 1445, m, 1);
          if (!g) continue;
          const name = f.format(new Date(Date.UTC(g.y, g.mo - 1, g.d) + NOON));
          if (name && !/^\d+$/.test(name)) map.set(name.toLowerCase().replace(/[.‌]/g, ""), m);
        }
      }
    }
    return map;
  }

  root.TZCal = { toGregorian, fromGregorian, monthName, monthIndex, partsAt, supported, YEAR_LEN };
})(typeof globalThis !== "undefined" ? globalThis : this);
