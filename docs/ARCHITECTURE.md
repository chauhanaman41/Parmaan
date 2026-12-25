# Architecture — Pramaan

## 1. Design principle: extraction-first, not retrieval-first

Standard RAG retrieves text chunks and asks an LLM to answer. That cannot verify
arithmetic, match names across documents, or prove where a value came from.
Pramaan inverts the flow:

```
          ┌────────────────────────── SARVAM DOCUMENT AI ──────────────────────────┐
DOCUMENTS │ classify → split → extract (typed schema, confidence + bbox sources)   │
  (PDF/   │        └────────────→ parse (full text, only when needed)              │
  PNG/JPG)│        └────────────→ translate (explanation in user's language)       │
          └─────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
                            ┌───────────────────────┐
                            │   EVIDENCE STORE      │   every fact: value, confidence,
                            │ (typed fields +       │   page, bbox_norm, span, status
                            │  annotations)         │
                            └──────────┬────────────┘
                                       │
                 ┌─────────────────────┼──────────────────────┐
                 ▼                     ▼                      ▼
        ┌─────────────────┐  ┌──────────────────┐  ┌────────────────────┐
        │  RULE ENGINE    │  │  REASONER        │  │  RESPONSE DIRECTOR │
        │ deterministic:  │  │  Sarvam 105B     │  │  picks 1..n of 100 │
        │ arithmetic,     │  │  over evidence   │  │  answer types per  │
        │ expiry, cross-  │  │  only; every     │  │  question/analysis │
        │ doc match, RBI  │  │  claim cited     │  └─────────┬──────────┘
        │ mapping, fraud  │  └────────┬─────────┘            │
        └────────┬────────┘           │                      │
                 ▼                    ▼                      ▼
        ┌───────────────────────────────────────────────────────────┐
        │  REPORT = list of AnswerSpecs (type + data + narrative +   │
        │  provenance + confidence + review flag)                    │
        └──────────────────────────┬────────────────────────────────┘
                                   │
             ┌─────────────────────┼───────────────────────┐
             ▼                     ▼                       ▼
     ┌──────────────┐   ┌───────────────────┐   ┌──────────────────────┐
     │ WEB RENDERER │   │  REVIEW QUEUE     │   │  AUDIT LEDGER        │
     │ ECharts +    │   │  low-confidence   │   │  append-only,        │
     │ Mermaid +    │   │  & conflict flags │   │  SHA-256 hash chain  │
     │ custom HTML  │   │  + human overrides│   │  (node:sqlite)       │
     └──────────────┘   └───────────────────┘   └──────────────────────┘
```

Every arrow that changes state writes an audit entry. Every value that survives to
the report keeps its citation per §10. Nothing is invented downstream of extraction.

## 2. Modules to build (all under `src/`, Node.js ESM, zero dependencies)

| Module | Responsibility |
| --- | --- |
| `server.mjs` | HTTP server, static files, routing → `api.mjs` |
| `api.mjs` | REST endpoints (cases, run, ask, review, audit, gallery, demo) |
| `config.mjs` | Env + `.env` loading, thresholds, model ids, endpoints |
| `util.mjs` | ids, SHA-256, JSON helpers, polling/backoff, safe JSON parse |
| `audit.mjs` | Append-only ledger; hash chain; verification |
| `evidence.mjs` | Evidence store (fields + annotations + flags + docs index) |
| `providers/sarvam.mjs` | Real Sarvam Document AI (classify/split/extract/parse/translate) + Token Factory chat |
| `providers/mock.mjs` | Deterministic provider reading `samples/**/sidecar.json` |
| `providers/llm.mjs` | LLM interface: Sarvam 105B (real) or rule-based reasoner (mock) |
| `schemas.mjs` | Sarvam Extract JSON schemas + instructions per document type |
| `rules.mjs` | Rule engine + catalog (id, condition, severity, evidence refs) |
| `answers.mjs` | Registry of 100 answer types: id, name, category, triggers, data spec, sample |
| `director.mjs` | Maps (question → intent) → answer type(s) → AnswerSpec, via LLM or rules |
| `pipeline.mjs` | Orchestrates a case: classify → extract → rules → reason → report |
| `domains/*.mjs` | Banking / insurance / legal output builders (11 challenge outputs) |
| `tools/gen-pdf.mjs` | Minimal pure-JS PDF writer (text + lines, Helvetica) |
| `tools/gen-hindi.mjs` | Renders Devanagari PNGs via PowerShell System.Drawing |
| `tools/gen-samples.mjs` | Generates sample documents + sidecar + golden JSON |
| `eval/harness.mjs` | Accuracy: field F1, citation coverage, review-routing recall, calibration |

## 3. The Evidence model (core contract)

```json
{
  "id": "ev_01hz…",
  "case_id": "case_01hz…",
  "doc_id": "doc_statement",
  "field_path": "transactions[3].amount",
  "value": 184500.0,
  "confidence": 0.97,
  "page": 2,
  "bbox_norm": [0.21, 0.44, 0.42, 0.47],
  "span": "₹ 1,84,500.00",
  "status": "ok",                 // ok | missing | low_confidence | unreadable | conflict | human_override
  "job_id": "2026…",              // Sarvam job id (or mock job id)
  "model": "sarvam-vision-v1",
  "mode": "basic",
  "language": "en-IN",
  "extracted_at": "2026-12-24T07:00:00Z"
}
```

