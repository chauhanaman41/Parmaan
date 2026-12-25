// Generates all sample documents (PDFs), sidecar.json, golden.json, index.json.
// Values are transcribed verbatim from docs/SAMPLE_DOCUMENTS.md — do not "fix" them.
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SAMPLES_DIR, ROOT_DIR } from '../src/config.mjs';
import { writePdf } from './gen-pdf.mjs';
import { sha256FileBuf } from '../src/util.mjs';

const round4 = (x) => Math.round(x * 10000) / 10000;
function hashPath(path) {
  let h = 0;
  for (const c of path) h = (h * 31 + c.charCodeAt(0)) % 997;
  return h;
}
function bboxFor(path) {
  const h = hashPath(path);
  const x1 = (h % 60) / 100 + 0.05;
  const y1 = ((h * 7) % 50) / 100 + 0.05;
  return [round4(x1), round4(y1), round4(x1 + 0.25), round4(y1 + 0.04)];
}
function spanFor(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-IN') : String(v);
  return String(v);
}

// ---------- scenario data (verbatim) ----------

const LOAN = {
  id: 'loan', domain: 'banking', dir: 'samples/banking', name: 'Loan file — underwriting review',
  documents: [
    {
      filename: 'loan_application.pdf', type: 'loan_application', language: 'en-IN', mode: 'basic', pages: 1,
      result: { applicant_name: 'Ramesh Kumar Sharma', pan: 'ABCPS1234F', dob: '1988-04-12', loan_amount: 1800000, purpose: 'home_purchase', monthly_income: 95000, employer: 'TechNova Solutions Pvt Ltd', declared_emis: 12500, application_date: '2026-12-15' },
    },
    {
      filename: 'pan_card.pdf', type: 'pan_card', language: 'en-IN', mode: 'basic', pages: 1,
      result: { pan: 'ABCPS1234F', name: 'Ramesh Kumar Sharma', father_name: 'Suresh Sharma', dob: '1988-04-12' },
    },
    {
      filename: 'bank_statement.pdf', type: 'bank_statement', language: 'en-IN', mode: 'advanced', pages: 2,
      result: {
        account_holder: 'Ramesh Kumar Sharma', account_number: '50100234567890', bank_name: 'HDFC Bank',
        period_from: '2026-06-01', period_to: '2026-11-30', opening_balance: 84320.5, closing_balance: 646980.5,
        transactions: [
          ['2026-06-02', 'Salary Credit - TechNova Solutions', 'credit', 95000, 'salary'],
          ['2026-06-05', 'HDFC Home Loan EMI', 'debit', 12500, 'emi'],
          ['2026-06-06', 'Rent Transfer - Sunshine Residency', 'debit', 18000, 'rent'],
          ['2026-06-15', 'UPI - Grocery Mart', 'debit', 4200, 'other'],
          ['2026-06-25', 'Cash Withdrawal ATM', 'debit', 10000, 'cash'],
          ['2026-07-02', 'Salary Credit - TechNova Solutions', 'credit', 95000, 'salary'],
          ['2026-07-05', 'HDFC Home Loan EMI', 'debit', 12500, 'emi'],
          ['2026-07-06', 'Rent Transfer - Sunshine Residency', 'debit', 18000, 'rent'],
          ['2026-07-22', 'Cheque Return Charges', 'debit', 590, 'fee'],
          ['2026-07-28', 'UPI - Electricity Bill', 'debit', 2450, 'other'],
          ['2026-08-02', 'Salary Credit - TechNova Solutions', 'credit', 95000, 'salary'],
          ['2026-08-05', 'HDFC Home Loan EMI', 'debit', 12500, 'emi'],
          ['2026-08-06', 'Rent Transfer - Sunshine Residency', 'debit', 18000, 'rent'],
          ['2026-08-15', 'NEFT - Suresh Sharma (Gift)', 'credit', 250000, 'transfer'],
          ['2026-08-20', 'Cash Withdrawal ATM', 'debit', 15000, 'cash'],
          ['2026-09-02', 'Salary Credit - TechNova Solutions', 'credit', 95000, 'salary'],
          ['2026-09-05', 'HDFC Home Loan EMI', 'debit', 12500, 'emi'],
          ['2026-09-06', 'Rent Transfer - Sunshine Residency', 'debit', 18000, 'rent'],
          ['2026-09-18', 'UPI - School Fees', 'debit', 8500, 'other'],
          ['2026-10-02', 'Salary Credit - TechNova Solutions', 'credit', 95000, 'salary'],
          ['2026-10-05', 'HDFC Home Loan EMI', 'debit', 12500, 'emi'],
          ['2026-10-06', 'Rent Transfer - Sunshine Residency', 'debit', 18000, 'rent'],
          ['2026-10-15', 'Mutual Fund SIP', 'debit', 10000, 'other'],
          ['2026-10-25', 'Cash Withdrawal ATM', 'debit', 8000, 'cash'],
          ['2026-11-02', 'Salary Credit - TechNova Solutions', 'credit', 95000, 'salary'],
          ['2026-11-05', 'HDFC Home Loan EMI', 'debit', 12500, 'emi'],
          ['2026-11-06', 'Rent Transfer - Sunshine Residency', 'debit', 18000, 'rent'],
          ['2026-11-20', 'UPI - Credit Card Bill', 'debit', 15600, 'other'],
        ].map(([date, description, type, amount, category]) => ({ date, description, type, amount, category })),
      },
    },
    {
      filename: 'payslip.pdf', type: 'payslip', language: 'en-IN', mode: 'basic', pages: 1,
      result: { employee_name: 'Ramesh Kumar Sharma', employer: 'TechNova Solutions Pvt Ltd', month: '2026-10', gross_pay: 125000, deductions_total: 30000, net_pay: 95000 },
    },
    {
      filename: 'sanction_letter.pdf', type: 'sanction_letter', language: 'en-IN', mode: 'basic', pages: 1,
      result: { sanctioned_amount: 1800000, interest_rate: 8.65, tenure_months: 240, emi: 15740, sanction_date: '2026-11-28', loan_type: 'Home Loan', conditions: ['Property title verification', 'Disbursement linked to construction stage', 'Insurance assignment to the bank'] },
    },
    {
      filename: 'rbi_circular.pdf', type: 'rbi_circular', language: 'en-IN', mode: 'advanced', pages: 1,
      result: {
        circular_no: 'RBI/2026-27/45 DOR.KYC', issue_date: '2026-09-30',
        subject: 'Know Your Customer (KYC) norms — verification of documents in loan files',
        clauses: [
          ['3.1', 'PAN verification', 'PAN shall be obtained and verified for all loan applicants'],
          ['3.2', 'Name consistency', 'The name of the applicant shall be consistent across identity and address documents'],
          ['3.3', 'Statement freshness', 'Bank statements submitted shall not be older than 90 days as on the date of application'],
          ['4.1', 'Income proof', 'Income declared shall be supported by salary slips or equivalent income proof'],
          ['4.2', 'Existing obligations', 'Existing loan obligations shall be declared and verified against account statements'],
          ['5.1', 'Aadhaar', 'Aadhaar shall be obtained for customer due diligence'],
          ['4.3', 'PEP declaration', 'A self-declaration on political exposure shall be obtained from the applicant'],
        ].map(([clause_no, title, requirement]) => ({ clause_no, title, requirement })),
      },
    },
  ],
  flags: [
    { rule_id: 'BANK.DOC.01', severity: 'critical', detail_contains: 'aadhaar' },
    { rule_id: 'BANK.STMT.04', severity: 'warn', detail_contains: '250000' },
    { rule_id: 'BANK.STMT.06', severity: 'warn', detail_contains: 'Cheque Return Charges' },
    { rule_id: 'BANK.RBI.01', severity: 'critical', detail_contains: '5.1' },
    { rule_id: 'BANK.RBI.01', severity: 'warn', detail_contains: '4.3' },
  ],
};

