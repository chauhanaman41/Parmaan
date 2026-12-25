/* ==========================================================================
   Pramaan — Documentation Portal Interactivity (docs.html)
   - Scroll-spy TOC & active left sidebar link
   - ⌘K live full-text search modal across all sections & answer types
   - Complete 100 Dynamic Answer Types registry browser (A–K)
   - Mobile sidebar drawer toggle
   ========================================================================== */
(function () {
  'use strict';

  /* ---- 100 Answer Types (mirrored strictly from docs/ANSWER_TYPES.md) ---- */
  const CATEGORY_NAMES = {
    A: 'Tables & Matrix',
    B: 'Comparison & Ranking',
    C: 'Trends & Time-Series',
    D: 'Part-to-Whole',
    E: 'Distribution & Stats',
    F: 'Correlation & Matrix',
    G: 'Flow & State',
    H: 'Hierarchy & Network',
    I: 'Geospatial Maps',
    J: 'Text & Narrative',
    K: 'KPI & Executive',
  };

  const ANSWER_TYPES = [
    [1,'summary-table','A'],[2,'pivot-table','A'],[3,'comparison-matrix','A'],[4,'heatmap-table','A'],[5,'sparkline-table','A'],
    [6,'raci-matrix','A'],[7,'decision-matrix','A'],[8,'crosstab','A'],[9,'diff-table','A'],[10,'glossary-index','A'],
    [11,'bar','B'],[12,'bar-horizontal','B'],[13,'bar-grouped','B'],[14,'lollipop','B'],[15,'bullet','B'],
    [16,'dot-plot','B'],[17,'dumbbell','B'],[18,'tornado','B'],[19,'slopegraph','B'],[20,'bump','B'],
    [21,'pictorial','B'],[22,'radial-bar','B'],
    [23,'line','C'],[24,'multi-line','C'],[25,'step-line','C'],[26,'area','C'],[27,'stacked-area','C'],
    [28,'streamgraph','C'],[29,'candlestick','C'],[30,'ohlc','C'],[31,'horizon','C'],[32,'calendar-heatmap','C'],
    [33,'pie','D'],[34,'donut','D'],[35,'stacked-bar','D'],[36,'normalized-stacked-bar','D'],[37,'marimekko','D'],
    [38,'waffle','D'],[39,'waterfall','D'],[40,'funnel','D'],
    [41,'histogram','E'],[42,'boxplot','E'],[43,'violin','E'],[44,'beeswarm','E'],[45,'strip','E'],
    [46,'density','E'],[47,'cdf','E'],[48,'qq','E'],[49,'errorbar','E'],[50,'ridgeline','E'],
    [51,'scatter','F'],[52,'bubble','F'],[53,'connected-scatter','F'],[54,'corr-heatmap','F'],[55,'splom','F'],
    [56,'radar','F'],[57,'parallel','F'],[58,'glyph','F'],
    [59,'flowchart','G'],[60,'swimlane','G'],[61,'bpmn','G'],[62,'sankey','G'],[63,'alluvial','G'],
    [64,'sequence','G'],[65,'state','G'],[66,'value-stream','G'],[67,'sipoc','G'],[68,'dfd','G'],
    [69,'treemap','H'],[70,'sunburst','H'],[71,'icicle','H'],[72,'dendrogram','H'],[73,'org-chart','H'],
    [74,'mindmap','H'],[75,'network','H'],[76,'chord','H'],[77,'arc','H'],[78,'adjacency-matrix','H'],
    [79,'choropleth','I'],[80,'prop-symbol-map','I'],[81,'point-map','I'],[82,'heat-density-map','I'],[83,'flow-map','I'],
    [84,'hexbin','I'],[85,'cartogram','I'],[86,'contour','I'],
    [87,'gantt','J'],[88,'milestone-timeline','J'],[89,'swimlane-roadmap','J'],[90,'wordcloud','J'],[91,'phrase-net','J'],
    [92,'doc-heatmap','J'],[93,'concordance','J'],[94,'er-diagram','J'],
    [95,'kpi-scorecard','K'],[96,'gauge','K'],[97,'progress-ring','K'],[98,'control-chart','K'],[99,'pareto','K'],[100,'quadrant','K'],
  ];

  const typesGrid = document.getElementById('answer-types-grid');
  const typesFilters = document.getElementById('answer-types-filters');
  const typesCount = document.getElementById('answer-types-count');

  function renderAnswerTypes(cat = 'ALL') {
    if (!typesGrid) return;
    const filtered = cat === 'ALL' ? ANSWER_TYPES : ANSWER_TYPES.filter((t) => t[2] === cat);
    typesGrid.replaceChildren(
      ...filtered.map(([id, name, c]) => {
        const card = document.createElement('div');
        card.className = 'type-chip-card';
        const top = document.createElement('div');
        top.className = 'tc-top';
        top.innerHTML = `<span>#${String(id).padStart(3, '0')}</span><span>Cat ${c}</span>`;
        const nm = document.createElement('div');
        nm.className = 'tc-name';
        nm.textContent = name;
        const fm = document.createElement('div');
        fm.className = 'tc-fam';
        fm.textContent = CATEGORY_NAMES[c];
        card.append(top, nm, fm);
        return card;
      })
    );
    if (typesCount) typesCount.textContent = `Showing ${filtered.length} of 100 types`;
  }

  if (typesFilters) {
    typesFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill[data-cat]');
      if (!btn) return;
      typesFilters.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderAnswerTypes(btn.dataset.cat);
    });
    renderAnswerTypes('ALL');
  }

  /* ---- Scroll-Spy for Right TOC & Left Sidebar ---- */
  const sections = Array.from(document.querySelectorAll('.docs-section[id]'));
  const tocLinks = Array.from(document.querySelectorAll('.toc-list a'));
  const sideLinks = Array.from(document.querySelectorAll('.docs-nav-link'));

  function setActive(id) {
    tocLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    sideLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
  }

  if (sections.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length) setActive(visible[0].target.id);
      },
      { rootMargin: '-84px 0px -65% 0px', threshold: 0.01 }
    );
    sections.forEach((s) => io.observe(s));
  }

  /* ---- Mobile Docs Sidebar ---- */
  const menuBtn = document.getElementById('docs-mobile-btn');
  const sidebar = document.getElementById('docs-sidebar');
  if (menuBtn && sidebar) {
    menuBtn.addEventListener('click', () => sidebar.classList.toggle('open'));
    sideLinks.forEach((a) => a.addEventListener('click', () => sidebar.classList.remove('open')));
  }

  /* ---- ⌘K Live Search Modal ---- */
  const searchOpenBtn = document.getElementById('docs-search-trigger');
  const searchModal = document.getElementById('docs-search-modal');
  const searchInput = document.getElementById('docs-search-input');
  const searchResults = document.getElementById('docs-search-results');

  const searchIndex = [];
  sections.forEach((sec) => {
    const h2 = sec.querySelector('h2');
    const title = h2 ? h2.textContent.replace('#', '').trim() : sec.id;
    const text = sec.textContent.replace(/\s+/g, ' ').trim();
    searchIndex.push({
      id: sec.id,
      title,
      snippet: text.slice(0, 150) + (text.length > 150 ? '…' : ''),
      haystack: (title + ' ' + text).toLowerCase(),
    });
  });

  function renderResults(q) {
    if (!searchResults) return;
    const needle = q.trim().toLowerCase();
    const matches = needle
      ? searchIndex.filter((it) => it.haystack.includes(needle))
      : searchIndex.slice(0, 8);
    if (!matches.length) {
      searchResults.innerHTML = '<div class="search-empty">No matching sections found. Try searching for "Sarvam", "schema", "RBI", "audit", or "sankey".</div>';
      return;
    }
    searchResults.replaceChildren(
      ...matches.slice(0, 12).map((m) => {
        const a = document.createElement('a');
        a.className = 'search-result-item';
        a.href = '#' + m.id;
        const st = document.createElement('strong');
        st.textContent = m.title;
        const sp = document.createElement('span');
        sp.textContent = m.snippet;
        a.append(st, sp);
        a.addEventListener('click', () => closeSearch());
        return a;
      })
    );
  }

  function openSearch() {
    if (!searchModal) return;
    searchModal.classList.add('open');
    renderResults('');
    setTimeout(() => searchInput && searchInput.focus(), 40);
  }

  function closeSearch() {
    if (!searchModal) return;
    searchModal.classList.remove('open');
    if (searchInput) searchInput.value = '';
  }

  if (searchOpenBtn) searchOpenBtn.addEventListener('click', openSearch);
  if (searchModal) {
    searchModal.addEventListener('click', (e) => {
      if (e.target === searchModal) closeSearch();
    });
  }
  if (searchInput) {
    searchInput.addEventListener('input', () => renderResults(searchInput.value));
  }

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchModal && searchModal.classList.contains('open')) closeSearch();
      else openSearch();
    } else if (e.key === 'Escape' && searchModal && searchModal.classList.contains('open')) {
      closeSearch();
    }
  });
})();
