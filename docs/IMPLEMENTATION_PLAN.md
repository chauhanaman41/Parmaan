# Implementation Plan — the master build document

Build **exactly in this order**. Each phase lists its inputs (which spec docs are
normative for it) and its checkpoint (a command that must pass before moving on).
Do not skip phases, do not reorder. All design decisions are already made — see
`docs/DECISIONS.md`; if you feel a decision is missing, it is covered there or in
the referenced doc.

Use mock mode and isolated test storage for checkpoints unless explicitly running the live checks. Phase 2 supplies fixtures before their first consumer. Keep mock tests isolated from the key-enabled live suite. Run the full AGENTS gate in Phase 10.

## Phase 0 — Scaffold (30 min)

**Inputs:** `docs/FOLDER_STRUCTURE.md` §1–2, `docs/DECISIONS.md`.

Create the full directory tree (empty dirs included), `package.json` with scripts
`start | test | eval | demo | gen-samples` and **no dependencies**, `.env.example`,
`.gitignore` (ignore `data/`, `reports/`, `.env`), and `src/config.mjs` +
`src/util.mjs` per FOLDER_STRUCTURE §2–3.

**Checkpoint:** `node -e "import('./src/util.mjs').then(m=>console.log(m.sha256('pramaan').length,m.id('t').startsWith('t_')))"`
prints `64 true`; `node -e "import('./src/config.mjs').then(m=>console.log(m.providerMode()))"` prints `mock`.

## Phase 1 — Audit ledger (1 h) — the regulated core, built first

**Inputs:** `docs/SECURITY_COMPLIANCE.md` §2, §4; `docs/API_CONTRACTS.md` §4;
`docs/FOLDER_STRUCTURE.md` §3 (`src/audit.mjs`).

Implement `src/audit.mjs`: SQLite `audit` table + hash chain (`hash = SHA-256(seq ‖
ts ‖ actor ‖ action ‖ target ‖ detail_json ‖ prev_hash)`), `record()`,
`verifyChain()`, `list()`, `count()`, DB path overridable via `PRAMAAN_DB_PATH` env
(for tests). Then `tests/audit.test.mjs`: append → verify ok; flip one byte in a
row's `detail_json` → `verifyChain()` reports that exact `seq`; delete a row → broken;
determinism: same inputs → same hashes.

**Checkpoint:** `npm test` green (audit suite only).

## Phase 2 — Sample documents + generators (3–4 h)

**Inputs:** `docs/SAMPLE_DOCUMENTS.md` (all content, all numbers — copy them
verbatim; the golden tests depend on exact values), `docs/FOLDER_STRUCTURE.md` §5.

1. `tools/gen-pdf.mjs` — minimal pure-JS PDF writer (single font Helvetica, text +
   lines/rects for form boxes and table rules; produce valid PDFs that open in a
   viewer). No dependencies.
2. `tools/render-hindi.ps1` + `tools/gen-hindi.mjs` — render Devanagari PNGs with
   Windows PowerShell + System.Drawing using `Nirmala UI` (present on Windows);
   output 1000×1400 PNGs.
3. `tools/gen-samples.mjs` — consumes the rendered Hindi PNGs and generates the remaining documents in SAMPLE_DOCUMENTS §2–6
   (PDFs) plus `sidecar.json` (mock payloads — the exact extracted values)
   and `golden.json` (expected values + expected flags). **Generated artifacts are
   committed to `samples/`** so the demo never needs to regenerate them.

**Checkpoint:** `npm run gen-samples` completes; all files exist with the
expected page counts and SHA-256 hashes matching a second generation on the same host; `npm test` green including `tests/samples.test.mjs`.

## Phase 3 — Providers (2–3 h)

**Inputs:** `docs/API_CONTRACTS.md` §2–3 and §8; `AGENTS.md` Sarvam rules;
`docs/SAMPLE_DOCUMENTS.md` §7–10 (payloads and degradation); `docs/DECISIONS.md` §P1–P5.

1. `src/providers/mock.mjs` — deterministic: resolves the sidecar for a file by
   relative path + `sha256` fallback, applies `degrade` knobs (confidence overrides),
   returns normalized shapes for `classify | extract | parse | translate | split`
   without artificial delay.
2. `src/providers/sarvam.mjs` — real endpoints via `fetch`; job submit → poll
   (5 s interval, 30 min cap) → results/download; `401/402/429/5xx` handling and
   `Idempotency-Key` per AGENTS.md; annotation normalization (`annotations` →
   evidence shape); enforce P5 input limits.
