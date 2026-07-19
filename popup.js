const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const DEFAULTS = TZL.localDefaults();

// Curated, offset-sorted zone list — a searchable shortlist beats the 400-entry dump.
const TZLIST = [
  "Pacific/Honolulu", "America/Anchorage", "America/Los_Angeles", "America/Denver", "America/Phoenix",
  "America/Chicago", "America/Mexico_City", "America/New_York", "America/Toronto", "America/Bogota",
  "America/Lima", "America/Santiago", "America/Sao_Paulo", "America/Argentina/Buenos_Aires",
  "Atlantic/Azores", "Europe/London", "Europe/Lisbon", "Europe/Dublin", "Europe/Madrid", "Europe/Paris",
  "Europe/Berlin", "Europe/Rome", "Europe/Amsterdam", "Europe/Zurich", "Europe/Stockholm", "Europe/Athens",
  "Europe/Helsinki", "Europe/Kyiv", "Europe/Istanbul", "Europe/Moscow", "Africa/Casablanca", "Africa/Lagos",
  "Africa/Cairo", "Africa/Johannesburg", "Africa/Nairobi", "Asia/Jerusalem", "Asia/Riyadh", "Asia/Baghdad",
  "Asia/Tehran", "Asia/Dubai", "Asia/Karachi", "Asia/Kabul", "Asia/Kolkata", "Asia/Kathmandu", "Asia/Dhaka",
  "Asia/Yangon", "Asia/Bangkok", "Asia/Jakarta", "Asia/Shanghai", "Asia/Hong_Kong", "Asia/Singapore",
  "Asia/Taipei", "Asia/Manila", "Asia/Seoul", "Asia/Tokyo", "Australia/Perth", "Australia/Adelaide",
  "Australia/Sydney", "Australia/Brisbane", "Pacific/Guam", "Pacific/Auckland", "Pacific/Fiji", "UTC"
];

// Calendars in display order, each with its i18n message key. Single source of
// truth — CAL_MSG (id -> key) is derived, so the two never drift. Labels come
// from _locales, not from here.
const CALENDARS = [
  ["gregory", "calGregory"],
  ["persian", "calPersian"],
  ["islamic-umalqura", "calIslamicUmalqura"],
  ["islamic-civil", "calIslamicCivil"],
  ["buddhist", "calBuddhist"],
  ["indian", "calIndian"],
  ["roc", "calRoc"],
  ["japanese", "calJapanese"],
  ["coptic", "calCoptic"],
  ["ethiopic", "calEthiopic"]
];
const $ = (id) => document.getElementById(id);
const t = (key, subs) => chrome.i18n.getMessage(key, subs) || "";
// @@ui_locale comes back underscored (e.g. "en_US"); Intl needs hyphenated
// BCP-47 tags, so normalize and fall back to "en" if the tag is still invalid.
const UI_LOCALE = (() => {
  const raw = (t("@@ui_locale") || "en").replace(/_/g, "-");
  try { new Intl.DateTimeFormat(raw); return raw; } catch { return "en"; }
})();

const CAL_MSG = Object.fromEntries([["auto", "calAuto"], ...CALENDARS]);
const calLabel = (id) => t(CAL_MSG[id] || "calGregory");

/** Fill static [data-i18n*] text/attributes and set the layout direction. */
function applyI18n() {
  document.documentElement.lang = UI_LOCALE.replace("_", "-");
  document.documentElement.dir = t("@@bidi_dir") || "ltr";
  $("arrow").textContent = document.documentElement.dir === "rtl" ? "←" : "→";
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle);
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of document.querySelectorAll("[data-i18n-aria-label]")) el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
}

let host = null;
let cfg = null;
let pickerSide = null; // null | "src" | "dst"
let segBtns = [];

// --- timezone helpers --------------------------------------------------------

// Every IANA zone, so search reaches beyond the curated browse list.
const ALL_TZ = (() => {
  let all = [];
  try { all = Intl.supportedValuesOf("timeZone"); } catch {}
  return [...new Set([...TZLIST, localTz, ...all])];
})();

const offFmtCache = new Map();
function tzInfo(tz, at = new Date()) {
  const parts = tz.split("/");
  const city = (parts.pop() || tz).replace(/_/g, " ");
  const region = parts.length ? parts[0].replace(/_/g, " ") : "";
  let offset = "UTC";
  let offMin = 0;
  try {
    let f = offFmtCache.get(tz);
    if (!f) {
      f = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" });
      offFmtCache.set(tz, f);
    }
    const val = f.formatToParts(at).find((p) => p.type === "timeZoneName").value; // "GMT+8" / "GMT-4:30" / "GMT"
    const m = /([+-])(\d{1,2})(?::(\d{2}))?/.exec(val);
    if (m) {
      offMin = (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + (+m[3] || 0));
      offset = `UTC${m[1]}${+m[2]}${m[3] ? ":" + m[3] : ""}`;
    }
  } catch {}
  return { id: tz, city, region, offset, offMin };
}

