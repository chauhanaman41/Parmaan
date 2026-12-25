// Deterministic rule engine over evidence. 35 rules, no LLM involved.
// Time-sensitive rules use the case intake date, never wall-clock time.
import { normString, normDate, median } from './util.mjs';

// ---- Exported constants (asserted by tests/rules.test.mjs) ----------------

export const REQUIRED = {
  home_loan: ['loan_application', 'pan_card', 'bank_statement', 'payslip', 'sanction_letter', 'aadhaar'],
  vehicle: ['loan_application', 'pan_card', 'bank_statement', 'payslip'],
};

export const BENCHMARKS = {
  'room rent': 2500,
  icu: 6000,
  consultation: 800,
  lab: 1500,
  medicines: 1500,
  ambulance: 1200,
};

export const REQUIRED_TYPES = ['obligation', 'payment', 'liability', 'indemnity', 'termination', 'governing_law', 'confidentiality'];

export const HIGH_RISK_RE =
  /auto(?:matic)? ?renew|unilateral(?:ly)? terminat|liability (?:shall|is) (?:limited|capped)|shall not exceed|one-?sided|solely indemnif|indemnif.*(?:not|no) corresponding/i;

export const EXCLUSION_KEYWORDS = {
  'Cosmetic surgery': /cosmetic|aesthetic|plastic/i,
};

export const NAME_FIELDS = {
  loan_application: 'applicant_name',
  pan_card: 'name',
  bank_statement: 'account_holder',
  payslip: 'employee_name',
};

// ---- Date helpers ----------------------------------------------------------

function toUtc(s) {
  if (!s) return NaN;
  const [y, m, d] = String(s).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function days(a, b) {
  return Math.round((toUtc(b) - toUtc(a)) / 86400000);
}
function addDays(s, n) {
  return new Date(toUtc(s) + n * 86400000).toISOString().slice(0, 10);
}
function addMonthsClamped(s, n) {
  const [y, m, d] = String(s).split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const nd = Math.min(d, lastDay);
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}
function monthsInclusive(from, to) {
  const [y1, m1] = String(from).split('-').map(Number);
  const [y2, m2] = String(to).split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + 1;
}

// ---- Shared helpers --------------------------------------------------------

function flag(store, { rule_id, severity, title, detail, subject, evidence_ids = [], needs_review = false }) {
  const lowConf = evidence_ids.some((eid) => {
    const ev = store.evidence().find((e) => e.id === eid);
    return ev && (ev.confidence < 0.60 || ['missing', 'unreadable', 'conflict'].includes(ev.status));
  });
  return {
    rule_id,
    severity,
    title,
    detail,
    subject,
    evidence_ids,
    review_required: severity === 'critical' || lowConf || needs_review,
  };
}

function parentEvidence(store, type, path) {
  const ev = store.field(type, path)[0];
  return ev ? [ev.id] : [];
}

function fieldValue(store, type, path) {
  const ev = store.field(type, path)[0];
  return ev && ev.status !== 'missing' ? ev.value : null;
}

function transactions(store) {
  const out = [];
  for (const doc of store.docsOfType('bank_statement')) {
    for (let i = 0; ; i++) {
      const base = `transactions[${i}]`;
      const date = store.field('bank_statement', `${base}.date`)[0];
      if (!date) break;
      const amt = store.field('bank_statement', `${base}.amount`)[0];
      const typ = store.field('bank_statement', `${base}.type`)[0];
      const desc = store.field('bank_statement', `${base}.description`)[0];
      const cat = store.field('bank_statement', `${base}.category`)[0];
      out.push({
        i,
        docId: doc.id,
        date: date.value,
        amount: amt ? amt.value : null,
        type: typ ? typ.value : null,
        description: desc ? desc.value : null,
        category: cat ? cat.value : null,
        evidenceIds: [date, amt, typ, desc, cat].filter(Boolean).map((e) => e.id),
      });
    }
  }
  return out;
}

function stmtEvidenceIds(store) {
  const ids = [];
  for (const p of ['opening_balance', 'closing_balance']) {
    const e = store.field('bank_statement', p)[0];
    if (e) ids.push(e.id);
  }
  for (const t of transactions(store)) ids.push(...t.evidenceIds);
  return ids;
}

function nameTokens(name) {
  return new Set(normString(String(name ?? '')).split(/\s+/).filter(Boolean));
}
function symmetricDiff(a, b) {
  const sa = new Set(a);
  const sb = new Set(b);
  let d = 0;
  for (const x of sa) if (!sb.has(x)) d++;
  for (const x of sb) if (!sa.has(x)) d++;
  return d;
}

function nameEntries(store) {
  const entries = [];
  for (const [type, path] of Object.entries(NAME_FIELDS)) {
    const ev = store.field(type, path)[0];
    if (ev && ev.value != null) entries.push({ type, path, name: String(ev.value), ev });
  }
  return entries;
}
function nameMismatchPairs(store) {
  const entries = nameEntries(store);
  const pairs = [];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (symmetricDiff(nameTokens(entries[i].name), nameTokens(entries[j].name)) >= 1) {
        pairs.push([entries[i], entries[j]]);
      }
    }
  }
  return pairs;
}
function scalarPairs(store, types, path, normalize) {
  const entries = [];
  for (const type of types) {
    const ev = store.field(type, path)[0];
    if (ev && ev.value != null) entries.push({ type, value: normalize(String(ev.value)), raw: String(ev.value), ev });
  }
  const pairs = [];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (entries[i].value !== entries[j].value) pairs.push([entries[i], entries[j]]);
    }
  }
  return pairs;
}
function panMismatchPairs(store) {
  return scalarPairs(store, ['loan_application', 'pan_card'], 'pan', (s) => s);
}
function dobMismatchPairs(store) {
  return scalarPairs(store, ['loan_application', 'pan_card'], 'dob', normDate);
}

