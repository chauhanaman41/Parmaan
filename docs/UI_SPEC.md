# UI Spec — web app (normative for `web/`)

The implementing agent builds `web/index.html`, `web/styles.css`, `web/app.js`,
`web/render.js` to this spec. Plain HTML/CSS/JS, no build step, no CDN. Vendored
libs only (FOLDER_STRUCTURE §4). The UI must look credible in a demo, not fancy:
system font stack, dark-on-light theme, one accent color (`#1a5fb4`), generous
spacing, cards with soft borders.

## 1. Shell layout

```
┌──────────────────────────────────────────────────────────────┐
│ Pramaan (प्रमाण)   [Demo] [Cases] [Gallery] [Audit]      ⚙ health │
├──────────────────────────────────────────────────────────────┤
│  (left sidebar when a case is open)                          │
│  CASE NAME          status badge                             │
│  ▸ Report                                                     │
│  ▸ Ask a question                                             │
│  ▸ Review queue (n)                                           │
│  ▸ Documents                                                  │
│  ▸ Audit                                                      │
│  ▸ Cost                                                       │
│                              (main pane)                      │
└──────────────────────────────────────────────────────────────┘
```

Header shows a small health chip: `provider: mock|sarvam · llm: rules|sarvam-105b`
(from `GET /health`).

## 2. Pages

### 2.1 Demo tab (landing)
- Intro paragraph (2 lines, from README).
- Scenario cards (from `GET /api/demo`): name, domain, description, `Run pipeline`
  button. Running state shows progress steps (`classify → extract → rules → report`)
  polled from case.stage per API §7. On completion: navigate to the case view.
- "Load sample documents" note: which files each scenario uses.

### Cases tab
List cases from GET /api/cases. Provide name, domain, multi-file input, per-file language, bundle and optional chunk metadata per API §7. Show the live transfer notice before submission. Open the created case and run it. Add Export JSON to the report header and show extracted values with provenance in Documents. The global Audit tab reads GET /api/audit.

### 2.2 Case view — Report
- **Header strip:** case name, domain, status, fields-extracted count, avg
  confidence, flag count (colored), cost (`₹X vs manual ₹Y — save Z%`).
- **Review banner** (amber/red) when `review_required`: "n items need human review
  before this file can be marked complete → Review queue".
- **Answer cards** rendered top-to-bottom in report order. Each card:
  - title + type chip (e.g. `sankey`), category chip
  - the rendered answer (per §4)
  - narrative paragraph under the visual
  - **provenance strip**: page chips (`p2`, `p1`) with bbox tooltip and span text;
    clicking a chip highlights the cited value
  - **confidence badge**: `97%` green / `60–<90%` amber / `<60%` red with
    `REVIEW REQUIRED` marker
  - footer: `generated_by` + model
- Flags from `report.flags` appear as a flagged summary card (type 1 table) plus
  inline red/amber banners on the answers they relate to (matched via evidence ids).

### 2.3 Ask a question
- Input + `Ask` button. On submit: `POST /api/cases/{id}/ask`.
- The director may return 1..n AnswerSpecs; render each as a card (§2.2). Show the
  question history in a thread. Pre-filled suggestion chips (one per intent family):
  "Compare…", "Trend of…", "Breakdown of…", "Approval flow", "Risk quadrant".
- The ask endpoint must be usable with Hindi questions; render Hindi narrative
  correctly (Devanagari, no font tricks needed on Windows).

### 2.4 Review queue
- Table of `review_required` flags: severity icon, rule id, title, detail,
  evidence chips, and actions `Approve | Reject | Correct…`.
- `Correct…` selects a cited field and opens an inline input for the corrected value + note. Actions call
  `POST /api/cases/{id}/review`; the report then re-renders (fetch case again);
  corrected values display a `human_override` badge.

### 2.5 Documents
- Card per document: filename, type, language, pages, mode, job id, sha256 (short),
  plus a thumbnail placeholder (generated PNG/PDF icon; real preview out of scope).
- Each document lists its extracted evidence count and degraded-field markers.

### 2.6 Audit
- Table of audit entries (from `GET /api/cases/{id}/audit`): seq, ts, actor, action,
  target, detail (pretty JSON, truncated with expand).
- `Verify chain` button → `GET /api/audit/verify` → green `chain ok (n entries)` or
  red `broken at seq X`.

### 2.7 Cost
- Cost panel (from `report.cost` + case.summary): pages, per-op page cost, LLM token
  estimate + cost, infra constant, **total**, then manual baseline from
  `docs/BUSINESS_CASE.md` §2 and the computed saving %. Rendered as type 1 table +
  type 95 KPI cards.