// Live example: the current moment shown in each zone, refreshed every second.
const egFmtCache = new Map();
function egFmt(tz, calendar, now) {
  const key = `${tz}|${calendar}`;
  let f = egFmtCache.get(key);
  if (!f) {
    const opts = { calendar, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" };
    try {
      f = new Intl.DateTimeFormat(UI_LOCALE, { timeZone: tz, ...opts });
    } catch {
      f = new Intl.DateTimeFormat(UI_LOCALE, opts); // stale/unknown zone -> local time
    }
    egFmtCache.set(key, f);
  }
  return f.format(now);
}

const numFmt = new Intl.NumberFormat(UI_LOCALE, { useGrouping: false });
const num2Fmt = new Intl.NumberFormat(UI_LOCALE, { useGrouping: false, minimumIntegerDigits: 2 });
const calDate = ({ y, mo, d }) => `${numFmt.format(y)}-${num2Fmt.format(mo)}-${num2Fmt.format(d)}`;

// Whether a calendar conversion is active (shared with content.js via TZL).
const calConverts = () => TZL.dateConversionActive(cfg);

function renderExample() {
  if (!cfg) return;
  const eg = $("egRow");
  const now = new Date();
  if (cfg.tz !== cfg.displayTz) {
    // Live timezone conversion.
    const srcCal = cfg.sourceCalendar === "auto" ? "gregory" : cfg.sourceCalendar;
    eg.replaceChildren(
      span("kick", t("egNow")), span("from", egFmt(cfg.tz, srcCal, now)),
      span("word", t("egBecomes")), span("to", egFmt(cfg.displayTz, cfg.displayCalendar, now))
    );
  } else if (calConverts()) {
    // Same zone, but a calendar conversion is active — show today in each calendar.
    const srcCal = cfg.sourceCalendar === "auto" ? "gregory" : cfg.sourceCalendar;
    const a = TZCal.fromGregorian(srcCal, now.getFullYear(), now.getMonth() + 1, now.getDate());
    const b = TZCal.fromGregorian(cfg.displayCalendar, now.getFullYear(), now.getMonth() + 1, now.getDate());
    eg.replaceChildren(
      span("kick", t("egToday")), span("from", calDate(a)),
      span("word", t("egBecomes")), span("to", calDate(b))
    );
  } else {
    eg.replaceChildren(span("flat", t("alreadyMatches")));
  }
}

function span(cls, text) {
  const s = document.createElement("span");
  s.className = cls;
  s.textContent = text;
  return s;
}

// --- render ------------------------------------------------------------------

function render() {
  const enabled = $("enabled").checked;
  document.body.classList.toggle("is-enabled", enabled);

  const src = tzInfo(cfg.tz);
  const dst = tzInfo(cfg.displayTz);
  const converts = cfg.tz !== cfg.displayTz;

  $("srcCity").textContent = src.city;
  $("srcMeta").textContent = `${src.offset} · ${calLabel(cfg.sourceCalendar)}`;
  $("dstCity").textContent = dst.city;
  $("dstMeta").textContent = `${dst.offset} · ${calLabel(cfg.displayCalendar)}`;
  $("convHead").textContent =
    converts && calConverts() ? t("headBoth")
      : converts ? t("headTimes")
        : calConverts() ? t("headDates")
          : t("headNone");

  renderExample();

  for (const b of segBtns) b.setAttribute("aria-pressed", String(b.dataset.mode === cfg.mode));
}

// --- picker ------------------------------------------------------------------

function fillPickerCal(side) {
  const sel = $("pickerCal");
  sel.replaceChildren();
  const key = side === "src" ? "pageCalendarLabel" : "yourCalendarLabel";
  const opt = (value) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = t(key, [calLabel(value)]);
    sel.appendChild(o);
  };
  if (side === "src") opt("auto");
  for (const [id] of CALENDARS) if (TZCal.supported(id)) opt(id);
  sel.value = side === "src" ? cfg.sourceCalendar : cfg.displayCalendar;
}