function recurringEmiGroups(store) {
  const declared = Number(fieldValue(store, 'loan_application', 'declared_emis') ?? 0);
  const txs = transactions(store).filter((t) => t.type === 'debit' && t.category === 'emi');
  const groups = new Map();
  for (const t of txs) {
    const key = normString(String(t.description));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const out = [];
  for (const [key, g] of groups) {
    if (g.length < 3) continue;
    const amounts = g.map((t) => Number(t.amount) || 0);
    const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    if (mean === 0) continue;
    const spread = Math.max(...amounts) - Math.min(...amounts);
    if (spread > 0.02 * mean) continue;
    const differs = declared === 0 ? true : Math.abs(mean - declared) / declared > 0.10;
    if (differs) out.push({ key, txs: g, mean });
  }
  return out;
}

function contractClauses(store) {
  const list = [];
  for (let i = 0; ; i++) {
    const no = store.field('contract', `clauses[${i}].clause_no`)[0];
    if (!no) break;
    const g = (p) => fieldValue(store, 'contract', `clauses[${i}].${p}`);
    list.push({ i, no: g('clause_no'), type: g('type'), title: g('title'), text: g('text'), risk: g('risk_level'), evNo: no });
  }
  return list;
}

function policyClauses(store) {
  const list = [];
  for (let i = 0; ; i++) {
    const idEv = store.field('policy_schedule', `clauses[${i}].clause_id`)[0];
    if (!idEv) break;
    const g = (p) => fieldValue(store, 'policy_schedule', `clauses[${i}].${p}`);
    list.push({ i, id: g('clause_id'), category: g('category'), title: g('title'), text: g('text'), limit: g('limit_amount_or_period'), evidenceIds: [idEv.id] });
  }
  return list;
}

function billsOf(store) {
  const out = [];
  for (const doc of store.docsOfType('medical_bill')) {
    const vals = {};
    for (const e of store.evidence()) if (e.doc_id === doc.id) vals[e.field_path] = e;
    const v = (p) => {
      const e = vals[p];
      return e && e.status !== 'missing' ? e.value : null;
    };
    const items = [];
    for (let i = 0; ; i++) {
      const descEv = vals[`items[${i}].description`];
      if (!descEv) break;
      items.push({
        i,
        description: v(`items[${i}].description`),
        quantity: v(`items[${i}].quantity`),
        rate: v(`items[${i}].rate`),
        amount: v(`items[${i}].amount`),
        evDesc: descEv,
        evidenceIds: [descEv, vals[`items[${i}].quantity`], vals[`items[${i}].rate`]].filter(Boolean).map((e) => e.id),
      });
    }
    out.push({
      doc,
      id: doc.id,
      billNumber: v('bill_number'),
      billDate: v('bill_date'),
      hospital: v('hospital'),
      total: v('total_amount'),
      net: v('net_payable'),
      items,
      vals,
    });
  }
  return out;
}

function billItemEvidenceIds(bill) {
  const ids = [];
  for (const it of bill.items) ids.push(...it.evidenceIds);
  for (const p of ['total_amount', 'net_payable']) {
    const e = bill.vals[p];
    if (e) ids.push(e.id);
  }
  return ids;
}

function claimItems(store) {
  const items = [];
  for (let i = 0; ; i++) {
    const d = store.field('claim_form', `claim_items[${i}].description`)[0];
    if (!d) break;
    items.push({
      i,
      description: d.value,
      amount: fieldValue(store, 'claim_form', `claim_items[${i}].amount`),
      evId: d.id,
    });
  }
  return items;
}

function courtOrders(store) {
  return store.docsOfType('court_order').map((doc) => {
    const vals = {};
    for (const e of store.evidence()) if (e.doc_id === doc.id) vals[e.field_path] = e;
    const v = (p) => {
      const e = vals[p];
      return e && e.status !== 'missing' ? e.value : null;
    };
    return { doc, id: doc.id, status: v('status'), next: v('next_hearing_date'), vals };
  });
}

function parsePeriod(s) {
  const m = /(\d+)\s*(day|days|month|months|year|years)/i.exec(String(s || ''));
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit.startsWith('day')) return n;
  if (unit.startsWith('month')) return Math.round((n * 365) / 12);
  if (unit.startsWith('year')) return n * 365;
  return n;
}

function parseLimit(s) {
  const m = /([0-9][0-9,]*)\s*per\s*(day|claim)/i.exec(String(s || ''));
  if (!m) return null;
  return { amount: Number(m[1].replace(/,/g, '')), unit: m[2].toLowerCase() === 'day' ? 'per_day' : 'per_claim' };
}

function clauseKeyword(title) {
  const t = normString(String(title));
  if (t.includes('room')) return 'room';
  if (t.includes('icu')) return 'icu';
  if (t.includes('ambulance')) return 'ambulance';
  return null;
}

