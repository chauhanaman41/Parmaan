# Sample Documents — exact content, golden values, expected flags

This document is the **single source of truth for all sample data**. The generator
(`tools/gen-samples.mjs`) must produce documents whose extracted content equals the
values below; `sidecar.json` holds the mock extraction payloads (which equal these
values); `golden.json` holds the expected fields + expected flags. Numbers were
chosen so that arithmetic rules reconcile exactly — do not "fix" them.

Fixed intake date for all scenarios: **2026-12-24** (time-sensitive rules use it).

## §1 Scenario overview

| id | Domain | Language | Documents | Challenge outputs exercised |
| --- | --- | --- | --- | --- |
| `loan` | banking | English | loan_application, pan_card, bank_statement (2p), payslip, sanction_letter, rbi_circular | underwriting checklist, KYC verification, statement analysis, RBI compliance |
| `hindi_stmt` | banking | Hindi | loan_application_hi, bank_statement_hi | Hindi extraction, KYC mismatch alert, income verification |
| `claim` | insurance | English | policy_schedule (2p), claim_form, medical_bill_1, medical_bill_2 | claims intake, claim validation, policy-vs-claim matching, fraud flags |
| `contract` | legal | English | service_agreement (4p), court_order | contract review + clause extraction, case-file summarisation |
| `hindi_notice` | legal | Hindi | legal_notice_hi, court_order | multilingual notice explanation, case-file summarisation |

## §2 Scenario `loan` (banking, English)

### 2.1 loan_application.pdf — type `loan_application`, mode basic, en-IN
| field | value |
| --- | --- |
| applicant_name | `Ramesh Kumar Sharma` |
| pan | `ABCPS1234F` |
| dob | `1988-04-12` |
| loan_amount | `1800000` |
| purpose | `home_purchase` |
| monthly_income | `95000` |
| employer | `TechNova Solutions Pvt Ltd` |
| declared_emis | `12500` |
| application_date | `2026-12-15` |

### 2.2 pan_card.pdf — type `pan_card`, mode basic, en-IN
| field | value |
| --- | --- |
| pan | `ABCPS1234F` |
| name | `Ramesh Kumar Sharma` |
| father_name | `Suresh Sharma` |
| dob | `1988-04-12` |

### 2.3 bank_statement.pdf — type `bank_statement`, mode **advanced**, en-IN, 2 pages
| field | value |
| --- | --- |
| account_holder | `Ramesh Kumar Sharma` |
| account_number | `50100234567890` |
| bank_name | `HDFC Bank` |
| period_from | `2026-06-01` |
| period_to | `2026-11-30` |
| opening_balance | `84320.5` |
| closing_balance | `646980.5` |

Transactions (28 rows; order as listed):

| date | description | type | amount | category |
| --- | --- | --- | --- | --- |
| 2026-06-02 | Salary Credit - TechNova Solutions | credit | 95000 | salary |
| 2026-06-05 | HDFC Home Loan EMI | debit | 12500 | emi |
| 2026-06-06 | Rent Transfer - Sunshine Residency | debit | 18000 | rent |
| 2026-06-15 | UPI - Grocery Mart | debit | 4200 | other |
| 2026-06-25 | Cash Withdrawal ATM | debit | 10000 | cash |
| 2026-07-02 | Salary Credit - TechNova Solutions | credit | 95000 | salary |
| 2026-07-05 | HDFC Home Loan EMI | debit | 12500 | emi |
| 2026-07-06 | Rent Transfer - Sunshine Residency | debit | 18000 | rent |
| 2026-07-22 | Cheque Return Charges | debit | 590 | fee |
| 2026-07-28 | UPI - Electricity Bill | debit | 2450 | other |
| 2026-08-02 | Salary Credit - TechNova Solutions | credit | 95000 | salary |
| 2026-08-05 | HDFC Home Loan EMI | debit | 12500 | emi |
| 2026-08-06 | Rent Transfer - Sunshine Residency | debit | 18000 | rent |
| 2026-08-15 | NEFT - Suresh Sharma (Gift) | credit | 250000 | transfer |
| 2026-08-20 | Cash Withdrawal ATM | debit | 15000 | cash |
| 2026-09-02 | Salary Credit - TechNova Solutions | credit | 95000 | salary |
| 2026-09-05 | HDFC Home Loan EMI | debit | 12500 | emi |
| 2026-09-06 | Rent Transfer - Sunshine Residency | debit | 18000 | rent |
| 2026-09-18 | UPI - School Fees | debit | 8500 | other |
| 2026-10-02 | Salary Credit - TechNova Solutions | credit | 95000 | salary |
| 2026-10-05 | HDFC Home Loan EMI | debit | 12500 | emi |
| 2026-10-06 | Rent Transfer - Sunshine Residency | debit | 18000 | rent |
| 2026-10-15 | Mutual Fund SIP | debit | 10000 | other |
| 2026-10-25 | Cash Withdrawal ATM | debit | 8000 | cash |
| 2026-11-02 | Salary Credit - TechNova Solutions | credit | 95000 | salary |
| 2026-11-05 | HDFC Home Loan EMI | debit | 12500 | emi |
| 2026-11-06 | Rent Transfer - Sunshine Residency | debit | 18000 | rent |
| 2026-11-20 | UPI - Credit Card Bill | debit | 15600 | other |

