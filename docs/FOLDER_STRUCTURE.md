# Folder Structure — the exact tree to build

Create every file below. Paths are relative to `D:\Forge`. Files marked **normative**
have their required behavior specified in the referenced doc; this document fixes
their exact location, exports and responsibilities. Do not add files not listed here;
if you believe one is needed, add it to this doc too and explain why in
`docs/DECISIONS.md`.

```
D:\Forge
├── README.md                        (handoff and status)
├── AGENTS.md                        (exists — binding rules)
├── package.json                     scripts only: start|test|eval|demo|gen-samples, type:module, no deps
├── .env.example                     keys: SARVAM_API_KEY, PRAMAAN_PROVIDER, SARVAM_BASE_URL,
│                                    SARVAM_VISION_MODEL, SARVAM_LLM_MODEL, AUTO_TRUST, REVIEW_BAND,
│                                    HOST, PORT, SARVAM_RETAIN_RAW, PRAMAAN_DB_PATH
├── .gitignore                       data/ reports/ .env *.log node_modules/
├── docs/                            (normative specs, update only for documented changes and vendor hashes)
├── src/                             backend — all ESM, zero deps
│   ├── config.mjs
│   ├── util.mjs
│   ├── audit.mjs
│   ├── evidence.mjs
│   ├── schemas.mjs
│   ├── rules.mjs
│   ├── answers.mjs
│   ├── director.mjs
│   ├── pipeline.mjs
│   ├── api.mjs
│   ├── server.mjs
│   ├── providers/
│   │   ├── mock.mjs
│   │   ├── sarvam.mjs
│   │   └── llm.mjs
│   └── domains/
│       ├── banking.mjs
│       ├── insurance.mjs
│       └── legal.mjs
├── web/                             frontend — no build step
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── render.js
│   └── vendor/
│       ├── echarts.min.js           (download, see §4)
│       ├── mermaid.min.js           (download, see §4)
│       └── india-states.geojson     (download, see §4)
├── samples/
│   ├── banking/
│   │   ├── loan_application.pdf
│   │   ├── pan_card.pdf
│   │   ├── bank_statement.pdf
│   │   ├── payslip.pdf
│   │   ├── sanction_letter.pdf
│   │   ├── rbi_circular.pdf
│   │   ├── sidecar.json
│   │   └── golden.json
│   ├── hindi_stmt/
│   │   ├── bank_statement_hi.png
│   │   ├── loan_application_hi.png
│   │   ├── sidecar.json
│   │   └── golden.json
│   ├── insurance/
│   │   ├── policy_schedule.pdf
│   │   ├── claim_form.pdf
│   │   ├── medical_bill_1.pdf
│   │   ├── medical_bill_2.pdf
│   │   ├── sidecar.json
│   │   └── golden.json
│   ├── legal_contract/
│   │   ├── service_agreement.pdf
│   │   ├── court_order.pdf
│   │   ├── sidecar.json
│   │   └── golden.json
│   ├── hindi_notice/
│   │   ├── legal_notice_hi.png
│   │   ├── court_order.pdf
│   │   ├── sidecar.json
│   │   └── golden.json
│   └── index.json                   scenario registry for /api/demo and tools/demo.mjs
├── tools/
│   ├── gen-pdf.mjs                  pure-JS PDF writer (no deps)
│   ├── render-hindi.ps1             PowerShell System.Drawing Devanagari renderer
│   ├── gen-hindi.mjs                writes Hindi layout for PowerShell
│   ├── gen-samples.mjs              generates all samples + sidecar + golden (committed)
│   └── demo.mjs                     terminal demo (npm run demo)
├── eval/
│   └── harness.mjs                  npm run eval → reports/eval-report.md
├── tests/
│   ├── samples.test.mjs
│   ├── api.test.mjs
│   ├── audit.test.mjs
│   ├── providers.test.mjs
│   ├── schemas.test.mjs
│   ├── rules.test.mjs
│   ├── director.test.mjs
│   ├── gallery.test.mjs
│   ├── pipeline.test.mjs
│   ├── spending.test.mjs
│   └── sarvam.test.mjs
├── reports/                         (generated, gitignored) eval-report.md
└── data/                            (generated, gitignored) pramaan.db + uploaded originals
```

## §1 `package.json`