const HINDI_STMT = {
  id: 'hindi_stmt', domain: 'banking', dir: 'samples/hindi_stmt', name: 'Hindi statement + KYC bundle',
  documents: [
    {
      filename: 'loan_application_hi.png', type: 'loan_application', language: 'hi-IN', mode: 'basic', pages: 1,
      result: { applicant_name: 'राजेश कुमार वर्मा', pan: 'CDEPV5678K', dob: '1992-07-23', loan_amount: 800000, purpose: 'vehicle', monthly_income: 60000, employer: 'अमर ट्रेडर्स', declared_emis: 0, application_date: '2026-12-18' },
    },
    {
      filename: 'bank_statement_hi.png', type: 'bank_statement', language: 'hi-IN', mode: 'advanced', pages: 1,
      result: {
        account_holder: 'राजेश वर्मा', account_number: '30987654321', bank_name: 'भारतीय स्टेट बैंक',
        period_from: '2026-09-01', period_to: '2026-11-30', opening_balance: 12450, closing_balance: 91200,
        transactions: [
          ['2026-09-03', 'वेतन - अमर ट्रेडर्स', 'credit', 45000, 'salary'],
          ['2026-09-05', 'किराया भुगतान', 'debit', 12000, 'rent'],
          ['2026-09-10', 'बिजली बिल', 'debit', 1850, 'other'],
          ['2026-09-15', 'एटीएम निकासी', 'debit', 5000, 'cash'],
          ['2026-10-03', 'वेतन - अमर ट्रेडर्स', 'credit', 45000, 'salary'],
          ['2026-10-05', 'किराया भुगतान', 'debit', 12000, 'rent'],
          ['2026-10-12', 'स्कूल फीस', 'debit', 3200, 'other'],
          ['2026-10-20', 'एटीएम निकासी', 'debit', 6000, 'cash'],
          ['2026-11-03', 'वेतन - अमर ट्रेडर्स', 'credit', 45000, 'salary'],
          ['2026-11-05', 'किराया भुगतान', 'debit', 12000, 'rent'],
          ['2026-11-18', 'चिकित्सा बिल', 'debit', 4200, 'other'],
        ].map(([date, description, type, amount, category]) => ({ date, description, type, amount, category })),
      },
    },
  ],
  flags: [
    { rule_id: 'BANK.DOC.01', severity: 'critical', detail_contains: 'pan_card' },
    { rule_id: 'BANK.DOC.01', severity: 'critical', detail_contains: 'payslip' },
    { rule_id: 'BANK.DOC.03', severity: 'critical', detail_contains: 'राजेश वर्मा' },
    { rule_id: 'BANK.STMT.05', severity: 'critical', detail_contains: '540000' },
  ],
};