function renderPickerList(query) {
  const q = (query || "").trim().toLowerCase();
  const cur = pickerSide === "src" ? cfg.tz : cfg.displayTz;
  // No query: a short curated list plus your own/current zones. Query: all zones.
  const pool = q ? ALL_TZ : [...new Set([cur, localTz, ...TZLIST])];
  // tzInfo builds a formatter per zone, so prefilter name queries on the id
  // string first; only offset-style queries (with a digit/sign/colon) need to
  // scan every zone's computed offset.
  const offsetish = /[-+:\d]/.test(q);
  const ids = q && !offsetish ? pool.filter((id) => id.toLowerCase().replace(/_/g, " ").includes(q)) : pool;
  const rows = ids.map((id) => tzInfo(id))
    .filter((r) => !q || (`${r.city} ${r.region} ${r.id} ${r.offset}`).toLowerCase().includes(q))
    .sort((a, b) => a.offMin - b.offMin || a.city.localeCompare(b.city));

  const list = $("pickerList");
  list.replaceChildren();
  if (!rows.length) {
    const e = document.createElement("div");
    e.className = "picker__empty";
    e.textContent = t("noZone");
    list.appendChild(e);
    return;
  }
  for (const r of rows) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tzrow";
    btn.setAttribute("role", "option");
    if (r.id === cur) btn.setAttribute("aria-selected", "true");
    const c = document.createElement("span");
    c.className = "tzrow__c";
    c.append(span("tzrow__city", r.city), span("tzrow__region", r.region || r.id));
    const off = span("tzrow__off", r.offset);
    off.dir = "ltr";
    btn.append(c, off);
    btn.addEventListener("click", () => pickZone(r.id));
    list.appendChild(btn);
  }
}

function openPicker(side) {
  pickerSide = side;
  $("pickerTitle").textContent = side === "src" ? t("pickerSrcTitle") : t("pickerDstTitle");
  fillPickerCal(side);
  $("pickerSearch").value = "";
  renderPickerList("");
  $("picker").hidden = false;
  $("pickerSearch").focus();
}

function closePicker() {
  pickerSide = null;
  $("picker").hidden = true;
}

function pickZone(id) {
  if (pickerSide === "dst") cfg.displayTz = id;
  else cfg.tz = id;
  closePicker();
  render();
  save();
}

// --- load / save -------------------------------------------------------------

async function load() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  host = TZL.hostOf(tab?.url || "");
  $("host").textContent = host || t("popupUnavailable");

  const { sites = {}, defaults = {} } = await chrome.storage.sync.get(["sites", "defaults"]);
  cfg = { ...DEFAULTS, ...defaults, enabled: false, ...(sites[host] || {}) };
  if (!cfg.displayTz) cfg.displayTz = localTz;

  $("enabled").checked = !!cfg.enabled;
  $("order").value = cfg.dateOrder;
  $("asDefault").checked = false;
  render();

  if (!host) {
    document.body.classList.add("is-unavailable");
    for (const el of document.querySelectorAll("input, select, button")) el.disabled = true;
  }
}

async function save() {
  render();
  if (!host) return;
  cfg.enabled = $("enabled").checked;
  cfg.dateOrder = $("order").value;

  const { sites = {} } = await chrome.storage.sync.get("sites");
  const store = {
    enabled: cfg.enabled, tz: cfg.tz, displayTz: cfg.displayTz,
    sourceCalendar: cfg.sourceCalendar, displayCalendar: cfg.displayCalendar,
    dateOrder: cfg.dateOrder, mode: cfg.mode
  };
  sites[host] = store;
  const next = { sites };
  if ($("asDefault").checked) {
    next.defaults = {
      tz: store.tz, displayTz: store.displayTz, sourceCalendar: store.sourceCalendar,
      displayCalendar: store.displayCalendar, dateOrder: store.dateOrder, mode: store.mode
    };
  }
  try {
    await chrome.storage.sync.set(next);
  } catch {
    $("host").textContent = t("saveFull");
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.action.setBadgeText({ tabId: tab.id, text: cfg.enabled ? "ON" : "" });
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: TZL.BADGE_COLOR });
}

document.addEventListener("DOMContentLoaded", () => {
  segBtns = [...document.querySelectorAll(".seg__btn")];
  applyI18n();
  load();
  // Only the live-clock example changes per second; the "today"/"already
  // matches" states are static, so don't churn the DOM for them.
  setInterval(() => { if (cfg && cfg.tz !== cfg.displayTz) renderExample(); }, 1000);

  $("enabled").addEventListener("change", save);
  $("order").addEventListener("change", save);
  $("asDefault").addEventListener("change", save);

  for (const b of segBtns) {
    b.addEventListener("click", () => { cfg.mode = b.dataset.mode; save(); });
  }
  $("srcSide").addEventListener("click", () => openPicker("src"));
  $("dstSide").addEventListener("click", () => openPicker("dst"));
  $("pickerClose").addEventListener("click", closePicker);
  $("pickerSearch").addEventListener("input", (e) => renderPickerList(e.target.value));
  $("pickerCal").addEventListener("change", (e) => {
    if (pickerSide === "src") cfg.sourceCalendar = e.target.value;
    else cfg.displayCalendar = e.target.value;
    render();
    save();
  });
});