Check sums: credits 8,20,000; debits 2,57,340; `84320.5 + 820000 − 257340 = 646980.5` ✓.

### 2.4 payslip.pdf — type `payslip`, mode basic, en-IN
| field | value |
| --- | --- |
| employee_name | `Ramesh Kumar Sharma` |
| employer | `TechNova Solutions Pvt Ltd` |
| month | `2026-10` |
| gross_pay | `125000` |
| deductions_total | `30000` |
| net_pay | `95000` |

### 2.5 sanction_letter.pdf — type `sanction_letter`, mode basic, en-IN
| field | value |
| --- | --- |
| sanctioned_amount | `1800000` |
| interest_rate | `8.65` |
| tenure_months | `240` |
| emi | `15740` |
| sanction_date | `2026-11-28` |
| loan_type | `Home Loan` |
| conditions | `["Property title verification", "Disbursement linked to construction stage", "Insurance assignment to the bank"]` |

### 2.6 rbi_circular.pdf — type `rbi_circular`, mode advanced, en-IN
| field | value |
| --- | --- |
| circular_no | `RBI/2026-27/45 DOR.KYC` |
| issue_date | `2026-09-30` |
| subject | `Know Your Customer (KYC) norms — verification of documents in loan files` |
| clauses | see table |

| clause_no | title | requirement |
| --- | --- | --- |
| 3.1 | PAN verification | PAN shall be obtained and verified for all loan applicants |
| 3.2 | Name consistency | The name of the applicant shall be consistent across identity and address documents |
| 3.3 | Statement freshness | Bank statements submitted shall not be older than 90 days as on the date of application |
| 4.1 | Income proof | Income declared shall be supported by salary slips or equivalent income proof |
| 4.2 | Existing obligations | Existing loan obligations shall be declared and verified against account statements |
| 5.1 | Aadhaar | Aadhaar shall be obtained for customer due diligence |
| 4.3 | PEP declaration | A self-declaration on political exposure shall be obtained from the applicant |

RBI mapping expected verdicts (built by the clause→checker map in `src/rules.mjs`):
3.1 **pass** · 3.2 **pass** · 3.3 **pass** · 4.1 **pass** · 4.2 **pass** ·
5.1 **fail** (no Aadhaar in file) · 4.3 **needs_review** (no PEP declaration evidence).

### 2.7 Expected flags — `loan`

| rule_id | severity | detail contains |
| --- | --- | --- |
| BANK.DOC.01 | critical | `aadhaar` (required for home_loan, missing) |
| BANK.STMT.04 | warn | `250000` (gift, large non-salary credit ≥ 2× median) |
| BANK.STMT.06 | warn | `Cheque Return Charges` |
| BANK.RBI.01 | critical | clause `5.1` verdict fail |
| BANK.RBI.01 | warn | clause `4.3` verdict needs_review |

Report must contain answer types: 95 (KPI), 1 (checklist), 3 (KYC matrix),
5 (sparkline table), 18 (tornado), 62 (sankey), 34 (debit mix), 1 (RBI compliance table).

## §3 Scenario `hindi_stmt` (banking, Hindi)

### 3.1 loan_application_hi.png — type `loan_application`, mode basic, hi-IN
| field | value |
| --- | --- |
| applicant_name | `राजेश कुमार वर्मा` |
| pan | `CDEPV5678K` |
| dob | `1992-07-23` |
| loan_amount | `800000` |
| purpose | `vehicle` |
| monthly_income | `60000` |
| employer | `अमर ट्रेडर्स` |
| declared_emis | `0` |
| application_date | `2026-12-18` |

