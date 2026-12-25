# API Contracts — REST + internal interfaces (normative)

The implementing agent builds `src/api.mjs` (REST), `src/providers/*` (provider
interfaces), `src/audit.mjs` (ledger) to match this document exactly. If the code
and this doc disagree, fix the code — and update both only after adding the change
to `docs/DECISIONS.md`. All timestamps ISO-8601 UTC. All ids: `case_…`, `doc_…`,
`ev_…`, `flag_…`, `ans_…`, `job_…` (opaque internal strings, provider job_id values retain their external format).

## 1. REST API (base: `http://127.0.0.1:4310`)

### `POST /api/cases`
Body (multipart or JSON): `{ name, domain?: "banking|insurance|legal|auto", files?: [{name, dataBase64, language, bundle?, group?, start_page?}], sample?: "loan"|"claim"|"contract"|"hindi_stmt"|… }`
→ `201 { case: Case }`

**Case object:**
```json
{
  "id": "case_…", "name": "…", "domain": "banking",
  "status": "intake | running | completed | review_needed | failed",
  "documents": [ { "id": "doc_…", "filename": "…", "type": "bank_statement",
                   "language": "hi-IN", "pages": 2, "sha256": "…",
                   "job_id": "…", "model": "sarvam-vision-v1", "mode": "advanced" } ],
  "intake_date": "2026-12-24", "stage": "classify", "created_at": "…", "completed_at": null,
  "summary": { "fields_extracted": 12, "flags": 3, "review_required": 1,
               "avg_confidence": 0.94, "cost_inr": 18.025, "manual_cost_inr": 500,
               "time_saved_min": 42 }
}
```

### `POST /api/cases/{id}/run`
Runs the pipeline (§4 of ARCHITECTURE). Idempotent: a completed or review_needed case returns the
stored report. → `200 { case, report: Report }`

**Report:**
```json
{
  "case_id": "case_…",
  "answers": [ AnswerSpec… ],        // ordered, rendered top to bottom
  "flags": [ Flag… ],
  "review_queue": [ Flag… ],         // open review_required flags only
  "audit_entries": 42,
  "cost": { "pages": 7, "classify_inr": 3.5, "extract_inr": 11.5, "parse_inr": 0,
            "split_inr": 0, "translate_inr": 0, "input_tokens": 1500, "output_tokens": 400,
            "estimated": true, "llm_inr": 0.025, "infra_inr": 3, "total_inr": 18.025, "currency": "INR" }
}
```

### `POST /api/cases/{id}/ask`
Body: `{ question: "…", translate_document_id?, target_language? }` → `200 { answers: [ AnswerSpec… ] }`.
The director decides the type(s) (§5 ARCHITECTURE). Unknown intent → one
`summary-table` answer with a `narrative` explaining what was found.

### `GET /api/cases/{id}` → `200 { case, report? }`

### `POST /api/cases/{id}/review`
Body: `{ flag_id, action: "approve"|"reject"|"correct", evidence_id?, value?: any, note? }`
→ `200 { flag }`. Recomputes report after corrections. Every action audited
(`actor: "reviewer"`).

### `GET /api/cases/{id}/audit` → `200 { entries: [AuditEntry…], chain_ok: bool }`

### `GET /api/audit/verify` → `200 { ok: bool, broken_at: seq|null, entries: n }`

### `GET /api/gallery` → `200 { types: [ {id, name, category, when} … ] }`
### `GET /api/gallery/{id}` → `200 { type: … , sample: AnswerSpec }`
### `GET /api/gallery/samples` → `200 {samples: AnswerSpec[]}` containing all 100 sample AnswerSpecs (the gallery page uses this).

### `GET /api/demo` → `200 { scenarios: [{id, name, description, domain, files}] }`
### `POST /api/demo/{scenario}` → runs the scenario end-to-end → `200 { case, report }`

### `GET /health` → `200 { ok: true, provider: "mock"|"sarvam", llm: "rules"|"sarvam-105b", audit_chain_ok: bool }`

## 2. Provider interface (Document AI)

```js
// src/providers/sarvam.mjs and src/providers/mock.mjs must both export:
export async function classify(file, opts)     // → { type, confidence, reasoning?, review_flag?, job_id }
export async function extract(file, schema, opts) // → { result, annotations, source_map, documents, usage, job_id }
export async function parse(file, opts)        // → { markdown?, html?, pages: [{page, blocks}], job_id }
export async function translate(file, opts) // → { translated, job_id? }
export async function split(file, opts)        // → { segments: [{start,end,type}] }
export const kind = "mock" | "sarvam";         // which implementation is active
```

`opts = { language, mode, instructions, output_format, idempotency_key, categories?, target_language?, page_offset?, degrade? }`.
Both providers return the **same normalized shapes**; the pipeline never branches on
`kind`. Mock reads `samples/**/sidecar.json` (deterministic); Sarvam calls the REST
endpoints with `api-subscription-key`, polls status every 5 s, handles
`completed/partially_completed/failed/rejected`, `401/402/429/5xx` per AGENTS.md.

## 3. LLM interface

```js
// src/providers/llm.mjs
export async function reason(task, evidence, ctx) // → { text?, json? } 
// task ∈ {"narrative","director_pick","notice_explain","summarize","translate"}
// real: POST /v2/chat/completions, model sarvam-105b, response_format json_object when json needed
// mock: deterministic template functions; MUST return the same field names
export const kind = "rules" | "sarvam-105b";
```

## 4. Audit entry