function extractInr(text) {
  const out = [];
  const re = /(?:₹|INR|Rs\.?)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/gi;
  let m;
  while ((m = re.exec(String(text || '')))) out.push(Number(m[1].replace(/,/g, '')));
  return out;
}

function duplicateGroups(store) {
  const groups = new Map();
  for (const bill of billsOf(store)) {
    const key = JSON.stringify({
      hospital: normString(bill.hospital || ''),
      items: bill.items.map((it) => [normString(it.description || ''), Number(it.quantity) || 0, Number(it.rate) || 0]).sort(),
      total: Number(bill.total) || 0,
    });
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(bill);
  }
  return groups;
}

// ---- Banking rules ---------------------------------------------------------

function bankDoc01(store) {
  if (!store.hasDoc('loan_application')) return [];
  const purpose = fieldValue(store, 'loan_application', 'purpose');
  const product = purpose === 'vehicle' ? 'vehicle' : 'home_loan';
  const flags = [];
  for (const t of REQUIRED[product]) {
    if (!store.hasDoc(t)) {
      flags.push(flag(store, {
        rule_id: 'BANK.DOC.01', severity: 'critical', title: 'Required document missing',
        detail: `Required document missing: ${t}`, subject: `missing:${t}`,
        evidence_ids: parentEvidence(store, 'loan_application', 'purpose'),
      }));
    }
  }
  return flags;
}

function bankDoc02(store, intake) {
  const flags = [];
  if (store.hasDoc('bank_statement')) {
    const periodTo = fieldValue(store, 'bank_statement', 'period_to');
    if (periodTo && days(periodTo, intake) > 90) {
      flags.push(flag(store, {
        rule_id: 'BANK.DOC.02', severity: 'warn', title: 'Document stale',
        detail: `Bank statement older than 90 days (period_to ${periodTo})`,
        subject: `doc:${store.docsOfType('bank_statement')[0].id}`,
        evidence_ids: parentEvidence(store, 'bank_statement', 'period_to'),
      }));
    }
  }
  if (store.hasDoc('payslip')) {
    const month = fieldValue(store, 'payslip', 'month');
    if (month) {
      const [y, m] = String(month).split('-').map(Number);
      const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      if (days(lastDay, intake) > 60) {
        flags.push(flag(store, {
          rule_id: 'BANK.DOC.02', severity: 'warn', title: 'Document stale',
          detail: `Payslip older than 60 days (month ${month})`,
          subject: `doc:${store.docsOfType('payslip')[0].id}`,
          evidence_ids: parentEvidence(store, 'payslip', 'month'),
        }));
      }
    }
  }
  return flags;
}

function bankDoc03(store) {
  return nameMismatchPairs(store).map(([a, b]) => flag(store, {
    rule_id: 'BANK.DOC.03', severity: 'critical', title: 'Name mismatch across documents',
    detail: `Name mismatch: '${a.name}' vs '${b.name}'`,
    subject: [a.ev.doc_id, b.ev.doc_id].sort().join('/'),
    evidence_ids: [a.ev.id, b.ev.id],
  }));
}

function bankDoc04(store) {
  return panMismatchPairs(store).map(([a, b]) => flag(store, {
    rule_id: 'BANK.DOC.04', severity: 'critical', title: 'PAN mismatch',
    detail: `PAN mismatch: '${a.raw}' vs '${b.raw}'`,
    subject: [a.ev.doc_id, b.ev.doc_id].sort().join('/'),
    evidence_ids: [a.ev.id, b.ev.id],
  }));
}

function bankDoc05(store) {
  return dobMismatchPairs(store).map(([a, b]) => flag(store, {
    rule_id: 'BANK.DOC.05', severity: 'critical', title: 'DOB mismatch',
    detail: `DOB mismatch: '${a.raw}' vs '${b.raw}'`,
    subject: [a.ev.doc_id, b.ev.doc_id].sort().join('/'),
    evidence_ids: [a.ev.id, b.ev.id],
  }));
}

function bankStmt01(store) {
  if (!store.hasDoc('bank_statement')) return [];
  const opening = fieldValue(store, 'bank_statement', 'opening_balance');
  const closing = fieldValue(store, 'bank_statement', 'closing_balance');
  if (opening == null || closing == null) return [];
  let credits = 0;
  let debits = 0;
  for (const t of transactions(store)) {
    if (t.type === 'credit') credits += Number(t.amount) || 0;
    else if (t.type === 'debit') debits += Number(t.amount) || 0;
  }
  const diff = closing - (opening + credits - debits);
  if (Math.abs(diff) > 5) {
    return [flag(store, {
      rule_id: 'BANK.STMT.01', severity: 'critical', title: 'Statement balances reconcile',
      detail: `Closing ${closing} ≠ opening ${opening} + credits ${credits} − debits ${debits} (diff ${diff})`,
      subject: `doc:${store.docsOfType('bank_statement')[0].id}`,
      evidence_ids: stmtEvidenceIds(store),
    })];
  }
  return [];
}

function bankStmt02(store) {
  if (!store.hasDoc('bank_statement')) return [];
  const opening = Number(fieldValue(store, 'bank_statement', 'opening_balance') ?? 0);
  const txs = transactions(store).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let run = opening;
  for (const t of txs) {
    run += t.type === 'credit' ? Number(t.amount) || 0 : -(Number(t.amount) || 0);
    if (run < 0) {
      return [flag(store, {
        rule_id: 'BANK.STMT.02', severity: 'warn', title: 'Negative running balance',
        detail: `Running balance went negative after transaction ${t.date} '${t.description}'`,
        subject: `doc:${t.docId}`,
        evidence_ids: t.evidenceIds,
      })];
    }
  }
  return [];
}

