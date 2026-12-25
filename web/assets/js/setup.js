/* ==========================================================================
   Pramaan — Step-by-Step Local Host Setup Wizard (setup.html)
   One step on screen at a time, centered interactive progress slide bar,
   OS command tabs, checkboxes persisted in localStorage, keyboard nav.
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEY = 'pramaan_setup_state_v1';

  const STEPS = [
    {
      num: 1,
      short: 'Node & Git',
      title: 'Check Prerequisites (Node.js & Git)',
      subtitle: 'Verify that Node.js ≥ 22.13.0 and Git are installed on your system. Node 22.13+ includes built-in node:sqlite so zero npm installs are required.',
      time: '~1 min',
      img: 'assets/images/setup-step-1-prereqs.jpg',
      alt: 'Terminal screenshot showing node --version returning v24.11.0 and git --version returning 2.52.0',
      checkLabel: 'I confirmed Node.js ≥ 22.13.0 and Git are installed',
      commands: {
        ps: 'node --version\ngit --version',
        sh: 'node --version\ngit --version',
      },
      expected: 'You should see v22.13.0 or higher (for example v24.11.0) and a Git version such as git version 2.52.0.',
      trouble: 'If node is missing or older than v22.13.0, download the latest LTS/Current installer from nodejs.org and restart your terminal before continuing.',
      bullets: [
        'No Python, Docker, Redis, Postgres, or external database needed.',
        'Node.js built-ins power HTTP, SQLite, SHA-256 crypto, tests, and Sarvam API fetch calls.',
        'Windows users can run commands inside PowerShell or Windows Terminal.',
      ],
    },
    {
      num: 2,
      short: 'Clone Repo',
      title: 'Clone the Parmaan Repository',
      subtitle: 'Download the full Pramaan codebase, sample documents, golden fixtures, and vendored chart libraries directly from GitHub.',
      time: '~30 sec',
      img: 'assets/images/setup-step-2-clone.jpg',
      alt: 'Terminal screenshot cloning https://github.com/chauhanaman41/Parmaan.git and entering the folder with zero npm install badge',
      checkLabel: 'I cloned the repository and opened the Parmaan folder',
      commands: {
        ps: 'git clone https://github.com/chauhanaman41/Parmaan.git\ncd Parmaan',
        sh: 'git clone https://github.com/chauhanaman41/Parmaan.git\ncd Parmaan',
      },
      expected: 'Terminal prints "Cloning into \'Parmaan\'... done." and your prompt changes to the Parmaan project directory.',
      trouble: 'You do NOT need to run npm install — package.json has zero dependencies and zero devDependencies by design.',
      bullets: [
        'ECharts 5.5.1, Mermaid 10.9.1, and India GeoJSON are already vendored inside web/vendor/.',
        'All 5 synthetic demo scenarios (EN + Hindi PNGs/PDFs) are already committed inside samples/.',
      ],
    },
    {
      num: 3,
      short: 'Explore Files',
      title: 'Understand the Project Layout',
      subtitle: 'Take 20 seconds to orient yourself inside the folder tree so you know where configuration, samples, frontend pages, and runtime data live.',
      time: '~20 sec',
      img: 'assets/images/setup-step-3-structure.jpg',
      alt: 'Code editor showing Parmaan project directory tree including src, web, samples, docs, eval, tests, and .env.example',
      checkLabel: 'I understand where src/, web/, samples/, and .env live',
      commands: {
        ps: 'Get-ChildItem -Name',
        sh: 'ls -la',
      },
      expected: 'You will see src/, web/, samples/, docs/, eval/, tests/, tools/, .env.example, package.json, and README.md.',
      trouble: 'The data/ folder (holding pramaan.db and temporary staged uploads) is created automatically when you first start the server and is gitignored.',
      bullets: [
        'src/ — Backend server, pipeline, evidence store, 35 rules, 100 answer types, and audit ledger.',
        'web/ — Plain HTML/CSS/JS frontend: index.html (Main), docs.html (Docs), setup.html (Guide), app.html (Workbench).',
        'samples/ — 5 committed scenarios with sidecars and golden expectations for offline Mock Mode.',
      ],
    },
    {
      num: 4,
      short: 'Configure Mode',
      title: 'Choose Mock Mode or Live Sarvam API',
      subtitle: 'Mock Mode runs 100% free and offline with zero API key. Live Sarvam Mode is completely optional and uses your key from .env only.',
      time: '~1 min',
      img: 'assets/images/setup-step-4-env.svg',
      alt: 'Code editor displaying .env configuration file alongside Mock Mode free offline vs Live Sarvam Mode comparison',
      checkLabel: 'I chose Mock Mode (default) or added my key to .env',
      commands: {
        ps: '# Optional — copy template to configure live Sarvam mode:\nCopy-Item .env.example .env\nnotepad .env',
        sh: '# Optional — copy template to configure live Sarvam mode:\ncp .env.example .env\n# Leave SARVAM_API_KEY empty for free offline Mock Mode',
      },
      expected: 'If SARVAM_API_KEY stays empty (or you skip creating .env), Pramaan automatically boots in Mock Mode with zero credits consumed.',
      trouble: 'Never commit .env or paste SARVAM_API_KEY into code or git. Set PRAMAAN_PROVIDER=mock to force offline mode even if a key is present in .env.',
      bullets: [
        'PRAMAAN_PROVIDER=auto → uses sarvam iff SARVAM_API_KEY is set, else deterministic mock.',
        'HOST=127.0.0.1 and PORT=4310 keep the local workbench bound strictly to loopback.',
        'AUTO_TRUST=0.90 and REVIEW_BAND=0.60 control confidence auto-routing thresholds.',
      ],
    },
    {
      num: 5,
      short: 'Verify Offline',
      title: 'Optional: Run Offline Checks (Zero Credits)',
      subtitle: 'If you want to verify your local clone before starting the UI, these offline scripts test the rules engine, audit chain, and mock pipeline with no network calls.',
      time: '~30 sec',
      img: 'assets/images/setup-step-5-verify.jpg',
      alt: 'Terminal showing offline npm test passing and npm run eval metrics with Offline Mock Zero Credits Used pill',
      checkLabel: 'I ran (or skipped) optional offline checks',
      commands: {
        ps: '# Optional offline verification (zero API credits):\nnpm test\nnpm run eval\nnpm run demo',
        sh: '# Optional offline verification (zero API credits):\nnpm test\nnpm run eval\nnpm run demo',
      },
      expected: 'In Mock Mode: unit/integration tests pass (live Sarvam tests skip cleanly without a key), eval writes reports/eval-report.md, and demo prints B1–B11 outputs + cost table.',
      trouble: 'Do NOT pass --live to npm run eval unless you intentionally want to consume live Sarvam API credits.',
      bullets: [
        'You can safely skip straight to Step 6 if you just want to launch the web app immediately.',
        'Mock runs never touch the network and are deterministic across repeated runs.',
      ],
    },
    {
      num: 6,
      short: 'Start Server',
      title: 'Start the Local Pramaan Server',
      subtitle: 'Launch the zero-dependency Node.js server. Keep this terminal window open while you use the workbench.',
      time: '~5 sec',
      img: 'assets/images/setup-step-6-start.jpg',
      alt: 'Terminal displaying npm start and Pramaan listening on http://127.0.0.1:4310 with browser address bar',
      checkLabel: 'My terminal says "Pramaan listening on http://127.0.0.1:4310"',
      commands: {
        ps: 'npm start',
        sh: 'npm start',
      },
      expected: 'Within a second, your terminal outputs: "Pramaan listening on http://127.0.0.1:4310".',
      trouble: 'If port 4310 is already in use, set PORT=4320 in .env (or pass $env:PORT=4320 in PowerShell / PORT=4320 npm start on macOS/Linux) and restart.',
      bullets: [
        'On startup, Node initializes data/pramaan.db with the append-only SHA-256 audit ledger.',
        'Press Ctrl + C anytime in the terminal to stop the server cleanly.',
      ],
    },
    {
      num: 7,
      short: 'Tour Workbench',
      title: 'Open & Tour the Local Workbench',
      subtitle: 'Open http://127.0.0.1:4310/app.html in your browser, check the green health pill, and run any of the 5 committed scenarios.',
      time: '~2 min',
      img: 'assets/images/setup-step-7-tour.jpg',
      alt: 'Browser window at 127.0.0.1:4310/app.html showing Pramaan tabs Demo, Cases, Gallery, Audit, green health chip, and 5 scenario cards',
      checkLabel: 'I opened the local workbench and saw the green health pill',
      commands: {
        ps: 'Start-Process "http://127.0.0.1:4310/app.html"',
        sh: 'open "http://127.0.0.1:4310/app.html"  # or xdg-open on Linux',
      },
      expected: 'Top-right health chip turns green: "provider: mock · llm: rules" (or "provider: sarvam · llm: sarvam-105b" if configured).',
      trouble: 'Make sure the terminal from Step 6 is still running. Hard-refresh (Ctrl+Shift+R) if an older cached tab is open.',
      bullets: [
        'Demo tab: Run Loan file, Hindi statement, Health claim, Contract review, or Hindi legal notice.',
        'Ask tab: Try "compare salary and rent", "breakdown of debits", or Hindi "वेतन क्रेडिट का रुझान दिखाओ".',
        'Review Queue & Audit tabs: Override flagged values and click Verify Chain to test tamper protection.',
        'Gallery tab: Inspect all 100 dynamic answer types live with zero CDN calls.',
      ],
    },
    {
      num: 8,
      short: 'Complete!',
      title: 'Setup Complete — You Are Ready!',
      subtitle: 'Your local Pramaan document intelligence workbench is ready to run offline in Mock Mode or live with Sarvam Vision.',
      time: 'Done',
      img: 'assets/images/setup-step-8-complete.svg',
      alt: 'Celebratory Pramaan setup complete illustration with glowing violet checkmark hub and 4 floating status cards',
      isFinal: true,
    },
  ];

  // State persistence
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          step: Math.min(Math.max(Number(parsed.step) || 1, 1), STEPS.length),
          done: parsed.done && typeof parsed.done === 'object' ? parsed.done : {},
          os: parsed.os === 'sh' ? 'sh' : 'ps',
        };
      }
    } catch { /* ignore storage errors */ }
    return { step: 1, done: {}, os: 'ps' };
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
  }

  const state = loadState();

  // DOM refs
  const stage = document.getElementById('step-stage');
  const range = document.getElementById('progress-range');
  const fill = document.getElementById('progress-fill');
  const statusText = document.getElementById('progress-status');
  const pctBadge = document.getElementById('progress-pct');
  const dotsWrap = document.getElementById('step-dots');
  const resetBtn = document.getElementById('progress-reset');

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function updateProgressUI() {
    const idx = state.step;
    const pct = Math.round(((idx - 1) / (STEPS.length - 1)) * 100);
    if (range) range.value = String(idx);
    if (fill) fill.style.width = `${Math.max(8, pct)}%`;
    if (statusText) statusText.textContent = `Step ${idx} of ${STEPS.length} — ${STEPS[idx - 1].short}`;
    if (pctBadge) pctBadge.textContent = idx === STEPS.length ? '100% Complete' : `${pct}%`;

    if (dotsWrap) {
      dotsWrap.querySelectorAll('.step-dot-btn').forEach((btn) => {
        const sNum = Number(btn.dataset.step);
        btn.classList.toggle('active', sNum === idx);
        btn.classList.toggle('done', !!state.done[sNum] || sNum < idx);
        btn.setAttribute('aria-current', sNum === idx ? 'step' : 'false');
      });
    }
  }

  function renderDots() {
    if (!dotsWrap) return;
    dotsWrap.replaceChildren(
      ...STEPS.map((s) => {
        const btn = el('button', 'step-dot-btn');
        btn.type = 'button';
        btn.dataset.step = String(s.num);
        btn.append(el('span', 'step-dot-num', String(s.num)), el('span', 'step-dot-lbl', s.short));
        btn.addEventListener('click', () => goToStep(s.num));
        return btn;
      })
    );
  }

  function buildCodeBox(step) {
    const wrap = el('div', 'code-block');
    const head = el('div', 'code-head');
    const label = el('div', 'code-label');
    label.innerHTML = '<span class="code-dots"><span></span><span></span><span></span></span> Terminal Command';

    const right = el('div');
    right.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap';

    const tabs = el('div', 'code-tabs');
    const psBtn = el('button', 'code-tab' + (state.os === 'ps' ? ' active' : ''), 'PowerShell');
    psBtn.type = 'button';
    const shBtn = el('button', 'code-tab' + (state.os === 'sh' ? ' active' : ''), 'macOS / Linux');
    shBtn.type = 'button';

    const pre = el('pre');
    pre.textContent = step.commands[state.os];

    const copyBtn = el('button', 'copy-btn', 'Copy');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => window.PRAMAAN_UI.copyText(pre.textContent.trim(), copyBtn));

    const switchOs = (os) => {
      state.os = os;
      saveState();
      psBtn.classList.toggle('active', os === 'ps');
      shBtn.classList.toggle('active', os === 'sh');
      pre.textContent = step.commands[os];
    };
    psBtn.addEventListener('click', () => switchOs('ps'));
    shBtn.addEventListener('click', () => switchOs('sh'));

    tabs.append(psBtn, shBtn);
    right.append(tabs, copyBtn);
    head.append(label, right);
    wrap.append(head, pre);
    return wrap;
  }

  function renderStep(stepNum) {
    const step = STEPS[stepNum - 1];
    if (!step || !stage) return;

    // Top bar
    const top = el('div', 'step-card-top');
    const topLeft = el('div');
    topLeft.append(
      el('div', 'step-kicker', step.isFinal ? 'All Steps Done · Local Host Ready' : `Step ${step.num} of ${STEPS.length}`),
      el('h2', '', step.title),
      el('p', '', step.subtitle)
    );
    top.append(topLeft, el('span', 'step-time-chip', step.isFinal ? '✓ Ready' : `Est. ${step.time}`));

    // Body
    const body = el('div', 'step-card-body');
    const shot = el('div', 'step-screenshot');
    const img = document.createElement('img');
    img.src = step.img;
    img.alt = step.alt;
    shot.appendChild(img);
    body.appendChild(shot);

    if (step.isFinal) {
      const grid = el('div', 'finish-grid');
      const tiles = [
        ['Local Server', 'Runs on http://127.0.0.1:4310 (loopback only)'],
        ['5 Sample Scenarios', 'Loan, Hindi Statement, Claim, Contract & Hindi Notice'],
        ['100 Answer Types', 'Live Gallery powered by vendored ECharts & Mermaid'],
        ['Audit Chain Active', 'Tamper-evident SHA-256 ledger inside node:sqlite'],
      ];
      tiles.forEach(([title, sub]) => {
        const t = el('div', 'finish-tile');
        t.append(el('span', 'ft-icon', '✓'));
        const txt = el('div');
        txt.append(el('strong', '', title), el('span', '', sub));
        t.appendChild(txt);
        grid.appendChild(t);
      });
      body.appendChild(grid);

      const note = el('div', 'step-note-box ok');
      const ns = el('strong', '', 'Before clicking "Open Local Host App":');
      note.append(ns, document.createTextNode('Keep your terminal running "npm start" in the background. If you closed it, just re-run npm start inside the Parmaan folder.'));
      body.appendChild(note);

      const actions = el('div', 'finish-actions');
      const localBtn = el('a', 'btn-pill btn-pill-violet');
      localBtn.href = 'http://127.0.0.1:4310/app.html';
      localBtn.target = '_blank';
      localBtn.rel = 'noopener';
      localBtn.innerHTML = '<span>Open Local Host App (4310)</span><span class="btn-arrow">↗</span>';

      const homeBtn = el('a', 'btn-pill btn-pill-dark');
      homeBtn.href = 'index.html';
      homeBtn.innerHTML = '<span>← Back to Main Page</span><span class="btn-arrow">→</span>';

      const docsBtn = el('a', 'btn-pill btn-pill-outline', 'Read Full Docs');
      docsBtn.href = 'docs.html';

      actions.append(localBtn, homeBtn, docsBtn);
      body.appendChild(actions);
    } else {
      body.appendChild(buildCodeBox(step));

      const details = el('div', 'step-details');
      details.appendChild(el('h3', '', 'What you need to know'));
      const ul = el('ul');
      step.bullets.forEach((b) => ul.appendChild(el('li', '', b)));
      details.appendChild(ul);
      body.appendChild(details);

      const infoGrid = el('div', 'step-info-grid');
      const okBox = el('div', 'step-note-box ok');
      okBox.append(el('strong', '', '✓ What you should see'), document.createTextNode(step.expected));
      const warnBox = el('div', 'step-note-box warn');
      warnBox.append(el('strong', '', '! Troubleshooting tip'), document.createTextNode(step.trouble));
      infoGrid.append(okBox, warnBox);
      body.appendChild(infoGrid);

      const checkWrap = el('label', 'step-check-label' + (state.done[step.num] ? ' checked' : ''));
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!state.done[step.num];
      cb.addEventListener('change', () => {
        state.done[step.num] = cb.checked;
        checkWrap.classList.toggle('checked', cb.checked);
        saveState();
        updateProgressUI();
      });
      checkWrap.append(cb, document.createTextNode(step.checkLabel));
      body.appendChild(checkWrap);
    }

    // Footer Navigation Controls
    const footer = el('div', 'step-card-footer');
    const prevBtn = el('button', 'btn-pill btn-pill-outline', '← Previous Step');
    prevBtn.type = 'button';
    prevBtn.disabled = step.num === 1;
    prevBtn.addEventListener('click', () => goToStep(step.num - 1));

    const kbd = el('div', 'kbd-tip');
    kbd.innerHTML = 'Tip: use <kbd>←</kbd> <kbd>→</kbd> keys or drag the progress slider';

    let rightBtn;
    if (step.isFinal) {
      rightBtn = el('a', 'btn-pill btn-pill-dark btn-pill-sm');
      rightBtn.href = 'index.html';
      rightBtn.innerHTML = '<span>Finish &amp; Return Home</span><span class="btn-arrow">↗</span>';
    } else {
      rightBtn = el('button', 'btn-pill btn-pill-dark btn-pill-sm');
      rightBtn.type = 'button';
      const nextLabel = step.num === STEPS.length - 1 ? 'Complete Setup' : `Next: ${STEPS[step.num].short}`;
      rightBtn.innerHTML = `<span>${nextLabel}</span><span class="btn-arrow">→</span>`;
      rightBtn.addEventListener('click', () => {
        state.done[step.num] = true;
        goToStep(step.num + 1);
      });
    }

    footer.append(prevBtn, kbd, rightBtn);
    stage.replaceChildren(top, body, footer);
  }

  function goToStep(num) {
    const clamped = Math.min(Math.max(Number(num) || 1, 1), STEPS.length);
    if (clamped === state.step && stage.childElementCount > 0) return;
    state.step = clamped;
    saveState();
    updateProgressUI();
    stage.classList.add('transitioning');
    setTimeout(() => {
      renderStep(clamped);
      stage.classList.remove('transitioning');
      const hub = document.querySelector('.progress-hub');
      if (hub && window.scrollY > 220) {
        hub.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
  }

  // Range slider scrubbing
  if (range) {
    range.addEventListener('input', () => {
      const next = Number(range.value);
      const pct = Math.round(((next - 1) / (STEPS.length - 1)) * 100);
      if (fill) fill.style.width = `${Math.max(8, pct)}%`;
      if (statusText) statusText.textContent = `Step ${next} of ${STEPS.length} — ${STEPS[next - 1].short}`;
      if (pctBadge) pctBadge.textContent = next === STEPS.length ? '100% Complete' : `${pct}%`;
    });
    range.addEventListener('change', () => goToStep(Number(range.value)));
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state.step = 1;
      state.done = {};
      saveState();
      updateProgressUI();
      stage.classList.add('transitioning');
      setTimeout(() => {
        renderStep(1);
        stage.classList.remove('transitioning');
      }, 120);
      window.PRAMAAN_UI.showToast('Setup progress reset to Step 1');
    });
  }

  // Keyboard arrow navigation
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if (e.key === 'ArrowRight' && state.step < STEPS.length) goToStep(state.step + 1);
    if (e.key === 'ArrowLeft' && state.step > 1) goToStep(state.step - 1);
  });

  // Boot
  renderDots();
  updateProgressUI();
  renderStep(state.step);
})();