### 3.2 bank_statement_hi.png — type `bank_statement`, mode advanced, hi-IN, 1 page
| field | value |
| --- | --- |
| account_holder | `राजेश वर्मा` |
| account_number | `30987654321` |
| bank_name | `भारतीय स्टेट बैंक` |
| period_from | `2026-09-01` |
| period_to | `2026-11-30` |
| opening_balance | `12450` |
| closing_balance | `91200` |

Transactions (11 rows):

| date | description | type | amount | category |
| --- | --- | --- | --- | --- |
| 2026-09-03 | वेतन - अमर ट्रेडर्स | credit | 45000 | salary |
| 2026-09-05 | किराया भुगतान | debit | 12000 | rent |
| 2026-09-10 | बिजली बिल | debit | 1850 | other |
| 2026-09-15 | एटीएम निकासी | debit | 5000 | cash |
| 2026-10-03 | वेतन - अमर ट्रेडर्स | credit | 45000 | salary |
| 2026-10-05 | किराया भुगतान | debit | 12000 | rent |
| 2026-10-12 | स्कूल फीस | debit | 3200 | other |
| 2026-10-20 | एटीएम निकासी | debit | 6000 | cash |
| 2026-11-03 | वेतन - अमर ट्रेडर्स | credit | 45000 | salary |
| 2026-11-05 | किराया भुगतान | debit | 12000 | rent |
| 2026-11-18 | चिकित्सा बिल | debit | 4200 | other |

Check sums: credits 1,35,000; debits 56,250; `12450 + 135000 − 56250 = 91200` ✓.

### 3.3 Expected flags — `hindi_stmt`

| rule_id | severity | detail contains |
| --- | --- | --- |
| BANK.DOC.01 | critical | `pan_card` (required for vehicle loan, missing) |
| BANK.DOC.01 | critical | `payslip` (required for vehicle loan, missing) |
| BANK.DOC.03 | critical | name mismatch `राजेश कुमार वर्मा` vs `राजेश वर्मा` |
| BANK.STMT.05 | critical | annualized salary 5,40,000 < 0.8 × declared 7,20,000 |

Report must include the Hindi narrative for the statement analysis (LLM `narrative`
task, mock template emits Hindi text citing evidence ids).

## §4 Scenario `claim` (insurance, English)

### 4.1 policy_schedule.pdf — type `policy_schedule`, mode **advanced**, en-IN, 2 pages
| field | value |
| --- | --- |
| policy_number | `POL-2025-887766` |
| insured_name | `Aditi Rao` |
| insurer | `Suraksha Health Insurance Co. Ltd.` |
| sum_insured | `500000` |
| premium | `22400` |
| policy_start_date | `2026-10-25` |
| policy_end_date | `2027-10-24` |
| term_years | `1` |

Clauses:

| clause_id | category | title | text | limit_amount_or_period |
| --- | --- | --- | --- | --- |
| C1 | coverage | In-patient hospitalization | In-patient hospitalization expenses are covered up to the sum insured | `""` |
| C2 | limit | Room rent | Room rent is limited to ₹5,000 per day | `5000 per day` |
| C3 | limit | ICU charges | ICU charges are limited to ₹10,000 per day | `10000 per day` |
| C4 | waiting_period | Initial waiting period | 30 days from policy inception; no claim except for accidents | `30 days` |
| C5 | waiting_period | Vector-borne diseases | 24 months waiting for vector-borne diseases including dengue and malaria | `24 months` |
| C6 | exclusion | Cosmetic surgery | Cosmetic or aesthetic treatments are not covered | `""` |
| C7 | condition | Cashless pre-authorization | Cashless admission requires pre-authorization 48 hours before planned admission | `""` |
| C8 | limit | Ambulance | Ambulance charges are limited to ₹2,500 per claim | `2500 per claim` |

### 4.2 claim_form.pdf — type `claim_form`, mode basic, en-IN
| field | value |
| --- | --- |
| claim_number | `CLM-99121` |
| policy_number | `POL-2025-887766` |
| insured_name | `Aditi Rao` |
| diagnosis | `Dengue fever` |
| admission_date | `2026-11-10` |
| discharge_date | `2026-11-14` |
| hospital | `Sunrise Hospital, Pune` |
| claimed_amount | `124500` |
| claim_items | `[{"description":"Hospitalization and treatment charges","amount":124500}]` |

