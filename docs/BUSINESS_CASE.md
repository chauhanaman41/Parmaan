# Business Case — cost, savings, buyers, and why this is new

## 1. Manual cost baseline (illustrative 2026 India assumptions)

| Task | Manual effort | Loaded cost | Error cost |
| --- | --- | --- | --- |
| Loan underwriting file review (25–40 pages) | 45–90 min | ₹400–₹800 (analyst ₹500–800/hr) | missed mismatch → potential NPA |
| KYC verification (per case) | 15–30 min | ₹150–₹300 | regulatory penalty on lapse |
| Bank statement analysis (6–12 months) | 30–45 min | ₹250–₹600 | wrong income call → default risk |
| Insurance claim adjudication | 20–40 min | ₹200–₹400 | fraud payout, IRDAI fines |
| Contract review (per contract) | 2–6 h (lawyer) | ₹3,000–₹15,000 | missed auto-renewal / liability cap |
| Legal notice handling + client explanation | 45–90 min | ₹500–₹1,500 | missed deadline → default |

## 2. Case ledger and modeled comparison

Use the [Document AI price table](https://docs.sarvam.ai/doc-ai/resources/pricing) and the fixed model assumptions in AGENTS.md. All prices are INR before GST. Charge each processed page once per operation, grouping retries by job. Classify 0.50, Split 0.75, basic Extract 1, advanced Extract 2.50, Parse 0.50. Document translation costs 5 per 1,000 billable characters per target, rounded up to whole rupees per target. Use reported usage first. Label estimates and unknown charges explicitly.

Mock reasoning budgets 1,500 input and 400 output tokens per task, or ₹0.025 at ₹10/₹25 per million. Use the same estimate if live usage is missing. Add ₹3 once per case. Carry full precision until display, round half up to paise and one decimal percent. Sum charges across follow-up questions, never charge cached responses. Savings = 100 × (manual − total) / manual. Show both totals divided by document count for mean per-document costs. Time saved = baseline minutes minus measured processing minutes, excluding human follow-up. This estimate covers first-pass processing only.

| Scenario | Pages | Basic / advanced | Parse pages | Reason tasks | Document AI | Total before display rounding | Manual | Baseline minutes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| loan | 7 | 4 / 3 | 0 | 1 | 15 | 18.025 | 500 | 45 |
| hindi_stmt | 2 | 1 / 1 | 0 | 1 | 4.50 | 7.525 | 450 | 45 |
| claim | 5 | 3 / 2 | 0 | 1 | 10.50 | 13.525 | 300 | 30 |
| contract | 6 | 0 / 6 | 2 | 1 | 19 | 22.025 | 6000 | 120 |
| hindi_notice | 3 | 1 / 2 | 3 | 2 | 9 | 12.050 | 750 | 45 |

All samples classify every page, use separate files, and need no document translation. For uploads use the domain baseline, choosing hindi_stmt for banking without a sanction letter and hindi_notice for legal without a contract. For unknown domains omit savings.

## 3. Business model

- **Buyer:** NBFCs and small banks (loan ops + compliance), health/general insurers
  (claims), law firms and corporate legal teams (contracts, notices).
- **Pricing:** per-case SaaS — ₹75–₹150 per loan file / ₹60–₹120 per claim /
  ₹250–₹500 per contract; or seat licence ₹25,000–₹50,000/month for unlimited
  mid-volume use; enterprise licence for banks with on-prem deployment.
- **Unit economics** depend on page mix, review time and support. A modeled 30-page loan with 24 basic and 6 advanced pages costs ₹57.025 including classification, one narrative and infrastructure. At ₹100 per case the margin before support and human review is about 43%.
- **Scale path:** pilot with one NBFC (loan files) → add KYC + statements → insurance
  claims → legal vertical → marketplace of domain packs; each stage reuses the same
  evidence/audit/answer machinery (zero new core engineering per domain).

## 4. Impact numbers (per 100,000 cases/year — one mid-size NBFC)

- At 100,000 such loans, ₹500 each manually costs ₹5 crore. Processing at ₹57.025 each costs ₹0.57025 crore. Assuming 12% require ₹250 follow-up each adds ₹0.30 crore. Modeled savings are ₹4.13 crore (82.6%). The five intentionally flagged demos cannot estimate the true follow-up rate.

## 5. Why Pramaan vs alternatives (novelty)

| Alternative | What it does | What it cannot do |
| --- | --- | --- |
| Generic OCR (Tesseract, cloud OCR) | text dump | no verified values, no confidence per field, no arithmetic, weak Indic handwriting |
| Standard RAG over documents | retrieve + paraphrase | cannot compute, cannot cross-check documents, no per-value page/bbox citation, hallucinates |
| Global document AI | strong English extraction | weak on 22 Indian languages, no Indian-domain rules (RBI/IRDAI), no regulated workflow |
| Rules-only IDP vendors | deterministic extraction | brittle on layout changes, no multilingual explanation, no reasoning over evidence |

**Pramaan's five differentiators:**
1. **Evidence-native, not retrieval-native** — every value is a typed field with
   confidence + page + bbox; arithmetic and cross-document checks run on facts, not
   text (Sarvam Vision annotations make this possible at Indian-language quality).
2. **Dynamic answering with 100 typed outputs** — the system *decides* whether the
   question needs a waterfall, a sankey, a RACI or a KPI card; answers are
   machine-checked, not free-text.
3. **Regulated-work workflow built in** — review routing by confidence bands, human
   corrections as overrides, tamper-evident hash-chained audit — not an afterthought.
4. **RBI/IRDAI-domain rule packs** — circular-clause mapping and policy-vs-claim
   matching as deterministic, citable checks.
5. **Multilingual by design** — Hindi/Indic documents read natively (Sarvam Vision,
   22 languages) and explained back to the customer in their language.
