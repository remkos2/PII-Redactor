# How to Expand PII Redactor

A reference for adding new PII categories, swapping the NER model, self-hosting the model, adding new input formats, and changing redaction tokens.

---

## 1. Adding a new PII category

**Step 1:** Write a detector in `js/detectors.js`.

Add a function following the existing pattern:

```js
function detectPassports(text) {
  const re = /\b[A-Z]{1,2}\d{7}\b/g;   // example: EU passport number pattern
  const hits = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    hits.push({
      id: `passport-${hits.length}`,
      category: 'passport',
      text: m[0],
      start: m.index,
      end: m.index + m[0].length,
      confidence: 'high',
      selected: true,
    });
  }
  return hits;
}
```

Then register it in the `DETECTORS` map at the bottom of the file:

```js
const DETECTORS = {
  iban:     detectIbans,
  email:    detectEmails,
  phone:    detectPhones,
  card:     detectCards,
  passport: detectPassports,   // new
};
```

**Step 2:** Add a colour in `index.html`.

In the `:root` CSS block, add:
```css
--c-passport: #db2777;
```

**Step 3:** Add a toggle chip in the HTML.

Inside `#category-toggles`:
```html
<label class="cat-chip active" data-cat="passport">
  <input type="checkbox" name="cat" value="passport" checked>
  <span class="cat-dot"></span>Passport
</label>
```

Add matching `.cat-chip[data-cat="passport"].active { ... }` and `.hit-mark[data-cat="passport"] { ... }` CSS rules, following the existing four.

**Step 4:** Add a label in `js/review.js`.

```js
const CATEGORY_LABELS = {
  ...
  passport: 'Passport number',
};
```

Add `'passport'` to `CATEGORY_ORDER` in the position you want it displayed.

**Step 5:** Add a token in `js/masker.js`.

```js
const TOKENS = {
  ...
  passport: '[PASSPORT]',
};
```

**Step 6:** Document in `CHANGELOG.md`.

---

## 2. Adding name and address detection (NER)

Name and address detection uses `js/ner.js` (already written) with the model `Xenova/bert-base-multilingual-cased-ner-hrl` covering English, Dutch, German and 6 more languages.

The NER layer is disabled in the UI for now because the browser environment may prevent the 135 MB model from loading reliably from the CDN.

To re-enable it:
1. Add Person name and Address chips back to `#category-toggles` in `index.html`
2. The `app.js` scan flow already calls `nerScan` and merges results
3. Test by opening DevTools > Console and looking for `[NER]` log lines after scanning

For self-hosting the model (zero CDN dependency), see section 3 below.

---

## 3. Swapping or upgrading the NER model

The model is set in one place: `js/ner.js`, at the top of the file.

```js
const MODEL_ID = 'Xenova/bert-base-multilingual-cased-ner-hrl';
```

Replace the model ID with any `token-classification` model available via Transformers.js on Hugging Face. Useful alternatives:

| Model ID | Size (q8) | Languages | Notes |
|---|---|---|---|
| `Xenova/bert-base-NER` | ~67 MB | English only | Faster load, good for English docs |
| `Xenova/bert-base-multilingual-cased-ner-hrl` | ~135 MB | EN, DE, NL, ES, PT, IT, FR, AR, ZH | Current default |
| `Xenova/distilbert-base-multilingual-cased-ner-hrl` | ~65 MB | Same 9 languages | Smaller/faster, slightly lower accuracy |

After swapping, check that the entity group names the model returns (e.g. `PER`, `LOC`) match what `entityToHit()` expects. Add any new mappings there.

---

## 4. Self-hosting the model (Milestone 8)

Goal: remove the CDN dependency so the Network tab stays completely clean after the model is loaded.

**Step 1:** Download model files from Hugging Face.

The model folder for `Xenova/bert-base-multilingual-cased-ner-hrl` is at:
`https://huggingface.co/Xenova/bert-base-multilingual-cased-ner-hrl`

Download and commit these files into `models/Xenova/bert-base-multilingual-cased-ner-hrl/`:
- `config.json`
- `tokenizer.json`
- `tokenizer_config.json`
- `onnx/model_quantized.onnx` (the int8 weights, ~135 MB)

**Step 2:** Set up Git LFS for large files (required for GitHub Pages hosting of files over 50 MB).

```bash
git lfs install
git lfs track "*.onnx"
git lfs track "*.wasm"
git add .gitattributes
```

**Step 3:** Download and commit the ONNX Runtime WASM binaries into `wasm/`:
- `ort-wasm-simd-threaded.wasm`
- `ort-wasm-simd.wasm`

Find the correct version matching your `@huggingface/transformers` version in the CDN:
`https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/dist/`

**Step 4:** Download the Transformers.js bundle itself and save as `js/transformers.min.js`.

**Step 5:** Update `js/ner.js`:

```js
import { pipeline, env } from './transformers.min.js';

env.allowRemoteModels = false;
env.localModelPath    = '../models/';
env.backends.onnx.wasm.wasmPaths = '../wasm/';
```

Remove the dynamic `import()` call and replace with the static import above.

**Step 6:** Update the import in `js/ner.js`'s `loadPipeline()` function to use the cached static import.

**Step 7:** Verify by opening DevTools > Network tab, scanning a document, and confirming zero third-party requests.

---

## 5. Adding a new input format

### DOCX

Use the [`mammoth`](https://github.com/mwilliamson/mammoth.js) library to extract raw text from `.docx` files client-side:

```js
import mammoth from 'https://cdn.jsdelivr.net/npm/mammoth@1.8/mammoth.browser.es.js';

const { value: text } = await mammoth.extractRawValue({ arrayBuffer });
```

Add `accept=".docx,.txt"` to `#file-input` and dispatch the extracted text to `pasteBox.value`.

### PDF - read the warning first

**PDF redaction is a trap.** Drawing a box over text leaves the text selectable and copyable underneath. True PDF redaction requires extracting the underlying text, removing it from the PDF object stream, and regenerating the file - not overlaying graphics.

If you build PDF support, the only correct path is:
1. Extract text with a library like [`pdf.js`](https://github.com/mozilla/pdf.js) (gives you raw text strings).
2. Redact the text string as this tool already does.
3. Rebuild the PDF without the original text layer - or advise users to output as `.txt` only.

Never offer "PDF redaction" that just draws a coloured box over text.

---

## 6. How the masking token scheme works

Tokens are defined in `js/masker.js`:

```js
const TOKENS = {
  iban:    '[IBAN]',
  email:   '[EMAIL]',
  phone:   '[PHONE]',
  card:    '[CARD]',
  name:    '[NAME]',
  address: '[ADDRESS]',
};
```

To change a token (e.g. `[IBAN]` to `***IBAN***`), edit this map. No other file needs updating.

The masker uses a greedy, priority-ordered walk:
1. Hits are sorted by `start` position, with ties broken by priority (`card > iban > email > phone > name > address`).
2. The cursor advances past each selected hit. Any hit that starts before the current cursor position is skipped (it overlaps a higher-priority hit that was already emitted).

To change priority, edit the `PRIORITY` array in `js/masker.js`.
