# Extraction Schemas — tuning Sarvam Document AI for regulated work (normative)

Sarvam Vision does not expose weight-level fine-tuning through the Document AI API.
Pramaan therefore **tunes Document AI the way the API is designed to be tuned**:
per-document-type typed JSON schemas, plain-language `instructions`, explicit
`language` codes, and `mode` selection (basic vs advanced) — driven by a golden-set
measurement loop (`eval/harness.mjs`). The implementing agent transcribes the 12
schemas below **verbatim** into `src/schemas.mjs` as `SCHEMAS[<key>] = { schema,
instructions, mode, language }`. Do not rename fields; golden data, rules and
reports depend on the exact names.

## 1. Tuning parameters

| Parameter | Where | How Pramaan tunes it |
| --- | --- | --- |
| `schema` | Extract job | The 12 typed schemas below |
| `instructions` | Extract job | Shared + type-specific strings in §4 (each ≤ 8000 chars) |
| `language` | Every job | Always explicit per document (`en-IN`/`hi-IN`); never the `indic` default |
| `mode` | Extract job | `basic` for forms/IDs/bills; `advanced` for context-heavy multi-page types |
| `output_format` | Extract job | `json` always |
| `model` | Extract job | `sarvam-vision-v1` (explicit) |

## 2. Schema design rules (all schemas obey these)

1. Root `"type": "object"` with non-empty `properties`.
2. Every field has a `description` stating meaning + format.
3. Dates are strings `YYYY-MM-DD`; money is `number` in INR without separators.
4. Enumerations use `enum`. IDs are strings (never numeric) to preserve leading zeros.
5. Line items are `array` of `object`; every array has `items` with column descriptions.
6. Fields that may be absent stay in the schema (Sarvam returns `null` + confidence 0
   → evidence `status:"missing"`). Absence is information; never delete the field.
7. Max nesting ≤ 12; schema size ≪ 1 MiB.

## 3. The 12 schemas (complete)

### 3.1 `loan_application` — mode `basic`, language per document
```json
{ "type": "object", "properties": {
  "applicant_name":  { "type": "string", "description": "Full name of the loan applicant as written" },
  "pan":             { "type": "string", "description": "10-character PAN of the applicant, exact string" },
  "dob":             { "type": "string", "description": "Date of birth, YYYY-MM-DD" },
  "loan_amount":     { "type": "number", "description": "Loan amount requested, in INR, no commas" },
  "purpose":         { "type": "string", "enum": ["home_purchase", "vehicle", "personal", "business", "education", "other"], "description": "Purpose of the loan" },
  "monthly_income":  { "type": "number", "description": "Declared gross monthly income in INR" },
  "employer":        { "type": "string", "description": "Employer name as written" },
  "declared_emis":   { "type": "number", "description": "Total existing monthly EMI obligations declared, in INR; 0 if none" },
  "application_date":{ "type": "string", "description": "Date of application, YYYY-MM-DD" }
} }
```

### 3.2 `pan_card` — mode `basic`
```json
{ "type": "object", "properties": {
  "pan":         { "type": "string", "description": "10-character PAN, exact string" },
  "name":        { "type": "string", "description": "Name printed on the card" },
  "father_name": { "type": "string", "description": "Father's name printed on the card" },
  "dob":         { "type": "string", "description": "Date of birth, YYYY-MM-DD" }
} }
```

### 3.3 `bank_statement` — mode `advanced`
```json
{ "type": "object", "properties": {
  "account_holder":  { "type": "string", "description": "Account holder name as printed" },
  "account_number":  { "type": "string", "description": "Bank account number, exact string" },
  "bank_name":       { "type": "string", "description": "Name of the bank" },
  "period_from":     { "type": "string", "description": "Statement start date, YYYY-MM-DD" },
  "period_to":       { "type": "string", "description": "Statement end date, YYYY-MM-DD" },
  "opening_balance": { "type": "number", "description": "Opening balance in INR, no commas" },
  "closing_balance": { "type": "number", "description": "Closing balance in INR, no commas" },
  "transactions": { "type": "array", "description": "One entry per transaction row",
    "items": { "type": "object", "properties": {
      "date":        { "type": "string", "description": "Transaction date, YYYY-MM-DD" },
      "description": { "type": "string", "description": "Narration as printed; keep Devanagari text as-is for Hindi statements" },
      "type":        { "type": "string", "enum": ["credit", "debit"], "description": "Direction of money movement" },
      "amount":      { "type": "number", "description": "Transaction amount in INR, no commas" },
      "category":    { "type": "string", "enum": ["salary", "rent", "emi", "transfer", "cash", "fee", "interest", "refund", "other"], "description": "Best-guess category from the narration" }
    } } }
} }
```

