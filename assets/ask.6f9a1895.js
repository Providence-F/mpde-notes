/* 就地问 · 陪读对话
 *
 * 一条链路：读到卡住 → 点段左「?」→ 面板已锁定这一段 → 直接问 / 连续追问
 *            → 关掉；以后从左侧抽屉 › 对话 翻回。
 *
 * 设计约束：
 * 1. 不让用户选范围/进度/意图。锚点就是范围，问题文本决定要不要放大到整讲/整章。
 * 2. 面板常驻控件只有：面包屑、＋、×、输入框、发送（流式中变停止）。
 * 3. 会话是唯一的记录概念；没有「疑问清单」，没有浮动计数。
 * 4. 选区缓存、alive 令牌、流式只追加 DOM —— 这三条是踩过坑的，不能动。
 */
(function () {
  'use strict';

  var PK_SESS = 'mpde.sessions.v2';
  var PK_OLD = 'mpde.sessions.v1';
  var PK_MIG = 'mpde.sessions.migrated.v2';
  var PK_LIST = 'mpde.questions.v2';
  var PK_LIST_MIG = 'mpde.questions.migrated.v2';
  var MAX_SESS = 30, MAX_TURNS = 12, MAX_ANS = 2500;
  var CLIENT_TIMEOUT = 70000;

  var online = false, canAns = false, model = '', busy = false, abort = null;
  var sessions = [], cur = null, card = null, scrimEl = null;
  var blocks = [], capsuleEl = null, picking = false, clickTimer = 0;
  var pvRaf = 0, pvText = '';
  var lastPick = null, mjReady = null;

  var SCOPE_LABEL = { section: '本段', lecture: '本讲', chapter: '整章' };

  /* 页面随 HTML 一起下发的元数据（见 build_web.py 的 ask-meta）：
     本页 id/类型、所属章与同章各讲、先修清单、全部页索引、按需 MathJax 路径。 */
  var META = {};
  try {
    var metaEl = document.getElementById('ask-meta');
    if (metaEl) META = JSON.parse(metaEl.textContent || '{}') || {};
  } catch (e) { META = {}; }

  function pageKind() {
    return META.kind || (document.body && document.body.dataset && document.body.dataset.kind) || 'lecture';
  }
  function siteUrl(rel) {
    var root = document.documentElement.getAttribute('data-root') || './';
    try { return new URL(rel, new URL(root, location.href)).href; } catch (e) { return rel; }
  }

  /* ------------------------------------------------------------------ 样式 */
  /* 旧设计令牌 → 新站点令牌。只在本脚本注入后生效；新站点里没有这些名字，不会串味。 */
  var css = ''
    + ':root{'
    + '--surface:var(--sheet);--surface-2:var(--sheet-2);--line-strong:var(--line-2);'
    + '--dim:var(--faint);--accent-border:var(--accent-line);--focus:var(--accent);'
    + '--danger:#B23A2B;--danger-border:rgba(178,58,43,.35);'
    + '--warn:var(--amber);--warn-border:var(--amber-line);'
    + '--sh-card:var(--shadow-1);--sh-panel:var(--shadow-2);--sh-sheet:var(--shadow-2);'
    + '--scrim:rgba(10,17,24,.58);'
    + '--e1:.16s var(--ease);--e2:.26s var(--ease);'
    + '--r-sm:6px;--r-md:8px;--r-lg:16px;'
    + '--fs-ui:13.5px;--lh-ui:1.7}'
    + 'html[data-theme="dark"]{--danger:#E58E78;--danger-border:rgba(229,142,120,.4)}'

    /* 唯一的可见入口：右下角一个小胶囊，不动、不闪、不抢眼 */
    + '.qk-capsule{position:fixed;right:20px;bottom:20px;z-index:95;height:38px;padding:0 16px;'
    + 'border-radius:19px;border:1px solid var(--line-strong);background:var(--surface);box-shadow:var(--sh-card);'
    + 'color:var(--ink-2);font:13px/1 var(--font-ui);font-weight:500;cursor:pointer;'
    + 'display:flex;align-items:center;gap:7px;'
    + 'transition:color var(--e1),border-color var(--e1),background var(--e1)}'
    + '.qk-capsule:hover{color:var(--accent);border-color:var(--accent-border);background:var(--accent-soft)}'
    + '.qk-capsule:focus-visible{outline:2px solid var(--focus);outline-offset:2px}'
    + 'body.qk-open .qk-capsule{display:none}'
    + '@media (max-width:1279px){.qk-capsule{height:44px;right:16px;'
    + 'bottom:calc(16px + env(safe-area-inset-bottom, 0px))}}'

    /* 选段模式：正文和公式一律不做任何 hover 变化。
       反馈只放在面板里（将引用：……），阅读面保持完全静止。 */
    + '.qk-ph-pv{margin-top:10px;font-size:12px;line-height:1.7;color:var(--muted);'
    + 'border-left:2px solid var(--line-strong);padding-left:9px;max-height:3.4em;overflow:hidden}'
    + '.qk-ph-pv:empty{display:none}'

    /* 待选态：先选一处，再写问题 */
    + '.qk-panel:focus{outline:none}'
    + '.qk-pickhint{display:none;padding:30px 18px 18px}'
    + 'body.qk-pending .qk-pickhint{display:block;margin:auto 0}'
    + 'body.qk-pending .qk-thread{display:none!important}'
    + 'body.qk-pending .qk-panel{border-color:var(--accent-border)}'
    + 'body.qk-pending .qk-new{display:none}'
    + 'body.qk-pending .qk-crumb{pointer-events:none;color:var(--muted)}'
    + 'body.qk-pending .qk-compose{display:none}'
    + '.qk-ph-t{font-size:14px;color:var(--ink);margin-bottom:6px}'
    + '.qk-ph-s{font-size:12.5px;color:var(--muted);line-height:1.8}'
    + '.qk-ph-esc{font-size:11.5px;color:var(--dim);margin-top:8px}'
    + '.qk-repick{margin:-6px 0 16px;background:none;border:0;padding:0;color:var(--dim);'
    + 'font:11.5px/1.6 var(--font-ui);cursor:pointer}'
    + '.qk-repick:hover{color:var(--accent)}'

    + '.qk-panel{position:fixed;right:20px;top:64px;bottom:20px;width:400px;max-width:calc(100vw - 24px);'
    + 'z-index:120;display:flex;flex-direction:column;overflow:hidden;background:var(--surface);'
    + 'border:1px solid var(--line);border-radius:var(--r-lg);box-shadow:var(--sh-panel);'
    + 'color:var(--ink-2);font-family:var(--font-ui);font-size:var(--fs-ui);line-height:var(--lh-ui)}'
    + '.qk-scrim{display:none}'
    + '.qk-head{display:flex;align-items:center;gap:2px;height:46px;padding:0 8px 0 16px;'
    + 'border-bottom:1px solid var(--line);flex:0 0 auto}'
    + '.qk-crumb{flex:1;min-width:0;text-align:left;background:none;border:0;padding:0;'
    + 'font:11.5px/1.5 var(--font-ui);color:var(--muted);cursor:pointer;white-space:nowrap;'
    + 'overflow:hidden;text-overflow:ellipsis}'
    + '.qk-crumb:hover{color:var(--accent)}'
    + '.qk-ico{width:30px;height:30px;flex:none;display:grid;place-items:center;background:none;border:0;'
    + 'border-radius:var(--r-sm);color:var(--dim);cursor:pointer;font:16px/1 var(--font-ui);padding:0}'
    + '.qk-ico:hover{color:var(--ink);background:var(--surface)}'
    + '.qk-x{font-size:18px}'

    + '.qk-thread{flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px 16px 6px}'
    + '.qk-anchor{border-left:2px solid var(--line-strong);padding:1px 0 1px 10px;margin:0 0 16px;'
    + 'font-size:12.5px;line-height:1.75;color:var(--muted);max-height:3.5em;overflow:hidden;cursor:pointer}'
    + '.qk-anchor.open{max-height:none}'
    + '.qk-anchor:empty{display:none}'

    + '.qk-turn{margin:0 0 14px}'
    + '.qk-turn.u{display:flex;justify-content:flex-end}'
    + '.qk-turn.u .txt{max-width:86%;background:var(--accent-soft);border:1px solid var(--accent-border);'
    + 'border-radius:10px 10px 2px 10px;padding:8px 12px;color:var(--ink);white-space:pre-wrap;'
    + 'font-size:13.5px;line-height:1.7;overflow-wrap:anywhere}'
    + '.qk-turn.a{margin-bottom:30px}'
    + '.qk-turn.a .body{color:var(--ink-2);white-space:pre-wrap;font-size:14.5px;line-height:1.9;overflow-wrap:anywhere}'
    + '.qk-turn.a .body.live::after{content:"";display:inline-block;width:1px;height:.95em;margin-left:2px;'
    + 'background:var(--accent);vertical-align:-2px;animation:qkCaret 1s steps(1) infinite}'
    + '@keyframes qkCaret{50%{opacity:0}}'
    + '.qk-turn.a .body mjx-container{color:var(--ink) !important}'
    + '.qk-turn.a .body mjx-container[display="true"]{margin:.55em 0 !important;max-width:100%;overflow-x:auto;overflow-y:hidden}'

    + '.qk-note{display:flex;gap:6px;align-items:center;font-size:11.5px;color:var(--dim);'
    + 'margin:-6px 0 14px;padding:5px 9px;background:var(--surface-2);border-radius:var(--r-sm)}'
    + '.qk-note b{color:var(--muted);font-weight:600}'

    + '.qk-empty{padding:20px 2px 8px;color:var(--dim);font-size:12.5px;line-height:1.9}'
    + '.qk-empty b{display:block;color:var(--ink-2);font-size:13px;font-weight:600;margin-bottom:4px}'

    + '.qk-err{color:var(--danger);font-size:13px;line-height:1.7}'
    + '.qk-err .msg{color:var(--muted);font-size:11.5px;margin-top:2px;word-break:break-word}'
    + '.qk-retry{margin-top:6px;background:none;border:0;padding:0;color:var(--accent);'
    + 'font:12px/1 var(--font-ui);cursor:pointer}'
    + '.qk-retry:hover{text-decoration:underline}'

    + '.qk-compose{flex:0 0 auto;border-top:1px solid var(--line);padding:10px 12px 12px}'
    + '.qk-status{display:none;font-size:11.5px;color:var(--warn);line-height:1.6;margin:0 2px 8px}'
    + '.qk-status.on{display:block}'
    + '.qk-row{display:flex;gap:8px;align-items:flex-end}'
    + '.qk-input{flex:1;min-height:38px;max-height:132px;resize:none;overflow-y:auto;box-sizing:border-box;'
    + 'background:var(--surface);color:var(--ink);border:1px solid var(--line-strong);border-radius:var(--r-md);'
    + 'padding:8px 10px;font:13.5px/1.6 var(--font-ui);outline:none;transition:border-color var(--e1),box-shadow var(--e1)}'
    + '.qk-input::placeholder{color:var(--dim)}'
    + '.qk-input:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}'
    + '.qk-input:focus-visible{outline:none}'
    + '.qk-send{flex:none;height:34px;min-width:34px;padding:0 8px;display:grid;place-items:center;'
    + 'border:1px solid var(--line-strong);background:var(--surface);color:var(--ink-2);'
    + 'border-radius:var(--r-md);font:13px/1 var(--font-ui);cursor:pointer;'
    + 'transition:color var(--e1),border-color var(--e1),background var(--e1)}'
    + '.qk-send:hover{border-color:var(--accent);color:var(--accent)}'
    + '.qk-send.ready{background:var(--accent-soft);border-color:var(--accent-border);color:var(--accent)}'
    + '.qk-send.stop{color:var(--danger);border-color:var(--danger-border)}'
    + '.qk-send.offline{width:auto;padding:0 10px;font-size:12px;color:var(--warn);border-color:var(--warn-border)}'

    /* 三栏阅读台：桌面端让出右侧 440px 给面板（右栏目录被面板盖住，淡出），
       <1280px 改成底部抽屉。 */
    + '@media (min-width:1280px){'
    + 'body.qk-open .shell{padding-right:440px;transition:padding var(--e2)}'
    + 'body.qk-open .toc{opacity:0;pointer-events:none;transition:opacity var(--e2)}'
    + '}'
    + '@media (max-width:1279px){'
    + '.qk-scrim{display:block;position:fixed;inset:0;z-index:119;background:var(--scrim)}'
    + '.qk-panel{left:0;right:0;top:auto;bottom:0;width:auto;max-width:none;'
    + 'height:min(78vh,640px);height:min(78dvh,640px);border-radius:16px 16px 0 0;box-shadow:var(--sh-sheet);'
    + 'transition:height var(--e2)}'
    + '.qk-panel::before{content:"";position:absolute;top:8px;left:50%;transform:translateX(-50%);'
    + 'width:36px;height:4px;border-radius:2px;background:var(--line-strong)}'
    + '.qk-turn.a .body{font-size:15px;line-height:1.88}'
    + '.qk-head{height:44px;padding-top:6px}'
    + '.qk-ph-esc{display:none}'
    + 'body.qk-pending .qk-panel{height:156px}'
    + 'body.qk-pending .qk-pickhint{margin:0;padding:18px 18px 0}'
    + 'body.qk-pending .qk-scrim{background:transparent;pointer-events:none}'
    + '}'

    /* 抽屉里的「对话」页 */
    + '.sp-chat{font-family:var(--font-ui)}'
    + '.chat-day{font-size:11px;letter-spacing:.14em;color:var(--dim);margin:14px 0 4px}'
    + '.chat-day:first-child{margin-top:0}'
    + '.chat-item{position:relative;padding:9px 28px 9px 10px;border-radius:var(--r-sm);cursor:pointer;'
    + 'transition:background var(--e1)}'
    + '.chat-item:hover,.chat-item:focus-visible{background:var(--surface);outline:none}'
    + '.chat-title{font-size:13px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.chat-meta{font-size:11.5px;color:var(--dim);margin-top:2px}'
    + '.chat-del{position:absolute;right:2px;top:50%;transform:translateY(-50%);width:24px;height:24px;'
    + 'display:grid;place-items:center;background:none;border:0;border-radius:var(--r-sm);'
    + 'color:var(--dim);font:14px/1 var(--font-ui);cursor:pointer;opacity:0;transition:opacity var(--e1),color var(--e1)}'
    + '.chat-item:hover .chat-del,.chat-item:focus-within .chat-del{opacity:1}'
    + '.chat-del:hover{color:var(--danger);background:var(--surface-2)}'
    + '.chat-confirm{display:flex;align-items:center;gap:8px;padding:9px 10px;font-size:12px;color:var(--muted);'
    + 'background:var(--surface);border-radius:var(--r-sm)}'
    + '.chat-confirm span{flex:1;min-width:0}'
    + '.chat-confirm button{background:none;border:0;padding:0;font:12px/1 var(--font-ui);cursor:pointer}'
    + '.chat-yes{color:var(--danger)}'
    + '.chat-no{color:var(--dim)}'
    + '.chat-yes:hover,.chat-no:hover{text-decoration:underline}'
    + '.chat-empty{padding:18px 2px;color:var(--dim);font-size:12.5px;line-height:1.9}'
    + '.chat-empty b{display:block;color:var(--ink-2);font-size:13px;font-weight:600;margin-bottom:4px}'
    + '.chat-foot{margin-top:18px;padding-top:12px;border-top:1px solid var(--line);'
    + 'display:flex;align-items:center;gap:14px;font-size:11.5px;color:var(--dim)}'
    + '.chat-link{background:none;border:0;padding:0;font:11.5px/1 var(--font-ui);color:var(--muted);cursor:pointer}'
    + '.chat-link:hover{color:var(--accent)}'
    + '.chat-link.danger:hover{color:var(--danger)}'
    + '.chat-old{display:flex;align-items:baseline;gap:10px;margin-top:10px;font-size:11.5px;color:var(--dim);line-height:1.6}'
    + '.chat-old span{flex:1;min-width:0}'

    /* 「对话记录」面板：与问 AI 面板同壳，列表沿用 chat-* */
    + '.qk-history .qk-crumb{cursor:default;color:var(--ink);font-size:13px;font-weight:600;flex:1}'
    + '.qk-history .qk-crumb:hover{color:var(--ink)}'
    + '.qk-history .chat-box{padding:12px 14px 18px}'
    + '.qk-history .chat-del{opacity:.45}'
    + '.qk-history .chat-item:hover .chat-del,.qk-history .chat-item:focus-within .chat-del{opacity:1}'
    + '.qk-history .chat-empty span{display:block}'
    + '.qk-toast{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:130;'
    + 'background:var(--surface);border:1px solid var(--line-strong);color:var(--ink-2);border-radius:18px;'
    + 'padding:8px 16px;font:12.5px/1.4 var(--font-ui);opacity:0;transition:opacity var(--e2);pointer-events:none;white-space:nowrap}'
    + '.qk-toast.on{opacity:1}';

  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  /* ------------------------------------------------------------------ 小工具 */
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt !== undefined) e.textContent = txt;
    return e;
  }
  var toastEl = null, toastTimer = 0;
  function toast(t) {
    if (window.mpdeToast) { window.mpdeToast(t); return; }
    if (!toastEl) { toastEl = el('div', 'qk-toast'); document.body.appendChild(toastEl); }
    toastEl.textContent = t;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
  }
  function mainEl() { return document.querySelector('article.lecture') || document.querySelector('.lecture-body'); }
  function lectureId() {
    if (pageKind() === 'lecture') return META.id || (document.body && document.body.dataset.id) || '';
    if (pageKind() === 'prep') return META.short || '';
    return '';
  }
  /* 为什么用 META 而不是 document.title：新站点标题格式是「1.1 · 引入与基本概念 · 数学物理方程」，
     预备篇是「预备 · 偏导数 · 数学物理方程」；body[data-id]/ask-meta 是构建期写死的，可靠。 */
  function chapterInfo(lec) {
    var ch = META.chapter || {};
    return { no: ch.no || '', title: ch.title || '', sections: ch.lectures || [] };
  }
  function lectureHref(id) {
    if (!id) return '';
    var lists = [(META.chapter && META.chapter.lectures) || [], META.index || []];
    for (var k = 0; k < lists.length; k++) {
      for (var j = 0; j < lists[k].length; j++) {
        var it = lists[k][j];
        if (it && (it.id === id || it.short === id)) return it.href || '';
      }
    }
    return '';
  }

  /* ------------------------------------------------------------------ 段落锚点 */
  /* 新站点的块：段落、行间公式、交互图、列表、表格、折叠块、推导（整块/路线/每一步）。
     行内公式是 <svg class="m-i" data-tex="…">，行间公式是 <div class="math-block" data-tex="…">。 */
  var BLOCK = 'p,blockquote,figure.lab,table,details,ul,ol,.math-block,.derive,.derive-setup,.derive-steps>li';

  /* 可提问的块：只做清单，不往正文里塞任何按钮。 */
  function buildBlocks() {
    var main = mainEl();
    if (!main) return;
    blocks = Array.prototype.slice.call(main.querySelectorAll(BLOCK)).filter(function (b) {
      if (b.closest('figure.lab') && !b.matches('figure.lab')) return false;
      if (b.closest('.pager, .page-foot, .lec-meta')) return false;
      if (b.matches('.math-block')) return ((b.getAttribute('data-tex') || '').trim().length >= 2);
      var t = (b.innerText || '').trim();
      if (b.matches('.derive, .derive-setup, .derive-steps>li')) return t.length >= 18;
      if (t.length >= 24) return true;
      return t.length >= 6 && !!b.querySelector('svg.m-i, .math-block');
    });
    blocks.forEach(function (b, i) { if (!b.id) b.id = 'qk-b' + i; });
  }

  /* ------------------------------------------------------------------ 选段模式 */
  function enterPick() {
    if (picking) return;
    picking = true;
    document.body.classList.add('qk-pick');
    document.addEventListener('click', onPickClick, true);
    document.addEventListener('mouseover', onPickHover, true);
  }

  function exitPick() {
    if (!picking) return;
    picking = false;
    document.body.classList.remove('qk-pick');
    document.removeEventListener('click', onPickClick, true);
    document.removeEventListener('mouseover', onPickHover, true);
    if (pvRaf) { cancelAnimationFrame(pvRaf); pvRaf = 0; }
    setPreview('');
  }

  /* 悬停时不动正文，只在面板里预览将被引用的那一句。 */
  function setPreview(txt) {
    if (txt === pvText) return;
    pvText = txt;
    var box = card && card.querySelector('.qk-ph-pv');
    if (box) box.textContent = txt ? '将引用：' + txt : '';
  }

  function onPickHover(e) {
    if (!picking) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var x = e.clientX, y = e.clientY;
    if (pvRaf) return;
    pvRaf = requestAnimationFrame(function () {
      pvRaf = 0;
      var main = mainEl();
      if (!main || !main.contains(t)) { setPreview(''); return; }
      var picked = resolvePick(t, x, y);
      if (!picked) { setPreview(''); return; }
      var q = String(picked.target.text || picked.target.tex || '').replace(/\s+/g, ' ').trim();
      setPreview(q.length > 90 ? q.slice(0, 90) + '…' : q);
    });
  }

  function onPickClick(e) {
    if (!picking) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.qk-panel,.qk-scrim,.qk-toast,.palette')) return;
    var main = mainEl();
    if (!main || !main.contains(t)) return;

    // 拖动选区不是「点一处」：优先用选中的文字。
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed && String(sel).trim()) {
      var sp = readSelection();
      if (sp) {
        e.preventDefault();
        applyPick(sp._block, { kind: sp.kind, text: sp.text, tex: sp.tex });
        return;
      }
    }

    e.preventDefault();
    e.stopPropagation();
    var picked = resolvePick(t, e.clientX, e.clientY);
    if (picked) applyPick(picked.block, picked.target);
  }

  function resolvePick(node, x, y) {
    var tex = node.closest ? node.closest('.math-block, svg.m-i') : null;
    if (tex) {
      var tb = tex.matches('.math-block') ? tex : tex.closest(BLOCK);
      if (tb) return { block: tb, target: targetOfMath(tex) };
    }
    var fig = node.closest ? node.closest('figure.lab') : null;
    if (fig) return { block: fig, target: targetOf(fig) };
    var block = node.closest ? node.closest(BLOCK) : null;
    if (!block) return null;
    var tag = (block.tagName || '').toUpperCase();
    if (tag === 'UL' || tag === 'OL' || tag === 'TABLE' || tag === 'DETAILS') {
      return { block: block, target: targetOf(block) };
    }
    var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (r && r.startContainer && r.startContainer.nodeType === 3 && block.contains(r.startContainer)) {
      var s = sentenceAt(block, r.startContainer, r.startOffset);
      if (s) return { block: block, target: { kind: 'sentence', text: s, tex: null } };
    }
    return { block: block, target: targetOf(block) };
  }

  /* 把一个块摊成线性文本：公式当作 $tex$ 原子，避免被 MathJax 切碎。 */
  function blockSegments(block) {
    var segs = [], full = '';
    (function walk(node) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var c = node.childNodes[i];
        if (c.nodeType === 3) {
          var v = c.nodeValue || '';
          if (!v) continue;
          segs.push({ node: c, start: full.length, text: v });
          full += v;
        } else if (c.nodeType === 1) {
          var tag = (c.tagName || '').toUpperCase();
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag.indexOf('MJX') === 0) continue;
          if (c.classList && (c.classList.contains('math-block') || (tag === 'SVG' && c.classList.contains('m-i')))) {
            var tx = ' $' + (c.getAttribute('data-tex') || '') + '$ ';
            segs.push({ node: c, start: full.length, text: tx });
            full += tx;
            continue;
          }
          if (tag === 'SVG' || tag === 'BUTTON' || (c.classList && (c.classList.contains('sec-anchor') || c.classList.contains('lab-tools')))) continue;
          walk(c);
        }
      }
    })(block);
    return { segs: segs, full: full };
  }

  /* 取点击处所在的那一句；切不出完整句就返回 null，交给整段兜底。 */
  function sentenceAt(block, node, offset) {
    var m = blockSegments(block);
    if (!m.full) return null;
    var pos = -1;
    for (var i = 0; i < m.segs.length; i++) {
      var s = m.segs[i];
      if (s.node === node) { pos = s.start + Math.min(offset, s.text.length); break; }
      if (s.node.nodeType === 1 && s.node.contains && s.node.contains(node)) { pos = s.start; break; }
    }
    if (pos < 0) return null;

    var text = m.full, start = 0, end = text.length, mm, before = null, after = null;
    var re = /[。！？；!?;\n]/g;
    while ((mm = re.exec(text)) !== null) {
      if (mm.index < pos) before = mm.index + 1;
      else { after = mm.index; break; }
    }
    if (before !== null) start = before;
    if (after !== null) end = after;
    var out = text.slice(start, end).replace(/\s+/g, ' ').trim();
    if (out.length < 6) return null;
    return out;
  }

  function applyPick(block, target) {
    if (!cur || !block || !target) return;
    var anchor = buildAnchor(block, target);
    var found = findSession(anchor);
    exitPick();
    if (found) { openSession(found); return; }   // 命中旧会话，直接接上
    cur.anchor = anchor;
    cur.progress = lectureId();
    paintSession();
    var input = card && card.querySelector('.qk-input');
    if (input) setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
  }

  /* 把克隆里的公式换成 $tex$，去掉按钮/图标/锚点等噪音，得到干净的线性文本。 */
  function cleanClone(clone) {
    Array.prototype.forEach.call(clone.querySelectorAll('.math-block'), function (x) {
      var tex = x.getAttribute('data-tex') || '';
      x.parentNode.replaceChild(document.createTextNode(' $$' + tex + '$$ '), x);
    });
    Array.prototype.forEach.call(clone.querySelectorAll('svg.m-i'), function (x) {
      var tex = x.getAttribute('data-tex') || '';
      x.parentNode.replaceChild(document.createTextNode(tex ? ' $' + tex + '$ ' : ' '), x);
    });
    Array.prototype.forEach.call(clone.querySelectorAll('.sec-num, .sub-num, .lec-num'), function (n) {
      n.textContent = n.textContent + ' ';
    });
    Array.prototype.forEach.call(clone.querySelectorAll('.lab-tools, .lab-stage, .lab-veil, .lab-tag, .sec-anchor, button, svg, script, style'), function (x) {
      if (x.parentNode) x.parentNode.removeChild(x);
    });
    return clone;
  }

  function targetOfMath(el) {
    return { kind: 'formula', text: '', tex: (el.getAttribute('data-tex') || '').trim() || null };
  }

  function targetOf(b) {
    if (b.matches('figure.lab')) {
      var t = b.querySelector('.lab-title');
      var c = b.querySelector('figcaption');
      return { kind: 'figure', text: ((t ? t.textContent : '') + '。' + (c ? c.textContent : '')).trim(), tex: null };
    }
    if (b.matches('.math-block')) return targetOfMath(b);
    var clone = cleanClone(b.cloneNode(true));
    var text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    return { kind: text.length > 90 ? 'paragraph' : 'sentence', text: text, tex: null };
  }

  /* 选区解析：用户去输入框打字会清空 selection，所以监听 selectionchange 时先记下。 */
  function readSelection() {
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    var main = mainEl();
    if (!main) return null;
    var node = sel.anchorNode;
    if (!node) return null;
    node = node.nodeType === 1 ? node : node.parentElement;
    if (!node || !main.contains(node)) return null;

    var texNode = node.closest ? node.closest('.math-block, svg.m-i') : null;
    var text = String(sel).replace(/\s+/g, ' ').trim();
    if (!texNode && text.length < 2) return null;
    var block = texNode
      ? (texNode.matches('.math-block') ? texNode : texNode.closest(BLOCK))
      : (node.closest ? node.closest(BLOCK) : null);
    if (!block) return null;
    if (texNode) {
      return { kind: 'formula', text: '', tex: texNode.getAttribute('data-tex') || null, _block: block };
    }
    return {
      kind: text.length > 90 ? 'paragraph' : 'sentence',
      text: text, tex: null, _block: block
    };
  }

  function captureSelection() {
    var pick = readSelection();
    if (pick) lastPick = pick;
  }

  function takeSelection() {
    var pick = lastPick;
    lastPick = null;
    return pick;
  }

  /* ------------------------------------------------------------------ 上下文 */
  function headingText(h) {
    var c = h.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('.sec-anchor'), function (a) { a.parentNode.removeChild(a); });
    Array.prototype.forEach.call(c.querySelectorAll('.sec-num, .sub-num, .lec-num'), function (n) { n.textContent = n.textContent + ' '; });
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function sectionPath(node) {
    var e = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!e) e = document.querySelector('h2.sec-head');
    var hs = Array.prototype.slice.call(document.querySelectorAll('.lecture-body .sec-head, .lecture-body .subhead'));
    var parts = [];
    hs.forEach(function (h) {
      if (e && (h.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        var lvl = h.matches('.sec-head') ? 2 : 3;
        parts = parts.filter(function (p) { return p.lvl < lvl; });
        parts.push({ lvl: lvl, t: headingText(h) });
      }
    });
    return parts.map(function (p) { return p.t; });
  }

  function plainOf(node) {
    if (!node) return '';
    return (cleanClone(node.cloneNode(true)).textContent || '').replace(/\s+/g, ' ').trim();
  }

  function blockText(b) {
    if (!b) return '';
    var tg = targetOf(b);
    return String(tg.tex || tg.text || '').replace(/\s+/g, ' ').trim();
  }

  function nearby(node, dir, n) {
    var out = [];
    var i = blocks.indexOf(node);
    if (i >= 0) {
      var j = i + dir;
      while (j >= 0 && j < blocks.length && out.length < n) {
        var b = blocks[j];
        if (b !== node && !b.matches('figure.lab') && !b.contains(node)) {
          var t = blockText(b);
          if (t.length > 12) out.push(t.slice(0, 320));
        }
        j += dir;
      }
    } else {
      var curNode = node;
      while (curNode && out.length < n) {
        curNode = dir < 0 ? curNode.previousElementSibling : curNode.nextElementSibling;
        if (!curNode) break;
        var t2 = plainOf(curNode);
        if (t2.length > 12) out.push(t2.slice(0, 320));
      }
    }
    return dir < 0 ? out.reverse() : out;
  }

  function figInfo(fig) {
    return { title: (fig.querySelector('.lab-title') || {}).textContent || '',
             caption: (fig.querySelector('figcaption') || {}).textContent || '' };
  }

  function figureNear(node) {
    if (!node) return null;
    var i = blocks.indexOf(node);
    if (i >= 0) {
      var d, b;
      for (d = 1; d <= 3; d++) {
        b = blocks[i - d];
        if (b && b.matches('figure.lab')) return figInfo(b);
      }
      for (d = 1; d <= 2; d++) {
        b = blocks[i + d];
        if (b && b.matches('figure.lab')) return figInfo(b);
      }
      return null;
    }
    var c = node, k;
    for (k = 0; k < 3 && c; k++) {
      c = c.previousElementSibling;
      if (c && c.matches && c.matches('figure.lab')) return figInfo(c);
    }
    c = node;
    for (k = 0; k < 2 && c; k++) {
      c = c.nextElementSibling;
      if (c && c.matches && c.matches('figure.lab')) return figInfo(c);
    }
    return null;
  }

  function chapterText(lec, cb) {
    var list = (META.chapter && META.chapter.lectures) || [];
    var urls = list.filter(function (s) { return s && s.href; });
    if (!urls.length) { cb('（本章正文尚未完成，请只依据已学和未学的范围回答。）', true); return; }
    if (!/^https?:$/.test(location.protocol)) {
      cb('（离线打开时无法读取其他讲正文，请从本地服务打开以使用整章提问。）', true); return;
    }
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      cb('（读取本章正文超时，请只依据已学范围回答。）', true);
    }, 8000);
    Promise.all(urls.map(function (s) {
      return fetch(siteUrl(s.href)).then(function (r) { return r.text(); }).then(function (html) {
        var d = new DOMParser().parseFromString(html, 'text/html');
        var h1 = d.querySelector('h1.lec-title');
        var body = plainOf(d.querySelector('.lecture-body') || d.body).slice(0, 2500);
        var title = h1 ? headingText(h1) : (s.title || '');
        return title + '：' + body;
      }).catch(function () { return ''; });
    })).then(function (parts) {
      if (done) return;
      done = true; clearTimeout(timer);
      var joined = parts.join('\n\n');
      cb(joined.slice(0, 5000), joined.length > 5000);
    });
  }

  /* ------------------------------------------------------------------ 会话 */
  function newId() { return 's_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6); }
  function turnCount(s) {
    return (s.turns || []).filter(function (t) { return t.role === 'user'; }).length;
  }
  function anchorTitle(a) {
    if (!a) return '';
    var q = (a.quoteText || a.quote || '').replace(/\s+/g, ' ').trim();
    return q.slice(0, 26);
  }

  function buildAnchor(block, target) {
    var lec = lectureId();
    var sc = block ? sectionPath(block) : [];
    return {
      lec: lec,
      chapter: chapterInfo(lec).no,
      path: sc,
      blockId: block ? (block.id || '') : '',
      kind: target ? target.kind : 'sentence',
      quote: target ? String(target.tex || '').slice(0, 400) : '',
      quoteText: target ? String(target.text || '').slice(0, 240) : '',
      before: block ? nearby(block, -1, 2) : [],
      after: block ? nearby(block, 1, 1) : [],
      figure: block ? figureNear(block) : null,
      contextText: '',
      truncated: false
    };
  }

  function makeSession(anchor) {
    return {
      v: 2, id: newId(), title: '', ts: { created: Date.now(), updated: Date.now() },
      progress: anchor.lec || '', anchor: anchor, turns: []
    };
  }

  function migrateV1(arr) {
    return (arr || []).map(function (s) {
      var sc = s.scope || {};
      var tg = sc.target || {};
      return {
        v: 2, id: s.id || newId(), title: s.title || '',
        ts: { created: s.createdTs || s.updatedTs || Date.now(), updated: s.updatedTs || Date.now() },
        progress: s.progress || sc.lecture || '',
        anchor: {
          lec: sc.lecture || '', chapter: sc.chapter || '',
          path: sc.section || [], blockId: sc.anchorId || '',
          kind: tg.kind || 'sentence',
          quote: String(tg.tex || '').slice(0, 400),
          quoteText: String(tg.text || '').slice(0, 240),
          before: sc.before || [], after: sc.after || [], figure: sc.figure || null,
          contextText: sc.contextText || '', truncated: !!sc.contextTruncated
        },
        turns: (s.turns || []).map(function (t) {
          if (t.role === 'user') {
            return { role: 'user', q: t.question || '', ts: t.ts || 0, anchorOverride: null };
          }
          return { role: 'ai', a: t.answer || '', ts: t.ts || 0, meta: t.meta || {} };
        })
      };
    });
  }

  function loadSessions() {
    var list = [];
    try {
      var raw = JSON.parse(localStorage.getItem(PK_SESS) || '[]');
      if (Array.isArray(raw)) list = raw;
    } catch (e) { list = []; }
    try {
      if (localStorage.getItem(PK_MIG) !== '1') {
        var v1 = JSON.parse(localStorage.getItem(PK_OLD) || '[]');
        if (!list.length && Array.isArray(v1) && v1.length) {
          list = migrateV1(v1);
          localStorage.setItem(PK_SESS, JSON.stringify(list));
          localStorage.setItem(PK_MIG, '1');
        } else if (list.length) {
          localStorage.setItem(PK_MIG, '1');
        }
      }
    } catch (e2) {}
    return list.filter(function (s) { return s && s.id && s.anchor; });
  }

  function syncCount() {
    window.mpdeChatCount = sessions.length;
    if (window.mpdeDrawer && window.mpdeDrawer.setChatCount) {
      window.mpdeDrawer.setChatCount(sessions.length);
    }
    var badges = document.querySelectorAll('[data-ask-count]');
    for (var i = 0; i < badges.length; i++) {
      var b = badges[i], n = sessions.length;
      b.textContent = n > 99 ? '99+' : String(n);
      if (n) b.removeAttribute('hidden'); else b.setAttribute('hidden', '');
    }
  }

  function saveSessions(list) {
    var sorted = list.filter(function (s) { return s && s.id; })
      .sort(function (a, b) { return (b.ts.updated || 0) - (a.ts.updated || 0); })
      .slice(0, MAX_SESS);
    try {
      localStorage.setItem(PK_SESS, JSON.stringify(sorted));
      sessions = sorted;
      syncCount();
      return true;
    } catch (e) {
      while (sorted.length > 1) {
        sorted.pop();
        try {
          localStorage.setItem(PK_SESS, JSON.stringify(sorted));
          sessions = sorted;
          syncCount();
          toast('存储已满，已清理最早的对话');
          return true;
        } catch (e2) {}
      }
      toast('存储已满，请先清理对话');
      return false;
    }
  }

  function persist(which) {
    var s = which || cur;
    if (!s) return;
    if (!s.anchor) return;          // 草稿（还没选段）永远不落盘
    var i = sessions.findIndex(function (x) { return x.id === s.id; });
    if (turnCount(s) === 0) {
      // 空会话不落盘；如果之前落过盘（例如重试把最后一对删掉了），就顺手清掉
      if (i >= 0) {
        sessions.splice(i, 1);
        saveSessions(sessions);
      }
      return;
    }
    if (i < 0) sessions.unshift(s);
    else sessions[i] = s;
    saveSessions(sessions);
  }

  function trimTurns(s) {
    while (s.turns.length > MAX_TURNS * 2) s.turns.splice(0, 2);
    s.turns.forEach(function (t) {
      if (t.role === 'ai' && t.a && t.a.length > MAX_ANS) {
        t.a = t.a.slice(0, MAX_ANS) + '\n（已截断）';
      }
    });
  }

  function findSession(anchor) {
    if (!anchor) return null;
    var hit = sessions.filter(function (s) {
      return s.anchor && s.anchor.lec === anchor.lec &&
        s.anchor.blockId === anchor.blockId &&
        (s.anchor.quoteText || '') === (anchor.quoteText || '') &&
        turnCount(s) > 0;
    });
    hit.sort(function (a, b) { return (b.ts.updated || 0) - (a.ts.updated || 0); });
    return hit[0] || null;
  }

  /* ------------------------------------------------------------------ 面板 */
  function openByTarget(target, block) {
    if (!target) return;
    var anchor = buildAnchor(block, target);
    var found = findSession(anchor);
    if (found) { openSession(found); return; }
    openSession(makeSession(anchor));
  }

  function openSession(session) {
    if (abort) { try { abort.abort(); } catch (e) {} abort = null; }
    busy = false;
    if (cur && turnCount(cur) > 0) persist(cur);
    closePanel();
    cur = session;
    if (window.mpdeDrawer && window.mpdeDrawer.close) window.mpdeDrawer.close();

    card = el('div', 'qk-panel');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', '就这一段提问');
    card.innerHTML =
      '<div class="qk-head">'
      + '  <button class="qk-crumb" title="回到原文"></button>'
      + '  <button class="qk-ico qk-new" title="新对话" aria-label="新对话">＋</button>'
      + '  <button class="qk-ico qk-x" title="关闭" aria-label="关闭">×</button>'
      + '</div>'
      + '<div class="qk-pickhint">'
      + '  <div class="qk-ph-t">点正文任意一处</div>'
      + '  <div class="qk-ph-s">那一句会带进对话，然后你再写问题。</div>'
      + '  <div class="qk-ph-esc">按 Esc 取消</div>'
      + '  <div class="qk-ph-pv"></div>'
      + '</div>'
      + '<div class="qk-thread"></div>'
      + '<div class="qk-compose">'
      + '  <div class="qk-status"></div>'
      + '  <div class="qk-row"><textarea class="qk-input" rows="1" placeholder="问这一段…" aria-label="问题"></textarea>'
      + '  <button class="qk-send" title="发送">↑</button></div>'
      + '</div>';

    var crumb = card.querySelector('.qk-crumb');
    crumb.addEventListener('click', function () { jumpTo(cur); });

    card.querySelector('.qk-new').addEventListener('click', function () {
      if (!cur || !cur.anchor) return;
      var a = JSON.parse(JSON.stringify(cur.anchor));
      a.contextText = ''; a.truncated = false;
      openSession(makeSession(a));
    });
    card.querySelector('.qk-x').addEventListener('click', closePanel);

    if (window.innerWidth < 1280) {
      scrimEl = el('div', 'qk-scrim');
      scrimEl.addEventListener('click', closePanel);
      document.body.appendChild(scrimEl);
    }
    document.body.appendChild(card);
    document.body.classList.add('qk-open');

    bindAsk(session);
    paintSession();

    if (!session.anchor) {
      card.setAttribute('tabindex', '-1');
      try { card.focus(); } catch (e) {}
      return;
    }
    if (window.innerWidth >= 1280) card.querySelector('.qk-input').focus();
    else {
      var blk = findAnchorNode(session.anchor);
      if (blk) setTimeout(function () {
        var top = blk.getBoundingClientRect().top + window.scrollY - 70;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }, 140);
    }
  }

  function paintSession() {
    if (!card || !cur) return;
    var pending = !cur.anchor;
    document.body.classList.toggle('qk-pending', pending);
    var crumb = card.querySelector('.qk-crumb');
    if (crumb) {
      crumb.textContent = pending ? '新对话' : crumbText(cur.anchor);
      crumb.title = pending ? '' :
        [cur.anchor.lec].concat(cur.anchor.path || []).filter(Boolean).join(' › ');
    }
    if (pending) {
      var box = card.querySelector('.qk-thread');
      if (box) box.innerHTML = '';
    } else {
      renderThread();
    }
    syncComposer();
  }

  function makeDraft() {
    var now = Date.now();
    return {
      v: 2, id: 's_d' + now.toString(36), title: '',
      ts: { created: now, updated: now },
      progress: lectureId(), anchor: null, turns: []
    };
  }

  function crumbText(a) {
    if (!a) return '';
    var path = (a.path || []).filter(function (x) { return x && x !== document.title; });
    var last = path.length ? path[path.length - 1] : '';
    return [a.lec, last || ''].filter(Boolean).join(' · ');
  }

  function closePanel() {
    if (abort) { try { abort.abort(); } catch (e) {} abort = null; }
    busy = false;
    exitPick();
    if (cur && turnCount(cur) > 0) persist(cur);
    document.body.classList.remove('qk-open');
    document.body.classList.remove('qk-pending');
    var hadFocus = !!(card && card.contains && card.contains(document.activeElement));
    if (card) { card.remove(); card = null; }
    if (scrimEl) { scrimEl.remove(); scrimEl = null; }
    cur = null;
    if (hadFocus && capsuleEl) { try { capsuleEl.focus(); } catch (e) {} }
  }

  function renderThread() {
    if (!card || !cur) return;
    var box = card.querySelector('.qk-thread');
    box.innerHTML = '';
    var a = cur.anchor;
    if (a && (a.quoteText || a.quote)) {
      var anchorTxt = (a.kind === 'formula' && a.quote)
        ? '\\(' + a.quote + '\\)'
        : (a.quoteText || a.quote);
      var q = el('div', 'qk-anchor', anchorTxt);
      q.title = '点击展开 / 收起';
      q.addEventListener('click', function () { q.classList.toggle('open'); });
      box.appendChild(q);
      if (!cur.turns.length) {
        var rp = el('button', 'qk-repick', '换一处');
        rp.addEventListener('click', function () {
          if (!cur) return;
          cur.anchor = null;
          paintSession();
          enterPick();
        });
        box.appendChild(rp);
      }
    }
    if (!cur.turns.length) {
      var em = el('div', 'qk-empty');
      em.appendChild(el('b', null, '哪里不清楚？'));
      em.appendChild(el('span', null, '可以直接写；也可以什么都不写，直接问这一段。'));
      box.appendChild(em);
    } else {
      cur.turns.forEach(function (t, i) { box.appendChild(renderTurn(t, i)); });
      box.scrollTop = box.scrollHeight;
    }

    var anchorMath = !!(a && ((a.kind === 'formula' && a.quote) ||
      /\$|\\\(/.test((a.quoteText || '') + (a.quote || ''))));
    var hasMath = anchorMath || cur.turns.some(function (t) {
      return t.role === 'ai' && /\$|\\\(/.test(t.a || '');
    });
    if (hasMath) {
      ensureMathJax().then(function () {
        if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([box]).catch(function () {});
      });
    }
  }

  function renderTurn(t, idx) {
    if (t.role === 'user') {
      var u = el('div', 'qk-turn u');
      u.appendChild(el('div', 'txt', t.q || ''));
      return u;
    }
    var wrap = el('div', 'qk-turn a');
    var body = el('div', 'body', '');
    wrap.appendChild(body);
    if (t.meta && t.meta.error) {
      renderErrorInto(wrap, body, t);
    } else {
      setAnswerText(t.a || '', body);
    }
    return wrap;
  }

  /* 旧回答开头的固定句式只在显示层剥掉，localStorage 不动：正则写错可即时回滚。 */
  var LEAD_HEADS = ['你卡在：', '你卡在:', '你卡在',
                    '你想弄清的是：', '你想弄清的是:', '你想弄清的是'];

  function cleanAnswer(s) {
    var t = String(s == null ? '' : s)
      .replace(/\*\*/g, '')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^[-*]\s+/gm, '· ')
      .replace(/`/g, '')
      .replace(/^[ \t\r\n]+/, '');

    // 流式：首部只到了旧前缀的前半截时先不显示，避免闪一下再消失。
    for (var i = 0; i < LEAD_HEADS.length; i++) {
      if (t && t.length < LEAD_HEADS[i].length && LEAD_HEADS[i].indexOf(t) === 0) return '';
    }

    // 只剥字符串开头（无 m 标志），正文中段/第二段开头的同词不动。
    t = t.replace(/^(?:你卡在|你想弄清的是)[ \t]*[：:][ \t]*/, '');
    t = t.replace(/^(?:你卡在|你想弄清的是)[ \t]*(?=\r?\n|$)/, '');
    t = t.replace(/^[ \t\r\n]+/, '').replace(/[ \t\r\n]+$/, '');
    return t.replace(/\n{3,}/g, '\n\n');
  }

  function setAnswerText(buf, body) {
    body.textContent = cleanAnswer(buf);
  }

  function errorText(code) {
    if (code === 'timeout') return '等了 70 秒没有回应。';
    if (code === 'auth') return '模型的密钥不对（401）。检查 工具/ai-config.json。';
    if (code === 'nokey') return '还没配置回答模型。';
    if (code === 'offline') return '没连上本地服务。双击 启动.bat 后再问。';
    return '模型那边出错了。';
  }

  function renderErrorInto(wrap, body, t) {
    body.textContent = '';
    if (t.a) {
      setAnswerText(t.a, body);
    }
    var box = el('div', 'qk-err');
    box.appendChild(el('div', null, errorText(t.meta.error)));
    if (t.meta.msg) box.appendChild(el('div', 'msg', String(t.meta.msg).slice(0, 160)));
    var retry = el('button', 'qk-retry', '再试一次');
    retry.addEventListener('click', function () {
      if (cur && cur._retry) cur._retry();
    });
    box.appendChild(retry);
    body.appendChild(box);
  }

  /* ------------------------------------------------------------------ 提问 */
  function bindAsk(session) {
    var ta = card.querySelector('.qk-input');
    var sendBtn = card.querySelector('.qk-send');

    function autoGrow() {
      ta.style.height = 'auto';
      ta.style.height = Math.min(132, Math.max(38, ta.scrollHeight)) + 'px';
    }
    ta.addEventListener('input', function () { autoGrow(); syncComposer(); });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });

    sendBtn.addEventListener('click', function () {
      if (busy) { stop(); return; }
      submit();
    });

    function submit() {
      if (busy) return;
      var q = ta.value.trim();
      if (!online || !canAns) {
        copyText(buildPlain(buildPacket(q, inferScope(q), session)), '已复制问题');
        return;
      }
      ta.value = '';
      autoGrow();
      doSend(q);
    }

    function stop() {
      if (!abort) return;
      session._stopped = true;
      try { abort.abort(); } catch (e) {}
    }

    function uiBusy(on) {
      sendBtn.textContent = on ? '■' : (online && canAns ? '↑' : '复制');
      sendBtn.classList.toggle('stop', on);
      sendBtn.classList.toggle('ready', !on && !!(ta.value.trim()) && online && canAns);
      sendBtn.classList.toggle('offline', !on && (!online || !canAns));
      sendBtn.title = on ? '停止' : (online && canAns ? '发送' : '复制问题');
      syncStatus();
    }

    function syncStatus() {
      var stEl = card && card.querySelector('.qk-status');
      if (!stEl) return;
      if (online && canAns) {
        stEl.classList.remove('on');
        stEl.textContent = '';
      } else {
        stEl.classList.add('on');
        stEl.textContent = !online
          ? offlineHint()
          : '还没配置回答模型；现在点发送会复制问题。';
      }
    }

    function doSend(question) {
      if (!session || !session.anchor) return;
      var scope = inferScope(question);
      if (!question) question = defaultQuestion(session, scope);

      // 用户在面板打开期间另选了正文：把这一段作为本轮的新锚点。
      var pick = takeSelection();
      if (pick && pick._block && session.anchor.lec === lectureId()) {
        var blk = pick._block;
        if (!blk.id) blk.id = 'qk-b-sel';
        var changed = (session.anchor.quoteText || '') !== (pick.text || '');
        if (changed) {
          session.anchor = buildAnchor(blk, pick);
          var qEl = card.querySelector('.qk-anchor');
          if (qEl) {
            qEl.textContent = (session.anchor.kind === 'formula' && session.anchor.quote)
              ? '\\(' + session.anchor.quote + '\\)'
              : (session.anchor.quoteText || session.anchor.quote);
            qEl.classList.remove('open');
            if (/\$|\\\(/.test(qEl.textContent || '')) typeset(qEl);
          }
          var thread = card.querySelector('.qk-thread');
          if (thread) thread.appendChild(el('div', 'qk-note', '已换到新选中的一段'));
          card.querySelector('.qk-crumb').textContent = crumbText(session.anchor);
        }
      }

      busy = true;
      uiBusy(true);

      var prior = session.turns.slice();   // 只带此前轮次，当前问句由 question 字段单独发
      var now = Date.now();
      var uTurn = { role: 'user', q: question, ts: now, anchorOverride: null };
      var aTurn = { role: 'ai', a: '', ts: now, meta: {} };
      session.turns.push(uTurn, aTurn);
      session.ts.updated = now;
      if (!session.title) session.title = (question || anchorTitle(session.anchor)).slice(0, 24);
      persist(session);

      var thread = card.querySelector('.qk-thread');
      var emptyEl = thread.querySelector('.qk-empty');
      if (emptyEl) emptyEl.remove();
      if (scope !== 'section') {
        thread.appendChild(el('div', 'qk-note',
          scope === 'chapter' ? '这一问按整章上下文作答' : '这一问按整讲上下文作答'));
      }
      thread.appendChild(renderTurn(uTurn, session.turns.length - 2));
      var wrap = renderTurn(aTurn, session.turns.length - 1);
      thread.appendChild(wrap);
      var body = wrap.querySelector('.body');
      body.classList.add('live');
      thread.scrollTop = thread.scrollHeight;

      var myCard = card;
      var myAbort = new AbortController();
      abort = myAbort;
      var t0 = Date.now(), firstMs = null, ended = false, buf = '', stopped = false, timedOut = false;
      var tick = setInterval(function () {
        if (ended || !alive()) return;
        var sec = Math.round((Date.now() - t0) / 1000);
        body.textContent = waitingText(scope) + ' ' + sec + ' 秒';
      }, 1000);
      body.textContent = waitingText(scope);
      thread.scrollTop = thread.scrollHeight;

      function alive() { return cur === session && card === myCard; }

      var hard = setTimeout(function () {
        if (ended) return;
        timedOut = true;
        try { myAbort.abort(); } catch (e) {}
      }, CLIENT_TIMEOUT);

      prepareContext(scope, session, function () {
        if (ended) return;
        if (!alive()) { finishOk(true); return; }   // 面板在等整章正文时被关掉
        var packet = buildPacket(question, scope, session, prior);
        fetch('/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/x-ndjson' },
          body: JSON.stringify(packet),
          signal: myAbort.signal
        }).then(function (r) {
          if (!r.ok || !r.body) {
            return r.text().then(function (t) {
              var code = 'upstream', msg = t;
              try {
                var o = JSON.parse(t);
                code = o.error || code;
                msg = o.msg || t;
              } catch (e2) {}
              if (r.status === 401 || r.status === 403) code = 'auth';
              if (r.status === 503) code = code === 'nokey' ? 'nokey' : 'upstream';
              var e3 = new Error(msg || ('HTTP ' + r.status));
              e3.code = code;
              throw e3;
            });
          }
          return readNdjson(r.body, {
            meta: function (m) { if (m.model) model = m.model; },
            hint: function (m) {
              if (!ended && alive()) body.textContent = (m && m.msg) || '模型在推理，会慢一点。';
            },
            delta: function (d) {
              if (ended) return;
              if (firstMs === null) {
                firstMs = Date.now() - t0;
                clearInterval(tick);
              }
              buf += d;
              if (alive()) {
                body.classList.remove('live');
                setAnswerText(buf, body);
                thread.scrollTop = thread.scrollHeight;
                body.classList.add('live');
              }
            },
            err: function (e) {
              if (ended) return;
              ended = true;
              finishErr((e && e.code) || 'upstream', (e && e.msg) || '');
            },
            done: function () {
              if (ended) return;
              ended = true;
              finishOk(false);
            }
          });
        }).catch(function (err) {
          if (ended) return;
          ended = true;
          if (stopped || session._stopped) { finishOk(true); return; }
          if (timedOut) { finishErr('timeout', ''); return; }
          if (err && err.name === 'AbortError') { finishOk(true); return; }
          var code = (err && err.code) || 'offline';
          finishErr(code, String((err && err.message) || err || ''));
        }).then(function () {
          if (!ended) {
            ended = true;
            if (buf.trim()) finishOk(false);
            else finishErr('upstream', '连接中断，没有收到内容。');
          }
        });
      });

      function finishOk(wasStopped) {
        clearInterval(tick); clearTimeout(hard);
        if (wasStopped) {
          stopped = true;
          session._stopped = false;
          aTurn.a = (buf || '').slice(0, MAX_ANS);
          if (!aTurn.a) aTurn.a = '（已停止，没有收到内容）';
          else if (!/（已停止）$/.test(aTurn.a)) aTurn.a += '\n（已停止）';
          aTurn.meta = { model: model, tFirst: firstMs, ms: Date.now() - t0, stopped: true };
        } else if (!buf.trim()) {
          return finishErr('upstream', '模型没有返回内容。');
        } else {
          aTurn.a = buf.slice(0, MAX_ANS);
          aTurn.meta = { model: model, tFirst: firstMs, ms: Date.now() - t0, stopped: false };
        }
        session.ts.updated = Date.now();
        trimTurns(session);
        persist(session);
        if (!alive()) { finishBusy(); return; }
        body.classList.remove('live');
        setAnswerText(aTurn.a, body);
        if (aTurn.a && /\$|\\\(/.test(aTurn.a)) typeset(wrap);
        finishBusy();
        ta.focus();
      }

      function finishErr(code, msg) {
        clearInterval(tick); clearTimeout(hard);
        aTurn.a = buf.slice(0, MAX_ANS);
        aTurn.meta = { model: model, tFirst: firstMs, ms: Date.now() - t0, error: code, msg: msg };
        session.ts.updated = Date.now();
        persist(session);
        if (!alive()) { finishBusy(); return; }
        body.classList.remove('live');
        body.textContent = '';
        renderErrorInto(wrap, body, aTurn);
        finishBusy();
      }

      function finishBusy() {
        if (abort === myAbort) { abort = null; busy = false; }
        if (!alive()) return;
        uiBusy(false);
      }
    }

    session._retry = function () {
      var n = session.turns.length;
      if (n >= 2 && session.turns[n - 1].role === 'ai' && session.turns[n - 1].meta && session.turns[n - 1].meta.error) {
        var q = session.turns[n - 2].q || '';
        session.turns.splice(n - 2, 2);
        persist(session);
        renderThread();
        doSend(q);
      }
    };
  }

  function inferScope(q) {
    var s = String(q || '');
    if (/整章|这一章|本章|这章/.test(s)) return 'chapter';
    if (/这一讲|本讲|整讲|这节讲/.test(s)) return 'lecture';
    return 'section';
  }

  function defaultQuestion(session, scope) {
    if (scope === 'chapter') return '这一章的脉络是什么？';
    if (scope === 'lecture') return '这一讲在讲什么？';
    var a = session.anchor;
    if (a && a.kind === 'formula') return '这个式子在说什么？';
    if (a && a.kind === 'figure') return '这张图想说明什么？';
    return '这一段为什么成立？';
  }

  function waitingText(scope) {
    if (scope === 'chapter') return '正在通读这一章…';
    if (scope === 'lecture') return '正在通读这一讲…';
    return '正在读这一段…';
  }

  function prepareContext(scope, session, done) {
    var a = session.anchor;
    if (scope === 'lecture') {
      var full = plainOf(document.querySelector('.lecture-body') || mainEl());
      a.contextText = full.slice(0, 8000);
      a.truncated = full.length > 8000;
      done();
      return;
    }
    if (scope === 'chapter') {
      chapterText(a.lec, function (txt, truncated) {
        a.contextText = txt;
        a.truncated = !!truncated;
        done();
      });
      return;
    }
    done();
  }

  function buildPacket(question, scope, session, prior) {
    var a = session.anchor;
    var target = {
      kind: a.kind,
      text: a.quoteText,
      tex: a.quote || null
    };
    var turns = (prior || session.turns).filter(function (t) {
      return t.role === 'user' || (t.role === 'ai' && t.a);
    }).slice(-12);
    return {
      doc: document.title,
      lecture: a.lec,
      section: (a.path || []).filter(function (x) { return x && x !== document.title; }),
      scope: { type: scope, chapter: a.chapter, target: target },
      before: a.before || [],
      after: a.after || [],
      figure: a.figure || null,
      progress: a.lec,
      sessionId: session.id,
      turns: turns.map(function (t) {
        return { role: t.role === 'ai' ? 'assistant' : 'user', question: t.q || '', answer: t.a || '' };
      }),
      question: question,
      hint: { formula: a.kind === 'formula' },
      contextText: scope === 'section' ? '' : (a.contextText || ''),
      contextTruncated: scope === 'section' ? false : !!a.truncated
    };
  }

  function buildPlain(p) {
    var cm = META.cmap || window.__CMAP__ || {};
    var sec = (p.section || []).filter(function (x) { return x && x !== p.doc; });
    var lines = [];
    lines.push('我在自学《数学物理方程》，读到下面这个范围，有一处没弄明白。');
    if (cm.prereq && cm.prereq.length) lines.push('到这个位置为止，我学过的是：' + cm.prereq.join('、') + '。');
    if (cm.not_yet && cm.not_yet.length) lines.push('我还没学：' + cm.not_yet.join('、') + '，请不要用这些来解释。');
    lines.push('请直接回答我问的这一处，不要复述我的问题，也不要用固定的开场句式。');
    lines.push('长度按问题来：一句话能说清就一句话，需要推导就把关键的几步写出来；只用上面这些我学过的概念。');
    lines.push('');
    lines.push('【范围】' + (SCOPE_LABEL[p.scope.type] || p.scope.type) + ' · 进度截至 ' + p.progress);
    lines.push('【出处】' + [p.doc].concat(sec).join(' › '));
    if (p.scope.target && (p.scope.target.text || p.scope.target.tex)) {
      lines.push('【原文】' + (p.scope.target.tex ? '$' + p.scope.target.tex + '$ ' + p.scope.target.text : p.scope.target.text));
    }
    if (p.contextText) lines.push('【正文】' + p.contextText);
    (p.turns || []).slice(-6).forEach(function (t) {
      if (t.role === 'user') lines.push('【我问过】' + (t.question || ''));
      if (t.role === 'assistant') lines.push('【当时答】' + (t.answer || '').slice(0, 300));
    });
    lines.push('【我的问题】' + (p.question || '这里没看懂，能不能详细讲讲？'));
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ NDJSON */
  function readNdjson(body, h) {
    var reader = body.getReader();
    var dec = new TextDecoder('utf-8');
    var buf = '';
    function line(raw) {
      var s = raw.replace(/\r$/, '').trim();
      if (!s) return;
      var o;
      try { o = JSON.parse(s); } catch (e) { return; }
      if (!o || !o.t) return;
      if (o.t === 'delta' && h.delta) h.delta(o.d || '');
      else if (o.t === 'meta' && h.meta) h.meta(o);
      else if (o.t === 'beat') { /* 心跳，什么都不用做 */ }
      else if (o.t === 'hint' && h.hint) h.hint(o);
      else if (o.t === 'done' && h.done) h.done(o);
      else if (o.t === 'err' && h.err) h.err(o);
    }
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          if (buf.trim()) line(buf);
          return;
        }
        buf += dec.decode(r.value, { stream: true });
        var i;
        while ((i = buf.indexOf('\n')) >= 0) {
          line(buf.slice(0, i));
          buf = buf.slice(i + 1);
        }
        return pump();
      });
    }
    return pump();
  }

  /* ------------------------------------------------------------------ MathJax */
  function ensureMathJax() {
    if (mjReady) return mjReady;
    mjReady = new Promise(function (res) {
      if (window.MathJax && MathJax.typesetPromise) { res(); return; }
      window.MathJax = {
        tex: { inlineMath: [['$', '$'], ['\\(', '\\)']] },
        svg: { fontCache: 'local' }
      };
      var s = document.createElement('script');
      s.src = META.mjx ? siteUrl(META.mjx) : '/vendor/tex-svg.js';
      s.onload = function () {
        if (window.MathJax && MathJax.startup) MathJax.startup.promise.then(function () { res(); }, function () { res(); });
        else res();
      };
      s.onerror = function () { res(); };
      document.head.appendChild(s);
    });
    return mjReady;
  }

  function typeset(node) {
    ensureMathJax().then(function () {
      if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise([node]).catch(function () {});
    });
  }

  /* ------------------------------------------------------------------ 历史 */
  function dayLabel(ts) {
    var d = new Date(ts), now = new Date();
    var a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var n = Math.round((a - b) / 86400000);
    if (n === 0) return '今天';
    if (n === 1) return '昨天';
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }
  function timeLabel(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function renderChatPane(box) {
    var prev = box.scrollTop;
    box.innerHTML = '';
    var list = sessions.slice().sort(function (a, b) { return (b.ts.updated || 0) - (a.ts.updated || 0); });

    if (!list.length) {
      var em = el('div', 'chat-empty');
      em.appendChild(el('b', null, '还没有对话。'));
      em.appendChild(el('span', null, '读到卡住的地方，点正文任意一处，或按 ? 问当前这一段。'));
      box.appendChild(em);
    } else {
      var lastDay = '';
      list.forEach(function (s) {
        var day = dayLabel(s.ts.updated);
        if (day !== lastDay) { box.appendChild(el('div', 'chat-day', day)); lastDay = day; }
        box.appendChild(chatItem(s, box));
      });
      var foot = el('div', 'chat-foot');
      var clear = el('button', 'chat-link danger', '清空全部');
      clear.addEventListener('click', function () { confirmClear(box, foot); });
      foot.appendChild(clear);
      box.appendChild(foot);
    }

    var old = loadOldList();
    if (old.length && localStorage.getItem(PK_LIST_MIG) !== '1') {
      var row = el('div', 'chat-old');
      row.appendChild(el('span', null, '有 ' + old.length + ' 条旧的疑问清单。'));
      var exp = el('button', 'chat-link', '导出');
      exp.addEventListener('click', function () {
        exportOldList(old);
        localStorage.setItem(PK_LIST_MIG, '1');
        renderChatPane(box);
      });
      var ignore = el('button', 'chat-link', '忽略');
      ignore.addEventListener('click', function () {
        localStorage.setItem(PK_LIST_MIG, '1');
        renderChatPane(box);
      });
      row.appendChild(exp);
      row.appendChild(ignore);
      box.appendChild(row);
    }

    box.scrollTop = prev;
  }

  function chatItem(s, box) {
    var item = el('div', 'chat-item');
    item.tabIndex = 0;
    item.appendChild(el('div', 'chat-title', s.title || anchorTitle(s.anchor) || '（未命名对话）'));
    item.appendChild(el('div', 'chat-meta',
      (s.anchor.lec || '') + ' · ' + turnCount(s) + ' 轮 · ' + timeLabel(s.ts.updated)));

    var del = el('button', 'chat-del', '×');
    del.title = '删除';
    del.setAttribute('aria-label', '删除这条对话');
    del.addEventListener('click', function (e) {
      e.stopPropagation();
      confirmDelete(item, s, box);
    });
    item.appendChild(del);

    item.addEventListener('click', function () { openFromChat(s); });
    item.addEventListener('keydown', function (e) {
      if (e.target !== item) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openFromChat(s); }
    });
    return item;
  }

  function confirmDelete(item, s, box) {
    item.innerHTML = '';
    var row = el('div', 'chat-confirm');
    row.appendChild(el('span', null, '删除这条？'));
    var yes = el('button', 'chat-yes', '删除');
    var no = el('button', 'chat-no', '取消');
    yes.addEventListener('click', function (e) {
      e.stopPropagation();
      if (cur && cur.id === s.id) closePanel();
      sessions = sessions.filter(function (x) { return x.id !== s.id; });
      saveSessions(sessions);
      renderChatPane(box);
    });
    no.addEventListener('click', function (e) {
      e.stopPropagation();
      renderChatPane(box);
    });
    row.appendChild(yes);
    row.appendChild(no);
    item.appendChild(row);
  }

  function confirmClear(box, foot) {
    foot.innerHTML = '';
    var row = el('div', 'chat-confirm');
    row.appendChild(el('span', null, '清空全部 ' + sessions.length + ' 条对话？'));
    var yes = el('button', 'chat-yes', '清空');
    var no = el('button', 'chat-no', '取消');
    yes.addEventListener('click', function () {
      closePanel();
      sessions = [];
      saveSessions([]);
      renderChatPane(box);
    });
    no.addEventListener('click', function () { renderChatPane(box); });
    row.appendChild(yes);
    row.appendChild(no);
    foot.appendChild(row);
  }

  function openFromChat(s) {
    if (histEl) closeHistory();
    if (window.mpdeDrawer && window.mpdeDrawer.close) window.mpdeDrawer.close();
    if (s.anchor.lec && s.anchor.lec !== lectureId()) {
      jumpTo(s);
      return;
    }
    openSession(s);
  }

  /* 原文块可能因为旧版本号/结构变化找不到 id；退而按引用文本找。 */
  function findAnchorNode(anchor) {
    if (!anchor) return null;
    var n = anchor.blockId && document.getElementById(anchor.blockId);
    if (n && mainEl() && mainEl().contains(n)) return n;
    var q = String(anchor.quoteText || anchor.quote || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (q) {
      for (var i = 0; i < blocks.length; i++) {
        var t = blockText(blocks[i]);
        if (t && t.indexOf(q) >= 0) return blocks[i];
      }
    }
    return null;
  }

  function jumpTo(s) {
    if (!s || !s.anchor) return;
    var route = lectureHref(s.anchor.lec);
    if (!route) { toast('这一讲还没有正文'); return; }
    function go() {
      var node = findAnchorNode(s.anchor);
      if (!node) { toast('原文可能已更新，请在这一讲里找一下'); return; }
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (s.anchor.lec === lectureId()) go();
    else {
      sessionStorage.setItem('mpde.jump', JSON.stringify({ id: s.id, ts: Date.now() }));
      location.href = siteUrl(route);
    }
  }

  /* ------------------------------------------------------------------ 旧清单 */
  function loadOldList() {
    try {
      var a = JSON.parse(localStorage.getItem(PK_LIST) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }

  function exportOldList(list) {
    var md = '# 疑问清单\n\n';
    list.forEach(function (it, i) {
      md += '## ' + (i + 1) + '. ' + (it.where || it.doc || '') + '\n\n';
      md += '> ' + String(it.quote || '').replace(/\n/g, '\n> ') + '\n\n';
      md += (it.q || '') + '\n\n---\n\n';
    });
    download('疑问清单.md', md);
  }

  function download(name, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ------------------------------------------------------------------ 其它 */
  function copyText(txt, msg) {
    var doneMsg = msg || '已复制';
    function fb() {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast(doneMsg); } catch (e) { toast('复制失败'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast(doneMsg); }, fb);
    } else fb();
  }

  function pickBlock() {
    var vh = window.innerHeight, best = null, bd = 1e9;
    blocks.forEach(function (b) {
      var r = b.getBoundingClientRect();
      var d = Math.abs(r.top + Math.min(r.height, 200) / 2 - vh * 0.42);
      if (d < bd) { bd = d; best = b; }
    });
    return best || (mainEl() && mainEl().querySelector('p'));
  }
  function pickTarget() {
    var b = pickBlock();
    if (!b) return { kind: 'sentence', text: '（这一讲）', tex: null };
    return targetOf(b);
  }

  function syncComposer() {
    if (!card) return;
    var send = card.querySelector('.qk-send');
    var ta = card.querySelector('.qk-input');
    if (!send || !ta) return;
    if (busy) { send.textContent = '■'; send.classList.add('stop'); return; }
    send.classList.remove('stop');
    send.textContent = online && canAns ? '↑' : '复制';
    send.classList.toggle('offline', !online || !canAns);
    send.classList.toggle('ready', online && canAns && !!ta.value.trim());
    var stEl = card.querySelector('.qk-status');
    if (online && canAns) {
      stEl.classList.remove('on');
      stEl.textContent = '';
    } else {
      stEl.classList.add('on');
      stEl.textContent = !online
        ? offlineHint()
        : '还没配置回答模型；现在点发送会复制问题。';
    }
  }

  function buildCapsule() {
    if (capsuleEl) return;
    var b = el('button', 'qk-capsule', '问');
    b.type = 'button';
    b.setAttribute('aria-label', '就正文提问');
    b.title = '问一处（按 ? 可直接问当前段落）';
    // 别让点胶囊把正文里已经选好的字吃掉
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () {
      var sel = readSelection();
      if (sel) {
        openByTarget({ kind: sel.kind, text: sel.text, tex: sel.tex }, sel._block);
        return;
      }
      openSession(makeDraft());
      enterPick();
    });
    document.body.appendChild(b);
    capsuleEl = b;
  }

  /* 没连上服务时该说什么：本地打开（file: 或 127.0.0.1）与线上托管，情况不一样。
     线上是静态页面，没有后端也没有密钥，永远连不上——不能说"双击 启动.bat"。 */
  function isDeployedSite() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
    var h = location.hostname;
    return h !== '127.0.0.1' && h !== 'localhost' && h !== '[::1]';
  }

  function offlineHint() {
    return isDeployedSite()
      ? '线上版没有 AI 对话：这里是静态页面，没有后端、也不存放密钥。点「复制」会把问题连同出处、原文、上下文一起复制，粘到任意 AI 里问。'
      : '没连上本地服务。双击 启动.bat 后再问；现在点发送会复制问题。';
  }

  function ping() {
    // file:// 无后端；GitHub Pages 是纯静态站，直接按「未连接」处理，不去请求 /api/ping 免得控制台 404。
    if (location.protocol === 'file:' || /\.github\.io$/i.test(location.hostname)) {
      online = false; canAns = false; syncComposer(); return;
    }
    fetch('/api/ping').then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        online = !!(j && j.ok);
        canAns = !!(j && j.answer);
        model = (j && j.model) || '';
      })
      .catch(function () { online = false; canAns = false; })
      .then(function () { syncComposer(); });
  }

  /* ------------------------------------------------------------------ 历史面板 */
  /* 旧站点在左侧抽屉里有「目录 / 对话」双页；新站点的左栏只放课程目录，
     对话记录改为左栏底部的入口，点开是与问 AI 面板同壳的列表面板。 */
  var histEl = null, histScrim = null;

  function openHistory() {
    if (histEl) return;
    if (card) closePanel();
    var railScrim = document.querySelector('.rail-scrim');
    if (railScrim && document.documentElement.classList.contains('rail-open')) railScrim.click();
    histEl = el('div', 'qk-panel qk-history');
    histEl.setAttribute('role', 'dialog');
    histEl.setAttribute('aria-label', '对话记录');
    histEl.innerHTML =
      '<div class="qk-head"><span class="qk-crumb">对话记录</span>'
      + '<button class="qk-ico qk-x" title="关闭" aria-label="关闭">×</button></div>'
      + '<div class="qk-thread chat-box"></div>';
    histEl.querySelector('.qk-x').addEventListener('click', closeHistory);
    if (window.innerWidth < 1280) {
      histScrim = el('div', 'qk-scrim');
      histScrim.addEventListener('click', closeHistory);
      document.body.appendChild(histScrim);
    }
    document.body.appendChild(histEl);
    document.body.classList.add('qk-open');
    renderChatPane(histEl.querySelector('.chat-box'));
  }

  function closeHistory() {
    if (!histEl) return;
    histEl.remove(); histEl = null;
    if (histScrim) { histScrim.remove(); histScrim = null; }
    document.body.classList.remove('qk-open');
  }

  function bindHistoryEntry() {
    var btns = document.querySelectorAll('[data-ask-history]');
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].__qkBound) continue;
      btns[i].__qkBound = 1;
      btns[i].addEventListener('click', openHistory);
    }
  }

  /* ------------------------------------------------------------------ 启动 */
  sessions = loadSessions();
  syncCount();
  buildBlocks();
  buildCapsule();
  bindHistoryEntry();
  ping();

  document.addEventListener('selectionchange', function () {
    if (card) captureSelection();
  });

  // 折叠块（自测/选读/附录）展开后，里面的段落才可问
  document.addEventListener('toggle', function () { buildBlocks(); }, true);

  /* 阅读态点正文即问：一次点击就把那一句带进对话。
     只在鼠标设备上生效（触屏轻触太频繁，交给右下角胶囊 → 选段）；
     延后 280ms 再开面板，双击选词就不会被我们抢走。 */
  function finePointer() {
    try { return !window.matchMedia || window.matchMedia('(pointer: fine)').matches; }
    catch (e) { return true; }
  }

  function onArticleClick(e) {
    if (picking) return;                       // 选段模式自己处理
    if (e.button !== 0 || e.detail > 1) return;   // 右键 / 双击的第二下不管
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.qk-panel,.qk-scrim,.qk-toast,.palette')) return;
    if (t.closest('a,button,input,textarea,select,label,canvas,summary,[contenteditable],[data-noask]')) return;
    var main = mainEl();
    if (!main || !main.contains(t)) return;
    if (!finePointer()) return;
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed && String(sel).trim()) return;   // 拖选不算
    var picked = resolvePick(t, e.clientX, e.clientY);
    if (!picked) return;
    // 公式按 LaTeX 算长度（显示出来的字符可能只有几个）
    var quote = String(picked.target.tex || picked.target.text || '').trim();
    if (quote.length < 4) return;               // 太短的碎块不劫持
    e.preventDefault();
    clearTimeout(clickTimer);
    clickTimer = setTimeout(function () {
      clickTimer = 0;
      openByTarget(picked.target, picked.block);
    }, 280);
  }

  document.addEventListener('mousedown', function () {
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = 0; }   // 又点了一下 → 当作双击，放弃
  }, true);

  document.addEventListener('click', onArticleClick, true);

  document.addEventListener('keydown', function (e) {
    if (e.key !== '?') return;
    var tag = e.target && e.target.tagName;
    if (tag && /input|textarea|select/i.test(tag)) return;
    if (e.target && e.target.isContentEditable) return;
    e.preventDefault();
    openByTarget(pickTarget(), pickBlock());
  });

  // Esc：新站点的 app.js 管搜索面板/左栏/字号浮层；这里只关问 AI 自己的层
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var pal = document.getElementById('palette');
    if (pal && pal.classList.contains('open')) return;
    if (histEl) { closeHistory(); return; }
    if (card) { closePanel(); return; }
  });

  window.mpdeCloseAsk = closePanel;
  window.mpdeChatPane = renderChatPane;
  window.mpdeOpenSession = function (id) {
    var s = sessions.filter(function (x) { return x.id === id; })[0];
    if (s) openFromChat(s);
  };

  // 从别的讲跳回来后，自动展开那条会话
  try {
    var j = JSON.parse(sessionStorage.getItem('mpde.jump') || 'null');
    if (j && Date.now() - j.ts < 30000) {
      sessionStorage.removeItem('mpde.jump');
      setTimeout(function () {
        var s = sessions.filter(function (x) { return x.id === j.id; })[0];
        if (s) openSession(s);
      }, 400);
    }
  } catch (e) {}

  if (document.readyState === 'complete') buildBlocks();
  else window.addEventListener('load', function () { buildBlocks(); });
})();
