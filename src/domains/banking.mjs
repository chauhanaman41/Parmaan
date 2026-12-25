// Banking domain report builder — underwriting checklist, KYC matrix,
// statement analysis, RBI compliance. Produces ordered AnswerSpecs per
// SAMPLE_DOCUMENTS §10.
import { fieldValue, docEvidenceMap, transactions, makeAnswer, isHindi, narrate } from './helpers.mjs';
import { REQUIRED, CHECKER_MAP } from '../rules.mjs';
import { inr } from '../util.mjs';

const NAME_FIELDS = {
  loan_application: 'applicant_name',
  pan_card: 'name',
  bank_statement: 'account_holder',
  payslip: 'employee_name',
};

function monthlyBuckets(txs) {
  const byMonth = new Map();
  for (const t of txs) {
    const m = String(t.date).slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(t);
  }
  return [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, list]) => ({ month, txs: list }));
}

function debitCategories(txs) {
  const cat = new Map();
  for (const t of txs) {
    if (t.evs.type?.value !== 'debit') continue;
    const c = t.evs.category?.value || 'other';
    cat.set(c, (cat.get(c) || 0) + (Number(t.evs.amount?.value) || 0));
  }
  return cat;
}

function creditTotal(txs) {
  let sum = 0;
  for (const t of txs) if (t.evs.type?.value === 'credit') sum += Number(t.evs.amount?.value) || 0;
  return sum;
}