### 2.8 Gallery
- Grouped by category A–K. Loads `GET /api/gallery/samples` once.
- Category sections with type cards (mini render of each sample AnswerSpec, ~240px
  tall, expandable to full size). A header counter `100 / 100 types rendered`.
- Must render **all 100 without console errors**; approximations (noted types in
  `docs/ANSWER_TYPES.md`) render with a small `approx` chip.

## 3. Frontend architecture (app.js / render.js)

- `app.js`: state (current case, report), API client (fetch wrappers), tab router
  (hash-based: `#/demo`, `#/cases`, `#/case/{id}`, `#/case/{id}/ask`, `#/gallery`, `#/audit`),
  event wiring, polling for case status.
- `render.js`: `renderAnswer(spec, container)` — dispatch table keyed by `type_id`
  with one function per type per the renderer map in `docs/ANSWER_TYPES.md`;
  shared helpers: `echartsChart(spec, option)` (resize observer), `mermaidDiagram
  (code)`, `provenanceStrip(spec)`, `confidenceBadge(spec)`, `reviewBanner(spec)`,
  `narrativeBlock(spec)`.
- ECharts init: `echarts.init(el, null, {renderer:"canvas"})`; dispose on re-render;
  `window.addEventListener("resize", …)` debounce.
- Mermaid init: `mermaid.initialize({ startOnLoad:false, securityLevel:"strict",
  theme:"neutral" })`; render via `mermaid.render(id, code)`.
- India map: register `echarts.registerMap("india", geojsonGroupedByState(st_nm))`
  from `web/vendor/india-states.geojson` (group districts into states once, cache).
- No inline event handlers with untrusted strings; narrative text inserted via
  `textContent`, never `innerHTML`, except Mermaid output (generated SVG).

## 4. Renderer behavior notes (per family)

- Tables (1–10): semantic `<table>`; verdict cells colored (pass green, fail red,
  needs_review amber); diff table uses green/red text; RACI uses letter chips.
- Bars/lines/scatter families: standard ECharts option builders; tooltips with ₹
  formatting (`toLocaleString("en-IN")`); dark text, light grid.
- Distribution family: compute bins/KDE/quantiles **client-side** from `data.values`
  (no server math): histogram (Sturges' rule), KDE (Gaussian, bandwidth = 1.06·σ·n⁻¹ᐟ⁵),
  boxplot (Tukey), CDF (sorted step), QQ (sorted quantiles), beeswarm (jitter-free
  packing: round positions to 1D grid with collision shift), ridgeline (offset
  per-group area series).
- Flow family: Mermaid for 59–61, 64–65, 68; ECharts sankey for 62–63; custom HTML
  for 66–67 (VSM boxes with time bars; SIPOC 5-column table).
- Hierarchy: ECharts treemap/sunburst/tree/graph; chord approximated with
  ECharts graph circular layout + edge width by value (chip `approx`). Use custom SVG for arc diagrams.
- Geo: 79–83, 85 on the India map (choropleth visualMap, scatter/lines coordinates);
  84 hexbin and 86 contour approximated with heatmap grid (chip `approx`).
- Text/narrative: 87 Gantt via Mermaid gantt; 88–89 custom HTML timelines; 90 word
  cloud on `<canvas>` (spiral layout, no plugin); 91 phrase-net SVG; 92 section grid
  with heat shading; 93 KWIC table; 94 Mermaid erDiagram.
- KPI: 95 cards (big number + delta arrow), 96 ECharts gauge, 97 SVG progress ring,
  98 line with markLine UCL/LCL, 99 dual-axis bar+line, 100 scatter with quadrant
  guides + labels.

## 5. Acceptance checks (manual, before declaring the UI done)

1. Gallery renders 100/100 with zero console errors (assert counter chip).
2. Each of the 5 scenarios runs from the Demo tab; reports show the expected answer
   types per `docs/SAMPLE_DOCUMENTS.md`.
3. Ask box: "compare salary and rent" → comparison chart; "trend of monthly credits"
   → line chart; "breakdown of debits" → donut; "approval flow" → flowchart;
   "risk quadrant" → type 100. Hindi question works on the Hindi scenarios.
4. Review queue: approve/reject/correct a flag; report updates; audit shows the
   action; corrected value shows `human_override`.
5. Audit tab: verify chain → green.
6. Cost panel shows `total ₹… vs manual ₹… — save …%`.
7. Resize window: charts resize without errors; re-render of a case does not leak
   canvases (no duplicate charts).

Use safe generated identifiers for Mermaid, escape labels and disallow directives, links and event handlers in document text. Use rich-text canvas tooltips in ECharts. Show a clear insufficient-evidence marker for unavailable sources and inventory links for missing documents. Disable correction without sourced fields. Only open blocking flags appear in the queue. Show stale question answers with the revision they used.