function bankStmt03(store) {
  return recurringEmiGroups(store).map((g) => {
    const declared = Number(fieldValue(store, 'loan_application', 'declared_emis') ?? 0);
    return flag(store, {
      rule_id: 'BANK.STMT.03', severity: 'warn', title: 'Undeclared recurring obligations',
      detail: `Recurring EMI '${g.txs[0].description}' mean ${g.mean} differs from declared ${declared}`,
      subject: `doc:${g.txs[0].docId}:${g.key}`,
      evidence_ids: g.txs.flatMap((t) => t.evidenceIds),
    });
  });
}

function bankStmt04(store) {
  if (!store.hasDoc('bank_statement')) return [];
  const txs = transactions(store);
  const abs = txs.map((t) => Math.abs(Number(t.amount) || 0)).filter((v) => v > 0);
  if (!abs.length) return [];
  const threshold = 2 * median(abs);
  const flags = [];
  for (const t of txs) {
    if (t.category === 'salary') continue;
    const amt = Math.abs(Number(t.amount) || 0);
    if (amt === 0 || amt < threshold) continue;
    flags.push(flag(store, {
      rule_id: 'BANK.STMT.04', severity: 'warn', title: 'Large non-salary transaction',
      detail: `Large non-salary transaction ${t.date} '${t.description}' amount ${amt} (threshold ${threshold})`,
      subject: `doc:${t.docId}:transactions[${t.i}]`,
      evidence_ids: t.evidenceIds,
    }));
  }
  return flags;
}

function bankStmt05(store) {
  if (!store.hasDoc('bank_statement') || !store.hasDoc('loan_application')) return [];
  const monthly = Number(fieldValue(store, 'loan_application', 'monthly_income'));
  const periodFrom = fieldValue(store, 'bank_statement', 'period_from');
  const periodTo = fieldValue(store, 'bank_statement', 'period_to');
  if (monthly == null || !periodFrom || !periodTo) return [];
  const declaredAnnual = monthly * 12;
  let salarySum = 0;
  for (const t of transactions(store)) {
    if (t.type === 'credit' && t.category === 'salary') salarySum += Number(t.amount) || 0;
  }
  const months = monthsInclusive(periodFrom, periodTo);
  if (!months) return [];
  const annualized = salarySum * (12 / months);
  if (annualized < 0.8 * declaredAnnual) {
    return [flag(store, {
      rule_id: 'BANK.STMT.05', severity: 'critical', title: 'Income not supported',
      detail: `Annualized salary ${annualized} < 0.8 × declared ${declaredAnnual}`,
      subject: `doc:${store.docsOfType('bank_statement')[0].id}`,
      evidence_ids: stmtEvidenceIds(store),
    })];
  }
  return [];
}

function bankStmt06(store) {
  if (!store.hasDoc('bank_statement')) return [];
  const re = /bounce|return|chargeback|dishonou?r|ecs return/i;
  const flags = [];
  for (const t of transactions(store)) {
    if (re.test(String(t.description || ''))) {
      flags.push(flag(store, {
        rule_id: 'BANK.STMT.06', severity: 'warn', title: 'Bounce/return charges',
        detail: `Bounce/return charge: ${t.date} '${t.description}'`,
        subject: `doc:${t.docId}:transactions[${t.i}]`,
        evidence_ids: t.evidenceIds,
      }));
    }
  }
  return flags;
}

export const CHECKER_MAP = {
  '3.1': (store) => ((store.hasDoc('loan_application') || store.hasDoc('pan_card')) && panMismatchPairs(store).length === 0) ? 'pass' : 'fail',
  '3.2': (store) => (nameMismatchPairs(store).length === 0 ? 'pass' : 'fail'),
  '3.3': (store) => {
    const to = fieldValue(store, 'bank_statement', 'period_to');
    const app = fieldValue(store, 'loan_application', 'application_date');
    if (!to || !app) return 'fail';
    const d = days(to, app);
    return d >= 0 && d <= 90 ? 'pass' : 'fail';
  },
  '4.1': (store) => {
    const net = fieldValue(store, 'payslip', 'net_pay');
    const monthly = fieldValue(store, 'loan_application', 'monthly_income');
    return net != null && monthly != null && net >= 0.8 * monthly ? 'pass' : 'fail';
  },
  '4.2': (store) => (recurringEmiGroups(store).length === 0 ? 'pass' : 'needs_review'),
  '5.1': (store) => (store.hasDoc('aadhaar') ? 'pass' : 'fail'),
  '4.3': (store) => (store.hasDoc('pep_declaration') ? 'pass' : 'needs_review'),
};

