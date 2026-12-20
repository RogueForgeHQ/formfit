# Contributing

## Add a preset (the most useful contribution)

1. Read the upload rules on the **official** portal page. Note the page URL and today's date.
2. Create `presets/<id>.json`. The id is lowercase kebab-case, e.g. `in-neet-photo`, `sa-absher-photo`, `eg-tansik-photo`:

```json
{
  "id": "xx-portal-photo",
  "name": "Portal name, Photo (20–50 KB, 3.5×4.5 cm)",
  "category": "photo",
  "country": "xx",
  "output": "jpeg",
  "minKB": 20,
  "maxKB": 50,
  "width": 413,
  "height": 531,
  "background": "#ffffff",
  "notes": "Optional hint shown to the user.",
  "source": "https://official-portal.example/instructions",
  "lastVerified": "2026-01-31"
}
```

3. Add the id to `presets/index.json`.
4. Run `npm test`. It validates every preset.
5. Open a pull request. Include a screenshot or quote of the portal's rule.

### Fields

| field | required | notes |
|---|---|---|
| `id` | yes | must equal the file name |
| `name` | yes | what the user sees in the menu |
| `category` | yes | `photo`, `signature` or `document` |
| `output` | yes | `jpeg` or `pdf` |
| `maxKB` | yes | maximum size in KB |
| `minKB` | no | minimum size in KB |
| `width`, `height` | photo/signature | exact pixels (give both). Or use `aspect` (`"3.5:4.5"`) with `maxSide` |
| `maxSide` | documents | longest side in pixels before compression (default 1600) |
| `background` | no | `#rrggbb`, default white |
| `source` | no | URL of the official rule |
| `lastVerified` | no | `YYYY-MM-DD`, or `null` if unverified |

Rules change often, so please keep `source` and `lastVerified` honest. A preset you could not verify should keep `lastVerified: null`.

## Report an outdated preset
Open an issue with the preset id and a link to the new rule.

## Code
Keep it dependency-free and offline-first. The DOM-free modules (`jpeg.js`, `pdf.js`, `search.js`, `presets.js`) must stay testable in Node.