const CLAIM = {
  id: 'claim', domain: 'insurance', dir: 'samples/insurance', name: 'Health insurance claim',
  documents: [
    {
      filename: 'policy_schedule.pdf', type: 'policy_schedule', language: 'en-IN', mode: 'advanced', pages: 2,
      result: {
        policy_number: 'POL-2025-887766', insured_name: 'Aditi Rao', insurer: 'Suraksha Health Insurance Co. Ltd.',
        sum_insured: 500000, premium: 22400, policy_start_date: '2026-10-25', policy_end_date: '2027-10-24', term_years: 1,
        clauses: [
          ['C1', 'coverage', 'In-patient hospitalization', 'In-patient hospitalization expenses are covered up to the sum insured', ''],
          ['C2', 'limit', 'Room rent', 'Room rent is limited to INR 5,000 per day', '5000 per day'],
          ['C3', 'limit', 'ICU charges', 'ICU charges are limited to INR 10,000 per day', '10000 per day'],
          ['C4', 'waiting_period', 'Initial waiting period', '30 days from policy inception; no claim except for accidents', '30 days'],
          ['C5', 'waiting_period', 'Vector-borne diseases', '24 months waiting for vector-borne diseases including dengue and malaria', '24 months'],
          ['C6', 'exclusion', 'Cosmetic surgery', 'Cosmetic or aesthetic treatments are not covered', ''],
          ['C7', 'condition', 'Cashless pre-authorization', 'Cashless admission requires pre-authorization 48 hours before planned admission', ''],
          ['C8', 'limit', 'Ambulance', 'Ambulance charges are limited to INR 2,500 per claim', '2500 per claim'],
        ].map(([clause_id, category, title, text, limit]) => ({ clause_id, category, title, text, limit_amount_or_period: limit })),
      },
    },
    {
      filename: 'claim_form.pdf', type: 'claim_form', language: 'en-IN', mode: 'basic', pages: 1,
      result: { claim_number: 'CLM-99121', policy_number: 'POL-2025-887766', insured_name: 'Aditi Rao', diagnosis: 'Dengue fever', admission_date: '2026-11-10', discharge_date: '2026-11-14', hospital: 'Sunrise Hospital, Pune', claimed_amount: 124500, claim_items: [{ description: 'Hospitalization and treatment charges', amount: 124500 }] },
    },
    {
      filename: 'medical_bill_1.pdf', type: 'medical_bill', language: 'en-IN', mode: 'basic', pages: 1,
      result: {
        hospital: 'Sunrise Hospital, Pune', patient_name: 'Aditi Rao', bill_date: '2026-11-14', bill_number: 'SB-2026-11451',
        items: [
          ['Room rent (General ward)', 4, 4500, 18000],
          ['ICU charges', 1, 9000, 9000],
          ['Laboratory tests', 1, 8200, 8200],
          ['Medicines', 1, 11500, 11500],
          ['Doctor consultation', 4, 1500, 6000],
          ['Ambulance', 1, 3000, 3000],
        ].map(([description, quantity, rate, amount]) => ({ description, quantity, rate, amount })),
        total_amount: 55800, discount: 0, net_payable: 55800,
      },
    },
    {
      filename: 'medical_bill_2.pdf', type: 'medical_bill', language: 'en-IN', mode: 'basic', pages: 1,
      result: {
        hospital: 'Sunrise Hospital, Pune', patient_name: 'Aditi Rao', bill_date: '2026-11-14', bill_number: 'SB-2026-11452',
        items: [
          ['Room rent (General ward)', 4, 4500, 18000],
          ['ICU charges', 1, 9000, 9000],
          ['Laboratory tests', 1, 8200, 8200],
          ['Medicines', 1, 11500, 11500],
          ['Doctor consultation', 4, 1500, 6000],
          ['Ambulance', 1, 3000, 3000],
        ].map(([description, quantity, rate, amount]) => ({ description, quantity, rate, amount })),
        total_amount: 55800, discount: 0, net_payable: 55800,
      },
    },
  ],
  flags: [
    { rule_id: 'INS.CLM.02', severity: 'critical', detail_contains: 'SB-2026-11451' },
    { rule_id: 'INS.CLM.02', severity: 'critical', detail_contains: 'SB-2026-11452' },
    { rule_id: 'INS.CLM.04', severity: 'critical', detail_contains: 'SB-2026-11451' },
    { rule_id: 'INS.CLM.03', severity: 'warn', detail_contains: '124500' },
    { rule_id: 'INS.CLM.07', severity: 'critical', detail_contains: '30 days' },
    { rule_id: 'INS.CLM.07', severity: 'critical', detail_contains: '24 months' },
    { rule_id: 'INS.CLM.09', severity: 'warn', detail_contains: 'ambulance' },
    { rule_id: 'INS.CLM.10', severity: 'warn', detail_contains: 'SB-2026-11451 Laboratory tests' },
    { rule_id: 'INS.CLM.10', severity: 'warn', detail_contains: 'SB-2026-11451 Medicines' },
    { rule_id: 'INS.CLM.10', severity: 'warn', detail_contains: 'SB-2026-11451 Ambulance' },
    { rule_id: 'INS.CLM.10', severity: 'warn', detail_contains: 'SB-2026-11452 Laboratory tests' },
    { rule_id: 'INS.CLM.10', severity: 'warn', detail_contains: 'SB-2026-11452 Medicines' },
    { rule_id: 'INS.CLM.10', severity: 'warn', detail_contains: 'SB-2026-11452 Ambulance' },
  ],
};

