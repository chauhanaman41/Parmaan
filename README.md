# Pramaan (प्रमाण) — Document Intelligence

**Pramaan** (Hindi for *evidence/proof*) is a document intelligence platform for
regulated work (banking, insurance, legal), built on **Sarvam Document AI (Sarvam
Vision)** for extraction and **Sarvam 105B** for reasoning. It reads scanned and
Indian-language documents, stores every fact as **evidence** (value + confidence +
page + bbox + span), runs a deterministic rule engine, and answers any question with
one or more of **100 dynamic answer types** — each answer carrying source citations,
a confidence score, a review-required marker when needed, and a tamper-evident
hash-chained audit trail.

Zero npm dependencies, no build step, plain Node ≥ 22.13 built-ins. Mock mode runs
end-to-end with no API key; the same pipeline runs against the real Sarvam APIs when
explicitly enabled with `npm run start:live`.

> Status: **BUILT — all verification gates green.** See [Verification](#verification)
> below for the exact commands and results.

## Quick start

```bash
npm start          # serves the site at http://127.0.0.1:4310 (mock provider)
                   #   /            → Main product landing page (index.html)
                   #   /docs.html   → Full product & technical docs portal
                   #   /setup.html  → Interactive 8-step local setup wizard
                   #   /app.html    → Local verification workbench
```

Open the **Demo** tab and run any scenario (loan, Hindi statement, claim, contract,
Hindi notice). The demo script walks through all five headlessly:

```bash
npm run demo       # all 5 scenarios, all 11 domain outputs (B1–B11), cost table
```

## API key (real Sarvam mode)

Keep SARVAM_API_KEY in the environment or local .env only. A saved key alone does
not enable spending. With the default PRAMAAN_PROVIDER=auto or mock, npm start
stays offline. PRAMAAN_PROVIDER=sarvam explicitly enables paid mode on every start.
Check /health before running a case. Restart older processes to apply this change.

| Command | External usage |
| --- | --- |
| `npm test`, `npm run eval`, `npm run demo` | Offline, including when a key exists |
| `npm run eval -- --estimate` | Local price preview for 16 sample documents |
| `npm run eval -- --estimate --file=pan_card.pdf` | Local preview of one ₹1 extraction |
| `npm run eval -- --live --file=pan_card.pdf --max-inr=1` | Paid single-file accuracy check |
| `npm run test:live` | Paid PAN extraction and one chat request |
| `npm run start:live` | Live workbench for this session, with paid-action prompts |

Use --scenario=claim or another scenario id to narrow evaluation. Full live
evaluation estimates ₹44 before tax for extraction alone. --max-inr checks the
estimate before evaluation. It cannot enforce a provider billing limit. Live
evaluation stops on the first provider failure and always measures fresh results.

In the single-user workbench, identical live document jobs share in-flight requests
and reuse successful results for 15 minutes in memory (64 entries). Matching requires
the same file bytes, name, operation, model, schema and options. Restart to clear.
A new case may still use paid chat. Reopening a completed report and correcting
evidence use no new provider requests. Mock costs model live processing and infrastructure.

## Repository layout

```
src/            pipeline, evidence store, rules, director, domains, providers (mock + sarvam), API, audit
web/            plain HTML/CSS/JS frontend (index, docs, setup, app workbench); vendored ECharts + Mermaid + India GeoJSON (no CDN)
samples/        5 committed scenarios: documents, sidecars, golden expectations
tests/          unit + integration suites (node:test)
eval/           accuracy harness → reports/eval-report.md
tools/          demo.mjs (terminal walkthrough), sample generators
docs/           normative specification (15 documents — read in the README order below)
data/           runtime DB (auto-created), uploads
```

## Verification

All four gates pass on a clean checkout (fresh copy without `data/`, `reports/` or
`.env`):

```bash
npm test          # offline suites, two paid checks skipped
npm run eval      # F1 ≥ 0.99/doc · citation coverage 100% · routing recall 100% ·
                  # audit chain OK → reports/eval-report.md, exit 0
npm run demo      # all 5 scenarios, 11/11 domain outputs, cost table, audit OK, exit 0
npm start         # UI at http://127.0.0.1:4310 — manual pass per docs/DEMO_SCRIPT.md
```

Manual UI pass covered: demo tab with live progress, case report (answers, citations,
review queue), ask box (English + Hindi, director picks the answer type per
intent — compare → bar-grouped, breakdown → donut, approval flow → flowchart),
review approve/reject/correct with report recompute, documents, audit + chain
verify, cost panel vs manual baseline, gallery rendering 100/100 answer types with
zero console errors.

## The docs (normative — build order for maintainers)

1. `AGENTS.md` — hard rules, Sarvam API rules, verification gates
2. `docs/IMPLEMENTATION_PLAN.md` — build order, phase by phase
3. `docs/FOLDER_STRUCTURE.md` — the exact file tree
4. `docs/PRD.md` — what and why; must-haves
5. `docs/ARCHITECTURE.md` — extraction-first pipeline, evidence model
6. `docs/API_CONTRACTS.md` — REST endpoints, internal interfaces, data shapes
7. `docs/EXTRACTION_SCHEMAS.md` — all 12 Sarvam Extract schemas
8. `docs/RULES_ENGINE.md` — every rule with exact check logic
9. `docs/ANSWER_TYPES.md` — the 100 answer types and selection rules
10. `docs/SAMPLE_DOCUMENTS.md` — sample content, golden values, sidecar format
11. `docs/UI_SPEC.md` — UI pages, components, interactions
12. `docs/DECISIONS.md` — settled decisions and rationale
13. `docs/TEST_PLAN.md` — test pyramid, eval methodology
14. `docs/DEMO_SCRIPT.md` — the 15-minute demo, scene by scene
15. `docs/BUSINESS_CASE.md` — cost model, savings, pricing
16. `docs/SECURITY_COMPLIANCE.md` — privacy, DPDP Act, audit chain
17. `docs/EVALUATION_CHECKLIST.md` — challenge criteria → implementation → evidence
