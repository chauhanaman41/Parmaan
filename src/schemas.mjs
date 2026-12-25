// 12 typed Sarvam Extract schemas + instructions (transcribed verbatim from
// docs/EXTRACTION_SCHEMAS.md §3–4). Field names are normative — golden data,
// rules and reports depend on them.
export const SHARED_INSTRUCTIONS =
  'Extract only values present in the document. Return null for absent fields — do not guess. ' +
  'Dates as YYYY-MM-DD. Amounts as numbers in INR without commas or currency symbols. ' +
  'Keep IDs as exact strings. Preserve Devanagari text as-is when the document is in Hindi.';

const TYPE_INSTRUCTIONS = {
  bank_statement: "One transaction per row. Use 'credit' when money is added to the account, 'debit' when removed. Ignore running-balance columns. Keep the narration text exactly as printed.",
  policy_schedule: "Classify each clause into one of the five categories. For limits and waiting periods, put the numeric amount or period in limit_amount_or_period (e.g. '5000 per day', '30 days').",
  contract: 'Assign each clause one type from the enum. Set risk_level per the description. Keep amounts and dates inside clause text.',
  legal_notice: 'The notice may be in Hindi. Extract the deadline as YYYY-MM-DD even if written in words or as dd/mm/yyyy. Amounts in INR.',
  rbi_circular: 'One entry per numbered clause; keep the requirement text a close paraphrase of the normative statement.',
  court_order: "Extract every direction in the 'orders' array. status is the procedural status of the case.",
};

function instructionsFor(type) {
  return TYPE_INSTRUCTIONS[type] ? `${SHARED_INSTRUCTIONS} ${TYPE_INSTRUCTIONS[type]}` : SHARED_INSTRUCTIONS;
}

