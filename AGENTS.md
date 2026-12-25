# AGENTS.md — Binding instructions for the implementing agent

You are implementing **Pramaan** from the specification in `docs/`. The docs are
normative: where they conflict with your memory or habits, the docs win. Read them in
the order listed in `README.md` before writing any code.

## Hard constraints (never violate — evaluators will check)

1. **Zero runtime npm dependencies.** Node.js ≥ 22.13.0 built-ins only: `node:sqlite`,
   `node:fs`, `node:crypto`, `node:http`, `node:path`, `node:test`, `node:url`.
   No express, no pdfkit, no axios, no zod. The Sarvam calls are made with global
   `fetch` + `FormData`. If you think you need a package, you are missing a built-in
   or overcomplicating — re-read `docs/ARCHITECTURE.md`.
2. **No build step, no framework.** Frontend is plain HTML/CSS/JS served from disk.
   ECharts and Mermaid are vendored single files in `web/vendor/` (see
   `docs/FOLDER_STRUCTURE.md` for pinned download URLs and approximate sizes). Never reference a
   CDN at runtime.
3. **No API key in code or logs.** Read `SARVAM_API_KEY` from env/`.env` only
   (`src/config.mjs`). Mask it in audit details and health output.
4. **Mock/sarvam parity.** The pipeline never branches on provider kind. Both
   providers implement the interface in `docs/API_CONTRACTS.md` §2 and return
   identical normalized shapes. The mock provider is **deterministic**: it returns
   exactly the JSON in `samples/**/sidecar.json` — no randomness except the seeded
   degrade knobs described in `docs/SAMPLE_DOCUMENTS.md` §9.
5. **Provenance is never dropped.** Every extracted value keeps
   `{value, confidence, page, bbox_norm, span, status}` through every transform.
   `QC.CIT.01` gates this in the eval harness.
6. **Audit everything.** Every state-changing action calls `record()` from
   `src/audit.mjs` per the catalog in `docs/SECURITY_COMPLIANCE.md` §4. Never bypass
   it, not even in "quick" demo code.
7. **Time-sensitive rules use the case intake date**, not wall-clock time, so golden
   expectations are reproducible (see `docs/DECISIONS.md` §T3).

## Sarvam API rules (official docs — these override anything you remember)

Before writing Sarvam code, re-read:
https://docs.sarvam.ai/api/developer-tools/build-with-ai.md

- **Auth:** Document AI requires header `api-subscription-key` on every call
  (`Authorization: Bearer` is invalid there). Bad key → `401`; empty credits →
  `402 insufficient_quota_error`; over limit → `429` with `Retry-After`.
- **Endpoints (Document AI):**
  - `POST /doc-ai/v1/job/parse` — multipart `file`, `language` (BCP-47), `output_format`
    (`html` | `md` | `json`). ≤ 20 pages. Poll `GET /doc-ai/v1/job/{id}/status`;
    terminal states `completed | partially_completed | failed | rejected`; result via
    `GET /doc-ai/v1/job/{id}/results` or `GET /doc-ai/v1/job/{id}/download-url`.
  - `POST /doc-ai/v1/job/extract` — multipart `file`, `schema` (JSON **string**),
    `language`, `output_format=json`, `mode` (`basic` | `advanced`), `model`
    (`sarvam-vision-v1`), `instructions` (≤ 8000 chars), `auto_orient`. ≤ 500 pages.
    Exactly one of `schema`/`config_id` and one of `file`/`upload_ids`.
  - `POST /doc-ai/v1/job/split`, `POST /doc-ai/v1/job/classify`.
  - Response of extract results: `{result, annotations, source_map, documents, usage,
    version}` where `annotations` mirrors `result` with `{confidence, sources:
    [{page_num, document_id, filename, bbox_norm: [x1,y1,x2,y2]}]}`. Absent field →
    `null` in result, confidence `0`, no sources.
- **LLM (Token Factory):** `POST https://api.sarvam.ai/v2/chat/completions`, header
  `api-subscription-key`, OpenAI-compatible body, `model: "sarvam-105b"` explicit,
  `response_format: {type:"json_object"}` when JSON is required. Prices ₹10/₹25 per
  1M in/out tokens (introductory) — used by the cost ledger.
- **Retries:** `429` → wait `Retry-After`; `5xx` → backoff 1s then 2s, max 3 total tries;
  `402` → fail fast with clear error. Send `Idempotency-Key` on extract submissions.
- Language codes: `hi-IN`, `en-IN`, … full table in the docs. Odia is `od-IN` on
  Document AI. `output_format="md"` not `"markdown"`. Always pass `language`
  explicitly (default `indic` is for unknown scripts).
- Pricing (per page, pay-as-you-go, INR, excl. GST): Parse ₹0.50, Extract basic
  ₹1.00, Extract advanced ₹2.50, Split ₹0.75, Classify ₹0.50. Used by `src/config.mjs`.

## Verification gates (run at final handoff, with interim checks per phase)

```bash
npm test        # all unit + integration tests green (docs/TEST_PLAN.md §4)
npm run eval    # reports/eval-report.md regenerated, all gates green, exit 0
npm run demo    # terminal demo completes, prints all 11 domain outputs (B1–B10 plus B11) + cost table
npm start       # web app serves UI; manual pass per docs/DEMO_SCRIPT.md
```

`npm run eval` exit code must be 0 with: per-document field F1 ≥ 0.99 (mock),
citation coverage 100%, review-routing recall 100%, audit chain OK.

## Style rules

- Plain ESM (`"type": "module"`), no transpilers, no TypeScript.
- Identifiers/comments/docs in English; user-facing narratives may be English or
  Hindi (correct Devanagari).
- No dead code, no TODOs in shipped files, no speculative abstractions. Three similar
  lines beat a premature helper.
- Comments only where the *why* is non-obvious (Sarvam quirks, audit invariants).
