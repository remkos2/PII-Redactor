/**
 * Layer B: NER-based detection via Transformers.js.
 * Model: Xenova/bert-base-multilingual-cased-ner-hrl (English, Dutch, German + 6 more)
 * Loaded lazily on first call; cached for the session.
 *
 * Maps: PER → 'name', LOC → 'address'. ORG and MISC are ignored.
 */

const CDN_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3';
const MODEL_ID = 'Xenova/bert-base-multilingual-cased-ner-hrl';

const CHUNK_SIZE    = 1500;
const CHUNK_OVERLAP = 180;

let _pipeline = null;

async function loadPipeline(onProgress) {
  if (_pipeline) return _pipeline;

  onProgress('Loading NER model for the first time (~135 MB). This can take 30-60 s on first run.');

  let pipelineFn;
  try {
    ({ pipeline: pipelineFn } = await import(/* @vite-ignore */ CDN_URL));
  } catch (e) {
    throw new Error(`Failed to load Transformers.js from CDN: ${e.message}`);
  }

  onProgress('Initialising NER pipeline…');
  console.log('[NER] creating pipeline for', MODEL_ID);
  // aggregation_strategy is NOT passed here; it is only valid at inference time in v3
  _pipeline = await pipelineFn('token-classification', MODEL_ID, { dtype: 'q8' });
  console.log('[NER] pipeline ready');
  return _pipeline;
}

function chunkText(text) {
  if (text.length <= CHUNK_SIZE) return [{ text, charOffset: 0 }];

  const chunks = [];
  let pos = 0;
  while (pos < text.length) {
    let end = Math.min(pos + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const nextSpace = text.indexOf(' ', end);
      if (nextSpace !== -1 && nextSpace - end < 50) end = nextSpace;
    }
    chunks.push({ text: text.slice(pos, end), charOffset: pos });
    if (end >= text.length) break;
    pos = end - CHUNK_OVERLAP;
    const nextSpace = text.indexOf(' ', pos);
    if (nextSpace !== -1 && nextSpace - pos < 80) pos = nextSpace + 1;
  }
  return chunks;
}

/**
 * Merge consecutive BIO-tagged raw token entities into spans.
 * Used as fallback when aggregation_strategy is not supported by the runtime.
 */
function aggregateBIO(rawEntities) {
  const spans = [];
  let current = null;

  for (const ent of rawEntities) {
    const tag = ent.entity ?? '';
    const prefix = tag[0]; // 'B', 'I', or 'O'
    const type   = tag.replace(/^[BI]-/, '');

    if (prefix === 'B') {
      if (current) spans.push(current);
      current = { entity_group: type, score: ent.score, start: ent.start, end: ent.end };
    } else if (prefix === 'I' && current && current.entity_group === type) {
      current.end   = ent.end;
      current.score = Math.min(current.score, ent.score);
    } else {
      if (current) { spans.push(current); current = null; }
    }
  }
  if (current) spans.push(current);
  return spans;
}

function entityToHit(entity, charOffset, text, hitIndex) {
  const cat = entity.entity_group === 'PER' ? 'name'
            : entity.entity_group === 'LOC' ? 'address'
            : null;
  if (!cat) return null;

  let start = charOffset + entity.start;
  let end   = charOffset + entity.end;

  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;

  const matched = text.slice(start, end);
  if (!matched) return null;

  return {
    id: `${cat}-ner-${hitIndex}`,
    category: cat,
    text: matched,
    start,
    end,
    confidence: 'medium',
    selected: true,
  };
}

function deduplicateNerHits(hits) {
  const out = [];
  for (const h of hits) {
    const conflict = out.findIndex(o =>
      o.category === h.category &&
      o.start < h.end && h.start < o.end
    );
    if (conflict === -1) {
      out.push(h);
    } else if ((h._score ?? 0) > (out[conflict]._score ?? 0)) {
      out[conflict] = h;
    }
  }
  return out.map(({ _score, ...rest }) => rest);
}

/**
 * Run NER on text for the enabled categories (name / address).
 * @param {string} text
 * @param {string[]} categories
 * @param {(msg: string) => void} onProgress
 * @returns {Promise<{ hits: Hit[], warning: string|null }>}
 */
export async function scan(text, categories, onProgress) {
  const needsNer = categories.includes('name') || categories.includes('address');
  if (!needsNer) return { hits: [], warning: null };

  const nlp = await loadPipeline(onProgress);

  const chunks    = chunkText(text);
  const rawHits   = [];
  let hitIndex    = 0;
  let chunkErrors = 0;

  for (let i = 0; i < chunks.length; i++) {
    const { text: chunk, charOffset } = chunks[i];
    onProgress(`Running NER on chunk ${i + 1}/${chunks.length}…`);

    let entities;
    try {
      const result = await nlp(chunk, { aggregation_strategy: 'simple' });
      const raw = Array.isArray(result[0]) ? result[0] : result;
      console.log('[NER] chunk', i + 1, 'result keys:', raw.length > 0 ? Object.keys(raw[0]) : 'empty');
      // If aggregation_strategy was silently ignored, raw tokens come back without entity_group
      entities = (raw.length > 0 && !('entity_group' in raw[0]))
        ? aggregateBIO(raw)
        : raw;
      console.log('[NER] chunk', i + 1, 'final entities:', entities);
    } catch (aggErr) {
      console.warn('[NER] inference with aggregation_strategy failed, retrying without:', aggErr.message);
      try {
        const result = await nlp(chunk);
        const raw = Array.isArray(result[0]) ? result[0] : result;
        entities = aggregateBIO(raw);
        console.log('[NER] chunk', i + 1, 'BIO-aggregated entities:', entities);
      } catch (e2) {
        console.warn('[NER] chunk failed entirely:', e2);
        chunkErrors++;
        continue;
      }
    }

    for (const ent of entities) {
      if (!categories.includes('name')    && ent.entity_group === 'PER') continue;
      if (!categories.includes('address') && ent.entity_group === 'LOC') continue;
      const hit = entityToHit(ent, charOffset, text, hitIndex++);
      if (hit) {
        hit._score = ent.score ?? 0;
        rawHits.push(hit);
      }
    }
  }

  onProgress('Finalising NER results…');

  const warning = chunkErrors === chunks.length
    ? 'NER model ran but returned no results. Names and addresses may have been missed.'
    : null;

  return { hits: deduplicateNerHits(rawHits), warning };
}