export const SCHEMAS = {
  loan_application: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('loan_application'),
    schema: { type: 'object', properties: {
      applicant_name: { type: 'string', description: 'Full name of the loan applicant as written' },
      pan: { type: 'string', description: '10-character PAN of the applicant, exact string' },
      dob: { type: 'string', description: 'Date of birth, YYYY-MM-DD' },
      loan_amount: { type: 'number', description: 'Loan amount requested, in INR, no commas' },
      purpose: { type: 'string', enum: ['home_purchase', 'vehicle', 'personal', 'business', 'education', 'other'], description: 'Purpose of the loan' },
      monthly_income: { type: 'number', description: 'Declared gross monthly income in INR' },
      employer: { type: 'string', description: 'Employer name as written' },
      declared_emis: { type: 'number', description: 'Total existing monthly EMI obligations declared, in INR; 0 if none' },
      application_date: { type: 'string', description: 'Date of application, YYYY-MM-DD' },
    } },
  },
  pan_card: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('pan_card'),
    schema: { type: 'object', properties: {
      pan: { type: 'string', description: '10-character PAN, exact string' },
      name: { type: 'string', description: 'Name printed on the card' },
      father_name: { type: 'string', description: "Father's name printed on the card" },
      dob: { type: 'string', description: 'Date of birth, YYYY-MM-DD' },
    } },
  },
  bank_statement: {
    mode: 'advanced',
    language: 'en-IN',
    instructions: instructionsFor('bank_statement'),
    schema: { type: 'object', properties: {
      account_holder: { type: 'string', description: 'Account holder name as printed' },
      account_number: { type: 'string', description: 'Bank account number, exact string' },
      bank_name: { type: 'string', description: 'Name of the bank' },
      period_from: { type: 'string', description: 'Statement start date, YYYY-MM-DD' },
      period_to: { type: 'string', description: 'Statement end date, YYYY-MM-DD' },
      opening_balance: { type: 'number', description: 'Opening balance in INR, no commas' },
      closing_balance: { type: 'number', description: 'Closing balance in INR, no commas' },
      transactions: { type: 'array', description: 'One entry per transaction row',
        items: { type: 'object', properties: {
          date: { type: 'string', description: 'Transaction date, YYYY-MM-DD' },
          description: { type: 'string', description: 'Narration as printed; keep Devanagari text as-is for Hindi statements' },
          type: { type: 'string', enum: ['credit', 'debit'], description: 'Direction of money movement' },
          amount: { type: 'number', description: 'Transaction amount in INR, no commas' },
          category: { type: 'string', enum: ['salary', 'rent', 'emi', 'transfer', 'cash', 'fee', 'interest', 'refund', 'other'], description: 'Best-guess category from the narration' },
        } } },
    } },
  },
  payslip: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('payslip'),
    schema: { type: 'object', properties: {
      employee_name: { type: 'string', description: 'Employee name as printed' },
      employer: { type: 'string', description: 'Employer name as printed' },
      month: { type: 'string', description: 'Salary month, YYYY-MM' },
      gross_pay: { type: 'number', description: 'Gross pay in INR' },
      deductions_total: { type: 'number', description: 'Total deductions in INR' },
      net_pay: { type: 'number', description: 'Net pay in INR' },
    } },
  },
  rbi_circular: {
    mode: 'advanced',
    language: 'en-IN',
    instructions: instructionsFor('rbi_circular'),
    schema: { type: 'object', properties: {
      circular_no: { type: 'string', description: 'Circular reference number, exact string' },
      issue_date: { type: 'string', description: 'Issue date, YYYY-MM-DD' },
      subject: { type: 'string', description: 'Subject line of the circular' },
      clauses: { type: 'array', description: 'One entry per numbered clause',
        items: { type: 'object', properties: {
          clause_no: { type: 'string', description: 'Clause number as printed, e.g. 3.1' },
          title: { type: 'string', description: 'Short title of the clause' },
          requirement: { type: 'string', description: 'The normative requirement stated by the clause, close paraphrase' },
        } } },
    } },
  },
  sanction_letter: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('sanction_letter'),
    schema: { type: 'object', properties: {
      sanctioned_amount: { type: 'number', description: 'Sanctioned loan amount in INR' },
      interest_rate: { type: 'number', description: 'Interest rate in percent per annum, e.g. 8.65' },
      tenure_months: { type: 'number', description: 'Loan tenure in months' },
      emi: { type: 'number', description: 'Equated monthly instalment in INR' },
      sanction_date: { type: 'string', description: 'Sanction date, YYYY-MM-DD' },
      loan_type: { type: 'string', description: 'Type of loan, e.g. Home Loan' },
      conditions: { type: 'array', description: 'One entry per condition of sanction',
        items: { type: 'string', description: 'Condition text' } },
    } },
  },
  policy_schedule: {
    mode: 'advanced',
    language: 'en-IN',
    instructions: instructionsFor('policy_schedule'),
    schema: { type: 'object', properties: {
      policy_number: { type: 'string', description: 'Policy number, exact string' },
      insured_name: { type: 'string', description: 'Name of the insured person' },
      insurer: { type: 'string', description: 'Name of the insurance company' },
      sum_insured: { type: 'number', description: 'Total sum insured in INR' },
      premium: { type: 'number', description: 'Annual premium in INR' },
      policy_start_date: { type: 'string', description: 'Policy start date, YYYY-MM-DD' },
      policy_end_date: { type: 'string', description: 'Policy end date, YYYY-MM-DD' },
      term_years: { type: 'number', description: 'Policy term in years' },
      clauses: { type: 'array', description: 'One entry per clause in the schedule and wording',
        items: { type: 'object', properties: {
          clause_id: { type: 'string', description: 'Clause number or code as printed, e.g. C1' },
          category: { type: 'string', enum: ['coverage', 'limit', 'waiting_period', 'exclusion', 'condition'], description: 'Clause category' },
          title: { type: 'string', description: 'Short clause title' },
          text: { type: 'string', description: 'Clause text, close paraphrase' },
          limit_amount_or_period: { type: 'string', description: "Numeric limit or period, e.g. '5000 per day' or '30 days'; empty string if none" },
        } } },
    } },
  },
  claim_form: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('claim_form'),
    schema: { type: 'object', properties: {
      claim_number: { type: 'string', description: 'Claim number, exact string' },
      policy_number: { type: 'string', description: 'Policy number on the form, exact string' },
      insured_name: { type: 'string', description: 'Name of the insured person' },
      diagnosis: { type: 'string', description: 'Diagnosis stated on the form' },
      admission_date: { type: 'string', description: 'Date of admission, YYYY-MM-DD' },
      discharge_date: { type: 'string', description: 'Date of discharge, YYYY-MM-DD' },
      hospital: { type: 'string', description: 'Hospital name and city' },
      claimed_amount: { type: 'number', description: 'Total amount claimed in INR' },
      claim_items: { type: 'array', description: 'One entry per claimed item',
        items: { type: 'object', properties: {
          description: { type: 'string', description: 'Description of the claimed item' },
          amount: { type: 'number', description: 'Amount claimed for this item in INR' },
        } } },
    } },
  },
  medical_bill: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('medical_bill'),
    schema: { type: 'object', properties: {
      hospital: { type: 'string', description: 'Hospital name and city' },
      patient_name: { type: 'string', description: 'Patient name as printed' },
      bill_date: { type: 'string', description: 'Bill date, YYYY-MM-DD' },
      bill_number: { type: 'string', description: 'Bill number, exact string' },
      items: { type: 'array', description: 'One entry per itemized row',
        items: { type: 'object', properties: {
          description: { type: 'string', description: 'Item description' },
          quantity: { type: 'number', description: 'Quantity' },
          rate: { type: 'number', description: 'Rate per unit in INR' },
          amount: { type: 'number', description: 'Row amount in INR' },
        } } },
      total_amount: { type: 'number', description: 'Printed total amount in INR' },
      discount: { type: 'number', description: 'Discount in INR; 0 if none' },
      net_payable: { type: 'number', description: 'Net payable in INR' },
    } },
  },
  contract: {
    mode: 'advanced',
    language: 'en-IN',
    instructions: instructionsFor('contract'),
    schema: { type: 'object', properties: {
      contract_title: { type: 'string', description: 'Title of the agreement' },
      party_a: { type: 'string', description: 'First party name as written' },
      party_b: { type: 'string', description: 'Second party name as written' },
      effective_date: { type: 'string', description: 'Effective date, YYYY-MM-DD' },
      term_months: { type: 'number', description: 'Contract term in months' },
      renewal_date: { type: 'string', description: 'Renewal or expiry date, YYYY-MM-DD' },
      governing_law: { type: 'string', description: 'Governing law and jurisdiction clause text, close paraphrase' },
      payment_terms: { type: 'string', description: 'Payment terms text, close paraphrase, keeping amounts' },
      clauses: { type: 'array', description: 'One entry per numbered clause',
        items: { type: 'object', properties: {
          clause_no: { type: 'string', description: 'Clause number as printed' },
          type: { type: 'string', enum: ['obligation', 'liability', 'indemnity', 'termination', 'governing_law', 'confidentiality', 'payment', 'renewal', 'other'], description: 'Clause type' },
          title: { type: 'string', description: 'Short clause title' },
          text: { type: 'string', description: 'Clause text, close paraphrase, keeping amounts and dates' },
          risk_level: { type: 'string', enum: ['low', 'medium', 'high'], description: "high if the clause limits a party's rights, allows unilateral termination, caps liability, auto-renews or is one-sided; low if administrative; medium otherwise" },
        } } },
    } },
  },
  legal_notice: {
    mode: 'basic',
    language: 'en-IN',
    instructions: instructionsFor('legal_notice'),
    schema: { type: 'object', properties: {
      sender: { type: 'string', description: 'Sender name and address as printed; keep Devanagari as-is' },
      recipient: { type: 'string', description: 'Recipient name as printed; keep Devanagari as-is' },
      notice_date: { type: 'string', description: 'Notice date, YYYY-MM-DD' },
      subject: { type: 'string', description: 'Subject line; keep Devanagari as-is' },
      demands: { type: 'array', description: 'One entry per demand made in the notice',
        items: { type: 'string', description: 'Demand text; keep Devanagari as-is' } },
      deadline: { type: 'string', description: 'Deadline stated for compliance, YYYY-MM-DD' },
      amount_demanded: { type: 'number', description: 'Total amount demanded in INR; 0 if none' },
    } },
  },
  court_order: {
    mode: 'advanced',
    language: 'en-IN',
    instructions: instructionsFor('court_order'),
    schema: { type: 'object', properties: {
      case_number: { type: 'string', description: 'Case number, exact string' },
      court: { type: 'string', description: 'Court or tribunal name' },
      judge: { type: 'string', description: 'Judge or arbitrator name as printed' },
      order_date: { type: 'string', description: 'Order date, YYYY-MM-DD' },
      parties: { type: 'array', description: 'One entry per party',
        items: { type: 'object', properties: {
          name: { type: 'string', description: 'Party name' },
          role: { type: 'string', description: 'Role, e.g. Plaintiff, Defendant, Claimant, Respondent' },
        } } },
      orders: { type: 'array', description: 'One entry per direction in the order',
        items: { type: 'string', description: 'Direction text, close paraphrase' } },
      status: { type: 'string', description: 'Case status, e.g. pending, disposed, closed' },
      next_hearing_date: { type: 'string', description: 'Next hearing date, YYYY-MM-DD; null if none' },
    } },
  },
};

export function schemaFor(type) {
  return SCHEMAS[type] || null;
}

export const SCHEMA_KEYS = Object.keys(SCHEMAS);
