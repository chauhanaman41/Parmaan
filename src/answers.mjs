// Registry of the 100 dynamic answer types (ids 1–100, categories A–K),
// transcribed from docs/ANSWER_TYPES.md. Also holds sample data, renderer
// routing and AnswerSpec structural validation.
const TYPES = [
  // Category A — Tables & Matrix Views (1–10)
  { id: 1, name: 'summary-table', category: 'A', when: 'list/extract records side-by-side (invoices, clauses, specs)', keys: ['columns', 'rows'], sample: { columns: [{ key: 'field', label: 'Field' }, { key: 'value', label: 'Value' }], rows: [{ field: 'closing_balance', value: '646980.5' }, { field: 'opening_balance', value: '84320.5' }] } },
  { id: 2, name: 'pivot-table', category: 'A', when: 'rollup by two dimensions (spend by department × quarter)', keys: ['rows', 'cols', 'agg', 'values'], sample: { rows: ['Q1', 'Q2'], cols: ['Legal', 'Ops'], agg: 'sum', values: [[120, 90], [140, 110]] } },
  { id: 3, name: 'comparison-matrix', category: 'A', when: 'feature-by-option grids (vendor proposals, policy vs claim)', keys: ['options', 'criteria', 'cells'], sample: { options: ['Policy', 'Claim'], criteria: [{ key: 'amount', label: 'Amount' }, { key: 'status', label: 'Status' }], cells: [['500000', '124500'], ['active', 'pending']] } },
  { id: 4, name: 'heatmap-table', category: 'A', when: 'numeric matrix where intensity matters (risk by clause × party)', keys: ['rows', 'cols', 'values'], sample: { rows: ['Party A', 'Party B'], cols: ['Clause 1', 'Clause 2'], values: [[1, 3], [2, 1]] } },
  { id: 5, name: 'sparkline-table', category: 'A', when: 'compact rows: totals + mini trends (account, monthly balance)', keys: ['columns', 'rows'], sample: { columns: [{ key: 'month', label: 'Month' }, { key: 'balance', label: 'Balance' }], rows: [{ month: 'Sep', balance: 91200, trend: [45000, 33000, 12000, 7000, 3000, -12000] }] } },
  { id: 6, name: 'raci-matrix', category: 'A', when: 'ownership across teams/deliverables', keys: ['tasks', 'roles', 'matrix'], sample: { tasks: ['KYC check'], roles: ['Analyst', 'Reviewer'], matrix: [['R', 'A']] } },
  { id: 7, name: 'decision-matrix', category: 'A', when: 'weighted scoring of options', keys: ['options', 'criteria', 'scores', 'totals'], sample: { options: ['A', 'B'], criteria: [{ key: 'risk', label: 'Risk', weight: 0.6 }], scores: [[3, 5]], totals: [3, 5] } },
  { id: 8, name: 'crosstab', category: 'A', when: 'frequency of one category by another', keys: ['rows', 'cols', 'counts'], sample: { rows: ['A', 'B'], cols: ['X', 'Y'], counts: [[1, 2], [3, 4]] } },
  { id: 9, name: 'diff-table', category: 'A', when: 'redline between document versions', keys: ['rows'], sample: { rows: [{ field: 'clause 3', old: 'capped', new: 'uncapped', status: 'changed' }] } },
  { id: 10, name: 'glossary-index', category: 'A', when: 'alphabetized terms with definitions + page refs', keys: ['terms'], sample: { terms: [{ term: 'EMI', definition: 'Equated monthly instalment', page: 2 }] } },
  // Category B — Comparison & Ranking Charts (11–22)
  { id: 11, name: 'bar', category: 'B', when: 'discrete category comparison (regional revenue)', keys: ['categories', 'series'], seriesAlign: true, sample: { categories: ['North', 'South'], series: [{ name: 'Claims', data: [120, 90] }] } },
  { id: 12, name: 'bar-horizontal', category: 'B', when: 'long labels, survey rankings, top-N', keys: ['categories', 'series'], seriesAlign: true, sample: { categories: ['Clause 1', 'Clause 2'], series: [{ name: 'Risk', data: [1, 3] }] } },
  { id: 13, name: 'bar-grouped', category: 'B', when: 'sub-categories across periods/segments', keys: ['categories', 'series'], seriesAlign: true, sample: { categories: ['Jun', 'Jul'], series: [{ name: 'Salary', data: [95000, 95000] }, { name: 'Rent', data: [18000, 18000] }] } },
  { id: 14, name: 'lollipop', category: 'B', when: 'lower-ink alternative to dense bars', keys: ['categories', 'values'], sample: { categories: ['A', 'B'], values: [10, 20] } },
  { id: 15, name: 'bullet', category: 'B', when: 'actual vs target bands/thresholds', keys: ['items'], sample: { items: [{ label: 'Salary', value: 95000, target: 95000, ranges: [[0, 76000], [76000, 114000]] }] } },
  { id: 16, name: 'dot-plot', category: 'B', when: 'precise comparison across many categories', keys: ['items'], sample: { items: [{ label: 'A', value: 5 }, { label: 'B', value: 8 }] } },
  { id: 17, name: 'dumbbell', category: 'B', when: 'before/after gaps (baseline vs revised)', keys: ['items'], sample: { items: [{ label: 'closing_balance', a: 84320.5, b: 646980.5 }] } },
  { id: 18, name: 'tornado', category: 'B', when: 'opposing metrics (inflows vs outflows)', keys: ['categories', 'left', 'right', 'left_label', 'right_label'], sample: { categories: ['Salary', 'EMI'], left: [570000, 0], right: [0, 75000], left_label: 'Inflows', right_label: 'Outflows' } },
  { id: 19, name: 'slopegraph', category: 'B', when: 'rank/value shift between exactly two time points', keys: ['labels', 'v1', 'v2', 't1_label', 't2_label'], sample: { labels: ['A', 'B'], v1: [10, 20], v2: [12, 18], t1_label: 'Before', t2_label: 'After' } },
  { id: 20, name: 'bump', category: 'B', when: 'rank trajectories across 3+ periods', keys: ['periods', 'series'], sample: { periods: ['Q1', 'Q2', 'Q3'], series: [{ name: 'A', ranks: [1, 2, 1] }] } },
  { id: 21, name: 'pictorial', category: 'B', when: 'discrete icons = fixed counts (1 icon = N units)', keys: ['symbol', 'unit', 'items'], sample: { symbol: '🏠', unit: 100, items: [{ label: 'Home loans', value: 5 }] } },
  { id: 22, name: 'radial-bar', category: 'B', when: 'small-set cyclical/aesthetic comparison', keys: ['categories', 'values'], sample: { categories: ['A', 'B'], values: [30, 70] } },
  // Category C — Trends, Time-Series & Change (23–32)
  { id: 23, name: 'line', category: 'C', when: 'continuous metric across dates/milestones', keys: ['dates', 'series'], seriesAlign: true, sample: { dates: ['2026-09', '2026-10', '2026-11'], series: [{ name: 'Balance', data: [12450, 91200, 91200] }] } },
  { id: 24, name: 'multi-line', category: 'C', when: 'several series on one timeline', keys: ['dates', 'series'], seriesAlign: true, sample: { dates: ['Sep', 'Oct', 'Nov'], series: [{ name: 'Actual', data: [45000, 45000, 45000] }, { name: 'Declared', data: [60000, 60000, 60000] }] } },
  { id: 25, name: 'step-line', category: 'C', when: 'discrete jumps (pricing tiers, policy rates, headcount)', keys: ['dates', 'series'], seriesAlign: true, sample: { dates: ['2026', '2027'], series: [{ name: 'Rate', data: [8.65, 8.65] }] } },
  { id: 26, name: 'area', category: 'C', when: 'volume trend with fill', keys: ['dates', 'series'], seriesAlign: true, sample: { dates: ['Sep', 'Oct'], series: [{ name: 'Volume', data: [10, 20] }] } },
  { id: 27, name: 'stacked-area', category: 'C', when: 'cumulative total + component shares', keys: ['dates', 'series'], seriesAlign: true, sample: { dates: ['Sep', 'Oct'], series: [{ name: 'A', data: [10, 15] }, { name: 'B', data: [5, 5] }] } },
  { id: 28, name: 'streamgraph', category: 'C', when: 'smooth centered ribbons, thematic volume shifts', keys: ['dates', 'series'], seriesAlign: true, sample: { dates: ['Sep', 'Oct'], series: [{ name: 'A', data: [10, 12] }, { name: 'B', data: [4, 6] }] } },
  { id: 29, name: 'candlestick', category: 'C', when: 'open/high/low/close financial extracts', keys: ['dates', 'ohlc'], sample: { dates: ['2026-11-01'], ohlc: [[100, 110, 95, 105]] } },
  { id: 30, name: 'ohlc', category: 'C', when: 'compact range ticks (no bodies)', keys: ['dates', 'ohlc'], sample: { dates: ['2026-11-01'], ohlc: [[100, 110, 95, 105]] } },
  { id: 31, name: 'horizon', category: 'C', when: 'banded folded series, many rows packed vertically', keys: ['series', 'bands'], sample: { series: [{ name: 'A', data: [1, 2, 3] }], bands: 3 } },
  { id: 32, name: 'calendar-heatmap', category: 'C', when: 'daily activity/filing/incident density across a year', keys: ['year', 'values'], sample: { year: 2026, values: [['2026-12-24', 2], ['2026-12-25', 1]] } },
  // Category D — Part-to-Whole & Proportions (33–40)
  { id: 33, name: 'pie', category: 'D', when: 'simple share breakdown (few slices)', keys: ['items'], sample: { items: [{ name: 'Salary', value: 570000 }, { name: 'Gift', value: 250000 }] } },
  { id: 34, name: 'donut', category: 'D', when: 'proportions with central callout metric', keys: ['items', 'center'], sample: { items: [{ name: 'Rent', value: 108000 }, { name: 'EMI', value: 75000 }, { name: 'Other', value: 74340 }], center: { label: 'Total debits', value: '257340' } } },
  { id: 35, name: 'stacked-bar', category: 'D', when: 'part-to-whole across categories', keys: ['categories', 'series'], seriesAlign: true, sample: { categories: ['Jun', 'Jul'], series: [{ name: 'Salary', data: [95000, 95000] }, { name: 'Other', data: [32200, 32590] }] } },
  { id: 36, name: 'normalized-stacked-bar', category: 'D', when: '% mix regardless of total size', keys: ['categories', 'series'], seriesAlign: true, sample: { categories: ['Jun', 'Jul'], series: [{ name: 'Salary', data: [75, 74] }, { name: 'Other', data: [25, 26] }] } },
  { id: 37, name: 'marimekko', category: 'D', when: 'share AND scale (variable-width columns)', keys: ['segments'], sample: { segments: [{ name: 'A', width: 40, items: [{ name: 'x', value: 60 }] }] } },
  { id: 38, name: 'waffle', category: 'D', when: '10×10 / N×M grid intuitive percentages', keys: ['items', 'total', 'grid'], sample: { items: [{ name: 'Approved', value: 75 }, { name: 'Review', value: 25 }], total: 100, grid: [10, 10] } },
  { id: 39, name: 'waterfall', category: 'D', when: 'step-by-step bridges (budget variances)', keys: ['steps', 'total_label'], sample: { steps: [{ label: 'Bill 1', delta: 55800 }, { label: 'Bill 2', delta: 55800 }], total_label: 'Bills total' } },
  { id: 40, name: 'funnel', category: 'D', when: 'drop-offs across pipeline/review stages', keys: ['stages'], sample: { stages: [{ name: 'Intake', value: 20 }, { name: 'Extract', value: 18 }, { name: 'Review', value: 2 }] } },
  // Category E — Distribution & Statistical Plots (41–50)
  { id: 41, name: 'histogram', category: 'E', when: 'frequency buckets for continuous numbers', keys: ['values'], sample: { values: [12000, 18000, 45000, 95000] } },
  { id: 42, name: 'boxplot', category: 'E', when: 'median/quartiles/outliers across groups', keys: ['groups'], sample: { groups: [{ name: 'Debits', values: [12000, 18000, 590, 4200] }] } },
  { id: 43, name: 'violin', category: 'E', when: 'box stats + density shape', keys: ['groups'], sample: { groups: [{ name: 'Debits', values: [12000, 18000, 590] }] } },
  { id: 44, name: 'beeswarm', category: 'E', when: 'points packed without overlap', keys: ['groups'], sample: { groups: [{ name: 'Debits', values: [12000, 18000] }] } },
  { id: 45, name: 'strip', category: 'E', when: 'raw observations, slight jitter', keys: ['groups'], sample: { groups: [{ name: 'Debits', values: [12000, 18000] }] } },
  { id: 46, name: 'density', category: 'E', when: 'smoothed KDE curves', keys: ['groups'], sample: { groups: [{ name: 'Debits', values: [12000, 18000, 95000] }] } },
  { id: 47, name: 'cdf', category: 'E', when: 'share at or below each threshold', keys: ['values'], sample: { values: [590, 4200, 12000, 95000] } },
  { id: 48, name: 'qq', category: 'E', when: 'observed vs theoretical quantiles', keys: ['observed', 'theoretical'], sample: { observed: [1, 2, 3], theoretical: [1, 2, 3] } },
  { id: 49, name: 'errorbar', category: 'E', when: 'point estimates ± confidence/margins', keys: ['labels', 'values', 'errors'], sample: { labels: ['closing_balance'], values: [646980.5], errors: [500] } },
  { id: 50, name: 'ridgeline', category: 'E', when: 'overlapping distributions across cohorts', keys: ['groups'], sample: { groups: [{ name: 'A', values: [1, 2, 3] }, { name: 'B', values: [2, 3, 4] }] } },
  // Category F — Correlation, Multi-Variable & Matrix Plots (51–58)
  { id: 51, name: 'scatter', category: 'F', when: 'two numeric variables (cost vs duration)', keys: ['points', 'x_label', 'y_label'], sample: { points: [[1000, 2], [2000, 4]], x_label: 'Cost', y_label: 'Days' } },
  { id: 52, name: 'bubble', category: 'F', when: 'three-variable scatter (size = 3rd)', keys: ['points', 'labels'], sample: { points: [[1000, 2, 30], [2000, 4, 60]], labels: ['A', 'B'] } },
  { id: 53, name: 'connected-scatter', category: 'F', when: 'time-ordered path through two metrics', keys: ['points'], sample: { points: [[1000, 2], [2000, 4]] } },
  { id: 54, name: 'corr-heatmap', category: 'F', when: 'pairwise correlation matrix', keys: ['variables', 'matrix'], sample: { variables: ['A', 'B'], matrix: [[1, 0.5], [0.5, 1]] } },
  { id: 55, name: 'splom', category: 'F', when: 'grid of scatter plots for exploratory audit', keys: ['variables', 'rows'], sample: { variables: ['A', 'B'], rows: [[1, 2], [3, 4]] } },
  { id: 56, name: 'radar', category: 'F', when: 'multi-axis profile, 3–8 criteria', keys: ['axes', 'series'], sample: { axes: ['Completeness', 'Freshness'], series: [{ name: 'File', values: [90, 80] }] } },
  { id: 57, name: 'parallel', category: 'F', when: 'multi-attribute records across vertical axes', keys: ['dims', 'rows'], sample: { dims: ['A', 'B'], rows: [[1, 2], [3, 4]] } },
  { id: 58, name: 'glyph', category: 'F', when: 'composite icons encoding several attributes', keys: ['points'], sample: { points: [{ x: 1, y: 2, size: 3, color: 'red', label: 'A' }] } },
  // Category G — Flow, Process & State Diagrams (59–68)
  { id: 59, name: 'flowchart', category: 'G', when: 'procedural logic, approvals, branching', keys: ['nodes', 'edges'], sample: { nodes: [{ id: 'a', label: 'Intake', kind: 'start' }, { id: 'b', label: 'Review', kind: 'decision' }], edges: [{ from: 'a', to: 'b' }] } },
  { id: 60, name: 'swimlane', category: 'G', when: 'cross-functional handoffs by role', keys: ['lanes', 'edges'], sample: { lanes: [{ name: 'Analyst', nodes: [{ id: 'a', label: 'Extract' }] }], edges: [{ from: 'a', to: 'a' }] } },
  { id: 61, name: 'bpmn', category: 'G', when: 'formal events/gateways/tasks (approx)', keys: ['nodes', 'edges'], sample: { nodes: [{ id: 'a', label: 'Check', kind: 'task' }], edges: [{ from: 'a', to: 'a' }] } },
  { id: 62, name: 'sankey', category: 'G', when: 'proportional flows (money, allocation)', keys: ['nodes', 'links'], sample: { nodes: [{ name: 'Salary' }, { name: 'EMI' }], links: [{ source: 'Salary', target: 'EMI', value: 75000 }] } },
  { id: 63, name: 'alluvial', category: 'G', when: 'cohort/classification migrations across stages', keys: ['stages', 'links'], sample: { stages: [{ name: 'S0', items: [{ name: 'A', value: 10 }] }], links: [{ source: 's0:A', target: 's1:A', value: 10 }] } },
  { id: 64, name: 'sequence', category: 'G', when: 'time-ordered system/actor interactions', keys: ['actors', 'messages'], sample: { actors: ['User', 'System'], messages: [{ from: 'User', to: 'System', label: 'ask' }] } },
  { id: 65, name: 'state', category: 'G', when: 'lifecycle states (Draft→Review→Signed)', keys: ['states', 'initial', 'transitions'], sample: { states: ['Draft', 'Review'], initial: 'Draft', transitions: [{ from: 'Draft', to: 'Review', event: 'submit' }] } },
  { id: 66, name: 'value-stream', category: 'G', when: 'cycle times, wait times, bottlenecks', keys: ['steps'], sample: { steps: [{ name: 'Extract', va_time: 10, wait_time: 5, owner: 'AI' }] } },
  { id: 67, name: 'sipoc', category: 'G', when: 'suppliers/inputs/process/outputs/customers', keys: ['suppliers', 'inputs', 'process', 'outputs', 'customers'], sample: { suppliers: ['S1'], inputs: ['Docs'], process: ['Extract'], outputs: ['Fields'], customers: ['Underwriter'] } },
  { id: 68, name: 'dfd', category: 'G', when: 'sources, transforms, stores, sinks', keys: ['nodes', 'edges'], sample: { nodes: [{ id: 'a', label: 'Store', kind: 'store' }], edges: [{ from: 'a', to: 'a' }] } },
  // Category H — Hierarchy, Trees & Relationships (69–78)
  { id: 69, name: 'treemap', category: 'H', when: 'nested rectangles sized by metric', keys: ['name', 'value', 'children'], sample: { name: 'Spend', value: 100, children: [{ name: 'Rent', value: 60 }, { name: 'EMI', value: 40 }] } },
  { id: 70, name: 'sunburst', category: 'H', when: 'radial concentric multi-level', keys: ['name', 'value', 'children'], sample: { name: 'Spend', value: 100, children: [{ name: 'Rent', value: 60 }] } },
  { id: 71, name: 'icicle', category: 'H', when: 'rectangular layered hierarchy', keys: ['name', 'value', 'children'], sample: { name: 'Spend', value: 100, children: [{ name: 'Rent', value: 60 }] } },
  { id: 72, name: 'dendrogram', category: 'H', when: 'hierarchical clustering trees', keys: ['tree'], sample: { tree: { name: 'root', children: [{ name: 'a' }, { name: 'b' }] } } },
  { id: 73, name: 'org-chart', category: 'H', when: 'reporting lines / governance', keys: ['tree'], sample: { tree: { name: 'CO', title: 'Compliance Officer', children: [{ name: 'Analyst' }] } } },
  { id: 74, name: 'mindmap', category: 'H', when: 'central topic branching', keys: ['tree'], sample: { tree: { name: 'KYC', children: [{ name: 'PAN' }, { name: 'Aadhaar' }] } } },
  { id: 75, name: 'network', category: 'H', when: 'entities + links (people, contracts, citations)', keys: ['nodes', 'links'], sample: { nodes: [{ id: 'a', name: 'A', group: 1 }], links: [{ source: 'a', target: 'b', value: 1 }] } },
  { id: 76, name: 'chord', category: 'H', when: 'circular bidirectional relationships', keys: ['names', 'matrix'], sample: { names: ['A', 'B'], matrix: [[0, 2], [2, 0]] } },
  { id: 77, name: 'arc', category: 'H', when: 'linear node ordering + curved arcs', keys: ['nodes', 'links'], sample: { nodes: [{ id: 'a', name: 'A' }], links: [{ source: 'a', target: 'b', value: 1 }] } },
  { id: 78, name: 'adjacency-matrix', category: 'H', when: 'square grid of dense links', keys: ['names', 'matrix'], sample: { names: ['A', 'B'], matrix: [[0, 1], [1, 0]] } },
  // Category I — Geospatial & Map Visualizations (79–86)
  { id: 79, name: 'choropleth', category: 'I', when: 'regions shaded by rates/counts/coverage', keys: ['map', 'values'], sample: { map: 'india', values: [{ name: 'Maharashtra', value: 12 }] } },
  { id: 80, name: 'prop-symbol-map', category: 'I', when: 'bubbles scaled by volume at coordinates', keys: ['points'], sample: { points: [{ name: 'Mumbai', coord: [19.07, 72.87], value: 12 }] } },
  { id: 81, name: 'point-map', category: 'I', when: 'exact locations of facilities/incidents', keys: ['points'], sample: { points: [{ name: 'Mumbai', coord: [19.07, 72.87] }] } },
  { id: 82, name: 'heat-density-map', category: 'I', when: 'spatial clustering of events/addresses', keys: ['points'], sample: { points: [{ coord: [19.07, 72.87], value: 3 }] } },
  { id: 83, name: 'flow-map', category: 'I', when: 'routes/corridors between places', keys: ['flows'], sample: { flows: [{ from: [19.07, 72.87], to: [28.61, 77.20], value: 5 }] } },
  { id: 84, name: 'hexbin', category: 'I', when: 'equal-area tessellation', keys: ['points'], sample: { points: [[19.07, 72.87], [28.61, 77.20]] } },
  { id: 85, name: 'cartogram', category: 'I', when: 'territory distorted by metric (approx: shaded map + note)', keys: ['values'], sample: { values: [{ name: 'Maharashtra', value: 12 }] } },
  { id: 86, name: 'contour', category: 'I', when: 'isolines for risk/coverage (approx: heatmap)', keys: ['grid', 'x', 'y'], sample: { grid: [[1, 2], [3, 4]], x: [0, 1], y: [0, 1] } },
  // Category J — Text, Document & Narrative Visuals (87–94)
  { id: 87, name: 'gantt', category: 'J', when: 'schedules, dependencies, overlapping durations', keys: ['tasks'], sample: { tasks: [{ name: 'KYC', start: '2026-12-24', end: '2026-12-30', pct: 50 }] } },
  { id: 88, name: 'milestone-timeline', category: 'J', when: 'chronological events, filings, markers', keys: ['events'], sample: { events: [{ date: '2026-11-30', title: 'Order', detail: 'Interim injunction' }, { date: '2027-01-15', title: 'Hearing', kind: 'hearing' }] } },
  { id: 89, name: 'swimlane-roadmap', category: 'J', when: 'theme releases across quarters', keys: ['themes', 'quarters'], sample: { themes: [{ name: 'KYC', items: [{ label: 'PAN check', q_start: 'Q1', q_end: 'Q1' }] }], quarters: ['Q1', 'Q2'] } },
  { id: 90, name: 'wordcloud', category: 'J', when: 'keyword frequency snapshot', keys: ['words'], sample: { words: [{ text: 'EMI', weight: 10 }, { text: 'Rent', weight: 6 }] } },
  { id: 91, name: 'phrase-net', category: 'J', when: 'co-occurring words by syntactic patterns', keys: ['nodes', 'links'], sample: { nodes: [{ id: 'a', label: 'salary' }], links: [{ source: 'a', target: 'b', value: 1 }] } },
  { id: 92, name: 'doc-heatmap', category: 'J', when: 'section-by-section density of mentions/risks', keys: ['sections'], sample: { sections: [{ name: 'Liability', pages: [1, 2], score: 0.8 }] } },
  { id: 93, name: 'concordance', category: 'J', when: 'keyword-in-context hits aligned', keys: ['term', 'hits'], sample: { term: 'liability', hits: [{ page: 1, context: '...liability capped...' }] } },
  { id: 94, name: 'er-diagram', category: 'J', when: 'tables, PKs, FK links', keys: ['entities', 'relations'], sample: { entities: [{ name: 'case', fields: [{ name: 'id', key: 'PK', type: 'text' }] }], relations: [{ from: 'case', to: 'evidence', label: 'has' }] } },
  // Category K — Specialized, KPI & Executive Displays (95–100)
  { id: 95, name: 'kpi-scorecard', category: 'K', when: 'headline metric + delta + timeframe', keys: ['cards'], sample: { cards: [{ label: 'Closing balance', value: '646980.5', subtitle: 'statement' }, { label: 'Flags', value: '5' }] } },
  { id: 96, name: 'gauge', category: 'K', when: 'single reading against a cap', keys: ['value', 'max', 'label'], sample: { value: 0.97, max: 1, label: 'Confidence' } },
  { id: 97, name: 'progress-ring', category: 'K', when: 'completion % for checklists/audits/quotas', keys: ['value', 'total', 'label'], sample: { value: 5, total: 6, label: 'Documents' } },
  { id: 98, name: 'control-chart', category: 'K', when: 'mean + UCL/LCL drift detection', keys: ['values', 'mean', 'ucl', 'lcl'], sample: { values: [10, 11, 9], mean: 10, ucl: 12, lcl: 8 } },
  { id: 99, name: 'pareto', category: 'K', when: 'bars + cumulative line (80/20 drivers)', keys: ['categories', 'values'], sample: { categories: ['A', 'B'], values: [70, 30] } },
  { id: 100, name: 'quadrant', category: 'K', when: 'impact vs effort / risk vs likelihood', keys: ['points', 'x_label', 'y_label'], sample: { points: [{ label: 'Clause 3', x: 1, y: 3 }], x_label: 'Likelihood', y_label: 'Impact' } },
];

