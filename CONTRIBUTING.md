# Contributing to Horafold

Thanks for your interest in improving Horafold! Bug reports, timezone/calendar
edge cases, and translations are all especially valuable.

This project has no build step and no runtime dependencies — it's plain,
dependency-free JavaScript that runs directly as a Chrome MV3 extension.

## Getting started

1. Fork and clone the repository.
2. Load it unpacked: `chrome://extensions` → enable **Developer mode** →
   **Load unpacked** → select the project folder.
3. After editing, click the reload ↻ on the Horafold card and reopen your tab.

## Running the tests

The parsing, timezone math, and calendar round-trips are covered by a pure-logic
suite that needs only Node (no dependencies):

```bash
npm test
```

Please run it before opening a pull request, and add a case for any behavior you
change or fix. Tests are deterministic — no network, no randomness.

## Reporting bugs

Open an issue with:

- the input text as it appears on the page,
- your **Page uses** and **You see** settings (timezones and calendars),
- what you expected versus what you got.

A minimal snippet that reproduces the problem is the most helpful thing you can
provide.

## Adding or improving a translation

The UI is localized with `chrome.i18n` and the [`_locales/`](_locales/) folder.

1. Copy [`_locales/en/messages.json`](_locales/en/messages.json) to
   `_locales/<lang>/messages.json` (e.g. `_locales/de/messages.json`).
2. Translate every `message` value. **Keep the keys and any `$CAL$`
   placeholders unchanged.**
3. Right-to-left layout is applied automatically for RTL languages — no CSS
   needed.
4. Reload the extension with your browser set to that language and check the
   popup.

Every locale must define the same set of keys as `en`.

## Code style

- Match the surrounding code: vanilla JS, no frameworks, no dependencies.
- Keep DOM-free logic in `tz-core.js` / `calendars.js` so it stays testable.
- Prefer small, focused pull requests with a clear description of the change.

## Pull requests

1. Create a topic branch off `master`.
2. Make your change and run `npm test`.
3. Describe what changed and why, and link any related issue.

By contributing, you agree that your contributions are licensed under the
project's [MIT License](LICENSE). This project follows a
[Code of Conduct](CODE_OF_CONDUCT.md) — please be respectful.