### 3.4 `payslip` — mode `basic`
```json
{ "type": "object", "properties": {
  "employee_name":    { "type": "string", "description": "Employee name as printed" },
  "employer":         { "type": "string", "description": "Employer name as printed" },
  "month":            { "type": "string", "description": "Salary month, YYYY-MM" },
  "gross_pay":        { "type": "number", "description": "Gross pay in INR" },
  "deductions_total": { "type": "number", "description": "Total deductions in INR" },
  "net_pay":          { "type": "number", "description": "Net pay in INR" }
} }
```

### 3.5 `rbi_circular` — mode `advanced`
```json
{ "type": "object", "properties": {
  "circular_no": { "type": "string", "description": "Circular reference number, exact string" },
  "issue_date":  { "type": "string", "description": "Issue date, YYYY-MM-DD" },
  "subject":     { "type": "string", "description": "Subject line of the circular" },
  "clauses": { "type": "array", "description": "One entry per numbered clause",
    "items": { "type": "object", "properties": {
      "clause_no":   { "type": "string", "description": "Clause number as printed, e.g. 3.1" },
      "title":       { "type": "string", "description": "Short title of the clause" },
      "requirement": { "type": "string", "description": "The normative requirement stated by the clause, close paraphrase" }
    } } }
} }
```

### 3.6 `sanction_letter` — mode `basic`
```json
{ "type": "object", "properties": {
  "sanctioned_amount": { "type": "number", "description": "Sanctioned loan amount in INR" },
  "interest_rate":     { "type": "number", "description": "Interest rate in percent per annum, e.g. 8.65" },
  "tenure_months":     { "type": "number", "description": "Loan tenure in months" },
  "emi":               { "type": "number", "description": "Equated monthly instalment in INR" },
  "sanction_date":     { "type": "string", "description": "Sanction date, YYYY-MM-DD" },
  "loan_type":         { "type": "string", "description": "Type of loan, e.g. Home Loan" },
  "conditions": { "type": "array", "description": "One entry per condition of sanction",
    "items": { "type": "string", "description": "Condition text" } }
} }
```

### 3.7 `policy_schedule` — mode `advanced`
```json
{ "type": "object", "properties": {
  "policy_number":     { "type": "string", "description": "Policy number, exact string" },
  "insured_name":      { "type": "string", "description": "Name of the insured person" },
  "insurer":           { "type": "string", "description": "Name of the insurance company" },
  "sum_insured":       { "type": "number", "description": "Total sum insured in INR" },
  "premium":           { "type": "number", "description": "Annual premium in INR" },
  "policy_start_date": { "type": "string", "description": "Policy start date, YYYY-MM-DD" },
  "policy_end_date":   { "type": "string", "description": "Policy end date, YYYY-MM-DD" },
  "term_years":        { "type": "number", "description": "Policy term in years" },
  "clauses": { "type": "array", "description": "One entry per clause in the schedule and wording",
    "items": { "type": "object", "properties": {
      "clause_id":   { "type": "string", "description": "Clause number or code as printed, e.g. C1" },
      "category":    { "type": "string", "enum": ["coverage", "limit", "waiting_period", "exclusion", "condition"], "description": "Clause category" },
      "title":       { "type": "string", "description": "Short clause title" },
      "text":        { "type": "string", "description": "Clause text, close paraphrase" },
      "limit_amount_or_period": { "type": "string", "description": "Numeric limit or period, e.g. '5000 per day' or '30 days'; empty string if none" }
    } } }
} }
```