const CONTRACT = {
  id: 'contract', domain: 'legal', dir: 'samples/legal_contract', name: 'Contract review + case file',
  documents: [
    {
      filename: 'service_agreement.pdf', type: 'contract', language: 'en-IN', mode: 'advanced', pages: 4,
      result: {
        contract_title: 'Master Services Agreement', party_a: 'FinEdge Services Private Limited', party_b: 'CloudHost India LLP',
        effective_date: '2026-01-15', term_months: 24, renewal_date: '2028-01-15',
        governing_law: 'Laws of India; courts of Mumbai',
        payment_terms: 'Annual fee of ₹12,50,000 payable quarterly in advance, net 45',
        clauses: [
          ['1', 'obligation', 'Scope of services', 'Party B shall provide hosted infrastructure and support services as per Annexure A', 'low'],
          ['2', 'payment', 'Fees and payment', 'Party A shall pay ₹12,00,000 per annum, quarterly in advance', 'low'],
          ['3', 'liability', 'Limitation of liability', "Party B's total aggregate liability shall not exceed ₹1,00,000", 'high'],
          ['4', 'indemnity', 'Indemnity', 'Party B shall indemnify Party A for all third-party claims; Party A bears no corresponding obligation', 'high'],
          ['5', 'renewal', 'Automatic renewal', 'This Agreement renews automatically for successive 12-month terms unless either party gives notice at least 30 days before expiry', 'high'],
          ['6', 'termination', 'Termination', 'Either party may terminate on 60 days written notice', 'low'],
          ['7', 'governing_law', 'Governing law and jurisdiction', 'Governed by the laws of India; courts of Mumbai have exclusive jurisdiction', 'low'],
        ].map(([clause_no, type, title, text, risk_level]) => ({ clause_no, type, title, text, risk_level })),
      },
    },
    {
      filename: 'court_order.pdf', type: 'court_order', language: 'en-IN', mode: 'advanced', pages: 2,
      result: {
        case_number: 'C.S. No. 2145 of 2026', court: 'High Court of Judicature at Bombay', judge: "Hon'ble Justice R. N. Deshpande", order_date: '2026-11-30',
        parties: [{ name: 'CloudHost India LLP', role: 'Plaintiff' }, { name: 'FinEdge Services Private Limited', role: 'Defendant' }],
        orders: ['Interim injunction restraining the Defendant from terminating services pending arbitration', 'Parties directed to attempt mediation within 45 days'],
        status: 'pending', next_hearing_date: '2027-01-15',
      },
    },
  ],
  flags: [
    { rule_id: 'LEG.CON.01', severity: 'warn', detail_contains: 'confidentiality' },
    { rule_id: 'LEG.CON.02', severity: 'critical', detail_contains: 'Limitation of liability' },
    { rule_id: 'LEG.CON.02', severity: 'critical', detail_contains: 'Indemnity' },
    { rule_id: 'LEG.CON.02', severity: 'critical', detail_contains: 'Automatic renewal' },
    { rule_id: 'LEG.CON.05', severity: 'warn', detail_contains: '1200000' },
  ],
};

