# Decisions — every choice is already made

This document removes design freedom. Each entry: the decision, the chosen option,
and why. The implementing agent follows the **Decision** column; "Alternatives
considered" exists so the reasoning is auditable (evaluation quality).

## Platform & stack

| # | Decision | Decision | Alternatives considered / rationale |
| --- | --- | --- | --- |
| S1 | Language | **Node.js ≥ 22, plain ESM** | Python needs pip installs; Node 24 is present on the eval machine. Built-in `node:sqlite`, `fetch`, `node:test` make zero deps possible. No TypeScript: no build step, faster for an agent to keep consistent |
| S2 | Runtime dependencies | **Zero** | The demo must run on a machine with no network/`npm install`. Sarvam calls use `fetch` + `FormData` directly instead of the `sarvamai` SDK (the SDK is optional; the REST API is documented and stable). If the agent adds any package, it violates AGENTS.md rule 1 |
| S3 | Database | **SQLite via `node:sqlite`** | Built into the supported Node versions; single file, survives restarts, no server. Alternative (JSON files) loses transactional append + tamper detection simplicity |
| S4 | HTTP framework | **None — `node:http` + a small router in `api.mjs`** | Express would be a dependency. The route count (~15) does not justify a framework |
| S5 | Frontend | **Plain HTML/CSS/JS, vendored ECharts + Mermaid** | No build step (React/Vite would need npm). ECharts covers ~70 of 100 answer types, Mermaid ~10, custom HTML/SVG/canvas the rest |
| S6 | PDF generation for samples | **Hand-written pure-JS PDF writer** (`tools/gen-pdf.mjs`) | pdfkit/reportlab are dependencies. Text+lines PDFs with Helvetica are ~150 lines to write and open everywhere. Fixed `/CreationDate` so regeneration is reproducible |
| S7 | Hindi sample rendering | **PowerShell + System.Drawing, font `Nirmala UI`** (ships with Windows) | Node cannot render Devanagari without native deps. The eval machine is Windows with GDI+. Output PNGs are committed, so this only runs at generation time |
| S8 | Server binding | **`127.0.0.1:4310`** | Demo-only surface; no admin endpoints exposed; least privilege (SECURITY_COMPLIANCE §2) |

## Sarvam integration

