# PRD — Pramaan: Document Intelligence for Regulated Work

## 1. Problem statement

Banks, insurers and law firms in India process enormous volumes of complex, messy
documents: loan files, KYC records, bank statements, policy wordings, claim forms,
medical bills, contracts, court orders and RBI circulars. These are frequently
scanned, handwritten, or written in Indian languages.

Today this work is manual: an underwriter spends **45–90 minutes** on a loan file,
a claims examiner **20–40 minutes** on a claim, a lawyer **2–6 hours** on a contract.
Manual review is slow (turnaround in days), costly (₹500–₹15,000 per case in loaded
labour), and error-prone (missed expiry dates, unnoticed name mismatches, wrong
arithmetic) — and every error carries regulatory, financial or legal risk.

Existing tools fail for one of three reasons:
- **Generic OCR** extracts text but no *verified values*; no citations, no checks.
- **Standard RAG chatbots** retrieve and paraphrase, but cannot do arithmetic
  validation, cross-document consistency, or prove *where* each answer came from —
  unacceptable where every decision must be explainable and auditable.
- **Global document AI** is weak on Indian languages, handwritten scans and Indian
  document conventions (GSTIN, PAN, Aadhaar, RBI formats).

## 2. Vision

**Every regulated decision is made on extracted, cited, machine-checked evidence —
in any Indian language — with a human in the loop only where confidence demands it.**

Pramaan turns a document pile into an *evidence graph*: every fact has a value, a
confidence score, a page + bounding box citation, and a rule-check status. Deterministic
rules do the arithmetic and consistency checks; an LLM (Sarvam 105B) reasons only over
the evidence; a Response Director produces the *right* one of 100 dynamic answer types
for whatever the user asks. A tamper-evident audit chain records every step.

## 3. Personas

| Persona | Pain | Pramaan gives them |
| --- | --- | --- |
| **Loan underwriter (NBFC/bank)** | 50-page loan files, missed inconsistencies | Underwriting checklist, KYC cross-match, statement analysis, RBI compliance — in minutes |
| **Claims examiner (insurer)** | Arithmetic errors, duplicate bills, policy mismatches | Validated claims with fraud flags and clause-by-clause coverage map |
| **Legal associate** | Hours per contract, notices in Hindi | Clause extraction, risk flags, case summaries, plain-language Hindi explanations |
| **Compliance officer** | Proving auditability to RBI/IRDAI | Tamper-evident audit trail, every value cited to a page, human-review log |
| **End customer** | Opaque decisions, jargon | Plain-language, translated explanations of what happened and why |

## 4. Scope: in / out

**In scope (v1):** Banking (loan underwriting checklist, KYC verification, bank
statement analysis, RBI circular compliance), Insurance (claims intake, validation,
policy-vs-claim matching, fraud flags), Legal (contract review, case-file
summarisation, multilingual notice explanation). English + Hindi documents. Web app
+ REST API + terminal demo. Mock provider + real Sarvam provider.

**Out of scope (v1):** On-prem deployment, signature verification, biometrics,
live Aadhaar eKYC API integration, all 22 Indian languages (architecture supports
them; sample coverage is EN + HI), production multi-tenant billing.

## 5. Functional requirements (must-haves from the challenge)

**F1 — Working prototype on Sarvam Document AI.** Every document-reading step goes
through Sarvam Document AI (Sarvam Vision): Classify/Split → Extract (typed schema)
→ Parse (when full text is needed) → Translate (when explanation language ≠ document
language). English **and Hindi** documents are demonstrated.

**F2 — Accuracy measured, cited, reviewed.**
- Field-level extraction accuracy measured against golden datasets (precision /
  recall / F1 per field, `eval/harness.mjs`).
- Every extracted field and every answer carries confidence (0–1) and source
  citation (page number + normalized bounding box + text span).
- Confidence bands auto-route: ≥0.90 auto-accept, 0.60–<0.90 accept+flag,
  <0.60 → human review queue. Cross-document conflicts always route to review.
- Human reviewers can accept/reject each flag; overrides are recorded.

**F3 — Privacy + audit trail for regulated use.**
- Uploads are staged locally until processing finishes. Live runs transmit files to Sarvam under SECURITY_COMPLIANCE §2–3.
- Append-only, hash-chained audit ledger (`src/audit.mjs`): every extraction, rule
  run, LLM call, human override, and export is recorded with timestamp, actor, model
  version and previous-hash. Tampering with any entry breaks the chain (verified in
  tests).