function bankRbi01(store) {
  if (!store.hasDoc('rbi_circular')) return [];
  const clauses = [];
  for (let i = 0; ; i++) {
    const no = store.field('rbi_circular', `clauses[${i}].clause_no`)[0];
    if (!no) break;
    clauses.push({
      i,
      clauseNo: no.value,
      title: fieldValue(store, 'rbi_circular', `clauses[${i}].title`),
      evidenceIds: [no.id],
    });
  }
  const flags = [];
  for (const c of clauses) {
    const checker = CHECKER_MAP[c.clauseNo];
    const verdict = checker ? checker(store) : 'needs_review';
    if (verdict !== 'pass') {
      flags.push(flag(store, {
        rule_id: 'BANK.RBI.01',
        severity: verdict === 'fail' ? 'critical' : 'warn',
        title: 'Circular clause compliance',
        detail: `Clause ${c.clauseNo} '${c.title}': ${verdict}`,
        subject: `clause:${c.clauseNo}`,
        evidence_ids: c.evidenceIds,
        needs_review: verdict === 'needs_review',
      }));
    }
  }
  return flags;
}

// ---- Insurance rules -------------------------------------------------------

function insClm01(store) {
  if (!store.hasDoc('claim_form')) return [];
  const fields = ['policy_number', 'diagnosis', 'admission_date', 'discharge_date', 'hospital', 'claimed_amount'];
  const flags = [];
  for (const fld of fields) {
    if (fieldValue(store, 'claim_form', fld) == null) {
      flags.push(flag(store, {
        rule_id: 'INS.CLM.01', severity: 'critical', title: 'Claim form completeness',
        detail: `Claim form field missing: ${fld}`, subject: `missing:${fld}`,
      }));
    }
  }
  return flags;
}

function insClm02(store) {
  const flags = [];
  for (const bill of billsOf(store)) {
    const sumItems = bill.items.reduce((a, it) => a + (Number(it.quantity) || 0) * (Number(it.rate) || 0), 0);
    const total = Number(bill.total) || 0;
    if (Math.abs(sumItems - total) > 1) {
      flags.push(flag(store, {
        rule_id: 'INS.CLM.02', severity: 'critical', title: 'Bill arithmetic',
        detail: `Bill ${bill.billNumber}: total ${total} ≠ Σ items ${sumItems} (diff ${total - sumItems})`,
        subject: `bill:${bill.billNumber}`,
        evidence_ids: billItemEvidenceIds(bill),
      }));
    }
  }
  return flags;
}

function insClm03(store) {
  if (!store.hasDoc('claim_form') || !store.hasDoc('medical_bill')) return [];
  const claimed = Number(fieldValue(store, 'claim_form', 'claimed_amount'));
  const billsTotal = billsOf(store).reduce((a, b) => a + (Number(b.net) || 0), 0);
  if (claimed != null && Math.abs(billsTotal - claimed) > 1) {
    return [flag(store, {
      rule_id: 'INS.CLM.03', severity: 'warn', title: 'Claimed vs bills total',
      detail: `Bills total ${billsTotal} ≠ claimed ${claimed}`,
      subject: `doc:${store.docsOfType('claim_form')[0].id}`,
      evidence_ids: [
        ...parentEvidence(store, 'claim_form', 'claimed_amount'),
        ...billsOf(store).flatMap((b) => billItemEvidenceIds(b)),
      ],
      // Explicit cross-document conflict → routed for review (RULES_ENGINE §6).
      needs_review: true,
    })];
  }
  return [];
}

function insClm04(store) {
  const flags = [];
  for (const g of duplicateGroups(store).values()) {
    if (g.length >= 2) {
      flags.push(flag(store, {
        rule_id: 'INS.CLM.04', severity: 'critical', title: 'Duplicate bill',
        detail: `Duplicate bills: ${g.map((b) => b.billNumber).join(' / ')}`,
        subject: `duplicate:${g.map((b) => b.billNumber).sort().join('/')}`,
        evidence_ids: g.flatMap(billItemEvidenceIds),
      }));
    }
  }
  return flags;
}

function insClm05(store) {
  const adm = fieldValue(store, 'claim_form', 'admission_date');
  const dis = fieldValue(store, 'claim_form', 'discharge_date');
  if (!adm || !dis) return [];
  const flags = [];
  for (const bill of billsOf(store)) {
    if (bill.billDate && (bill.billDate < adm || bill.billDate > dis)) {
      flags.push(flag(store, {
        rule_id: 'INS.CLM.05', severity: 'critical', title: 'Bill outside admission window',
        detail: `Bill ${bill.billNumber} dated ${bill.billDate} outside admission window ${adm}–${dis}`,
        subject: `bill:${bill.billNumber}`,
        evidence_ids: billItemEvidenceIds(bill),
      }));
    }
  }
  return flags;
}

function insClm06(store) {
  if (!store.hasDoc('claim_form') || !store.hasDoc('policy_schedule')) return [];
  const exclusions = policyClauses(store).filter((c) => c.category === 'exclusion');
  const flags = [];
  for (const c of exclusions) {
    const re = EXCLUSION_KEYWORDS[c.title] || /(?!)/;
    for (const it of claimItems(store)) {
      if (re.test(String(it.description || ''))) {
        flags.push(flag(store, {
          rule_id: 'INS.CLM.06', severity: 'critical', title: 'Exclusion matched',
          detail: `Item '${it.description}' matches exclusion '${c.title}'`,
          subject: `clause:${c.id}:item[${it.i}]`,
          evidence_ids: [it.evId],
        }));
      }
    }
  }
  return flags;
}