```json
{
  "name": "pramaan",
  "version": "1.0.0",
  "type": "module",
  "private": true,
  "engines": { "node": ">=22.13.0" },
  "scripts": {
    "start": "node src/server.mjs",
    "start:live": "node src/server.mjs --live",
    "test:live": "node --test tests/sarvam.test.mjs",
    "test": "node --test",
    "eval": "node eval/harness.mjs",
    "demo": "node tools/demo.mjs",
    "gen-samples": "powershell.exe -NoProfile -File tools/render-hindi.ps1 && node tools/gen-samples.mjs"
  }
}
```
Generation runs under Windows PowerShell with Nirmala UI. Stop with a nonzero exit on any layout or rendering error. All runtime commands are platform independent. No `dependencies` / `devDependencies` sections at all.

## §2 `src/config.mjs`

Loads `.env` if present (never overrides real env vars). Exports: `ROOT_DIR`,
`DATA_DIR`, `SAMPLES_DIR`, `REPORTS_DIR`, `WEB_DIR`, `SARVAM_API_KEY`,
`SARVAM_BASE_URL` (default `https://api.sarvam.ai`), `SARVAM_VISION_MODEL`
(default `sarvam-vision-v1`), `SARVAM_LLM_MODEL` (default `sarvam-105b`), `HOST`
(`127.0.0.1`), `PORT` (4310), `AUTO_TRUST` (0.90), `REVIEW_BAND` (0.60),
`RETAIN_RAW` (from SARVAM_RETAIN_RAW, default 0), `providerMode()` (`auto` → `mock`, explicit live session requires key),
price tables `SARVAM_PRICES = {parse:0.5, extract_basic:1.0, extract_advanced:2.5,
split:0.75, classify:0.5, translate_per_1000_chars:5}`, `SARVAM_LLM_PRICE_IN=10`, `SARVAM_LLM_PRICE_OUT=25`,
`INFRA_PER_CASE_INR=3`. Creates `data/` and `reports/` on import.

## §3 `src/*.mjs` — required exports (normative)

| File | Must export | Notes |
| --- | --- | --- |
| `util.mjs` | `id(prefix)`, `sha256`, `sha256File`, `sha256FileBuf`, `nowIso`, `sleep`, `poll(getStatus,{intervalMs,timeoutMs,isTerminal})`, `safeJsonParse`, `normString`, `normDate`, `normAmount`, `normValue`, `valuesEqual(a,b,{tolerance})`, `inr(n)`, `deepGet`, `flatten`, `median`, `sum`, `parseMultipartBody` | Normalization semantics in `docs/TEST_PLAN.md` §2 step 2 |
| `audit.mjs` | `record(actor,action,target,detail)`, `verifyChain()`, `list(target?,{limit})`, `count()`, `resetForTest()`, `db` (shared SQLite connection) | Hash-chain per `docs/SECURITY_COMPLIANCE.md` §2; DB path from `PRAMAAN_DB_PATH` env or `data/pramaan.db` |
| `evidence.mjs` | `createCase({name,domain,intake_date})`, `addDocument(doc)`, `addEvidence(records[])`, `addFlags(flags[])`, `setReport(caseId,report)`, `setCaseStatus(caseId,status)`, `getCase(caseId)`, `getDocuments(caseId)`, `getEvidenceByCase(caseId)`, `getFlags(caseId)`, `updateFlag(flagId,{status,resolved_by,resolved_at,resolution_note,corrected_value})` | Tables per `docs/ARCHITECTURE.md` §3, §10 + `docs/API_CONTRACTS.md` §1, §7; corrections create new evidence with `status:"human_override"` + `replaces` link |
| `schemas.mjs` | `SCHEMAS` (map of 12 keys), `schemaFor(docType)`, `ALL_INSTRUCTIONS` | Transcribe verbatim from `docs/EXTRACTION_SCHEMAS.md` §3–5 |
| `rules.mjs` | `RULES` (catalog), `runRules(domain, store, {intakeDate})`, `BENCHMARKS` | Logic from `docs/RULES_ENGINE.md` §3 |
| `answers.mjs` | `ANSWER_TYPES` (100 entries), `validateAnswerSpec(spec)`, `sampleAnswerSpec(typeId)` | From `docs/ANSWER_TYPES.md` |
| `director.mjs` | `directAnswers(question, store, ctx)`, `detectIntent(question)` | Selection rules in `docs/ANSWER_TYPES.md` "Selection rules"; fallback type 1 |
| `pipeline.mjs` | `runCase(caseId)`, `createCaseAndRun({name,domain,files,sample,degrade})` | Flow per `docs/ARCHITECTURE.md` §4; cost ledger per `docs/BUSINESS_CASE.md` §2 |
| `api.mjs` | `createRouter({pipeline,evidence,audit})` → `async handle(req,res)` | All endpoints in `docs/API_CONTRACTS.md` §1 |
| `server.mjs` | (entrypoint) | Binds `HOST:PORT`; static `web/` with MIME map `{html,css,js,json,geojson,png,pdf,svg}`; routes `/api/*` to router; `/health` |
| `providers/mock.mjs` | `classify,extract,parse,translate,split`, `kind="mock"` | Sidecar resolution per `docs/SAMPLE_DOCUMENTS.md` §6 |
| `providers/sarvam.mjs` | same interface, `kind="sarvam"` | Per AGENTS.md Sarvam rules |
| `providers/llm.mjs` | `reason(task,evidence,ctx)`, `kind` | Tasks per `docs/DECISIONS.md` §L1 |
| `domains/banking.mjs` | `buildReport(store, ctx)` → `{answers,flags}` | Outputs per `docs/SAMPLE_DOCUMENTS.md` §2–3 |
| `domains/insurance.mjs` | same | Outputs per §4 |
| `domains/legal.mjs` | same | Outputs per §5–6 |

