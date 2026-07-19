const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DEFAULTS = TZL.localDefaults();
const pad = TZL.pad;

const COMMON_TZ = [
  "UTC", "Asia/Tehran", "Asia/Shanghai", "Asia/Hong_Kong", "Asia/Taipei", "Asia/Tokyo",
  "Asia/Seoul", "Asia/Singapore", "Asia/Kolkata", "Asia/Dubai", "Asia/Riyadh", "Asia/Istanbul",
  "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Madrid", "Europe/Moscow",
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
  "America/Sao_Paulo", "Australia/Sydney", "Pacific/Auckland"
];

const CALENDARS = [
  ["gregory", "Gregorian"],
  ["persian", "Jalali / Solar Hijri (Persian)"],
  ["islamic-umalqura", "Hijri (Umm al-Qura)"],
  ["islamic-civil", "Hijri (tabular / civil)"],
  ["buddhist", "Buddhist"],
  ["indian", "Indian national"],
  ["roc", "Minguo (ROC)"],
  ["japanese", "Japanese"],
  ["coptic", "Coptic"],
  ["ethiopic", "Ethiopic"]
];

const $ = (id) => document.getElementById(id);
let host = null;

function fillZones(sel) {
  let all = [];
  try {
    all = Intl.supportedValuesOf("timeZone");
  } catch {}
  const seen = new Set();
  for (const z of [localTz, ...COMMON_TZ, ...all]) {
    if (seen.has(z)) continue;
    seen.add(z);
    const o = document.createElement("option");
    o.value = z;
    o.textContent = z === localTz ? `${z.replace(/_/g, " ")} (your timezone)` : z.replace(/_/g, " ");
    sel.appendChild(o);
  }
}

function fillCalendars(sel, { withAuto } = {}) {
  if (withAuto) {
    const o = document.createElement("option");
    o.value = "auto";
    o.textContent = "Auto-detect calendar";
    sel.appendChild(o);
  }
  for (const [id, label] of CALENDARS) {
    if (!TZCal.supported(id)) continue;
    const o = document.createElement("option");
    o.value = id;
    o.textContent = label;
    sel.appendChild(o);
  }
}

function updatePreview() {
  const now = new Date();
  const cal = $("dispCal").value;
  const c = TZCal.fromGregorian(cal, now.getFullYear(), now.getMonth() + 1, now.getDate());
  const t = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  $("preview").innerHTML =
    `<span class="preview__label">Right now</span>` +
    `<strong class="preview__value">${c.y}-${pad(c.mo)}-${pad(c.d)} · ${t}</strong>` +
    `<span class="preview__meta">${localTz.replace(/_/g, " ")}</span>`;
}

function updateInterfaceState() {
  const enabled = $("enabled").checked;
  document.body.classList.toggle("is-enabled", enabled);
  document.querySelector(".switch__label").textContent = enabled ? "On" : "Off";
  $("modeHint").textContent = $("mode").value === "tooltip"
    ? "The page stays untouched. Hover an underlined date or time to see its conversion."
    : "Converted values are softly highlighted and can be clicked to reveal the original.";
}

async function load() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  host = TZL.hostOf(tab?.url || "");

  $("host").textContent = host || "This page can't be modified";
  fillZones($("tz"));
  fillCalendars($("srcCal"), { withAuto: true });
  fillCalendars($("dispCal"));

  const { sites = {}, defaults = {} } = await chrome.storage.sync.get(["sites", "defaults"]);
  const cfg = { ...DEFAULTS, ...defaults, enabled: false, ...(sites[host] || {}) };
  $("enabled").checked = !!cfg.enabled;
  $("tz").value = cfg.tz;
  $("srcCal").value = cfg.sourceCalendar;
  $("dispCal").value = cfg.displayCalendar;
  $("mode").value = cfg.mode;
  $("order").value = cfg.dateOrder;
  updatePreview();
  updateInterfaceState();

  if (!host) {
    document.body.classList.add("is-unavailable");
    for (const el of document.querySelectorAll("input,select")) el.disabled = true;
  }
}

async function save() {
  updatePreview();
  updateInterfaceState();
  if (!host) return;
  const { sites = {} } = await chrome.storage.sync.get("sites");
  const cfg = {
    enabled: $("enabled").checked,
    tz: $("tz").value,
    sourceCalendar: $("srcCal").value,
    displayCalendar: $("dispCal").value,
    dateOrder: $("order").value,
    mode: $("mode").value
  };
  sites[host] = cfg;
  const next = { sites };
  if ($("asDefault").checked) {
    next.defaults = {
      tz: cfg.tz, sourceCalendar: cfg.sourceCalendar,
      displayCalendar: cfg.displayCalendar, dateOrder: cfg.dateOrder, mode: cfg.mode
    };
  }
  try {
    await chrome.storage.sync.set(next);
  } catch {
    // Sync storage is per-item capped (~8KB); surface the failure instead of
    // silently dropping the change.
    const meta = document.querySelector(".preview__meta");
    if (meta) meta.textContent = "Couldn't save — sync storage is full.";
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.action.setBadgeText({ tabId: tab.id, text: cfg.enabled ? "ON" : "" });
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: TZL.BADGE_COLOR });
}

document.addEventListener("DOMContentLoaded", () => {
  load();
  for (const id of ["enabled", "tz", "srcCal", "dispCal", "mode", "order", "asDefault"]) {
    $(id).addEventListener("change", save);
  }
});
