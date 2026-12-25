// Legal domain report builder — contract review + case-file summary, and
// plain-language notice explanation. Ordered per SAMPLE_DOCUMENTS §10.
import { fieldValue, docEvidenceMap, docEvidence, makeAnswer, narrate, isHindi } from './helpers.mjs';

const RISK_ORDINAL = { low: 1, medium: 2, high: 3 };

function clauses(store) {
  const out = [];
  for (let i = 0; ; i++) {
    const no = store.field('contract', `clauses[${i}].clause_no`)[0];
    if (!no) break;
    out.push({
      no: no.value,
      type: fieldValue(store, 'contract', `clauses[${i}].type`),
      title: fieldValue(store, 'contract', `clauses[${i}].title`),
      text: fieldValue(store, 'contract', `clauses[${i}].text`),
      risk: fieldValue(store, 'contract', `clauses[${i}].risk_level`),
      ev: no,
    });
  }
  return out;
}

function courtOrderSummary(store) {
  const m = docEvidenceMap(store, 'court_order');
  const fields = ['case_number', 'court', 'judge', 'order_date', 'status', 'next_hearing_date'];
  const ev = [];
  const rows = fields.map((f) => {
    const e = m[f];
    if (e) ev.push(e);
    return { field: f, value: e && e.status !== 'missing' ? String(e.value) : '—' };
  });
  const orders = fieldValue(store, 'court_order', 'orders');
  if (Array.isArray(orders)) {
    orders.forEach((o, i) => rows.push({ field: `orders[${i}]`, value: String(o) }));
  }
  const parties = fieldValue(store, 'court_order', 'parties');
  if (Array.isArray(parties)) {
    parties.forEach((p, i) => rows.push({ field: `parties[${i}]`, value: `${p.name} (${p.role})` }));
  }
  return { rows, ev };
}

function timelineEvents(store) {
  const events = [];
  const push = (path, type, title) => {
    const v = fieldValue(store, type, path);
    if (v) events.push({ date: String(v), title });
  };
  if (store.hasDoc('contract')) {
    push('effective_date', 'contract', 'Agreement effective');
    push('renewal_date', 'contract', 'Renewal date');
  }
  if (store.hasDoc('legal_notice')) {
    push('notice_date', 'legal_notice', 'Notice issued');
    push('deadline', 'legal_notice', 'Notice deadline');
  }
  if (store.hasDoc('court_order')) {
    push('order_date', 'court_order', 'Court order');
    push('next_hearing_date', 'court_order', 'Next hearing');
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

// Case-file summary answer shared by the contract and notice builders.
async function caseFileSummary(store, ctx) {
  const summary = courtOrderSummary(store);
  const answer = makeAnswer(store, {
    type_id: 1,
    title: 'Case-file summary',
    narrative: 'Structured summary of the court order.',
    data: {
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'value', label: 'Value' },
      ],
      rows: summary.rows,
    },
    evidence: summary.ev,
  });
  if (store.hasDoc('court_order')) {
    const courtDoc = store.docsOfType('court_order')[0];
    await narrate(answer, 'summarize', docEvidence(store, 'court_order'), {
      language: 'en-IN', ledger: ctx.ledger, parse_text: ctx.parseTexts?.[courtDoc?.id],
    });
  }
  return answer;
}

async function buildContract(store, ctx = {}) {
  const answers = [];
  const m = docEvidenceMap(store, 'contract');
  const cls = clauses(store);

  // 1. Clause table (type 1) — include renewal_date per §10.
  const rows = cls.map((c) => ({ no: String(c.no), type: c.type ?? '', title: c.title ?? '', risk: c.risk ?? '' }));
  if (m.renewal_date) rows.push({ no: '', type: 'renewal_date', title: String(m.renewal_date.value), risk: '' });
  answers.push(makeAnswer(store, {
    type_id: 1,
    title: 'Contract clauses',
    narrative: 'Clauses extracted from the agreement with their type and risk level.',
    data: {
      columns: [
        { key: 'no', label: '#' },
        { key: 'type', label: 'Type' },
        { key: 'title', label: 'Title' },
        { key: 'risk', label: 'Risk' },
      ],
      rows,
    },
    evidence: [m.renewal_date, ...cls.map((c) => c.ev)],
  }));

  // 2. Risk quadrant (type 100) — clause number vs ordinal risk.
  const points = cls.map((c) => ({ label: `${c.no} ${c.title}`, x: Number(c.no), y: RISK_ORDINAL[c.risk] ?? 1 }));
  answers.push(makeAnswer(store, {
    type_id: 100,
    title: 'Clause risk quadrant',
    narrative: 'Each clause plotted by number and risk level (1 low, 2 medium, 3 high).',
    data: { points, x_label: 'Clause number', y_label: 'Risk level' },
    evidence: cls.map((c) => c.ev),
  }));

  // 3. Case-file summary (type 1)
  answers.push(await caseFileSummary(store, ctx));

  // 4. Case timeline (type 88)
  answers.push(makeAnswer(store, {
    type_id: 88,
    title: 'Case timeline',
    narrative: 'Key dates across the agreement and the court order.',
    data: { events: timelineEvents(store) },
    evidence: [m.effective_date, m.renewal_date, ...docEvidence(store, 'court_order')],
  }));

  return answers;
}

async function buildNotice(store, ctx = {}) {
  const answers = [];
  const m = docEvidenceMap(store, 'legal_notice');
  const fields = ['sender', 'recipient', 'notice_date', 'subject', 'deadline', 'amount_demanded'];
  const ev = [];
  const rows = fields.map((f) => {
    const e = m[f];
    if (e) ev.push(e);
    return { field: f, value: e && e.status !== 'missing' ? String(e.value) : '—' };
  });
  const demands = fieldValue(store, 'legal_notice', 'demands');
  if (Array.isArray(demands)) demands.forEach((d, i) => rows.push({ field: `demands[${i}]`, value: String(d) }));

  // 1. Plain-language notice explanation (type 1) — Hindi narrative.
  const noticeAnswer = makeAnswer(store, {
    type_id: 1,
    title: 'Notice explanation',
    narrative: '',
    data: {
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'value', label: 'Value' },
      ],
      rows,
    },
    evidence: ev,
  });
  const noticeDoc = store.docsOfType('legal_notice')[0];
  await narrate(noticeAnswer, 'notice_explain', docEvidence(store, 'legal_notice'), {
    language: 'hi-IN', ledger: ctx.ledger, parse_text: ctx.parseTexts?.[noticeDoc?.id],
  });
  answers.push(noticeAnswer);

  // 2. Case-file summary (type 1)
  answers.push(await caseFileSummary(store, ctx));

  // 3. Case timeline (type 88)
  answers.push(makeAnswer(store, {
    type_id: 88,
    title: 'Case timeline',
    narrative: 'Key dates across the notice and the court order.',
    data: { events: timelineEvents(store) },
    evidence: [...ev, ...docEvidence(store, 'court_order')],
  }));

  return answers;
}

export async function buildReport(store, { intakeDate, domain = 'legal', ledger = null, parseTexts = {} } = {}) {
  const ctx = { ledger, parseTexts };
  if (store.hasDoc('contract')) return buildContract(store, ctx);
  if (store.hasDoc('legal_notice')) return buildNotice(store, ctx);
  return [];
}

export { isHindi };