### 3.8 `claim_form` — mode `basic`
```json
{ "type": "object", "properties": {
  "claim_number":    { "type": "string", "description": "Claim number, exact string" },
  "policy_number":   { "type": "string", "description": "Policy number on the form, exact string" },
  "insured_name":    { "type": "string", "description": "Name of the insured person" },
  "diagnosis":       { "type": "string", "description": "Diagnosis stated on the form" },
  "admission_date":  { "type": "string", "description": "Date of admission, YYYY-MM-DD" },
  "discharge_date":  { "type": "string", "description": "Date of discharge, YYYY-MM-DD" },
  "hospital":        { "type": "string", "description": "Hospital name and city" },
  "claimed_amount":  { "type": "number", "description": "Total amount claimed in INR" },
  "claim_items": { "type": "array", "description": "One entry per claimed item",
    "items": { "type": "object", "properties": {
      "description": { "type": "string", "description": "Description of the claimed item" },
      "amount":      { "type": "number", "description": "Amount claimed for this item in INR" }
    } } }
} }
```

### 3.9 `medical_bill` — mode `basic`
```json
{ "type": "object", "properties": {
  "hospital":     { "type": "string", "description": "Hospital name and city" },
  "patient_name": { "type": "string", "description": "Patient name as printed" },
  "bill_date":    { "type": "string", "description": "Bill date, YYYY-MM-DD" },
  "bill_number":  { "type": "string", "description": "Bill number, exact string" },
  "items": { "type": "array", "description": "One entry per itemized row",
    "items": { "type": "object", "properties": {
      "description": { "type": "string", "description": "Item description" },
      "quantity":    { "type": "number", "description": "Quantity" },
      "rate":        { "type": "number", "description": "Rate per unit in INR" },
      "amount":      { "type": "number", "description": "Row amount in INR" }
    } } },
  "total_amount": { "type": "number", "description": "Printed total amount in INR" },
  "discount":     { "type": "number", "description": "Discount in INR; 0 if none" },
  "net_payable":  { "type": "number", "description": "Net payable in INR" }
} }
```

### 3.10 `contract` — mode `advanced`
```json
{ "type": "object", "properties": {
  "contract_title": { "type": "string", "description": "Title of the agreement" },
  "party_a":        { "type": "string", "description": "First party name as written" },
  "party_b":        { "type": "string", "description": "Second party name as written" },
  "effective_date": { "type": "string", "description": "Effective date, YYYY-MM-DD" },
  "term_months":    { "type": "number", "description": "Contract term in months" },
  "renewal_date":   { "type": "string", "description": "Renewal or expiry date, YYYY-MM-DD" },
  "governing_law":  { "type": "string", "description": "Governing law and jurisdiction clause text, close paraphrase" },
  "payment_terms":  { "type": "string", "description": "Payment terms text, close paraphrase, keeping amounts" },
  "clauses": { "type": "array", "description": "One entry per numbered clause",
    "items": { "type": "object", "properties": {
      "clause_no":  { "type": "string", "description": "Clause number as printed" },
      "type":       { "type": "string", "enum": ["obligation", "liability", "indemnity", "termination", "governing_law", "confidentiality", "payment", "renewal", "other"], "description": "Clause type" },
      "title":      { "type": "string", "description": "Short clause title" },
      "text":       { "type": "string", "description": "Clause text, close paraphrase, keeping amounts and dates" },
      "risk_level": { "type": "string", "enum": ["low", "medium", "high"], "description": "high if the clause limits a party's rights, allows unilateral termination, caps liability, auto-renews or is one-sided; low if administrative; medium otherwise" }
    } } }
} }
```

### 3.11 `legal_notice` — mode `basic`, language `hi-IN` or `en-IN`
```json
{ "type": "object", "properties": {
  "sender":         { "type": "string", "description": "Sender name and address as printed; keep Devanagari as-is" },
  "recipient":      { "type": "string", "description": "Recipient name as printed; keep Devanagari as-is" },
  "notice_date":    { "type": "string", "description": "Notice date, YYYY-MM-DD" },
  "subject":        { "type": "string", "description": "Subject line; keep Devanagari as-is" },
  "demands": { "type": "array", "description": "One entry per demand made in the notice",
    "items": { "type": "string", "description": "Demand text; keep Devanagari as-is" } },
  "deadline":       { "type": "string", "description": "Deadline stated for compliance, YYYY-MM-DD" },
  "amount_demanded":{ "type": "number", "description": "Total amount demanded in INR; 0 if none" }
} }
```

