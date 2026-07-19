/**
 * tz-core.js — timezone math + calendar-aware date/time detection.
 * Pure logic, no DOM. Requires calendars.js (TZCal). Exposed as globalThis.TZCore.
 */
(function (root) {
  "use strict";

  const TZCal = root.TZCal;
  const pad = (n) => String(n).padStart(2, "0");

  // --- Timezone math --------------------------------------------------------

  function zoneOffset(ts, tz) {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hour12: false, year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
    const p = {};
    for (const part of dtf.formatToParts(new Date(ts))) p[part.type] = part.value;
    const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return asUTC - Math.floor(ts / 1000) * 1000;
  }

  /** Wall-clock fields in `tz` -> real Date (DST-correct). */
  function zonedToDate(y, mo, d, h, mi, s, tz) {
    const asUTC = Date.UTC(y, mo - 1, d, h, mi, s || 0);
    let off = zoneOffset(asUTC, tz);
    off = zoneOffset(asUTC - off, tz);
    return new Date(asUTC - off);
  }

  // --- Digit scripts --------------------------------------------------------

  const FA0 = 0x06f0, AR0 = 0x0660;

  /** Persian/Arabic-Indic digits -> ASCII, 1:1 so string indices stay valid. */
  function normalizeDigits(text) {
    if (!/[۰-۹٠-٩]/.test(text)) return text;
    return text.replace(/[۰-۹٠-٩]/g, (ch) => {
      const c = ch.codePointAt(0);
      return String.fromCharCode(48 + (c >= FA0 ? c - FA0 : c - AR0));
    });
  }

  function digitScript(s) {
    if (/[۰-۹]/.test(s)) return "fa";
    if (/[٠-٩]/.test(s)) return "ar";
    return null;
  }

  function toScript(s, script) {
    if (!script) return s;
    const base = script === "fa" ? FA0 : AR0;
    return s.replace(/\d/g, (d) => String.fromCharCode(base + +d));
  }

  // --- Pattern pieces -------------------------------------------------------

  const MERIDIEM =
    "上午|下午|凌晨|晚上|中午|早上|傍晚|بعدازظهر|بعد از ظهر|قبل از ظهر|قبل‌از‌ظهر|صبح|ظهر|عصر|شب|بامداد|مساءً|مساء|صباحًا|صباحا";
  // 6 groups: leading meridiem word, hour, minute, second, a/p, trailing meridiem word
  const TIME =
    `(?:(${MERIDIEM})\\s*)?(\\d{1,2})[:：](\\d{2})(?:[:：](\\d{2}))?(?:\\s*([AaPp])\\.?\\s?[Mm]\\.?)?(?:\\s*(${MERIDIEM}))?`;
  const RANGE_SEP = `\\s*(?:[-–—~～]|to|至|till|until|تا|~)\\s*`;
  const TIME_RANGE = `${TIME}(?:${RANGE_SEP}${TIME})?`; // 12 groups
  const DATE_TIME_SEP = `(?:[\\s,T]+|、|　|\\s*@\\s*|\\s*ساعت\\s*|\\s*at\\s+)`;

  const PM_WORDS = /下午|晚上|傍晚|بعدازظهر|بعد از ظهر|عصر|شب|مساء/;
  const AM_WORDS = /凌晨|早上|上午|صبح|بامداد|قبل از ظهر|قبل‌از‌ظهر|صباح/;

  const EN_MONTHS = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
    september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };
  const EN_MON_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lookup = (map, name) => map.get(String(name).toLowerCase().replace(/[.‌]/g, ""));

  // --- Date patterns (built lazily; month-name sets come from ICU) -----------

  let COMPILED = null;

  function buildPatterns() {
    const nameSets = [{ cal: "gregory", locale: "en", map: new Map(Object.entries(EN_MONTHS)) }];
    for (const [cal, locale] of [["persian", "fa"], ["islamic-umalqura", "ar"]]) {
      try {
        if (!TZCal.supported(cal)) continue;
        const map = TZCal.monthIndex(cal, [locale]);
        if (map.size >= 12) nameSets.push({ cal, locale, map });
      } catch {}
    }

    const patterns = [
      {
        // 2026-07-19 / 1405/04/28 / 2026.07.19 (year first)
        src: `(?<!\\d)(\\d{3,4})([-/.])(\\d{1,2})\\2(\\d{1,2})`,
        n: 4,
        parse: (g, ctx) => ({
          y: +g[0], mo: +g[2], d: +g[3], kind: "ymd", sep: g[1], hasYear: true,
          cal: pickCalendar(+g[0], ctx)
        })
      },
      {
        // 2026年7月19日
        src: `(?:(\\d{4})\\s*年\\s*)?(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*[日号]`,
        n: 3,
        parse: (g, ctx) => ({
          y: g[0] ? +g[0] : ctx.year, mo: +g[1], d: +g[2], kind: "cn",
          hasYear: !!g[0], cal: "gregory"
        })
      }
    ];

    for (const set of nameSets) {
      const alt = [...set.map.keys()].sort((a, b) => b.length - a.length).map(esc).join("|");
      // Day-first is checked first: "28 تیر 1405" / "19 July 2026" is unambiguous.
      patterns.push({
        src: `(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(${alt})\\.?(?:\\s*,?\\s*(\\d{3,4})(?!\\d))?`,
        n: 3,
        parse: (g, ctx) => ({
          y: g[2] ? +g[2] : calYearNow(set.cal, ctx), mo: lookup(set.map, g[1]), d: +g[0],
          kind: "dmy-name", hasYear: !!g[2], cal: set.cal, locale: set.locale
        })
      });
      patterns.push({
        // July 19, 2026
        src: `(${alt})\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{3,4})(?!\\d))?`,
        n: 3,
        parse: (g, ctx) => ({
          y: g[2] ? +g[2] : calYearNow(set.cal, ctx), mo: lookup(set.map, g[0]), d: +g[1],
          kind: "mdy-name", hasYear: !!g[2], cal: set.cal, locale: set.locale
        })
      });
    }

    patterns.push(
      {
        // 07/19/2026 / 19.07.2026 / 28-04-1405
        src: `(?<![\\d])(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{2,4})(?![\\d])`,
        n: 4,
        parse: (g, ctx) => {
          const a = +g[0], b = +g[2], sep = g[1];
          let y = +g[3];
          if (y < 100) y += y < 70 ? 2000 : 1900;
          let dmy;
          if (a > 12) dmy = true;
          else if (b > 12) dmy = false;
          else dmy = ctx.dateOrder === "dmy" || (ctx.dateOrder === "auto" && sep === ".");
          return {
            y, mo: dmy ? b : a, d: dmy ? a : b, kind: dmy ? "dmy" : "mdy", sep,
            hasYear: true, cal: pickCalendar(y, ctx)
          };
        }
      },
      {
        // 07-19 / 7/19 (no year)
        src: `(?<![\\d])(\\d{1,2})([-/])(\\d{1,2})(?![\\d])`,
        n: 3,
        parse: (g, ctx) => {
          const a = +g[0], b = +g[2];
          const dmy = a > 12 ? true : b > 12 ? false : ctx.dateOrder === "dmy";
          const cal = ctx.sourceCalendar === "auto" ? "gregory" : ctx.sourceCalendar || "gregory";
          return {
            y: calYearNow(cal, ctx), mo: dmy ? b : a, d: dmy ? a : b,
            kind: dmy ? "dm" : "md", sep: g[1], hasYear: false, cal
          };
        }
      }
    );

    // `re` matches date + time; `reDate` matches a bare date (no time), bounded
    // on the right so it can't grab digits that belong to a longer number.
    COMPILED = patterns.map((p) => ({
      ...p,
      re: new RegExp(`${p.src}${DATE_TIME_SEP}${TIME_RANGE}`, "gi"),
      reDate: new RegExp(`${p.src}(?!\\d)`, "gi")
    }));

    // Cheap prefilter so the DOM layer can skip nodes with no date-like text.
    const monthAlt = nameSets.flatMap((s) => [...s.map.keys()]).map(esc).join("|");
    RE_DATE_HINT = new RegExp(
      `\\d{1,4}[-/.]\\d{1,2}[-/.]\\d{1,4}|\\d{3,4}\\s*年|(?:${monthAlt})\\.?\\s*\\d|\\d(?:st|nd|rd|th)?\\s+(?:${monthAlt})`,
      "iu"
    );
    return COMPILED;
  }

  let RE_DATE_HINT = null;

  /** Might `text` (already digit-normalized) contain a convertible date? */
  function hasDate(text) {
    if (!COMPILED) buildPatterns();
    return RE_DATE_HINT.test(text);
  }

  /** Current year in a given calendar, for date strings that omit the year. */
  function calYearNow(cal, ctx) {
    if (!cal || cal === "gregory") return ctx.year;
    const now = new Date();
    return TZCal.fromGregorian(cal, now.getFullYear(), now.getMonth() + 1, now.getDate()).y;
  }

  /**
   * Which calendar is a numeric date written in?
   * "auto" leans on the year: 1200-1600 reads as the configured non-Gregorian
   * calendar (Jalali by default), everything else Gregorian.
   */
  function pickCalendar(year, ctx) {
    const src = ctx.sourceCalendar || "gregory";
    if (src !== "auto") return src;
    if (year >= 1200 && year <= 1600) return ctx.autoNonGregorian || "persian";
    return "gregory";
  }

  // Group 4 captures the T/space separator so the scan can tell a real ISO
  // offset from a hyphenated time range (see step 1).
  const RE_ISO_OFFSET =
    /(\d{4})-(\d{2})-(\d{2})([T ])(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})/g;
  const RE_TIME_ONLY = new RegExp(`(?<![\\d:：])${TIME_RANGE}`, "g");

  const validTime = (h, mi, s) => h >= 0 && h <= 24 && mi >= 0 && mi <= 59 && (s === undefined || s <= 59);

  function readOne(g, i) {
    if (g[i + 1] === undefined) return null;
    let h = +g[i + 1];
    const mi = +g[i + 2];
    const s = g[i + 3] !== undefined ? +g[i + 3] : undefined;
    const ap = g[i + 4] ? g[i + 4].toLowerCase() : null;
    const word = g[i] || g[i + 5] || null;
    if (!validTime(h, mi, s)) return null;
    if (ap === "p" && h < 12) h += 12;
    if (ap === "a" && h === 12) h = 0;
    if (word && PM_WORDS.test(word) && h < 12) h += 12;
    if (word && AM_WORDS.test(word) && h === 12) h = 0;
    if (h > 23) return null;
    return { h, mi, s, hasSec: s !== undefined, ap, word };
  }
  function readTime(g, i) {
    const a = readOne(g, i);
    if (!a) return null;
    // A second time whose hour group is present but unparseable (end-of-day
    // 24:00, out-of-range 25:00, bad seconds) means a malformed range: reject
    // the whole match rather than silently dropping the "-end" half.
    const hasSecond = g[i + 7] !== undefined;
    const b = readOne(g, i + 6);
    if (hasSecond && !b) return null;
    return { a, b };
  }

  // --- Formatting -----------------------------------------------------------

  /** Render a Gregorian y/m/d in the display calendar, keeping the original
   *  layout. Takes literal parts (never a Date) so no local-time read shifts it. */
  function fmtDateParts(gy, gmo, gd, info, ctx) {
    const cal = ctx.displayCalendar || "gregory";
    const c = TZCal.fromGregorian(cal, gy, gmo, gd);
    const y = c.y, mo = c.mo, d = c.d;
    const sep = info.sep || "-";
    const locale = cal === info.cal ? info.locale : undefined;
    switch (info.kind) {
      case "ymd": return `${y}${sep}${pad(mo)}${sep}${pad(d)}`;
      case "cn": return `${info.hasYear ? y + "年" : ""}${mo}月${d}日`;
      case "mdy-name": {
        if (cal !== "gregory") {
          // Non-Gregorian calendars conventionally read day-first.
          const n = TZCal.monthName(cal, y, mo, d, locale);
          return `${d} ${n}${info.hasYear ? " " + y : ""}`;
        }
        return `${EN_MON_NAMES[mo - 1]} ${d}${info.hasYear ? ", " + y : ""}`;
      }
      case "dmy-name": {
        const name = cal === "gregory" ? EN_MON_NAMES[mo - 1] : TZCal.monthName(cal, y, mo, d, locale);
        return `${d} ${name}${info.hasYear ? " " + y : ""}`;
      }
      case "mdy": return `${pad(mo)}${sep}${pad(d)}${sep}${y}`;
      case "dmy": return `${pad(d)}${sep}${pad(mo)}${sep}${y}`;
      case "md": return `${pad(mo)}${sep}${pad(d)}`;
      case "dm": return `${pad(d)}${sep}${pad(mo)}`;
      default: return `${y}-${pad(mo)}-${pad(d)}`;
    }
  }

  // --- Wall-clock in the display zone --------------------------------------

  const MACHINE_TZ = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
  })();

  const zonePartsCache = new Map();
  function zonePartsFmt(tz) {
    let f = zonePartsCache.get(tz);
    if (!f) {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hour12: false, year: "numeric", month: "2-digit",
        day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
      });
      zonePartsCache.set(tz, f);
    }
    return f;
  }

  /** Wall-clock fields of an instant read in `tz`. Defaults to the machine zone,
   *  so with no displayTz set the result matches the old local getters. */
  function zoneParts(instant, tz) {
    const p = {};
    for (const x of zonePartsFmt(tz || MACHINE_TZ).formatToParts(instant)) p[x.type] = x.value;
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  }

  /** force12: render 12-hour AM/PM even without an explicit marker, so a range
   *  where only one side carried AM/PM doesn't come out in mixed notation. */
  function fmtTime(parts, t, force12) {
    const h = parts.h;
    const body = (hh) => `${hh}:${pad(parts.mi)}` + (t.hasSec ? `:${pad(parts.s)}` : "");
    const h12 = h % 12 === 0 ? 12 : h % 12;
    if (t.word && /[؀-ۿ]/.test(t.word)) {
      const w = h < 5 ? "بامداد" : h < 12 ? "صبح" : h < 13 ? "ظهر" : h < 19 ? "بعدازظهر" : "شب";
      return `${body(h12)} ${w}`;
    }
    if (t.word) {
      const cn = h < 6 ? "凌晨" : h < 12 ? "上午" : h < 13 ? "中午" : h < 18 ? "下午" : "晚上";
      return `${cn}${body(h12)}`;
    }
    if (t.ap || force12) return `${body(h12)} ${h < 12 ? "AM" : "PM"}`;
    return body(pad(h));
  }

  /** Whole-day difference between two {y,mo,d} parts (a minus b), for the (+1) marker. */
  const dateDeltaDays = (a, b) =>
    Math.round((Date.UTC(a.y, a.mo - 1, a.d) - Date.UTC(b.y, b.mo - 1, b.d)) / 86400000);

  /** Calendar day after y/mo/d (Gregorian), for range ends that cross midnight. */
  const nextDay = (y, mo, d) => {
    const t = new Date(Date.UTC(y, mo - 1, d + 1));
    return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
  };

  // --- Scan -----------------------------------------------------------------

  /**
   * ctx: { tz, dateOrder, year, contextDate, sourceCalendar, displayCalendar,
   *        autoNonGregorian, convertDates, displayTz }  — displayTz defaults to the machine zone.
   * Returns [{ start, end, orig, text }] indexed against the ORIGINAL string.
   */
  function scan(rawText, ctx) {
    const text = normalizeDigits(rawText);
    const patterns = COMPILED || buildPatterns();
    const out = [];
    // Spans of a recognized-but-rejected date (impossible date): reserved so
    // the bare time and sub-patterns inside them aren't converted in isolation,
    // which would leave the impossible date next to a shifted time.
    const blocked = [];
    const overlaps = (a, b) =>
      out.some((r) => a < r.end && b > r.start) || blocked.some((r) => a < r.end && b > r.start);

    const push = (m, replacement) => {
      const orig = rawText.slice(m.index, m.index + m[0].length);
      const rep = toScript(replacement, digitScript(orig));
      if (rep === orig) return;
      out.push({ start: m.index, end: m.index + m[0].length, orig, text: rep });
    };

    let m;

    // 1) ISO strings carrying their own offset. "YYYY-MM-DD HH:MM-HH:MM" is
    // ambiguous — the trailing "-HH:MM" could be an offset or a range end — so
    // only trust it as an offset when it's Z, uses the T separator, is a "+"
    // offset (ranges never use "+"), or the time has seconds. Otherwise let it
    // fall through to step 2 and be read as a range.
    RE_ISO_OFFSET.lastIndex = 0;
    while ((m = RE_ISO_OFFSET.exec(text))) {
      const sep = m[4], hasSec = m[7] !== undefined, off = m[8];
      if (!(off === "Z" || sep === "T" || off[0] === "+" || hasSec)) continue;
      const dt = new Date(m[0].replace(" ", "T"));
      if (isNaN(dt)) continue;
      const dp = zoneParts(dt, ctx.displayTz);
      push(m, `${fmtDateParts(dp.y, dp.mo, dp.d, { kind: "ymd", sep: "-", hasYear: true }, ctx)} ${fmtTime(dp, { hasSec })}`);
    }

    // 2) date + time
    for (const p of patterns) {
      p.re.lastIndex = 0;
      while ((m = p.re.exec(text))) {
        if (overlaps(m.index, m.index + m[0].length)) continue;
        const g = m.slice(1);
        // Any recognized date+time we then reject must reserve its whole span,
        // so step 3 can't convert the bare time in isolation and pair it with
        // the rejected date.
        const claim = () => blocked.push({ start: m.index, end: m.index + m[0].length });
        let info;
        try {
          info = p.parse(g.slice(0, p.n), ctx);
        } catch {
          claim();
          continue;
        }
        if (!info || !info.mo || info.mo < 1 || info.mo > 13 || info.d < 1 || info.d > 31) {
          claim();
          continue;
        }
        const times = readTime(g, p.n);
        // Malformed time, e.g. 24:00, 12:00:70.
        if (!times) {
          claim();
          continue;
        }

        // Impossible source date (e.g. Jalali Mehr 31, Feb 31): toGregorian
        // returns null for non-Gregorian, and Date.UTC would silently roll a
        // Gregorian overflow into a real but wrong date.
        const gd = TZCal.toGregorian(info.cal || "gregory", info.y, info.mo, info.d);
        if (!gd) {
          claim();
          continue;
        }
        const chk = new Date(Date.UTC(gd.y, gd.mo - 1, gd.d));
        if (chk.getUTCFullYear() !== gd.y || chk.getUTCMonth() + 1 !== gd.mo || chk.getUTCDate() !== gd.d) {
          claim();
          continue;
        }

        const both12 = !!(times.b && (times.a.ap || times.b.ap));
        const start = zonedToDate(gd.y, gd.mo, gd.d, times.a.h, times.a.mi, times.a.s || 0, ctx.tz);
        const sp = zoneParts(start, ctx.displayTz);
        let rep = `${fmtDateParts(sp.y, sp.mo, sp.d, info, ctx)} ${fmtTime(sp, times.a, both12)}`;
        if (times.b) {
          let end = zonedToDate(gd.y, gd.mo, gd.d, times.b.h, times.b.mi, times.b.s || 0, ctx.tz);
          if (end < start) {
            const nx = nextDay(gd.y, gd.mo, gd.d);
            end = zonedToDate(nx.y, nx.mo, nx.d, times.b.h, times.b.mi, times.b.s || 0, ctx.tz);
          }
          const ep = zoneParts(end, ctx.displayTz);
          rep += `-${fmtTime(ep, times.b, both12)}`;
          const dd = dateDeltaDays(ep, sp);
          if (dd) rep += ` (+${dd})`;
        }
        push(m, rep);
      }
    }

    // 2b) bare dates (no time) — calendar conversion only. A date carries no
    // instant, so there is no timezone shift; opt-in via ctx.convertDates.
    // Skip entirely on nodes with no date-like text (e.g. pure times).
    if (ctx.convertDates && RE_DATE_HINT && RE_DATE_HINT.test(text)) {
      for (const p of patterns) {
        p.reDate.lastIndex = 0;
        while ((m = p.reDate.exec(text))) {
          const end = m.index + m[0].length;
          if (overlaps(m.index, end)) continue;
          const g = m.slice(1);
          let info;
          try {
            info = p.parse(g.slice(0, p.n), ctx);
          } catch {
            continue;
          }
          // Require a year: a bare "7/19" is ambiguous and usually not a date.
          // Reject "." separators: dotted numeric runs are almost always version
          // strings or IP addresses (192.168.1.1, 2020.1.15), not dates.
          if (!info || !info.hasYear || info.sep === "." ||
            !info.mo || info.mo < 1 || info.mo > 13 || info.d < 1 || info.d > 31) continue;
          const gd = TZCal.toGregorian(info.cal || "gregory", info.y, info.mo, info.d);
          if (!gd) continue;
          const chk = new Date(Date.UTC(gd.y, gd.mo - 1, gd.d));
          if (chk.getUTCFullYear() !== gd.y || chk.getUTCMonth() + 1 !== gd.mo || chk.getUTCDate() !== gd.d) {
            blocked.push({ start: m.index, end });
            continue;
          }
          push(m, fmtDateParts(gd.y, gd.mo, gd.d, info, ctx));
        }
      }
    }

    // 3) bare times, anchored to a nearby date
    RE_TIME_ONLY.lastIndex = 0;
    while ((m = RE_TIME_ONLY.exec(text))) {
      if (overlaps(m.index, m.index + m[0].length)) continue;
      const times = readTime(m.slice(1), 0);
      if (!times) continue;
      // A lone, unmarked single-digit-hour time right after a word ("John 3:16",
      // "ratio 4:30") is almost always a reference/ratio, not a clock time.
      const lone = !times.b && !times.a.ap && !times.a.word && !times.a.hasSec && times.a.h < 10;
      if (lone && /\p{L}\s$/u.test(text.slice(Math.max(0, m.index - 2), m.index))) continue;
      const both12 = !!(times.b && (times.a.ap || times.b.ap));
      const anchor = ctx.contextDate || nowParts(ctx.tz);
      const start = zonedToDate(anchor.y, anchor.mo, anchor.d, times.a.h, times.a.mi, times.a.s || 0, ctx.tz);
      const sp = zoneParts(start, ctx.displayTz);
      let rep = fmtTime(sp, times.a, both12);
      if (times.b) {
        let end = zonedToDate(anchor.y, anchor.mo, anchor.d, times.b.h, times.b.mi, times.b.s || 0, ctx.tz);
        if (end < start) {
          const nx = nextDay(anchor.y, anchor.mo, anchor.d);
          end = zonedToDate(nx.y, nx.mo, nx.d, times.b.h, times.b.mi, times.b.s || 0, ctx.tz);
        }
        rep += `-${fmtTime(zoneParts(end, ctx.displayTz), times.b, both12)}`;
      }
      const dd = dateDeltaDays(sp, anchor);
      if (dd) rep += dd > 0 ? ` (+${dd})` : ` (${dd})`;
      push(m, rep);
    }

    return out.sort((a, b) => a.start - b.start);
  }

  function nowParts(tz) {
    const p = {};
    for (const part of new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date())) p[part.type] = part.value;
    return { y: +p.year, mo: +p.month, d: +p.day };
  }

  root.TZCore = { scan, hasDate, zonedToDate, zoneParts, zoneOffset, nowParts, normalizeDigits };
})(typeof globalThis !== "undefined" ? globalThis : this);
