# Demo Script — 15-minute walkthrough

Goal: prove the four must-haves (working prototype on Sarvam Document AI, accuracy +
citations + review, privacy + audit, cost + business model) plus the dynamic 100-type
answering — with **no API key required** (mock provider; show real-mode toggle).

## Setup (1 min)

```bash
cd D:\Forge
npm test
npm run eval
npm run demo      # terminal demo: prints reports + cost table (no server needed)
npm start         # web app on http://127.0.0.1:4310
```

Explain that the offline demo uses synthetic fixtures with the same normalized interface as live Sarvam. Show
`/health`: `{ provider: "mock", llm: "rules", audit_chain_ok: true }`.

## Scene 1 — Loan underwriting file (banking, 3 min)

1. Demo tab → **"Loan file — underwriting review"** → Run pipeline.
2. Report top: **KPI scorecard** (95) — docs found, fields extracted, avg confidence,
   review flags. **Loan Underwriting Document Check Report** (type 1 summary-table):
   required vs submitted, missing/expiry marks — submitted values cite pages and missing rows reference the inventory.
3. **KYC verification** (type 3 comparison-matrix): PAN ↔ application ↔ statement
   name match and available DOB/PAN comparisons. Show the name mismatch in Scene 2.
4. **Bank statement analysis**: sparkline table (5) of monthly credits/debits,
   tornado chart (18) inflows vs outflows, sankey (62) credits → account → debits and balance;
   `BANK.STMT.01` passes without a flag; unusual-transaction flags.
5. **RBI circular compliance** (type 1 with pass/fail/needs-review): clause ↔ evidence
   mapping, each verdict cited to circular page + file page.
6. Click a citation to highlight the extracted value and distinguish computed totals from source fields.

## Scene 2 — Hindi bank statement (Indian language, 2 min)

1. Run **"Hindi statement + KYC"** scenario. Show the scanned-style Hindi statement
   (open the sample PNG separately) and the extracted Hindi transactions in the report.
2. Ask in the chat box (Hindi): "वेतन क्रेडिट का रुझान दिखाओ" → director answers with
   a multi-line chart (24) + Hindi narrative. Show the same question works in
   English ("show the trend of salary credits").

## Scene 3 — Insurance claim (2 min)

1. Run **"Health insurance claim"**. Claims intake table (1): dates, diagnosis,
   itemized charges from 2 medical bills.
2. **Claim validation**: arithmetic check `INS.CLM.02` on bill totals; waterfall
   (39) of bill → discount → payable.
3. **Policy-vs-claim matching** (type 3): clause-by-clause coverage matrix — both waiting periods block review completion. Show the ambulance warning in the report and the duplicate in the queue.

## Scene 4 — Contract review + Hindi legal notice (2 min)

1. Run **"Contract review"**. Clause extraction table with risk levels; quadrant
   (100) of clauses by clause number vs risk; missing-clause flag (no confidentiality
   clause); amount-inconsistency warning (clause vs payment terms); three high-risk
   clause flags (liability cap, one-sided indemnity, auto-renewal).
2. Run **"Hindi legal notice"**. Demands extracted from the Hindi notice; deadline
   flag (`LEG.NOT.01`, critical — deadline within 7 days); next-hearing info flag.
   Show **plain-language explanation in Hindi** (LLM narrative) — the notice
   explained to a lay client, cited to the notice page.

## Scene 5 — Dynamic answers + all 100 types (2 min)

1. Gallery tab: all **100 answer types** live with sample data (grouped by category).
   Scroll: heatmap tables, marimekko, candlestick, violin, sankey, chord, India
   choropleth (79), word cloud (90), Gantt, state diagram, ER diagram…
2. Open a separate loan case for questions: ask 3–4 different question shapes ("compare…", "trend of…",
   "breakdown of…", "approval flow for…") and show the director picking different
   types each time, with citations on every answer.

## Scene 6 — Review, audit & cost (2 min)

1. On a separate test claim, open the first arithmetic flag and demonstrate a reviewer edit to 55700 on the synthetic copy with a note;
   show the report recomputing and the corrected value marked `human_override`.
2. Audit tab: entries for every step; **Verify chain** → `chain_ok: true`.
   Mention: *"Tamper with any entry and verification reports the exact broken
   sequence number."* (Unit-tested.)
3. Return to the untouched loan from Scene 1. Show the modeled ₹18.03 vs ₹500 manual (96.4% before human review). Show follow-up charges separately if questions were asked.

## Scene 7 — Real Sarvam mode (1 min, optional)

If a key is available: set `SARVAM_API_KEY`, run `npm run start:live`, `/health` shows
`provider: "sarvam"`, rerun Scene 1 — same report shape, live annotations from
Sarvam Vision, per-field confidence distributions.

## What to have open as evidence

- `reports/eval-report.md` (field F1, citation coverage 100%, routing recall 100%)
- `npm test` output (0 failures)
- `docs/BUSINESS_CASE.md` cost tables
