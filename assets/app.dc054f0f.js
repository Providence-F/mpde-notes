/* mpde site interactions — vanilla JS, no dependencies.
   Everything here is progressive: the HTML, formulas, navigation and quizzes
   work without it.  This file adds search, reading state, theme/font controls,
   keyboard shortcuts, lazy figures, next-page prefetch and the service worker. */
(function () {
  'use strict';
  var docEl = document.documentElement;
  var body = document.body;
  var root = docEl.dataset.root || './';
  var page = docEl.dataset.page || 'home';
  var ICON_SEARCH = '<svg class="icon" aria-hidden="true"><use href="#i-search"/></svg>';

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var store = {
    get: function (k, def) { try { var v = localStorage.getItem(k); return v === null ? def : v; } catch (e) { return def; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    getJSON: function (k, def) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (e) { return def; } }
  };

  /* ---------------------------------------------------------------- kbd labels */
  var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
  $$('[data-kbd]').forEach(function (el) { el.textContent = isMac ? '⌘ K' : 'Ctrl K'; });

  /* ---------------------------------------------------------------- theme */
  function darkOn() { return docEl.dataset.theme === 'dark'; }
  function applyTheme(dark) {
    if (dark) docEl.dataset.theme = 'dark'; else docEl.removeAttribute('data-theme');
    store.set('mpde.theme', dark ? 'dark' : 'light');
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#10161D' : '#F6F2EA');
    $$('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-label', dark ? '切换浅色模式' : '切换深色模式');
      b.setAttribute('title', dark ? '切换浅色模式' : '切换深色模式');
    });
  }
  applyTheme(darkOn());
  $$('[data-theme-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () { applyTheme(!darkOn()); });
  });

  /* ---------------------------------------------------------------- font size */
  var savedFont = store.get('mpde.font', null);
  if (savedFont !== null && +savedFont >= 0 && +savedFont <= 3) docEl.dataset.font = String(+savedFont);
  function syncFont() {
    var n = +(docEl.dataset.font || 1);
    $$('[data-font-set]').forEach(function (b) {
      var on = +b.dataset.fontSet === n;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setFont(n) {
    n = Math.max(0, Math.min(3, +n || 0));
    docEl.dataset.font = String(n); store.set('mpde.font', String(n)); syncFont();
  }
  syncFont();
  $$('[data-font-set]').forEach(function (b) {
    b.addEventListener('click', function () { setFont(b.dataset.fontSet); });
  });
  var fontToggle = $('[data-font-toggle]');
  var fontPop = $('[data-font-pop]');
  function closeFontPop() {
    if (!fontPop || fontPop.hidden) return;
    fontPop.hidden = true;
    if (fontToggle) fontToggle.setAttribute('aria-expanded', 'false');
  }
  if (fontToggle && fontPop) {
    fontToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      var show = fontPop.hidden;
      fontPop.hidden = !show;
      fontToggle.setAttribute('aria-expanded', show ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) {
      if (!fontPop.hidden && !fontPop.contains(e.target) && e.target !== fontToggle) closeFontPop();
    });
  }

  /* ---------------------------------------------------------------- focus mode */
  function applyFocus(on) {
    docEl.classList.toggle('focus-mode', on);
    store.set('mpde.focus', on ? '1' : '0');
    $$('[data-focus-toggle]').forEach(function (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  applyFocus(page === 'reading' && store.get('mpde.focus', '0') === '1');
  $$('[data-focus-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () { applyFocus(!docEl.classList.contains('focus-mode')); });
  });

  /* ---------------------------------------------------------------- mobile rail */
  var railOpen = false;
  function setRail(open) {
    railOpen = !!open;
    docEl.classList.toggle('rail-open', railOpen);
    $$('[data-rail-toggle]').forEach(function (b) { b.setAttribute('aria-expanded', railOpen ? 'true' : 'false'); });
  }
  $$('[data-rail-toggle]').forEach(function (b) {
    b.addEventListener('click', function () { setRail(!railOpen); });
  });
  $$('[data-rail-close]').forEach(function (el) { el.addEventListener('click', function () { setRail(false); }); });
  window.addEventListener('resize', function () { if (window.innerWidth > 1080 && railOpen) setRail(false); }, { passive: true });

  /* ---------------------------------------------------------------- search palette */
  var pal = null, palInput = null, palRes = null, palCount = null;
  var palPages = null, palEntries = [], palItems = [], palSel = 0, palPromise = null, lastFocus = null;

  function loadSearch() {
    if (palPromise) return palPromise;
    var url = body.dataset.search;
    palPromise = fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      palPages = data.pages || [];
      palEntries = [];
      palPages.forEach(function (p) {
        palEntries.push({
          type: 'page', kind: p.kind, id: p.id, title: p.title,
          sub: (p.kind === 'prep' ? '预备知识' : p.chapter), url: root + p.url,
          hay: (p.id + ' ' + p.title + ' ' + p.chapter + ' ' + (p.kind === 'prep' ? '预备' : '讲义')).toLowerCase()
        });
        (p.sections || []).forEach(function (s) {
          palEntries.push({
            type: 'sec', kind: p.kind, id: p.id, no: s.no, title: s.title, text: s.text, pageTitle: p.title,
            url: root + p.url + '#' + s.id,
            hay: (p.id + ' ' + p.title + ' ' + s.title + ' ' + s.text).toLowerCase()
          });
        });
      });
      return palEntries;
    }).catch(function (err) { palPromise = null; throw err; });
    return palPromise;
  }

  function ensurePalette() {
    if (pal) return;
    pal = document.createElement('div');
    pal.className = 'palette';
    pal.id = 'palette';
    pal.setAttribute('role', 'dialog');
    pal.setAttribute('aria-modal', 'true');
    pal.setAttribute('aria-label', '搜索讲义');
    pal.innerHTML =
      '<div class="palette-scrim" data-pal-close></div>' +
      '<div class="palette-box" role="document">' +
      '<div class="palette-bar">' + ICON_SEARCH +
      '<input type="search" class="palette-input" placeholder="搜索讲题、小节或关键词，例如「达朗贝尔」「特征线」" autocomplete="off" spellcheck="false" aria-label="搜索讲义">' +
      '<kbd>Esc</kbd></div>' +
      '<div class="palette-res" role="listbox" aria-label="搜索结果"></div>' +
      '<div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>↵</kbd> 打开</span>' +
      '<span class="palette-count"></span></div></div>';
    document.body.appendChild(pal);
    palInput = $('.palette-input', pal);
    palRes = $('.palette-res', pal);
    palCount = $('.palette-count', pal);
    pal.addEventListener('mousedown', function (e) {
      if (e.target.closest('[data-pal-close]')) { e.preventDefault(); closePalette(); }
    });
    palInput.addEventListener('input', function () { runSearch(palInput.value); });
    palInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); markPal(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); markPal(); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        var it = palItems[palSel];
        if (it) { closePalette(); window.location.href = it.url; }
      } else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
    });
    palRes.addEventListener('mousemove', function (e) {
      var row = e.target.closest('.pal-item');
      if (!row) return;
      var i = +row.getAttribute('data-i');
      if (i !== palSel) { palSel = i; markPal(); }
    });
    palRes.addEventListener('click', function (e) {
      var row = e.target.closest('.pal-item');
      if (!row) return;
      e.preventDefault();
      closePalette();
      window.location.href = palItems[+row.getAttribute('data-i')].url;
    });
  }

  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function highlight(text, terms) {
    var s = String(text || '');
    if (!terms.length) return esc(s);
    var re = new RegExp('(' + terms.map(escRe).join('|') + ')', 'gi');
    var out = '', last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index === re.lastIndex) re.lastIndex++;
      out += esc(s.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }

  function snippet(text, terms) {
    if (!text) return '';
    var low = text.toLowerCase(), idx = -1;
    for (var i = 0; i < terms.length; i++) {
      var p = low.indexOf(terms[i]);
      if (p >= 0 && (idx < 0 || p < idx)) idx = p;
    }
    if (idx < 0) return esc(text.slice(0, 86)) + (text.length > 86 ? '…' : '');
    var start = Math.max(0, idx - 26), end = Math.min(text.length, idx + 78);
    return (start > 0 ? '…' : '') + highlight(text.slice(start, end), terms) + (end < text.length ? '…' : '');
  }

  function paintPalette() {
    if (!palItems.length) {
      palRes.innerHTML = '<div class="pal-empty">没有找到匹配的讲题或小节。试试更短的关键词，例如「波动」「特征」「傅里叶」。</div>';
      palCount.textContent = '';
      return;
    }
    var html = '';
    palItems.forEach(function (it, i) {
      if (it.type === 'page') {
        html += '<a class="pal-item pal-item--page' + (i === palSel ? ' is-sel' : '') + '" data-i="' + i + '" href="' + esc(it.url) + '" role="option">' +
          '<span class="pal-no">' + esc(it.kind === 'prep' ? 'P' + pad2(it.id) : it.id) + '</span>' +
          '<span class="pal-main"><span class="pal-title">' + highlight(it.title, palTerms) + '</span>' +
          '<span class="pal-sub">' + esc(it.sub) + '</span></span>' +
          '<span class="pal-kind">' + (it.kind === 'prep' ? '预备' : '整讲') + '</span></a>';
      } else {
        html += '<a class="pal-item' + (i === palSel ? ' is-sel' : '') + '" data-i="' + i + '" href="' + esc(it.url) + '" role="option">' +
          '<span class="pal-no">' + esc(it.id) + '<i>·</i>' + esc(it.no) + '</span>' +
          '<span class="pal-main"><span class="pal-title">' + highlight(it.title, palTerms) + '</span>' +
          '<span class="pal-sub"><b>' + esc(it.pageTitle) + '</b>' + (it.text ? ' — ' + snippet(it.text, palTerms) : '') + '</span></span>' +
          '<span class="pal-kind">小节</span></a>';
      }
    });
    palRes.innerHTML = html;
    palCount.textContent = '共 ' + palItems.length + ' 条结果';
    var cur = palRes.querySelector('.pal-item.is-sel');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }

  function pad2(n) { return String(n).length < 2 ? '0' + n : String(n); }
  var palTerms = [];

  function markPal() {
    $$('.pal-item', palRes).forEach(function (el, i) { el.classList.toggle('is-sel', i === palSel); });
    var cur = palRes.querySelector('.pal-item.is-sel');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }

  function runSearch(q) {
    if (!palEntries.length) return;
    palTerms = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    palSel = 0;
    if (!palTerms.length) {
      // default view: the whole course, in reading order
      palItems = palEntries.filter(function (e) { return e.type === 'page'; });
      palTerms = [];
      paintPalette();
      return;
    }
    var scored = [];
    palEntries.forEach(function (e) {
      var ok = palTerms.every(function (t) { return e.hay.indexOf(t) >= 0; });
      if (!ok) return;
      var sc = e.type === 'page' ? 3 : 0;
      palTerms.forEach(function (t) {
        if (e.type === 'page') {
          if (String(e.id).toLowerCase() === t) sc += 35;
          if (e.title.toLowerCase().indexOf(t) >= 0) sc += 26;
          if (e.hay.indexOf(t) >= 0) sc += 4;
        } else {
          if (e.title.toLowerCase().indexOf(t) >= 0) sc += 16;
          else if (e.text && e.text.toLowerCase().indexOf(t) >= 0) sc += 4;
        }
      });
      scored.push({ e: e, sc: sc });
    });
    scored.sort(function (a, b) { return b.sc - a.sc; });
    palItems = scored.slice(0, 12).map(function (x) { return x.e; });
    paintPalette();
  }

  function openPalette() {
    ensurePalette();
    lastFocus = document.activeElement;
    pal.classList.add('open');
    docEl.classList.add('pal-open');
    palInput.value = '';
    palTerms = [];
    palSel = 0;
    palRes.innerHTML = '<div class="pal-loading">正在载入搜索索引…</div>';
    palCount.textContent = '';
    setTimeout(function () { palInput.focus(); }, 20);
    loadSearch().then(function () {
      if (pal.classList.contains('open') && !palInput.value.trim()) runSearch('');
    }).catch(function () {
      palRes.innerHTML = '<div class="pal-empty">搜索索引未能载入（本地 file:// 打开时不可用）。正文、目录与公式不受影响。</div>';
    });
  }

  function closePalette() {
    if (!pal) return;
    pal.classList.remove('open');
    docEl.classList.remove('pal-open');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }

  $$('[data-search-open]').forEach(function (btn) {
    btn.addEventListener('click', function (e) { e.preventDefault(); openPalette(); });
  });

  /* ---------------------------------------------------------------- keyboard */
  document.addEventListener('keydown', function (e) {
    var mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if (pal && pal.classList.contains('open')) closePalette(); else openPalette();
      return;
    }
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (!typing && e.key === '/') { e.preventDefault(); openPalette(); return; }
    if (e.key === 'Escape') {
      if (pal && pal.classList.contains('open')) { closePalette(); return; }
      if (railOpen) { setRail(false); return; }
      if (fontPop && !fontPop.hidden) { closeFontPop(); return; }
    }
    if (typing || mod || e.altKey) return;
    if (page === 'reading') {
      if (e.key === 'f' || e.key === 'F') { e.preventDefault(); applyFocus(!docEl.classList.contains('focus-mode')); }
      if (e.key === '[' || e.key === ']') {
        var link = $('.pager-' + (e.key === '[' ? 'prev' : 'next'));
        if (link && link.href) { e.preventDefault(); window.location.href = link.href; }
      }
    }
  });

  /* ---------------------------------------------------------------- reading pages */
  function initReading() {
    var route = body.dataset.route || '';
    var id = body.dataset.id || '';
    var kind = body.dataset.kind || 'lecture';
    var label = body.dataset.label || id;
    var shortLabel = body.dataset.short || id;
    var doneKey = kind === 'lecture' ? id : route;

    var tocLinks = $$('.toc-link');
    var sectionEls = tocLinks.map(function (a) { return document.getElementById(a.dataset.sec); }).filter(Boolean);
    var progFill = $('.reading-progress i');
    var pctEl = $('[data-progress-pct]');
    var noteEl = $('[data-progress-note]');
    var ring = $('[data-ring]');
    var CIRC = 2 * Math.PI * 18;
    if (ring) { ring.style.strokeDasharray = CIRC.toFixed(1); ring.style.strokeDashoffset = CIRC.toFixed(1); }

    var posKey = 'mpde.pos.' + route;
    var lastSave = -1e9, ticking = false, lastActive = null, lastNote = '';

    function updateDoneUI() {
      var done = store.getJSON('mpde.done', {});
      var lectureTotal = 0, lectureDone = 0;
      $$('.r-item[data-id]').forEach(function (a) {
        var key = a.dataset.id;
        var on = !!done[key];
        a.classList.toggle('is-done', on);
        if (key.indexOf('/') < 0) { lectureTotal++; if (on) lectureDone++; }
      });
      $$('[data-overall-text]').forEach(function (el) { el.textContent = '已读 ' + lectureDone + ' / ' + lectureTotal + ' 讲'; });
      $$('[data-overall-bar]').forEach(function (el) { el.style.width = (lectureTotal ? lectureDone / lectureTotal * 100 : 0).toFixed(1) + '%'; });
    }

    function markDone(key) {
      if (!key) return;
      var done = store.getJSON('mpde.done', {});
      if (!done[key]) { done[key] = 1; store.set('mpde.done', JSON.stringify(done)); updateDoneUI(); }
    }

    function savePlace(p) {
      lastSave = performance.now();
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      store.set(posKey, String(Math.round(Math.max(0, y))));
      store.set('mpde.last', JSON.stringify({
        id: id, kind: kind, label: label, short: shortLabel, route: route,
        pct: Math.round(Math.max(0, Math.min(1, p)) * 100), at: Date.now()
      }));
    }

    function updateReading() {
      ticking = false;
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var y = window.pageYOffset || doc.scrollTop || 0;
      var p = max > 4 ? Math.min(1, Math.max(0, y / max)) : 0;
      if (progFill) progFill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      var pct = Math.round(p * 100);
      if (pctEl) pctEl.textContent = pct + '%';
      if (ring) ring.style.strokeDashoffset = (CIRC * (1 - p)).toFixed(1);
      if (noteEl) {
        var note = p < 0.02 ? '从第一节开始' : p < 0.35 ? '渐入佳境' : p < 0.7 ? '读到中段' : p < 0.97 ? '接近结尾' : '读完了';
        if (note !== lastNote) { noteEl.textContent = note; lastNote = note; }
      }
      var active = 0;
      for (var i = 0; i < sectionEls.length; i++) {
        if (sectionEls[i].getBoundingClientRect().top <= 150) active = i;
      }
      var target = tocLinks[active];
      if (target && target !== lastActive) {
        if (lastActive) lastActive.classList.remove('is-active');
        target.classList.add('is-active');
        lastActive = target;
        var nav = target.closest('.toc-nav');
        if (nav) {
          var tr = nav.getBoundingClientRect(), ar = target.getBoundingClientRect();
          if (ar.top < tr.top + 8 || ar.bottom > tr.bottom - 8) {
            nav.scrollTop += ar.top - tr.top - tr.height / 2 + ar.height / 2;
          }
        }
      }
      if (p >= 0.85) markDone(doneKey);
      if (performance.now() - lastSave > 650) savePlace(p);
    }

    function onScroll() {
      if (!ticking) { ticking = true; requestAnimationFrame(updateReading); }
    }

    var saveTimer = 0;
    function queueSave() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        if (document.visibilityState !== 'hidden') savePlace(lastP());
      }, 420);
    }

    window.addEventListener('scroll', function () { onScroll(); queueSave(); }, { passive: true });
    window.addEventListener('pagehide', function () { clearTimeout(saveTimer); savePlace(lastP()); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { clearTimeout(saveTimer); savePlace(lastP()); }
    });
    function lastP() {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var y = window.pageYOffset || 0;
      return max > 4 ? y / max : 0;
    }

    function openHashTarget() {
      if (!location.hash) return;
      var el;
      try { el = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { el = null; }
      if (!el) return;
      var d = el.tagName === 'DETAILS' ? el : el.closest('details');
      if (d) d.open = true;
    }
    window.addEventListener('hashchange', openHashTarget);

    // initial state
    updateDoneUI();
    openHashTarget();
    try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
    if (!location.hash) {
      var saved = parseInt(store.get(posKey, '0') || '0', 10);
      if (saved > 160) {
        var restore = function () {
          if (Math.abs((window.pageYOffset || 0) - saved) > 40) {
            window.scrollTo({ top: saved, left: 0, behavior: 'instant' });
          }
          updateReading();
        };
        setTimeout(restore, 0);
        window.addEventListener('load', function () { requestAnimationFrame(restore); }, { once: true });
      }
    }
    savePlace(lastP());
    updateReading();

    // clicking an appendix link: open its details so the table is visible after the jump
    $$('a[href^="#s"]').forEach(function (a) {
      a.addEventListener('click', function () {
        var id2 = a.getAttribute('href').slice(1);
        var el = document.getElementById(id2);
        if (el && el.tagName === 'DETAILS') el.open = true;
      });
    });
  }

  /* ---------------------------------------------------------------- lazy figures */
  function loadScriptOnce(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { s.remove(); reject(new Error('script failed: ' + src)); };
      document.head.appendChild(s);
    });
  }

  function initLabs() {
    var labs = $$('.lab[data-src]');
    if (!labs.length) return;
    var runtimeUrl = body.dataset.runtime;
    var runtimeP = null, figP = {};
    function getRuntime() {
      if (window.MPDE && window.MPDE.mount) return Promise.resolve();
      if (!runtimeP) runtimeP = loadScriptOnce(runtimeUrl);
      return runtimeP;
    }
    function getFig(src) {
      if (!figP[src]) figP[src] = loadScriptOnce(src);
      return figP[src];
    }
    function boot(lab) {
      if (lab.__booted) return;
      lab.__booted = 1;
      lab.classList.add('is-loading');
      getRuntime().then(function () { return getFig(lab.dataset.src); }).then(function () {
        if (window.MPDE && window.MPDE.mount) window.MPDE.mount(lab);
        else throw new Error('figure runtime missing');
      }).catch(function (err) {
        lab.classList.remove('is-loading');
        lab.classList.add('is-error');
        lab.__booted = 0;
        if (window.console && console.warn) console.warn('[mpde] lab failed to load:', err);
      });
    }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { io.unobserve(en.target); boot(en.target); }
        });
      }, { rootMargin: '900px 0px 0px 0px' });
      labs.forEach(function (lab) { io.observe(lab); });
    } else {
      labs.forEach(boot);
    }
  }

  /* ---------------------------------------------------------------- next-page prefetch */
  function initPrefetch() {
    var next = $('.pager-next');
    if (!next || !next.href) return;
    if (next.href.split('#')[0] === location.href.split('#')[0]) return;
    var c = navigator.connection;
    if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
    var run = function () {
      if (document.hidden) return;
      var l = document.createElement('link');
      l.rel = 'prefetch'; l.href = next.href;
      document.head.appendChild(l);
    };
    // Delay prefetch so it never competes with the current page's critical requests.
    setTimeout(function () {
      if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 1800 });
      else run();
    }, 900);
  }

  /* ---------------------------------------------------------------- home */
  function initHome() {
    var done = store.getJSON('mpde.done', {});
    var last = store.getJSON('mpde.last', null);
    var cta = $('#heroCta'), ctaLabel = $('[data-cta-label]', cta);
    if (last && last.route && cta && ctaLabel) {
      cta.href = last.route;
      ctaLabel.textContent = '继续阅读 ' + (last.short || last.id);
    }
    var lecturesDone = 0;
    $$('.lec-row').forEach(function (a) {
      var id = a.dataset.id;
      if (done[id]) { a.classList.add('is-done'); lecturesDone++; }
      if (last && last.kind === 'lecture' && last.id === id) a.classList.add('is-last');
    });
    $$('.prep-row').forEach(function (a) {
      var key = a.dataset.id;
      if (done[key]) a.classList.add('is-done');
      if (last && last.kind === 'prep' && last.route === key) a.classList.add('is-last');
    });
    var status = $('[data-map-status]');
    if (status && lecturesDone > 0) status.textContent = '已读 ' + lecturesDone + ' / ' + $$('.lec-row').length + ' 讲';
    var nav = $('#homeNav');
    if (nav) {
      var onS = function () { nav.classList.toggle('is-scrolled', (window.pageYOffset || 0) > 10); };
      window.addEventListener('scroll', onS, { passive: true });
      onS();
    }
  }

  /* ---------------------------------------------------------------- ask layer */
  /* The "问" capsule, anchored Q&A panel and conversation history live in ask.<hash>.js.
     It is fetched only on reading pages and only after the page is already usable. */
  function initAsk() {
    var src = body.dataset.ask;
    if (!src) return;
    loadScriptOnce(src).catch(function () {});
  }

  /* ---------------------------------------------------------------- boot */
  if (page === 'reading') { initReading(); initLabs(); initPrefetch(); initAsk(); }
  if (page === 'home') initHome();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    var regSW = function () {
      setTimeout(function () { navigator.serviceWorker.register(root + 'sw.js').catch(function () {}); }, 0);
    };
    if (document.readyState === 'complete') regSW();
    else window.addEventListener('load', regSW, { once: true });
  }
})();
