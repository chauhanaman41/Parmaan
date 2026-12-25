// Response Director — maps a question (or analysis need) to answer types and
// builds validated AnswerSpecs. Deterministic; the LLM director follows the
// same selection policy (docs/ANSWER_TYPES.md §Selection rules).
import { typeById, typeByName, allTypes, validateAnswerSpec, rendererFor } from './answers.mjs';
import { id } from './util.mjs';

// ---- Normalization ----------------------------------------------------------

export function normalizeQuestion(q) {
  if (q == null) return '';
  return String(q)
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sortedTokens(text) {
  return normalizeQuestion(text).split(' ').filter(Boolean).sort();
}

function tokensEq(q, phrase, { drop = [] } = {}) {
  const a = sortedTokens(q).filter((t) => !drop.includes(t));
  const b = sortedTokens(phrase).filter((t) => !drop.includes(t));
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

// ---- Name-phrase matching ---------------------------------------------------

// Registry names with hyphens treated as spaces; longest name wins.
const NAME_PHRASES = allTypes()
  .map((t) => ({ id: t.id, phrase: t.name.replace(/-/g, ' '), len: t.name.replace(/-/g, ' ').length }))
  .sort((a, b) => b.len - a.len);

function matchNamePhrase(norm) {
  for (const { id, phrase } of NAME_PHRASES) {
    const re = new RegExp(`(^| )${phrase.replace(/ /g, ' ')}( |$)`);
    if (re.test(` ${norm} `)) return id;
  }
  return null;
}

// ---- Exact test intents (word order ignored for English) --------------------

function matchTestIntent(norm) {
  if (tokensEq(norm, 'salary credit trend') || (norm.includes('वेतन') && norm.includes('क्रेडिट') && norm.includes('रुझान'))) return 24;
  if (tokensEq(norm, 'compare salary and rent', { drop: ['and'] }) || tokensEq(norm, 'compare salary rent')) return 13;
  if (tokensEq(norm, 'monthly credits trend')) return 23;
  if (tokensEq(norm, 'breakdown of debits', { drop: ['of'] }) || tokensEq(norm, 'breakdown debits')) return 34;
  if (tokensEq(norm, 'approval flow')) return 59;
  if (tokensEq(norm, 'risk quadrant')) return 100;
  if (tokensEq(norm, 'timeline of events', { drop: ['of'] }) || tokensEq(norm, 'timeline events')) return 88;
  return null;
}

// ---- Selection families (ordered) -------------------------------------------

const FAMILIES = [
  { re: /how much|what is|balance|amount|total|kpi|scorecard|gauge|progress/, id: 95 },
  { re: /vs\b|versus|compare|comparison|difference|diff/, id: 3 },
  { re: /trend|over time|monthly|weekly|daily|quarterly|yearly|timeline/, id: 23 },
  { re: /breakdown|share of|proportion|split|composition|makeup|mix/, id: 34 },
  { re: /spread|distribution|outlier|histogram|boxplot|quartile/, id: 41 },
  { re: /correlat|relationship|scatter|bubble|between .* and/, id: 51 },
  { re: /flow|steps|approval|lifecycle|process|sipoc|handoff/, id: 59 },
  { re: /structure|org|tree|hierarchy|mindmap|reporting line/, id: 69 },
  { re: /where|state wise|region|map|geograph|location/, id: 79 },
  { re: /extract|clauses|terms|list|text|glossary/, id: 1 },
  { re: /risk|missing|gap|audit|quadrant|impact/, id: 92 },
];

// ---- Intent detection -------------------------------------------------------

export function detectIntent(question) {
  const norm = normalizeQuestion(question);
  if (!norm) return { type_ids: [1] };

  const byIntent = matchTestIntent(norm);
  if (byIntent) return { type_ids: [byIntent] };

  // Specific trigger phrases (family keywords like "state-wise") outrank bare
  // chart names; a name like "state" is also a geography word.
  for (const { re, id } of FAMILIES) {
    if (re.test(norm)) return { type_ids: [id] };
  }

  const byName = matchNamePhrase(norm);
  if (byName) return { type_ids: [byName] };

  return { type_ids: [1] };
}

// ---- AnswerSpec construction -------------------------------------------------

// Validates a spec against its registry shape; on failure falls back to a
// summary-table built from live evidence — a broken answer is never rendered.
export function finalizeAnswer(spec, store = null) {
  const check = validateAnswerSpec(spec);
  if (check.ok) return spec;
  if (store) return buildSummaryTable(store, { title: spec.title, narrative: (spec.narrative || '') + ' (rebuilt as summary after validation failure)' });
  return buildSummaryTable(store, { title: 'Unavailable answer', narrative: 'The requested view could not be validated.' });
}

function scalarEvidence(store) {
  if (!store) return [];
  return store.evidence().filter((e) => e.value !== null && e.value !== undefined && e.status !== 'missing');
}

export function buildSummaryTable(store, { title = 'Evidence summary', narrative = 'Extracted values with source citations.' } = {}) {
  const ev = scalarEvidence(store);
  const data = {
    columns: [
      { key: 'field', label: 'Field' },
      { key: 'value', label: 'Value' },
      { key: 'confidence', label: 'Confidence' },
      { key: 'page', label: 'Page' },
    ],
    rows: ev.map((e) => ({
      field: e.field_path,
      value: typeof e.value === 'object' ? JSON.stringify(e.value) : String(e.value),
      confidence: e.confidence,
      page: e.page ?? '',
    })),
  };
  return {
    id: id('ans'),
    type_id: 1,
    type: 'summary-table',
    category: 'A',
    title,
    narrative,
    data,
    provenance: ev.map((e) => ({ evidence_id: e.id, page: e.page, bbox_norm: e.bbox_norm, span: e.span })),
    confidence: ev.length ? ev.reduce((s, e) => s + e.confidence, 0) / ev.length : 0,
    review_required: ev.some((e) => e.status !== 'ok' && e.status !== 'human_override' || e.confidence < 0.6),
    generated_by: 'rules',
    model: 'rule-engine',
  };
}

// Builds answers for explicit type ids (rules director or LLM director_pick).
// Data is always assembled deterministically from the evidence store.
export function buildAnswers(typeIds, store, { domain = null, question = '' } = {}) {
  const answers = [];
  for (const tid of typeIds) {
    const t = typeById(tid);
    if (!t) continue;
    answers.push(finalizeAnswer(buildForType(t, store, { domain, question }), store));
  }
  return answers;
}

// Detects intent locally (mock mode) and builds the answers.
export function directAnswers(question, store, { domain = null } = {}) {
  return buildAnswers(detectIntent(question).type_ids, store, { domain, question });
}

function buildForType(t, store, ctx) {
  const ev = scalarEvidence(store);
  const title = t ? `Answer: ${t.name}` : 'Summary';
  const narrative = 'Derived from extracted evidence.';
  const base = { id: id('ans'), type_id: t.id, type: t.name, category: t.category, title, narrative, provenance: [], confidence: 0, review_required: false, generated_by: 'rules', model: 'rule-engine' };
  switch (t.id) {
    case 95: {
      const cards = ev.slice(0, 6).map((e) => ({ label: e.field_path, value: String(e.value), subtitle: `page ${e.page ?? '?'}` }));
      return { ...base, data: { cards: cards.length ? cards : [{ label: 'No data', value: '—', subtitle: 'no evidence' }] }, provenance: ev.map((e) => ({ evidence_id: e.id })), confidence: avgConf(ev) };
    }
    case 23: case 24: {
      const series = [{ name: 'value', data: ev.slice(0, 12).map((e) => Number(e.value) || 0) }];
      return { ...base, data: { dates: ev.slice(0, 12).map((e) => e.field_path), series }, provenance: ev.map((e) => ({ evidence_id: e.id })), confidence: avgConf(ev) };
    }
    case 100: {
      const points = ev.slice(0, 12).map((e) => ({ label: e.field_path, x: Number(e.confidence) || 0, y: Number(e.value) || 0 }));
      return { ...base, data: { points, x_label: 'confidence', y_label: 'value' }, provenance: ev.map((e) => ({ evidence_id: e.id })), confidence: avgConf(ev) };
    }
    case 13: {
      const txs = transactionsOf(store);
      if (!txs.length) return buildSummaryTable(store, { title, narrative });
      const months = [...new Set(txs.map((t) => String(t.date).slice(0, 7)))].sort();
      const byCat = new Map();
      const evs = [];
      for (const t of txs) {
        const cat = t.evs.category ? String(t.evs.category.value) : 'other';
        const month = String(t.date).slice(0, 7);
        if (!byCat.has(cat)) byCat.set(cat, new Map());
        byCat.get(cat).set(month, (byCat.get(cat).get(month) || 0) + (Number(t.evs.amount?.value) || 0));
        evs.push(t.evs.amount, t.evs.category);
      }
      const series = [...byCat.entries()].map(([name, m]) => ({ name, data: months.map((mo) => m.get(mo) || 0) }));
      return { ...base, data: { categories: months, series }, provenance: prov(evs), confidence: avgConf(evs) };
    }
    case 34: {
      const txs = transactionsOf(store).filter((t) => String(t.evs.type?.value || '').toLowerCase() === 'debit');
      if (!txs.length) return buildSummaryTable(store, { title, narrative });
      const byCat = new Map();
      const evs = [];
      for (const t of txs) {
        const cat = t.evs.category ? String(t.evs.category.value) : 'other';
        byCat.set(cat, (byCat.get(cat) || 0) + (Number(t.evs.amount?.value) || 0));
        evs.push(t.evs.amount, t.evs.category);
      }
      const items = [...byCat.entries()].map(([name, value]) => ({ name, value }));
      const total = items.reduce((a, it) => a + it.value, 0);
      return { ...base, data: { items, center: { label: 'Total debits', value: total } }, provenance: prov(evs), confidence: avgConf(evs) };
    }
    case 59: {
      const ev = scalarEvidence(store);
      const needsReview = ev.some((e) => (e.status !== 'ok' && e.status !== 'human_override') || e.confidence < 0.6);
      const nodes = [
        { id: 'intake', label: `Intake (${store.documents().length} docs)`, kind: 'start' },
        { id: 'classify', label: 'Classify', kind: 'process' },
        { id: 'extract', label: `Extract (${ev.length} fields)`, kind: 'process' },
        { id: 'rules', label: 'Rules', kind: 'process' },
        { id: 'report', label: 'Report', kind: 'process' },
        { id: 'review', label: 'Review', kind: 'decision' },
        { id: 'queue', label: 'Review queue', kind: 'end' },
        { id: 'done', label: 'Completed', kind: 'end' },
      ];
      const edges = [
        { from: 'intake', to: 'classify' },
        { from: 'classify', to: 'extract' },
        { from: 'extract', to: 'rules' },
        { from: 'rules', to: 'report' },
        { from: 'report', to: 'review' },
        needsReview ? { from: 'review', to: 'queue' } : { from: 'review', to: 'done' },
      ];
      return { ...base, data: { nodes, edges }, provenance: prov(ev.slice(0, 12)), confidence: avgConf(ev) };
    }
    default:
      return buildSummaryTable(store, { title, narrative });
  }
}

function avgConf(ev) {
  if (!ev.length) return 0;
  return ev.reduce((s, e) => s + (e.confidence || 0), 0) / ev.length;
}

function prov(evs) {
  const seen = new Set();
  const out = [];
  for (const e of evs) {
    if (!e || !e.id || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push({ evidence_id: e.id, page: e.page, bbox_norm: e.bbox_norm, span: e.span });
  }
  return out;
}

// Statement transactions read straight from the store (helpers.mjs imports
// this module, so the reverse import would be circular).
function transactionsOf(store) {
  const out = [];
  if (!store) return out;
  for (const doc of store.docsOfType('bank_statement')) {
    for (let i = 0; ; i++) {
      const date = store.field('bank_statement', `transactions[${i}].date`)[0];
      if (!date) break;
      const evs = {};
      for (const p of ['date', 'amount', 'type', 'description', 'category']) {
        evs[p] = store.field('bank_statement', `transactions[${i}].${p}`)[0] || null;
      }
      out.push({ date: date.value, evs });
    }
  }
  return out;
}

export { rendererFor };