- Data minimization: retain structured case records and audit metadata per SECURITY_COMPLIANCE §2.

**F4 — Cost vs manual + business model.** Per-case cost is measured in the demo
(Sarvam page pricing + LLM token cost + infra estimate) and compared to manual cost.
See `docs/BUSINESS_CASE.md`.

**F5 — Dynamic answers.** The system must decide *on its own* which answer type(s)
a question or analysis needs, from a registry of **100 answer types** (tables,
comparison/ranking charts, time-series, part-to-whole, distributions, correlation,
flow/process/state diagrams, hierarchies, geospatial, document/narrative visuals,
KPI displays). `docs/ANSWER_TYPES.md` defines each type and its trigger conditions.

**F6 — Domain outputs.** All 11 outputs from the challenge brief:
loan checklist, KYC verification, statement analysis, RBI compliance (banking);
claims intake, claim validation, policy-vs-claim matching, fraud flags (insurance);
contract review, case-file summary, plain-language multilingual notices (legal) —
plus the 4 cross-cutting outputs (citations, confidence+routing, audit trail,
uncertainty/escalation flags) on every report.

## 6. Non-functional requirements

- **Zero-dependency demo:** runs with Node.js ≥ 22.13.0 alone; no `npm install`, no API key.
- **Determinism:** same input + same seed ⇒ same output (mock mode). Tests assert it.
- **Latency target:** mock < 3 s per case; real mode dominated by Sarvam job time.
- **Availability:** single-process server; SQLite audit DB is file-backed and survives
  restarts.
- **Testability:** `node --test` suite covers rules, pipeline, audit chain, director,
  and every answer type's sample render spec.

## 7. Success metrics (demo exit criteria)

1. End-to-end case run for ≥ 1 document in each domain (banking, insurance, legal),
   including ≥ 1 Hindi document, in < 3 s per case (mock) with no errors.
2. Every extracted field in the report shows confidence + page + bbox; every flag
   shows the rule id and evidence ids.
3. ≥ 99% per document (mock) field-level F1 on golden samples in the eval harness; low-confidence
   injections (simulated) are all routed to review (100% recall on routing).
4. Audit chain verifies end-to-end; a tampered ledger fails verification (tested).
5. All 100 answer types render in the gallery; ≥ 12 types appear across the three
   domain demo reports.
6. Cost comparison prints: manual cost vs Pramaan cost per case, with savings %.
7. All tests pass; eval and demo scripts complete with exit code 0.

## 8. Mapping to challenge evaluation criteria

| Evaluation criterion | Where proven |
| --- | --- |
| Working prototype using Sarvam Document AI | `src/providers/sarvam.mjs` + real-mode demo; mock-parity tests |
| English + Indian language documents | Hindi bank statement, Hindi legal notice, Hindi loan form samples |
| Accuracy measured + confidence + citations + human review | `eval/harness.mjs`, annotations mapping, review queue, `docs/TEST_PLAN.md` |
| Privacy + audit trail | `docs/SECURITY_COMPLIANCE.md`, hash-chained ledger with tamper test |
| Cost per document vs manual + business model | `docs/BUSINESS_CASE.md`, cost calc in demo output |
| Problem, impact, innovation | This PRD §1–2, `docs/BUSINESS_CASE.md` §5 (novelty vs existing) |
| Time/money saved | `docs/BUSINESS_CASE.md` §2 (per-case table, modeled savings) |
| New or better than existing | `docs/BUSINESS_CASE.md` §5 (5 differentiators vs OCR/RAG/global AI) |
| Working demo | `npm run demo`, `npm start` + Demo tab, `docs/DEMO_SCRIPT.md` |

## 9. Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Sarvam API unavailable during evaluation | Mock provider with identical pipeline; demo needs no network |
| LLM hallucination in narratives | Narratives generated only over evidence objects; citation checker test asserts every claim id exists |
| Confidence miscalibration | Review-routing thresholds validated in eval harness with injected low-confidence fields |
| Hindi text rendering in generated samples | Pre-generated PNG/PDF artifacts committed to `samples/`; regeneration optional |
