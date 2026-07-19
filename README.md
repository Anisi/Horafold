# TimeLens

Chrome extension that rewrites dates and times on **any** web page into your timezone and your calendar system — Gregorian, Jalali (Solar Hijri), Hijri and others. Off by default; you enable it per site.

## Install (unpacked)

1. `chrome://extensions` → enable **Developer mode**
2. **Load unpacked** → select this folder
3. Open a site, click the TimeLens icon, tick **Convert times on this site**

## Per-site settings

| Setting | What it does |
|---|---|
| **Page is written in** | Source timezone + source calendar (`Auto-detect` reads years 1200–1600 as Jalali) |
| **Show times as** | Display calendar — Gregorian, Jalali, Hijri (Umm al-Qura / civil), Buddhist, Indian, Minguo, Coptic, Ethiopic… whatever your Chrome's ICU supports |
| **Display** | *Replace times on the page*, or *Keep page text and show the converted value on hover* |
| **Ambiguous numeric dates** | How to read `1/7/2026` — auto, MM/DD/YYYY, or DD/MM/YYYY |
| **Use as defaults for new sites** | Seeds the settings for the next site you enable |

Settings live in `chrome.storage.sync`, so they follow your Chrome profile.

## What it detects

| Input | Output (example: page in Shanghai, you in Berlin) |
|---|---|
| `2026-07-19 20:00:00` | `2026-07-19 14:00:00` |
| `2026/07/19 20:00-21:30` | `2026/07/19 14:00-15:30` |
| `2026年7月19日 下午8:00` | `2026年7月19日 下午2:00` |
| `July 19, 2026 8:00 PM` | `Jul 19, 2026 2:00 PM` |
| `19 Jul 2026 20:00` | `19 Jul 2026 14:00` |
| `07/19/2026 8:00 PM - 9:30 PM` | `07/19/2026 2:00 PM-3:30 PM` |
| `19.07.2026 20:00` | `19.07.2026 14:00` |
| `07-19 20:00` | `07-19 14:00` |
| `19:00-20:00` | `13:00-14:00` |
| `2026-07-19T20:00:00+08:00` | `2026-07-19 14:00:00` |
| `۱۴۰۵/۰۴/۲۸ ساعت ۲۰:۳۰` (Tehran) | `۲۰۲۶/۰۷/۱۹ ۱۹:۰۰` |
| `۲۸ تیر ۱۴۰۵ ۹:۰۰ صبح` | `۱۹ Jul ۲۰۲۶ ۷:۳۰ صبح` |
| `<time datetime="…">` | converted from the machine-readable value |

Behavior details:

- Output keeps the original's shape — separator, field order, 12h/24h, AM/PM, Chinese 上午/下午, Persian صبح/بعدازظهر, and Persian/Arabic-Indic digits.
- ISO strings carrying their own offset (`+08:00`, `Z`) are converted from that offset, ignoring the site's source setting.
- Bare times are anchored to the nearest date in surrounding markup, else today.
- Ranges crossing midnight get a `(+1)` marker.
- DST is handled through real IANA zone lookups, not a fixed offset.
- If the conversion produces the same string, nothing is touched.
- Skipped: `script`, `style`, `input`, `textarea`, `code`, `pre`, contenteditable, and anything under `[data-tzl-skip]`.

## On the page

- **Replace mode** — converted values are highlighted in emerald with a small clock marker. Click one to flip it to the page's original (red, `orig`); click again to flip back.
- **Hover mode** — page text is left alone, with a dotted underline; hovering shows the converted value in a tooltip.
- A MutationObserver keeps up with AJAX, pagination and SPA navigation.
- Toggling a site off restores the original text immediately, no reload.

## Development

```bash
npm test     # pure-logic tests: parsing, timezone math, calendar round-trips
npm run build  # produces timelens.zip for the Chrome Web Store
```

| File | Role |
|---|---|
| `common.js` | Shared helpers (defaults, host parsing, badge color) used by every context |
| `calendars.js` | Gregorian ⇄ other calendars, via ICU + a calibrated inverse search |
| `tz-core.js` | Timezone math and all date/time pattern detection (no DOM) |
| `content.js` | DOM walking, highlighting, hover/replace modes, live updates |
| `popup.html/js` | Per-site settings |
| `background.js` | Badge state, first-run defaults |

## Privacy

No network requests, no analytics, no data collection. Everything runs locally; the only stored data is your per-site preferences in Chrome sync storage.

## License

MIT
