// app.js — Pramaan frontend: hash router, API client, and views for Demo,
// Cases, case detail (report/ask/review/documents/audit/cost), Gallery and
// Audit. All narrative/user text is inserted via textContent (render.js).
(function () {
  'use strict';

  const R = window.PRAMAAN_RENDER;
  const main = document.getElementById('main');
  const tabs = document.getElementById('tabs');
  const healthDot = document.getElementById('health-dot');
  const healthText = document.getElementById('health-text');
  const toastEl = document.getElementById('toast');
  const modal = document.getElementById('modal');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');

  // ---- Small DOM helpers ------------------------------------------------------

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

  const badge = (text, cls) => h('span', { class: 'badge ' + cls }, text);
  function statusBadge(status) {
    if (status === 'completed') return badge('completed', 'ok');
    if (status === 'review_needed') return badge('review needed', 'warn');
    if (status === 'running') return badge('running', 'neutral');
    if (status === 'failed') return badge('failed', 'bad');
    return badge(status, 'neutral');
  }

  let toastTimer = null;
  function toast(message, isError) {
    toastEl.textContent = message;
    toastEl.className = 'toast' + (isError ? ' err' : '');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4000);
  }

  function openModal(title, node, wide) {
    modalTitle.textContent = title;
    modalBody.replaceChildren(node);
    modal.querySelector('.modal-card').classList.toggle('wide', !!wide);
    modal.hidden = false;
  }
  document.getElementById('modal-close').addEventListener('click', () => { modal.hidden = true; });
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });

  // ---- API client -------------------------------------------------------------

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON */ }
    if (!res.ok) {
      const message = json && json.error ? `${json.error.code}: ${json.error.message}` : `HTTP ${res.status}`;
      throw Object.assign(new Error(message), { status: res.status, body: json });
    }
    return { json, text, headers: res.headers };
  }

  async function refreshHealth() {
    try {
      const { json } = await api('/health');
      healthText.textContent = `provider: ${json.provider} · llm: ${json.llm}`;
      healthDot.className = 'dot ' + (json.ok && json.audit_chain_ok ? 'ok' : 'bad');
    } catch {
      healthText.textContent = 'server unreachable';
      healthDot.className = 'dot bad';
    }
  }

  // ---- Router -----------------------------------------------------------------

  const routes = [
    { re: /^#\/demo$/, view: demoView },
    { re: /^#\/cases$/, view: casesView },
    { re: /^#\/case\/([\w-]+)(?:\/(\w+))?$/, view: caseView },
    { re: /^#\/gallery$/, view: galleryView },
    { re: /^#\/audit$/, view: auditView },
  ];

  async function route() {
    const hash = location.hash || '#/demo';
    let matched = false;
    for (const r of routes) {
      const m = r.re.exec(hash);
      if (m) {
        for (const t of tabs.querySelectorAll('.tab')) {
          t.classList.toggle('active', (hash.startsWith('#/case') ? '#/cases' : hash) === t.dataset.route);
        }
        try {
          await r.view(...m.slice(1));
        } catch (e) {
          main.replaceChildren(h('div', { class: 'empty' }, h('div', {}, 'Something went wrong.'), h('div', { class: 'dim' }, e.message)));
        }
        matched = true;
        break;
      }
    }
    if (!matched) {
      main.replaceChildren(h('div', { class: 'empty' }, 'Unknown page: ' + hash));
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  tabs.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-route]');
    if (tab) location.hash = tab.dataset.route;
  });

  // ---- Demo view --------------------------------------------------------------

  async function demoView() {
    const { json } = await api('/api/demo');
    const live = json.provider === 'sarvam';
    main.replaceChildren(
      h('div', { class: 'page-head' }, h('h1', {}, 'Demo scenarios'), h('span', { class: 'sub' },
        live ? 'Live Sarvam · Paid requests. Restart with npm start for offline demos.' : 'Five offline scenarios · No credits used')),
      h('div', { class: 'grid cols-2' }, ...json.scenarios.map((s) => {
        const card = h('div', { class: 'card' },
          h('div', { class: 'flex spread' }, h('h2', {}, s.name), badge(s.domain, 'neutral')),
          h('div', { class: 'dim mb' }, s.description),
          h('div', { class: 'dim mb' }, (s.files || []).join(', ')),
          h('div', { class: 'flex' },
            h('button', { class: 'btn', onclick: () => runDemo(s.id, card) }, live ? 'Run live' : 'Run pipeline'),
            h('span', { class: 'dim', style: 'font-size:12px;' }, live
              ? `Est. ₹${s.document_inr} for documents + chat and tax` : 'Local fixtures · ₹0 billed')));
        return card;
      })),
    );
  }

  async function runDemo(scenarioId, card) {
    card.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      if (!await confirmLive('Send these sample documents to Sarvam and spend credits?')) {
        card.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        return;
      }
      card.appendChild(h('div', { class: 'mt' }, h('span', { class: 'spinner' }), 'Creating case…'));
      const { json } = await api('/api/cases', { method: 'POST', body: { name: `Demo — ${scenarioId}`, sample: scenarioId } });
      sessionStorage.setItem('pramaan-autorun', json.case.id);
      location.hash = `#/case/${json.case.id}`;
    } catch (e) {
      toast(e.message, true);
      card.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    }
  }

  async function confirmLive(message) {
    const { json } = await api('/health');
    return json.provider === 'mock' || window.confirm(message);
  }

  // ---- Cases view -------------------------------------------------------------

  async function casesView() {
    const { json } = await api('/api/cases');
    const list = json.cases || [];
    main.replaceChildren(
      h('div', { class: 'page-head' }, h('h1', {}, 'Cases'), h('span', { class: 'sub' }, `${list.length} case${list.length === 1 ? '' : 's'} in this workspace`)),
      h('div', { class: 'grid cols-2' }, intakeCard(), ...list.map(caseCard)),
    );
  }

  function caseCard(c) {
    const summary = c.summary;
    return h('div', { class: 'card', onclick: () => { location.hash = `#/case/${c.id}`; }, style: 'cursor:pointer;' },
      h('div', { class: 'flex spread' }, h('h2', {}, c.name), statusBadge(c.status)),
      h('div', { class: 'dim mb' }, `${c.domain} · intake ${c.intake_date} · ${c.documents.length} document${c.documents.length === 1 ? '' : 's'}`),
      summary ? h('div', { class: 'flex', style: 'flex-wrap:wrap;gap:12px;font-size:12px;color:var(--muted);' },
        h('span', {}, `${summary.fields_extracted} fields`),
        h('span', {}, `${summary.flags} flags`),
        h('span', {}, summary.cost_inr != null ? `₹${summary.cost_inr}` : 'not run yet'),
      ) : h('div', { class: 'dim', style: 'font-size:12px;' }, 'not run yet — open the case to run the pipeline'));
  }

  function intakeCard() {
    const nameInput = h('input', { type: 'text', placeholder: 'e.g. Rohan Verma — home loan' });
    const domainSelect = h('select', {}, ['auto', 'banking', 'insurance', 'legal'].map((d) => h('option', { value: d }, d)));
    const langSelect = h('select', {}, h('option', { value: 'en-IN' }, 'en-IN'), h('option', { value: 'hi-IN' }, 'hi-IN'));
    const fileInput = h('input', { type: 'file', multiple: true, accept: '.pdf,.png,.jpg,.jpeg' });
    const fileList = h('div', {});
    const rows = new Map();
    fileInput.addEventListener('change', () => {
      rows.clear();
      fileList.replaceChildren();
      for (const f of fileInput.files) {
        const lang = h('select', {}, h('option', { value: 'en-IN' }, 'en-IN'), h('option', { value: 'hi-IN' }, 'hi-IN'));
        rows.set(f.name, { file: f, lang });
        fileList.appendChild(h('div', { class: 'file-row' },
          h('span', { class: 'fname' }, f.name),
          h('span', { class: 'fsize' }, `${Math.round(f.size / 1024)} KiB`),
          lang));
      }
    });
    const submit = h('button', { class: 'btn', onclick: doIntake }, 'Create case');
    const status = h('div', { class: 'dim mt', style: 'font-size:12px;' });

    async function doIntake() {
      if (!nameInput.value.trim()) return toast('Case name is required', true);
      const files = [...rows.values()].map(({ file, lang }) => ({ name: file.name, language: lang.value, file }));
      if (!files.length) return toast('Select 1–20 PDF / PNG / JPEG files', true);
      submit.disabled = true;
      try {
        if (!await confirmLive('Send these files to Sarvam? Document processing costs up to ₹3.50 per page for classification, extraction and parsing, plus chat and tax.')) {
          submit.disabled = false;
          return;
        }
        status.replaceChildren(h('span', { class: 'spinner' }), 'Uploading…');
        const body = { name: nameInput.value.trim(), domain: domainSelect.value, files: [] };
        for (const f of files) {
          const buf = await f.file.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
          const b64 = btoa(binary);
          body.files.push({ name: f.name, language: f.language, dataBase64: b64 });
        }
        const { json } = await api('/api/cases', { method: 'POST', body });
        sessionStorage.setItem('pramaan-autorun', json.case.id);
        location.hash = `#/case/${json.case.id}`;
      } catch (e) {
        toast(e.message, true);
        submit.disabled = false;
        status.replaceChildren();
      }
    }

    return h('div', { class: 'card' },
      h('h2', {}, 'New case'),
      h('div', { class: 'dim mb', style: 'font-size:12px;' },
        'Mock mode accepts sample files locally. Live mode sends documents to Sarvam and uses paid credits.'),
      h('label', { class: 'f' }, h('span', {}, 'Name'), nameInput),
      h('label', { class: 'f' }, h('span', {}, 'Domain'), domainSelect),
      h('label', { class: 'f' }, h('span', {}, 'Documents (1–20; per-file language after selection)'), fileInput),
      fileList,
      h('div', { class: 'flex mt' }, submit, status));
  }

  // ---- Case view --------------------------------------------------------------

  const SECTIONS = [
    ['report', 'Report'],
    ['ask', 'Ask a question'],
    ['review', 'Review queue'],
    ['documents', 'Documents'],
    ['audit', 'Audit'],
    ['cost', 'Cost'],
  ];

  async function caseView(caseId, section) {
    const data = await api(`/api/cases/${caseId}`).then((r) => r.json);
    const c = data.case;
    const report = data.report;

    const sidebar = h('div', { class: 'sidebar' });
    const pane = h('div', {});
    const layout = h('div', { class: 'case-layout' }, sidebar, pane);
    const countFor = (s) => (s === 'review' && report ? report.review_queue.length : s === 'documents' ? c.documents.length : null);

    let active = SECTIONS.find(([id]) => id === section) ? section : 'report';
    if (active === 'ask') active = 'ask';
    function renderSidebar() {
      sidebar.replaceChildren(...SECTIONS.map(([id, label]) => {
        const n = countFor(id);
        return h('button', { class: 'side-btn' + (id === active ? ' active' : ''), onclick: () => { active = id; renderSidebar(); renderPane(); } },
          label, n != null ? h('span', { class: 'count' }, n) : null);
      }));
    }

    const summary = c.summary;
    const head = h('div', { class: 'case-head' },
      h('div', {},
        h('div', { class: 'flex' }, h('h1', {}, c.name), statusBadge(c.status)),
        h('div', { class: 'case-meta' },
          h('span', {}, `domain ${c.domain}`),
          h('span', {}, `· stage ${c.stage}`),
          h('span', {}, `· intake ${c.intake_date}`),
          h('span', {}, `· ${c.documents.length} documents`))),
      h('div', { class: 'stat-strip' },
        stat(summary ? summary.fields_extracted : '—', 'fields extracted'),
        stat(summary ? summary.flags : '—', 'flags'),
        stat(summary && summary.cost_inr != null ? `₹${summary.cost_inr}` : '—', report?.cost?.provider === 'mock' ? 'modeled cost · ₹0 billed' : 'estimated cost'),
        stat(summary && summary.manual_cost_inr != null ? `₹${summary.manual_cost_inr}` : '—', 'manual cost')));
    pane.replaceChildren(head);

    renderSidebar();
    renderPane();
    main.replaceChildren(layout);

    function stat(v, l) { return h('div', { class: 'stat' }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l)); }

    async function refetch() {
      const fresh = await api(`/api/cases/${caseId}`).then((r) => r.json);
      await caseView(caseId, active);
      return fresh;
    }

    async function renderPane() {
      pane.replaceChildren(head);
      if (active === 'report') await renderReport(pane, data, refetch);
      else if (active === 'ask') await renderAsk(pane, caseId, data, refetch);
      else if (active === 'review') renderReview(pane, report, refetch);
      else if (active === 'documents') renderDocuments(pane, c, data.evidence);
      else if (active === 'audit') await renderCaseAudit(pane, caseId);
      else if (active === 'cost') renderCost(pane, c, report);
      renderSidebar();
    }

    // Auto-run a fresh intake (from demo or upload) with live stage polling.
    if (sessionStorage.getItem('pramaan-autorun') === caseId && c.status === 'intake') {
      sessionStorage.removeItem('pramaan-autorun');
      startRun(caseId, pane);
    }
  }

  async function startRun(caseId, pane) {
    pane.replaceChildren(h('div', { class: 'progress' },
      h('div', { class: 'dim' }, 'Running the pipeline — classify, extract, rules, report.'),
      h('div', { class: 'steps' }, ...['intake', 'classify', 'rules', 'report', 'done'].map((s) =>
        h('span', { class: 'step', dataset: { stage: s } }, h('span', { class: 'n' }, '✓'), s)))),
      h('div', { class: 'dim', id: 'run-status' }, 'Waiting for the server…'));
    const runPromise = api(`/api/cases/${caseId}/run`, { method: 'POST' }).catch(() => null);
    const steps = pane.querySelectorAll('.step');
    const statusLine = document.getElementById('run-status');
    const timer = setInterval(async () => {
      let c = null;
      try { c = (await api(`/api/cases/${caseId}`)).json.case; } catch { return; }
      const order = ['intake', 'classify', 'rules', 'report', 'done'];
      const idx = order.indexOf(c.stage);
      steps.forEach((s, i) => {
        s.classList.toggle('done', i < idx);
        s.classList.toggle('active', i === idx);
      });
      if (c.status === 'running') statusLine.textContent = `stage: ${c.stage}`;
      if (c.status === 'review_needed' || c.status === 'completed' || c.status === 'failed') {
        clearInterval(timer);
        const res = await runPromise;
        if (res && res.json && res.json.report) location.reload();
        else if (c.status === 'failed') {
          statusLine.textContent = 'Pipeline failed. Create a new intake to retry (failed cases cannot be re-run).';
          toast('Pipeline failed', true);
        } else location.reload();
      }
    }, 1000);
  }

  // ---- Report section ---------------------------------------------------------

  async function renderReport(pane, data, refetch) {
    const c = data.case;
    const report = data.report;
    if (!report) {
      pane.appendChild(h('div', { class: 'empty' }, 'Not run yet. Use the Demo tab or open a case to run the pipeline.'));
      return;
    }
    const wrap = h('div', {});
    if (report.review_queue.length) {
      wrap.appendChild(h('div', { class: 'review-banner' },
        h('div', { class: 'msg' }, h('strong', {}, `${report.review_queue.length} flag${report.review_queue.length === 1 ? '' : 's'} need review`), ' — answers citing this evidence stay blocked until resolved.'),
        h('button', { class: 'btn ghost', onclick: () => { location.hash = `#/case/${c.id}/review`; } }, 'Open review queue')));
    }
    const blocking = new Set(report.flags.filter((f) => f.status === 'open' && f.review_required).flatMap((f) => f.evidence_ids));
    const flagsByEvidence = new Map();
    for (const f of report.flags) if (f.status === 'open' && f.review_required) {
      for (const eid of f.evidence_ids) {
        if (!flagsByEvidence.has(eid)) flagsByEvidence.set(eid, []);
        flagsByEvidence.get(eid).push(f);
      }
    }
    for (const a of report.answers) {
      const cited = (a.provenance || []).map((p) => p.evidence_id);
      const blocked = cited.some((eid) => blocking.has(eid));
      const titles = [...new Set(cited.flatMap((eid) => (flagsByEvidence.get(eid) || []).map((f) => `${f.rule_id}: ${f.title}`)))];
      await R.renderAnswer(a, wrap, { blocked, flagTitles: titles });
    }
    pane.appendChild(wrap);
  }

  // ---- Ask section ------------------------------------------------------------

  const SUGGESTIONS = [
    'Compare salary and rent',
    'Show the trend of salary credits',
    'Breakdown of debits',
    'Approval flow',
    'Risk quadrant',
    'वेतन क्रेडिट का रुझान दिखाओ',
  ];

  async function renderAsk(pane, caseId, data, refetch) {
    const questions = data.questions || [];
    const wrap = h('div', {});
    if (questions.length) {
      wrap.appendChild(h('div', { class: 'section-title' }, `Question history (${questions.length})`));
      for (const q of questions) {
        const qa = h('div', { class: 'qa' },
          h('div', { class: 'q' }, h('span', {}, 'Q: ' + q.question), h('span', { class: 'dim', style: 'font-size:11px;' }, q.created_at || '')));
        for (const a of q.answers) await R.renderAnswer(a, qa);
        wrap.appendChild(qa);
      }
    }
    const input = h('input', { type: 'text', placeholder: 'Ask anything about this case, in English or हिंदी…' });
    const askBtn = h('button', { class: 'btn', onclick: ask }, 'Ask');
    const busy = h('div', { class: 'dim', style: 'display:none;' }, h('span', { class: 'spinner' }), 'Directing and building the answer…');
    wrap.appendChild(h('div', { class: 'card mt' },
      h('h3', {}, 'Ask a question'),
      h('div', { class: 'flex' }, input, askBtn),
      h('div', { class: 'suggest' }, ...SUGGESTIONS.map((s) =>
        h('button', { class: 'btn ghost small', onclick: () => { input.value = s; ask(); } }, s))),
      busy));

    async function ask() {
      if (askBtn.disabled) return;
      const question = input.value.trim();
      if (!question) return toast('Type a question first', true);
      askBtn.disabled = true;
      busy.style.display = '';
      try {
        if (!await confirmLive('Send your question and case evidence to Sarvam? This uses paid chat credits.')) return;
        const { json } = await api(`/api/cases/${caseId}/ask`, { method: 'POST', body: { question } });
        input.value = '';
        if (json.answers && json.answers.length) {
          const qa = h('div', { class: 'qa' }, h('div', { class: 'q' }, 'Q: ' + question));
          for (const a of json.answers) await R.renderAnswer(a, qa);
          wrap.insertBefore(qa, wrap.lastElementChild);
        }
        toast('Answer added to the case history');
      } catch (e) {
        toast(e.message, true);
      } finally {
        askBtn.disabled = false;
        busy.style.display = 'none';
      }
    }
    pane.appendChild(wrap);
  }

  // ---- Review section ---------------------------------------------------------

  function renderReview(pane, report, refetch) {
    const wrap = h('div', {});
    if (!report) { pane.appendChild(h('div', { class: 'empty' }, 'Run the pipeline first.')); return; }
    const queue = report.review_queue;
    if (!queue.length) {
      wrap.appendChild(h('div', { class: 'empty' }, 'Review queue is empty — no open review-required flags.'));
    }
    const evidenceMap = new Map();
    for (const flag of report.flags) {
      const card = h('div', { class: 'flag-card sev-' + (flag.severity || '') },
        h('div', { class: 'ft' },
          badge(flag.severity || 'info', flag.severity === 'critical' ? 'bad' : flag.severity === 'high' ? 'warn' : 'neutral'),
          h('strong', {}, flag.title),
          h('span', { class: 'mono dim' }, flag.rule_id)),
        h('div', { class: 'fd' }, flag.detail),
        h('div', { class: 'dim', style: 'font-size:11px;margin-bottom:8px;' },
          flag.status === 'open' ? `cited evidence: ${(flag.evidence_ids || []).length || 'none'}` : `resolved by ${flag.resolved_by || 'reviewer'}${flag.resolution_note ? ' — ' + flag.resolution_note : ''}`));
      if (flag.status === 'open') {
        const actions = h('div', { class: 'flex', style: 'flex-wrap:wrap;' });
        const note = h('input', { type: 'text', placeholder: 'note (required for reject / correct)' });
        const valueInput = h('input', { type: 'text', placeholder: 'corrected value', style: 'max-width:200px;' });
        actions.appendChild(h('button', { class: 'btn small ok', onclick: () => doReview('approve') }, 'Approve'));
        actions.appendChild(h('button', { class: 'btn small danger', onclick: () => doReview('reject') }, 'Reject'));
        actions.appendChild(h('button', { class: 'btn small ghost', onclick: () => doReview('correct') }, 'Correct…'));
        actions.appendChild(note);
        if ((flag.evidence_ids || []).length) actions.appendChild(valueInput);
        card.appendChild(actions);

        async function doReview(action) {
          const body = { flag_id: flag.id, action };
          if (action === 'reject' || action === 'correct') {
            if (!note.value.trim()) return toast('A note is required for ' + action, true);
            body.note = note.value.trim();
          }
          if (action === 'correct') {
            if (!valueInput.value.trim()) return toast('A corrected value is required', true);
            body.evidence_id = flag.evidence_ids[0];
            body.value = valueInput.value;
          }
          try {
            await api(`/api/cases/${report.case_id}/review`, { method: 'POST', body });
            toast(`Flag ${action}ed — recomputing report` + (action === 'correct' ? ' from the corrected value' : ''));
            await refetch();
          } catch (e) { toast(e.message, true); }
        }
      } else {
        card.appendChild(h('div', { class: 'flex' }, badge(flag.status, flag.status === 'approved' ? 'ok' : flag.status === 'rejected' ? 'bad' : 'human')));
      }
      wrap.appendChild(card);
    }
    pane.appendChild(wrap);
  }

  // ---- Documents section ------------------------------------------------------

  function renderDocuments(pane, c, evidence) {
    const wrap = h('div', { class: 'grid cols-2' });
    for (const doc of c.documents) {
      const evs = (evidence || []).filter((e) => e.doc_id === doc.id);
      const card = h('div', { class: 'doc-card' },
        h('div', { class: 't' }, doc.filename),
        h('div', { class: 'm' },
          h('span', {}, `type ${doc.type}`),
          h('span', {}, `· ${doc.language}`),
          h('span', {}, `· ${doc.pages} page${doc.pages === 1 ? '' : 's'}`),
          doc.mode ? h('span', {}, `· mode ${doc.mode}`) : null,
          doc.job_id ? h('span', {}, `· job ${doc.job_id}`) : null,
          doc.model ? h('span', {}, `· ${doc.model}`) : null),
        h('div', { class: 'mono dim mt' }, `sha256 ${(doc.sha256 || '').slice(0, 16)}…`),
        h('div', { class: 'mt' }, badge(`${evs.length} evidence row${evs.length === 1 ? '' : 's'}`, 'neutral')));
      if (evs.length) {
        const table = h('table', { class: 'data mt' });
        const tbody = h('tbody');
        for (const e of evs.slice(0, 40)) {
          tbody.appendChild(h('tr', {},
            h('td', { class: 'mono' }, e.field_path),
            h('td', {}, e.value == null ? '—' : typeof e.value === 'object' ? JSON.stringify(e.value) : String(e.value)),
            h('td', {}, `${Math.round((Number(e.confidence) || 0) * 100)}%`),
            h('td', {}, e.page ?? ''),
            h('td', {}, badge(e.status, e.status === 'ok' || e.status === 'human_override' ? 'ok' : e.status === 'missing' ? 'neutral' : 'warn'))));
        }
        table.appendChild(tbody);
        card.appendChild(table);
      }
      wrap.appendChild(card);
    }
    pane.appendChild(wrap);
  }

  // ---- Audit sections ---------------------------------------------------------

  function auditTable(entries) {
    const scroll = h('div', { class: 'audit-scroll' });
    const table = h('table', { class: 'audit-table' });
    const thead = h('thead');
    thead.appendChild(h('tr', {}, ['seq', 'ts', 'actor', 'action', 'target', 'detail', 'hash'].map((c) => h('th', {}, c))));
    table.appendChild(thead);
    const tbody = h('tbody');
    for (const e of entries) {
      tbody.appendChild(h('tr', {},
        h('td', {}, e.seq),
        h('td', { class: 'mono' }, e.ts),
        h('td', {}, e.actor),
        h('td', { class: 'mono' }, e.action),
        h('td', { class: 'mono' }, String(e.target).slice(0, 14)),
        h('td', {}, JSON.stringify(e.detail || {}).slice(0, 120)),
        h('td', { class: 'mono' }, String(e.hash).slice(0, 12) + '…')));
    }
    table.appendChild(tbody);
    scroll.appendChild(table);
    return scroll;
  }

  async function renderCaseAudit(pane, caseId) {
    const wrap = h('div', {});
    try {
      const { json } = await api(`/api/cases/${caseId}/audit`);
      wrap.appendChild(h('div', { class: 'flex spread mb' },
        h('div', {}, `${json.entries.length} entries · chain ${json.chain_ok ? 'intact' : 'BROKEN'} `,
          json.chain_ok ? h('span', { class: 'hash-ok' }, '✓') : h('span', { class: 'badge bad' }, '✗')),
        h('button', { class: 'btn ghost', onclick: verify }, 'Verify chain')));
      wrap.appendChild(auditTable(json.entries));
      const out = h('div', { class: 'mt' });
      wrap.appendChild(out);
      async function verify() {
        const v = await api('/api/audit/verify').then((r) => r.json);
        out.replaceChildren(h('div', { class: 'card' },
          h('div', {}, v.ok ? h('span', { class: 'hash-ok' }, 'Chain verified — no tampering detected.') : h('span', { class: 'badge bad' }, `Chain broken at ${v.broken_at}`)),
          h('div', { class: 'dim mt' }, `${v.entries} hashed entries checked (SHA-256, prev_hash linkage).`)));
      }
    } catch (e) {
      wrap.appendChild(h('div', { class: 'empty' }, e.message));
    }
    pane.appendChild(wrap);
  }

  // ---- Cost section -----------------------------------------------------------

  function renderCost(pane, c, report) {
    const wrap = h('div', {});
    if (!report || !report.cost) { pane.appendChild(h('div', { class: 'empty' }, 'Run the pipeline first.')); return; }
    const cost = report.cost;
    if (cost.provider === 'mock') wrap.appendChild(h('p', {}, 'Offline simulation • ₹0 billed. The table models a live run.'));
    if (cost.reused_jobs) wrap.appendChild(h('p', {}, `${cost.reused_jobs} document jobs reused at no extra charge.`));
    const summary = c.summary;
    const rows = [
      ['Classify', cost.classify_inr],
      ['Extract', cost.extract_inr],
      ['Parse', cost.parse_inr],
      ['Split', cost.split_inr],
      ['Translate', cost.translate_inr],
      ['LLM', cost.llm_inr],
      ['Infrastructure', cost.infra_inr],
    ];
    const table = h('table', { class: 'cost-table' });
    const tbody = h('tbody');
    for (const [label, v] of rows) tbody.appendChild(h('tr', {}, h('td', {}, label), h('td', { style: 'text-align:right;' }, `₹${v ?? 0}`)));
    tbody.appendChild(h('tr', { class: 'total' }, h('td', {}, 'Total pipeline'), h('td', { style: 'text-align:right;' }, `₹${cost.total_inr}`)));
    table.appendChild(tbody);
    wrap.appendChild(h('div', { class: 'card' },
      h('h3', {}, 'Pipeline cost'),
      table,
      h('div', { class: 'dim mt' }, `${cost.pages} page${cost.pages === 1 ? '' : 's'} · ${cost.input_tokens} LLM input tokens · ${cost.output_tokens} output tokens${cost.estimated ? ' · estimated' : ''}`)));

    if (summary && summary.manual_cost_inr != null) {
      const saved = summary.manual_cost_inr - (summary.cost_inr || 0);
      const pct = summary.manual_cost_inr ? Math.round((saved / summary.manual_cost_inr) * 100) : 0;
      wrap.appendChild(h('div', { class: 'card mt' },
        h('h3', {}, 'Versus manual effort'),
        h('div', { class: 'grid cols-3' },
          h('div', { class: 'stat' }, h('div', { class: 'v' }, `₹${summary.manual_cost_inr}`), h('div', { class: 'l' }, 'manual baseline')),
          h('div', { class: 'stat' }, h('div', { class: 'v saving' }, `₹${Math.max(0, saved)}`), h('div', { class: 'l' }, `saved (${pct}%)`)),
          h('div', { class: 'stat' }, h('div', { class: 'v' }, summary.time_saved_min != null ? `${summary.time_saved_min} min` : '—'), h('div', { class: 'l' }, 'time saved')))));
    }

    const exportBtn = h('button', { class: 'btn', onclick: doExport }, 'Export report JSON');
    const out = h('div', { class: 'mt' });
    wrap.appendChild(h('div', { class: 'card mt' }, h('h3', {}, 'Export'), h('div', { class: 'flex' }, exportBtn), out));

    async function doExport() {
      try {
        const res = await fetch(`/api/cases/${c.id}/export`, { method: 'POST' });
        if (!res.ok) throw new Error('export failed: HTTP ' + res.status);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = h('a', { href: url, download: `pramaan-${c.id}.json` });
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        out.replaceChildren(h('div', { class: 'dim' }, 'Export downloaded; its SHA-256 digest is recorded in the audit trail.'));
      } catch (e) { toast(e.message, true); }
    }
    pane.appendChild(wrap);
  }

  // ---- Gallery view -----------------------------------------------------------

  async function galleryView() {
    const [meta, samples] = await Promise.all([
      api('/api/gallery').then((r) => r.json),
      api('/api/gallery/samples').then((r) => r.json),
    ]);
    const wrap = h('div', {},
      h('div', { class: 'page-head' }, h('h1', {}, 'Answer gallery'), h('span', { class: 'sub' }, 'Every one of the 100 dynamic answer types, with synthetic sample data')),
      h('div', { class: 'gallery-meta' },
        badge(`${samples.samples.length} / 100 types rendered`, 'ok'),
        h('span', { class: 'dim' }, 'Synthetic gallery examples — not from real cases.')));
    const cats = [...new Set(meta.types.map((t) => t.category))].sort();
    for (const cat of cats) {
      const section = h('div', { class: 'gallery-cat' }, h('h2', {}, `Category ${cat}`), h('div', { class: 'gallery-grid' }));
      wrap.appendChild(section);
      const grid = section.lastElementChild;
      for (const sample of samples.samples.filter((s) => s.category === cat)) {
        const card = h('div', { class: 'gal-card', onclick: () => openModal(`${sample.type_id}. ${sample.type}`, galFull(sample)) },
          h('div', { class: 'gal-head' }, h('span', { class: 'n' }, sample.type), h('span', { class: 'id' }, '#' + sample.type_id)),
          h('div', { class: 'gal-render' }),
          h('div', { class: 'gal-when' }, (meta.types.find((t) => t.id === sample.type_id) || {}).when || ''));
        grid.appendChild(card);
        R.renderAnswer(sample, card.querySelector('.gal-render'), { mini: true });
      }
    }
    main.replaceChildren(wrap);
    function galFull(sample) {
      const box = h('div', {});
      R.renderAnswer(sample, box);
      return box;
    }
  }

  // ---- Audit view -------------------------------------------------------------

  async function auditView() {
    const { json } = await api('/api/audit');
    const wrap = h('div', {},
      h('div', { class: 'page-head' }, h('h1', {}, 'Audit trail'), h('span', { class: 'sub' }, 'SHA-256 hash chain over every state-changing action')),
      h('div', { class: 'flex spread mb' },
        h('div', {}, `${json.entries.length} latest entries · chain ${json.chain_ok ? 'intact' : 'BROKEN'} `,
          json.chain_ok ? h('span', { class: 'hash-ok' }, '✓') : h('span', { class: 'badge bad' }, '✗')),
        h('button', { class: 'btn ghost', onclick: verify }, 'Verify chain')));
    wrap.appendChild(auditTable(json.entries));
    const out = h('div', { class: 'mt' });
    wrap.appendChild(out);
    async function verify() {
      const v = await api('/api/audit/verify').then((r) => r.json);
      out.replaceChildren(h('div', { class: 'card' },
        h('div', {}, v.ok ? h('span', { class: 'hash-ok' }, 'Chain verified — no tampering detected.') : h('span', { class: 'badge bad' }, `Chain broken at ${v.broken_at}`)),
        h('div', { class: 'dim mt' }, `${v.entries} hashed entries checked (SHA-256, prev_hash linkage).`)));
    }
    main.replaceChildren(wrap);
  }

  // ---- Boot -------------------------------------------------------------------

  refreshHealth();
  route();
})();
