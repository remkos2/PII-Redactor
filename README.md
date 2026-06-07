# PII Redactor

A browser-based tool that detects and redacts personal data from documents. All processing happens entirely in your browser. Nothing is uploaded.

**Detects:** IBANs · Email addresses · Phone numbers · Credit card numbers

**Replaces with:** `[IBAN]` `[EMAIL]` `[PHONE]` `[CARD]`

---

## Privacy guarantee

All processing happens locally in JavaScript. There is no backend, no server, and no API call that carries your text. You can verify this by opening DevTools → Network tab and confirming it stays empty during a scan.

---

## How it works

1. Select which PII categories to scan (all enabled by default)
2. Paste text or upload a `.txt` file
3. Click **Scan for PII**
4. Review detected items - uncheck any false positives
5. Click **Redact selected** to produce the cleaned text
6. Download as `.txt` or copy to clipboard

---

## Running locally

ES modules require an HTTP server (browsers block `file://` imports).

```bash
# Option 1: Node
npx serve .

# Option 2: Python
python -m http.server 8080
```

Then open `http://localhost:3000` (or the port shown).

---

## Deployment

The tool is a folder of static files. Push to any static host.

**GitHub Pages:** push to `main`, enable Pages from the repo settings, root of `main` branch.

**Google Sites embed:** use Insert > Embed > By URL with the GitHub Pages URL. File downloads may be blocked in the embed - the Copy to clipboard button works as a fallback.

---

## Dark mode

Append `?theme=dark` to the URL to switch to the dark theme (useful when embedding on a dark site).

---

## Version

See `CHANGELOG.md` for the full history. Current version is shown in the footer of the tool.

---

## Expanding the tool

See `HOW-TO-EXPAND.md` for instructions on:
- Adding new PII categories
- Swapping or upgrading the NER model (for future name/address detection)
- Self-hosting the model (zero CDN dependency)
- Adding DOCX support and the PDF redaction warning
- Changing redaction tokens
