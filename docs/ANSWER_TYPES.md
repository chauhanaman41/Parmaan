# Answer Types — the 100 dynamic answer forms (normative)

Pramaan never forces one view. The **Response Director** (to be built as
`src/director.mjs`) maps a user question — or an analysis need inside a domain
report — to one or more of the 100 types below, builds the type's `data`, and
returns an **AnswerSpec**. The renderer (`web/render.js`) draws every type; the
gallery (`GET /api/gallery/samples`) serves all 100 live with sample data. The
implementing agent creates `src/answers.mjs` as the machine-readable registry with
ids 1–100 exactly as below — this document is normative; the registry must match it
field for field, and `tests/gallery.test.mjs` enforces that.

## The AnswerSpec contract (every answer, every type)

```json
{
  "id": "ans_…",
  "type_id": 62,
  "type": "sankey",
  "category": "G",
  "title": "Where the claim money went",
  "narrative": "Plain-language explanation (English or the user's language)…",
  "data": { "…type-specific, per registry…" },
  "provenance": [ { "evidence_id": "ev_…", "page": 2, "bbox_norm": [0.1,0.2,0.3,0.4], "span": "₹1,84,500" } ],
  "confidence": 0.94,
  "review_required": false,
  "generated_by": "rules | llm",
  "model": "rule-engine | sarvam-105b"
}
```

Selection rules (mock director; the LLM director follows the same policy):
- **KPI first:** a question about one number ("how much", "what is the balance") →
  type 95/96/97.
- **Comparison** ("vs", "compare", "difference") → 3, 11–18, 36.
- **Time** ("trend", "over time", "monthly") → 23–32, 87–89.
- **Composition** ("breakdown", "share of") → 33–40.
- **Distribution** ("spread", "distribution", "outliers") → 41–50.
- **Relationship** ("correlate", "between X and Y") → 51–58.
- **Process** ("flow", "steps", "approval", "lifecycle") → 59–68.
- **Hierarchy** ("structure", "org", "tree") → 69–78.
- **Location** ("where", "state-wise", "region") → 79–86.
- **Text** ("extract", "clauses", "timeline of events") → 1, 9, 10, 87–94.
- **Risk/audit** ("risk", "missing", "gaps") → 4, 6, 7, 92, 100.

---

## Category A — Tables & Matrix Views (1–10)

| id | name | chosen when | data (compact shape) |
| --- | --- | --- | --- |
| 1 | summary-table | list/extract records side-by-side (invoices, clauses, specs) | `{columns:[{key,label,format?}], rows:[{…}]}` |
| 2 | pivot-table | rollup by two dimensions (spend by department × quarter) | `{rows:[dimA labels], cols:[dimB labels], agg:"sum", values:[[…]]}` |
| 3 | comparison-matrix | feature-by-option grids (vendor proposals, policy vs claim) | `{options:[names], criteria:[{key,label}], cells:[[…]], verdicts:[[…]]?}` |
| 4 | heatmap-table | numeric matrix where intensity matters (risk by clause × party) | `{rows:[labels], cols:[labels], values:[[num]]}` |
| 5 | sparkline-table | compact rows: totals + mini trends (account, monthly balance) | `{columns:[…], rows:[{…, trend:[num]}]}` |
| 6 | raci-matrix | ownership across teams/deliverables | `{tasks:[…], roles:[…], matrix:[[R/A/C/I/–]]}` |
| 7 | decision-matrix | weighted scoring of options | `{options:[…], criteria:[{key,label,weight}], scores:[[…]], totals:[…]}` |
| 8 | crosstab | frequency of one category by another | `{rows:[A], cols:[B], counts:[[int]]}` |
| 9 | diff-table | redline between document versions | `{rows:[{field,old,new,status:"added|removed|changed"}]}` |
| 10 | glossary-index | alphabetized terms with definitions + page refs | `{terms:[{term,definition,page}]}` |

