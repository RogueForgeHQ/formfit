# FormFit

**Fit photos, signatures and scans to strict portal upload rules. 100% offline. Nothing is ever uploaded.**

Exam, passport, scholarship, visa and job portals often demand things like *"photo 20–50 KB, 413×531 px, JPG only"* or *"PDF under 200 KB"*. People end up uploading their ID cards and mark sheets to ad-filled converter sites just to shrink a file. FormFit does the same job entirely inside your browser.

**Brief description:** A free and open-source tool that fits photos, signatures, and scans to portal upload rules. Works entirely offline with no file uploads. The interface supports Arabic. Presets are contributed by the community as simple JSON files; see `CONTRIBUTING.md`.

## What it does

- Pick the form's rules from a preset (or type your own), add your file.
- **Crop** photos to the exact pixel size (drag to position, slider to zoom). White background.
- **Hits the size window**: finds the best JPEG quality that stays under the maximum; if the portal also enforces a *minimum*, the file is padded with an invisible JPEG comment block (image data is untouched).
- **Scans → PDF**: several photos become pages of one PDF, shrunk to the limit. Optional black & white mode makes text scans much smaller.
- **Wipes all metadata** (GPS, camera model, dates) because every output is re-encoded from pixels.
- Works as an installable **PWA** and keeps working with no connection after the first visit.
- English and Arabic (RTL) UI.

### KB ambiguity
Portals disagree on whether 1 KB is 1000 or 1024 bytes. FormFit targets `[min × 1024, max × 1000]` bytes so the file passes under either reading.

## Run it

No build step, no dependencies. It is plain ES modules, so serve the folder over HTTP (browsers block modules and service workers on `file://`):

```bash
python3 -m http.server 8080      # or: npm start
# open http://localhost:8080
```

**Host it for free:** push to GitHub, then *Settings → Pages → Deploy from branch → main / root*. Before publishing, replace `YOUR-USERNAME` in `index.html` with your GitHub name.

## Tests

```bash
npm test      # unit tests (JPEG padding, PDF writer, quality search, presets) + preset validation
```

## Current limits (v0.1)

- Input must be an image (JPG/PNG/WebP). iPhone **HEIC** files must be exported as JPG first. **PDF input is not supported yet**.
- Cropping is manual (drag + zoom). No automatic face detection or background removal yet.
- Shipped presets are **generic templates** (`lastVerified: null`). They have not been checked against real portals. That is the community's job, see below.
- PDF output cannot be padded to a *minimum* size; FormFit warns if that happens.
- FormFit only resizes and compresses. It does not alter the content of identity documents.

## Roadmap ideas

- PDF input (render pages with pdf.js, bundled for offline use)
- Face-aware auto-crop, optional background whitening
- Batch mode, more languages
- A preset search page grouped by country

## Contributing

The most valuable contribution is **a verified preset for a real portal**: one small JSON file. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
