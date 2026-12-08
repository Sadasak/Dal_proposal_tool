---
inclusion: always
---

# Product: Dal sponsorship proposal tool

## What it is

- A local, offline editor for «مبادرة دال» (Dal), a Qur'an student initiative at Al-Hussein Technical University (HTU), Amman.
- Dal's sponsors team fills in content and exports A4 portrait sponsorship proposals as PDF files through Chrome or Edge.
- The users are students who do not write code. Everything they see is in Arabic, right to left.
- It is reused every year. «نسخة لعام جديد» copies a project for the next year and drops the upcoming events.
- One person edits at a time. Projects are `.dal.json` files the team keeps outside the tool folder.

## The two proposals (fixed page set and order)

| # | Page | General export (7 pages) | Event export (8 pages) |
|---|------|--------------------------|------------------------|
| 1 | الغلاف (dark) | Dal name, year, cover photo | event name, tagline, phase date pills, Hijri line |
| 2 | من نحن | yes | yes |
| 3 | مسيرتنا | yes | yes |
| 4 | برامجنا | yes | yes |
| 5 | عن الفعالية | no | yes |
| 6 | لماذا دال؟ | yes | yes |
| 7 | كيف تدعم دال؟ / كيف تدعم الفعالية؟ | roles without amounts, no total, no money split | roles with amounts, the cash total, the money split |
| 8 | تواصل معنا (dark) | yes | yes, the lead names the event |

- Page numbers follow the pages actually exported.
- مسيرتنا is left out when no past event is ticked.
- Dal is sponsored per event, so there is no yearly tier page and no partners page.

## What the team edits in the UI

- Settings: initiative name, university name and city (footer), Instagram handle, year, sponsorship deadline, Hijri dates on or off.
- Brand: Dal and HTU logos (light and dark), the cover photo of the general proposal.
- Every page text and photo, within the limits in `Dal.model.LIMITS`.
- من نحن numbers (3-4, free text such as `500+`) and their "as of" month. The team types them. Never compute them from the stored events: the team does not enter every past event.
- Programs (2-6), reasons (2-4), the shared perk list, contacts (1-4: email, Instagram, phone or text).
- Events:
  - An upcoming event gets its own proposal: phases, programme, highlights, sponsor roles (cash or in-kind, available or taken), money split.
  - A past event is added with the short «فعالية سابقة» form: name, date, result line, real attendance, photo, sponsors.
  - مسيرتنا shows up to 4 past events ticked «إظهار في مسيرتنا», oldest first.
- Export: general or one of the upcoming events, and an optional «مقدّم إلى» sponsor name.

## Locked (changeable only in code)

- The page set and order, the layout, colors, fonts, A4 size, the pattern and the logo positions.
- The closing line «الـ[شعار]كفاعله» and the eyebrow labels (من نحن، مسيرتنا …).
- Western digits and bidi isolation.
- Photo frames: a fixed aspect per frame, zoom 1.0-1.2×, and the crop never leaves the photo.
- Computed values:
  - the cash total: all cash roles, taken ones included
  - common perks: perks ticked on every role show once under «يحصل كل راعٍ على»
  - page numbers
  - Hijri dates (Umm al-Qura)
- The text limits.

## Checks before export (`app/js/dal-checks.js`)

- Blocking, so printing is off:
  - a required field is empty
  - an event export has no sponsor role
  - a text is over its limit
- Warnings, so printing still works:
  - a missing photo
  - text that leaves its box on the rendered page
  - a money split that is not the cash total
  - من نحن numbers older than 6 months
  - sample content left («مثال»)
  - a deadline that has passed
  - a ticked past event that cannot be shown
  - a contact that cannot become a link
- Every item links to its field.

## Content rules

- The tool ships with sample content. A sample field shows «مثال» until it is edited, or until its tag is clicked to keep the text as it is.
- Placeholders only in the sample and the tests: no real names, phone numbers, emails or photos of people.
  - Sample contact: `name@example.com`.
  - Sample coordinator: «اسم المنسّق».
  - Sample sponsor: «اسم الجهة الداعمة».
  - Photos: the grey images in `design/placeholders/`.
- Imported photos lose their EXIF data, GPS included.
- The «67» easter egg (the "six seven" meme) lives in the editor only, in `app/js/dal-egg.js`.
  - It fires on a number field set to 67, 67+ or ٦٧, or on the keys 6 then 7 outside a field.
  - It never changes data and never appears in `print.html` or a PDF.

## Arabic UI text

- Use short, plain sentences that address the team in the plural: اضغطوا، اختاروا، احفظوا.
- Keep the terms the tool already uses: «فعالية قادمة»، «فعالية سابقة»، «تصدير PDF»، «نسخة لعام جديد»، «مثال»، «دليل سريع».
- Write Western digits (0-9). The tool turns Arabic-Indic digits typed by the team into Western ones.
- Use Arabic month names: يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر.
- When a feature changes, update the «دليل سريع» steps in `app/js/dal-tabs.js` and the Arabic part of `README.md`.