## Category B — Comparison & Ranking Charts (11–22)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 11 | bar | discrete category comparison (regional revenue) | `{categories:[…], series:[{name,data:[…]}]}` |
| 12 | bar-horizontal | long labels, survey rankings, top-N | same as 11 |
| 13 | bar-grouped | sub-categories across periods/segments | same as 11 (multi-series) |
| 14 | lollipop | lower-ink alternative to dense bars | `{categories:[…], values:[…]}` |
| 15 | bullet | actual vs target bands/thresholds | `{items:[{label,value,target,ranges:[[lo,hi],…]}]}` |
| 16 | dot-plot | precise comparison across many categories | `{items:[{label,value}]}` |
| 17 | dumbbell | before/after gaps (baseline vs revised) | `{items:[{label,a,b}]}` |
| 18 | tornado | opposing metrics (inflows vs outflows) | `{categories:[…], left:[…], right:[…], left_label,right_label}` |
| 19 | slopegraph | rank/value shift between exactly two time points | `{labels:[…], v1:[…], v2:[…], t1_label,t2_label}` |
| 20 | bump | rank trajectories across 3+ periods | `{periods:[…], series:[{name,ranks:[…]}]}` |
| 21 | pictorial | discrete icons = fixed counts (1 icon = N units) | `{symbol:"emoji", unit:100, items:[{label,value}]}` |
| 22 | radial-bar | small-set cyclical/aesthetic comparison | `{categories:[…], values:[…]}` |

## Category C — Trends, Time-Series & Change (23–32)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 23 | line | continuous metric across dates/milestones | `{dates:[…], series:[{name,data:[…]}]}` |
| 24 | multi-line | several series on one timeline | same as 23 (multi-series) |
| 25 | step-line | discrete jumps (pricing tiers, policy rates, headcount) | same as 23 (`step:true`) |
| 26 | area | volume trend with fill | same as 23 |
| 27 | stacked-area | cumulative total + component shares | same as 23 (`stack:true`) |
| 28 | streamgraph | smooth centered ribbons, thematic volume shifts | same as 23 |
| 29 | candlestick | open/high/low/close financial extracts | `{dates:[…], ohlc:[[o,h,l,c],…]}` |
| 30 | ohlc | compact range ticks (no bodies) | same as 29 |
| 31 | horizon | banded folded series, many rows packed vertically | `{series:[{name,data:[…]}], bands:3}` |
| 32 | calendar-heatmap | daily activity/filing/incident density across a year | `{year:2026, values:[[date,count],…]}` |

## Category D — Part-to-Whole & Proportions (33–40)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 33 | pie | simple share breakdown (few slices) | `{items:[{name,value}]}` |
| 34 | donut | proportions with central callout metric | `{items:[{name,value}], center:{label,value}}` |
| 35 | stacked-bar | part-to-whole across categories | `{categories:[…], series:[{name,data:[…]}]}` (stack) |
| 36 | normalized-stacked-bar | % mix regardless of total size | same as 35 (100%) |
| 37 | marimekko | share AND scale (variable-width columns) | `{segments:[{name,width,items:[{name,value}]}]}` |
| 38 | waffle | 10×10 / N×M grid intuitive percentages | `{items:[{name,value}], total:100, grid:[10,10]}` |
| 39 | waterfall | step-by-step bridges (budget variances) | `{steps:[{label,delta}], total_label}` |
| 40 | funnel | drop-offs across pipeline/review stages | `{stages:[{name,value}]}` |