export async function buildReport(store, { intakeDate, domain = 'banking', ledger = null } = {}) {
  const answers = [];
  const hasRbi = store.hasDoc('rbi_circular');
  const app = docEvidenceMap(store, 'loan_application');
  const stmt = docEvidenceMap(store, 'bank_statement');
  const txs = transactions(store);

  // 1. KPI scorecard (type 95)
  const kpiCards = [];
  const kpiEv = [];
  const pushKpi = (label, ev) => { if (ev) { kpiCards.push({ label, value: String(ev.value), subtitle: `page ${ev.page ?? '?'}` }); kpiEv.push(ev); } };
  pushKpi('Closing balance', stmt.closing_balance);
  pushKpi('Monthly income', app.monthly_income);
  pushKpi('Loan amount', app.loan_amount);
  pushKpi('Declared EMI', app.declared_emis);
  if (store.hasDoc('sanction_letter')) {
    const san = docEvidenceMap(store, 'sanction_letter');
    pushKpi('Sanctioned amount', san.sanctioned_amount);
    pushKpi('Sanction EMI', san.emi);
  }
  if (kpiCards.length) answers.push(makeAnswer(store, { type_id: 95, title: 'Loan case at a glance', narrative: 'Key figures extracted from the application and statement.', data: { cards: kpiCards }, evidence: kpiEv }));

  // 2. Underwriting checklist (type 1)
  const purpose = fieldValue(store, 'loan_application', 'purpose');
  const product = purpose === 'vehicle' ? 'vehicle' : 'home_loan';
  const checklistRows = REQUIRED[product].map((t) => ({
    document: t,
    required: 'yes',
    present: store.hasDoc(t) ? 'yes' : 'no',
  }));
  answers.push(makeAnswer(store, {
    type_id: 1,
    title: 'Underwriting checklist',
    narrative: 'Required documents for this product versus what is present in the file.',
    data: {
      columns: [
        { key: 'document', label: 'Document' },
        { key: 'required', label: 'Required' },
        { key: 'present', label: 'Present' },
      ],
      rows: checklistRows,
    },
    evidence: [app.purpose].filter(Boolean),
  }));

  // 3. KYC cross-document matrix (type 3)
  const kycDocs = ['loan_application', 'pan_card', 'bank_statement', 'payslip'].filter((t) => store.hasDoc(t));
  const criteria = [
    { key: 'name', label: 'Name' },
    { key: 'pan', label: 'PAN' },
    { key: 'dob', label: 'DOB' },
  ];
  const kycEv = [];
  const cells = kycDocs.map((t) => {
    const m = docEvidenceMap(store, t);
    const row = [];
    for (const path of [NAME_FIELDS[t], 'pan', 'dob']) {
      const e = m[path];
      if (e) kycEv.push(e);
      row.push(e && e.status !== 'missing' ? String(e.value) : '—');
    }
    return row;
  });
  answers.push(makeAnswer(store, {
    type_id: 3,
    title: 'KYC verification matrix',
    narrative: 'Identity fields compared across submitted documents.',
    data: { options: kycDocs, criteria, cells },
    evidence: kycEv,
  }));

  if (txs.length) {
    // 4. Sparkline table of monthly balances (type 5)
    const opening = Number(stmt.opening_balance?.value ?? 0);
    const months = monthlyBuckets(txs);
    let running = opening;
    const sparkRows = [];
    const sparkEv = [stmt.opening_balance].filter(Boolean);
    for (const m of months) {
      const net = m.txs.reduce((a, t) => a + (t.evs.type?.value === 'credit' ? Number(t.evs.amount?.value) || 0 : -(Number(t.evs.amount?.value) || 0)), 0);
      running += net;
      sparkRows.push({ month: m.month, balance: running, trend: [opening, running] });
      for (const t of m.txs) sparkEv.push(t.evs.amount, t.evs.type);
    }
    answers.push(makeAnswer(store, {
      type_id: 5,
      title: 'Monthly balance trend',
      narrative: 'Running balance by statement month.',
      data: { columns: [{ key: 'month', label: 'Month' }, { key: 'balance', label: 'Balance' }], rows: sparkRows },
      evidence: sparkEv,
    }));

    // 5. Tornado inflows vs outflows (type 18)
    const inflowCats = new Map();
    const outflowCats = debitCategories(txs);
    for (const t of txs) {
      if (t.evs.type?.value !== 'credit') continue;
      const c = t.evs.category?.value || 'other';
      inflowCats.set(c, (inflowCats.get(c) || 0) + (Number(t.evs.amount?.value) || 0));
    }
    const allCats = [...new Set([...inflowCats.keys(), ...outflowCats.keys()])];
    const tornado = {
      categories: allCats,
      left: allCats.map((c) => inflowCats.get(c) || 0),
      right: allCats.map((c) => outflowCats.get(c) || 0),
      left_label: 'Inflows',
      right_label: 'Outflows',
    };
    answers.push(makeAnswer(store, {
      type_id: 18,
      title: 'Inflows vs outflows',
      narrative: 'Credits and debits by category across the statement period.',
      data: tornado,
      evidence: txs.flatMap((t) => [t.evs.amount, t.evs.type, t.evs.category]),
    }));

    // 6. Sankey money flow (type 62)
    const credits = creditTotal(txs);
    const nodes = [{ name: 'Opening balance' }, { name: 'Credits' }, { name: 'Account' }];
    for (const c of outflowCats.keys()) nodes.push({ name: c });
    nodes.push({ name: 'Closing balance' });
    const links = [
      { source: 'Opening balance', target: 'Account', value: opening },
      { source: 'Credits', target: 'Account', value: credits },
    ];
    for (const [c, v] of outflowCats) links.push({ source: 'Account', target: c, value: v });
    links.push({ source: 'Account', target: 'Closing balance', value: Number(stmt.closing_balance?.value ?? 0) });
    answers.push(makeAnswer(store, {
      type_id: 62,
      title: 'Where the money went',
      narrative: `Opening balance plus credits flow through the account into categorized debits and the closing balance (${inr(Number(stmt.closing_balance?.value ?? 0))}).`,
      data: { nodes, links },
      evidence: [stmt.opening_balance, stmt.closing_balance, ...txs.flatMap((t) => [t.evs.amount, t.evs.type, t.evs.category])],
    }));

    // 7. Debit mix donut (type 34)
    const items = [...outflowCats.entries()].map(([name, value]) => ({ name, value }));
    const totalDebits = items.reduce((a, it) => a + it.value, 0);
    answers.push(makeAnswer(store, {
      type_id: 34,
      title: 'Debit breakdown',
      narrative: 'Share of total debits by category.',
      data: { items, center: { label: 'Total debits', value: String(totalDebits) } },
      evidence: txs.filter((t) => t.evs.type?.value === 'debit').flatMap((t) => [t.evs.amount, t.evs.category]),
    }));
  }

  // 8. RBI compliance (type 1) when a circular is present; else salary trend (type 23)
  if (hasRbi) {
    const clauses = [];
    for (let i = 0; ; i++) {
      const no = store.field('rbi_circular', `clauses[${i}].clause_no`)[0];
      if (!no) break;
      clauses.push({ no: no.value, title: fieldValue(store, 'rbi_circular', `clauses[${i}].title`), ev: no });
    }
    const rows = clauses.map((c) => ({
      clause: `${c.no} ${c.title}`,
      verdict: CHECKER_MAP[c.no] ? CHECKER_MAP[c.no](store) : 'needs_review',
    }));
    answers.push(makeAnswer(store, {
      type_id: 1,
      title: 'RBI circular compliance',
      narrative: 'Each circular clause mapped to a pass / fail / needs-review verdict.',
      data: {
        columns: [
          { key: 'clause', label: 'Clause' },
          { key: 'verdict', label: 'Verdict' },
        ],
        rows,
      },
      evidence: clauses.map((c) => c.ev),
    }));
  } else {
    const months = monthlyBuckets(txs);
    const declared = Number(app.monthly_income?.value ?? 0);
    const actualByMonth = new Map();
    for (const t of txs) {
      if (t.evs.type?.value !== 'credit' || t.evs.category?.value !== 'salary') continue;
      const m = String(t.date).slice(0, 7);
      actualByMonth.set(m, (actualByMonth.get(m) || 0) + (Number(t.evs.amount?.value) || 0));
    }
    const dates = months.map((m) => m.month);
    const actual = dates.map((d) => actualByMonth.get(d) || 0);
    const declaredSeries = dates.map(() => declared);
    const salaryTx = txs.filter((t) => t.evs.type?.value === 'credit' && t.evs.category?.value === 'salary');
    answers.push(makeAnswer(store, {
      type_id: 23,
      title: 'Monthly salary trend',
      narrative: 'Monthly salary credits versus declared monthly income.',
      data: {
        dates,
        series: [
          { name: 'Actual salary', data: actual },
          { name: 'Declared income', data: declaredSeries },
        ],
      },
      evidence: salaryTx.flatMap((t) => [t.evs.amount, t.evs.date]),
    }));
  }

  // Plain-language narrative (once per banking report; Hindi for Hindi files).
  if (answers.length) await narrate(answers[0], 'narrative', store.evidence(), { language: isHindi(store) ? 'hi-IN' : 'en-IN', ledger });

  return answers;
}
