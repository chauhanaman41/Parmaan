/* ==========================================================================
   Pramaan — Main Marketing Page Interactions
   Hub focus diagram, screenshot showcase switcher, suite tabs, animated bars.
   ========================================================================== */
(function () {
  'use strict';

  /* ---- Interactive Hub Cards ---- */
  const hubCards = document.querySelectorAll('.hub-card[data-hub]');
  const hubPaths = document.querySelectorAll('.hub-path[data-hub]');
  hubCards.forEach((card) => {
    const key = card.dataset.hub;
    const activate = () => {
      hubCards.forEach((c) => c.classList.toggle('active', c.dataset.hub === key));
      hubPaths.forEach((p) => p.classList.toggle('active', p.dataset.hub === key));
    };
    card.addEventListener('mouseenter', activate);
    card.addEventListener('click', activate);
  });

  /* ---- Interactive Product Screenshot Showcase ---- */
  const SHOWCASE = {
    workbench: {
      img: 'assets/images/hero-workbench.jpg',
      alt: 'Pramaan 3-pane document verification workbench with bounding boxes, confidence scores, and grounded copilot',
      title: 'Three-Pane Verification Workbench',
      desc: 'Inspect PDFs and Hindi scans with color-coded bounding boxes alongside extracted fields, deterministic rule verdicts, and a source-locked multilingual copilot.',
      badge: 'Core UI',
      link: 'setup.html',
      cta: 'Set Up Locally →',
    },
    gallery: {
      img: 'assets/images/gallery-charts.jpg',
      alt: 'Pramaan gallery displaying 100 dynamic answer types including Sankey, donut, India choropleth, waterfall, and risk quadrant',
      title: '100 Dynamic Answer Types Gallery',
      desc: 'The Response Director automatically selects the right visualization from 100 typed formats (categories A–K) using vendored ECharts, Mermaid, and custom HTML/SVG.',
      badge: '100 / 100 Types',
      link: 'docs.html#answer-types',
      cta: 'Browse Type Registry →',
    },
    audit: {
      img: 'assets/images/audit-security.jpg',
      alt: 'Pramaan SHA-256 hash-chained audit ledger with Chain Verified shield badge and loopback privacy pills',
      title: 'Tamper-Evident Hash-Chained Audit Ledger',
      desc: 'Every extraction, rule execution, LLM reasoning call, and human override is appended to a SHA-256 chain inside node:sqlite with atomic tail-deletion verification.',
      badge: 'DPDP-Aligned Design',
      link: 'docs.html#security-audit',
      cta: 'Inspect Audit Spec →',
    },
    banking: {
      img: 'assets/images/suite-banking.jpg',
      alt: 'Pramaan Banking Suite showing loan checklist, KYC match matrix, inflow-outflow tornado chart, and RBI circular status',
      title: 'End-to-End Regulated Domain Suites',
      desc: 'Pre-built checklists, 12 Sarvam Vision extraction schemas, and 35 domain rules covering Banking (B1–B4), Insurance (B5–B8), and Legal (B9–B11) workflows.',
      badge: 'B1–B11 Outputs',
      link: 'docs.html#domains',
      cta: 'Explore Domain Packs →',
    },
  };

  const sTabs = document.querySelectorAll('.showcase-tab[data-showcase]');
  const sImg = document.getElementById('showcase-img');
  const sTitle = document.getElementById('showcase-title');
  const sDesc = document.getElementById('showcase-desc');
  const sBadge = document.getElementById('showcase-badge');
  const sLink = document.getElementById('showcase-link');

  function setShowcase(key) {
    const item = SHOWCASE[key];
    if (!item || !sImg) return;
    sTabs.forEach((t) => {
      const active = t.dataset.showcase === key;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    sImg.style.opacity = '0.25';
    sImg.style.transform = 'scale(0.985)';
    setTimeout(() => {
      sImg.src = item.img;
      sImg.alt = item.alt;
      sTitle.textContent = item.title;
      sDesc.textContent = item.desc;
      sBadge.textContent = item.badge;
      sLink.href = item.link;
      sLink.textContent = item.cta;
      sImg.style.opacity = '1';
      sImg.style.transform = 'scale(1)';
    }, 150);
  }

  sTabs.forEach((t) => t.addEventListener('click', () => setShowcase(t.dataset.showcase)));

  /* ---- Dark Violet Product Suite Switcher ---- */
  const SUITES = {
    banking: {
      img: 'assets/images/suite-banking.jpg',
      alt: 'Pramaan Banking Suite dashboard preview',
      cards: [
        { code: 'B1 · Checklist', title: 'Loan File Checklist', desc: 'Checks required vs submitted docs (PAN, statement, payslip, sanction letter, Aadhaar) with expiry & staleness flags.', href: 'docs.html#domain-banking', link: 'See Banking spec →' },
        { code: 'B2 · KYC Match', title: 'Cross-Doc KYC Verification', desc: 'Token-normalized comparison across application, PAN card, bank statement, and payslip for name, PAN, and DOB mismatches.', href: 'docs.html#domain-banking', link: 'Rule BANK.DOC.03–05 →' },
        { code: 'B3 · Statement', title: 'Bank Statement Analysis', desc: 'Reconciles opening + credits − debits = closing, spots undeclared EMIs, large transfers, bounce fees, and income gaps.', href: 'docs.html#domain-banking', link: 'Rules BANK.STMT.01–06 →' },
        { code: 'B4 · RBI Norms', title: 'RBI Circular Compliance', desc: 'Maps each circular clause (e.g. 3.1–5.1) to cited file evidence with pass, fail, or needs-review verdicts.', href: 'docs.html#domain-banking', link: 'Rule BANK.RBI.01 →' },
      ],
    },
    insurance: {
      img: 'assets/images/suite-insurance.jpg',
      alt: 'Pramaan Insurance Suite dashboard preview',
      cards: [
        { code: 'B5 · Intake', title: 'Claims Intake & Extraction', desc: 'Structured extraction of diagnosis, admission/discharge dates, policy number, and itemized hospital charges.', href: 'docs.html#domain-insurance', link: 'See Insurance spec →' },
        { code: 'B6 · Validation', title: 'Arithmetic Bill Validation', desc: 'Checks qty × rate = line total, printed total vs sum, discount bridge waterfall, and claimed vs net payable.', href: 'docs.html#domain-insurance', link: 'Rules INS.CLM.01–03 →' },
        { code: 'B7 · Policy Match', title: 'Policy-vs-Claim Matrix', desc: 'Clause-by-clause coverage verification covering sum insured, exclusions, room/ICU sub-limits, and waiting periods.', href: 'docs.html#domain-insurance', link: 'Rules INS.CLM.06–09 →' },
        { code: 'B8 · Fraud Flags', title: 'Fraud & Duplicate Detection', desc: 'Flags duplicate bills across hospitals, dates outside admission windows, and inflated charges vs 2× benchmark rates.', href: 'docs.html#domain-insurance', link: 'Rules INS.CLM.04, 05, 10 →' },
      ],
    },
    legal: {
      img: 'assets/images/suite-legal.jpg',
      alt: 'Pramaan Legal Suite dashboard preview',
      cards: [
        { code: 'B9 · Contracts', title: 'Contract Clause Extraction', desc: 'Extracts clauses typed by risk level, renders 2×2 risk quadrant, detects missing confidentiality terms and amount conflicts.', href: 'docs.html#domain-legal', link: 'Rules LEG.CON.01–05 →' },
        { code: 'B10 · Orders', title: 'Case-File Summarisation', desc: 'Parses court orders into structured parties, dates, directions, procedural status, and milestone timelines.', href: 'docs.html#domain-legal', link: 'Rules LEG.ORD.01–02 →' },
        { code: 'B9 · Risk Flags', title: 'Indemnity & Renewal Alerts', desc: 'Flags liability caps, one-sided indemnity, auto-renewal traps, and renewal deadlines within 30 days of intake.', href: 'docs.html#domain-legal', link: 'HIGH_RISK patterns →' },
        { code: 'B11 · Vernacular', title: 'Multilingual Notice Explainer', desc: 'Reads Devanagari Hindi notices natively and outputs plain-language Hindi/English explanations locked to source citations.', href: 'docs.html#domain-legal', link: 'Rules LEG.NOT.01–02 →' },
      ],
    },
  };

  const suiteTabs = document.querySelectorAll('.suite-tab[data-suite]');
  const suiteRight = document.getElementById('suite-right');
  const suiteImg = document.getElementById('suite-img');
  const suiteGrid = document.getElementById('suite-grid');

  function renderSuite(key) {
    const s = SUITES[key];
    if (!s || !suiteRight || !suiteGrid) return;
    suiteTabs.forEach((t) => {
      const active = t.dataset.suite === key;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    suiteRight.classList.add('switching');
    setTimeout(() => {
      suiteImg.src = s.img;
      suiteImg.alt = s.alt;
      suiteGrid.replaceChildren(
        ...s.cards.map((c) => {
          const card = document.createElement('div');
          card.className = 'suite-feature-card';
          const code = document.createElement('span');
          code.className = 'sfc-code';
          code.textContent = c.code;
          const h3 = document.createElement('h3');
          h3.textContent = c.title;
          const p = document.createElement('p');
          p.textContent = c.desc;
          const a = document.createElement('a');
          a.href = c.href;
          a.textContent = c.link;
          card.append(code, h3, p, a);
          return card;
        })
      );
      suiteRight.classList.remove('switching');
    }, 180);
  }

  suiteTabs.forEach((t) => t.addEventListener('click', () => renderSuite(t.dataset.suite)));

  /* ---- Animate Cost Comparison Bars on Scroll ---- */
  const costCard = document.getElementById('cost-bars-card');
  if (costCard && 'IntersectionObserver' in window) {
    const fills = costCard.querySelectorAll('.bar-fill[data-width]');
    fills.forEach((f) => { f.style.width = '0%'; });
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          fills.forEach((f, idx) => {
            setTimeout(() => { f.style.width = f.getAttribute('data-width'); }, idx * 45);
          });
          io.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    io.observe(costCard);
  }
})();
