# Dal brand kit (for the proposal tool)

Collected 2026-12-05 from Dal's identity files (identity posts, logo, fonts, patterns).

## Colors (official, from «هوية دال البصريّة»)

| Name | HEX | RGB | CMYK | Use |
|------|-----|-----|------|-----|
| Deep Forest | #00432D | 0/67/45 | 100/0/33/74 | headlines, dark pages, logo badge |
| Sea Green | #03875A | 3/135/90 | 98/0/33/47 | accents, lines, highlights |
| Coffee Bean | #68523B | 104/82/59 | 0/21/43/59 | small labels / eyebrows (as on the certificate «الطّالبة») |
| Floral White | #FFFDF2 | 255/253/242 | 0/1/5/0 | page background |

The old Canva proposal used slightly different values (#038659, #FFFDF1, #67523B). Use the official ones above.

## Type

| Role | Font | Files | Licence |
|------|------|-------|---------|
| Headlines («خط العناوين») | Thmanyah Serif Text, Black only | `fonts/thmanyah/thmanyahseriftext-Black.otf` | no licence file in the zip |
| Text («خط النصوص والكتابة») | Alexandria, 100-900 | `fonts/alexandria/Alexandria-VariableFont_wght.ttf` + `static/*` | SIL OFL (`fonts/alexandria/OFL.txt`) |

Coverage checked (both fonts): every standard Arabic letter, tashkeel, superscript alef, Arabic-Indic digits ٠-٩, Western digits, Latin, ، ؛ ؟ ـ ٪. Missing in both: ﷺ (U+FDFA) and ۝ (U+06DD), so use a fallback font for those, and a Qur'anic font for any ayah.

## Logo (`logo/Dal logo/SVG/`, use the SVGs)

| File | Looks like | Use on |
|------|-----------|--------|
| `Light - wo- BGsvg.svg` | dark-green badge, sea-green inner line, cream د, transparent | light / cream backgrounds |
| `Light - w- BGsvg.svg` | same badge on a cream square | thumbnails, avatars |
| `Dark - wo- BGsvg.svg` | cream badge (soft gradient), dark د, transparent | Deep Forest / dark backgrounds |
| `Dark - w- BGsvg.svg` | cream badge on a Deep Forest square | thumbnails, avatars |

All are 1080 × 1080 viewBox. The PNGs named "wo- BG" have a solid white background, not transparency, so do not use them.

Lockup in the identity: «الـ[شعار]كفاعله», read «الدّال كفاعله», after the hadith «الدال على الخير كفاعله». The logo stands for the word «دال» (the name of the letter). Approved 2026-12-06 as the closing line of the support page.

## HTU logo (`htu/`)

| File | Colors | Use on |
|------|--------|--------|
| `htu-logo.svg` | red #E7363F, text #1E1E1C | light / cream backgrounds |
| `htu-logo-white.svg` | white | Deep Forest / dark backgrounds |

Vector, viewBox 170.63 × 112.19, Arabic name with all dots plus "Al Hussein Technical University". Source: the htu.edu.jo site header, fetched 2026-12-06. Replace with HTU's official file when the team receives one. The Canva proposal's copies (pages 2-6, 8) had lost the dots; do not use them. Preview: `htu/_preview.png`.

## Pattern (`patterns/`)

One Arabic-calligraphy pattern in four colors, SVG, 373 × 342 viewBox:
`pattern-21` Floral White, `pattern-20` Sea Green, `pattern-19` Deep Forest, `pattern-18` Coffee Bean.
The identity uses it as a low-contrast background (cream motif on cream). Each file also has 5 small paths in #375D6F (not a brand color); check before use. Seamless tiling not yet verified.

## Imagery and tone (from the identity posts)

- Close-up of a mushaf cover (navy and gold ornament) used next to the palette.
- Certificate mockup on A4: small Dal logo at the top, brown eyebrow label, name in Thmanyah Black in Deep Forest, body in Alexandria. Separate version for female students («نسخة الطالبات»).
- Photo guideline (2026-12-06): female students appear only in wide/general and group photos, never in close-ups. Frames are landscape and the crop never zooms past 1.2×.

## Technical notes for the build

- Headless Chrome renders these fonts and SVGs correctly. In some sandboxed environments it needs `--no-sandbox` (without it Chrome exits with no output).
- Bidi: Latin text and numbers inside an Arabic line must be isolated (`<bdi>` or `unicode-bidi: isolate`). Unisolated, "9–10 December 2026" rendered as "December 2026 10-9". Same for emails, phone numbers, @handles, URLs and Latin sponsor names.
- Western digits (2026) everywhere, decided 2026-12-06, applied by the renderer, never typed per field.