### 4.3 medical_bill_1.pdf — type `medical_bill`, mode basic, en-IN
hospital `Sunrise Hospital, Pune` · patient_name `Aditi Rao` · bill_date `2026-11-14` ·
bill_number `SB-2026-11451`

| description | quantity | rate | amount |
| --- | --- | --- | --- |
| Room rent (General ward) | 4 | 4500 | 18000 |
| ICU charges | 1 | 9000 | 9000 |
| Laboratory tests | 1 | 8200 | 8200 |
| Medicines | 1 | 11500 | 11500 |
| Doctor consultation | 4 | 1500 | 6000 |
| Ambulance | 1 | 3000 | 3000 |

`total_amount = 55800` (**deliberately ≠ Σ items = 55700** → arithmetic flag),
`discount = 0`, `net_payable = 55800`.

### 4.4 medical_bill_2.pdf — type `medical_bill`, mode basic, en-IN
An **exact duplicate** of bill 1 (same hospital, same items, same amounts, same
bill_date `2026-11-14`) but bill_number `SB-2026-11452`, `total_amount = 55800`,
`discount = 0`, `net_payable = 55800`.

### 4.5 Expected flags — `claim`

| rule_id | severity | detail contains |
| --- | --- | --- |
| INS.CLM.02 | critical | bill `SB-2026-11451` total 55800 ≠ Σ items 55700 |
| INS.CLM.02 | critical | bill `SB-2026-11452` total 55800 ≠ Σ items 55700 |
| INS.CLM.04 | critical | duplicate bills `SB-2026-11451` / `SB-2026-11452` |
| INS.CLM.03 | warn | bills total 111600 ≠ claimed 124500 |
| INS.CLM.07 | critical | initial waiting period 30 days (admission 16 days after inception) |
| INS.CLM.07 | critical | vector-borne 24-month waiting (diagnosis dengue) |
| INS.CLM.09 | warn | ambulance 3000 > sub-limit 2500 |
| INS.CLM.10 | warn | SB-2026-11451 Laboratory tests 8200 > 3000 |
| INS.CLM.10 | warn | SB-2026-11451 Medicines 11500 > 3000 |
| INS.CLM.10 | warn | SB-2026-11451 Ambulance 3000 > 2400 |
| INS.CLM.10 | warn | SB-2026-11452 Laboratory tests 8200 > 3000 |
| INS.CLM.10 | warn | SB-2026-11452 Medicines 11500 > 3000 |
| INS.CLM.10 | warn | SB-2026-11452 Ambulance 3000 > 2400 |

Report must contain: 1 (claims intake), 39 (waterfall bill→payable), 3
(policy-vs-claim matrix with verdict per item), 1 (flag list), plus the fraud/mismatch
section citing both bills.

## §5 Scenario `contract` (legal, English)

### 5.1 service_agreement.pdf — type `contract`, mode **advanced**, en-IN, 4 pages
| field | value |
| --- | --- |
| contract_title | `Master Services Agreement` |
| party_a | `FinEdge Services Private Limited` |
| party_b | `CloudHost India LLP` |
| effective_date | `2026-01-15` |
| term_months | `24` |
| renewal_date | `2028-01-15` |
| governing_law | `Laws of India; courts of Mumbai` |
| payment_terms | `Annual fee of ₹12,50,000 payable quarterly in advance, net 45` |

Clauses:

| clause_no | type | title | text | risk_level |
| --- | --- | --- | --- | --- |
| 1 | obligation | Scope of services | Party B shall provide hosted infrastructure and support services as per Annexure A | low |
| 2 | payment | Fees and payment | Party A shall pay ₹12,00,000 per annum, quarterly in advance | low |
| 3 | liability | Limitation of liability | Party B's total aggregate liability shall not exceed ₹1,00,000 | high |
| 4 | indemnity | Indemnity | Party B shall indemnify Party A for all third-party claims; Party A bears no corresponding obligation | high |
| 5 | renewal | Automatic renewal | This Agreement renews automatically for successive 12-month terms unless either party gives notice at least 30 days before expiry | high |
| 6 | termination | Termination | Either party may terminate on 60 days written notice | low |
| 7 | governing_law | Governing law and jurisdiction | Governed by the laws of India; courts of Mumbai have exclusive jurisdiction | low |

