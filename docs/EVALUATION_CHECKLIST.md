# Evaluation Checklist — challenge criteria → implementation → evidence

The implementing agent must make every row below **true and demonstrable** before
declaring the build done. "Evidence" is what an evaluator will see or run. This doc
is the acceptance gate for evaluation quality.

## A. Challenge must-haves

| # | Criterion | Implementation | Evidence (run/see) |
| --- | --- | --- | --- |
| A1 | Working prototype using Sarvam Document AI | `src/providers/sarvam.mjs` drives Classify/Extract/Parse/Translate job APIs with polling, retries, idempotency; every document step goes through it in real mode | `npm run start:live` with `SARVAM_API_KEY`; `/health` shows `provider: sarvam`; rerun `loan` scenario — report identical in shape, values carry live Sarvam annotations. Mock mode replays synthetic fixtures (parity tests) |
| A2 | English + ≥ 1 Indian language | Hindi scenarios (`hindi_stmt`, `hindi_notice`) with Devanagari documents, `language: hi-IN` extraction, Hindi narratives | Demo tab runs both Hindi scenarios; gallery + reports show correct Devanagari |
| A3 | Accuracy measured on realistic samples | `eval/harness.mjs` vs `golden.json`: field precision/recall/F1, per-document exact match, citation coverage, calibration table | `npm run eval` → `reports/eval-report.md` with per-field numbers; exit 0 |
| A4 | Confidence scores | Every evidence record carries Sarvam annotation confidence; every AnswerSpec carries aggregated confidence | Confidence badges on every answer card; degraded-field eval shows `<60%` → `REVIEW REQUIRED` |
| A5 | Source citations for every field/answer | Evidence carries `page + bbox_norm + span`; AnswerSpec carries provenance; `QC.CIT.01` gates | Page chips on every value; eval gate: citation coverage 100% |
| A6 | Human review for low-confidence cases | Review queue; approve/reject/correct; overrides audited and re-cited; routing thresholds in config | Review queue tab; eval gate: routing recall 100% on injected degradations |
| A7 | Data privacy + audit trail | Hash-chained append-only ledger; data minimization; key masking; DPDP notes | Audit tab `Verify chain`; tamper unit test; `docs/SECURITY_COMPLIANCE.md` |
| A8 | Cost per document vs manual | Cost ledger (official Sarvam price tables + token estimate + infra) printed per case; manual baseline table | Cost panel + `npm run demo` output; `docs/BUSINESS_CASE.md` §2 |
| A9 | Business model: buyer, pricing, scale path | `docs/BUSINESS_CASE.md` §3 | Document read-through; 2-minute explainable |
| A10 | Problem, impact, innovation clear | `docs/PRD.md` §1–2, `docs/BUSINESS_CASE.md` §4–5 | Document read-through |
| A11 | Working demo | `npm run demo` + `npm start`; zero deps, zero key | Runs on the eval machine from a clean checkout |

## B. The 11 domain outputs (each must appear in a demo report)

| Output | Where | Answer types used |
| --- | --- | --- |
| B1 Loan underwriting document check report | `loan` scenario | 95 KPI + 1 checklist (required vs submitted, missing/expired, consistency flags) |
| B2 KYC verification output | `loan` + `hindi_stmt` | 3 comparison matrix (name, PAN and DOB where present, cross-doc match, mismatch alerts) |
| B3 Bank statement analysis | `loan` + `hindi_stmt` | 5 sparkline table, 18 tornado, 62 sankey, category donut 34, risky-tx flags |
| B4 RBI circular compliance check | `loan` | 1 table with clause ↔ evidence mapping, pass/fail/needs_review + citations to both documents |
| B5 Claims intake & structured extraction | `claim` | 1 table (dates, amounts, diagnoses, itemized charges, policy numbers) |
| B6 Claim validation | `claim` | completeness check; 39 waterfall (arithmetic verification); review routing |
| B7 Policy-vs-claim matching | `claim` | 3 matrix: clause, limit/waiting/exclusion per claimed item, verdict per item |
| B8 Fraud & mismatch flags | `claim` | flag cards with evidence chips: duplicate bills, inconsistent totals, inflated line items |
| B9 Contract review & clause extraction | `contract` | 1 clause table + 100 risk quadrant + high-risk/missing-clause flags |
| B10 Case-file summarisation | `contract` + `hindi_notice` | 1 structured summary (facts, parties, dates, orders, status) + 88 timeline |
| B11 Plain-language multilingual notice explanation | `hindi_notice` | narrative answer in Hindi, cited; (English for English notices) |

## C. The four cross-cutting outputs (on every report)

| Output | Implementation | Gate |
| --- | --- | --- |
| C1 Source citations/provenance | Evidence + AnswerSpec provenance; renderer chips | eval citation coverage 100% |
| C2 Confidence + review routing | Threshold bands; review queue; degraded-field demo | eval routing recall 100% |
| C3 Audit trail/logs | Ledger events for every step + human actions + exports | tamper test; Audit tab |
| C4 Uncertainty/escalation flags | `missing` / `unreadable` / `low_confidence` statuses; "manual review required" markers instead of guessed values | degrade-knob evaluation; `QC.CONF.*` tests |

## D. Dynamic answers — all 100 types

| Check | Evidence |
| --- | --- |
| Registry ids 1–100 contiguous, categories A–K | `tests/gallery.test.mjs` |
| All 100 render live | Gallery tab counter `100 / 100`, zero console errors |
| System decides on its own | Ask box: 6 intent families each return the documented type (director tests + manual) |
| Answers adapt per domain report | ≥ 12 distinct types across the 5 scenario reports (per SAMPLE_DOCUMENTS) |

## E. Final gate commands (finite commands exit 0, server stays healthy)

```bash
npm test        # 0 failures — unit (audit, rules per-rule, director, gallery, schemas,
                # providers, pipeline) + integration (all 5 scenarios, expected flags)
npm run eval    # F1 ≥ 0.99/doc (mock) · citation 100% · routing recall 100% ·
                # audit chain OK · report written
npm run demo    # all scenarios end-to-end + all outputs + cost table printed
npm start       # UI manual pass per docs/UI_SPEC.md §5 and docs/DEMO_SCRIPT.md
```

## F. Known-risk checklist (things that commonly break — verify explicitly)

1. `node:sqlite` emits an experimental warning on some Node versions — acceptable;
   do not suppress with flags that fail on other versions.
2. PDF generator must emit valid xref tables — open every generated PDF once in a
   viewer during Phase 2.
3. Hindi PNGs must render actual Devanagari (not tofu) — inspect the committed PNGs.
4. ECharts/Mermaid files must be complete downloads (check first/last bytes, sizes
   per FOLDER_STRUCTURE §4) — a truncated vendor file breaks the gallery silently.
5. The ask endpoint must never crash on empty/gibberish questions — director
   fallback to type 1 is the contract; add a test.
6. Review-correct flow must recompute the report (not just the flag) — pipeline test
   asserts it.
7. Audit ledger must survive restarts (file-backed) — test reopens the DB.
8. Windows path handling: use `path.join` everywhere; no hardcoded `/` in file paths.
