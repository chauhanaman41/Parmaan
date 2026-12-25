/* ==========================================================================
   Pramaan (प्रमाण) — Shared UI Utilities (Navbar, Mega-Menus, Language, Reveal, Copy)
   Plain vanilla JS, zero dependencies.
   ========================================================================== */
(function () {
  'use strict';

  /* ---- Toast Notification ---- */
  let toastEl = null;
  let toastTimer = null;

  function showToast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  /* ---- Clipboard Copy ---- */
  async function copyText(text, btn) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      if (btn) {
        const orig = btn.innerHTML;
        btn.classList.add('copied');
        btn.textContent = 'Copied!';
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.innerHTML = orig;
        }, 1600);
      }
      showToast('Copied to clipboard');
    } catch {
      showToast('Could not copy automatically — select & copy manually');
    }
  }

  function wireCopyButtons(root = document) {
    root.querySelectorAll('[data-copy]').forEach((btn) => {
      if (btn.dataset.copyWired) return;
      btn.dataset.copyWired = '1';
      btn.addEventListener('click', () => {
        const sel = btn.getAttribute('data-copy');
        if (sel.startsWith('#')) {
          const target = document.querySelector(sel);
          if (target) copyText(target.innerText.trim(), btn);
        } else {
          copyText(sel, btn);
        }
      });
    });

    root.querySelectorAll('[data-copy-pre]').forEach((btn) => {
      if (btn.dataset.copyWired) return;
      btn.dataset.copyWired = '1';
      btn.addEventListener('click', () => {
        const block = btn.closest('.code-block');
        const activePre = block ? block.querySelector('pre:not([hidden])') : null;
        if (activePre) copyText(activePre.textContent.trim(), btn);
      });
    });
  }

  /* ---- Code Block Language Tabs ---- */
  function wireCodeTabs(root = document) {
    root.querySelectorAll('.code-block').forEach((block) => {
      const tabs = block.querySelectorAll('.code-tab');
      if (!tabs.length) return;
      tabs.forEach((tab) => {
        if (tab.dataset.tabWired) return;
        tab.dataset.tabWired = '1';
        tab.addEventListener('click', () => {
          const lang = tab.getAttribute('data-lang');
          tabs.forEach((t) => {
            t.classList.toggle('active', t === tab);
            t.setAttribute('aria-selected', String(t === tab));
          });
          block.querySelectorAll('pre[data-lang]').forEach((pre) => {
            pre.hidden = pre.getAttribute('data-lang') !== lang;
          });
        });
      });
    });
  }

  /* ---- Floating Navbar Scroll State & Mega-Menus ---- */
  function initNavbar() {
    const wrap = document.querySelector('.nav-wrap');
    if (wrap) {
      const onScroll = () => wrap.classList.toggle('scrolled', window.scrollY > 18);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    const items = Array.from(document.querySelectorAll('.nav-item.has-mega'));
    let closeTimer = null;

    function closeAll(except = null) {
      items.forEach((it) => {
        if (it !== except) {
          it.classList.remove('open');
          const tr = it.querySelector('.nav-trigger');
          if (tr) tr.setAttribute('aria-expanded', 'false');
        }
      });
    }

    items.forEach((item) => {
      const trigger = item.querySelector('.nav-trigger');
      if (!trigger) return;

      item.addEventListener('mouseenter', () => {
        clearTimeout(closeTimer);
        closeAll(item);
        item.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
      });

      item.addEventListener('mouseleave', () => {
        closeTimer = setTimeout(() => {
          item.classList.remove('open');
          trigger.setAttribute('aria-expanded', 'false');
        }, 160);
      });

      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        const isOpen = item.classList.contains('open');
        closeAll();
        if (!isOpen) {
          item.classList.add('open');
          trigger.setAttribute('aria-expanded', 'true');
        }
      });
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.nav-item.has-mega')) closeAll();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAll();
        closeDrawer();
      }
    });

    // Mobile drawer
    const burger = document.getElementById('nav-burger');
    const drawer = document.getElementById('mobile-drawer');
    const drawerClose = document.getElementById('drawer-close');

    function closeDrawer() {
      if (drawer) {
        drawer.classList.remove('open');
        document.body.style.overflow = '';
      }
    }

    if (burger && drawer) {
      burger.addEventListener('click', () => {
        drawer.classList.add('open');
        document.body.style.overflow = 'hidden';
      });
      drawer.addEventListener('click', (e) => {
        if (e.target === drawer) closeDrawer();
      });
      drawer.querySelectorAll('a').forEach((a) => a.addEventListener('click', closeDrawer));
    }
    if (drawerClose) drawerClose.addEventListener('click', closeDrawer);
  }

  /* ---- Language Toggle (EN / HI) ---- */
  function initLangToggle() {
    const buttons = document.querySelectorAll('[data-lang-toggle]');
    if (!buttons.length) return;

    function applyLang(lang) {
      localStorage.setItem('pramaan_lang', lang);
      document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
      buttons.forEach((btn) => {
        const lbl = btn.querySelector('.lang-label');
        if (lbl) lbl.textContent = lang === 'hi' ? 'हिन्दी (HI)' : 'English (EN)';
      });
      document.querySelectorAll('[data-i18n-en][data-i18n-hi]').forEach((el) => {
        const next = lang === 'hi' ? el.getAttribute('data-i18n-hi') : el.getAttribute('data-i18n-en');
        if (el.hasAttribute('data-i18n-html')) {
          el.innerHTML = next;
        } else {
          el.textContent = next;
        }
      });
      window.dispatchEvent(new CustomEvent('pramaan:lang', { detail: { lang } }));
    }

    const saved = localStorage.getItem('pramaan_lang') || 'en';
    applyLang(saved);

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const current = localStorage.getItem('pramaan_lang') || 'en';
        const next = current === 'en' ? 'hi' : 'en';
        applyLang(next);
        showToast(next === 'hi' ? 'भाषा बदली गई: हिन्दी' : 'Language switched: English');
      });
    });
  }

  /* ---- Scroll Reveal Observer ---- */
  function initReveals() {
    const els = document.querySelectorAll('[data-reveal]');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('revealed'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const delay = entry.target.getAttribute('data-reveal-delay');
            if (delay) entry.target.style.transitionDelay = delay + 'ms';
            entry.target.classList.add('revealed');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    els.forEach((el) => io.observe(el));
  }

  /* ---- Initialize on DOMContentLoaded ---- */
  document.addEventListener('DOMContentLoaded', () => {
    initNavbar();
    initLangToggle();
    initReveals();
    wireCopyButtons();
    wireCodeTabs();
  });

  window.PRAMAAN_UI = { showToast, copyText, wireCopyButtons, wireCodeTabs, initReveals };
})();