## Category E — Distribution & Statistical Plots (41–50)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 41 | histogram | frequency buckets for continuous numbers | `{values:[num], bins?:int}` |
| 42 | boxplot | median/quartiles/outliers across groups | `{groups:[{name,values:[num]}]}` |
| 43 | violin | box stats + density shape | `{groups:[{name,values:[num]}]}` |
| 44 | beeswarm | points packed without overlap | `{groups:[{name,values:[num]}]}` |
| 45 | strip | raw observations, slight jitter | `{groups:[{name,values:[num]}]}` |
| 46 | density | smoothed KDE curves | `{groups:[{name,values:[num]}]}` |
| 47 | cdf | share at or below each threshold | `{values:[num]}` |
| 48 | qq | observed vs theoretical quantiles | `{observed:[num], theoretical:[num]}` |
| 49 | errorbar | point estimates ± confidence/margins | `{labels:[…], values:[…], errors:[…]}` |
| 50 | ridgeline | overlapping distributions across cohorts | `{groups:[{name,values:[num]}]}` |

## Category F — Correlation, Multi-Variable & Matrix Plots (51–58)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 51 | scatter | two numeric variables (cost vs duration) | `{points:[[x,y],…], x_label,y_label}` |
| 52 | bubble | three-variable scatter (size = 3rd) | `{points:[[x,y,size],…], labels:[…]}` |
| 53 | connected-scatter | time-ordered path through two metrics | `{points:[[x,y],…]}` |
| 54 | corr-heatmap | pairwise correlation matrix | `{variables:[…], matrix:[[num]]}` |
| 55 | splom | grid of scatter plots for exploratory audit | `{variables:[…], rows:[[…]]}` |
| 56 | radar | multi-axis profile, 3–8 criteria | `{axes:[…], series:[{name,values:[…]}]}` |
| 57 | parallel | multi-attribute records across vertical axes | `{dims:[…], rows:[[…]]}` |
| 58 | glyph | composite icons encoding several attributes | `{points:[{x,y,size,color,label}]}` |

## Category G — Flow, Process & State Diagrams (59–68)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 59 | flowchart | procedural logic, approvals, branching | `{nodes:[{id,label,kind}], edges:[{from,to,label?}]}` |
| 60 | swimlane | cross-functional handoffs by role | `{lanes:[{name,nodes:[…]}], edges:[…]}` |
| 61 | bpmn | formal events/gateways/tasks (approx) | `{nodes:[{id,label,kind:"task|event|gateway"}], edges:[…]}` |
| 62 | sankey | proportional flows (money, allocation) | `{nodes:[{name}], links:[{source,target,value}]}` |
| 63 | alluvial | cohort/classification migrations across stages | `{stages:[{name,items:[{name,value}]}], links:[{source:"s0:name",target:"s1:name",value}]}` |
| 64 | sequence | time-ordered system/actor interactions | `{actors:[…], messages:[{from,to,label,kind?}]}` |
| 65 | state | lifecycle states (Draft→Review→Signed) | `{states:[…], initial, transitions:[{from,to,event?}]}` |
| 66 | value-stream | cycle times, wait times, bottlenecks | `{steps:[{name,va_time,wait_time,owner}]}` |
| 67 | sipoc | suppliers/inputs/process/outputs/customers | `{suppliers:[…],inputs:[…],process:[…],outputs:[…],customers:[…]}` |
| 68 | dfd | sources, transforms, stores, sinks | `{nodes:[{id,label,kind:"src|proc|store|sink"}], edges:[{from,to,label?}]}` |

## Category H — Hierarchy, Trees & Relationships (69–78)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 69 | treemap | nested rectangles sized by metric | `{name,value,children:[…]}` |
| 70 | sunburst | radial concentric multi-level | `{name,value,children:[…]}` |
| 71 | icicle | rectangular layered hierarchy | `{name,value,children:[…]}` |
| 72 | dendrogram | hierarchical clustering trees | `{tree:{name,children:[…]}}` |
| 73 | org-chart | reporting lines / governance | `{tree:{name,title?,children:[…]}}` |
| 74 | mindmap | central topic branching | `{tree:{name,children:[…]}}` |
| 75 | network | entities + links (people, contracts, citations) | `{nodes:[{id,name,group?}], links:[{source,target,value?}]}` |
| 76 | chord | circular bidirectional relationships | `{names:[…], matrix:[[num]]}` |
| 77 | arc | linear node ordering + curved arcs | `{nodes:[{id,name}], links:[{source,target,value?}]}` |
| 78 | adjacency-matrix | square grid of dense links | `{names:[…], matrix:[[num]]}` |

