/**
 * Run with: TZ=Europe/Berlin node test/scan.test.mjs
 * No dependencies — loads the extension's pure-logic files into this scope.
 */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert";

const root = path.join(import.meta.dirname, "..");
new Function(fs.readFileSync(path.join(root, "calendars.js"), "utf8"))();
new Function(fs.readFileSync(path.join(root, "tz-core.js"), "utf8"))();

const base = {
  tz: "Asia/Shanghai",
  dateOrder: "auto",
  year: 2026,
  contextDate: { y: 2026, mo: 7, d: 19 },
  sourceCalendar: "gregory",
  displayCalendar: "gregory"
};

const run = (text, over = {}) =>
  TZCore.scan(text, { ...base, ...over }).map((h) => h.text).join(" | ");

let failed = 0;
function check(label, actual, expected) {
  try {
    assert.strictEqual(actual, expected);
    console.log(`  ok  ${label}`);
  } catch {
    failed++;
    console.log(`FAIL  ${label}\n      expected: ${expected}\n      actual:   ${actual}`);
  }
}

console.log("timezone (Asia/Shanghai -> Europe/Berlin, +6h behind)");
check("iso datetime", run("2026-07-19 20:00:00"), "2026-07-19 14:00:00");
check("slash + range", run("2026/07/19 20:00-21:30"), "2026/07/19 14:00-15:30");
check("chinese", run("2026年7月19日 下午8:00"), "2026年7月19日 下午2:00");
check("english month", run("July 19, 2026 8:00 PM"), "Jul 19, 2026 2:00 PM");
check("day-first month", run("19 Jul 2026 20:00"), "19 Jul 2026 14:00");
check("us numeric", run("07/19/2026 8:00 PM - 9:30 PM"), "07/19/2026 2:00 PM-3:30 PM");
check("eu numeric", run("19.07.2026 20:00"), "19.07.2026 14:00");
check("no year", run("07-19 20:00"), "07-19 14:00");
check("bare range", run("19:00-20:00"), "13:00-14:00");
check("iso offset", run("2026-07-19T12:00:00Z"), "2026-07-19 14:00:00");
check("no match", run("no times here"), "");
check("same zone is a no-op", run("2026-07-19 09:00", { tz: "Europe/Berlin" }), "");

console.log("\ncalendars");
check("gregorian -> jalali", run("2026-07-19 20:30", { displayCalendar: "persian" }), "1405-04-28 14:30");
check("gregorian -> hijri", run("2026-07-19 20:30", { displayCalendar: "islamic-umalqura" }), "1448-02-05 14:30");
check(
  "jalali -> gregorian",
  run("1405/04/28 20:30", { sourceCalendar: "persian", tz: "Asia/Tehran" }),
  "2026/07/19 19:00"
);
check(
  "hijri -> gregorian",
  run("1448/02/05 20:30", { sourceCalendar: "islamic-umalqura", tz: "Asia/Riyadh" }),
  "2026/07/19 19:30"
);
check(
  "persian digits + month name",
  run("۲۸ تیر ۱۴۰۵ ۹:۰۰ صبح", { sourceCalendar: "auto", tz: "Asia/Tehran" }),
  "۱۹ Jul ۲۰۲۶ ۷:۳۰ صبح"
);
check(
  "auto detects jalali year",
  run("۱۴۰۵/۰۴/۲۸ ساعت ۲۰:۳۰", { sourceCalendar: "auto", tz: "Asia/Tehran" }),
  "۲۰۲۶/۰۷/۱۹ ۱۹:۰۰"
);

