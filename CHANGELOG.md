# Changelog

All notable changes to PII Redactor are documented here.
Newest entry on top. Format loosely follows [Keep a Changelog](https://keepachangelog.com/).

---

## [v0.7.0] - 2026-06-07

### Changed
- Removed Person name and Address categories from the UI. NER model failed to load reliably in local browser environments. The code in `js/ner.js` remains for a future self-hosted milestone; see `HOW-TO-EXPAND.md`.
- Added local phone number detection (numbers without `+` country code, e.g. `040 76210034`)
- Added overlap deduplication in pattern scan so digits inside an IBAN are not also flagged as a phone hit
- Fixed LinkedIn URL in footer
- Removed all em-dashes from user-visible text
- Fixed `~` badge tooltip to say "Medium confidence" instead of incorrectly attributing it to the NER model

---

## [v0.6.0] - 2026-06-07

### Added
- `output.js`: file download (Blob URL) with sandboxed-iframe detection
- Clipboard copy with `navigator.clipboard` primary + `execCommand` fallback
- Contextual note when tool is embedded (Google Sites / iframe)
- "Redact another document" reset flow

---

## [v0.5.0] - 2026-06-07

### Added
- `masker.js`: greedy overlap resolution, priority ordering (`card > iban > email > phone > name > address`)
- Token substitution: `[IBAN]`, `[EMAIL]`, `[PHONE]`, `[CARD]`, `[NAME]`, `[ADDRESS]`
- Output textarea populated after redaction

---

## [v0.4.0] - 2026-06-07

### Added
- `review.js`: annotated text view with colour-coded `<mark>` highlights
- Grouped hit list with checkboxes per category
- `data-hit-id` linkage between marks and list items; toggling either syncs both
- "~" badge on medium-confidence items
- Phone false-positive hint in review panel

---

## [v0.3.0] - 2026-06-07

### Added
- `ner.js`: lazy Transformers.js import from CDN (`@huggingface/transformers@3`)
- Model: `Xenova/bert-base-multilingual-cased-ner-hrl` (English, Dutch, German + 6 more)
- Text chunking (1500-char chunks, 180-char overlap) for BERT's 512-token context limit
- Entity-to-Hit conversion with character offset verification
- Deduplication of NER hits from overlapping chunks
- Progress callbacks to update scan status message

---

## [v0.2.0] - 2026-06-07

### Added
- `detectors.js`: pattern-based detectors for IBAN, email, phone, credit card
- IBAN mod-97 checksum validation using BigInt; country-length table for 60+ countries
- Luhn check for credit cards; all-same-digit and length guards
- Phone regex with digit-count post-filter

---

## [v0.1.0] - 2026-06-07

### Added
- `index.html`: full page shell with CSS custom properties, light/dark via `?theme=dark`, four UI states (idle / scanning / review / redacted)
- Six category toggle chips, all enabled by default
- Textarea input and `.txt` file upload (drag-and-drop + click)
- `app.js`: state machine, event wiring, file reader, scan orchestration
- Project scaffold: `README.md`, `LICENSE`, `HOW-TO-EXPAND.md`, `THIRD-PARTY-NOTICES.md`
