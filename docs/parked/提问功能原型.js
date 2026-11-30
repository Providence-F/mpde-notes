/* 划词提问。
   静态页面里没有模型，所以这里不假装能就地回答，而是把上下文打包好：
   划一段文字或一个公式 → 浮出「问一句」→ 卡片里自动写好出处、原文、你补的问题
   → 一键复制，粘给真正的解题者。也可以先存进疑问清单，稍后一起导出。 */
(function () {
  'use strict';

  var KEY = 'mpde.questions';

  var css = ''
    + '.ask-fab{position:fixed;left:24px;bottom:24px;z-index:60;display:flex;align-items:center;gap:8px;'
    + 'background:#182130;color:#cfe3ea;border:1px solid #2b3644;border-radius:20px;padding:8px 15px;'
    + 'font:13px/1 Inter,"Segoe UI","Microsoft YaHei",sans-serif;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.45)}'
    + '.ask-fab:hover{border-color:#58C4DD;color:#58C4DD}'
    + '.ask-fab b{color:#58C4DD;font-weight:600}'
    + '.ask-pick{position:absolute;z-index:70;background:#58C4DD;color:#06222b;border:none;border-radius:5px;'
    + 'padding:6px 12px;font:13px/1 Inter,"Segoe UI","Microsoft YaHei",sans-serif;cursor:pointer;'
    + 'box-shadow:0 4px 14px rgba(0,0,0,.5);font-weight:600}'
    + '.ask-pick:hover{background:#7fd6ea}'
    + '.ask-card{position:fixed;right:24px;bottom:24px;width:400px;max-width:calc(100vw - 32px);z-index:80;'
    + 'background:#141a23;border:1px solid #2b3644;border-radius:10px;padding:16px;'
    + 'box-shadow:0 18px 50px rgba(0,0,0,.6);font:13.5px/1.7 Inter,"Segoe UI","Microsoft YaHei",sans-serif;color:#dbe4ee}'
    + '.ask-card h4{margin:0 0 10px;font-size:13px;color:#8fa0b4;font-weight:600;letter-spacing:.04em}'
    + '.ask-card .q{background:#0e131b;border-left:2px solid #58C4DD;padding:8px 12px;color:#b9c6d4;'
    + 'max-height:120px;overflow:auto;margin-bottom:10px;white-space:pre-wrap;font-size:12.5px}'
    + '.ask-card .ctx{color:#6f7d8e;font-size:12px;margin-bottom:10px}'
    + '.ask-card textarea{width:100%;height:64px;background:#0e131b;color:#e6e8eb;border:1px solid #2b3644;'
    + 'border-radius:6px;padding:8px 10px;font:13px/1.6 inherit;resize:vertical;outline:none}'
    + '.ask-card textarea:focus{border-color:#58C4DD}'
    + '.ask-row{display:flex;gap:8px;margin-top:12px;justify-content:flex-end}'
    + '.ask-card button{background:#1d2634;color:#d6dee8;border:1px solid #2b3644;border-radius:6px;'
    + 'padding:6px 14px;font:13px/1 inherit;cursor:pointer}'
    + '.ask-card button:hover{background:#243040;border-color:#3a4859}'
    + '.ask-card button.pri{background:rgba(88,196,221,.16);border-color:#58C4DD;color:#58C4DD}'
    + '.ask-list{position:fixed;left:24px;bottom:76px;width:420px;max-width:calc(100vw - 32px);'
    + 'max-height:60vh;overflow:auto;z-index:80;background:#141a23;border:1px solid #2b3644;border-radius:10px;'
    + 'padding:14px;box-shadow:0 18px 50px rgba(0,0,0,.6);font:13px/1.65 Inter,"Segoe UI","Microsoft YaHei",sans-serif;color:#dbe4ee}'
    + '.ask-list .it{border-bottom:1px solid #222a36;padding:9px 0}'
    + '.ask-list .it:last-child{border-bottom:none}'
    + '.ask-list .it q{color:#9fb0c2;display:block;font-size:12px;margin-bottom:4px}'
    + '.ask-list .it .qq{color:#e6e8eb}'
    + '.ask-list .it .ops{display:flex;gap:10px;margin-top:5px}'
    + '.ask-list .it .ops span{color:#58C4DD;cursor:pointer;font-size:12px}'
    + '.ask-list .it .ops span.del{color:#8b6a6a}'
    + '.ask-toast{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:90;'
    + 'background:#58C4DD;color:#06222b;padding:8px 18px;border-radius:20px;font:13px/1 Inter,"Segoe UI",sans-serif;font-weight:600}';

  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
  }
  function toast(txt) {
    var d = document.createElement('div');
    d.className = 'ask-toast'; d.textContent = txt;
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 1600);
  }

  /* 取选中文字所在的章节路径 */
  function sectionPath(node) {
    var el = node.nodeType === 1 ? node : node.parentElement;
    var hs = Array.prototype.slice.call(document.querySelectorAll('main h1, main h2, main h3'));
    var parts = [];
    hs.forEach(function (h) {
      var pos = h.compareDocumentPosition(el);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
        var lvl = +h.tagName.slice(1);
        parts = parts.filter(function (p) { return p.lvl < lvl; });
        parts.push({ lvl: lvl, t: h.textContent.trim() });
      }
    });
    return parts.map(function (p) { return p.t; }).join(' › ');
  }

  var pickBtn = null, card = null, listPanel = null;

  function removePick() {
    if (pickBtn) { pickBtn.remove(); pickBtn = null; }
  }

  document.addEventListener('mouseup', function (e) {
    setTimeout(function () {
      var sel = window.getSelection();
      var txt = sel ? String(sel).trim() : '';
      removePick();
      if (!txt || txt.length < 6 || txt.length > 600) return;
      var main = document.getElementById('out');
      if (!main || !main.contains(sel.anchorNode)) return;

      var r = sel.getRangeAt(0).getBoundingClientRect();
      pickBtn = document.createElement('button');
      pickBtn.className = 'ask-pick';
      pickBtn.textContent = '问一句';
      pickBtn.style.left = (window.scrollX + r.left + r.width / 2 - 30) + 'px';
      pickBtn.style.top = (window.scrollY + r.bottom + 8) + 'px';
      pickBtn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      pickBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        openCard(txt, sectionPath(sel.anchorNode));
        removePick();
      });
      document.body.appendChild(pickBtn);
    }, 10);
  });

  document.addEventListener('mousedown', function (e) {
    if (pickBtn && e.target !== pickBtn) removePick();
  });

  function openCard(quote, where) {
    if (card) card.remove();
    card = document.createElement('div');
    card.className = 'ask-card';
    card.innerHTML =
      '<h4>就这一段提问</h4>'
      + '<div class="ctx">' + (where || document.title) + '</div>'
      + '<div class="q"></div>'
      + '<textarea></textarea>'
      + '<div class="ask-row">'
      + '<button data-a="close">关闭</button>'
      + '<button data-a="save">存进清单</button>'
      + '<button class="pri" data-a="copy">复制提问</button>'
      + '</div>';
    card.querySelector('.q').textContent = quote;
    card.querySelector('textarea').value = '这里没看懂，能不能详细讲讲？';

    function build() {
      var q = card.querySelector('textarea').value.trim();
      return '【出处】' + document.title.replace(/\s*·.*$/, '') + ' › ' + (where || '')
        + '\n【原文】' + quote
        + '\n【我的问题】' + q;
    }

    card.querySelector('[data-a=close]').addEventListener('click', function () { card.remove(); card = null; });
    card.querySelector('[data-a=save]').addEventListener('click', function () {
      var list = load();
      list.push({ doc: document.title, where: where, quote: quote, q: card.querySelector('textarea').value.trim(), ts: Date.now() });
      save(list);
      renderFab();
      toast('已存进疑问清单');
      card.remove(); card = null;
    });
    card.querySelector('[data-a=copy]').addEventListener('click', function () {
      copyText(build());
    });

    document.body.appendChild(card);
  }

  function copyText(txt) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('已复制，粘给老师即可'); }
      catch (e) { toast('复制失败，请手动选中'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast('已复制，粘给老师即可'); }, fallback);
    } else fallback();
  }

  /* 疑问清单 */
  var fab = null;
  function renderFab() {
    var n = load().length;
    if (!fab) {
      fab = document.createElement('button');
      fab.className = 'ask-fab';
      fab.addEventListener('click', toggleList);
      document.body.appendChild(fab);
    }
    fab.innerHTML = '疑问 <b>' + n + '</b>';
    fab.style.display = n ? 'flex' : 'none';
    if (!n && listPanel) { listPanel.remove(); listPanel = null; }
  }

  function toggleList() {
    if (listPanel) { listPanel.remove(); listPanel = null; return; }
    var list = load();
    listPanel = document.createElement('div');
    listPanel.className = 'ask-list';
    var html = '<h4 style="margin:0 0 8px;font-size:13px;color:#8fa0b4">疑问清单（' + list.length + '）</h4>';
    list.forEach(function (it, i) {
      html += '<div class="it"><q>' + esc(it.quote.slice(0, 90)) + (it.quote.length > 90 ? '…' : '') + '</q>'
        + '<div class="qq">' + esc(it.q) + '</div>'
        + '<div class="ops"><span data-c="' + i + '">复制</span><span class="del" data-d="' + i + '">删除</span></div></div>';
    });
    html += '<div class="ops" style="display:flex;gap:14px;margin-top:12px">'
      + '<span data-x="export" style="color:#58C4DD;cursor:pointer;font-size:12.5px">导出为 Markdown</span>'
      + '<span data-x="clear" style="color:#8b6a6a;cursor:pointer;font-size:12.5px">清空</span></div>';
    listPanel.innerHTML = html;
    listPanel.addEventListener('click', function (e) {
      var t = e.target;
      if (t.dataset.c !== undefined) {
        var it = load()[+t.dataset.c];
        copyText('【出处】' + it.doc + ' › ' + (it.where || '') + '\n【原文】' + it.quote + '\n【我的问题】' + it.q);
      } else if (t.dataset.d !== undefined) {
        var l = load(); l.splice(+t.dataset.d, 1); save(l); renderFab();
        listPanel.remove(); listPanel = null; toggleList();
      } else if (t.dataset.x === 'export') {
        exportMd(load());
      } else if (t.dataset.x === 'clear') {
        if (confirm('清空全部疑问？')) { save([]); renderFab(); listPanel.remove(); listPanel = null; }
      }
    });
    document.body.appendChild(listPanel);
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function exportMd(list) {
    var md = '# 疑问清单\n\n';
    list.forEach(function (it, i) {
      md += '## ' + (i + 1) + '. ' + (it.where || it.doc) + '\n\n'
        + '> ' + it.quote.replace(/\n/g, '\n> ') + '\n\n'
        + it.q + '\n\n---\n\n';
    });
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '疑问清单.md';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  renderFab();
})();
