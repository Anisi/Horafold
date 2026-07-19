/**
 * common.js — small shared helpers used by every context (content script,
 * popup, service worker). Same IIFE-global pattern as TZCore/TZCal so it loads
 * as a classic script: content_scripts array, <script> in the popup, and
 * importScripts() in the service worker. Exposed as globalThis.TZL.
 */
(function (root) {
  "use strict";

  const BADGE_COLOR = "#56669f";

  /** Zero-pad to two digits, e.g. 7 -> "07". */
  const pad = (n) => String(n).padStart(2, "0");

  /** First-run / new-site settings, seeded from the user's own locale. */
  function localDefaults() {
    const r = Intl.DateTimeFormat().resolvedOptions();
    return {
      // Values with their own offset (Z, +08:00, <time datetime>) convert from
      // that offset; for bare times the page's zone can't be detected, so
      // fall back to UTC rather than silently assuming the user's own zone.
      tz: "UTC",
      displayTz: r.timeZone || "UTC", // where to show times; defaults to your own zone
      sourceCalendar: "auto",
      displayCalendar: r.calendar || "gregory",
      dateOrder: "auto",
      mode: "replace" // "replace" | "tooltip"
    };
  }

  /** Whether bare dates are worth converting: the display calendar is
   *  non-Gregorian, or an explicit non-Gregorian source calendar is set.
   *  Shared so the popup preview and the content script never disagree. */
  function dateConversionActive(cfg) {
    return cfg.displayCalendar !== "gregory" ||
      (cfg.sourceCalendar !== "gregory" && cfg.sourceCalendar !== "auto");
  }

  /** Hostname for http(s) pages we can act on, else null. */
  function hostOf(url) {
    try {
      const u = new URL(url);
      return /^https?:$/.test(u.protocol) ? u.hostname : null;
    } catch {
      return null;
    }
  }

  root.TZL = { BADGE_COLOR, pad, localDefaults, dateConversionActive, hostOf };
})(typeof globalThis !== "undefined" ? globalThis : this);