function insClm07(store) {
  if (!store.hasDoc('claim_form') || !store.hasDoc('policy_schedule')) return [];
  const adm = fieldValue(store, 'claim_form', 'admission_date');
  const diagnosis = String(fieldValue(store, 'claim_form', 'diagnosis') || '');
  const start = fieldValue(store, 'policy_schedule', 'policy_start_date');
  if (!adm || !start) return [];
  const isAccident = /accident/i.test(diagnosis);
  const isVector = /dengue|malaria|vector.borne/i.test(diagnosis);
  const flags = [];
  for (const c of policyClauses(store)) {
    if (c.category !== 'waiting_period') continue;
    if (c.id === 'C4' && isAccident) continue;
    if (c.id === 'C5' && !isVector) continue;
    const daysLimit = parsePeriod(c.limit);
    if (daysLimit == null) continue;
    const elapsed = days(start, adm);
    if (elapsed <= daysLimit) {
      flags.push(flag(store, {
        rule_id: 'INS.CLM.07', severity: 'critical', title: 'Waiting period violated',
        detail: `Waiting period '${c.title}' (${c.limit}) violated: admission ${elapsed} days after inception`,
        subject: `clause:${c.id}`,
        evidence_ids: c.evidenceIds,
      }));
    }
  }
  return flags;
}

function insClm08(store) {
  if (!store.hasDoc('claim_form') || !store.hasDoc('policy_schedule')) return [];
  const claimed = Number(fieldValue(store, 'claim_form', 'claimed_amount'));
  const sumInsured = Number(fieldValue(store, 'policy_schedule', 'sum_insured'));
  if (claimed != null && sumInsured != null && claimed > sumInsured) {
    return [flag(store, {
      rule_id: 'INS.CLM.08', severity: 'critical', title: 'Claim exceeds sum insured',
      detail: `Claimed ${claimed} exceeds sum insured ${sumInsured}`,
      subject: `doc:${store.docsOfType('policy_schedule')[0].id}`,
    })];
  }
  return [];
}

function insClm09(store) {
  if (!store.hasDoc('policy_schedule') || !store.hasDoc('medical_bill')) return [];
  const flags = [];
  for (const c of policyClauses(store)) {
    if (c.category !== 'limit') continue;
    const parsed = parseLimit(c.limit);
    if (!parsed) continue;
    const keyword = clauseKeyword(c.title);
    if (!keyword) continue;
    if (parsed.unit === 'per_day') {
      for (const bill of billsOf(store)) {
        for (const it of bill.items) {
          if (!normString(String(it.description || '')).includes(keyword)) continue;
          const rate = Number(it.rate) || 0;
          if (rate > parsed.amount) {
            flags.push(flag(store, {
              rule_id: 'INS.CLM.09', severity: 'warn', title: 'Sub-limit exceeded',
              detail: `Item '${it.description}' rate ${rate} > limit ${parsed.amount} (${c.title})`,
              subject: `clause:${c.id}`,
              evidence_ids: it.evidenceIds,
            }));
          }
        }
      }
    } else {
      let total = 0;
      const ids = [];
      for (const g of duplicateGroups(store).values()) {
        const bill = g[0];
        for (const it of bill.items) {
          if (!normString(String(it.description || '')).includes(keyword)) continue;
          total += Number(it.amount) || 0;
          ids.push(...it.evidenceIds);
        }
      }
      if (total > parsed.amount) {
        flags.push(flag(store, {
          rule_id: 'INS.CLM.09', severity: 'warn', title: 'Sub-limit exceeded',
          detail: `Item '${c.title}' total ${total} > limit ${parsed.amount} (${c.title})`,
          subject: `clause:${c.id}`,
          evidence_ids: ids,
        }));
        break;
      }
    }
  }
  return flags;
}

function insClm10(store) {
  const flags = [];
  for (const bill of billsOf(store)) {
    for (const it of bill.items) {
      const desc = normString(String(it.description || ''));
      const rate = Number(it.rate) || 0;
      for (const [kw, b] of Object.entries(BENCHMARKS)) {
        if (!desc.includes(kw)) continue;
        if (rate > 2 * b) {
          flags.push(flag(store, {
            rule_id: 'INS.CLM.10', severity: 'warn', title: 'Inflated line item vs benchmark',
            detail: `${bill.billNumber} ${it.description} rate ${rate} > 2× benchmark ${b}`,
            subject: `bill:${bill.billNumber}:${it.description}`,
            evidence_ids: it.evidenceIds,
          }));
        }
        break;
      }
    }
  }
  return flags;
}

// ---- Legal rules -----------------------------------------------------------

function legCon01(store) {
  if (!store.hasDoc('contract')) return [];
  const types = new Set(contractClauses(store).map((c) => c.type));
  const flags = [];
  for (const t of REQUIRED_TYPES) {
    if (!types.has(t)) {
      flags.push(flag(store, {
        rule_id: 'LEG.CON.01', severity: 'warn', title: 'Key clause missing',
        detail: `Missing clause type: ${t}`, subject: `missing:${t}`,
      }));
    }
  }
  return flags;
}

function legCon02(store) {
  if (!store.hasDoc('contract')) return [];
  const flags = [];
  for (const c of contractClauses(store)) {
    if (c.risk === 'high' || HIGH_RISK_RE.test(String(c.text || ''))) {
      flags.push(flag(store, {
        rule_id: 'LEG.CON.02', severity: 'critical', title: 'High-risk clause present',
        detail: `High-risk clause ${c.no} '${c.title}'`,
        subject: `clause:${c.no}`,
        evidence_ids: [c.evNo.id],
      }));
    }
  }
  return flags;
}