```json
{ "seq": 1, "ts": "2026-12-24T07:00:00.000Z", "actor": "pipeline|reviewer|system",
  "action": "case.created|doc.classified|extraction.completed|rules.run|answer.generated|
            |review.approved|review.corrected|export.created|case.completed",
  "target": "case_…|doc_…|flag_…", "detail": { … },
  "prev_hash": "…", "hash": "…" }
```
`hash = SHA-256(seq ‖ ts ‖ actor ‖ action ‖ target ‖ JSON(detail) ‖ prev_hash)`, hex.

## 5. AnswerSpec + Flag + Evidence

Defined in `docs/ARCHITECTURE.md` §3, `docs/RULES_ENGINE.md` §1–2,
`docs/ANSWER_TYPES.md`. These three are the canonical shapes used by all modules.

## 6. Error envelope

```json
{ "error": { "code": "CONFLICT|NOT_FOUND|INVALID_INPUT|PROVIDER_ERROR|UNAUTHORIZED|INSUFFICIENT_CREDITS|RATE_LIMITED|INTERNAL",
             "message": "…", "request_id": "…" } }
```
HTTP: 400 INVALID_INPUT, 401 UNAUTHORIZED, 402 INSUFFICIENT_CREDITS, 404 NOT_FOUND,
409 CONFLICT, 429 RATE_LIMITED, 502 PROVIDER_ERROR, 500 INTERNAL.

## 7. Intake, persistence and lifecycle

- GET /api/cases returns 200 {cases: Case[]} newest first. GET /api/audit returns 200 {entries: AuditEntry[], chain_ok: boolean} for the latest 100 events. POST /api/cases/{id}/export returns the current UTF-8 JSON report as an attachment and audits its digest. GET case also includes evidence and prior questions with answers. Gallery samples is a literal route before numeric ids. Numeric 100 always returns the quadrant.
- Require a name and exactly one of a scenario or 1–20 files. Multipart uses repeated files parts with ordered metadata in a JSON manifest field. Require en-IN or hi-IN for uploads. Limit request body to 50 MiB. Accept PDF, PNG and JPEG by signature and extension. Reject invalid metadata, duplicate names, paths, unsupported domains and unknown mock files with 400. Derive demo descriptions and file lists from SAMPLE_DOCUMENTS §1 and the scenario directory. Use the sample intake date or persist the UTC creation date once for uploads.
- POST run waits for completion. The UI creates a case first, starts run and polls GET case every second while pending. Stages are intake, classify, extract, rules, report and done. The demo shortcut uses the same operations synchronously. Serialize writes per case. Concurrent runs share one result. Repeated terminal runs return stored results or the stored failure. Ask, export and review require a report. Return 409 for invalid state or stale review. On restart mark interrupted running cases failed, audit and clean up. A new intake is required to retry failed cases.
- Persist cases, documents, evidence, flags and answers keyed by opaque id with case foreign keys, timestamps, and JSON for nested values. Store report, summary, stage, intake date, error and cost on cases. Store question history with answers and report revision. Case GET includes original and superseded evidence. Current calculations use only the latest revision. Flag ids survive unchanged subjects and operands. Keep prior resolutions and superseded flags in history.
- Approve accepts the reviewed evidence, reject disputes it and requires a note. Both close the flag with status approved or rejected. A rejected finding remains visible as disputed and blocks any automatic favorable verdict. Correct requires a note, a cited evidence_id and a schema-valid scalar. Only sourced operands can be corrected. Preserve source coordinates, original span and extraction confidence. Store reviewer, time and replaces on the new evidence. Treat human_override as reviewed for confidence checks. Mark the old flag corrected. Recompute rules and report without resubmitting files, reopen changed findings and retire obsolete ones. Update queue, summary and answer markers after every action. A nonempty queue means review_needed, otherwise completed. Completion never grants regulatory approval.

## 8. Provider boundary

Classify against the twelve schema keys plus the two presence labels. Use the first supported document to resolve auto domain (presence labels belong to banking). Unsupported or conflicting classifications, review_flag or confidence below AUTO_TRUST require document review. Never apply an unrelated schema. For a declared bundle run Split first, classify and process each returned document in order. Pass operation options including category definitions, target language and original page offsets via opts. Use provider-produced segment files or upload references. When only ranges are returned without usable segment bytes or references, require separate uploads and report the limitation.

For pre-split chunks use the same group and contiguous one-based start_page values beginning at 1. Validate offsets against processed pages. Merge same-type chunks in order, append arrays, retain all scalar sources and mark disagreements as conflicts. Preserve local and original page numbers. On provider size rejection return INVALID_INPUT with the applicable chunk limit. Never slice PDF bytes. Use the documented JSON results route for structured jobs. Record job_id, usage and model/version for all operations where supplied. Normalize provider ids as external metadata.

Parse court orders for summaries and notices for explanations. Keep parsed blocks as transient context linked to extracted evidence. Only invoke document translation on an explicit ask with translate_document_id and target_language differing from source. Return a cited type 1 summary of translated evidence. Explanations use the reasoning layer. Run narrative once for banking and claim reports, summarize once per court order and notice_explain once per notice. Ask uses director_pick then narrative, with translate for requested language changes. Return {json:{type_ids}} for selection and {text, json:{claims:[{text,evidence_ids}]}} for prose. Mock templates enumerate the selected fields and rule findings in document order, with Hindi labels for Hindi requests. Never infer extra facts.

Reuse the same extract key per case, document, chunk and schema revision. Limit transient retries to three total attempts within the 30-minute job budget. Respect Retry-After or wait one second if absent. Stop submitting on 401/402. Map partial success to a review_needed report with blocking provider_error flags for affected documents. No usable evidence means failed and the mapped HTTP error. Operational flags use the Flag shape with rule_id provider_error or classification_review, critical severity and document subject, outside the 35 deterministic rules.
