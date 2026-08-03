# Horafold

**See dates and times in the timezone and calendar you use.**

Horafold is a private Chrome extension that converts dates and times directly on any webpage. Set the timezone and calendar a site uses, then choose how you want to see them. Horafold stays off until you enable it for a site.

## Install (unpacked)

1. `chrome://extensions` → enable **Developer mode**
2. **Load unpacked** → select this folder
3. Open a webpage, click the Horafold icon, and switch it on for that site

## Make each site local to you

| Setting | What you control |
|---|---|
| **Page uses** | The webpage's timezone and calendar. Auto-detect treats years from 1200–1600 as Jalali. |
| **You see** | The timezone and calendar Horafold converts to: Gregorian, Jalali, Hijri, Buddhist, Indian, Minguo, Coptic, Ethiopic, and more. |
| **Show conversions** | Replace the original text, or leave it in place and show the conversion on hover. |
| **How to read 1/7/2026** | Choose automatic, month/day/year, or day/month/year for ambiguous numeric dates. |
| **Use for new sites** | Start the next site with the same settings. |

Settings sync through your Chrome profile.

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

## Choose how conversions appear

- **Replace text** highlights converted values with a small clock marker. Select one to see the page's original, then select it again to switch back.
- **On hover** leaves the page text in place and underlines it. Hover to see the converted value.
- Horafold keeps up with content loaded by AJAX, pagination, and single-page navigation.
- Switch Horafold off to restore the original text immediately. No reload needed.

## Languages

The popup follows your browser's language and falls back to English. It ships with **English, Persian (فارسی), Arabic (العربية), Hebrew (עברית), Brazilian and European Portuguese (Português), Spanish (Español), French (Français), German (Deutsch), Simplified Chinese (简体中文), and Japanese (日本語)**, with right-to-left layout applied automatically. Translations live in [`_locales/`](_locales/) — see [CONTRIBUTING.md](CONTRIBUTING.md) to add one.

## Development

```bash
npm test     # pure-logic tests: parsing, timezone math, calendar round-trips
npm run build  # produces horafold.zip for the Chrome Web Store
```

| File | Role |
|---|---|
| `_locales/` | UI translations (`en`, `fa`, `ar`, `he`, `pt_BR`, `pt_PT`, `es`, `fr`, `de`, `zh_CN`, `ja`) via `chrome.i18n` |
| `common.js` | Shared helpers (defaults, host parsing, badge color) used by every context |
| `calendars.js` | Gregorian ⇄ other calendars, via ICU + a calibrated inverse search |
| `tz-core.js` | Timezone math and all date/time pattern detection (no DOM) |
| `content.js` | DOM walking, highlighting, hover/replace modes, live updates |
| `popup.html/js` | Per-site settings |
| `background.js` | Badge state, first-run defaults |

## Privacy

Horafold makes no network requests and uses no analytics or tracking. Conversion happens locally. The only data it saves is your per-site settings in Chrome Sync.

## Contributing

Contributions are welcome — bug reports, timezone/calendar edge cases, and translations especially. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, and note that this project follows a [Code of Conduct](CODE_OF_CONDUCT.md). Run `npm test` before opening a pull request.

## License

[MIT](LICENSE) © Mojtaba
