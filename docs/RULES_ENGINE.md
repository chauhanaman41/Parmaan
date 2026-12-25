# Rules Engine — deterministic checks over evidence (normative)

The rule engine is the part a regulator can read. Every rule is a pure, deterministic
function over evidence records; every flag cites the evidence ids, the rule id and
the values compared. **No LLM is involved in rule execution.** The implementing agent
builds `src/rules.mjs` exactly from this catalog. Time-sensitive rules use the case
**intake date** (DECISIONS §T3).

## 1. Flag contract

```json
{
  "id": "flag_…", "case_id": "case_…", "subject": "doc_statement", "rule_id": "BANK.STMT.01",
  "severity": "critical | warn | info",
  "title": "Statement balances reconcile",
  "detail": "Closing ₹95,400 ≠ opening ₹12,000 + credits ₹1,03,500 − debits ₹18,200 (diff ₹−1,900)",
  "evidence_ids": ["ev_a", "ev_b"],
  "status": "open", "review_required": true,
  "resolved_by": null, "resolved_at": null,
  "resolution_note": null, "corrected_value": null
}
```

Review routing (ARCHITECTURE §6): flag `review_required` iff severity `critical`, or
any contributing evidence has `confidence < 0.60`, `status ∈ {missing, unreadable,
conflict}`, or an explicit cross-document conflict or needs_review verdict is present.

## 2. Engine semantics

1. `runRules(domain, store, { intakeDate })` runs the domain catalog + the
   cross-cutting catalog.
2. Each rule returns 0..n flags. Dedup by `(rule_id, subject, evidence_ids sorted)`.
3. A rule never mutates evidence. Corrections later create new evidence with
   `status:"human_override"` and a `replaces` link.
4. Evidence lookup helpers (implement in rules.mjs): `field(docType, path)` →
   all matching evidence records; `value(docType, path)` → first usable value including low-confidence and override values;
   `docValues(docType)` → map path→value for one document.

## 3. Catalog with exact check logic

Notation: `evidence` = records from the store for the case; `intake` = intake date
(ISO date string). `norm()` = util normalization (dates → YYYY-MM-DD, amounts →
number, strings → NFKC+casefold, Devanagari preserved). `₹` amounts compared with
tolerance ±1 unless stated.

### 3.1 Banking

**BANK.DOC.01 — required document missing** (critical)
```
REQUIRED = {
  home_loan: [loan_application, pan_card, bank_statement, payslip, sanction_letter, aadhaar],
  vehicle:   [loan_application, pan_card, bank_statement, payslip]
}
product = purpose field of loan_application (home_purchase→home_loan; vehicle→vehicle; else home_loan)
for t in REQUIRED[product]:
  if no document of type t in the case → flag(detail: "Required document missing: {t}")
```

**BANK.DOC.02 — document stale** (warn)
```
if bank_statement present and (intake − period_to) > 90 days → flag
if payslip present and (intake − last day of month) > 60 days → flag
```

**BANK.DOC.03 — name mismatch across documents** (critical)
```
docs = every doc with an applicant-name field (loan_application, pan_card, bank_statement, payslip)
tokens(name) = sorted set of normalized words
for each pair (a, b):
  if |tokens(a) Δ tokens(b)| ≥ 1 → flag(detail: "Name mismatch: '{a}' vs '{b}'",
    evidence: both)
(Equal names → no flag. One missing name → skip pair.)
```

**BANK.DOC.04 — PAN mismatch** (critical)
```
if ≥ 2 documents carry pan and any two differ (string equality, no normalization) → flag
```

**BANK.DOC.05 — DOB mismatch** (critical)
```
if ≥ 2 documents carry dob and any two normalized dates differ → flag
```

**BANK.STMT.01 — balances reconcile** (critical)
```
diff = closing − (opening + Σcredit − Σdebit)
if |diff| > 5 → flag(detail with the four numbers and diff)
```

**BANK.STMT.02 — negative running balance** (warn)
```
run = opening; for each tx in date order: run += ±amount; if run < 0 → flag once
```

**BANK.STMT.03 — undeclared recurring obligations** (warn)
```
group EMI-category debits by normalized description; recurring = groups with count ≥ 3,
spread of amounts ≤ 2% of mean
declared = declared_emis of loan_application (0 → none declared)
for each recurring group whose mean amount differs from the single declared monthly EMI total by > 10% → flag
```

**BANK.STMT.04 — large non-salary transaction** (warn, one flag per tx)
```
med = median(|amount| of all tx); threshold = 2 × med
for tx with category ≠ "salary" and |amount| ≥ threshold → flag(detail with date,
description, amount)
```

**BANK.STMT.05 — income not supported** (critical)
```
annualized_salary = Σ(salary credits) × (12 / months_in_period)
declared_annual = monthly_income × 12
if annualized_salary < 0.8 × declared_annual → flag(detail with both numbers)
```

