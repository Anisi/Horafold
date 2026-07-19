# Horafold — Chrome Web Store listing

## Product details

**Name**

Horafold — Timezone & Calendar Converter

**Summary (98/132 characters)**

Convert webpage dates and times into your timezone and calendar—privately, with per-site controls.

**Category**

Tools

**Language**

English

**Detailed description**

Horafold makes dates and times on the web feel local. Enable it for a site, tell Horafold which timezone and calendar the page uses, and choose the timezone and calendar you want to see. Conversion happens directly in your browser.

Highlights:

• Convert times with daylight-saving-aware IANA timezone rules.
• Translate dates between Gregorian, Jalali / Solar Hijri, Hijri, Buddhist, Indian national, Minguo, Japanese, Coptic, Ethiopic, and other supported calendars.
• Keep the page's familiar formatting—including separators, field order, 12/24-hour style, AM/PM markers, and Persian or Arabic-Indic digits.
• Replace dates and times inline or leave the original text in place and see conversions on hover.
• Recognize common ISO, numeric, written-month, Chinese, and Persian date/time formats, including ranges.
• Save different choices for different sites, with optional defaults for new sites.
• Restore the original page instantly when you turn Horafold off—no reload required.

Privacy by design:

Horafold has no ads, analytics, tracking, or developer-controlled network requests. Page content is processed locally. Only your extension preferences are saved through Chrome Sync.

How to use Horafold:

1. Open a webpage and select the Horafold toolbar icon.
2. Turn Horafold on for that site.
3. Choose what the page uses and what you want to see.

Horafold stays off on each site until you enable it there.

## URLs

- Homepage: https://github.com/Anisi/Horafold
- Support: https://github.com/Anisi/Horafold/issues
- Privacy policy: https://github.com/Anisi/Horafold/blob/publish-ready/PRIVACY.md

## Privacy practices

**Single purpose**

Convert date and time text on user-enabled webpages from the page's timezone and calendar into the user's selected timezone and calendar while preserving the page's familiar formatting.

**Storage permission justification**

Horafold uses `chrome.storage.sync` to save the user's default timezone, calendar, date-order, and display preferences, plus per-site enablement and conversion settings. These preferences are needed to apply the user's choices consistently across pages and Chrome sessions.

**Host permission justification**

Horafold needs access to webpages because its sole function is to find date and time text in the page and convert it in place. The extension processes content locally and only changes a site after the user enables Horafold for that hostname. Page content is never sent to the developer or a third party.

**Remote code**

No. Horafold does not use remote code. All JavaScript and other executable logic is included in the extension package.

**Data types handled**

- Website content: visible date/time text is scanned and converted locally on sites the user enables.
- Web history / browsing activity: the current site's hostname is used locally and in Chrome Sync to remember per-site settings.

**Data-use certification notes**

- Data is used only to provide Horafold's single user-facing purpose.
- Data is not sold or transferred for unrelated purposes.
- Data is not used for creditworthiness or lending.
- Website content is not transmitted to the developer or third parties.
- Horafold contains no advertising, analytics, or tracking.

## Distribution

- Visibility: Public
- Regions: All regions
- In-app purchases: No
- Mature content: No

## Reviewer notes

1. Install the extension and open a normal webpage containing dates or times.
2. Select the Horafold toolbar icon.
3. Enable the extension for the current hostname.
4. Choose a source timezone/calendar and a destination timezone/calendar.
5. Confirm that supported page text is converted. Switch the display mode between “Replace text” and “On hover.”
6. Disable Horafold and confirm that the original page text is restored immediately.

Horafold intentionally starts disabled on every site. It makes no network requests; Chrome DevTools Network will show no extension-controlled traffic.

## Release package

- File: `../horafold.zip`
- Version: `1.0.0`
- Manifest: V3
- Minimum Chrome: 99

## Graphic assets

- Store icon: `../icons/icon128.png`
- Screenshot 1: `screenshots/01-dates-and-times-shown-your-way.png`
- Screenshot 2: `screenshots/02-converted-on-the-page.png`
- Screenshot 3: `screenshots/03-calendar-conversion.png`
- Screenshot 4: `screenshots/04-per-site-controls.png`
- Screenshot 5: `screenshots/05-private-and-localized.png`
- Small promo tile: `promotional/small-promo-tile-440x280.png`
- Marquee image: `promotional/marquee-1400x560.png`
