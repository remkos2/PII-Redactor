/**
 * Layer A: deterministic pattern-based PII detectors.
 * Each detector returns an array of Hit objects (see Hit typedef below).
 *
 * @typedef {{
 *   id: string,
 *   category: 'iban'|'email'|'phone'|'card'|'name'|'address',
 *   text: string,
 *   start: number,
 *   end: number,
 *   confidence: 'high'|'medium',
 *   selected: boolean
 * }} Hit
 */

// ── IBAN ─────────────────────────────────────────────────────────────────────

// Exact IBAN lengths by country code (subset covering common European countries).
const IBAN_LENGTHS = {
  AD:24, AE:23, AL:28, AT:20, AZ:28, BA:20, BE:16, BG:22, BH:22, BR:29,
  BY:28, CH:21, CR:22, CY:28, CZ:24, DE:22, DK:18, DO:28, EE:20, EG:29,
  ES:24, FI:18, FO:18, FR:27, GB:22, GE:22, GI:23, GL:18, GR:27, GT:28,
  HR:21, HU:28, IE:22, IL:23, IQ:23, IS:26, IT:27, JO:30, KW:30, KZ:20,
  LB:28, LC:32, LI:21, LT:20, LU:20, LV:21, LY:25, MC:27, MD:24, ME:22,
  MK:19, MR:27, MT:31, MU:30, NL:18, NO:15, PK:24, PL:28, PS:29, PT:25,
  QA:29, RO:24, RS:22, SA:24, SC:31, SD:18, SE:24, SI:19, SK:24, SM:27,
  ST:25, SV:28, TL:23, TN:24, TR:26, UA:29, VA:22, VG:24, XK:20,
};

function validateIBAN(raw) {
  const s = raw.replace(/[\s\-]/g, '').toUpperCase();
  const country = s.slice(0, 2);
  const expected = IBAN_LENGTHS[country];
  if (!expected || s.length !== expected) return false;
  // Rearrange: move first 4 chars to end
  const rearranged = s.slice(4) + s.slice(0, 4);
  // Convert letters to digits: A=10 … Z=35
  const numeric = rearranged.replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  // Mod-97 using BigInt (numeric string can be 30+ digits)
  let remainder = 0n;
  for (const ch of numeric) {
    remainder = (remainder * 10n + BigInt(ch)) % 97n;
  }
  return remainder === 1n;
}

function detectIbans(text) {
  // Matches potential IBAN structures (letters, digits, spaces/dashes allowed between groups)
  const re = /\b([A-Z]{2}\d{2}[A-Z0-9 \-]{11,30})\b/g;
  const hits = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1];
    const clean = raw.replace(/[\s\-]/g, '');
    if (validateIBAN(clean)) {
      hits.push({
        id: `iban-${hits.length}`,
        category: 'iban',
        text: raw,
        start: m.index,
        end: m.index + raw.length,
        confidence: 'high',
        selected: true,
      });
    }
  }
  return hits;
}

// ── Email ─────────────────────────────────────────────────────────────────────
function detectEmails(text) {
  const re = /\b[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b/g;
  const hits = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    hits.push({
      id: `email-${hits.length}`,
      category: 'email',
      text: m[0],
      start: m.index,
      end: m.index + m[0].length,
      confidence: 'high',
      selected: true,
    });
  }
  return hits;
}

// ── Phone ─────────────────────────────────────────────────────────────────────
function detectPhones(text) {
  const hits = [];
  let idx = 0;

  // Pattern 1: international format starting with + country code
  const re1 = /(?:\+\d{1,3}[\s\-.]?)(?:\(\d{1,4}\)[\s\-.]?)?\d[\d\s\-.()/]{6,18}\d/g;
  let m;
  while ((m = re1.exec(text)) !== null) {
    const raw = m[0];
    const digits = (raw.match(/\d/g) || []).length;
    if (digits < 7 || digits > 15) continue;
    if (/^\+?[\d\s]{16,}$/.test(raw.trim()) && digits === 16) continue;
    hits.push({
      id: `phone-${idx++}`, category: 'phone', text: raw,
      start: m.index, end: m.index + raw.length,
      confidence: digits >= 9 ? 'high' : 'medium', selected: true,
    });
  }

  // Pattern 2: local format without country code (e.g. 040 76210034, 020-12345678)
  const re2 = /\b(0\d{1,4}[\s\-.]?\d[\d\s\-.]{4,11}\d)\b/g;
  while ((m = re2.exec(text)) !== null) {
    const raw = m[1];
    const digits = (raw.match(/\d/g) || []).length;
    if (digits < 7 || digits > 12) continue;
    hits.push({
      id: `phone-${idx++}`, category: 'phone', text: raw,
      start: m.index, end: m.index + raw.length,
      confidence: 'medium', selected: true,
    });
  }

  return hits;
}

// ── Credit card ───────────────────────────────────────────────────────────────
function luhn(numStr) {
  const digits = numStr.replace(/\D/g, '');
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = parseInt(digits[i], 10);
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function detectCards(text) {
  // 4×4 groups (Visa/MC/etc), 4-6-5 AMEX, or plain 16-digit run
  const re = /\b(?:\d{4}[\s\-]){3}\d{4}\b|\b\d{4}[\s\-]\d{6}[\s\-]\d{5}\b|\b\d{16}\b/g;
  const hits = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const digits = raw.replace(/\D/g, '');
    // Reject all-same-digit numbers (1111111111111111 etc.)
    if (/^(\d)\1+$/.test(digits)) continue;
    if (digits.length < 13 || digits.length > 19) continue;
    if (!luhn(digits)) continue;
    hits.push({
      id: `card-${hits.length}`,
      category: 'card',
      text: raw,
      start: m.index,
      end: m.index + raw.length,
      confidence: 'high',
      selected: true,
    });
  }
  return hits;
}

// ── Public API ────────────────────────────────────────────────────────────────
const DETECTORS = {
  iban:  detectIbans,
  email: detectEmails,
  phone: detectPhones,
  card:  detectCards,
};

// Higher-priority category wins when two hits overlap
const PRIORITY = ['card', 'iban', 'email', 'phone', 'name', 'address'];

function removeOverlaps(hits) {
  const sorted = [...hits].sort((a, b) => {
    const pa = PRIORITY.indexOf(a.category);
    const pb = PRIORITY.indexOf(b.category);
    return pa !== pb ? pa - pb : a.start - b.start;
  });
  const out = [];
  for (const h of sorted) {
    if (!out.some(o => o.start < h.end && h.start < o.end)) out.push(h);
  }
  return out;
}

/**
 * Run all enabled pattern detectors against `text`.
 * @param {string} text
 * @param {string[]} categories - subset of ['iban','email','phone','card','name','address']
 * @returns {Hit[]}
 */
export function scan(text, categories) {
  const hits = [];
  for (const cat of categories) {
    if (DETECTORS[cat]) hits.push(...DETECTORS[cat](text));
  }
  return removeOverlaps(hits);
}
