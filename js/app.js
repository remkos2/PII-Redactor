import { scan as patternScan } from './detectors.js';
import { scan as nerScan } from './ner.js';
import { render as renderReview, getSelectedHits } from './review.js';
import { apply as applyMask } from './masker.js';
import { prepare as prepareOutput } from './output.js';

// ── State ────────────────────────────────────────────────────────────────────
const state = {
  rawText: '',
  hits: [],
  redactedText: '',
};

// ── DOM refs ─────────────────────────────────────────────────────────────────
const body        = document.body;
const pasteBox    = document.getElementById('paste-box');
const fileInput   = document.getElementById('file-input');
const uploadDrop  = document.getElementById('upload-drop');
const btnScan     = document.getElementById('btn-scan');
const btnRedact   = document.getElementById('btn-redact');
const btnBack     = document.getElementById('btn-back');
const btnDownload = document.getElementById('btn-download');
const btnCopy     = document.getElementById('btn-copy');
const btnRestart  = document.getElementById('btn-restart');
const scanMsg      = document.getElementById('scan-msg');
const inputStatus  = document.getElementById('input-status');
const reviewStatus = document.getElementById('review-status');
const outputBox    = document.getElementById('output-box');
const outputNote   = document.getElementById('output-note');

// ── Helpers ──────────────────────────────────────────────────────────────────
function setState(s) {
  body.className = `state-${s}`;
}

function getEnabledCategories() {
  return [...document.querySelectorAll('#category-toggles input[type=checkbox]:checked')]
    .map(cb => cb.value);
}

function setStatus(el, msg, cls = '') {
  el.textContent = msg;
  el.className = ['status', cls].filter(Boolean).join(' ');
}

function getFilename() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `redacted-${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}.txt`;
}

// ── Category toggle chips ────────────────────────────────────────────────────
document.getElementById('category-toggles').addEventListener('change', e => {
  const chip = e.target.closest('.cat-chip');
  if (!chip) return;
  chip.classList.toggle('active', e.target.checked);
});

// ── Input enable/disable Scan button ─────────────────────────────────────────
function updateScanButton() {
  btnScan.disabled = pasteBox.value.trim().length === 0;
}
pasteBox.addEventListener('input', updateScanButton);

// ── File upload ───────────────────────────────────────────────────────────────
fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    setStatus(inputStatus, 'File is too large (max 5 MB).', 'err');
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    pasteBox.value = e.target.result;
    setStatus(inputStatus, `Loaded: ${file.name}`, 'ok');
    updateScanButton();
  };
  reader.onerror = () => setStatus(inputStatus, 'Could not read file.', 'err');
  reader.readAsText(file, 'UTF-8');
  fileInput.value = '';
});

// Drag-and-drop onto the upload label
uploadDrop.addEventListener('dragover', e => { e.preventDefault(); uploadDrop.classList.add('hover'); });
uploadDrop.addEventListener('dragleave', () => uploadDrop.classList.remove('hover'));
uploadDrop.addEventListener('drop', e => {
  e.preventDefault();
  uploadDrop.classList.remove('hover');
  const file = e.dataTransfer.files[0];
  if (!file) return;
  const dt = new DataTransfer();
  dt.items.add(file);
  fileInput.files = dt.files;
  fileInput.dispatchEvent(new Event('change'));
});

// ── Scan ─────────────────────────────────────────────────────────────────────
btnScan.addEventListener('click', async () => {
  const text = pasteBox.value.trim();
  if (!text) return;

  const categories = getEnabledCategories();
  if (categories.length === 0) {
    setStatus(inputStatus, 'Select at least one category to scan.', 'err');
    return;
  }

  state.rawText = text;
  state.hits = [];
  setStatus(inputStatus, '', '');
  setState('scanning');

  try {
    scanMsg.textContent = 'Running pattern detectors…';
    const patternHits = patternScan(text, categories);

    scanMsg.textContent = 'Running NER model…';
    const { hits: nerHits, warning: nerWarning } = await nerScan(text, categories, msg => { scanMsg.textContent = msg; });

    // Merge: NER hits deduplicated against pattern hits by overlap
    state.hits = mergeHits(patternHits, nerHits);

    setState('review');
    renderReview(state.hits, text, {
      hitList:       document.getElementById('hit-list'),
      annotatedText: document.getElementById('annotated-text'),
    });

    if (nerWarning) {
      setStatus(reviewStatus, nerWarning, 'err');
    } else {
      setStatus(reviewStatus, '', '');
    }

  } catch (err) {
    console.error(err);
    setState('idle');
    setStatus(inputStatus, `Scan failed: ${err.message}`, 'err');
  }
});

// Merge pattern and NER hits, avoiding exact duplicates by range
function mergeHits(patternHits, nerHits) {
  const all = [...patternHits];
  for (const nh of nerHits) {
    const overlaps = patternHits.some(ph =>
      ph.start < nh.end && nh.start < ph.end
    );
    if (!overlaps) all.push(nh);
  }
  return all;
}

// ── Redact ────────────────────────────────────────────────────────────────────
btnRedact.addEventListener('click', () => {
  const selectedHits = getSelectedHits();
  if (selectedHits.length === 0) return;

  state.redactedText = applyMask(state.rawText, selectedHits);
  outputBox.value = state.redactedText;
  outputNote.textContent = '';

  setState('redacted');
  prepareOutput(state.redactedText, getFilename(), outputNote);
});

// ── Back / restart ────────────────────────────────────────────────────────────
btnBack.addEventListener('click', reset);
btnRestart.addEventListener('click', reset);

function reset() {
  state.rawText = '';
  state.hits = [];
  state.redactedText = '';
  pasteBox.value = '';
  outputBox.value = '';
  outputNote.textContent = '';
  setStatus(inputStatus, '', '');
  setStatus(reviewStatus, '', '');
  updateScanButton();
  setState('idle');
}

// ── Download / Copy ───────────────────────────────────────────────────────────
btnDownload.addEventListener('click', () => {
  const { download } = prepareOutput(state.redactedText, getFilename(), outputNote);
  download();
});

btnCopy.addEventListener('click', async () => {
  const { copyToClipboard } = prepareOutput(state.redactedText, getFilename(), outputNote);
  const ok = await copyToClipboard();
  if (ok) {
    const orig = btnCopy.textContent;
    btnCopy.textContent = 'Copied!';
    setTimeout(() => { btnCopy.textContent = orig; }, 2000);
  }
});