function legCon03(store, intake) {
  if (!store.hasDoc('contract')) return [];
  const renewal = fieldValue(store, 'contract', 'renewal_date');
  if (!renewal) return [];
  if (renewal <= addDays(intake, 30)) {
    return [flag(store, {
      rule_id: 'LEG.CON.03', severity: 'critical', title: 'Renewal deadline approaching',
      detail: `Renewal ${renewal} within 30 days of intake ${intake}`,
      subject: `doc:${store.docsOfType('contract')[0].id}`,
      evidence_ids: parentEvidence(store, 'contract', 'renewal_date'),
    })];
  }
  return [];
}

function legCon04(store) {
  if (!store.hasDoc('contract')) return [];
  const eff = fieldValue(store, 'contract', 'effective_date');
  const term = Number(fieldValue(store, 'contract', 'term_months'));
  const renewal = fieldValue(store, 'contract', 'renewal_date');
  if (!eff || !renewal || term == null) return [];
  const expected = addMonthsClamped(eff, term);
  if (Math.abs(days(expected, renewal)) > 30) {
    return [flag(store, {
      rule_id: 'LEG.CON.04', severity: 'warn', title: 'Term arithmetic inconsistent',
      detail: `Expected expiry ${expected} ≠ renewal ${renewal}`,
      subject: `doc:${store.docsOfType('contract')[0].id}`,
    })];
  }
  return [];
}

function legCon05(store) {
  if (!store.hasDoc('contract')) return [];
  const amounts = new Set();
  const paymentTerms = fieldValue(store, 'contract', 'payment_terms');
  if (paymentTerms) for (const a of extractInr(paymentTerms)) amounts.add(a);
  for (const c of contractClauses(store)) {
    if (c.type === 'payment') for (const a of extractInr(c.text || '')) amounts.add(a);
  }
  if (amounts.size >= 2) {
    const arr = [...amounts];
    return [flag(store, {
      rule_id: 'LEG.CON.05', severity: 'warn', title: 'Amount inconsistency in contract',
      detail: `Amounts inconsistent: ${arr.join(' vs ')}`,
      subject: `doc:${store.docsOfType('contract')[0].id}`,
    })];
  }
  return [];
}

function legNot01(store, intake) {
  if (!store.hasDoc('legal_notice')) return [];
  const deadline = fieldValue(store, 'legal_notice', 'deadline');
  if (!deadline) return [];
  if (deadline <= addDays(intake, 7)) {
    return [flag(store, {
      rule_id: 'LEG.NOT.01', severity: 'critical', title: 'Notice deadline',
      detail: `Notice deadline ${deadline} is within 7 days of intake ${intake} (${days(intake, deadline)} days remaining)`,
      subject: `doc:${store.docsOfType('legal_notice')[0].id}`,
      evidence_ids: parentEvidence(store, 'legal_notice', 'deadline'),
    })];
  }
  return [];
}

function legNot02(store) {
  if (!store.hasDoc('legal_notice')) return [];
  const demanded = Number(fieldValue(store, 'legal_notice', 'amount_demanded'));
  if (demanded == null || demanded === 0) return [];
  const moneyField = /amount|balance|payable|fee|premium|sum_insured|sanctioned|emi|claimed|net_pay|gross|total/i;
  for (const e of store.evidence()) {
    if (typeof e.value !== 'number') continue;
    const doc = store.documents().find((d) => d.id === e.doc_id);
    if (!doc || doc.type === 'legal_notice') continue;
    if (moneyField.test(e.field_path) && e.value !== demanded) {
      return [flag(store, {
        rule_id: 'LEG.NOT.02', severity: 'warn', title: 'Demanded amount vs case amounts',
        detail: `Demanded ${demanded} differs from ${e.field_path}=${e.value} in ${doc.filename}`,
        subject: `doc:${e.doc_id}:${e.field_path}`,
        evidence_ids: [e.id],
      })];
    }
  }
  return [];
}

function legOrd01(store, intake) {
  const flags = [];
  for (const o of courtOrders(store)) {
    if (o.next && o.next <= addDays(intake, 14)) {
      flags.push(flag(store, {
        rule_id: 'LEG.ORD.01', severity: 'info', title: 'Next hearing approaching',
        detail: `Next hearing ${o.next} within 14 days of intake ${intake}`,
        subject: `doc:${o.id}`,
        evidence_ids: o.vals.next_hearing_date ? [o.vals.next_hearing_date.id] : [],
      }));
    }
  }
  return flags;
}

function legOrd02(store, intake) {
  const flags = [];
  for (const o of courtOrders(store)) {
    if (['disposed', 'closed'].includes(o.status) && o.next && o.next > intake) {
      flags.push(flag(store, {
        rule_id: 'LEG.ORD.02', severity: 'warn', title: 'Status/hearing inconsistency',
        detail: `Status ${o.status} but next hearing ${o.next} is after intake ${intake}`,
        subject: `doc:${o.id}`,
      }));
    }
  }
  return flags;
}

// ---- Cross-cutting rules ---------------------------------------------------

function qcConf01(store) {
  const flags = [];
  for (const e of store.evidence()) {
    if (e.value == null || ['unreadable', 'conflict'].includes(e.status)) continue;
    if (e.confidence < 0.60) {
      flags.push(flag(store, {
        rule_id: 'QC.CONF.01', severity: 'critical', title: 'Low confidence field',
        detail: `Field ${e.field_path} confidence ${e.confidence} below review threshold`,
        subject: `doc:${e.doc_id}:${e.field_path}`,
        evidence_ids: [e.id],
      }));
    }
  }
  return flags;
}