**BANK.STMT.06 — bounce/return charges** (warn)
```
for tx whose description matches /bounce|return|chargeback|dishonou?r|ecs return/i → flag
```

**BANK.RBI.01 — circular clause compliance** (severity by verdict)
```
for each clause of rbi_circular:
  checker = CHECKER_MAP[clause_no]      // mapping below; unknown clause → needs_review
  verdict = checker(evidence)           // "pass" | "fail" | "needs_review"
  if verdict != "pass" → flag(detail: "Clause {clause_no} '{title}': {verdict}",
    severity: fail→critical, needs_review→warn)
```
`CHECKER_MAP` (only for the synthetic circular in SAMPLE_DOCUMENTS §2.6, all other circulars need review):
- `3.1` → PAN present in ≥ 1 doc AND no BANK.DOC.04 flag → pass else fail
- `3.2` → no BANK.DOC.03 flag → pass else fail
- `3.3` → bank_statement `period_to` within 90 days of `application_date` → pass else fail
- `4.1` → payslip present AND payslip.net_pay ≥ 0.8 × declared monthly income → pass else fail
- `4.2` → no BANK.STMT.03 flag → pass else needs_review
- `5.1` → aadhaar-type document present → pass else fail
- `4.3` → PEP declaration document present → pass else needs_review

### 3.2 Insurance

**INS.CLM.01 — claim form completeness** (critical)
```
for f in [policy_number, diagnosis, admission_date, discharge_date, hospital, claimed_amount]:
  if claim_form value missing/null → flag("Claim form field missing: {f}")
```

**INS.CLM.02 — bill arithmetic** (critical, one flag per failing bill)
```
for bill in medical_bills:
  sum_items = Σ(quantity × rate)
  if |sum_items − total_amount| > 1 → flag(detail: "Bill {bill_number}: total {total}
    ≠ Σ items {sum_items} (diff {diff})")
```

**INS.CLM.03 — claimed vs bills total** (warn)
```
bills_total = Σ(net_payable)
if |bills_total − claimed_amount| > 1 → flag(detail with both numbers)
```

**INS.CLM.04 — duplicate bill** (critical)
```
group bills by (hospital, sorted item (description,quantity,rate) tuple, total_amount);
any group with ≥ 2 → flag("Duplicate bills: {numbers}")
```

**INS.CLM.05 — bill outside admission window** (critical)
```
for bill with bill_date < admission_date or > discharge_date → flag
```

**INS.CLM.06 — exclusion matched** (critical)
```
KEYWORDS = { "Cosmetic surgery": /cosmetic|aesthetic|plastic/i }
for each exclusion clause of policy_schedule:
  for each claim item description matching the clause keywords → flag("Item '{desc}'
    matches exclusion '{title}'")
```

**INS.CLM.07 — waiting period violated** (critical, one flag per matching clause)
```
for clause with category "waiting_period":
  skip C4 for accident diagnoses and C5 unless diagnosis matches /dengue|malaria|vector.borne/i
  days = parse(clause.limit_amount_or_period)   // e.g. "30 days" → 30; "24 months" → 730
  if (admission_date − policy_start_date) ≤ days → flag(detail: clause title + days)
```

**INS.CLM.08 — claim exceeds sum insured** (critical)
```
if claimed_amount > sum_insured → flag
```

**INS.CLM.09 — sub-limit exceeded** (warn)
```
for clause with category "limit":
  limit = parse(clause.limit_amount_or_period)   // "5000 per day", "2500 per claim"
  unit = per day → compare each bill item rate with matching description keywords
         (room rent↔"room", ambulance↔"ambulance", icu↔"icu")
  per claim → sum matching item amounts once per duplicate group, flag once if sum > limit, cite all copies and stop for this clause
  if per day and item rate > limit → flag("Item '{desc}' rate {rate} > limit {limit} ({title})")
```

**INS.CLM.10 — inflated line item vs benchmark** (warn)
```
BENCHMARKS (per item-description keyword, ₹):
  room rent 2500/day · icu 6000/day · consultation 800 · lab 1500 ·
  medicines 1500/day · ambulance 1200
if item rate > 2 × benchmark → flag("Item '{desc}' rate {rate} > 2× benchmark {b}")
```

### 3.3 Legal

**LEG.CON.01 — key clause missing** (warn, one per missing type)
```
REQUIRED_TYPES = [obligation, payment, liability, indemnity, termination,
                  governing_law, confidentiality]
for t in REQUIRED_TYPES with no clause of that type → flag("Missing clause type: {t}")
```

**LEG.CON.02 — high-risk clause present** (critical, one per clause)
```
HIGH_RISK = clause.risk_level == "high" OR text matches
  /auto(?:matic)? ?renew|unilateral(?:ly)? terminat|liability (?:shall|is) (?:limited|capped)|
   shall not exceed|one-?sided|solely indemnif|indemnif.*(?:not|no) corresponding/i
for each such clause → flag(detail: "High-risk clause {clause_no} '{title}'")
```

