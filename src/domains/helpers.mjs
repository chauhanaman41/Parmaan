// Shared helpers for the domain report builders (banking/insurance/legal).
// Every answer is assembled here so provenance, confidence and validation are
// handled identically across domains.
import { id } from '../util.mjs';
import { typeById } from '../answers.mjs';
import { finalizeAnswer } from '../director.mjs';
import { reason } from '../providers/llm.mjs';

export function fieldEvidence(store, type, path) {
  return store.field(type, path)[0] || null;
}

export function fieldValue(store, type, path) {
  const e = fieldEvidence(store, type, path);
  return e && e.status !== 'missing' ? e.value : null;
}

// First document of a type → { field_path: hydratedEvidence }.
export function docEvidenceMap(store, type) {
  const doc = store.docsOfType(type)[0];
  const out = {};
  if (!doc) return out;
  for (const e of store.evidence()) if (e.doc_id === doc.id) out[e.field_path] = e;
  return out;
}

// All evidence (hydrated) for the first document of a type, in store order.
export function docEvidence(store, type) {
  const doc = store.docsOfType(type)[0];
  if (!doc) return [];
  return store.evidence().filter((e) => e.doc_id === doc.id);
}

export function transactions(store) {
  const out = [];
  for (const doc of store.docsOfType('bank_statement')) {
    for (let i = 0; ; i++) {
      const date = store.field('bank_statement', `transactions[${i}].date`)[0];
      if (!date) break;
      const evs = {};
      for (const p of ['date', 'amount', 'type', 'description', 'category']) {
        const e = store.field('bank_statement', `transactions[${i}].${p}`)[0];
        evs[p] = e || null;
      }
      out.push({ i, docId: doc.id, date: date.value, evs });
    }
  }
  return out;
}

export function provFrom(evs) {
  const seen = new Set();
  const out = [];
  for (const e of evs) {
    if (!e || !e.id || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push({ evidence_id: e.id, page: e.page, bbox_norm: e.bbox_norm, span: e.span });
  }
  return out;
}

export function avgConfidence(evs) {
  const list = evs.filter(Boolean);
  if (!list.length) return 0;
  return list.reduce((s, e) => s + (Number(e.confidence) || 0), 0) / list.length;
}

export function makeAnswer(store, { type_id, title, narrative = '', data, evidence = [] }) {
  const t = typeById(type_id);
  const spec = {
    id: id('ans'),
    type_id,
    type: t.name,
    category: t.category,
    title,
    narrative,
    data,
    provenance: provFrom(evidence),
    confidence: avgConfidence(evidence),
    review_required: evidence.some((e) => e && (e.status !== 'ok' && e.status !== 'human_override' || Number(e.confidence) < 0.6)),
    generated_by: 'rules',
    model: 'rule-engine',
  };
  return finalizeAnswer(spec, store);
}

export function isHindi(store) {
  return store.documents().some((d) => d.language === 'hi-IN');
}

// Attach an LLM prose narrative to an already-validated answer.
export async function narrate(answer, task, evidence, ctx) {
  const res = await reason(task, evidence, ctx);
  if (res && res.text) answer.narrative = res.text;
  return answer;
}