Note: **no confidentiality clause** (→ missing-clause flag). Clause 2 amount
₹12,00,000 deliberately differs from `payment_terms` ₹12,50,000 (→ amount flag).

### 5.2 court_order.pdf — type `court_order`, mode advanced, en-IN, 2 pages
| field | value |
| --- | --- |
| case_number | `C.S. No. 2145 of 2026` |
| court | `High Court of Judicature at Bombay` |
| judge | `Hon'ble Justice R. N. Deshpande` |
| order_date | `2026-11-30` |
| parties | `[{"name":"CloudHost India LLP","role":"Plaintiff"},{"name":"FinEdge Services Private Limited","role":"Defendant"}]` |
| orders | `["Interim injunction restraining the Defendant from terminating services pending arbitration", "Parties directed to attempt mediation within 45 days"]` |
| status | `pending` |
| next_hearing_date | `2027-01-15` |

### 5.3 Expected flags — `contract`

| rule_id | severity | detail contains |
| --- | --- | --- |
| LEG.CON.01 | warn | missing clause type `confidentiality` |
| LEG.CON.02 | critical | clause 3 `Limitation of liability` |
| LEG.CON.02 | critical | clause 4 one-sided `Indemnity` |
| LEG.CON.02 | critical | clause 5 `Automatic renewal` |
| LEG.CON.05 | warn | payment clause 1200000 ≠ payment_terms 1250000 |

Report must contain: 1 (clause table), 100 (risk quadrant), 1 (case-file summary),
88 (case timeline), flag list.

## §6 Scenario `hindi_notice` (legal, Hindi)

### 6.1 legal_notice_hi.png — type `legal_notice`, mode basic, hi-IN
| field | value |
| --- | --- |
| sender | `आशा फाइनेंस प्राइवेट लिमिटेड` |
| recipient | `राजेश कुमार वर्मा` |
| notice_date | `2026-12-10` |
| subject | `ऋण चुकौती की मांग` |
| demands | `["₹2,50,000 की बकाया राशि का भुगतान", "15 दिनों के भीतर भुगतान न करने पर विधिक कार्रवाई की जाएगी"]` |
| deadline | `2026-12-25` |
| amount_demanded | `250000` |

### 6.2 court_order.pdf — type `court_order`, mode advanced, en-IN, 2 pages
| field | value |
| --- | --- |
| case_number | `Arbitration Case No. 118 of 2026` |
| court | `Arbitral Tribunal, Bhopal` |
| judge | `Sole Arbitrator Shri M. K. Joshi` |
| order_date | `2026-12-05` |
| parties | `[{"name":"Asha Finance Private Limited","role":"Claimant"},{"name":"Rajesh Kumar Verma","role":"Respondent"}]` |
| orders | `["Respondent directed to file reply within 30 days", "Interim stay on recovery proceedings until the next hearing"]` |
| status | `pending` |
| next_hearing_date | `2027-01-05` |

### 6.3 Expected flags — `hindi_notice`

| rule_id | severity | detail contains |
| --- | --- | --- |
| LEG.NOT.01 | critical | deadline `2026-12-25` within 7 days of intake |
| LEG.ORD.01 | info | next hearing `2027-01-05` within 14 days of intake |

Report must contain: the plain-language Hindi explanation of the notice (LLM
`notice_explain`; mock template emits Devanagari text citing the notice evidence),
1 (case-file summary), 88 (timeline).

## §7 `sidecar.json` format (mock provider payload)

One file per scenario dir. Structure:

```json
{
  "intake_date": "2026-12-24",
  "documents": {
    "<filename>": {
      "type": "bank_statement",
      "language": "en-IN",
      "mode": "advanced",
      "pages": 2,
      "classify": { "type": "bank_statement", "confidence": 0.99, "reasoning": "…" },
      "extract": {
        "result": { …schema-shaped values… },
        "annotations": {
          "closing_balance": { "confidence": 0.97, "sources": [{ "page_num": 2, "document_id": "d1", "filename": "bank_statement.pdf", "bbox_norm": [0.10, 0.20, 0.30, 0.24] }] },
          "transactions[3].amount": { "confidence": 0.97, "sources": [ … ] }
        },
        "usage": { "pages_total": 2, "pages_processed": 2, "pages_succeeded": 2, "pages_failed": 0 },
        "job_id": "mock_<scenario>_<filename>"
      }
    }
  }
}
```

