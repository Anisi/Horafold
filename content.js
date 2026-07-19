/**
 * Horafold — content script.
 * Idle until the current host is enabled in the popup.
 */
(() => {
  "use strict";

  const HOST = location.hostname;
  const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
  const DEFAULTS = { enabled: false, ...TZL.localDefaults() };
  const pad = TZL.pad;
  const t = (key, subs, fallback) => chrome.i18n.getMessage(key, subs) || fallback;
  const ORIG_BADGE = t("badgeOrig", null, "orig"); // CSS reads this via data-tzl-badge

  /** Human label for the zone converted values are shown in. */
  const destLabel = () => (cfg.displayTz || LOCAL_TZ).replace(/_/g, " ");

  let cfg = { ...DEFAULTS };
  let running = false;

  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION",
    "CODE", "PRE", "KBD", "SAMP", "SVG", "MATH", "HEAD", "TITLE"
  ]);

  // --- config ---------------------------------------------------------------

  async function loadConfig() {
    const { sites = {}, defaults = {} } = await chrome.storage.sync.get(["sites", "defaults"]);
    cfg = { ...DEFAULTS, ...defaults, ...(sites[HOST] || {}) };
    return cfg;
  }

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "sync" || (!changes.sites && !changes.defaults)) return;
    const prev = { ...cfg };
    await loadConfig();
    const changed = ["tz", "displayTz", "sourceCalendar", "displayCalendar", "dateOrder", "mode"].some((k) => prev[k] !== cfg[k]);
    if (!cfg.enabled) stop();
    else if (!prev.enabled || changed) {
      stop();
      start();
    }
  });

  // --- date context ---------------------------------------------------------

  const CTX_DATE = [
    /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/,
    /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/
  ];

  /** When source is a Hijri display, "auto" should read non-Gregorian years as
   *  Hijri, not Persian. Mirrors pickCalendar()'s year heuristic in tz-core. */
  function autoNonGregorian() {
    return /^islamic/.test(cfg.displayCalendar) ? cfg.displayCalendar : "persian";
  }

  /** Bare dates are only worth converting (and scanning for) when a calendar
   *  conversion is active. Shared with the popup via TZL. */
  const dateConversionActive = () => TZL.dateConversionActive(cfg);

  /** The calendar a source date/year is written in, honoring "auto". */
  function sourceCalendarFor(year) {
    const src = cfg.sourceCalendar;
    if (src && src !== "auto") return src;
    if (year >= 1200 && year <= 1600) return autoNonGregorian();
    return "gregory";
  }

  /** Nearest date in an ancestor, used to anchor bare times. */
  function contextDate(node) {
    let el = node.parentElement;
    for (let i = 0; el && i < 6; i++, el = el.parentElement) {
      const raw = el.textContent || "";
      if (raw.length > 4000) break;
      const t = TZCore.normalizeDigits(raw);
      for (const re of CTX_DATE) {
        const m = re.exec(t);
        if (m) {
          const y = +m[1], mo = +m[2], d = +m[3];
          const g = TZCal.toGregorian(sourceCalendarFor(y), y, mo, d);
          if (g) return g;
        }
      }
    }
    return null;
  }

  function scanCtx(node) {
    let cd;
    let cdComputed = false;
    return {
      tz: cfg.tz,
      dateOrder: cfg.dateOrder,
      year: new Date().getFullYear(),
      sourceCalendar: cfg.sourceCalendar,
      displayCalendar: cfg.displayCalendar,
      displayTz: cfg.displayTz,
      autoNonGregorian: autoNonGregorian(),
      convertDates: dateConversionActive(),
      // Only bare times read this; computing it walks up to 6 ancestors, so keep
      // it lazy — most nodes match a dated pattern and never touch it.
      get contextDate() {
        if (!cdComputed) {
          cd = contextDate(node);
          cdComputed = true;
        }
        return cd;
      }
    };
  }

  // --- DOM ------------------------------------------------------------------

  function convertible(node) {
    const parent = node.parentElement;
    if (!parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) return false;
    if (parent.classList.contains("tzl")) return false;
    if (parent.closest("[data-tzl-skip]")) return false;
    return true;
  }

  function makeSpan(original, local) {
    const span = document.createElement("span");
    const tooltipMode = cfg.mode === "tooltip";
    span.className = tooltipMode ? "tzl tzl-hint" : "tzl";
    span.textContent = tooltipMode ? original : local;
    span.dataset.tzlLocal = local;
    span.dataset.tzlOriginal = original;
    span.dataset.tzlBadge = ORIG_BADGE;
    span.title = tooltipMode
      ? `${local} — ${destLabel()}`
      : t("shownIn", [destLabel()], `Shown in ${destLabel()}. Click to see the page's original.`);
    return span;
  }

  function processTextNode(node) {
    if (!convertible(node)) return;
    const text = node.nodeValue;
    if (!text || text.length > 3000) return;
    // normalizeDigits folds Persian/Arabic digits to ASCII, so one prefilter
    // covers every script. Bare dates are only scanned when they can change.
    const norm = TZCore.normalizeDigits(text);
    if (!/\d[:：]\d{2}/.test(norm) && !(dateConversionActive() && TZCore.hasDate(norm))) return;

    const hits = TZCore.scan(text, scanCtx(node));
    if (!hits.length) return;

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const h of hits) {
      if (h.start < cursor) continue;
      if (h.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, h.start)));
      frag.appendChild(makeSpan(h.orig, h.text));
      cursor = h.end;
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
    node.parentNode.replaceChild(frag, node);
  }

  /** Same skip rules as convertible(), but for an element (a <time> node). */
  function convertibleEl(el) {
    if (el.dataset.tzlDone || el.classList.contains("tzl")) return false;
    if (el.isContentEditable) return false; // inherited: true inside any editor
    if (el.closest("[data-tzl-skip]")) return false;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (SKIP_TAGS.has(p.tagName)) return false;
    }
    return true;
  }

  /** Display string for a <time datetime> value, or null to leave it alone. */
  function timeLocal(attr) {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(attr);
    if (dateOnly) {
      // No time to convert. Re-express only the calendar; for Gregorian that is
      // a no-op, so don't touch it (and never fabricate a clock time).
      if (cfg.displayCalendar === "gregory") return null;
      const c = TZCal.fromGregorian(cfg.displayCalendar, +dateOnly[1], +dateOnly[2], +dateOnly[3]);
      return `${c.y}-${pad(c.mo)}-${pad(c.d)}`;
    }
    const full = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(attr);
    if (!full) return null;
    const [, y, mo, d, h, mi, s, off] = full;
    // With an offset the value is an absolute instant; without one it is a
    // floating wall-clock time, which we read in the page's source timezone.
    const dt = off
      ? new Date(attr.replace(" ", "T"))
      : TZCore.zonedToDate(+y, +mo, +d, +h, +mi, s ? +s : 0, cfg.tz);
    if (isNaN(dt)) return null;
    const p = TZCore.zoneParts(dt, cfg.displayTz); // wall clock in the destination zone
    const c = TZCal.fromGregorian(cfg.displayCalendar, p.y, p.mo, p.d);
    return `${c.y}-${pad(c.mo)}-${pad(c.d)} ${pad(p.h)}:${pad(p.mi)}`;
  }

  /** <time datetime="..."> converted from its machine-readable value. */
  function processTimeElements(root) {
    if (!root.querySelectorAll) return;
    const els = root.matches && root.matches("time[datetime]") ? [root] : [];
    els.push(...root.querySelectorAll("time[datetime]"));
    for (const el of els) {
      if (!convertibleEl(el) || !/\d/.test(el.textContent || "")) continue;
      const local = timeLocal(el.getAttribute("datetime"));
      if (local === null || local === el.textContent) continue;
      el.dataset.tzlDone = "1";
      el.dataset.tzlOriginal = el.textContent;
      el.dataset.tzlLocal = local;
      el.dataset.tzlBadge = ORIG_BADGE;
      el.classList.add("tzl");
      if (cfg.mode === "tooltip") {
        el.classList.add("tzl-hint");
        el.title = `${local} — ${destLabel()}`;
      } else {
        el.textContent = local;
        el.title = t("shownIn", [destLabel()], `Shown in ${destLabel()}. Click to see the page's original.`);
      }
    }
  }

  function walk(root) {
    if (root.nodeType === Node.TEXT_NODE) return processTextNode(root);
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    processTimeElements(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(processTextNode);
  }

  // --- click to flip between original and converted -------------------------

  // Bubble phase, no stopPropagation: flipping a converted value must not
  // swallow the page's own click handlers (links, buttons, SPA routers).
  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest(".tzl");
    if (!el || !el.dataset.tzlOriginal) return;
    const showingOriginal = el.textContent === el.dataset.tzlOriginal;
    el.textContent = showingOriginal ? el.dataset.tzlLocal : el.dataset.tzlOriginal;
    el.classList.toggle("tzl-original", !showingOriginal);
    el.classList.toggle("tzl-hint", !showingOriginal && cfg.mode === "tooltip");
    el.title = showingOriginal
      ? t("shownIn", [destLabel()], `Shown in ${destLabel()}. Click to see the page's original.`)
      : `${el.dataset.tzlLocal} — ${destLabel()}`;
  });

  // --- lifecycle ------------------------------------------------------------

  let observer = null;
  let queued = false;
  const pending = [];

  function start() {
    if (running || !document.body) return;
    running = true;
    walk(document.body);
    observer = new MutationObserver((muts) => {
      for (const mu of muts) {
        for (const n of mu.addedNodes) pending.push(n);
        if (mu.type === "characterData") pending.push(mu.target);
      }
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const batch = pending.splice(0);
        observer.disconnect();
        for (const n of batch) if (n.isConnected) walk(n);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function stop() {
    running = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    // Restore straight from the DOM (no long-lived Set of nodes to leak).
    for (const el of document.querySelectorAll(".tzl")) {
      if (el.dataset.tzlOriginal === undefined) continue;
      if (el.tagName === "TIME") {
        el.textContent = el.dataset.tzlOriginal;
        el.classList.remove("tzl", "tzl-hint", "tzl-original");
        el.removeAttribute("title");
        delete el.dataset.tzlDone;
      } else {
        el.replaceWith(document.createTextNode(el.dataset.tzlOriginal));
      }
    }
  }

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg?.type === "tzl:ping") sendResponse({ running, host: HOST, localTz: LOCAL_TZ, mode: cfg.mode });
  });

  loadConfig().then(() => {
    if (!cfg.enabled) return;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  });
})();
