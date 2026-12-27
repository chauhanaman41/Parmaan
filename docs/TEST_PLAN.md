# Test Plan — proving accuracy, provenance and auditability

## 1. Test pyramid

| Layer | Tool | Covers | Command |
| --- | --- | --- | --- |
| Unit | `node --test` (`tests/*.test.mjs`) | rules, director, audit chain, schemas, answer registry, PDF generator | `npm test` |
| Integration | `node --test` (`tests/pipeline.test.mjs`) | full pipeline per domain on samples (mock provider) | `npm test` |
| Accuracy eval | `eval/harness.mjs` | golden comparison, citation coverage, review-routing recall, calibration | `npm run eval` |
| Demo smoke | `tools/demo.mjs` | end-to-end demo with printed report + cost table | `npm run demo` |
| Manual UI | checklist in `docs/DEMO_SCRIPT.md` | renderer + review queue + gallery in browser | manual |

## 2. Accuracy methodology (the challenge's "accuracy measured" must-have)

Golden datasets: every sample document in `samples/**/` has a `golden.json` with
hand-verified expected values and `expected_flags` (the rule outcomes a domain expert
would expect). The harness:

1. Runs the pipeline (mock) over each sample.
2. **Field-level scoring:** compares every extracted field against golden values.
   Normalization before comparison: dates → `YYYY-MM-DD`, amounts → number, strings →
   trim + casefold + Devanagari-aware folding. Reports per-field and per-document
   **precision, recall, F1** and per-document **exact-match**.
3. **Citation coverage:** fraction of report values with a non-empty provenance
   (page + bbox + span). Target: 100% (hard gate).
4. **Review-routing recall:** the harness injects low-confidence fields via the
   mock provider's `degrade` map (format in `docs/SAMPLE_DOCUMENTS.md` §9) and
   asserts every degraded field has a citing answer marked `review_required` and a corresponding QC flag in the
   review queue. Target: recall 100%, and zero auto-acceptance of degraded values.
5. **Calibration report:** buckets predicted confidence vs correctness
   (mock is exact, so this validates the *plumbing*; in real mode the same harness
   prints Sarvam's confidence distributions per field to pick thresholds).
6. **Audit integrity:** chain verified before and after each run; a tamper unit test
   flips one byte and asserts `verifyChain()` reports the broken seq.
7. **Narrative citation check:** every `evidence_id` referenced by any answer exists
   in the store (rule `QC.EVID.02`, also asserted structurally in the harness).

Output: `reports/eval-report.md` — per-document F1 table, citation coverage, routing
recall, calibration table, and pass/fail summary with exit code 0/1.

## 3. Golden sample matrix

| Sample | Domain | Language | Pages | Key assertions |
| --- | --- | --- | --- | --- |
| `loan` (application + PAN + statement + payslip + sanction letter + RBI circular) | banking | en | 7 | checklist completeness; name/PAN/DOB match; statement reconciles; salary vs income; RBI clauses mapped |
| `hindi_stmt` (Hindi bank statement + application) | banking | hi | 2 | Hindi extraction; categories; balance reconciliation; name mismatch; income flag; Hindi narrative |
| `claim` (policy schedule + claim form + 2 medical bills) | insurance | en | 5 | bill arithmetic; duplicate detection; waiting periods; sub-limit; claimed-vs-bills |
| `contract` (service agreement + court order) | legal | en | 6 | clause extraction; risk flags; missing clause; amount inconsistency; case summary |
| `hindi_notice` (Hindi legal notice + court order) | legal | hi + en | 3 | Hindi demands extraction; deadline flag; next-hearing flag; plain-language Hindi explanation |

## 4. Unit test inventory (files under `tests/`)

- `samples.test.mjs` — verify PDF xrefs, page counts, PNG dimensions, hashes, sidecar and golden leaf coverage.
- `api.test.mjs` — intake, runs, polling, duplicate requests, review, export, gallery samples and numeric id 100, upload validation, error envelopes and cleanup.
- `rules.test.mjs` — every rule in the catalog: pass case, fail case, exact flag.
- `audit.test.mjs` — append-only, hash chain verifies, tamper detected, replay (same
  input → same hashes), DB survives reopen.
- `providers.test.mjs` — mock returns sidecar content exactly; degrade knobs change
  confidence only; normalized-shape invariants hold for both providers.
- `director.test.mjs` — each intent keyword maps to the documented type; unknown
  intent falls back to type 1; AnswerSpec schema validation rejects malformed data;
  empty/gibberish questions never crash.
- `gallery.test.mjs` — 100 registry entries, ids 1–100 contiguous, each has name,
  category, trigger hints, sample data, and renders a valid AnswerSpec.
- `schemas.test.mjs` — every extraction schema is a valid Sarvam schema (root object,
  non-empty properties, arrays have `items`, descriptions present, nesting ≤ 12,
  size < 1 MiB, enum values present).
- `pipeline.test.mjs` — each golden sample: pipeline runs, report contains expected
  answer types, flags match `expected_flags`, every value cited, cost > 0.
- `sarvam.test.mjs` — skipped in npm test. Only `npm run test:live` with a key runs one live extract on `samples/banking/pan_card.pdf` plus one live chat call. Assert annotation normalization and structured selection. Keep live checks separate from deterministic test fixtures.

## 5. Exit criteria (must all pass for "no issues")

1. `npm test` — 0 failures.
2. `npm run eval` — F1 ≥ 0.99 per document (mock), citation coverage 100%, routing
   recall 100%, audit chain OK, exit code 0.
3. `npm run demo` — completes end-to-end, prints all 11 domain outputs + cost table,
   exit code 0.
4. `npm start` — server serves the UI; gallery renders all 100 types; Demo tab runs
   all scenarios; review queue accepts/approves and recomputes.

## 6. Scoring and isolation

Use a fresh SQLite file under data/ per suite and evaluation, disconnected from the operator DB. Mandatory evaluation always uses mock, even with a key. The explicit --live option with --max-inr covering the estimate adds a separately labeled live pass with the family targets in EXTRACTION_SCHEMAS §6 and no injected degradation. Report live errors separately and exit nonzero for a requested live pass that cannot complete.

Compare by scenario, filename and indexed leaf path. Normalize typed dates (ISO or DD/MM/YYYY), amounts to integer paise and strings by trimming, NFKC, lowercase and whitespace collapse. Keep identifiers as strings. A wrong value counts as both FP and FN, extra as FP, absent as FN. Matching nulls are excluded. F1 = 2TP/(2TP+FP+FN), empty against empty scores 1. Report micro counts per path and per document. Exact match requires zero FP and FN. Calibration uses [0,.6), [.6,.9), [.9,1]. Fail on missing inputs, unexpected flags or queue counts, missing required answers, uncited facts, invalid references or failed audit, even with high F1. Check SAMPLE_DOCUMENTS §10 on normal runs and one additional targeted QC.CONF.01 on each degraded run. Compare deterministic output after replacing opaque ids, timestamps and elapsed times with stable placeholders.