| # | Decision | Decision | Rationale |
| --- | --- | --- | --- |
| P1 | Which Sarvam capabilities | **Classify (every input) + Extract (primary) + Parse (when full text needed: notice explanation, case summary) + Translate (document translation only if user language ≠ doc language)** | Extract is the evidence backbone (typed schema + confidence + bbox). Parse feeds the LLM context for free-form outputs. Split is used only if a bundle is uploaded |
| P2 | Extract mode per doc type | Per `docs/EXTRACTION_SCHEMAS.md` §3: `advanced` for bank_statement, policy_schedule, contract, court_order, rbi_circular; `basic` for forms/IDs/bills | `advanced` adds a second whole-document read that catches cross-page context; costs ₹2.50 vs ₹1.00 per page — only worth it for context-heavy types |
| P3 | `language` parameter | **Always explicit** per document (`en-IN`/`hi-IN`), stored in the sidecar/document record | The `indic` default runs generic Indic OCR; explicit codes improve accuracy (official guidance) |
| P4 | Idempotency & retries | `Idempotency-Key` on every extract submission; `429`→wait `Retry-After`; `5xx`→1s/2s before attempts 2/3, three attempts total; `402`→fail fast with `INSUFFICIENT_CREDITS` | Prevents double-billing on retries; matches official guidance |
| P5 | Long documents | Process ordered, caller-supplied PDF chunks up to the operation limit (20 pages for Parse, 500 for Extract). Merge per API §8 | No local PDF parser or PDF rewriting dependency |
| L1 | LLM tasks (Token Factory `sarvam-105b`) | `narrative` (plain-language explanation of a report section, must cite evidence ids), `director_pick` (choose answer type(s) from the 100-type list for a free-form question, JSON output), `notice_explain` (explain a legal notice in the user's language), `summarize` (case-file summary from parsed text), `translate` (explanation translation) | Deterministic rules do all validation; the LLM only ever *explains* or *selects*, never computes. Mock equivalents are pure templates so behavior is testable offline |
| L2 | Structured output | `response_format: {type:"json_object"}` + a JSON schema in the prompt for `director_pick`; validate the result in code before use | The director must be constrained; validation + type-1 fallback guarantee a renderable answer even on malformed LLM output |
| L3 | Model choice | `sarvam-105b` (₹10/₹25 per 1M in/out) | Native Indian-language reasoning at introductory pricing; alternatives (glm5.3 etc.) cost more and add nothing for this workload |

## Schemas, rules, evidence

| # | Decision | Decision | Rationale |
| --- | --- | --- | --- |
| T1 | Confidence thresholds | `AUTO_TRUST 0.90` (auto-accept), `REVIEW_BAND 0.60` (below → review required), band 0.60–<0.90 accepted + flagged | Conservative for regulated work; configurable via env; validated by eval routing-recall test |
| T2 | Missing vs unreadable | A field absent from the doc → `status:"missing"` (Sarvam returns null + confidence 0). Pages that failed OCR → `status:"unreadable"`. Both force review when the field is required by a rule | The challenge explicitly demands "insufficient evidence / unreadable" markers instead of guessed values |
| T3 | Time-sensitive rules | Compute against **case intake date** (fixed per scenario in the sidecar), not wall-clock | Makes golden expectations and tests reproducible forever; production would use `Date.now()` — noted as a deployment switch |
| T4 | Currency/date normalization | Dates → `YYYY-MM-DD`; amounts → numbers without commas/₹; strings → NFKC + casefold, Devanagari preserved | One normalization layer (util.mjs) used by both rules and eval, so drift is impossible |
| T5 | Human corrections | Never mutate extracted evidence. A correction adds a new record `status:"human_override"` linked via `replaces` | Immutability is the audit requirement; originals stay for regulator inspection |
| T6 | Rule engine style | Pure functions returning flags; no DSL, no rule files | 35 rules in code are auditable, unit-testable, and dead-simple; a DSL would need a parser (more surface, no benefit at this scale) |

## Dynamic answers

| # | Decision | Decision | Rationale |
| --- | --- | --- | --- |
| A1 | Answer type count | **Exactly 100**, ids 1–100, categories A–K matching `docs/ANSWER_TYPES.md` | Mirrors the challenge's list 1:1 — the evaluator can check every one exists |
| A2 | Selection authority | Mock: keyword/intent rules. Real: `sarvam-105b` picks from the registry (trigger hints sent in prompt), code validates | Deterministic offline behavior + LLM flexibility online, same output contract |
| A3 | Malformed AnswerSpec | Fallback to type 1 (summary-table) with validated evidence | A broken chart is worse than a plain table; never render invalid specs |
| A4 | Provenance of answers | Each AnswerSpec carries the evidence ids it consumed; UI renders page chips; confidence = mean of cited confidences; `review_required` = an open blocking flag affecting this answer per RULES_ENGINE §6 | The challenge's citation requirement applies to *answers*, not just fields |
| A5 | Chart libraries | ECharts for charts, Mermaid for diagrams, custom HTML/SVG/canvas for tables/matrices/KPI/wordcloud | Renderer map in `docs/ANSWER_TYPES.md`; vendored so offline-safe |

## Samples & evaluation

| # | Decision | Decision | Rationale |
| --- | --- | --- | --- |
| E1 | Sample scenarios | 5 scenarios: `loan` (banking EN), `hindi_stmt` (banking HI), `claim` (insurance EN), `contract` (legal EN + court order), `hindi_notice` (legal HI + court order) | Covers all 11 domain outputs + both languages with minimal document count |
| E2 | Golden strategy | `golden.json` = hand-verified expected values + expected flags, written in `docs/SAMPLE_DOCUMENTS.md` before any code | Golden data comes from the spec, not from the implementation — otherwise the eval proves nothing |
| E3 | Mock parity | `sidecar.json` values **equal** `golden.json` values (mock is exact by construction); degrade knobs simulate low confidence for routing tests | Mock F1 is 1.00 by construction; the harness's real job is proving the *pipeline* (normalization, rules, citations, routing) introduces no drift |
| E4 | Accuracy reporting | Per-field precision/recall/F1 + per-document exact match + citation coverage + routing recall + calibration table → `reports/eval-report.md` | Maps to the challenge's "accuracy measured" criterion with concrete numbers |

## Product & demo

| # | Decision | Decision | Rationale |
| --- | --- | --- | --- |
| B1 | Demo runtime | Mock provider by default; real Sarvam only via `npm run start:live` or explicit sarvam mode with a key; `/health` exposes which | The evaluation must work with zero setup; the Sarvam integration must still be demonstrably real |
| B2 | Cost model | Ledger computes Sarvam page/token costs from the official price tables + `INFRA_PER_CASE_INR=3`; prints manual comparison from `docs/BUSINESS_CASE.md` §2 | Numbers are reproducible from the run itself, not asserted |
| B3 | Port | 4310 (non-privileged, unlikely to collide) | Arbitrary but fixed; documented everywhere |
| B4 | Gallery | `GET /api/gallery/samples` serves all 100 sample AnswerSpecs from `answers.mjs` | One endpoint proves the full dynamic-answer capability offline |

## Handoff decisions

- S9. Use Node.js 22.13.0 or later for [unflagged SQLite](https://nodejs.org/api/sqlite.html). PowerShell orchestrates optional Hindi regeneration to respect the Node module allowlist. Fixture and REST suites have dedicated files for independent phase checkpoints.
- E5. The enumerated B1–B11 checklist fixes scope. The five normal mock cases cover all eleven deliverables and twelve distinct answer types. The exact assertions in SAMPLE_DOCUMENTS §10 take precedence over shorter walkthrough highlights. Phase 2 creates fixtures before providers and pipeline tests.
- E6. Use synthetic mock payloads. No credentials or provider calls are needed for the offline gate. PRAMAAN_PROVIDER defaults to auto, which stays offline. The explicit start:live command overrides this choice for one server session. Explicit sarvam without a key fails configuration. The isolated live suite requires npm run test:live and a key. Never silently switch a failed live case to mock.
- P6. Classify every page for cost estimation. Bind Parse, translation, segmentation, partial failures and batch limits to API_CONTRACTS §§7–8. Default to one logical document per file. Use the same evidence aggregations regardless of director provider.
- T7. The blocking review queue and answer markers follow RULES_ENGINE §6. Every correction creates a fresh report revision. Retain originals as evidence records. Raw file retention is independent.
- B5. The fixed ledger examples in BUSINESS_CASE §2 are estimates for unmodified scenarios. Report live usage separately. The synthetic circular and clinical benchmarks are test policies only.

## Credit controls

E7. Use tests/spending.test.mjs with intercepted HTTP to exercise paid paths offline. Do not inject artificial delay. Live eval is fresh, requires a preflight budget, supports file and scenario filters, and stops on the first provider error. See README for commands.

P7. In the local single-user server, share identical in-flight jobs and retain up to 64 successful normalized results in memory for 15 minutes. Keep original job ids and record reuse. Never charge reused pages twice. Use deterministic intent matching before paid selection. Local corrections regenerate from reviewed evidence while preserving historical charges. Use the existing Sarvam model for live prose.

## Verification boundaries

The planning review covers 15 specifications plus README and AGENTS. The source tree starts with only these Markdown files. Phase 0 needs no API key. Phase 2 needs Windows PowerShell and Nirmala UI for regeneration. Phase 9 needs network access once to acquire the pinned assets and record their hashes. The completed mock build must work offline. Live integration requires credentials and credits. These are execution prerequisites. No vendor bytes, production credentials or operational approvals are part of this specification.
