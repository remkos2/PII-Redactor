/**
 * Review UI: renders the annotated text view and the grouped hit list.
 * The two panels are linked by data-hit-id attributes; no shared object references.
 */

const CATEGORY_LABELS = {
  iban:    'IBAN',
  email:   'Email',
  phone:   'Phone',
  card:    'Credit card',
  name:    'Person name',
  address: 'Address',
};

// Priority order for display grouping
const CATEGORY_ORDER = ['iban', 'email', 'phone', 'card', 'name', 'address'];

// Internal hit registry (keyed by id) shared within this module
let _hits = {};

/**
 * Render the hit list and annotated text into the given containers.
 * @param {import('./detectors.js').Hit[]} hits
 * @param {string} rawText
 * @param {{ hitList: HTMLElement, annotatedText: HTMLElement }} containers
 */
export function render(hits, rawText, { hitList, annotatedText }) {
  // Build internal registry
  _hits = {};
  for (const h of hits) _hits[h.id] = h;

  if (hits.length === 0) {
    hitList.innerHTML = buildNoHitsHTML();
    annotatedText.textContent = rawText;
    return;
  }

  hitList.innerHTML      = buildHitListHTML(hits);
  annotatedText.innerHTML = buildAnnotatedHTML(hits, rawText);

  // ── Event: checkbox change in hit list ──
  hitList.addEventListener('change', e => {
    const cb = e.target;
    if (cb.type !== 'checkbox') return;
    const li = cb.closest('[data-hit-id]');
    if (!li) return;
    const id = li.dataset.hitId;
    if (!_hits[id]) return;

    _hits[id].selected = cb.checked;
    li.classList.toggle('deselected', !cb.checked);

    const mark = annotatedText.querySelector(`.hit-mark[data-hit-id="${CSS.escape(id)}"]`);
    if (mark) mark.classList.toggle('deselected', !cb.checked);
  });

  // ── Event: click on a mark in the annotated text ──
  annotatedText.addEventListener('click', e => {
    const mark = e.target.closest('.hit-mark');
    if (!mark) return;
    const id = mark.dataset.hitId;
    const cb = hitList.querySelector(`input[data-hit-id="${CSS.escape(id)}"]`);
    if (!cb) return;
    cb.checked = !cb.checked;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    // Scroll the list item into view
    cb.closest('[data-hit-id]')?.scrollIntoView({ block: 'nearest' });
  });
}

/** Returns the currently selected hits (for the masker). */
export function getSelectedHits() {
  return Object.values(_hits).filter(h => h.selected);
}

// ── Builders ──────────────────────────────────────────────────────────────────

function buildNoHitsHTML() {
  return `<div class="no-hits">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="10"/><path d="M9 12h6M12 9v6"/>
    </svg>
    No PII detected in the selected categories.
  </div>`;
}

function buildHitListHTML(hits) {
  // Group by category, preserving CATEGORY_ORDER
  const groups = {};
  for (const h of hits) {
    if (!groups[h.category]) groups[h.category] = [];
    groups[h.category].push(h);
  }

  let html = '';
  for (const cat of CATEGORY_ORDER) {
    if (!groups[cat]?.length) continue;
    const label = CATEGORY_LABELS[cat] ?? cat;
    const items = groups[cat].map(h => `
      <li class="hit-item" data-hit-id="${esc(h.id)}">
        <input type="checkbox" data-hit-id="${esc(h.id)}" ${h.selected ? 'checked' : ''} aria-label="${esc(h.text)}">
        <label title="${esc(h.text)}">${esc(truncate(h.text, 40))}${h.confidence === 'medium' ? ' <span class="hit-badge" title="Medium confidence, verify before redacting">~</span>' : ''}</label>
      </li>`).join('');

    html += `
      <div class="hit-group" data-cat="${esc(cat)}">
        <div class="hit-group-header">
          <span class="hit-group-dot"></span>
          ${esc(label)}
          <span class="hit-count">${groups[cat].length}</span>
        </div>
        <ul class="hit-items">${items}</ul>
      </div>`;
  }

  const phoneGroup = groups['phone'];
  if (phoneGroup?.length) {
    html += `<p class="panel-title" style="margin-top:10px;font-size:11px">
      Phone numbers have higher false positives. Review carefully.
    </p>`;
  }

  return html;
}

function buildAnnotatedHTML(hits, rawText) {
  // Sort hits by start position
  const sorted = [...hits].sort((a, b) => a.start - b.start || b.end - a.end);

  let html = '';
  let cursor = 0;

  for (const h of sorted) {
    if (h.start < cursor) continue; // skip overlapping (masker handles overlap, review just shows)
    if (h.start > cursor) {
      html += escHtml(rawText.slice(cursor, h.start));
    }
    html += `<mark class="hit-mark" data-cat="${esc(h.category)}" data-hit-id="${esc(h.id)}" title="${esc(CATEGORY_LABELS[h.category] ?? h.category)}">${escHtml(rawText.slice(h.start, h.end))}</mark>`;
    cursor = h.end;
  }
  if (cursor < rawText.length) {
    html += escHtml(rawText.slice(cursor));
  }
  return html;
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}