Rules for the mock payload:
- Use extract.source_map keyed by d1 with the filename as metadata. Populate Parse, Split and Translate fixture responses separately from extract. For translation use fixed bilingual field labels and translated explanations while preserving identifiers and original values. No live output is implied.
- `annotations` is a **flat map keyed by JSON path** (`"transactions[3].amount"`).
  Every leaf of `result` must have an annotation. Confidences: 0.97 for every present leaf; any field intentionally "missing" is null in
  `result` with annotation `{confidence: 0, sources: []}`.
- The **real** Sarvam provider must normalize the API's mirrored `annotations` into
  the same flat path map (recursive walk of result+annotations together), so the
  pipeline sees one shape from both providers.

## §8 `golden.json` format (eval expectations)

```json
{
  "intake_date": "2026-12-24",
  "expected_fields": {
    "bank_statement.pdf": { "closing_balance": 646980.5, "transactions[3].amount": 4200, "…": "…" }
  },
  "expected_flags": [
    { "rule_id": "BANK.DOC.01", "detail_contains": "aadhaar" },
    { "rule_id": "BANK.STMT.04", "detail_contains": "250000" }
  ]
}
```

- `expected_fields` covers every scalar leaf including every indexed array leaf exactly once.
- `expected_flags` includes severity and detail_contains as specified in §10. The example above abbreviates both lists.

## §9 Degrade knobs (routing tests)

The mock provider accepts an optional `degrade` map passed by the caller (eval
harness / tests), e.g. `{ "bank_statement.pdf": { "closing_balance": 0.4,
"transactions[3].amount": 0.5 } }` — it overrides those annotations' confidence
values only. The harness runs each scenario twice: normal, and with
`{ "<key doc>": { "<one required field>": 0.4 } }`, then asserts the degraded
field has at least one citing answer, all such answers are `review_required` and its QC flag appears in the review queue (recall 100%).
The chosen degraded field per scenario: `loan` → `bank_statement.pdf` `closing_balance`;
`hindi_stmt` → `bank_statement_hi.png` `closing_balance`; `claim` →
`claim_form.pdf` `claimed_amount`; `contract` → `service_agreement.pdf`
`renewal_date`; `hindi_notice` → `legal_notice_hi.png` `deadline`.

## §10 Acceptance matrix

The flags tables give the complete multiset. The answer lists below give required type ids in order, excluding UI-only flags and cost panels. Every case ends in review_needed.

| Scenario | Pages | Flags | Open blockers | Ordered answers |
| --- | ---: | ---: | ---: | --- |
| loan | 7 | 5 | 3 | 95, 1, 3, 5, 18, 62, 34, 1 |
| hindi_stmt | 2 | 4 | 4 | 95, 1, 3, 5, 18, 62, 34, 23 |
| claim | 5 | 13 | 6 | 1, 39, 3, 1, 11 |
| contract | 6 | 5 | 3 | 1, 100, 1, 88 |
| hindi_notice | 3 | 2 | 1 | 1, 1, 88 |

Type 23 shows monthly salary, 11 compares bill totals, 100 plots clause number against ordinal risk (1 low, 2 medium, 3 high). Include renewal_date in the contract table and closing_balance in both statement tables. The first notice table carries the Hindi explanation. The claim waterfall sums submitted totals less discounts, with a duplicate warning and no approval inference. Banking Sankey uses opening plus credits into a common account node, then categorized debits and closing balance out.

For each golden flag store severity and one literal discriminator from the table (missing key, clause number/title, date, value or bill number). For inflation use the bill number plus item description as a single substring. Match distinct flags one-to-one, ignoring case, numeric grouping commas and display formatting. Generate expectations independently from these tables, never from rule output.

Unspecified documents have one page. Split multi-page statement after row 13, policy after C4 and contract clauses into groups 1–2, 3–4, 5–6, 7. Court orders put directions and hearing on page 2. Render English PDFs with WinAnsi Helvetica, print INR for ₹ and normalize it back in monetary prose for scoring. Use the exact printed text and layout rectangles for spans and top-left normalized boxes. Include sha256 per document, classify confidence 0.99, extract.source_map keyed by d1, extract.documents with id d1 and filename, job ids scoped by scenario and operation, and ordered Parse blocks from rendered text. Single-document Split returns one inclusive segment. Resolve mock uploads by hash only, reject unknown bytes. Use the first SHA-256 byte modulo 201 plus 200 ms per mock document operation, run independent files concurrently. No random degradation.