console.log("\nregressions (code-review fixes)");
// #3 malformed range end (24:00 / 25:00 / bad seconds) must not drop the "-end"
check("range end 24:00 left alone", run("09:00-24:00"), "");
check("range end 25:00 left alone", run("23:00-25:00"), "");
check("range bad seconds left alone", run("10:00-12:00:70"), "");
check("valid range still converts", run("09:00-21:00"), "03:00-15:00");
// #6 impossible Gregorian dates must not be rolled over and converted
check("feb 31 left alone", run("2026-02-31 09:00"), "");
check("month 13 left alone", run("2026-13-05 09:00"), "");
check("feb 29 non-leap left alone", run("2025-02-29 10:00"), "");
check("valid leap day converts", run("2024-02-29 20:00"), "2024-02-29 13:00"); // Feb = winter, +7h
// #7 midnight-crossing range still converts (day+1 wall clock); "/" avoids the ISO-offset path
check("range across midnight converts", run("2026/07/19 23:00-01:30"), "2026/07/19 17:00-19:30");
// #7 spring-forward night keeps the wall clock in the same zone (old +24h hack drifted it to 04:30)
check("dst spring-forward keeps wall clock", run("2025-03-29 23:00 to 03:30", { tz: "Europe/Berlin" }), "2025-03-29 23:00-03:30 (+1)");
// #12 year-first pattern needs a left boundary (glued digit run isn't read as a year)
check("year glued to digits not matched", run("12026.07.19 20:00"), "14:00");
// #20 one-sided AM/PM in a range renders consistent 12h notation
check("one-sided am/pm range is consistent", run("8:00 - 9:30 PM"), "2:00 AM-3:30 PM");
// #2 lone verse-like reference is not treated as a time
check("scripture ref left alone", run("John 3:16"), "");
check("ratio left alone", run("ratio 4:30 split"), "");
// #4 auto source mode honors autoNonGregorian (Hijri, not Persian)
check(
  "auto hijri via autoNonGregorian",
  run("1445/02/05 20:30", { sourceCalendar: "auto", autoNonGregorian: "islamic-umalqura", tz: "Asia/Riyadh" }),
  "2023/08/21 19:30"
);

console.log("\ndestination timezone (displayTz)");
// Machine tz is Europe/Berlin (see header). Source Shanghai, show in Tokyo:
// 20:00 Shanghai = 21:00 Tokyo, NOT 14:00 Berlin.
check("displayTz overrides machine zone", run("2026-07-19 20:00", { displayTz: "Asia/Tokyo" }), "2026-07-19 21:00");
check("displayTz same as source is a no-op", run("2026-07-19 20:00", { tz: "Asia/Tokyo", displayTz: "Asia/Tokyo" }), "");
// In Tokyo both ends land on Jul 20, so no (+1) — the range crosses midnight in Shanghai, not Tokyo.
check("displayTz shifts the rendered date too", run("2026/07/19 23:00-01:30", { displayTz: "Asia/Tokyo" }), "2026/07/20 00:00-02:30");
check("displayTz unset falls back to machine", run("2026-07-19 20:00"), "2026-07-19 14:00");

console.log("\nISO offset vs hyphenated range");
// Space + "-HH:MM" with no seconds → a range, not an offset (Shanghai -> Berlin, -6h).
check("space hyphen range not offset", run("2026-07-19 10:00-12:00"), "2026-07-19 04:00-06:00");
check("business-hours range not offset", run("2026-07-19 09:00-17:00"), "2026-07-19 03:00-11:00");
// Real ISO offsets still convert from their offset (ignoring the source tz).
check("space minus offset with seconds", run("2026-07-19 10:00:00-05:00"), "2026-07-19 17:00:00");
check("T-separated offset", run("2026-07-19T10:00-05:00"), "2026-07-19 17:00");
check("plus offset", run("2026-07-19 10:00:00+08:00"), "2026-07-19 04:00:00");
check("Z still converts", run("2026-07-19T12:00:00Z"), "2026-07-19 14:00:00");

