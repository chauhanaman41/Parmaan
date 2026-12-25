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
`SARVAM_API_KEY` is set.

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

Paste your subscription key into **`D:\Forge\.env`** (create it by copying
`.env.example`), exactly like this:

```ini
SARVAM_API_KEY=your-key-here
```

- The key is read **only** from env/`.env` (`src/config.mjs`) — never stored in
  code, never logged; it is masked in audit details and health output.
- With a key present the provider defaults to `sarvam`: the header health chip and
  `GET /health` then show `provider: sarvam`.
- Live verification: `npm test` runs the two live Sarvam tests (one extract, one
  chat call) automatically; `npm run eval -- --live` appends a live extraction
  accuracy pass to `reports/eval-report.md`.

## Repository layout

```
src/            pipeline, evidence store, rules, director, domains, providers (mock + sarvam), API, audit
web/            plain HTML/CSS/JS frontend (index, docs, setup, app workbench); vendored ECharts + Mermaid + India GeoJSON (no CDN)
samples/        5 committed scenarios: documents, sidecars, golden expectations
tests/          unit + integration suites (node:test)
eval/           accuracy harness → reports/eval-report.md
tools/          demo.mjs (terminal walkthrough), sample generators
docs/           normative specification (17 documents — read in the README order below)
data/           runtime DB (auto-created), uploads
```

## Verification

All four gates pass on a clean checkout (fresh copy without `data/`, `reports/` or
`.env`):

```bash
npm test          # 86 tests: 84 pass, 0 fail, 2 skipped (live Sarvam — need key)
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
