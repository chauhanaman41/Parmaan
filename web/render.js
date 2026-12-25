// render.js — renders AnswerSpecs for all 100 answer types (ANSWER_TYPES.md).
// Exposes window.PRAMAAN_RENDER = { renderAnswer, renderBody, rendererFor }.
// ECharts uses the canvas renderer with a ResizeObserver per instance; Mermaid
// runs with securityLevel strict and sanitized labels. Narrative text is set
// via textContent everywhere except the Mermaid SVG output.
(function () {
  'use strict';

  // ---- Renderer routing (mirrors src/answers.mjs) ---------------------------

  const ECHARTS = new Set(['heatmap-table', 'sparkline-table', 'bar', 'bar-horizontal', 'bar-grouped', 'lollipop', 'bullet', 'dot-plot', 'dumbbell', 'tornado', 'slopegraph', 'bump', 'radial-bar', 'line', 'multi-line', 'step-line', 'area', 'stacked-area', 'streamgraph', 'candlestick', 'ohlc', 'horizon', 'calendar-heatmap', 'pie', 'donut', 'stacked-bar', 'normalized-stacked-bar', 'marimekko', 'waterfall', 'funnel', 'histogram', 'boxplot', 'violin', 'beeswarm', 'strip', 'density', 'cdf', 'qq', 'errorbar', 'ridgeline', 'scatter', 'bubble', 'connected-scatter', 'corr-heatmap', 'splom', 'radar', 'parallel', 'glyph', 'sankey', 'alluvial', 'treemap', 'sunburst', 'icicle', 'org-chart', 'network', 'chord', 'adjacency-matrix', 'choropleth', 'prop-symbol-map', 'point-map', 'heat-density-map', 'flow-map', 'cartogram', 'contour', 'gauge', 'control-chart', 'pareto', 'quadrant']);
  const MERMAID = new Set(['flowchart', 'swimlane', 'bpmn', 'sequence', 'state', 'dfd', 'mindmap', 'gantt', 'er-diagram']);
  // Types rendered with an acknowledged approximation (ANSWER_TYPES.md map).
  const APPROX = new Set(['swimlane', 'bpmn', 'alluvial', 'dendrogram', 'chord', 'heat-density-map', 'hexbin', 'cartogram', 'contour']);

  function rendererFor(name) {
    if (ECHARTS.has(name)) return 'echarts';
    if (MERMAID.has(name)) return 'mermaid';
    return 'html';
  }

  // ---- DOM helpers (textContent only — no innerHTML for data) ---------------

  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') node.className = v;
      else if (k === 'dataset') for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = String(dv);
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined) node.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : String(v ?? ''));
  const PALETTE = ['#1a5fb4', '#26a269', '#e66100', '#813d9c', '#c01c28', '#865e3c', '#3584e4', '#33d17a', '#f5c211', '#9141ac'];

  function chip(text, cls) { return h('span', { class: 'chip' + (cls ? ' ' + cls : '') }, text); }
  function badge(text, cls) { return h('span', { class: 'badge ' + cls }, text); }

  function confidenceBadge(conf, reviewRequired) {
    if (reviewRequired) return badge('REVIEW REQUIRED', 'review');
    const c = Number(conf) || 0;
    if (c >= 0.9) return badge(Math.round(c * 100) + '%', 'ok');
    if (c >= 0.6) return badge(Math.round(c * 100) + '%', 'warn');
    return badge(Math.round(c * 100) + '%', 'bad');
  }

  function provenanceStrip(prov) {
    const strip = h('div', { class: 'prov-strip' });
    for (const p of prov || []) {
      const bbox = Array.isArray(p.bbox_norm) ? p.bbox_norm.map((x) => Number(x).toFixed(2)).join(',') : '—';
      const span = p.span != null ? String(p.span).slice(0, 60) : '';
      const tip = `evidence ${p.evidence_id}\npage ${p.page ?? '—'}\nbbox [${bbox}]\nspan: ${span || '—'}`;
      strip.appendChild(h('span', { class: 'prov-chip', title: tip, dataset: { tip } }, `p.${p.page ?? '—'}`));
    }
    return strip;
  }

  function blockedBanner(flagTitles) {
    return h('div', { class: 'review-banner' },
      h('div', { class: 'msg' }, h('strong', {}, 'Awaiting review — '),
        'this answer cites evidence with open review-required flags: ' + (flagTitles.join('; ') || 'review queue')),
      badge('BLOCKED', 'review'));
  }

  // ---- Chart plumbing -------------------------------------------------------

  const chartInst = new WeakMap();
  const observers = new WeakMap();

  function chart(el, option) {
    const old = chartInst.get(el);
    if (old) old.dispose();
    const inst = echarts.init(el, null, { renderer: 'canvas' });
    inst.setOption(option);
    chartInst.set(el, inst);
    const prev = observers.get(el);
    if (prev) prev.disconnect();
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el);
    observers.set(el, ro);
    return inst;
  }

  function baseOpt(extra) {
    return Object.assign({
      animation: false,
      grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
      tooltip: { trigger: 'item', valueFormatter: (v) => (typeof v === 'number' ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : v) },
      textStyle: { fontFamily: 'inherit' },
    }, extra || {});
  }

  function catAxes(cats, horiz) {
    return {
      xAxis: horiz ? { type: 'value' } : { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      yAxis: horiz ? { type: 'category', data: cats, axisLabel: { hideOverlap: true } } : { type: 'value' },
    };
  }

  // ---- Mermaid --------------------------------------------------------------

  let mermaidReady = false;
  function ensureMermaid() {
    if (!mermaidReady) {
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', suppressErrorRendering: true });
      mermaidReady = true;
    }
  }
  let mmSeq = 0;

  // Labels are the only data-driven part of generated diagrams; strip
  // anything that could inject directives, HTML or syntax.
  function mmLabel(s) {
    return String(s ?? '').replace(/[<>`"{}%#;]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function mermaidDiagram(el, code) {
    ensureMermaid();
    const host = h('div', { class: 'mermaid-host' });
    el.appendChild(host);
    mermaid.render(`mm_${Date.now()}_${mmSeq++}`, code)
      .then(({ svg }) => { host.innerHTML = svg; })
      .catch(() => { host.textContent = 'Diagram could not be rendered.'; });
  }

  // ---- Statistics helpers ---------------------------------------------------

  function sorted(values) { return values.map(num).sort((a, b) => a - b); }
  function quantile(v, p) {
    if (!v.length) return 0;
    const pos = (v.length - 1) * p;
    const lo = Math.floor(pos), hi = Math.ceil(pos);
    return v[lo] + (v[hi] - v[lo]) * (pos - lo);
  }
  function mean(v) { return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
  function std(v) {
    if (v.length < 2) return 0;
    const m = mean(v);
    return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / (v.length - 1));
  }
  function gaussian(x, mu, sigma) { return Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI)); }
  function kde(values, points = 60) {
    const v = sorted(values);
    if (!v.length) return { xs: [], ys: [] };
    if (v.length === 1) return { xs: [v[0]], ys: [1] };
    const bw = Math.max(1.06 * std(v) * Math.pow(v.length, -0.2), (v[v.length - 1] - v[0]) / points / 4 || 1e-6);
    const lo = v[0] - 3 * bw, hi = v[v.length - 1] + 3 * bw;
    const xs = [], ys = [];
    for (let i = 0; i <= points; i++) {
      const x = lo + ((hi - lo) * i) / points;
      xs.push(x);
      ys.push(v.reduce((a, d) => a + gaussian(x, d, bw), 0) / v.length);
    }
    return { xs, ys };
  }
  function histogramBins(values) {
    const v = sorted(values);
    if (!v.length) return [];
    const k = Math.max(3, Math.min(20, Math.ceil(Math.log2(v.length) + 1)));
    const lo = v[0], hi = v[v.length - 1];
    const width = hi === lo ? 1 : (hi - lo) / k;
    const bins = Array.from({ length: k }, () => 0);
    for (const x of v) bins[Math.min(k - 1, Math.floor((x - lo) / width))]++;
    return bins.map((count, i) => ({ label: fmt(lo + i * width), count }));
  }

  // ---- India geo map --------------------------------------------------------

  let indiaPromise = null;
  function indiaGeo() {
    if (!indiaPromise) {
      indiaPromise = fetch('vendor/india-states.geojson')
        .then((r) => r.json())
        .then((geo) => {
          const byState = new Map();
          for (const f of geo.features) {
            const name = f.properties && (f.properties.st_nm || f.properties.ST_NM || f.properties.name);
            if (!name) continue;
            if (!byState.has(name)) byState.set(name, []);
            byState.get(name).push(f);
          }
          const out = { type: 'FeatureCollection', features: [] };
          for (const feats of byState.values()) {
            if (feats.length === 1) { out.features.push(feats[0]); continue; }
            const geom = feats[0].geometry.type.startsWith('Multi')
              ? { type: feats[0].geometry.type, coordinates: feats.flatMap((f) => f.geometry.coordinates) }
              : { type: 'Multi' + feats[0].geometry.type, coordinates: feats.map((f) => f.geometry.coordinates) };
            out.features.push({ type: 'Feature', properties: feats[0].properties, geometry: geom });
          }
          echarts.registerMap('india', out);
          return true;
        })
        .catch((e) => { indiaPromise = null; throw e; });
    }
    return indiaPromise;
  }

  // [lat, lng] → [lng, lat] only at render time.
  function lngLat(coord) { return [num(coord[1]), num(coord[0])]; }

  function geoOpt(dataSeries) {
    return baseOpt({
      geo: {
        map: 'india', roam: false, itemStyle: { areaColor: '#eef1f6', borderColor: '#b9c2cf' },
        emphasis: { itemStyle: { areaColor: '#dbe7f6' }, label: { show: false } },
      },
      series: dataSeries,
    });
  }

  // ---- Renderer bodies (one per type family) --------------------------------

  const bodies = {};

  // ---- Category A: tables & matrices (HTML) ----

  function dataTable(columns, rows, cellClass) {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, columns.map((c) => h('th', {}, c.label ?? c))));
    table.appendChild(thead);
    const tbody = h('tbody');
    for (const row of rows || []) {
      tbody.appendChild(h('tr', {}, columns.map((c) => {
        const key = c.key ?? c;
        const val = row[key];
        const td = h('td', {}, val == null ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val));
        if (cellClass) td.className = cellClass(val);
        return td;
      })));
    }
    table.appendChild(tbody);
    return table;
  }

  bodies[1] = (d, el) => {
    const verdict = (v) => (v === 'pass' ? 'verdict-pass' : v === 'fail' ? 'verdict-fail' : v === 'needs_review' ? 'verdict-needs_review' : '');
    el.appendChild(dataTable(d.columns, d.rows, verdict));
  };

  bodies[2] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, [h('th', {}, d.agg ? d.agg : 'value')].concat((d.cols || []).map((c) => h('th', {}, c)))));
    table.appendChild(thead);
    const tbody = h('tbody');
    (d.rows || []).forEach((r, i) => {
      tbody.appendChild(h('tr', {}, [h('th', {}, r)].concat((d.cols || []).map((_, j) => h('td', {}, fmt((d.values || [])[i]?.[j]))))));
    });
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[3] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, [h('th', {})].concat((d.options || []).map((o) => h('th', {}, o)))));
    table.appendChild(thead);
    const tbody = h('tbody');
    (d.criteria || []).forEach((c, i) => {
      tbody.appendChild(h('tr', {}, [h('th', {}, c.label ?? c.key ?? c)].concat((d.options || []).map((_, j) => h('td', {}, fmt((d.cells || [])[i]?.[j]))))));
    });
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[4] = (d, el) => {
    const data = [];
    (d.rows || []).forEach((r, i) => (d.cols || []).forEach((c, j) => data.push([j, i, num((d.values || [])[i]?.[j])])));
    const max = Math.max(1, ...data.map((x) => x[2]));
    chart(el, baseOpt({
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: d.cols, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'category', data: d.rows, axisLabel: { hideOverlap: true } },
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', top: 0, inRange: { color: ['#eef4fb', '#1a5fb4'] } },
      series: [{ type: 'heatmap', data, label: { show: true, formatter: (p) => fmt(p.value[2]) } }],
    }));
  };

  bodies[5] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, (d.columns || []).map((c) => h('th', {}, c.label ?? c))));
    table.appendChild(thead);
    const tbody = h('tbody');
    for (const row of d.rows || []) {
      const tds = (d.columns || []).map((c) => {
        const key = c.key ?? c;
        if (key === 'trend') {
          const vals = (row.trend || []).map(num);
          const td = h('td', {});
          if (vals.length) {
            const lo = Math.min(...vals), hi = Math.max(...vals);
            const pts = vals.map((v, i) => `${(i * 60) / Math.max(1, vals.length - 1)},${hi === lo ? 8 : 16 - ((v - lo) / (hi - lo)) * 14}`).join(' ');
            const svg = h('svg', { width: 64, height: 18, viewBox: '0 0 60 18' });
            svg.appendChild(h('polyline', { points: pts, fill: 'none', stroke: '#1a5fb4', 'stroke-width': 1.5 }));
            td.appendChild(svg);
          }
          return td;
        }
        return h('td', {}, fmt(row[key]));
      });
      tbody.appendChild(h('tr', {}, tds));
    }
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[6] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, [h('th', {})].concat((d.roles || []).map((r) => h('th', {}, r)))));
    table.appendChild(thead);
    const tbody = h('tbody');
    (d.tasks || []).forEach((t, i) => {
      tbody.appendChild(h('tr', {}, [h('th', {}, t)].concat((d.roles || []).map((_, j) => {
        const cell = (d.matrix || [])[i]?.[j] ?? '';
        const td = h('td', {});
        if (cell) td.appendChild(chip(cell, cell === 'R' ? 'accent' : ''));
        return td;
      }))));
    });
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[7] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, [h('th', {}, 'criterion'), h('th', {}, 'weight')].concat((d.options || []).map((o) => h('th', {}, o)))));
    table.appendChild(thead);
    const tbody = h('tbody');
    (d.criteria || []).forEach((c, i) => {
      tbody.appendChild(h('tr', {}, [
        h('td', {}, c.label ?? c.key ?? c),
        h('td', {}, fmt(c.weight ?? '')),
      ].concat((d.options || []).map((_, j) => h('td', {}, fmt((d.scores || [])[i]?.[j]))))));
    });
    if (Array.isArray(d.totals) && d.totals.length) {
      tbody.appendChild(h('tr', {}, [h('th', {}, 'total'), h('td', {})].concat(d.totals.map((t) => h('td', {}, h('strong', {}, fmt(t)))))));
    }
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[8] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, [h('th', {})].concat((d.cols || []).map((c) => h('th', {}, c)))));
    table.appendChild(thead);
    const tbody = h('tbody');
    (d.rows || []).forEach((r, i) => {
      tbody.appendChild(h('tr', {}, [h('th', {}, r)].concat((d.cols || []).map((_, j) => h('td', {}, fmt((d.counts || [])[i]?.[j]))))));
    });
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[9] = (d, el) => {
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, ['field', 'old', 'new', 'status'].map((c) => h('th', {}, c))));
    table.appendChild(thead);
    const tbody = h('tbody');
    for (const r of d.rows || []) {
      const st = r.status;
      const stBadge = st === 'added' ? badge('added', 'ok') : st === 'removed' ? badge('removed', 'bad') : st === 'changed' ? badge('changed', 'warn') : badge(st ?? 'same', 'neutral');
      tbody.appendChild(h('tr', {}, [
        h('td', {}, r.field),
        h('td', { class: st === 'removed' || st === 'changed' ? 'diff-removed' : '' }, fmt(r.old)),
        h('td', { class: st === 'added' || st === 'changed' ? 'diff-added' : '' }, fmt(r.new)),
        h('td', {}, stBadge),
      ]));
    }
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[10] = (d, el) => {
    const dl = h('div', {});
    for (const t of d.terms || []) {
      dl.appendChild(h('div', { class: 'mb' },
        h('strong', {}, t.term), ' — ', t.definition, t.page ? ` (page ${t.page})` : ''));
    }
    el.appendChild(dl);
  };

  // ---- Category B: comparison & ranking ----

  function catSeriesBody(d, el, opts = {}) {
    const cats = d.categories || d.dates || [];
    const series = (d.series || []).map((s, i) => Object.assign({
      name: s.name || `series ${i + 1}`,
      type: opts.type || 'bar',
      data: (s.data || []).map(num),
    }, opts.seriesExtra || {}));
    chart(el, baseOpt(Object.assign(catAxes(cats, opts.horiz), { series })));
  }

  bodies[11] = (d, el) => catSeriesBody(d, el, {});
  bodies[12] = (d, el) => catSeriesBody(d, el, { horiz: true });
  bodies[13] = (d, el) => catSeriesBody(d, el, {});

  bodies[14] = (d, el) => {
    const cats = d.categories || [];
    chart(el, baseOpt(Object.assign(catAxes(cats, false), {
      series: [
        { type: 'bar', data: (d.values || []).map(num), barWidth: 3, itemStyle: { color: '#1a5fb4' } },
        { type: 'scatter', data: (d.values || []).map(num), symbolSize: 12, itemStyle: { color: '#1a5fb4' } },
      ],
    })));
  };

  bodies[15] = (d, el) => {
    const wrap = h('div', {});
    for (const it of d.items || []) {
      const max = Math.max(num(it.value), num(it.target), ...(it.ranges || []).flatMap((r) => [num(r[0]), num(r[1])]), 1);
      const track = h('div', { style: 'position:relative;height:22px;background:#eef1f6;border-radius:6px;margin:4px 0;' });
      for (const [a, b] of it.ranges || []) {
        track.appendChild(h('div', { style: `position:absolute;left:${(num(a) / max) * 100}%;width:${Math.max(0.5, ((num(b) - num(a)) / max) * 100)}%;top:0;bottom:0;background:#dbe7f6;` }));
      }
      track.appendChild(h('div', { style: `position:absolute;left:${(num(it.value) / max) * 100}%;top:0;bottom:0;width:3px;background:#1a5fb4;` }));
      if (it.target != null) track.appendChild(h('div', { style: `position:absolute;left:${(num(it.target) / max) * 100}%;top:-2px;bottom:-2px;width:2px;background:#c01c28;` }));
      wrap.appendChild(h('div', { class: 'flex spread' },
        h('span', {}, it.label),
        h('span', { class: 'dim' }, `${fmt(it.value)} / target ${fmt(it.target)}`)));
      wrap.appendChild(track);
    }
    el.appendChild(wrap);
  };

  bodies[16] = (d, el) => {
    const cats = (d.items || []).map((i) => i.label);
    const vals = (d.items || []).map((i) => num(i.value));
    chart(el, baseOpt(Object.assign(catAxes(cats, true), {
      series: [{ type: 'scatter', data: vals, symbolSize: 10, itemStyle: { color: '#1a5fb4' } }],
    })));
  };

  bodies[17] = (d, el) => {
    const items = d.items || [];
    const cats = items.map((i) => i.label);
    const lineData = [];
    const dots = [];
    items.forEach((i, idx) => {
      lineData.push([cats[idx], num(i.a)], [cats[idx], num(i.b)], null);
      dots.push({ value: [cats[idx], num(i.a)], itemStyle: { color: '#1a5fb4' } });
      dots.push({ value: [cats[idx], num(i.b)], itemStyle: { color: '#26a269' } });
    });
    chart(el, baseOpt({
      xAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [
        { type: 'line', data: lineData, symbol: 'none', connectNulls: false, lineStyle: { color: '#9aa7b4', width: 2 }, z: 1 },
        { type: 'scatter', data: dots, symbolSize: 9, z: 2 },
      ],
      legend: { data: ['before', 'after'], top: 0 },
    }));
  };

  bodies[18] = (d, el) => {
    const cats = d.categories || [];
    chart(el, baseOpt({
      legend: { data: [d.left_label || 'Left', d.right_label || 'Right'], top: 0 },
      xAxis: { type: 'value' },
      yAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      series: [
        { name: d.left_label || 'Left', type: 'bar', stack: 't', data: (d.left || []).map((v) => -num(v)), itemStyle: { color: '#26a269' } },
        { name: d.right_label || 'Right', type: 'bar', stack: 't', data: (d.right || []).map(num), itemStyle: { color: '#c01c28' } },
      ],
    }));
  };

  bodies[19] = (d, el) => {
    const labels = d.labels || [];
    chart(el, baseOpt({
      grid: { left: 70, right: 70, top: 24, bottom: 8 },
      xAxis: { type: 'category', data: [d.t1_label || 'Before', d.t2_label || 'After'], boundaryGap: false },
      yAxis: { type: 'value', axisLabel: { hideOverlap: true } },
      series: labels.map((l, i) => ({
        name: l, type: 'line', data: [num((d.v1 || [])[i]), num((d.v2 || [])[i])],
        label: { show: true, formatter: (p) => p.dataIndex === 0 ? l : '', position: 'left' },
        endLabel: { show: true, formatter: l, color: '#1c2128' },
      })),
      legend: { show: false },
    }));
  };

  bodies[20] = (d, el) => {
    const periods = d.periods || [];
    chart(el, baseOpt({
      xAxis: { type: 'category', data: periods, boundaryGap: false },
      yAxis: { type: 'value', inverse: true, minInterval: 1, axisLabel: { formatter: (v) => '#' + v } },
      series: (d.series || []).map((s) => ({ name: s.name, type: 'line', data: (s.ranks || []).map(num), label: { show: true, formatter: (p) => p.value } })),
    }));
  };

  bodies[21] = (d, el) => {
    const wrap = h('div', {});
    for (const it of d.items || []) {
      const count = Math.min(40, Math.max(0, Math.round(num(it.value))));
      wrap.appendChild(h('div', { class: 'flex' },
        h('span', { class: 'flex', style: 'flex:1;' }, h('span', { style: 'font-size:18px;letter-spacing:2px;' }, (d.symbol || '●').repeat(count))),
        h('span', {}, `${it.label} · ${fmt(it.value)}${d.unit ? ' ' + d.unit : ''}`)));
    }
    el.appendChild(wrap);
  };

  bodies[22] = (d, el) => {
    const cats = d.categories || [];
    chart(el, baseOpt({
      angleAxis: { type: 'category', data: cats },
      radiusAxis: {},
      polar: {},
      series: [{ type: 'bar', data: (d.values || []).map(num), coordinateSystem: 'polar', itemStyle: { color: '#1a5fb4' } }],
    }));
  };

  // ---- Category C: trends & time series ----

  function lineBody(type) {
    return (d, el) => {
      const cats = d.dates || d.categories || [];
      const series = (d.series || []).map((s, i) => {
        const o = { name: s.name || `series ${i + 1}`, type: 'line', data: (s.data || []).map(num) };
        if (type === 'step') o.step = 'start';
        if (type === 'area') o.areaStyle = {};
        if (type === 'stacked-area' || type === 'streamgraph') { o.stack = 's'; o.areaStyle = {}; }
        if (type === 'streamgraph') o.smooth = true;
        return o;
      });
      chart(el, baseOpt({
        xAxis: { type: 'category', data: cats, boundaryGap: false, axisLabel: { hideOverlap: true } },
        yAxis: { type: 'value' },
        series,
        legend: { show: series.length > 1, top: 0 },
      }));
    };
  }
  bodies[23] = lineBody('line');
  bodies[24] = lineBody('multi');
  bodies[25] = lineBody('step');
  bodies[26] = lineBody('area');
  bodies[27] = lineBody('stacked-area');
  bodies[28] = lineBody('streamgraph');

  function candleBody(ohlcMode) {
    return (d, el) => {
      const cats = d.dates || [];
      const data = (d.ohlc || []).map((o) => [...o.map(num)]);
      chart(el, baseOpt({
        xAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
        yAxis: { type: 'value' },
        series: [{
          type: 'candlestick',
          data: data.map((o, i) => [i, o[0], o[1], o[2], o[3]]),
          itemStyle: ohlcMode ? { color: 'transparent', color0: 'transparent', borderColor: '#1c2128', borderColor0: '#1c2128' } : {},
        }],
      }));
    };
  }
  bodies[29] = candleBody(false);
  bodies[30] = candleBody(true);

  function smallMultiples(panels) {
    const n = panels.length;
    const cols = Math.min(3, n);
    const rows = Math.ceil(n / cols);
    const opt = baseOpt({
      tooltip: { trigger: 'item' },
      legend: { show: false },
    });
    opt.grid = [];
    opt.xAxis = [];
    opt.yAxis = [];
    opt.series = [];
    panels.forEach((p, i) => {
      const r = Math.floor(i / cols), c = i % cols;
      opt.grid.push({ left: `${(c * 100) / cols}%`, top: `${(r * 100) / rows}%`, width: `${100 / cols - 2}%`, height: `${100 / rows - 4}%` });
      opt.xAxis.push({ gridIndex: i, type: p.xType || 'value', data: p.xData, show: false });
      opt.yAxis.push({ gridIndex: i, type: 'value', show: false });
      for (const s of p.series) opt.series.push(Object.assign({}, s, { xAxisIndex: i, yAxisIndex: i }));
    });
    return opt;
  }

  bodies[31] = (d, el) => {
    const panels = (d.series || []).map((s) => ({ series: [{ name: s.name, type: 'line', data: (s.data || []).map(num), areaStyle: {} }] }));
    chart(el, smallMultiples(panels));
  };

  bodies[32] = (d, el) => {
    const data = (d.values || []).map(([date, v]) => [date, num(v)]);
    const max = Math.max(1, ...data.map((x) => x[1]));
    chart(el, baseOpt({
      grid: { left: 8, right: 8, top: 24, bottom: 8 },
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', top: 0, inRange: { color: ['#eef4fb', '#1a5fb4'] } },
      calendar: { range: String(d.year || new Date().getFullYear()), cellSize: ['auto', 14], itemStyle: { borderColor: '#fff' } },
      series: [{ type: 'heatmap', coordinateSystem: 'calendar', data }],
    }));
  };

  // ---- Category D: part-to-whole ----

  bodies[33] = (d, el) => {
    chart(el, baseOpt({
      series: [{
        type: 'pie', radius: '62%',
        data: (d.items || []).map((i) => ({ name: i.name, value: num(i.value) })),
        label: { formatter: '{b}\n{d}%' },
      }],
      legend: { bottom: 0 },
    }));
  };

  bodies[34] = (d, el) => {
    const items = d.items || [];
    chart(el, baseOpt({
      title: d.center ? { text: String(d.center.value ?? ''), subtext: d.center.label ?? '', left: 'center', top: '38%', textStyle: { fontSize: 16 } } : undefined,
      series: [{
        type: 'pie', radius: ['46%', '68%'], center: ['50%', '50%'],
        data: items.map((i) => ({ name: i.name, value: num(i.value) })),
        label: { formatter: '{b}\n{d}%' },
      }],
      legend: { bottom: 0 },
    }));
  };

  bodies[35] = (d, el) => catSeriesBody(d, el, { seriesExtra: { stack: 's' } });
  bodies[36] = (d, el) => catSeriesBody(d, el, { seriesExtra: { stack: 's' } });

  bodies[37] = (d, el) => {
    const wrap = h('div', { class: 'flex', style: 'align-items:stretch;height:220px;gap:2px;' });
    for (const seg of d.segments || []) {
      const col = h('div', { style: `flex:${num(seg.width) || 1};display:flex;flex-direction:column;min-width:8px;` });
      for (const it of seg.items || []) {
        col.appendChild(h('div', {
          style: `flex:${num(it.value) || 1};background:${PALETTE[(seg.items.indexOf(it)) % PALETTE.length]};display:flex;align-items:center;justify-content:center;overflow:hidden;`,
          title: `${seg.name} · ${it.name}: ${fmt(it.value)}`,
        }, h('span', { style: 'color:#fff;font-size:10px;writing-mode:vertical-rl;' }, `${it.name}`)));
      }
      wrap.appendChild(col);
    }
    el.appendChild(wrap);
  };

  bodies[38] = (d, el) => {
    const grid = d.grid || [10, 10];
    const cells = grid[0] * grid[1];
    const total = num(d.total) || 1;
    const wrap = h('div', { style: `display:grid;grid-template-columns:repeat(${grid[0]},1fr);gap:3px;max-width:300px;` });
    let placed = 0;
    for (const item of d.items || []) {
      const count = Math.min(cells - placed, Math.round((num(item.value) / total) * cells));
      for (let i = 0; i < count; i++) {
        wrap.appendChild(h('div', { style: `aspect-ratio:1;background:${PALETTE[(d.items.indexOf(item)) % PALETTE.length]};border-radius:3px;`, title: `${item.name}: ${fmt(item.value)}` }));
      }
      placed += count;
    }
    while (placed < cells) { wrap.appendChild(h('div', { style: 'aspect-ratio:1;background:#eef1f6;border-radius:3px;' })); placed++; }
    el.appendChild(h('div', {}, wrap, h('div', { class: 'flex mt', style: 'flex-wrap:wrap;' }, (d.items || []).map((it, i) => h('span', { class: 'flex', style: 'margin-right:10px;' }, h('span', { style: `display:inline-block;width:10px;height:10px;border-radius:2px;background:${PALETTE[i % PALETTE.length]};margin-right:4px;` }), it.name)))));
  };

  bodies[39] = (d, el) => {
    const steps = d.steps || [];
    const data = [];
    let base = 0;
    for (const s of steps) {
      const v = num(s.delta);
      data.push({ name: s.label, value: [base, base + v] });
      base += v;
    }
    data.push({ name: d.total_label || 'Total', value: [0, base] });
    chart(el, baseOpt({
      xAxis: { type: 'category', data: data.map((x) => x.name), axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [{
        type: 'bar', stack: 'w', barWidth: '55%',
        data: data.map((x) => ({ name: x.name, value: [x.value[0], x.value[1]] })),
        itemStyle: { color: (p) => (p.dataIndex === data.length - 1 ? '#26a269' : xAt(p.dataIndex, steps) >= 0 ? '#1a5fb4' : '#c01c28') },
      }],
    }));
    function xAt(i, arr) { return num(arr[i]?.delta); }
  };

  bodies[40] = (d, el) => {
    chart(el, baseOpt({
      series: [{ type: 'funnel', left: '8%', right: '8%', top: 8, bottom: 8, sort: 'none', data: (d.stages || []).map((s) => ({ name: s.name, value: num(s.value) })) }],
    }));
  };

  // ---- Category E: distributions ----

  bodies[41] = (d, el) => {
    const bins = histogramBins(d.values || []);
    chart(el, baseOpt({
      xAxis: { type: 'category', data: bins.map((b) => b.label), axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: bins.map((b) => b.count), itemStyle: { color: '#1a5fb4' } }],
    }));
  };

  bodies[42] = (d, el) => {
    const groups = d.groups || [];
    const cats = groups.map((g) => g.name);
    // Box drawn as a candlestick body [q1, q3] with whiskers [min, max];
    // the median is overlaid as a scatter point.
    const candles = groups.map((g) => {
      const v = sorted(g.values);
      return [quantile(v, 0.25), quantile(v, 0.75), quantile(v, 0), quantile(v, 1)];
    });
    const medians = groups.map((g) => {
      const v = sorted(g.values);
      return { value: [g.name, quantile(v, 0.5)], itemStyle: { color: '#c0392b' } };
    });
    chart(el, baseOpt({
      xAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [
        {
          type: 'candlestick', data: candles, barWidth: '45%',
          itemStyle: { color: '#1a5fb4', color0: '#1a5fb4', borderColor: '#1a5fb4', borderColor0: '#1a5fb4' },
        },
        { type: 'scatter', data: medians, symbolSize: 8 },
      ],
    }));
  };

  bodies[43] = (d, el) => {
    const groups = d.groups || [];
    const panels = groups.map((g) => {
      const k = kde(g.values, 50);
      const maxY = Math.max(...k.ys, 1e-6);
      return { series: [{ name: g.name, type: 'line', data: k.xs.map((x, i) => [x, k.ys[i] / maxY]), areaStyle: {} }] };
    });
    chart(el, smallMultiples(panels));
  };

  bodies[44] = (d, el) => {
    const groups = d.groups || [];
    const cats = groups.map((g) => g.name);
    // Deterministic packed offsets (no overlap on equal values): slot by
    // sorted rank, small horizontal drift by slot parity.
    const data = [];
    groups.forEach((g, gi) => {
      const v = sorted(g.values).reverse();
      v.forEach((val, i) => {
        const drift = (i % 2 === 0 ? -1 : 1) * (4 + (i % 3) * 2);
        data.push({ value: [g.name, val], symbolOffset: [drift, 0] });
      });
    });
    chart(el, baseOpt({
      xAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [{ type: 'scatter', data, symbolSize: 11, itemStyle: { color: '#1a5fb4', opacity: 0.85 } }],
    }));
  };

  bodies[45] = (d, el) => {
    const groups = d.groups || [];
    const cats = groups.map((g) => g.name);
    const data = [];
    groups.forEach((g, gi) => (g.values || []).forEach((val, i) => {
      const drift = ((i * 13 + gi * 7) % 5 - 2) * 5;
      data.push({ value: [g.name, num(val)], symbolOffset: [drift, 0] });
    }));
    chart(el, baseOpt({
      xAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [{ type: 'scatter', data, symbolSize: 9, itemStyle: { color: '#1a5fb4', opacity: 0.8 } }],
    }));
  };

  bodies[46] = (d, el) => {
    const groups = d.groups || [];
    chart(el, baseOpt({
      xAxis: { type: 'value' },
      yAxis: { type: 'value' },
      series: groups.map((g, i) => {
        const k = kde(g.values);
        return { name: g.name, type: 'line', data: k.xs.map((x, j) => [x, k.ys[j]]), smooth: true, color: PALETTE[i % PALETTE.length] };
      }),
      legend: { show: groups.length > 1, top: 0 },
    }));
  };

  bodies[47] = (d, el) => {
    const v = sorted(d.values || []);
    chart(el, baseOpt({
      xAxis: { type: 'value' },
      yAxis: { type: 'value', max: 1, min: 0 },
      series: [{ type: 'line', step: 'end', data: v.map((x, i) => [x, (i + 1) / v.length]), symbol: 'none' }],
    }));
  };

  bodies[48] = (d, el) => {
    const obs = (d.observed || []).map(num);
    const theo = (d.theoretical || []).map(num);
    chart(el, baseOpt({
      xAxis: { type: 'value', name: 'theoretical' },
      yAxis: { type: 'value', name: 'observed' },
      series: [
        { type: 'scatter', data: theo.map((x, i) => [x, obs[i]]), itemStyle: { color: '#1a5fb4' } },
        { type: 'line', data: [[Math.min(...theo, ...obs), Math.min(...theo, ...obs)], [Math.max(...theo, ...obs), Math.max(...theo, ...obs)]], symbol: 'none', lineStyle: { type: 'dashed', color: '#9aa7b4' } },
      ],
    }));
  };

  bodies[49] = (d, el) => {
    const labels = d.labels || [];
    const vals = (d.values || []).map(num);
    const errs = (d.errors || []).map(num);
    // Error range drawn as a candlestick body [v-e, v+e] with no whiskers;
    // the point estimate is overlaid as a scatter dot.
    chart(el, baseOpt({
      xAxis: { type: 'category', data: labels, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [
        {
          type: 'candlestick',
          data: vals.map((v, i) => [v - errs[i], v + errs[i], v - errs[i], v + errs[i]]),
          barWidth: 10,
          itemStyle: { color: '#1a5fb4', color0: '#1a5fb4', borderColor: '#1a5fb4', borderColor0: '#1a5fb4' },
        },
        { type: 'scatter', data: vals.map((v, i) => ({ value: [labels[i], v], itemStyle: { color: '#1c2128' } })), symbolSize: 9 },
      ],
    }));
  };

  bodies[50] = (d, el) => {
    const groups = d.groups || [];
    const panels = groups.map((g) => {
      const k = kde(g.values, 50);
      const maxY = Math.max(...k.ys, 1e-6);
      return { series: [{ name: g.name, type: 'line', data: k.xs.map((x, i) => [x, k.ys[i] / maxY]), areaStyle: { opacity: 0.5 } }] };
    });
    chart(el, smallMultiples(panels));
  };

  // ---- Category F: correlation & multi-variable ----

  bodies[51] = (d, el) => {
    const pts = (d.points || []).map((p) => Array.isArray(p) ? [num(p[0]), num(p[1])] : [num(p.x), num(p.y)]);
    chart(el, baseOpt({
      xAxis: { type: 'value', name: d.x_label },
      yAxis: { type: 'value', name: d.y_label },
      series: [{ type: 'scatter', data: pts, itemStyle: { color: '#1a5fb4' } }],
    }));
  };

  bodies[52] = (d, el) => {
    const pts = (d.points || []).map((p) => ({ value: [num(p[0]), num(p[1]), num(p[2])], name: (d.labels || [])[(d.points || []).indexOf(p)] }));
    chart(el, baseOpt({
      xAxis: { type: 'value' },
      yAxis: { type: 'value' },
      series: [{ type: 'scatter', data: pts, symbolSize: (v) => Math.max(6, Math.min(48, Math.sqrt(num(v[2])) * 2.5)), itemStyle: { color: '#1a5fb4', opacity: 0.75 }, label: { show: true, formatter: (p) => p.name || '', position: 'top', fontSize: 10 } }],
    }));
  };

  bodies[53] = (d, el) => {
    const pts = (d.points || []).map((p) => Array.isArray(p) ? [num(p[0]), num(p[1])] : [num(p.x), num(p.y)]);
    chart(el, baseOpt({
      xAxis: { type: 'value' },
      yAxis: { type: 'value' },
      series: [
        { type: 'line', data: pts, symbol: 'none', lineStyle: { color: '#9aa7b4', type: 'dashed' } },
        { type: 'scatter', data: pts, itemStyle: { color: '#1a5fb4' } },
      ],
    }));
  };

  bodies[54] = (d, el) => {
    const vars = d.variables || [];
    const data = [];
    vars.forEach((r, i) => vars.forEach((c, j) => data.push([j, i, num((d.matrix || [])[i]?.[j])])));
    chart(el, baseOpt({
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: vars, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'category', data: vars, axisLabel: { hideOverlap: true } },
      visualMap: { min: -1, max: 1, calculable: false, orient: 'horizontal', left: 'center', top: 0, inRange: { color: ['#c01c28', '#ffffff', '#1a5fb4'] } },
      series: [{ type: 'heatmap', data, label: { show: true, formatter: (p) => Number(p.value[2]).toFixed(2) } }],
    }));
  };

  bodies[55] = (d, el) => {
    const vars = d.variables || [];
    const panels = [];
    vars.forEach((r, i) => vars.forEach((c, j) => {
      panels.push({ xType: 'category', xData: vars, series: [{ type: 'scatter', data: (d.rows || []).map((row) => [j, num(row[i])]), symbolSize: 6 }] });
    }));
    chart(el, smallMultiples(panels));
  };

  bodies[56] = (d, el) => {
    const axes = d.axes || [];
    const max = Math.max(1, ...(d.series || []).flatMap((s) => (s.values || []).map(num)));
    chart(el, baseOpt({
      radar: { indicator: axes.map((a) => ({ name: a, max })) },
      series: [{ type: 'radar', data: (d.series || []).map((s) => ({ name: s.name, value: (s.values || []).map(num) })) }],
      legend: { bottom: 0 },
    }));
  };

  bodies[57] = (d, el) => {
    const dims = d.dims || [];
    chart(el, baseOpt({
      parallelAxis: dims.map((x) => ({ dim: dims.indexOf(x), name: x })),
      parallel: {},
      series: [{ type: 'parallel', data: (d.rows || []).map((r) => r.map(num)), lineStyle: { opacity: 0.4 } }],
    }));
  };

  bodies[58] = (d, el) => {
    const colors = { red: '#c01c28', green: '#26a269', blue: '#1a5fb4', amber: '#e66100' };
    const data = (d.points || []).map((p) => ({
      value: [num(p.x), num(p.y)],
      symbolSize: Math.max(6, Math.min(24, 6 + num(p.size) * 1.5)),
      itemStyle: { color: colors[p.color] || '#1a5fb4', opacity: 0.8, borderColor: '#fff', borderWidth: 1 },
      name: p.label || '',
    }));
    chart(el, baseOpt({
      xAxis: { type: 'value' },
      yAxis: { type: 'value' },
      series: [{ type: 'scatter', data, label: { show: true, formatter: (p) => p.name || '', position: 'top', fontSize: 10 } }],
    }));
  };

  // ---- Category G: flow & process (Mermaid) ----

  const MM_SHAPES = {
    start: ['([', '])'], end: ['([', '])'], decision: ['{', '}'], gateway: ['{', '}'],
    process: ['[', ']'], task: ['[', ']'], store: ['[(', ')]'], io: ['[/', '/]'],
  };
  function mmNode(n) {
    const s = MM_SHAPES[n.kind] || ['[', ']'];
    return `${String(n.id).replace(/[^A-Za-z0-9_]/g, '_')}${s[0]}"${mmLabel(n.label)}"${s[1]}`;
  }
  function mmEdges(edges) {
    return (edges || []).map((e) => `${String(e.from).replace(/[^A-Za-z0-9_]/g, '_')} --> ${String(e.to).replace(/[^A-Za-z0-9_]/g, '_')}`).join('\n');
  }

  bodies[59] = (d, el) => {
    const nodes = (d.nodes || []).map(mmNode).join('\n');
    mermaidDiagram(el, `flowchart TD\n${nodes}\n${mmEdges(d.edges)}`);
  };

  bodies[60] = (d, el) => {
    const lanes = (d.lanes || []).map((l, i) => `subgraph lane_${i}["${mmLabel(l.name)}"]\n  direction LR\n  ${(l.nodes || []).map(mmNode).join('\n  ')}\nend`).join('\n');
    mermaidDiagram(el, `flowchart LR\n${lanes}\n${mmEdges(d.edges)}`);
  };

  bodies[61] = (d, el) => {
    const nodes = (d.nodes || []).map((n) => {
      const id = String(n.id).replace(/[^A-Za-z0-9_]/g, '_');
      if (n.kind === 'event' || n.kind === 'start' || n.kind === 'end') return `${id}(("${mmLabel(n.label)}"))`;
      if (n.kind === 'gateway' || n.kind === 'decision') return `${id}{"${mmLabel(n.label)}"}`;
      return `${id}["${mmLabel(n.label)}"]`;
    }).join('\n');
    mermaidDiagram(el, `flowchart TD\n${nodes}\n${mmEdges(d.edges)}`);
  };

  bodies[62] = (d, el) => {
    chart(el, baseOpt({
      series: [{
        type: 'sankey',
        data: (d.nodes || []).map((n) => ({ name: String(n.name) })),
        links: (d.links || []).map((l) => ({ source: String(l.source), target: String(l.target), value: num(l.value) })),
        lineStyle: { opacity: 0.4, curveness: 0.5 },
        label: { fontSize: 11 },
      }],
    }));
  };

  bodies[63] = (d, el) => {
    const nodes = new Map();
    for (const s of d.stages || []) for (const it of s.items || []) nodes.set(`${s.name}:${it.name}`, { name: `${s.name}: ${it.name}` });
    chart(el, baseOpt({
      series: [{
        type: 'sankey',
        data: [...nodes.values()],
        links: (d.links || []).map((l) => ({ source: `${l.source}`, target: `${l.target}`, value: num(l.value) })),
        lineStyle: { opacity: 0.4, curveness: 0.5 },
        label: { fontSize: 10 },
      }],
    }));
  };

  bodies[64] = (d, el) => {
    const actors = (d.actors || []).map((a, i) => `participant A${i} as ${mmLabel(a)}`).join('\n');
    const msgs = (d.messages || []).map((m) => `A${(d.actors || []).indexOf(m.from)}->>A${(d.actors || []).indexOf(m.to)}: ${mmLabel(m.label)}`).join('\n');
    mermaidDiagram(el, `sequenceDiagram\n${actors}\n${msgs}`);
  };

  bodies[65] = (d, el) => {
    const states = (d.states || []).map((s) => `${String(s).replace(/[^A-Za-z0-9_]/g, '_')} : ${mmLabel(s)}`).join('\n');
    const initial = String(d.initial || '').replace(/[^A-Za-z0-9_]/g, '_');
    const trans = (d.transitions || []).map((t) => `${String(t.from).replace(/[^A-Za-z0-9_]/g, '_')} --> ${String(t.to).replace(/[^A-Za-z0-9_]/g, '_')}${t.event ? ` : ${mmLabel(t.event)}` : ''}`).join('\n');
    mermaidDiagram(el, `stateDiagram-v2\n${states}\n[*] --> ${initial}\n${trans}`);
  };

  bodies[66] = (d, el) => {
    const wrap = h('div', {});
    for (const s of d.steps || []) {
      const va = num(s.va_time), wait = num(s.wait_time), total = va + wait;
      const max = Math.max(total, 1);
      wrap.appendChild(h('div', { class: 'mb' },
        h('div', { class: 'flex spread' }, h('strong', {}, s.name), h('span', { class: 'dim' }, `VA ${va} · wait ${wait}${s.owner ? ' · ' + s.owner : ''}`)),
        h('div', { class: 'flex', style: 'height:12px;border-radius:4px;overflow:hidden;' },
          h('div', { style: `width:${(va / max) * 100}%;background:#26a269;` }),
          h('div', { style: `width:${(wait / max) * 100}%;background:#e66100;` }),
          h('div', { style: `flex:1;background:#eef1f6;` }))));
    }
    el.appendChild(wrap);
  };

  bodies[67] = (d, el) => {
    const cols = [
      ['Suppliers', d.suppliers],
      ['Inputs', d.inputs],
      ['Process', d.process],
      ['Outputs', d.outputs],
      ['Customers', d.customers],
    ];
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, cols.map(([name]) => h('th', {}, name))));
    table.appendChild(thead);
    const maxLen = Math.max(1, ...cols.map(([, v]) => (v || []).length));
    const tbody = h('tbody');
    for (let i = 0; i < maxLen; i++) {
      tbody.appendChild(h('tr', {}, cols.map(([, v]) => h('td', {}, (v || [])[i] != null ? String((v || [])[i]) : ''))));
    }
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[68] = (d, el) => {
    const nodes = (d.nodes || []).map((n) => {
      const id = String(n.id).replace(/[^A-Za-z0-9_]/g, '_');
      if (n.kind === 'store') return `${id}[("${mmLabel(n.label)}")]`;
      if (n.kind === 'source' || n.kind === 'sink') return `${id}(("${mmLabel(n.label)}"))`;
      return `${id}["${mmLabel(n.label)}"]`;
    }).join('\n');
    mermaidDiagram(el, `flowchart LR\n${nodes}\n${mmEdges(d.edges)}`);
  };

  // ---- Category H: hierarchy & relationships ----

  function treeToEcharts(t) {
    return { name: String(t.name || ''), value: t.value != null ? num(t.value) : undefined, children: (t.children || []).map(treeToEcharts) };
  }

  bodies[69] = (d, el) => {
    chart(el, baseOpt({
      series: [{ type: 'treemap', roam: false, data: [treeToEcharts(d)], label: { fontSize: 11 }, breadcrumb: { show: false }, leafDepth: 1 }],
    }));
  };

  bodies[70] = (d, el) => {
    chart(el, baseOpt({
      series: [{ type: 'sunburst', radius: ['12%', '85%'], data: [treeToEcharts(d)], label: { fontSize: 10 } }],
    }));
  };

  bodies[71] = (d, el) => {
    chart(el, baseOpt({
      series: [{ type: 'treemap', roam: false, data: [treeToEcharts(d)], label: { fontSize: 11 }, breadcrumb: { show: false }, leafDepth: 2 }],
    }));
  };

  bodies[72] = (d, el) => {
    // Approximate cluster layout: leaves at even x slots, depth by level.
    const svg = h('svg', { width: '100%', height: 220, viewBox: '0 0 400 220' });
    let leaf = 0;
    const walk = (node, depth) => {
      const kids = node.children || [];
      const xs = kids.map((k) => walk(k, depth + 1));
      const x = kids.length ? xs.reduce((a, b) => a + b, 0) / kids.length : 30 + leaf++ * 40;
      const y = 20 + depth * 55;
      if (kids.length) for (const kx of xs) {
        svg.appendChild(h('line', { x1: x, y1: y, x2: kx, y2: 20 + (depth + 1) * 55, stroke: '#9aa7b4' }));
      }
      svg.appendChild(h('circle', { cx: x, cy: y, r: 5, fill: '#1a5fb4' }));
      svg.appendChild(h('text', { x: x + 8, y: y + 4, 'font-size': 10, fill: '#1c2128' }, String(node.name || '')));
      return x;
    };
    if (d.tree) walk(d.tree, 0);
    el.appendChild(svg);
  };

  bodies[73] = (d, el) => {
    chart(el, baseOpt({
      series: [{
        type: 'tree', data: [treeToEcharts(d.tree)], orient: 'TB', top: '4%', left: '6%', bottom: '4%', right: '12%',
        symbolSize: 9, label: { position: 'top', fontSize: 11 }, roam: false,
      }],
    }));
  };

  bodies[74] = (d, el) => {
    const lines = ['mindmap', `  root(("${mmLabel(d.tree?.name)}"))`];
    const walk = (node, depth) => {
      for (const c of node.children || []) {
        lines.push(`${'  '.repeat(depth)}${String(c.name || '').replace(/[^A-Za-z0-9_\u0900-\u097F ]/g, ' ').trim() || 'item'}`);
        walk(c, depth + 1);
      }
    };
    if (d.tree) walk(d.tree, 2);
    mermaidDiagram(el, lines.join('\n'));
  };

  bodies[75] = (d, el) => {
    chart(el, baseOpt({
      series: [{
        type: 'graph', layout: 'force', roam: false,
        data: (d.nodes || []).map((n) => ({ id: String(n.id ?? n.name), name: String(n.name ?? n.id), symbolSize: 18 })),
        links: (d.links || []).map((l) => ({ source: String(l.source), target: String(l.target) })),
        force: { repulsion: 120, edgeLength: 60 },
        label: { show: true, fontSize: 10 },
      }],
    }));
  };

  bodies[76] = (d, el) => {
    const names = d.names || [];
    const svg = h('svg', { width: '100%', height: 240, viewBox: '0 0 400 240' });
    const cx = 200, cy = 120, r = 80;
    names.forEach((n, i) => {
      const a = (i / Math.max(1, names.length)) * Math.PI * 2 - Math.PI / 2;
      const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      svg.appendChild(h('circle', { cx: x, cy: y, r: 8, fill: PALETTE[i % PALETTE.length] }));
      svg.appendChild(h('text', { x: cx + (r + 16) * Math.cos(a), y: y + 4, 'font-size': 11, 'text-anchor': a > Math.PI / 2 && a < Math.PI * 1.5 ? 'end' : 'start', fill: '#1c2128' }, String(n)));
    });
    names.forEach((aName, i) => names.forEach((bName, j) => {
      const v = num((d.matrix || [])[i]?.[j]);
      if (i === j || v <= 0) return;
      const a1 = (i / names.length) * Math.PI * 2 - Math.PI / 2, a2 = (j / names.length) * Math.PI * 2 - Math.PI / 2;
      const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
      const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
      const mx = (x1 + x2) / 2 + (y1 - y2) * 0.2, my = (y1 + y2) / 2 + (x2 - x1) * 0.2;
      svg.appendChild(h('path', { d: `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`, fill: 'none', stroke: PALETTE[i % PALETTE.length], 'stroke-width': Math.max(1, Math.min(8, v)), opacity: 0.5 }));
    }));
    el.appendChild(svg);
  };

  bodies[77] = (d, el) => {
    const nodes = d.nodes || [];
    const pos = new Map(nodes.map((n, i) => [String(n.id), i]));
    const svg = h('svg', { width: '100%', height: 180, viewBox: '0 0 400 180' });
    const y = 150;
    const xFor = (i) => 30 + (i * 340) / Math.max(1, nodes.length - 1);
    nodes.forEach((n, i) => {
      svg.appendChild(h('circle', { cx: xFor(i), cy: y, r: 6, fill: '#1a5fb4' }));
      svg.appendChild(h('text', { x: xFor(i), y: y - 10, 'font-size': 10, 'text-anchor': 'middle', fill: '#1c2128' }, String(n.name ?? n.id)));
    });
    for (const l of d.links || []) {
      const i = pos.get(String(l.source)), j = pos.get(String(l.target));
      if (i == null || j == null || i === j) continue;
      const mx = (xFor(i) + xFor(j)) / 2;
      const hgt = 12 + Math.min(60, num(l.value) * 4);
      svg.appendChild(h('path', { d: `M ${xFor(i)} ${y} Q ${mx} ${y - hgt} ${xFor(j)} ${y}`, fill: 'none', stroke: '#9aa7b4', 'stroke-width': Math.max(1, Math.min(5, num(l.value))), opacity: 0.7 }));
    }
    el.appendChild(svg);
  };

  bodies[78] = (d, el) => {
    const names = d.names || [];
    const data = [];
    names.forEach((r, i) => names.forEach((c, j) => data.push([j, i, num((d.matrix || [])[i]?.[j])])));
    const max = Math.max(1, ...data.map((x) => x[2]));
    chart(el, baseOpt({
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: names, axisLabel: { hideOverlap: true } },
      yAxis: { type: 'category', data: names, axisLabel: { hideOverlap: true } },
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', top: 0, inRange: { color: ['#eef4fb', '#1a5fb4'] } },
      series: [{ type: 'heatmap', data, label: { show: true, formatter: (p) => fmt(p.value[2]) } }],
    }));
  };

  // ---- Category I: geospatial ----

  async function geoBody(el, dataSeries) {
    try { await indiaGeo(); } catch { el.appendChild(h('div', { class: 'dim' }, 'Map data unavailable (vendor/india-states.geojson).')); return; }
    chart(el, geoOpt(dataSeries));
  }

  bodies[79] = (d, el) => {
    const max = Math.max(1, ...(d.values || []).map((v) => num(v.value)));
    geoBody(el, [{
      type: 'map', map: 'india',
      data: (d.values || []).map((v) => ({ name: v.name, value: num(v.value) })),
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#eef4fb', '#1a5fb4'] } },
    }]);
  };

  bodies[80] = (d, el) => {
    const vals = (d.points || []).map((p) => num(p.value));
    const max = Math.max(...vals, 1);
    geoBody(el, [{
      type: 'scatter', coordinateSystem: 'geo',
      data: (d.points || []).map((p) => ({ name: p.name, value: [...lngLat(p.coord), num(p.value)] })),
      symbolSize: (v) => 6 + Math.sqrt(num(v[2]) / max) * 34,
      itemStyle: { color: '#1a5fb4', opacity: 0.65 },
    }]);
  };

  bodies[81] = (d, el) => {
    geoBody(el, [{
      type: 'scatter', coordinateSystem: 'geo',
      data: (d.points || []).map((p) => ({ name: p.name, value: lngLat(p.coord) })),
      symbolSize: 8, itemStyle: { color: '#c01c28' },
    }]);
  };

  bodies[82] = (d, el) => {
    geoBody(el, [{
      type: 'scatter', coordinateSystem: 'geo',
      data: (d.points || []).map((p) => ({ value: [...lngLat(p.coord), num(p.value)] })),
      symbolSize: (v) => 10 + Math.min(60, num(v[2]) * 4),
      itemStyle: { color: '#e66100', opacity: 0.35 },
    }]);
  };

  bodies[83] = (d, el) => {
    const flows = d.flows || [];
    const max = Math.max(1, ...flows.map((f) => num(f.value)));
    geoBody(el, [{
      type: 'lines', coordinateSystem: 'geo',
      data: flows.map((f) => ({ coords: [lngLat(f.from), lngLat(f.to)], value: num(f.value) })),
      lineStyle: { color: '#1a5fb4', opacity: 0.55, width: 2 },
    }]);
  };

  bodies[84] = (d, el) => {
    geoBody(el, [{
      type: 'scatter', coordinateSystem: 'geo',
      data: (d.points || []).map((p) => ({ value: lngLat(p) })),
      symbol: 'diamond', symbolSize: 9, itemStyle: { color: '#1a5fb4', opacity: 0.7 },
    }]);
  };

  bodies[85] = (d, el) => {
    const max = Math.max(1, ...(d.values || []).map((v) => num(v.value)));
    el.appendChild(h('div', { class: 'dim mb' }, 'Cartogram rendered as a shaded map (area distortion not applied).'));
    geoBody(el, [{
      type: 'map', map: 'india',
      data: (d.values || []).map((v) => ({ name: v.name, value: num(v.value) })),
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#eef4fb', '#1a5fb4'] } },
    }]);
  };

  bodies[86] = (d, el) => {
    const xs = d.x || [], ys = d.y || [];
    const data = [];
    (d.grid || []).forEach((row, i) => row.forEach((v, j) => data.push([j, i, num(v)])));
    const max = Math.max(1, ...data.map((x) => x[2]));
    chart(el, baseOpt({
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: 'category', data: xs.map(fmt), axisLabel: { hideOverlap: true } },
      yAxis: { type: 'category', data: ys.map(fmt), axisLabel: { hideOverlap: true } },
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', top: 0, inRange: { color: ['#eef4fb', '#1a5fb4'] } },
      series: [{ type: 'heatmap', data }],
    }));
  };

  // ---- Category J: text & narrative ----

  bodies[87] = (d, el) => {
    const tasks = (d.tasks || []).map((t) => `  ${mmLabel(t.name)} :${mmLabel(t.start)}, ${mmLabel(t.end)}`).join('\n');
    mermaidDiagram(el, `gantt\n  dateFormat YYYY-MM-DD\n  title ${mmLabel('Schedule')}\n${tasks}`);
  };

  bodies[88] = (d, el) => {
    const wrap = h('div', { class: 'timeline' });
    for (const e of [...(d.events || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
      wrap.appendChild(h('div', { class: 'tl-item' },
        h('div', { class: 'd' }, e.date ?? ''),
        h('div', { class: 't' }, e.title ?? ''),
        e.detail ? h('div', { class: 'x' }, String(e.detail)) : null,
        e.kind ? chip(e.kind, 'accent') : null));
    }
    el.appendChild(wrap);
  };

  bodies[89] = (d, el) => {
    const quarters = d.quarters || [];
    const table = h('table', { class: 'data' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, [h('th', {}, 'theme')].concat(quarters.map((q) => h('th', {}, q)))));
    table.appendChild(thead);
    const tbody = h('tbody');
    for (const theme of d.themes || []) {
      tbody.appendChild(h('tr', {}, [h('th', {}, theme.name)].concat(quarters.map((q) => {
        const items = (theme.items || []).filter((it) => q >= (it.q_start || q) && q <= (it.q_end || q));
        return h('td', {}, items.map((it) => h('div', { class: 'chip accent mb', style: 'margin-bottom:4px;' }, it.label)));
      }))));
    }
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[90] = (d, el, mini) => {
    const canvas = h('canvas', {});
    const width = Math.max(220, el.clientWidth || 400);
    const height = mini ? 110 : 230;
    canvas.width = width * (window.devicePixelRatio || 1);
    canvas.height = height * (window.devicePixelRatio || 1);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    const words = (d.words || []).map((w) => ({ text: String(w.text), weight: Math.max(1, num(w.weight)) }))
      .sort((a, b) => b.weight - a.weight).slice(0, 40);
    if (!words.length) { el.appendChild(h('div', { class: 'dim' }, 'No words.')); return; }
    const maxW = words[0].weight;
    const grid = Array.from({ length: Math.ceil(height / 4) }, () => new Uint8Array(Math.ceil(width / 4)));
    const placed = [];
    for (const w of words) {
      const size = Math.max(9, Math.min(34, 9 + (w.weight / maxW) * 25));
      ctx.font = `600 ${size}px sans-serif`;
      const tw = ctx.measureText(w.text).width + 6, th = size + 4;
      let done = false;
      for (let r = 0; r < Math.max(width, height) * 2 && !done; r += 5) {
        for (let a = 0; a < Math.PI * 2 && !done; a += 0.35) {
          const x = width / 2 + r * Math.cos(a) - tw / 2;
          const y = height / 2 + r * Math.sin(a) * 0.6 + th / 2;
          if (x < 2 || y < size || x + tw > width - 2 || y + 2 > height - 2) continue;
          if (fits(x, y - size, tw, th)) {
            placed.push({ x, y, size, text: w.text });
            for (let gx = Math.floor(x / 4); gx < (x + tw) / 4; gx++)
              for (let gy = Math.floor((y - size) / 4); gy < (y + 4) / 4; gy++) if (grid[gy]) grid[gy][gx] = 1;
            done = true;
          }
        }
      }
    }
    for (const p of placed) {
      ctx.fillStyle = PALETTE[Math.abs(p.text.length) % PALETTE.length];
      ctx.font = `600 ${p.size}px sans-serif`;
      ctx.fillText(p.text, p.x, p.y);
    }
    el.appendChild(canvas);
    function fits(x, yTop, tw, th) {
      for (let gx = Math.floor(x / 4); gx < (x + tw) / 4; gx++)
        for (let gy = Math.floor(yTop / 4); gy < (yTop + th) / 4; gy++) {
          if (grid[gy] && grid[gy][gx]) return false;
        }
      return true;
    }
  };

  bodies[91] = (d, el) => {
    const nodes = d.nodes || [];
    const svg = h('svg', { width: '100%', height: 240, viewBox: '0 0 400 240' });
    const cx = 200, cy = 120, r = 85;
    const pos = new Map();
    nodes.forEach((n, i) => {
      const a = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
      const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      pos.set(String(n.id), { x, y });
      svg.appendChild(h('circle', { cx: x, cy: y, r: 6, fill: '#1a5fb4' }));
      svg.appendChild(h('text', { x: cx + (r + 16) * Math.cos(a), y: y + 4, 'font-size': 11, 'text-anchor': a > Math.PI / 2 && a < Math.PI * 1.5 ? 'end' : 'start', fill: '#1c2128' }, String(n.label ?? n.id)));
    });
    for (const l of d.links || []) {
      const a = pos.get(String(l.source)), b = pos.get(String(l.target));
      if (!a || !b) continue;
      svg.appendChild(h('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: '#9aa7b4', 'stroke-width': Math.max(1, Math.min(4, num(l.value))), opacity: 0.6 }));
    }
    el.appendChild(svg);
  };

  bodies[92] = (d, el) => {
    const wrap = h('div', {});
    for (const s of d.sections || []) {
      const score = Math.max(0, Math.min(1, num(s.score)));
      const pages = Array.isArray(s.pages) ? s.pages.join(', ') : s.pages ?? '';
      wrap.appendChild(h('div', { class: 'mb' },
        h('div', { class: 'flex spread' }, h('span', {}, s.name), h('span', { class: 'dim' }, pages ? `pages ${pages}` : '')),
        h('div', { style: 'height:10px;background:#eef1f6;border-radius:4px;overflow:hidden;' },
          h('div', { style: `width:${score * 100}%;height:100%;background:${score > 0.66 ? '#c01c28' : score > 0.33 ? '#e66100' : '#26a269'};` }))));
    }
    el.appendChild(wrap);
  };

  bodies[93] = (d, el) => {
    el.appendChild(h('div', { class: 'mb' }, h('strong', {}, 'Term: '), d.term ?? ''));
    const table = h('table', { class: 'data' });
    const tbody = h('tbody');
    for (const hit of d.hits || []) {
      tbody.appendChild(h('tr', {}, [h('td', { style: 'width:50px;' }, hit.page ?? ''), h('td', {}, hit.context ?? '')]));
    }
    table.appendChild(tbody);
    el.appendChild(table);
  };

  bodies[94] = (d, el) => {
    const ents = (d.entities || []).map((e) => {
      const name = String(e.name).replace(/[^A-Za-z0-9_]/g, '_');
      const fields = (e.fields || []).map((f) => `  ${String(f.type || 'text').replace(/[^A-Za-z0-9_]/g, '_')} ${String(f.name).replace(/[^A-Za-z0-9_]/g, '_')}${f.key === 'PK' ? ' PK' : ''}`).join('\n');
      return `${name} {\n${fields}\n}`;
    }).join('\n');
    const rels = (d.relations || []).map((r) => `${String(r.from).replace(/[^A-Za-z0-9_]/g, '_')} ||--o{ ${String(r.to).replace(/[^A-Za-z0-9_]/g, '_')} : ${mmLabel(r.label)}`).join('\n');
    mermaidDiagram(el, `erDiagram\n${ents}\n${rels}`);
  };

  // ---- Category K: KPI & executive ----

  bodies[95] = (d, el) => {
    const grid = h('div', { class: 'kpi-grid' });
    for (const c of d.cards || []) {
      grid.appendChild(h('div', { class: 'kpi' },
        h('div', { class: 'l' }, c.label),
        h('div', { class: 'v' }, String(c.value ?? '—')),
        c.subtitle ? h('div', { class: 's' }, c.subtitle) : null));
    }
    el.appendChild(grid);
  };

  bodies[96] = (d, el) => {
    chart(el, baseOpt({
      series: [{
        type: 'gauge', min: 0, max: num(d.max) || 1, progress: { show: true },
        axisLine: { lineStyle: { color: [[1, '#eef1f6']] } },
        detail: { formatter: (v) => fmt(v), fontSize: 16 },
        data: [{ value: num(d.value), name: d.label || '' }],
      }],
    }));
  };

  bodies[97] = (d, el) => {
    const pct = d.total ? Math.min(1, Math.max(0, num(d.value) / num(d.total))) : 0;
    const R = 52, C = 2 * Math.PI * R;
    const svg = h('svg', { width: 150, height: 150, viewBox: '0 0 130 130' });
    svg.appendChild(h('circle', { cx: 65, cy: 65, r: R, fill: 'none', stroke: '#eef1f6', 'stroke-width': 12 }));
    svg.appendChild(h('circle', {
      cx: 65, cy: 65, r: R, fill: 'none', stroke: pct >= 0.9 ? '#26a269' : pct >= 0.6 ? '#e66100' : '#c01c28',
      'stroke-width': 12, 'stroke-dasharray': `${C * pct} ${C}`, transform: 'rotate(-90 65 65)', 'stroke-linecap': 'round',
    }));
    svg.appendChild(h('text', { x: 65, y: 60, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 700, fill: '#1c2128' }, `${Math.round(pct * 100)}%`));
    svg.appendChild(h('text', { x: 65, y: 80, 'text-anchor': 'middle', 'font-size': 11, fill: '#5c6570' }, `${d.label || ''} ${d.value ?? ''}/${d.total ?? ''}`));
    el.appendChild(h('div', { style: 'text-align:center;' }, svg));
  };

  bodies[98] = (d, el) => {
    const vals = (d.values || []).map(num);
    const m = num(d.mean ?? mean(vals));
    chart(el, baseOpt({
      xAxis: { type: 'category', data: vals.map((_, i) => i + 1), axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value' },
      series: [{
        type: 'line', data: vals, symbolSize: 6,
        markLine: {
          silent: true,
          data: [
            { yAxis: m, name: 'mean' },
            { yAxis: num(d.ucl ?? (m + 3 * std(vals))), name: 'UCL' },
            { yAxis: num(d.lcl ?? (m - 3 * std(vals))), name: 'LCL' },
          ].filter((x) => Number.isFinite(x.yAxis)),
          lineStyle: { type: 'dashed' },
          label: { formatter: (p) => p.name, fontSize: 10 },
        },
      }],
    }));
  };

  bodies[99] = (d, el) => {
    const cats = d.categories || [];
    const vals = (d.values || []).map(num);
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    let cum = 0;
    const cumLine = vals.map((v) => { cum += v; return (cum / total) * 100; });
    chart(el, baseOpt({
      xAxis: { type: 'category', data: cats, axisLabel: { hideOverlap: true } },
      yAxis: [{ type: 'value' }, { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } }],
      series: [
        { type: 'bar', data: vals, itemStyle: { color: '#1a5fb4' } },
        { type: 'line', yAxisIndex: 1, data: cumLine, symbolSize: 6, itemStyle: { color: '#e66100' } },
      ],
    }));
  };

  bodies[100] = (d, el) => {
    const pts = (d.points || []).map((p) => ({ value: [num(p.x), num(p.y)], name: p.label ?? '' }));
    const xs = pts.map((p) => p.value[0]), ys = pts.map((p) => p.value[1]);
    const midX = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    const midY = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0;
    chart(el, baseOpt({
      xAxis: { type: 'value', name: d.x_label, min: (v) => Math.min(v.min, midX), max: (v) => Math.max(v.max, midX) },
      yAxis: { type: 'value', name: d.y_label, min: (v) => Math.min(v.min, midY), max: (v) => Math.max(v.max, midY) },
      series: [{
        type: 'scatter', data: pts, symbolSize: 13,
        label: { show: true, formatter: (p) => p.name, position: 'top', fontSize: 10 },
        markLine: {
          silent: true,
          data: [{ xAxis: midX }, { yAxis: midY }],
          lineStyle: { color: '#9aa7b4', type: 'dashed' },
          label: { show: false },
        },
      }],
    }));
  };

  // ---- Dispatch --------------------------------------------------------------

  function renderBody(typeId, data, el, mini) {
    const fn = bodies[typeId];
    if (fn) return fn(data || {}, el, mini);
    el.appendChild(h('div', { class: 'dim' }, `No renderer for type ${typeId}.`));
  }

  function rendererChips(spec) {
    const out = [];
    if (spec && APPROX.has(spec.type)) out.push(chip('approx', 'approx'));
    return out;
  }

  async function renderAnswer(spec, container, { mini = false, blocked = false, flagTitles = [] } = {}) {
    const card = h('div', { class: 'answer-card' + (blocked ? ' blocked' : '') });
    const head = h('div', { class: 'answer-head' });
    head.appendChild(h('span', { class: 'title' }, spec.title || spec.type));
    head.appendChild(chip(`type ${spec.type_id}`, 'accent'));
    head.appendChild(chip(spec.category));
    for (const c of rendererChips(spec)) head.appendChild(c);
    head.appendChild(confidenceBadge(spec.confidence, spec.review_required));
    card.appendChild(head);
    if (blocked) card.appendChild(blockedBanner(flagTitles));
    const body = h('div', { class: 'answer-body' });
    const view = h('div', { class: mini ? 'chart-box mini' : 'chart-box' });
    body.appendChild(view);
    card.appendChild(body);
    try {
      await renderBody(spec.type_id, spec.data, view, mini);
    } catch (e) {
      view.appendChild(h('div', { class: 'dim' }, 'Render failed for this answer.'));
    }
    if (!mini && spec.narrative) {
      const n = h('div', { class: 'answer-narrative' });
      n.textContent = spec.narrative;
      card.appendChild(n);
    }
    const foot = h('div', { class: 'answer-foot' });
    foot.appendChild(h('span', {}, `generated by ${spec.generated_by || 'rules'} · model ${spec.model || '—'}`));
    if (spec.provenance && spec.provenance.length) foot.appendChild(provenanceStrip(spec.provenance));
    card.appendChild(foot);
    container.appendChild(card);
  }

  window.PRAMAAN_RENDER = { renderAnswer, renderBody, rendererFor };
})();