Mapping from Sarvam Extract response: `annotations.<field>.confidence → confidence`,
`annotations.<field>.sources[] → {page: page_num, bbox_norm}`, `result.<field> → value`.
A `null` result with confidence 0 → `status: "missing"`. `pages_failed > 0` →
affected pages' fields → `unreadable`.

## 4. Pipeline (per case)

1. **Intake.** Files hashed; uploads staged per SECURITY_COMPLIANCE §2.
   `POST /api/cases` creates the case; audit entry `case.created`.
2. **Classify** (real: Sarvam Classify; mock: sidecar) → document type.
3. **Extract** per document with its schema from `schemas.mjs`
   (real: Sarvam Extract, `mode: basic|advanced` per type, `language` per document;
   mock: sidecar). Apply DECISIONS P5 to long inputs.
4. **Evidence store** — normalize annotations → evidence records; write
   `extraction.completed` audit entry with job ids and model versions.
5. **Rules** — run the catalog for the domain; produce flags with `rule_id` +
   `evidence_ids`; confidence banding assigns `review_required`.
6. **Reason** — domain report builder + director compose AnswerSpecs over evidence;
   narratives cite evidence ids. LLM used for: plain-language explanation, dynamic
   question answers, Hindi translation of explanations (real mode). Mock mode uses
   deterministic templates.
7. **Report** — ordered AnswerSpec list + flag list + review queue state.
8. **Post** — audit `case.completed`; cost ledger entry (pages × rate + tokens).

## 5. Dynamic answering (the 100 types)

`POST /api/cases/{id}/ask {question}` →
1. Director classifies intent (mock: keyword rules; real: Sarvam 105B with a typed
   choice from `answers.mjs` triggers + `response_format: json_object`).
2. Builds `data` for the chosen type from the evidence store using identical deterministic aggregation in both modes.
3. Returns AnswerSpec(s); renderer draws them client-side.

Gallery: `GET /api/gallery/samples` returns all 100 types with sample data (same registry),
so the full capability set is demonstrable offline.

## 6. Review routing (confidence bands)

```
field.confidence ≥ 0.90            → auto-accept (green)
0.60 ≤ confidence < 0.90           → accept + flag "low_confidence" (amber, spot-check)
confidence < 0.60 or unreadable    → REVIEW REQUIRED (red, blocks auto-decision)
cross-document conflict            → REVIEW REQUIRED (always)
rule flag severity critical        → REVIEW REQUIRED
```

Review actions: `approve` / `reject` / `correct(value)` per flag; every action is
audited with actor + timestamp; corrected values are re-cited as `human_override`
with the original extraction preserved.

## 7. Audit chain

Table `audit(seq INTEGER PK, ts, actor, action, target, detail_json, prev_hash, hash)`
where `hash = SHA-256(seq || ts || actor || action || target || detail_json || prev_hash)`.
`GET /api/audit/verify` recomputes the chain and reports the first break. Tampering
with any `detail_json` or deleting an interior row breaks verification (unit-tested).

## 8. Failure handling (real mode)

- Unrecovered `401/402/429/5xx` → mapped to `provider_error` flags on the case; pipeline
  continues with what completed; report marks affected fields `unreadable`.
- Poll with 5 s interval, 30 min cap; terminal states handled; `partially_completed`
  → pages_failed fields → `unreadable` evidence.
- Idempotency keys on extract submissions prevent double-charging on retry.

## 9. Directory layout

```
D:\Forge
├── docs/            normative specs (read first)
├── src/             backend
│   ├── providers/   sarvam.mjs, mock.mjs, llm.mjs
│   └── domains/     banking.mjs, insurance.mjs, legal.mjs
├── web/             index.html, app.js, render.js, styles.css, vendor/
├── samples/         banking/ hindi_stmt/ insurance/ legal_contract/ hindi_notice/  (pdf/png + sidecar.json + golden.json)
├── eval/            harness.mjs → reports/eval-report.md
├── tests/           node --test
├── data/            runtime DB + uploaded originals (gitignored)
└── tools/           sample generators
```

## 10. Evidence and citation invariants

Use schema-relative indexed paths without a type prefix. Keep all sources in sources[], with first valid source projected to page and bbox_norm. Preserve region_norm as a labeled wider region when supplied in place of a box. Validate one-based pages and 0 ≤ x1 < x2 ≤ 1, 0 ≤ y1 < y2 ≤ 1. Preserve the original printed span where available. If the provider supplies only a value and geometry, display the extracted value as span with span_kind extracted_value, never as a verbatim quote. See [Extract response fields](https://docs.sarvam.ai/doc-ai/extract/response-format).

Represent missing and unreadable fields explicitly with nullable page, box and span and confidence zero. Preserve any raw candidate on the source record for review. Quarantine non-null candidates lacking valid source geometry under QC.CIT.01. Withhold their values from published answers, block completion and fail the coverage gate. If failed pages are unidentified, retain verified sourced fields and mark unresolved inputs unreadable. Citation coverage counts all non-null extracted facts and derived factual claims, including withheld uncited candidates as failures. Absence markers, inventory, workflow metadata, configured thresholds and costs have explicit document, rule or ledger references. They never receive invented page boxes. Use the same bindings for tables, charts and prose.