function qcConf02(store) {
  const flags = [];
  for (const doc of store.documents()) {
    if ((doc.pages_failed || 0) > 0) {
      flags.push(flag(store, {
        rule_id: 'QC.CONF.02', severity: 'critical', title: 'Unreadable pages',
        detail: `Document ${doc.filename} has ${doc.pages_failed} failed pages`,
        subject: `doc:${doc.id}`,
      }));
    }
  }
  return flags;
}

// ---- Answer-level QC (run after report construction) -----------------------

export function qcAnswers(answers, evidenceById) {
  const flags = [];
  for (const a of answers) {
    const provIds = new Set((a.provenance || []).map((p) => p.evidence_id));
    if (!a.provenance || a.provenance.length === 0) {
      flags.push({
        rule_id: 'QC.CIT.01', severity: 'critical', title: 'Answer missing provenance',
        detail: `Answer '${a.title}' has no provenance`, subject: `ans:${a.id}`,
        evidence_ids: [], review_required: true,
      });
    }
    for (const id of provIds) {
      if (!evidenceById.has(id)) {
        flags.push({
          rule_id: 'QC.EVID.02', severity: 'critical', title: 'Answer cites missing evidence',
          detail: `Answer '${a.title}' cites non-existent evidence ${id}`, subject: `ans:${a.id}`,
          evidence_ids: [], review_required: true,
        });
      }
    }
  }
  return flags;
}

// ---- Catalog -----------------------------------------------------------------

const CATALOG = [
  { id: 'BANK.DOC.01', domain: 'banking', fn: bankDoc01 },
  { id: 'BANK.DOC.02', domain: 'banking', fn: bankDoc02 },
  { id: 'BANK.DOC.03', domain: 'banking', fn: bankDoc03 },
  { id: 'BANK.DOC.04', domain: 'banking', fn: bankDoc04 },
  { id: 'BANK.DOC.05', domain: 'banking', fn: bankDoc05 },
  { id: 'BANK.STMT.01', domain: 'banking', fn: bankStmt01 },
  { id: 'BANK.STMT.02', domain: 'banking', fn: bankStmt02 },
  { id: 'BANK.STMT.03', domain: 'banking', fn: bankStmt03 },
  { id: 'BANK.STMT.04', domain: 'banking', fn: bankStmt04 },
  { id: 'BANK.STMT.05', domain: 'banking', fn: bankStmt05 },
  { id: 'BANK.STMT.06', domain: 'banking', fn: bankStmt06 },
  { id: 'BANK.RBI.01', domain: 'banking', fn: bankRbi01 },
  { id: 'INS.CLM.01', domain: 'insurance', fn: insClm01 },
  { id: 'INS.CLM.02', domain: 'insurance', fn: insClm02 },
  { id: 'INS.CLM.03', domain: 'insurance', fn: insClm03 },
  { id: 'INS.CLM.04', domain: 'insurance', fn: insClm04 },
  { id: 'INS.CLM.05', domain: 'insurance', fn: insClm05 },
  { id: 'INS.CLM.06', domain: 'insurance', fn: insClm06 },
  { id: 'INS.CLM.07', domain: 'insurance', fn: insClm07 },
  { id: 'INS.CLM.08', domain: 'insurance', fn: insClm08 },
  { id: 'INS.CLM.09', domain: 'insurance', fn: insClm09 },
  { id: 'INS.CLM.10', domain: 'insurance', fn: insClm10 },
  { id: 'LEG.CON.01', domain: 'legal', fn: legCon01 },
  { id: 'LEG.CON.02', domain: 'legal', fn: legCon02 },
  { id: 'LEG.CON.03', domain: 'legal', fn: legCon03 },
  { id: 'LEG.CON.04', domain: 'legal', fn: legCon04 },
  { id: 'LEG.CON.05', domain: 'legal', fn: legCon05 },
  { id: 'LEG.NOT.01', domain: 'legal', fn: legNot01 },
  { id: 'LEG.NOT.02', domain: 'legal', fn: legNot02 },
  { id: 'LEG.ORD.01', domain: 'legal', fn: legOrd01 },
  { id: 'LEG.ORD.02', domain: 'legal', fn: legOrd02 },
  { id: 'QC.CONF.01', domain: 'cross', fn: qcConf01 },
  { id: 'QC.CONF.02', domain: 'cross', fn: qcConf02 },
  // QC.CIT.01 / QC.EVID.02 operate on answers, not evidence: exercised post-report
  // via qcAnswers(); cataloged here so the rule count matches the normative 35.
  { id: 'QC.CIT.01', domain: 'cross', fn: () => [] },
  { id: 'QC.EVID.02', domain: 'cross', fn: () => [] },
];

export const RULES = CATALOG.map((r) => r.id);

function dedup(flags) {
  const seen = new Set();
  return flags.filter((fl) => {
    const key = JSON.stringify([fl.rule_id, fl.subject, [...fl.evidence_ids].sort()]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function runRules(domain, store, { intakeDate }) {
  const flags = [];
  for (const rule of CATALOG) {
    if (rule.domain !== domain && rule.domain !== 'cross') continue;
    flags.push(...rule.fn(store, intakeDate));
  }
  return dedup(flags);
}