const HINDI_NOTICE = {
  id: 'hindi_notice', domain: 'legal', dir: 'samples/hindi_notice', name: 'Hindi legal notice + explanation',
  documents: [
    {
      filename: 'legal_notice_hi.png', type: 'legal_notice', language: 'hi-IN', mode: 'basic', pages: 1,
      result: {
        sender: 'आशा फाइनेंस प्राइवेट लिमिटेड', recipient: 'राजेश कुमार वर्मा', notice_date: '2026-12-10',
        subject: 'ऋण चुकौती की मांग',
        demands: ['₹2,50,000 की बकाया राशि का भुगतान', '15 दिनों के भीतर भुगतान न करने पर विधिक कार्रवाई की जाएगी'],
        deadline: '2026-12-25', amount_demanded: 250000,
      },
    },
    {
      filename: 'court_order.pdf', type: 'court_order', language: 'en-IN', mode: 'advanced', pages: 2,
      result: {
        case_number: 'Arbitration Case No. 118 of 2026', court: 'Arbitral Tribunal, Bhopal', judge: 'Sole Arbitrator Shri M. K. Joshi', order_date: '2026-12-05',
        parties: [{ name: 'Asha Finance Private Limited', role: 'Claimant' }, { name: 'Rajesh Kumar Verma', role: 'Respondent' }],
        orders: ['Respondent directed to file reply within 30 days', 'Interim stay on recovery proceedings until the next hearing'],
        status: 'pending', next_hearing_date: '2027-01-05',
      },
    },
  ],
  flags: [
    { rule_id: 'LEG.NOT.01', severity: 'critical', detail_contains: '2026-12-25' },
    { rule_id: 'LEG.ORD.01', severity: 'info', detail_contains: '2027-01-05' },
  ],
};

const SCENARIOS = [LOAN, HINDI_STMT, CLAIM, CONTRACT, HINDI_NOTICE];

// ---------- page assignment for multi-page documents ----------

function pageOf(doc) {
  const fn = doc.filename;
  return (path) => {
    if (fn === 'bank_statement.pdf') {
      if (path === 'closing_balance' || path === 'period_to') return 2;
      if (/^transactions\[(\d+)\]/.test(path)) return Number(path.match(/^transactions\[(\d+)\]/)[1]) < 14 ? 1 : 2;
      return 1;
    }
    if (fn === 'policy_schedule.pdf') {
      if (/^clauses\[(\d+)\]/.test(path)) return Number(path.match(/^clauses\[(\d+)\]/)[1]) < 4 ? 1 : 2;
      return 1;
    }
    if (fn === 'service_agreement.pdf') {
      const m = path.match(/^clauses\[(\d+)\]/);
      if (m) {
        const i = Number(m[1]);
        if (i <= 1) return 1;
        if (i <= 3) return 2;
        if (i <= 5) return 3;
        return 4;
      }
      return 1;
    }
    if (fn === 'court_order.pdf') {
      if (path.startsWith('orders[') || path === 'status' || path === 'next_hearing_date') return 2;
      return 1;
    }
    return 1;
  };
}

// ---------- sidecar + golden builders ----------

function flattenAnnotations(doc) {
  const ann = {};
  const pOf = pageOf(doc);
  const walk = (obj, prefix) => {
    if (Array.isArray(obj)) {
      obj.forEach((v, i) => walk(v, `${prefix}[${i}]`));
    } else if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) walk(v, prefix ? `${prefix}.${k}` : k);
    } else {
      ann[prefix] = {
        confidence: 0.97,
        sources: [{ page_num: pOf(prefix), document_id: 'd1', filename: doc.filename, bbox_norm: bboxFor(prefix) }],
      };
    }
  };
  walk(doc.result, '');
  return ann;
}