## §4 `web/vendor/` — pinned sources and checks

| File | URL | Expected size | SHA-256 (vendored) |
| --- | --- | --- | --- |
| `echarts.min.js` | `https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js` | ≈ 1.0 MB | `e84270bd0cd5bdf60fefc26d00c2a391cb2e81f4d26a7a9ee16185a54773a3cf` |
| `mermaid.min.js` | `https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js` | ≈ 3.3 MB | `61b335a46df05a7ce1c98378f60e5f3e77a7fb608a1056997e8a649304a936d6` |
| `india-states.geojson` | `https://raw.githubusercontent.com/udit-001/india-maps-data/2884453/geojson/india.geojson` | ≈ 4.0 MB (district-level; group to states by `st_nm` at load time) | `e724c14bc5ee68bcdd6cee8c89222b80cb61e180e55c1dab3d067f09b3b9dc8f` |

All three vendored (8,455,624 bytes total). Unpkg fallback not needed — all returned HTTP 200. Versions confirmed 5.5.1 / 10.9.1; GeoJSON is a `FeatureCollection` of 760 district features with `st_nm` and Polygon/MultiPolygon geometry across 36 states/UTs.

Sizes are approximate sanity checks. Verify script versions, offline loading and 100 gallery renders. Verify the map is a FeatureCollection with st_nm and Polygon or MultiPolygon geometry. Group to named MultiPolygon features and label this historical map illustrative. Record SHA-256 digests in this section when vendoring.

If a download fails during implementation, retry with `curl.exe -fL` and then the identical version and path under `https://unpkg.com/` for the two JS assets. The files must be
committed so the demo works offline. Never reference CDNs from `index.html`.

## §5 `samples/` — content is specified in `docs/SAMPLE_DOCUMENTS.md`

Every `sidecar.json` and `golden.json` must match that doc **verbatim** (numbers,
names, flags). `samples/index.json`:

```json
{
  "scenarios": [
    { "id": "loan",         "domain": "banking",  "dir": "samples/banking",        "name": "Loan file — underwriting review" },
    { "id": "hindi_stmt",   "domain": "banking",  "dir": "samples/hindi_stmt",     "name": "Hindi statement + KYC bundle" },
    { "id": "claim",        "domain": "insurance","dir": "samples/insurance",      "name": "Health insurance claim" },
    { "id": "contract",     "domain": "legal",    "dir": "samples/legal_contract", "name": "Contract review + case file" },
    { "id": "hindi_notice", "domain": "legal",    "dir": "samples/hindi_notice",   "name": "Hindi legal notice + explanation" }
  ]
}
```

## §6 Generated PDFs and PNGs

`tools/gen-pdf.mjs` produces single-font (Helvetica) text PDFs with lines/rects —
sufficient for realistic form/table mock-ups; they must open in any PDF viewer.
`tools/render-hindi.ps1` calls `node tools/gen-hindi.mjs` for a UTF-8 layout in `data/`, then renders it (System.Drawing, font
`Nirmala UI`, Devanagari) to produce 1000×1400 PNGs. Generated files are **committed**;
regeneration is optional and must be byte-identical in content (timestamps excluded —
PDFs must not embed build time; use a fixed `/CreationDate`).
