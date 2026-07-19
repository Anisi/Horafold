const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const DEFAULTS = TZL.localDefaults();
const pad = TZL.pad;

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

const CALENDARS = [
  ["gregory", "Gregorian"],
  ["persian", "Jalali / Solar Hijri"],
  ["islamic-umalqura", "Hijri (Umm al-Qura)"],
  ["islamic-civil", "Hijri (tabular)"],
  ["buddhist", "Buddhist"],
  ["indian", "Indian national"],
  ["roc", "Minguo (ROC)"],
  ["japanese", "Japanese"],
  ["coptic", "Coptic"],
  ["ethiopic", "Ethiopic"]
];
const CAL_LABEL = Object.fromEntries(CALENDARS.map(([id, l]) => [id, l.split(" /")[0].split(" (")[0]]));

const $ = (id) => document.getElementById(id);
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
function egFmt(tz, now) {
  let f = egFmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit"
    });
    egFmtCache.set(tz, f);
  }
  return f.format(now);
}

/** Mirrors content.js: dates are rewritten when the display or an explicit
 *  source calendar is non-Gregorian, even if the timezones match. */
function calConverts() {
  return cfg.displayCalendar !== "gregory" ||
    (cfg.sourceCalendar !== "gregory" && cfg.sourceCalendar !== "auto");
}

function renderExample() {
  if (!cfg) return;
  const eg = $("egRow");
  const now = new Date();
  if (cfg.tz !== cfg.displayTz) {
    // Live timezone conversion.
    eg.replaceChildren(
      span("kick", "now"), span("from", egFmt(cfg.tz, now)),
      span("word", "becomes"), span("to", egFmt(cfg.displayTz, now))
    );
  } else if (calConverts()) {
    // Same zone, but a calendar conversion is active — show today in each calendar.
    const srcCal = cfg.sourceCalendar === "auto" ? "gregory" : cfg.sourceCalendar;
    const a = TZCal.fromGregorian(srcCal, now.getFullYear(), now.getMonth() + 1, now.getDate());
    const b = TZCal.fromGregorian(cfg.displayCalendar, now.getFullYear(), now.getMonth() + 1, now.getDate());
    eg.replaceChildren(
      span("kick", "today"), span("from", `${a.y}-${pad(a.mo)}-${pad(a.d)}`),
      span("word", "becomes"), span("to", `${b.y}-${pad(b.mo)}-${pad(b.d)}`)
    );
  } else {
    eg.replaceChildren(span("flat", "This page already matches your settings."));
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
  $("srcMeta").textContent = `${src.offset} · ${CAL_LABEL[cfg.sourceCalendar] || "Auto"}`;
  $("dstCity").textContent = dst.city;
  $("dstMeta").textContent = `${dst.offset} · ${CAL_LABEL[cfg.displayCalendar] || "Gregorian"}`;
  $("convHead").textContent = converts && calConverts()
    ? "Dates and times shown your way"
    : converts
      ? "Times shown in your timezone"
      : calConverts()
        ? "Dates shown in your calendar"
        : "Page already matches your settings";

  renderExample();

  for (const b of segBtns) b.setAttribute("aria-pressed", String(b.dataset.mode === cfg.mode));
}

// --- picker ------------------------------------------------------------------

function fillPickerCal(side) {
  const sel = $("pickerCal");
  sel.replaceChildren();
  const prefix = side === "src" ? "Page calendar: " : "Your calendar: ";
  if (side === "src") {
    const o = document.createElement("option");
    o.value = "auto";
    o.textContent = prefix + "Auto-detect";
    sel.appendChild(o);
  }
  for (const [id, label] of CALENDARS) {
    if (!TZCal.supported(id)) continue;
    const o = document.createElement("option");
    o.value = id;
    o.textContent = prefix + label;
    sel.appendChild(o);
  }
  sel.value = side === "src" ? cfg.sourceCalendar : cfg.displayCalendar;
}

function renderPickerList(query) {
  const q = (query || "").trim().toLowerCase();
  const cur = pickerSide === "src" ? cfg.tz : cfg.displayTz;
  // No query: a short curated list plus your own/current zones. Query: all zones.
  const pool = q ? ALL_TZ : [...new Set([cur, localTz, ...TZLIST])];
  const rows = pool.map((id) => tzInfo(id))
    .filter((r) => !q || (`${r.city} ${r.region} ${r.id} ${r.offset}`).toLowerCase().includes(q))
    .sort((a, b) => a.offMin - b.offMin || a.city.localeCompare(b.city));

  const list = $("pickerList");
  list.replaceChildren();
  if (!rows.length) {
    const e = document.createElement("div");
    e.className = "picker__empty";
    e.textContent = "No matching timezone found.";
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
    btn.append(c, span("tzrow__off", r.offset));
    btn.addEventListener("click", () => pickZone(r.id));
    list.appendChild(btn);
  }
}

function openPicker(side) {
  pickerSide = side;
  $("pickerTitle").textContent = side === "src" ? "Page timezone and calendar" : "Your timezone and calendar";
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
  $("host").textContent = host || "Horafold can't run on this page";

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
    $("host").textContent = "Couldn't save. Chrome Sync is full.";
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.action.setBadgeText({ tabId: tab.id, text: cfg.enabled ? "ON" : "" });
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: TZL.BADGE_COLOR });
}

document.addEventListener("DOMContentLoaded", () => {
  segBtns = [...document.querySelectorAll(".seg__btn")];
  load();
  setInterval(renderExample, 1000); // keep the live example ticking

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