function parseFixture(doc) {
  const lines = [];
  const r = doc.result;
  if (doc.type === 'court_order') {
    lines.push(`# Court Order — ${r.case_number}`);
    lines.push(`${r.court} · ${r.judge} · ${r.order_date}`);
    for (const p of r.parties) lines.push(`${p.role}: ${p.name}`);
    for (const o of r.orders) lines.push(`Order: ${o}`);
    lines.push(`Status: ${r.status} · Next hearing: ${r.next_hearing_date}`);
  } else if (doc.type === 'legal_notice') {
    lines.push(`# Legal Notice — ${r.subject}`);
    lines.push(`From: ${r.sender} · To: ${r.recipient} · Date: ${r.notice_date}`);
    for (const d of r.demands) lines.push(`Demand: ${d}`);
    lines.push(`Deadline: ${r.deadline} · Amount: ${r.amount_demanded}`);
  } else {
    return undefined;
  }
  return {
    markdown: lines.join('\n'),
    pages: [{ page: 1, blocks: [{ type: 'text', text: lines.join('\n') }] }],
    job_id: `mock_${doc.scenarioId}_${doc.filename}_parse`,
  };
}

function buildExtract(doc) {
  return {
    result: doc.result,
    annotations: flattenAnnotations(doc),
    source_map: { d1: { filename: doc.filename } },
    documents: [{ id: 'd1', filename: doc.filename }],
    usage: { pages_total: doc.pages, pages_processed: doc.pages, pages_succeeded: doc.pages, pages_failed: 0 },
    job_id: `mock_${doc.scenarioId}_${doc.filename}_extract`,
  };
}

function buildSidecar(scenario) {
  const documents = {};
  for (const doc of scenario.documents) {
    doc.scenarioId = scenario.id;
    const entry = {
      type: doc.type,
      language: doc.language,
      mode: doc.mode,
      pages: doc.pages,
      sha256: doc.sha256,
      classify: { type: doc.type, confidence: 0.99, reasoning: `Mock classification: ${doc.type}`, job_id: `mock_${scenario.id}_${doc.filename}_classify` },
      extract: buildExtract(doc),
      split: { segments: [{ start: 1, end: doc.pages, type: doc.type }], job_id: `mock_${scenario.id}_${doc.filename}_split` },
    };
    const p = parseFixture(doc);
    if (p) entry.parse = p;
    documents[doc.filename] = entry;
  }
  return { intake_date: '2026-12-24', documents };
}

function flattenValues(obj, prefix = '', out = {}) {
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => flattenValues(v, `${prefix}[${i}]`, out));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) flattenValues(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out[prefix] = obj;
  }
  return out;
}

function buildGolden(scenario) {
  const expected_fields = {};
  for (const doc of scenario.documents) {
    expected_fields[doc.filename] = flattenValues(doc.result);
  }
  return {
    intake_date: '2026-12-24',
    expected_fields,
    expected_flags: scenario.flags,
  };
}

// ---------- PDF layouts (English docs; Helvetica/ASCII only) ----------

const money = (n) => 'INR ' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const noR = (s) => String(s).replace(/₹/g, 'INR ');

function fieldTexts(title, fields, startY = 100) {
  const texts = [{ t: title, x: 50, y: 45, size: 20 }];
  let y = startY;
  for (const [label, value] of fields) {
    texts.push({ t: `${label}: ${value}`, x: 50, y, size: 11 });
    y += 24;
  }
  return texts;
}

function tablePage(title, header, rows, opts = {}) {
  const texts = [];
  let y = opts.startY || 60;
  if (title) { texts.push({ t: title, x: 50, y, size: opts.titleSize || 16 }); y += 30; }
  if (header) { texts.push({ t: header, x: 50, y, size: 10 }); y += 18; }
  for (const row of rows) {
    texts.push({ t: row, x: 50, y, size: 10 });
    y += 18;
  }
  return texts;
}