export const TYPE_COUNT = TYPES.length;

const byId = new Map(TYPES.map((t) => [t.id, t]));
export function typeById(id) {
  return byId.get(Number(id)) || null;
}
export function typeByName(name) {
  return TYPES.find((t) => t.name === name) || null;
}
export function allTypes() {
  return TYPES;
}

// Renderer routing (web/render.js consumes this).
const ECHARTS = new Set(['heatmap-table', 'sparkline-table', 'bar', 'bar-horizontal', 'bar-grouped', 'lollipop', 'bullet', 'dot-plot', 'dumbbell', 'tornado', 'slopegraph', 'bump', 'radial-bar', 'line', 'multi-line', 'step-line', 'area', 'stacked-area', 'streamgraph', 'candlestick', 'ohlc', 'horizon', 'calendar-heatmap', 'pie', 'donut', 'stacked-bar', 'normalized-stacked-bar', 'marimekko', 'waterfall', 'funnel', 'histogram', 'boxplot', 'violin', 'beeswarm', 'strip', 'density', 'cdf', 'qq', 'errorbar', 'ridgeline', 'scatter', 'bubble', 'connected-scatter', 'corr-heatmap', 'splom', 'radar', 'parallel', 'glyph', 'sankey', 'alluvial', 'treemap', 'sunburst', 'icicle', 'org-chart', 'network', 'chord', 'adjacency-matrix', 'choropleth', 'prop-symbol-map', 'point-map', 'heat-density-map', 'flow-map', 'cartogram', 'contour', 'gauge', 'control-chart', 'pareto', 'quadrant']);
const MERMAID = new Set(['flowchart', 'swimlane', 'bpmn', 'sequence', 'state', 'dfd', 'mindmap', 'gantt', 'er-diagram']);

