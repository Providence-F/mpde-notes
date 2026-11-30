/* 站点层：顶部导航、目录/对话抽屉、阅读进度、位置记忆、上一讲/下一讲。
   只做「页与页之间」的事，不碰正文。所有页面共用同一份 toc.json。
   对话内容由 ask-ai.js 通过 window.mpdeChatPane 填入；本文件只管抽屉壳与 Tab。 */
(function () {
  var T = window.__TOC__;
  if (!T) return;

  var flat = [];
  T.chapters.forEach(function (ch) {
    ch.sections.forEach(function (s) {
      flat.push({ id: s.id, title: s.title, href: s.href, ch: ch });
    });
  });

  var path = decodeURIComponent(location.pathname).replace(/^\/+/, '');
  var idx = -1;
  for (var i = 0; i < flat.length; i++) {
    if (flat[i].href && path.indexOf(flat[i].href) >= 0) { idx = i; break; }
  }
  var cur = idx >= 0 ? flat[idx] : null;

  /* 阅读台只给讲义与预备页；02-课件整理 保持原来的单栏。 */
  var DESK = /(^|\/)(00-预备|01-讲义)\//.test(path);
  if (DESK) document.documentElement.classList.add('desk');

  var CSS = [
    'body > main{padding-top:88px}',
    'body.sp-lock{padding-right:var(--sbw,0)}',
    'body.sp-lock .sp-bar{right:var(--sbw,0)}',
    '@media (max-width:620px){body > main{padding-top:72px}}',

    '.sp-bar{position:fixed;left:0;right:0;top:0;height:44px;z-index:70;display:flex;align-items:center;',
    'gap:12px;padding:0 16px;background:transparent;border-bottom:1px solid transparent;',
    'transition:background var(--e1),border-color var(--e1),right var(--e2);font-family:var(--font-ui);font-size:12.5px;line-height:1}',
    '.sp-bar.on{background:rgba(13,16,21,.86);border-bottom-color:var(--line);backdrop-filter:blur(10px)}',
    '.sp-menu{display:flex;flex-direction:column;justify-content:center;gap:3px;width:26px;height:26px;',
    'padding:0 5px;background:none;border:none;cursor:pointer;flex:none}',
    '.sp-menu i{display:block;height:1.5px;background:var(--muted);border-radius:2px;transition:background var(--e1)}',
    '.sp-menu:hover i{background:var(--accent)}',
    '.sp-title{color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1 1 auto}',
    '.sp-title b{color:var(--ink-2);font-weight:600}',
    '.sp-acts{display:flex;align-items:center;gap:4px;flex:none}',
    '.sp-btn{background:none;border:1px solid transparent;color:var(--dim);border-radius:var(--r-sm);padding:5px 9px;',
    'font:12.5px/1 var(--font-ui);cursor:pointer;transition:color var(--e1),background var(--e1)}',
    '.sp-btn:hover{color:var(--ink);background:var(--surface)}',
    '.sp-btn.off{color:#3d4755;cursor:default}',
    '.sp-btn.off:hover{color:#3d4755;background:none}',
    '.sp-prog{position:fixed;left:0;top:0;height:2px;width:100%;z-index:71;pointer-events:none}',
    '.sp-prog i{display:block;height:100%;width:0;background:var(--accent);opacity:.55;transition:width .1s linear}',

    '.sp-wrap{position:fixed;inset:0;z-index:90;display:none}',
    '.sp-wrap.on{display:block}',
    '.sp-scrim{position:absolute;inset:0;background:rgba(4,6,9,.72)}',
    '.sp-panel{position:absolute;left:0;top:0;bottom:0;width:min(380px,88vw);background:var(--bg-elev);',
    'border-right:1px solid var(--line);box-shadow:16px 0 48px rgba(0,0,0,.55);',
    'display:flex;flex-direction:column;overflow:hidden;padding:18px 20px 0;',
    'font-family:var(--font-ui);font-size:13px;line-height:1.4;',
    'transform:translateX(-100%);transition:transform var(--e2)}',
    '.sp-wrap.on .sp-panel{transform:translateX(0)}',
    '.sp-ph{font-size:11.5px;letter-spacing:.18em;color:var(--dim);margin-bottom:10px;flex:none}',
    '.sp-close{position:absolute;right:12px;top:12px;width:28px;height:28px;background:none;border:none;',
    'color:var(--dim);font-size:18px;cursor:pointer;line-height:1;border-radius:var(--r-sm)}',
    '.sp-close:hover{color:var(--ink);background:var(--surface)}',

    '.sp-tabs{display:flex;gap:20px;margin:0 -20px;padding:0 20px;border-bottom:1px solid var(--line);flex:none}',
    '.sp-tab{position:relative;background:none;border:none;border-bottom:2px solid transparent;',
    'margin-bottom:-1px;padding:9px 0 10px;font:12.5px/1 var(--font-ui);color:var(--muted);cursor:pointer;',
    'transition:color var(--e1),border-color var(--e1)}',
    '.sp-tab:hover{color:var(--ink-2)}',
    '.sp-tab.on{color:var(--accent);border-bottom-color:var(--accent)}',
    '.sp-tab b{margin-left:5px;font-weight:600;font-size:11px;color:var(--dim)}',
    '.sp-tab.on b{color:var(--accent)}',
    '.sp-tab b:empty{display:none}',

    '.sp-body{flex:1 1 auto;min-height:0;position:relative}',
    '.sp-pane{display:none;height:100%;overflow-y:auto;overflow-x:hidden;padding:12px 0 26px;',
    'scrollbar-width:none;-ms-overflow-style:none}',
    '.sp-pane::-webkit-scrollbar{width:0;height:0}',
    '.sp-pane.on{display:block}',

    '.sp-home{display:block;color:var(--muted);text-decoration:none;font-size:12.5px;',
    'padding:2px 0 12px;margin-bottom:6px;border-bottom:1px solid var(--line)}',
    '.sp-home:hover{color:var(--accent)}',
    '.sp-ch{font-size:11.5px;letter-spacing:.14em;color:var(--dim);margin:14px 0 4px;padding-bottom:6px;',
    'border-bottom:1px solid var(--line)}',
    '.sp-ch b{color:var(--muted);font-weight:600;letter-spacing:.02em;margin-right:8px}',
    '.sp-it{display:flex;align-items:center;gap:12px;padding:7px 10px;border-radius:var(--r-sm);',
    'color:var(--muted);text-decoration:none;cursor:default}',
    'a.sp-it{cursor:pointer;transition:background var(--e1),color var(--e1)}',
    'a.sp-it:hover{background:var(--surface);color:var(--ink)}',
    '.sp-it .n{color:#4d5866;font-size:11.5px;width:2em;flex:none;font-variant-numeric:tabular-nums}',
    'a.sp-it:hover .n{color:var(--accent)}',
    '.sp-it.on{background:var(--accent-soft);color:var(--ink)}',
    '.sp-it.on .n{color:var(--accent)}',
    '.sp-it.off{color:#3d4755}',

    '.sp-toast{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:95;',
    'background:var(--surface);border:1px solid var(--line-strong);color:var(--ink-2);border-radius:18px;',
    'padding:8px 16px;font:12.5px/1.4 var(--font-ui);opacity:0;transition:opacity var(--e2);pointer-events:none}',
    '.sp-toast.on{opacity:1}',

    '@media (max-height:780px){',
    '.sp-panel{padding:14px 18px 0}',
    '.sp-tabs{margin:0 -18px;padding:0 18px}',
    '.sp-it{padding:5px 10px}',
    '.sp-ch{margin:10px 0 3px;padding-bottom:5px}',
    '.sp-home{padding-bottom:9px;margin-bottom:4px}',
    '}',
    '@media (max-width:760px){',
    '.sp-title{display:none}',
    '.sp-btn{padding:5px 7px}',
    '.sp-acts{margin-left:auto}',
    '}',

    /* ---------- 三分区：左导航区 / 阅读画布 / 右问答区 ----------
       一个地面，靠发丝线分区：不要卡片、不要阴影、不要圆角、不要外边距。
       宽度全部由媒体查询决定（--rail-w / --dw-r），正文块居中于画布。 */
    'html.desk{--rail-w:0px;--dw-l:var(--rail-w);--dw-r:0px}',
    '@media (min-width:1160px){html.desk{--dw-r:340px}}',
    '@media (min-width:1400px){html.desk{--rail-w:240px;--dw-r:360px}}',
    '@media (min-width:1600px){html.desk{--rail-w:280px;--dw-r:420px}}',
    '@media (min-width:1800px){html.desk{--rail-w:320px;--dw-r:420px}}',
    'html.desk.dk-rail-off{--dw-l:0px}',
    'html.desk body{display:block;padding-left:var(--dw-l);padding-right:var(--dw-r);',
    'font-size:17.5px;line-height:1.8;transition:padding-left var(--e2)}',
    'html.desk body.sp-lock{padding-right:calc(var(--dw-r) + var(--sbw,0px))}',
    'html.desk main{max-width:630px;margin:0 auto;padding:64px 0 160px}',
    'html.desk main > p{margin:1.5em 0}',
    'html.desk figure.fig{margin-right:-28px}',
    'html.desk .dk-side{position:fixed;left:0;top:0;bottom:0;width:var(--dw-l);overflow:hidden;',
    'display:flex;flex-direction:column;background:transparent;border-right:1px solid var(--line);',
    'z-index:30;font-family:var(--font-ui);font-size:12.5px;line-height:1.5;',
    'transition:width var(--e2),visibility 0s}',
    'html.desk.dk-rail-off .dk-side{visibility:hidden;transition:width var(--e2),visibility 0s var(--e2)}',

    '.dk-head{flex:none;padding:16px 18px 12px 52px;border-bottom:1px solid var(--line)}',
    '.dk-brand{display:block;color:var(--ink-2);text-decoration:none;font-size:13.5px;',
    'font-weight:600;letter-spacing:.02em}',
    '.dk-brand:hover{color:var(--accent)}',
    '.dk-sub{display:flex;justify-content:space-between;margin-top:4px;font-size:11px;',
    'letter-spacing:.12em;color:var(--dim)}',
    '.dk-tree{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:8px 14px 20px}',
    '.dk-tree::-webkit-scrollbar{width:6px;height:0}',
    '.dk-tree::-webkit-scrollbar-track{background:transparent}',
    '.dk-tree::-webkit-scrollbar-thumb{background:#232c39;border-radius:3px}',
    '.dk-tree::-webkit-scrollbar-thumb:hover{background:#38465a}',
    '.dk-chh{display:flex;align-items:baseline;gap:8px;width:100%;text-align:left;background:none;',
    'border:0;padding:10px 8px 8px 10px;margin:0;font:12px/1.5 var(--font-ui);',
    'color:var(--muted);cursor:pointer;transition:color var(--e1)}',
    '.dk-chh:hover{color:var(--ink)}',
    '.dk-chn{flex:none;font-size:11px;letter-spacing:.06em;color:var(--dim);',
    'font-variant-numeric:tabular-nums}',
    '.dk-cht{flex:1;min-width:0;font-size:12px;line-height:1.5}',
    '.dk-ch.on .dk-chn{color:var(--accent)}',
    '.dk-ch.on .dk-cht{color:var(--ink-2)}',
    '.dk-caret{flex:none;width:7px;height:7px;margin-top:4px;border-right:1px solid var(--dim);',
    'border-bottom:1px solid var(--dim);transform:rotate(-45deg);transition:transform var(--e1)}',
    '.dk-ch.open .dk-caret{transform:rotate(45deg)}',
    '.dk-secs{display:none}',
    '.dk-ch.open .dk-secs{display:block}',
    '.dk-sec{display:flex;gap:8px;align-items:baseline;padding:8px 8px 8px 12px;',
    'border-left:2px solid transparent;color:var(--muted);text-decoration:none;',
    'font-size:12.5px;line-height:1.5;border-radius:0 4px 4px 0;',
    'transition:color var(--e1),background var(--e1),border-color var(--e1)}',
    'a.dk-sec:hover{color:var(--ink);background:var(--surface)}',
    '.dk-sec.on{color:var(--ink);border-left-color:var(--accent)}',
    '.dk-sec.off{color:#3d4755;cursor:default}',
    '.dk-id{flex:none;width:2.2em;color:var(--dim);font-size:11px;',
    'font-variant-numeric:tabular-nums}',
    '.dk-sec.on .dk-id{color:var(--accent)}',
    '.dk-stt{min-width:0}',
    '.dk-h2wrap{margin:2px 0 10px 24px;padding-left:10px;border-left:1px solid var(--line)}',
    '.dk-h2h{padding:5px 0 3px;font-size:11px;letter-spacing:.12em;color:var(--dim)}',
    '.dk-h2{display:block;width:100%;text-align:left;background:none;border:0;padding:5px 0;',
    'margin:0;font:12px/1.55 var(--font-ui);color:var(--muted);cursor:pointer;',
    'transition:color var(--e1)}',
    '.dk-h2:hover{color:var(--ink-2)}',
    '.dk-h2.on{color:var(--ink)}',
    '.dk-foot{flex:none;border-top:1px solid var(--line);padding:12px 18px 16px}',
    '.dk-foot-l{display:flex;justify-content:space-between;align-items:baseline;',
    'font-size:11px;letter-spacing:.06em;color:var(--dim)}',
    '.dk-pct{color:var(--muted);font-variant-numeric:tabular-nums}',
    '.dk-nav{display:flex;gap:16px;margin-top:10px}',
    '.dk-nav button{background:none;border:0;padding:0;font:11.5px/1.4 var(--font-ui);',
    'color:var(--muted);cursor:pointer}',
    '.dk-nav button:hover{color:var(--accent)}',
    '.dk-nav button.off{color:#3d4755;cursor:default}',
    '.dk-nav button.off:hover{color:#3d4755}',
    '.dk-history{display:flex;align-items:center;gap:6px;margin-top:10px;background:none;',
    'border:0;padding:0;font:11.5px/1.4 var(--font-ui);color:var(--muted);cursor:pointer}',
    '.dk-history:hover{color:var(--accent)}',
    '.dk-history b{color:var(--accent);font-weight:600;font-size:11px}',
    '.dk-history b:empty{display:none}',
    '.dk-handle{position:fixed;left:16px;top:16px;z-index:60}',

    '@media (max-width:1399px){html.desk .dk-side{visibility:hidden}}',
    '@media (max-width:1159px){',
    'html.desk body > main{max-width:660px;margin:0 auto;padding:56px 24px 140px}',
    '}',
    '@media (max-width:620px){html.desk body > main{padding:48px 20px 120px}}',

    /* 面板：宽屏时贴屏幕右缘、通高、无圆角无阴影，高度恒定，内容在内部滚动。
       内部排版归 ask-ai.js，这里只接管几何。
       <1160 仍走 ask-ai.js 的底部抽屉。 */
    '@media (min-width:1160px){',
    'html.desk body.qk-open{padding-right:var(--dw-r)!important}',
    'html.desk .sp-prog{left:var(--dw-l);right:var(--dw-r);width:auto}',
    'html.desk body.qk-open .sp-prog{left:var(--dw-l)!important;right:var(--dw-r)!important;',
    'width:auto!important}',
    'html.desk .qk-panel{right:0;top:0;bottom:0;width:var(--dw-r);max-width:none;height:auto;',
    'max-height:none;border:0;border-left:1px solid var(--line);border-radius:0;box-shadow:none;',
    'background:var(--bg-elev)}',
    'html.desk body.qk-pending .qk-panel{height:auto!important}',
    'html.desk .qk-panel .qk-thread{display:flex;flex-direction:column}',
    'html.desk .qk-panel .qk-thread > .qk-empty{margin:auto 0}',
    '}'
  ].join('');

  var style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------- 顶部条：非讲义页保留；讲义页是三分区，顶栏拆掉 ---------- */
  var bar = null, handle = null;

  if (!DESK) {
    bar = document.createElement('div');
    bar.className = 'sp-bar';
    bar.innerHTML =
      '<button class="sp-menu" title="目录与对话" aria-label="目录与对话"><i></i><i></i><i></i></button>'
      + '<div class="sp-title">'
      + (cur ? '<b>' + esc(cur.id) + '</b>　' + esc(cur.title) : esc(document.title))
      + '</div>'
      + '<div class="sp-acts">'
      + '  <button class="sp-btn sp-prev">上一讲</button>'
      + '  <button class="sp-btn sp-next">下一讲</button>'
      + '</div>';
    document.body.appendChild(bar);
  } else {
    handle = document.createElement('button');
    handle.className = 'sp-menu dk-handle';
    handle.title = '目录';
    handle.setAttribute('aria-label', '目录');
    handle.innerHTML = '<i></i><i></i><i></i>';
    document.body.appendChild(handle);
  }

  var prog = document.createElement('div');
  prog.className = 'sp-prog';
  prog.innerHTML = '<i></i>';
  document.body.appendChild(prog);
  var progBar = prog.querySelector('i');

  /* ---------- 三分区：左导航区 / 阅读画布 / 右问答区 ---------- */
  var sideEl = null, railItems = [], deskTimer = 0, railTick = 0;
  var pctEl = null, histBadge = null;
  var outEl = document.getElementById('out');

  /* 以「00-预备 / 01-讲义 / 02-课件整理」为锚算根相对路径：
     既能在本地服务下用，也能直接双击 HTML 打开。 */
  var selfRel = (function () {
    var m = path.match(/((?:00-预备|01-讲义|02-课件整理)\/.*)$/);
    return m ? m[1] : (cur && cur.href ? cur.href : path);
  })();

  function relHref(target) {
    if (!target) return '#';
    var from = selfRel.split('/');
    from.pop();
    var to = String(target).replace(/^\/+/, '').split('/');
    var i = 0;
    while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
    return new Array(from.length - i + 1).join('../') + to.slice(i).join('/');
  }

  if (DESK) {
    sideEl = document.createElement('nav');
    sideEl.className = 'dk-side';
    sideEl.setAttribute('aria-label', '课程目录与本讲结构');
    document.body.appendChild(sideEl);
  }

  function plainOf(el) {
    return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  function scrollToEl(el, off) {
    if (!el) return;
    var top = el.getBoundingClientRect().top + (window.scrollY || 0) - (off || 64);
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  function buildSide() {
    if (!sideEl || !outEl) return;
    var hs = Array.prototype.slice.call(outEl.querySelectorAll('h2')).filter(function (h) {
      return !h.closest('details, .derive');
    });

    sideEl.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'dk-head';
    var brand = document.createElement('a');
    brand.className = 'dk-brand';
    brand.href = relHref('index.html');
    brand.textContent = T.course;
    var sub = document.createElement('div');
    sub.className = 'dk-sub';
    var s1 = document.createElement('span');
    s1.textContent = flat.length + ' 讲';
    var s2 = document.createElement('span');
    s2.textContent = cur ? ('第 ' + (idx + 1) + ' 讲') : '预备';
    sub.appendChild(s1);
    sub.appendChild(s2);
    head.appendChild(brand);
    head.appendChild(sub);
    sideEl.appendChild(head);

    var tree = document.createElement('div');
    tree.className = 'dk-tree';
    railItems = [];

    function h2List(label) {
      var wrap = document.createElement('div');
      wrap.className = 'dk-h2wrap';
      var lab = document.createElement('div');
      lab.className = 'dk-h2h';
      lab.textContent = label || '本讲结构';
      wrap.appendChild(lab);
      /* 用 div 而不是 ul：ask-ai.js 的选段模式把 ul 也当正文块，
         悬停左栏会给整块列表泛青。 */
      var box = document.createElement('div');
      box.className = 'dk-h2s';
      hs.forEach(function (h) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'dk-h2';
        b.textContent = plainOf(h);
        b.addEventListener('click', function () { scrollToEl(h, 70); });
        box.appendChild(b);
        railItems.push({ el: b, h: h });
      });
      wrap.appendChild(box);
      return wrap;
    }

    /* 预备页不在 toc 里：先给「本篇结构」，下面仍保留整门课的目录。 */
    if (!cur && hs.length) {
      var own = document.createElement('div');
      own.className = 'dk-ch on own';
      var oh = document.createElement('div');
      oh.className = 'dk-chh';
      var on = document.createElement('span');
      on.className = 'dk-chn';
      on.textContent = '本篇';
      var ot = document.createElement('span');
      ot.className = 'dk-cht';
      ot.textContent = '结构';
      oh.appendChild(on);
      oh.appendChild(ot);
      own.appendChild(oh);
      own.appendChild(h2List('本篇结构'));
      tree.appendChild(own);
    }

    /* 章节手风琴：默认只展开当前章，其余折成一行标题。 */
    var chapterBoxes = [];

    T.chapters.forEach(function (ch) {
      var isCur = cur && cur.ch && cur.ch.no === ch.no;
      var box = document.createElement('div');
      box.className = 'dk-ch' + (isCur ? ' on' : '');
      var chh = document.createElement('button');
      chh.type = 'button';
      chh.className = 'dk-chh';
      chh.setAttribute('aria-expanded', 'false');
      var n = document.createElement('span');
      n.className = 'dk-chn';
      n.textContent = ch.no;
      var t = document.createElement('span');
      t.className = 'dk-cht';
      t.textContent = ch.title;
      var caret = document.createElement('span');
      caret.className = 'dk-caret';
      chh.appendChild(n);
      chh.appendChild(t);
      chh.appendChild(caret);
      box.appendChild(chh);

      var secs = document.createElement('div');
      secs.className = 'dk-secs';
      ch.sections.forEach(function (s) {
        var isOn = cur && cur.id === s.id;
        var row = document.createElement(s.href ? 'a' : 'span');
        row.className = 'dk-sec' + (isOn ? ' on' : '') + (s.href ? '' : ' off');
        if (s.href) row.href = relHref(s.href);
        if (isOn) row.setAttribute('aria-current', 'page');
        var id = document.createElement('span');
        id.className = 'dk-id';
        id.textContent = s.id;
        var st = document.createElement('span');
        st.className = 'dk-stt';
        st.textContent = s.title;
        row.appendChild(id);
        row.appendChild(st);
        secs.appendChild(row);
        if (isOn && hs.length) secs.appendChild(h2List());
      });
      box.appendChild(secs);
      tree.appendChild(box);

      chapterBoxes.push({ box: box, btn: chh });
      chh.addEventListener('click', function () {
        var wasOpen = box.classList.contains('open');
        chapterBoxes.forEach(function (c) {
          c.box.classList.remove('open');
          c.btn.setAttribute('aria-expanded', 'false');
        });
        if (!wasOpen) {
          box.classList.add('open');
          chh.setAttribute('aria-expanded', 'true');
        }
      });
      if (isCur) {
        box.classList.add('open');
        chh.setAttribute('aria-expanded', 'true');
      }
    });

    sideEl.appendChild(tree);

    var foot = document.createElement('div');
    foot.className = 'dk-foot';
    var fl = document.createElement('div');
    fl.className = 'dk-foot-l';
    var lec = document.createElement('span');
    lec.textContent = cur ? ('第 ' + (idx + 1) + ' 讲 / 共 ' + flat.length + ' 讲')
      : ('共 ' + flat.length + ' 讲');
    pctEl = document.createElement('span');
    pctEl.className = 'dk-pct';
    pctEl.textContent = '0%';
    fl.appendChild(lec);
    fl.appendChild(pctEl);

    var nav = document.createElement('div');
    nav.className = 'dk-nav';
    nav.appendChild(stepBtn('上一讲', -1));
    nav.appendChild(stepBtn('下一讲', 1));

    var hist = document.createElement('button');
    hist.type = 'button';
    hist.className = 'dk-history';
    hist.appendChild(document.createTextNode('对话记录'));
    histBadge = document.createElement('b');
    hist.appendChild(histBadge);
    hist.addEventListener('click', function () {
      if (window.mpdeHistory) window.mpdeHistory();
    });
    foot.appendChild(fl);
    foot.appendChild(nav);
    foot.appendChild(hist);
    sideEl.appendChild(foot);

    updateRail();
    updatePct();

    var onSec = tree.querySelector('.dk-sec.on');
    if (onSec) {
      requestAnimationFrame(function () {
        var tr = tree.getBoundingClientRect();
        var sr = onSec.getBoundingClientRect();
        if (sr.top - tr.top > tree.clientHeight * 0.45 || sr.bottom > tr.bottom) {
          tree.scrollTop += sr.top - tr.top - 24;
        }
      });
    }
  }

  function updateRail() {
    if (!railItems.length) return;
    var active = 0;
    for (var i = 0; i < railItems.length; i++) {
      if (railItems[i].h.getBoundingClientRect().top <= 120) active = i;
    }
    for (var j = 0; j < railItems.length; j++) {
      railItems[j].el.classList.toggle('on', j === active);
      railItems[j].el.setAttribute('aria-current', j === active ? 'true' : 'false');
    }
  }

  function updateRailSoon() {
    if (!DESK || railTick) return;
    railTick = requestAnimationFrame(function () { railTick = 0; updateRail(); });
  }

  function updatePct() {
    if (!pctEl) return;
    var h = document.documentElement.scrollHeight - window.innerHeight;
    var p = h > 0 ? Math.min(1, Math.max(0, (window.scrollY || 0) / h)) : 0;
    pctEl.textContent = Math.round(p * 100) + '%';
  }

  function refreshDesk() {
    clearTimeout(deskTimer);
    deskTimer = setTimeout(function () {
      buildSide();
    }, 200);
  }

  /* 左区收放：宽度动画到 0，正文随之在画布里重新居中。 */
  var RAIL_KEY = 'mpde.rail.off';
  function toggleRail() {
    var off = document.documentElement.classList.toggle('dk-rail-off');
    try { localStorage.setItem(RAIL_KEY, off ? '1' : '0'); } catch (e) {}
  }

  /* ---------- 抽屉：目录 / 对话 ---------- */
  var wrap = document.createElement('div');
  wrap.className = 'sp-wrap';
  var inner = '<div class="sp-scrim"></div><nav class="sp-panel" aria-label="目录与对话">'
    + '<button class="sp-close" aria-label="关闭">×</button>'
    + '<div class="sp-ph">' + esc(T.course) + '</div>'
    + '<div class="sp-tabs" role="tablist">'
    + '  <button class="sp-tab on" role="tab" aria-selected="true" data-t="doc">目录</button>'
    + '  <button class="sp-tab" role="tab" aria-selected="false" data-t="chat">对话<b></b></button>'
    + '</div>'
    + '<div class="sp-body">'
    + '  <div class="sp-pane sp-toc on" data-p="doc">'
    + '    <a class="sp-home" href="' + esc(relHref('index.html')) + '">← 课程目录</a>';
  T.chapters.forEach(function (ch) {
    inner += '<div class="sp-ch"><b>' + esc(ch.no) + '</b>' + esc(ch.title) + '</div>';
    ch.sections.forEach(function (s) {
      var cls = 'sp-it' + (cur && cur.id === s.id ? ' on' : '') + (s.href ? '' : ' off');
      var body = '<span class="n">' + esc(s.id) + '</span><span>' + esc(s.title) + '</span>';
      inner += s.href
        ? '<a class="' + cls + '" href="' + esc(relHref(s.href)) + '">' + body + '</a>'
        : '<div class="' + cls + '">' + body + '</div>';
    });
  });
  inner += '  </div>'
    + '  <div class="sp-pane sp-chat" data-p="chat"></div>'
    + '</div>'
    + '</nav>';
  wrap.innerHTML = inner;
  document.body.appendChild(wrap);

  var panel = wrap.querySelector('.sp-panel');
  var docPane = wrap.querySelector('[data-p=doc]');
  var chatPane = wrap.querySelector('[data-p=chat]');
  var tabs = Array.prototype.slice.call(wrap.querySelectorAll('.sp-tab'));
  var chatCountEl = wrap.querySelector('.sp-tab[data-t=chat] b');
  var curTab = 'doc';

  function setTab(tab) {
    curTab = tab === 'chat' ? 'chat' : 'doc';
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-t') === curTab;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    docPane.classList.toggle('on', curTab === 'doc');
    chatPane.classList.toggle('on', curTab === 'chat');
    if (curTab === 'chat' && window.mpdeChatPane) window.mpdeChatPane(chatPane);
  }

  function openDrawer(tab) {
    if (window.mpdeCloseAsk) window.mpdeCloseAsk();   // 与面板互斥
    var sbw = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.setProperty('--sbw', sbw + 'px');
    document.body.classList.add('sp-lock');
    wrap.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    setTab(tab || curTab);
    if (curTab === 'doc') {
      var on = docPane.querySelector('.sp-it.on');
      if (on) setTimeout(function () { on.scrollIntoView({ block: 'center' }); }, 240);
    }
  }

  function closeDrawer() {
    wrap.classList.remove('on');
    document.documentElement.style.overflow = '';
    document.body.classList.remove('sp-lock');
    document.body.style.removeProperty('--sbw');
  }

  function isOpen() { return wrap.classList.contains('on'); }

  function setChatCount(n) {
    chatCountEl.textContent = n > 0 ? String(n) : '';
    if (histBadge) histBadge.textContent = n > 0 ? String(n) : '';
  }

  (DESK ? handle : bar.querySelector('.sp-menu')).addEventListener('click', function () {
    /* 宽屏：左区就在页面上，把手改成收放它；窄屏：左区不存在，走抽屉。 */
    if (DESK && window.innerWidth >= 1400) { toggleRail(); return; }
    openDrawer('doc');
  });
  wrap.querySelector('.sp-scrim').addEventListener('click', closeDrawer);
  wrap.querySelector('.sp-close').addEventListener('click', closeDrawer);
  tabs.forEach(function (t) {
    t.addEventListener('click', function () { setTab(t.getAttribute('data-t')); });
  });

  window.mpdeDrawer = {
    open: openDrawer,
    close: closeDrawer,
    isOpen: isOpen,
    setChatCount: setChatCount
  };
  // 兼容旧入口
  window.mpdeHistory = function () { openDrawer('chat'); };

  /* ---------- 上一讲 / 下一讲 ---------- */
  function go(step) {
    var t = flat[idx + step];
    if (!t) return;
    if (!t.href) { toast(t.id + ' 还没写'); return; }
    location.href = relHref(t.href);
  }
  function stepBtn(label, step) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    var t = flat[idx + step];
    if (!t || !t.href) b.classList.add('off');
    b.addEventListener('click', function () {
      if (b.classList.contains('off')) { toast(t ? t.id + ' 还没写' : '没有这一讲'); return; }
      go(step);
    });
    return b;
  }
  if (bar) {
    var prevBtn = bar.querySelector('.sp-prev');
    var nextBtn = bar.querySelector('.sp-next');
    if (idx <= 0 || !flat[idx - 1]) prevBtn.classList.add('off');
    if (idx < 0 || !flat[idx + 1]) nextBtn.classList.add('off');
    prevBtn.addEventListener('click', function () { if (!prevBtn.classList.contains('off')) go(-1); });
    nextBtn.addEventListener('click', function () { if (!nextBtn.classList.contains('off')) go(1); });
  }

  /* ---------- 进度与位置记忆 ---------- */
  var key = 'mpde.pos.' + path;
  var lastKey = 'mpde.last';
  var t0 = 0;

  function savePos() {
    var y = window.scrollY || 0;
    try {
      localStorage.setItem(key, String(y));
      localStorage.setItem(lastKey, JSON.stringify({ path: path, id: cur ? cur.id : '', y: y }));
    } catch (e) {}
  }

  function onScroll() {
    var h = document.documentElement.scrollHeight - window.innerHeight;
    var p = h > 0 ? Math.min(1, (window.scrollY || 0) / h) : 0;
    progBar.style.width = (p * 100).toFixed(2) + '%';
    if (bar) {
      if (window.scrollY > 40) bar.classList.add('on');
      else bar.classList.remove('on');
    }
    updateRailSoon();
    updatePct();
    var now = Date.now();
    if (now - t0 > 400) { t0 = now; savePos(); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('beforeunload', savePos);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') savePos();
  });

  /* 回来时接着上次的位置 */
  try {
    var saved = parseInt(localStorage.getItem(key) || '0', 10);
    if (saved > 120) {
      setTimeout(function () { window.scrollTo(0, saved); }, 60);
    }
  } catch (e) {}

  /* ---------- Esc：只在这里处理，顺序 抽屉 > 面板 ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (isOpen()) { closeDrawer(); return; }
      if (window.mpdeCloseAsk) window.mpdeCloseAsk();
    }
  });

  /* ---------- toast ---------- */
  var toastEl = null, toastTimer = 0;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'sp-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
  }
  window.mpdeToast = toast;

  if (DESK) {
    try {
      if (localStorage.getItem(RAIL_KEY) === '1') {
        document.documentElement.classList.add('dk-rail-off');
      }
    } catch (e) {}
    buildSide();
    window.addEventListener('load', refreshDesk);
    if (window.MutationObserver && outEl) {
      var moOut = new MutationObserver(refreshDesk);
      moOut.observe(outEl, { childList: true, subtree: true });
      setTimeout(function () { moOut.disconnect(); }, 2500);
    }
  }

  onScroll();
  if (window.mpdeChatCount) setChatCount(window.mpdeChatCount);
})();