function pdfLayout(doc) {
  const r = doc.result;
  switch (doc.type) {
    case 'loan_application':
      return [{ texts: fieldTexts('LOAN APPLICATION FORM', [
        ['Applicant Name', r.applicant_name], ['PAN', r.pan], ['Date of Birth', r.dob], ['Loan Amount', money(r.loan_amount)],
        ['Purpose', r.purpose], ['Monthly Income', money(r.monthly_income)], ['Employer', r.employer],
        ['Declared EMIs', money(r.declared_emis)], ['Application Date', r.application_date],
      ]) }];
    case 'pan_card':
      return [{ texts: fieldTexts('PERMANENT ACCOUNT NUMBER', [
        ['PAN', r.pan], ['Name', r.name], ['Father Name', r.father_name], ['Date of Birth', r.dob],
      ]) }];
    case 'bank_statement': {
      const pages = [];
      const head = fieldTexts('BANK STATEMENT', [
        ['Account Holder', r.account_holder], ['Account Number', r.account_number], ['Bank', r.bank_name],
        ['Period', `${r.period_from} to ${r.period_to}`], ['Opening Balance', money(r.opening_balance)],
      ], 100);
      pages.push({ texts: head });
      const hdr = 'Date        Description                         Type    Amount';
      const p1 = tablePage(null, hdr, r.transactions.slice(0, 14).map(txRow), { startY: 230 });
      pages[0].texts.push(...p1);
      pages.push({ texts: tablePage('BANK STATEMENT (continued)', hdr, r.transactions.slice(14).map(txRow), { startY: 60 }) });
      pages[1].texts.push({ t: `Closing Balance: ${money(r.closing_balance)}`, x: 50, y: 620, size: 12 });
      return pages;
    }
    case 'payslip':
      return [{ texts: fieldTexts('SALARY SLIP', [
        ['Employee', r.employee_name], ['Employer', r.employer], ['Month', r.month], ['Gross Pay', money(r.gross_pay)],
        ['Deductions', money(r.deductions_total)], ['Net Pay', money(r.net_pay)],
      ]) }];
    case 'sanction_letter':
      return [{ texts: fieldTexts('SANCTION LETTER', [
        ['Sanctioned Amount', money(r.sanctioned_amount)], ['Interest Rate', `${r.interest_rate}% p.a.`], ['Tenure', `${r.tenure_months} months`],
        ['EMI', money(r.emi)], ['Sanction Date', r.sanction_date], ['Loan Type', r.loan_type],
        ...r.conditions.map((c, i) => [`Condition ${i + 1}`, c]),
      ]) }];
    case 'rbi_circular': {
      const texts = fieldTexts('RESERVE BANK OF INDIA — CIRCULAR', [
        ['Circular No', r.circular_no], ['Issue Date', r.issue_date], ['Subject', r.subject],
      ], 100);
      texts.push({ t: 'Clauses:', x: 50, y: 200, size: 12 });
      let y = 230;
      for (const c of r.clauses) {
        texts.push({ t: `${c.clause_no} ${c.title}: ${c.requirement}`, x: 50, y, size: 10 });
        y += 22;
      }
      return [{ texts }];
    }
    case 'policy_schedule': {
      const pages = [];
      pages.push({ texts: fieldTexts('POLICY SCHEDULE', [
        ['Policy Number', r.policy_number], ['Insured', r.insured_name], ['Insurer', r.insurer], ['Sum Insured', money(r.sum_insured)],
        ['Premium', money(r.premium)], ['Start', r.policy_start_date], ['End', r.policy_end_date], ['Term', `${r.term_years} year`],
      ], 100) });
      pages[0].texts.push({ t: 'Clauses:', x: 50, y: 320, size: 12 });
      let y = 350;
      for (const c of r.clauses.slice(0, 4)) {
        pages[0].texts.push({ t: `${c.clause_id} [${c.category}] ${c.title} — ${c.text} (${c.limit_amount_or_period || 'n/a'})`, x: 50, y, size: 10 });
        y += 26;
      }
      pages.push({ texts: tablePage('POLICY SCHEDULE (continued)', null, r.clauses.slice(4).map((c) => `${c.clause_id} [${c.category}] ${c.title} — ${c.text} (${c.limit_amount_or_period || 'n/a'})`), { startY: 60 }) });
      return pages;
    }
    case 'claim_form':
      return [{ texts: fieldTexts('CLAIM FORM', [
        ['Claim Number', r.claim_number], ['Policy Number', r.policy_number], ['Insured', r.insured_name], ['Diagnosis', r.diagnosis],
        ['Admission', r.admission_date], ['Discharge', r.discharge_date], ['Hospital', r.hospital], ['Claimed Amount', money(r.claimed_amount)],
        ...r.claim_items.map((c, i) => [`Item ${i + 1}`, `${c.description} — ${money(c.amount)}`]),
      ]) }];
    case 'medical_bill': {
      const texts = fieldTexts('MEDICAL BILL', [
        ['Hospital', r.hospital], ['Patient', r.patient_name], ['Bill Date', r.bill_date], ['Bill Number', r.bill_number],
      ], 100);
      texts.push({ t: 'Item                    Qty    Rate        Amount', x: 50, y: 220, size: 10 });
      let y = 242;
      for (const it of r.items) {
        texts.push({ t: `${it.description}   ${it.quantity}   ${it.rate}   ${it.amount}`, x: 50, y, size: 10 });
        y += 20;
      }
      texts.push({ t: `Total: ${money(r.total_amount)}   Discount: ${money(r.discount)}   Net Payable: ${money(r.net_payable)}`, x: 50, y: y + 8, size: 11 });
      return [{ texts }];
    }
    case 'contract': {
      const pages = [];
      pages.push({ texts: fieldTexts('MASTER SERVICES AGREEMENT', [
        ['Title', r.contract_title], ['Party A', r.party_a], ['Party B', r.party_b], ['Effective Date', r.effective_date],
        ['Term', `${r.term_months} months`], ['Renewal Date', r.renewal_date], ['Governing Law', r.governing_law], ['Payment Terms', noR(r.payment_terms)],
      ], 100) });
      const groups = [[0, 1], [2, 3], [4, 5], [6]];
      groups.forEach((g, gi) => {
        const cls = g.map((i) => r.clauses[i]).filter(Boolean);
        const lines = cls.map((c) => `${c.clause_no} [${c.type}] ${c.title}: ${noR(c.text)} (risk: ${c.risk_level})`);
        if (gi === 0) {
          pages[0].texts.push({ t: 'Clauses:', x: 50, y: 320, size: 12 });
          let y = 350;
          for (const l of lines) { pages[0].texts.push({ t: l, x: 50, y, size: 10 }); y += 30; }
        } else {
          pages.push({ texts: tablePage('MASTER SERVICES AGREEMENT (continued)', null, lines, { startY: 60 }) });
        }
      });
      return pages;
    }
    case 'court_order': {
      const p1 = fieldTexts('COURT ORDER', [
        ['Case Number', r.case_number], ['Court', r.court], ['Judge', r.judge], ['Order Date', r.order_date],
        ...r.parties.map((p, i) => [`Party ${i + 1}`, `${p.name} (${p.role})`]),
      ], 100);
      const p2 = tablePage('COURT ORDER (directions)', null, [
        ...r.orders.map((o, i) => `Direction ${i + 1}: ${o}`),
        `Status: ${r.status}`,
        `Next Hearing: ${r.next_hearing_date}`,
      ], { startY: 60 });
      return [{ texts: p1 }, { texts: p2 }];
    }
    default:
      return [{ texts: fieldTexts(doc.type.toUpperCase(), Object.entries(r).map(([k, v]) => [k, String(v)])) }];
  }
}

