// Insurance domain report builder — claims intake, waterfall, policy-vs-claim
// matrix, fraud flag list, bill-total comparison. Ordered per SAMPLE_DOCUMENTS §10.
import { fieldValue, docEvidenceMap, makeAnswer, narrate } from './helpers.mjs';
import { inr } from '../util.mjs';

function bills(store) {
  const out = [];
  for (const doc of store.docsOfType('medical_bill')) {
    const m = {};
    for (const e of store.evidence()) if (e.doc_id === doc.id) m[e.field_path] = e;
    out.push({ doc, m });
  }
  return out;
}

function evidenceById(store) {
  return new Map(store.evidence().map((e) => [e.id, e]));
}

export async function buildReport(store, { intakeDate, domain = 'insurance', flags = [], ledger = null } = {}) {
  const answers = [];
  const claim = docEvidenceMap(store, 'claim_form');
  const policy = docEvidenceMap(store, 'policy_schedule');
  const billList = bills(store);
  const byId = evidenceById(store);

  // 1. Claims intake (type 1)
  const intakeFields = ['claim_number', 'policy_number', 'insured_name', 'diagnosis', 'admission_date', 'discharge_date', 'hospital', 'claimed_amount'];
  const intakeEv = [];
  const intakeRows = intakeFields.map((f) => {
    const e = claim[f];
    if (e) intakeEv.push(e);
    return { field: f, value: e && e.status !== 'missing' ? String(e.value) : '—' };
  });
  answers.push(makeAnswer(store, {
    type_id: 1,
    title: 'Claims intake',
    narrative: 'Fields extracted from the claim form.',
    data: {
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'value', label: 'Value' },
      ],
      rows: intakeRows,
    },
    evidence: intakeEv,
  }));

  // 2. Bill-to-payable waterfall (type 39)
  const steps = billList.map((b) => ({
    label: String(b.m.bill_number?.value ?? 'bill'),
    delta: Number(b.m.net_payable?.value ?? b.m.total_amount?.value ?? 0),
  }));
  const totalPayable = steps.reduce((a, s) => a + s.delta, 0);
  answers.push(makeAnswer(store, {
    type_id: 39,
    title: 'Bill to payable',
    narrative: `Submitted bill totals sum to ${inr(totalPayable)} payable.`,
    data: { steps, total_label: 'Total payable' },
    evidence: billList.flatMap((b) => [b.m.net_payable, b.m.total_amount, b.m.bill_number]),
  }));

  // 3. Policy-vs-claim matrix (type 3)
  const criteria = [
    { key: 'number', label: 'Policy number' },
    { key: 'name', label: 'Insured name' },
    { key: 'amount', label: 'Amount' },
    { key: 'period', label: 'Period' },
  ];
  const options = ['Policy schedule', 'Claim form'];
  const pVal = (p) => (p && p.status !== 'missing' ? String(p.value) : '—');
  const cells = [
    [pVal(policy.policy_number), pVal(claim.policy_number)],
    [pVal(policy.insured_name), pVal(claim.insured_name)],
    [`${pVal(policy.sum_insured)} (sum insured)`, `${pVal(claim.claimed_amount)} (claimed)`],
    [`${pVal(policy.policy_start_date)} → ${pVal(policy.policy_end_date)}`, `${pVal(claim.admission_date)} → ${pVal(claim.discharge_date)}`],
  ];
  answers.push(makeAnswer(store, {
    type_id: 3,
    title: 'Policy vs claim',
    narrative: 'Policy schedule compared against the claim form.',
    data: { options, criteria, cells },
    evidence: [policy.policy_number, policy.insured_name, policy.sum_insured, policy.policy_start_date, policy.policy_end_date, claim.policy_number, claim.insured_name, claim.claimed_amount, claim.admission_date, claim.discharge_date],
  }));

  // 4. Fraud / mismatch flag list (type 1)
  const flagEv = [];
  const flagRows = flags.map((f) => {
    for (const eid of f.evidence_ids) {
      const e = byId.get(eid);
      if (e) flagEv.push(e);
    }
    return { rule: f.rule_id, severity: f.severity, detail: f.detail };
  });
  answers.push(makeAnswer(store, {
    type_id: 1,
    title: 'Findings and flags',
    narrative: 'Deterministic rule findings for this claim.',
    data: {
      columns: [
        { key: 'rule', label: 'Rule' },
        { key: 'severity', label: 'Severity' },
        { key: 'detail', label: 'Detail' },
      ],
      rows: flagRows,
    },
    evidence: flagEv,
  }));

  // 5. Bill totals comparison (type 11)
  const categories = billList.map((b) => String(b.m.bill_number?.value ?? 'bill'));
  const totals = billList.map((b) => Number(b.m.total_amount?.value ?? 0));
  answers.push(makeAnswer(store, {
    type_id: 11,
    title: 'Bill totals',
    narrative: 'Submitted bill totals side by side.',
    data: { categories, series: [{ name: 'Total amount', data: totals }] },
    evidence: billList.flatMap((b) => [b.m.bill_number, b.m.total_amount]),
  }));

  // Plain-language narrative (once per claim report).
  if (answers.length) await narrate(answers[0], 'narrative', store.evidence(), { language: 'en-IN', ledger });

  return answers;
}