### 3.12 `court_order` — mode `advanced`
```json
{ "type": "object", "properties": {
  "case_number": { "type": "string", "description": "Case number, exact string" },
  "court":       { "type": "string", "description": "Court or tribunal name" },
  "judge":       { "type": "string", "description": "Judge or arbitrator name as printed" },
  "order_date":  { "type": "string", "description": "Order date, YYYY-MM-DD" },
  "parties": { "type": "array", "description": "One entry per party",
    "items": { "type": "object", "properties": {
      "name": { "type": "string", "description": "Party name" },
      "role": { "type": "string", "description": "Role, e.g. Plaintiff, Defendant, Claimant, Respondent" }
    } } },
  "orders": { "type": "array", "description": "One entry per direction in the order",
    "items": { "type": "string", "description": "Direction text, close paraphrase" } },
  "status":           { "type": "string", "description": "Case status, e.g. pending, disposed, closed" },
  "next_hearing_date":{ "type": "string", "description": "Next hearing date, YYYY-MM-DD; null if none" }
} }
```

## 4. Instructions strings (sent with every Extract job)

**Shared (all types):**
> "Extract only values present in the document. Return null for absent fields — do
> not guess. Dates as YYYY-MM-DD. Amounts as numbers in INR without commas or
> currency symbols. Keep IDs as exact strings. Preserve Devanagari text as-is when
> the document is in Hindi."

Set language to en-IN by default and override from each file before submission. Join the shared text and the matching addition with one space. Unlisted types use only shared text. Use English enum codes in either language. Preserve the original source separately from normalized output.

**Type-specific:**
- `bank_statement`: "One transaction per row. Use 'credit' when money is added to the account, 'debit' when removed. Ignore running-balance columns. Keep the narration text exactly as printed."
- `policy_schedule`: "Classify each clause into one of the five categories. For limits and waiting periods, put the numeric amount or period in limit_amount_or_period (e.g. '5000 per day', '30 days')."
- `contract`: "Assign each clause one type from the enum. Set risk_level per the description. Keep amounts and dates inside clause text."
- `legal_notice`: "The notice may be in Hindi. Extract the deadline as YYYY-MM-DD even if written in words or as dd/mm/yyyy. Amounts in INR."
- `rbi_circular`: "One entry per numbered clause; keep the requirement text a close paraphrase of the normative statement."
- `court_order`: "Extract every direction in the 'orders' array. status is the procedural status of the case."

## 5. The tuning loop (measure → adjust → re-measure)

1. `tools/gen-samples.mjs` writes documents + `sidecar.json` + `golden.json` (values
   fixed in `docs/SAMPLE_DOCUMENTS.md`).
2. `eval/harness.mjs` runs the pipeline and compares extracted fields to golden:
   per-field precision/recall/F1, citation coverage, review-routing recall,
   calibration table → `reports/eval-report.md`.
3. Schema changes (new field, better description, mode switch) must be justified by
   an eval delta and recorded in `docs/DECISIONS.md` (new entry, not an edit of an
   old decision).
4. Explicit live eval (`npm run eval -- --live --max-inr=44` with `SARVAM_API_KEY`) additionally prints per-field confidence
   distributions from live runs to validate the review thresholds.

## 6. Accuracy targets

| Family | Mock (by construction) | Real mode target |
| --- | --- | --- |
| Forms & IDs (loan_application, pan_card, claim_form, payslip, sanction_letter) | 1.00 F1 | ≥ 0.95 F1 |
| Statements & bills (bank_statement, medical_bill) | 1.00 F1 | ≥ 0.90 F1 |
| Long legal/policy text (contract, policy_schedule, rbi_circular, court_order, legal_notice) | 1.00 F1 | ≥ 0.85 F1 |