function txRow(t) {
  const amt = t.amount.toLocaleString('en-IN');
  return `${t.date}  ${t.description.padEnd(32, ' ')}  ${t.type.padEnd(6, ' ')}  ${amt}`;
}

// ---------- main ----------

mkdirSync(SAMPLES_DIR, { recursive: true });
for (const scenario of SCENARIOS) {
  const dir = join(ROOT_DIR, scenario.dir);
  mkdirSync(dir, { recursive: true });
  for (const doc of scenario.documents) {
    const outPath = join(dir, doc.filename);
    if (doc.filename.endsWith('.pdf')) {
      writePdf(outPath, pdfLayout(doc), { title: doc.filename });
    } else if (doc.filename.endsWith('.png')) {
      if (!existsSync(outPath)) throw new Error(`Missing Hindi PNG (run render-hindi.ps1 first): ${outPath}`);
    }
    doc.sha256 = sha256FileBuf(readFileSync(outPath));
  }
  writeFileSync(join(dir, 'sidecar.json'), JSON.stringify(buildSidecar(scenario), null, 2), 'utf8');
  writeFileSync(join(dir, 'golden.json'), JSON.stringify(buildGolden(scenario), null, 2), 'utf8');
  console.log(`scenario ${scenario.id}: ${scenario.documents.length} docs → ${dir}`);
}

const index = {
  scenarios: [
    { id: 'loan', domain: 'banking', dir: 'samples/banking', name: 'Loan file — underwriting review' },
    { id: 'hindi_stmt', domain: 'banking', dir: 'samples/hindi_stmt', name: 'Hindi statement + KYC bundle' },
    { id: 'claim', domain: 'insurance', dir: 'samples/insurance', name: 'Health insurance claim' },
    { id: 'contract', domain: 'legal', dir: 'samples/legal_contract', name: 'Contract review + case file' },
    { id: 'hindi_notice', domain: 'legal', dir: 'samples/hindi_notice', name: 'Hindi legal notice + explanation' },
  ],
};
writeFileSync(join(SAMPLES_DIR, 'index.json'), JSON.stringify(index, null, 2), 'utf8');
console.log('index.json written');