## Category I — Geospatial & Map Visualizations (79–86)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 79 | choropleth | regions shaded by rates/counts/coverage | `{map:"india", values:[{name:"Maharashtra",value:12},…]}` |
| 80 | prop-symbol-map | bubbles scaled by volume at coordinates | `{points:[{name,coord:[lat,lng],value}]}` |
| 81 | point-map | exact locations of facilities/incidents | `{points:[{name,coord:[lat,lng]}]}` |
| 82 | heat-density-map | spatial clustering of events/addresses | `{points:[{coord:[lat,lng],value}]}` |
| 83 | flow-map | routes/corridors between places | `{flows:[{from:[lat,lng],to:[lat,lng],value}]}` |
| 84 | hexbin | equal-area tessellation | `{points:[[lat,lng],…]}` |
| 85 | cartogram | territory distorted by metric (approx: shaded map + note) | `{values:[{name,value}]}` |
| 86 | contour | isolines for risk/coverage (approx: heatmap) | `{grid:[[num]], x:[…], y:[…]}` |

## Category J — Text, Document & Narrative Visuals (87–94)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 87 | gantt | schedules, dependencies, overlapping durations | `{tasks:[{name,start,end,pct?}], today?}` |
| 88 | milestone-timeline | chronological events, filings, markers | `{events:[{date,title,detail?,kind?}]}` |
| 89 | swimlane-roadmap | theme releases across quarters | `{themes:[{name,items:[{label,q_start,q_end}]}], quarters:[…]}` |
| 90 | wordcloud | keyword frequency snapshot | `{words:[{text,weight}]}` |
| 91 | phrase-net | co-occurring words by syntactic patterns | `{nodes:[{id,label}], links:[{source,target,value}]}` |
| 92 | doc-heatmap | section-by-section density of mentions/risks | `{sections:[{name,pages:[a,b],score}]}` |
| 93 | concordance | keyword-in-context hits aligned | `{term, hits:[{page,context}]}` |
| 94 | er-diagram | tables, PKs, FK links | `{entities:[{name,fields:[{name,key:"PK|FK",type}]}], relations:[{from,to,label}]}` |

## Category K — Specialized, KPI & Executive Displays (95–100)

| id | name | chosen when | data |
| --- | --- | --- | --- |
| 95 | kpi-scorecard | headline metric + delta + timeframe | `{cards:[{label,value,format?,delta?,delta_dir?,subtitle?}]}` |
| 96 | gauge | single reading against a cap | `{value,max,label}` |
| 97 | progress-ring | completion % for checklists/audits/quotas | `{value,total,label}` |
| 98 | control-chart | mean + UCL/LCL drift detection | `{values:[…], mean, ucl, lcl}` |
| 99 | pareto | bars + cumulative line (80/20 drivers) | `{categories:[…], values:[…]}` |
| 100 | quadrant | impact vs effort / risk vs likelihood | `{points:[{label,x,y}], x_label,y_label, quadrants:[…]?}` |

## Renderer map (web/render.js)

- **ECharts** (vendored): 4, 5(sparkline), 11–20, 22–32, 33–37, 39–58, 62–63, 69–71,
  73, 75–76(approx), 78, 79–83, 85–86, 96, 98–100.
- **Mermaid** (vendored): 59–61, 64–65, 68, 74, 87, 94.
- **Custom HTML/SVG/Canvas**: 1–3, 6–10, 21(partial), 38, 66–67, 72(partial), 77,
  84, 88–93, 95, 97.
