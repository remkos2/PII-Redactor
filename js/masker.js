/**
 * Masker: resolves overlapping hits and substitutes redaction tokens.
 */

const TOKENS = {
  iban:    '[IBAN]',
  email:   '[EMAIL]',
  phone:   '[PHONE]',
  card:    '[CARD]',
  name:    '[NAME]',
  address: '[ADDRESS]',
};

// Higher index = lower priority (later categories are overridden by earlier ones)
const PRIORITY = ['card', 'iban', 'email', 'phone', 'name', 'address'];

function priorityOf(category) {
  const idx = PRIORITY.indexOf(category);
  return idx === -1 ? PRIORITY.length : idx;
}

/**
 * Apply redaction to `text` using the selected hits.
 * @param {string} text - original text
 * @param {import('./detectors.js').Hit[]} hits - only selected hits should be passed
 * @returns {string} redacted text
 */
export function apply(text, hits) {
  if (!hits.length) return text;

  // Sort: by start ascending; ties resolved by priority (lower index = higher priority)
  const sorted = [...hits].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return priorityOf(a.category) - priorityOf(b.category);
  });

  let result = '';
  let cursor = 0;

  for (const hit of sorted) {
    if (hit.start < cursor) continue; // overlapping, skip
    if (hit.start > cursor) {
      result += text.slice(cursor, hit.start);
    }
    result += TOKENS[hit.category] ?? `[${hit.category.toUpperCase()}]`;
    cursor = hit.end;
  }

  result += text.slice(cursor);
  return result;
}