3. `src/providers/llm.mjs` — `reason(task, evidence, ctx)`; real: `/v2/chat/completions`
   with `sarvam-105b` and `response_format: json_object` where JSON is needed; mock:
   deterministic template functions. Tasks: `narrative`, `director_pick`,
   `notice_explain`, `summarize`, `translate` (see `docs/DECISIONS.md` §L1 for exact
   behavior per task).
4. `tests/providers.test.mjs` — mock returns sidecar content exactly; degrade knobs
   change confidence only; normalized shape invariants hold; use stubbed HTTP responses for transport tests. Live checks belong to Phase 6.

**Checkpoint:** `npm test` green.

## Phase 4 — Schemas + evidence store + rules (3–4 h)

**Inputs:** `docs/EXTRACTION_SCHEMAS.md` (all 12 schemas inline — transcribe them
verbatim), `docs/RULES_ENGINE.md` (every rule's check logic), `docs/ARCHITECTURE.md`
§3 (evidence shape), `docs/DECISIONS.md` §T4–T6, §T1–T3.

1. `src/schemas.mjs` — `SCHEMAS` map keyed by the 12 doc-type keys, each entry
   `{schema, instructions, mode, language}` exactly as EXTRACTION_SCHEMAS §3–5.
   `tests/schemas.test.mjs` validates programmatically: root object, non-empty
   properties, arrays have items, every field has a description, enum values
   present, nesting ≤ 12, JSON length < 1 MiB, all 12 keys present.
2. `src/evidence.mjs` — SQLite tables `cases | documents | evidence | flags | answers`
   per FOLDER_STRUCTURE §3; `createCase/addDocument/addEvidence/addFlags/setReport/
   getCase/getEvidenceByCase/…`; normalization helpers (dates, amounts) live in util.
3. `src/rules.mjs` — engine (`runRules(domain, store, {intakeDate})` → flags, dedup by
   `(rule_id, subject, sorted evidence_ids)`) + full catalog with the check logic from
   RULES_ENGINE §3, including benchmark tables for `INS.CLM.10` and the RBI clause
   → checker mapping. `tests/rules.test.mjs`: **one pass case and one fail case per
   rule** (construct minimal evidence stores inline).

**Checkpoint:** `npm test` green; rule count in test output = 35.

## Phase 5 — Answer registry + director (3 h)

**Inputs:** `docs/ANSWER_TYPES.md` (ids 1–100, categories, data shapes, selection
rules, renderer map), `docs/API_CONTRACTS.md` §5.

1. `src/answers.mjs` — 100-entry `ANSWER_TYPES` registry (id, name, category,
   `when` trigger hints, data spec, renderer hint) + `sampleData` for each (the
   gallery data — use the data in ANSWER_TYPES or sensible equivalents) +
   `validateAnswerSpec(spec)` (structural check against the data spec).
2. `src/director.mjs` — intent detection (mock: keyword rules per ANSWER_TYPES
   selection table; real: LLM `director_pick` with the type list + trigger hints,
   constrained JSON), data builders (aggregations over evidence: trend series,
   breakdowns, flows, matrices), AnswerSpec assembly with provenance, confidence
   (mean of cited evidence confidences), review_required flag; **invalid spec →
   fallback to type 1 summary-table** with validated evidence (never render a broken answer).
3. `tests/director.test.mjs` — each intent keyword → documented type; unknown
   intent → type 1 fallback; validation rejects malformed specs; `tests/gallery.test.mjs`
   — 100 entries, ids 1–100 contiguous, each with name/category/sample, sample
   passes `validateAnswerSpec`.

**Checkpoint:** `npm test` green.

## Phase 6 — Pipeline + domain report builders (4 h)

**Inputs:** `docs/ARCHITECTURE.md` §4, §6; `docs/SAMPLE_DOCUMENTS.md` §1–10 (the eleven
challenge outputs and their expected content); `docs/API_CONTRACTS.md` §1 (Case/Report
shapes).

1. `src/pipeline.mjs` — `runCase(caseId)`: classify → extract per doc (schema,
   mode, language from schemas.mjs) → evidence store → rules → domain report
   builder → director answers → report; cost ledger (pages × price table +
   estimated LLM tokens × price + infra constant from config); audit events at every
   step per SECURITY_COMPLIANCE §4; status transitions `intake → running →
   completed | review_needed | failed`.
2. `src/domains/banking.mjs` — outputs: underwriting checklist (type 1), KYC
   cross-doc matrix (type 3), statement analysis (types 5, 18, 62, 34 and Hindi salary trend 23 + flags), RBI
   circular compliance (type 1 with pass/fail/needs_review + clause citations).
3. `src/domains/insurance.mjs` — claims intake table (1), validation with waterfall
   (39), policy-vs-claim comparison matrix (3), fraud flag list with citations and bill comparison (11).
4. `src/domains/legal.mjs` — contract clause table (1) + risk quadrant (100),
   case-file summary (1 + timeline 88), plain-language notice explanation (type 1 with narrative, Hindi when document is Hindi).
5. `tests/pipeline.test.mjs` — run every golden sample end-to-end (mock): status
   `review_needed`, report contains the expected answer types, flags match
   `expected_flags` in golden.json exactly, every value cited, cost > 0, review
   queue contains the expected review_required flags. Add `tests/sarvam.test.mjs` per TEST_PLAN §4.

**Checkpoint:** `npm test` green.

## Phase 7 — Eval harness (2 h)

**Inputs:** `docs/TEST_PLAN.md` §2–3, §5.

`eval/harness.mjs`: for each golden sample — run pipeline (mock), field-level
precision/recall/F1 vs golden (using the normalization rules in TEST_PLAN §2 step 2),
citation coverage (100% gate), review-routing recall on injected degradations
(100% gate), audit chain verify before/after, narrative citation check
(`QC.EVID.02`), calibration table; write `reports/eval-report.md`; exit 0/1.

**Checkpoint:** `npm run eval` exit 0; `reports/eval-report.md` shows all gates green.

## Phase 8 — REST API + server (2 h)

**Inputs:** `docs/API_CONTRACTS.md` §1 (endpoint-by-endpoint), §6 (errors).

`src/api.mjs` + `src/server.mjs` per FOLDER_STRUCTURE §3: all endpoints including
multipart upload, `/api/gallery`, `/api/demo/{scenario}`, review actions, audit
verify, `/health` (reports provider + llm kind + chain ok). Server binds
`127.0.0.1:4310`, serves `web/` statically with correct MIME types for `.js`, `.css`,
`.json`, `.geojson`.

Add `tests/api.test.mjs` per TEST_PLAN §4. Start the server before checking health.

**Checkpoint:** `curl.exe http://127.0.0.1:4310/health` returns `{ok:true, provider:"mock",
llm:"rules", audit_chain_ok:true}`.

## Phase 9 — Web UI (5–6 h)

**Inputs:** `docs/UI_SPEC.md` (normative), `docs/ANSWER_TYPES.md` renderer map,
`docs/FOLDER_STRUCTURE.md` §4 (vendor files to download — do this first).

Build `web/index.html`, `web/styles.css`, `web/app.js`, `web/render.js`. Implement
every renderer in the map (ECharts / Mermaid / custom HTML-SVG-canvas), the case
runner, the ask box, the gallery (all 100), review queue, audit tab, cost panel.
Vendor: echarts.min.js, mermaid.min.js, india-states.geojson (exact URLs in
FOLDER_STRUCTURE).

**Checkpoint:** manual pass per `docs/DEMO_SCRIPT.md` scenes 1–6; gallery renders
100/100 types without console errors.

## Phase 10 — Demo CLI + final gate (1 h)

1. `tools/demo.mjs` — terminal walkthrough: runs all scenarios headlessly, prints
   each domain's outputs (compact), the cost table (`docs/BUSINESS_CASE.md` §2
   numbers), audit summary, and eval pointer.
2. Full final gate: `npm test && npm run eval && npm run demo`, then `npm start` +
   manual UI pass, then a clean-checkout sanity check (fresh directory without `data/` or `.env`).

**Checkpoint:** finite commands exit 0 and server health passes; `reports/eval-report.md` all green; demo
prints all 11 outputs + cost comparison.

## Definition of done

- All 5 scenarios run end-to-end in mock mode (< 3 s each) and produce the eleven
  challenge outputs + the four cross-cutting outputs.
- `npm test` 0 failures; `npm run eval` all gates green; `npm run demo` exit 0.
- Gallery renders 100/100 answer types; ask-box answers adapt per intent.
- Real-mode code path exists and is exercised when `npm run test:live` is explicitly invoked with a key
  (at minimum: one live extract + one live chat call; documented in
  `docs/TEST_PLAN.md` §4 `sarvam.test.mjs`).
- Every evaluation criterion in `docs/EVALUATION_CHECKLIST.md` has a working
  demonstration.