- Every renderer receives the AnswerSpec and renders `data` + provenance strip
  (page chips) + confidence badge + review banner when `review_required`.

## Validation

`src/director.mjs` validates every produced AnswerSpec against the type's data
schema (structural check in `src/answers.mjs`) before returning it; invalid specs
fall back to type 1 (summary-table) with validated evidence — a broken answer is never
rendered. `tests/gallery.test.mjs` asserts all 100 types have registry entries,
sample data, a renderer, and valid AnswerSpecs.

## Synthetic gallery example — a structural AnswerSpec (type 62, sankey)

```json
{
  "id": "ans_salary_flow",
  "type_id": 62,
  "type": "sankey",
  "category": "G",
  "title": "Illustrative allocation of six months of credits",
  "narrative": "This synthetic allocation illustrates ₹8,20,000 in credits and a net increase of ₹5,62,660.",
  "data": {
    "nodes": [
      { "name": "Salary credits" }, { "name": "Gift (NEFT)" },
      { "name": "EMI" }, { "name": "Rent" }, { "name": "Other spends" },
      { "name": "Net increase" }
    ],
    "links": [
      { "source": "Salary credits", "target": "EMI", "value": 75000 },
      { "source": "Salary credits", "target": "Rent", "value": 108000 },
      { "source": "Salary credits", "target": "Other spends", "value": 74340 },
      { "source": "Salary credits", "target": "Net increase", "value": 312660 },
      { "source": "Gift (NEFT)", "target": "Net increase", "value": 250000 }
    ]
  },
  "provenance": [
    { "evidence_id": "ev_stmt_tx1", "page": 1, "bbox_norm": [0.10, 0.30, 0.40, 0.34], "span": "Salary Credit - TechNova Solutions" },
    { "evidence_id": "ev_stmt_tx14", "page": 2, "bbox_norm": [0.10, 0.55, 0.40, 0.59], "span": "NEFT - Suresh Sharma (Gift)" }
  ],
  "confidence": 0.97,
  "review_required": false,
  "generated_by": "rules",
  "model": "rule-engine"
}
```

Every type's sample data in `src/answers.mjs` must be a complete AnswerSpec of this
shape (the `data` field per the registry tables above), because the gallery renders
them as-is.

## Deterministic selection and binding

Category is the letter A–K. Gallery examples are synthetic, labeled as such and isolated from case results. Use fixed sample values, no random generation. A case answer additionally carries bindings mapping each factual JSON pointer in data and each narrative sentence index to nonempty evidence id lists. Provenance is their deduplicated union, with all sources. The mean uses each unique evidence id once. Metadata such as counts of submitted files and missing rows references the case inventory separately. Never render uncited extracted facts.

Normalize questions as in TEST_PLAN. First match a full registry name as a phrase (hyphens equivalent to spaces, longest wins). Then use the following exact test intents. Salary credit trend or वेतन क्रेडिट का रुझान → 24 (monthly actual vs declared income), compare salary and rent → 13, monthly credits trend → 23, breakdown of debits → 34, approval flow → 59 (actual case intake, checks and review path), risk quadrant → 100. Ignore word order for these English phrases. Then match selection families above in listed order, using defaults 95, 3, 23, 34, 41, 51, 59, 69, 79, 1, 92 respectively. Timeline of events → 88. Match specific registry trigger phrases before family defaults, resolving ties by lowest eligible id. Live selection returns {type_ids:[integer]} with unique ids 1–100. Validate available dimensions and source ids in both modes. No matching data, empty input, unknown intent or invalid selection returns a single type 1 evidence table with explanatory narrative. Never substitute gallery data.

Validate all required keys, finite numbers, matching dimensions and series lengths, valid link endpoints and nonnegative flow weights. Types 60–61 inherit the node and edge shapes of 59. Use ECharts custom series for forms without native support. Convert [lat,lng] to [lng,lat] only at render time.