export function rendererFor(name) {
  if (ECHARTS.has(name)) return 'echarts';
  if (MERMAID.has(name)) return 'mermaid';
  return 'html';
}

export function sampleAnswerSpec(typeId) {
  const t = typeById(typeId);
  if (!t) return null;
  return {
    id: `ans_gallery_${typeId}`,
    type_id: t.id,
    type: t.name,
    category: t.category,
    title: `Sample: ${t.name}`,
    narrative: 'Synthetic gallery example — not from a real case.',
    data: JSON.parse(JSON.stringify(t.sample)),
    provenance: [{ evidence_id: 'gallery_synthetic', page: 1, bbox_norm: [0.1, 0.2, 0.3, 0.4], span: 'synthetic' }],
    confidence: 0.97,
    review_required: false,
    generated_by: 'rules',
    model: 'rule-engine',
  };
}

export function validateAnswerSpec(spec) {
  const errors = [];
  const t = typeById(spec && spec.type_id);
  if (!t) return { ok: false, errors: ['unknown type_id'] };
  if (spec.type !== t.name) errors.push(`type mismatch: '${spec.type}' != '${t.name}'`);
  if (spec.category !== t.category) errors.push(`category mismatch: '${spec.category}' != '${t.category}'`);
  if (!spec.data || typeof spec.data !== 'object') {
    errors.push('data must be an object');
  } else {
    for (const k of t.keys) {
      if (!(k in spec.data)) errors.push(`missing data key '${k}'`);
    }
    if (t.seriesAlign) {
      const axis = spec.data.categories || spec.data.dates;
      if (Array.isArray(axis) && Array.isArray(spec.data.series)) {
        for (const s of spec.data.series) {
          if (!Array.isArray(s.data) || s.data.length !== axis.length) {
            errors.push(`series '${s.name}' length != axis length`);
          }
        }
      }
    }
  }
  return { ok: errors.length === 0, errors };
}