**LEG.CON.03 — renewal deadline approaching** (critical)
```
if renewal_date ≤ intake + 30 days → flag (detail includes date and days remaining)
```

**LEG.CON.04 — term arithmetic inconsistent** (warn)
```
expected_expiry = effective_date + term_months
if |expected_expiry − renewal_date| > 30 days → flag(detail with both dates)
```

**LEG.CON.05 — amount inconsistency in contract** (warn)
```
amounts = all INR amounts found in payment_terms and in payment-type clauses
if the set has ≥ 2 distinct values → flag(detail listing the distinct amounts)
```

**LEG.NOT.01 — notice deadline** (critical)
```
if deadline ≤ intake + 7 days → flag(detail: passed or days remaining)
```

**LEG.NOT.02 — demanded amount vs case amounts** (warn)
```
if amount_demanded present AND some other document in the case carries an INR amount
   different from amount_demanded → flag(detail with both)
```

**LEG.ORD.01 — next hearing approaching** (info)
```
if next_hearing_date ≤ intake + 14 days → flag
```

**LEG.ORD.02 — status/hearing inconsistency** (warn)
```
if status ∈ {disposed, closed} and next_hearing_date > intake → flag
```

### 3.4 Cross-cutting (always run)

| rule_id | check | severity |
| --- | --- | --- |
| `QC.CIT.01` | any report value/answer without provenance → flag + gate the report | critical |
| `QC.CONF.01` | each non-null field below 0.60 or missing required field → review routing marker | critical |
| `QC.CONF.02` | any document with `pages_failed > 0` → failed pages `unreadable`, one flag per document | critical |
| `QC.EVID.02` | any narrative/answer citing a non-existent evidence id → flag | critical |

## 4. Benchmark & checker tables must live in `src/rules.mjs`

`BENCHMARKS`, `CHECKER_MAP`, `REQUIRED` (per product), `REQUIRED_TYPES`,
`HIGH_RISK` regexes, exclusion `KEYWORDS` — all as exported constants so
`tests/rules.test.mjs` can assert them and the eval harness can trace them.

## 5. Testability

`tests/rules.test.mjs`: for **every rule above**, construct a minimal evidence store
for the pass case (assert zero flags) and the fail case (assert the exact flags with
the expected detail substrings from `docs/SAMPLE_DOCUMENTS.md`). Rule count asserted
to equal the catalog size.

## 6. Applicability and review

Run document checks on each matching document. Only banking completeness runs without its subject document. Use the first application in intake order for product selection. Compare names via applicant_name, name, account_holder and employee_name respectively. For statement periods count inclusive calendar months, preserve row order for ties, use the midpoint for even medians and ignore zero amounts for large-transaction alerts. EMI spread is max minus min. A positive recurring EMI with zero declared always differs. Use UTC dates and clamp month additions to month end. Clause 3.3 requires a statement ending 0–90 days before application. Aadhaar and PEP declaration are presence-only Classify labels (aadhaar, pep_declaration), never Extract schemas. Unverified classifications do not satisfy presence checks.

Evaluate C1 against sum insured and C7 as informational unless cashless planned admission is explicitly claimed. Use normalized substring matches for benchmarks including lab in Laboratory. Check each bill separately for arithmetic and inflation, including duplicates. Sum all submitted net payables for CLM.03. For waiting periods convert months to round(months × 365 / 12) days. Match the sample policy by clause title and category. Unsupported limit, waiting or exclusion conditions display needs_review with a blocking review marker under the corresponding rule. Parse legal money only after ₹, INR or Rs., ignoring grouping commas. Ignore line wraps in the HIGH_RISK pattern.

Required inputs are the fields named by applicable rules and mandatory report calculations on present documents, excluding optional hearing/renewal dates when absent by design and inapplicable clause limits. Never coerce missing values to zero. Skip dependent comparisons with unavailable inputs and show insufficient evidence. Use CLM.01 for its six missing fields instead of duplicating QC.CONF.01. Unreadable pages use QC.CONF.02. For other null optional fields show missing without a flag. Amber confidence is a field marker only. A degraded test field follows the ordinary threshold.

Every flag has a stable subject string (missing type, document id with field path or row index, clause id, or sorted compared document ids). Cite all operands. For absence cite the relevant requirement, inventory and nearest available parent evidence, never a fictitious page. Compare active evidence only. Cross-document disagreements including INS.CLM.03 and LEG.NOT.02 block review completion even at warn severity. Policy sub-limit warnings concern coverage, not conflicting extracted facts. Queue only open blocking flags. Answers require review when they cite a blocking subject or operand, including QC markers. Run both citation checks after answer construction and before publication, including asks and corrections. Reject invalid output and validate the evidence-only fallback again.
