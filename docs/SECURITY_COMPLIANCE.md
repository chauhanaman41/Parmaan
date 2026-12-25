# Security, Privacy & Audit — for regulated environments

## 1. Threat model

- **Insider tampering** — an analyst or admin edits an extracted value or deletes a
  flag after the fact.
- **External breach** — document images or PII leak from storage or transit.
- **LLM hallucination** — a narrative states a fact the documents never contained.
- **Over-automation** — a low-confidence machine read is silently treated as ground
  truth and drives a decision.
- **Regulator asks** — "show me exactly what the system saw, when, and who changed
  what" (RBI KYC/AML, IRDAI claim norms, DPDP Act 2023).

## 2. Controls

| Control | Implementation | Verified by |
| --- | --- | --- |
| **Tamper-evident audit** | Append-only `audit` table; each row's `hash = SHA-256(seq‖ts‖actor‖action‖target‖detail‖prev_hash)`; chain verified on read | `tests/audit.test.mjs` tamper test; `GET /api/audit/verify` |
| **Provenance on every value** | Every extracted field carries `page` + `bbox_norm` + `span` per ARCHITECTURE §10; every report value cites evidence ids | eval harness citation-coverage gate (100%) |
| **No guessing** | Confidence < 0.60 or required missing/unreadable ⇒ `review_required`, never a silent value; `QC.CONF.01/02` rules enforce | eval routing-recall test (100%) |
| **Human-in-the-loop** | Review queue with approve/reject/correct; corrections stored as new `human_override` evidence linked to the original; original never mutated | `tests/pipeline.test.mjs` review flow |
| **Hallucination containment** | LLM reasons only over evidence objects passed in the prompt; every narrative claim must cite an existing evidence id (rule `QC.EVID.02`); director validates AnswerSpec data against type schemas | narrative citation check in harness |
| **Data minimization** | Stage uploads under opaque ids in data/ until terminal success or failure. Delete them on either outcome by default. SARVAM_RETAIN_RAW=1 retains local uploads explicitly. Never remove committed samples. Retain structured case records per API §7 | `src/evidence.mjs` |
| **Key handling** | `SARVAM_API_KEY` from env/.env only; never logged; masked in audit details and health output | AGENTS.md rule 3; code review |
| **Transit** | Send credentials only to https://api.sarvam.ai. Use separate unauthenticated HTTPS requests for signed result downloads, without redirects, logging or forwarding keys | `docs/SECURITY_COMPLIANCE.md` §3 |
| **Least privilege** | Server binds `127.0.0.1` by default; no admin endpoints in demo mode | `src/server.mjs` |

## 3. DPDP and deployment boundary

This is a single-user local prototype with synthetic data. It does not certify compliance. Review actions identify the local reviewer role only. Before live submission identify the provider, data transferred, purpose, local retention and possible charges. Only send authorized documents. Local cleanup cannot delete provider copies. Verify provider retention, location, lawful basis, access controls, erasure and incident procedures before processing real personal data. Keep secrets, signed URLs, raw payloads, free text and corrected values out of audit details. Store notes and corrected values only in the case record.

## 4. Audit event catalog

| action | emitted by | detail carries |
| --- | --- | --- |
| `case.created` | api | case id, file hashes, sizes, actor |
| `doc.classified` | pipeline | doc id, type, confidence, job id |
| `extraction.completed` | pipeline | job id, model, mode, language, pages, per-field count |
| `rules.run` | pipeline | rule ids executed, flag ids raised |
| `answer.generated` | pipeline/director | answer id, type id, evidence ids cited, model |
| `review.approved/rejected/corrected` | api | flag id, actor, action and old/new evidence ids |
| `export.created` | api | format, case id, hash of export |
| `case.completed` | pipeline | cost, duration, summary counts |

Every entry includes the model/version that produced the data (`sarvam-vision-v1`,
`sarvam-105b`, `rule-engine`) so a future re-run with a new model version is
reproducible and diffable.

## 5. Ledger invariants

Use one SQLite connection and BEGIN IMMEDIATE for each state change and its record() events. Never hold the transaction over network I/O. Start seq at 1, with 64 zeroes for genesis prev_hash. The concatenation in §2 uses UTF-8 JSON array framing of the seven ordered components, storing detail_json as a recursively key-sorted compact JSON string. Hash to lowercase hex. Verify sequence continuity, previous hash and recomputed hash from genesis. Maintain the expected last sequence and hash in a separate singleton audit_head row updated atomically. Check it to detect isolated tail deletion. Return the first missing or mismatched sequence. Block changes on verification failure. The local ledger cannot detect a coordinated rewrite or rollback of both tables. Test deletion of an interior row and tail separately.

Additional mandatory events use the same catalog format. Record case.started, case.stage_changed, case.failed, doc.staged, doc.deleted, provider.submitted, provider.completed, provider.failed, llm.called, evidence.saved, flags.updated, question.asked, report.saved and cost.updated at each corresponding mutation. Include case_id, operation, applicable opaque ids, model/version, counts and sanitized error code. Include a digest of each stored report revision. Audit CLI and eval actions through the same persistence functions. The test-only reset is limited to isolated test databases.

Keep the server on loopback, validate Host and browser Origin, reject cross-origin mutations, disable CORS, and serve only regular files inside web/. Reject traversal and symlink escapes. Use parameterized SQL and bounded uploads. Treat all document text as untrusted data in prompts.