console.log("\nbare dates (calendar-only, no time)");
const bd = (text, over = {}) => run(text, { convertDates: true, ...over });
check("iso date -> jalali", bd("2026-07-15", { displayCalendar: "persian" }), "1405-04-24");
check("iso date -> hijri", bd("2026-07-15", { displayCalendar: "islamic-umalqura" }), "1448-02-01");
check("name date -> jalali", bd("July 15, 2026", { displayCalendar: "persian" }), "24 تیر 1405");
check("jalali date -> gregorian", bd("1405/04/24", { sourceCalendar: "persian", displayCalendar: "gregory" }), "2026/07/15");
check("no-year date left alone", bd("07-15", { displayCalendar: "persian" }), "");
check("gregory->gregory is a no-op", bd("2026-07-15", { displayCalendar: "gregory" }), "");
check("impossible bare date left alone", bd("2026-02-31", { displayCalendar: "persian" }), "");
check("off without convertDates flag", run("2026-07-15", { displayCalendar: "persian" }), "");
check("date+time not double-counted", bd("2026-07-15 20:00", { displayCalendar: "persian" }), "1405-04-24 14:00");
// code-review: bare-date pass must not eat IPs / version numbers / dotted runs
check("ip address left alone", bd("Visit 192.168.1.1 now", { displayCalendar: "persian" }), "");
check("version number left alone", bd("release 2020.1.15", { displayCalendar: "persian" }), "");
check("dotted date left alone", bd("2026.07.19", { displayCalendar: "persian" }), "");
check("slash bare date still converts", bd("2026/07/15", { displayCalendar: "persian" }), "1405/04/24");
// code-review: a rejected date must block its span, not leak the bare time to step 3
check("impossible jalali date+time left alone", bd("1404/07/31 10:00", { sourceCalendar: "persian", displayCalendar: "gregory" }), "");
check("out-of-range day+time left alone", run("2026-05-35 10:00"), "");
check("out-of-range month+time left alone", run("2026-14-05 10:00"), "");
// code-review: malformed time must block the whole span, not convert the date half
// ("/" avoids the separate ISO-offset false-match that a hyphen date triggers)
check("bad-time span fully left alone", bd("2026/07/19 10:00-12:00:70", { displayCalendar: "persian" }), "");

console.log("\ncalendar round-trips");
// Deterministic: evenly-spaced days across a 60-year window, so a failure is
// reproducible and names the offending date (was unseeded Math.random()).
const WINDOW_DAYS = 60 * 365;
const SAMPLES = 1500;
for (const cal of ["persian", "islamic-umalqura", "indian"]) {
  if (!TZCal.supported(cal)) continue;
  let bad = 0;
  let firstBad = null;
  for (let i = 0; i < SAMPLES; i++) {
    const dayIdx = Math.floor((i * WINDOW_DAYS) / SAMPLES);
    const d = new Date(Date.UTC(1990, 0, 1) + dayIdx * 86400000);
    const c = TZCal.fromGregorian(cal, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    const back = TZCal.toGregorian(cal, c.y, c.mo, c.d);
    if (!back || back.y !== d.getUTCFullYear() || back.mo !== d.getUTCMonth() + 1 || back.d !== d.getUTCDate()) {
      bad++;
      if (!firstBad) firstBad = d.toISOString().slice(0, 10);
    }
  }
  check(`${cal} round-trip (${SAMPLES} dates${firstBad ? ", first bad " + firstBad : ""})`, bad, 0);
}

console.log("\nlocales");
const localeRoot = path.join(root, "_locales");
const localeFiles = fs.readdirSync(localeRoot)
  .map((locale) => [locale, path.join(localeRoot, locale, "messages.json")])
  .filter(([, file]) => fs.existsSync(file));
const englishMessages = JSON.parse(fs.readFileSync(path.join(localeRoot, "en", "messages.json"), "utf8"));
const englishKeys = Object.keys(englishMessages).sort();
const tokens = (message) => [...message.matchAll(/\$[A-Z][A-Z0-9_]*\$/g)].map((match) => match[0]).sort();
const placeholders = (entry) => Object.entries(entry.placeholders || {})
  .map(([name, value]) => `${name}:${value.content}`)
  .sort();

for (const [locale, file] of localeFiles) {
  const messages = JSON.parse(fs.readFileSync(file, "utf8"));
  check(`${locale} has every message key`, Object.keys(messages).sort().join("|"), englishKeys.join("|"));
  const invalid = englishKeys.filter((key) =>
    typeof messages[key]?.message !== "string" ||
    !messages[key].message.trim() ||
    tokens(messages[key].message).join("|") !== tokens(englishMessages[key].message).join("|") ||
    placeholders(messages[key]).join("|") !== placeholders(englishMessages[key]).join("|")
  );
  check(`${locale} messages and placeholders are valid`, invalid.join("|"), "");
}

console.log(failed ? `\n${failed} test(s) failed` : "\nall tests passed");
process.exit(failed ? 1 : 0);
