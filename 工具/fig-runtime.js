/* 交互图的公共运行时（纯 Canvas 2D，无依赖）。各讲只写图本身，
   用 MPDE.fig('f2', {...}) 注册。由 build.py 自动注入。
   每张图是 <figure class="fig" data-fig="ID">，注册后就地渲染。

   为了让观感接近 3B1B 那种"丝滑"，这里做了四件事：
   1. 所有参数都走缓动：滑块改的是目标值，画面每帧向目标靠拢，不会瞬跳。
   2. 入图生长：滚到可见位置时，曲线从左往右画出来，文字随后淡入。
   3. 线条统一圆头、圆角连接，主曲线带一点辉光；网格极淡，不抢视线。
   4. 只有一个全局 rAF，只有在"还在动"或"在播"时才重绘，避免空转。

   配色取自 manim：蓝 #58C4DD、黄 #F4D345、红 #FC6255、绿 #83C167。 */
(function () {
  'use strict';

  var C = {
    grid: 'rgba(255,255,255,.055)', grid2: 'rgba(255,255,255,.09)',
    axis: '#39465a', curve: '#58C4DD', curve2: '#83C167', warn: '#FC6255',
    hi: '#F4D345', ghost: '#38424f', text: '#cfd8e3', dim: '#7f8b9b', faint: '#5d6979'
  };

  /* ---------------- 基础工具 ---------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function mix(c1, c2, t) {
    return 'rgb(' + Math.round(lerp(c1[0], c2[0], t)) + ',' +
      Math.round(lerp(c1[1], c2[1], t)) + ',' + Math.round(lerp(c1[2], c2[2], t)) + ')';
  }
  // 深底热力色：暗蓝 → 青 → 近白
  function heat(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? mix([18, 26, 42], [88, 196, 221], t / 0.5)
      : mix([88, 196, 221], [236, 251, 255], (t - 0.5) / 0.5);
  }
  function fmt(v, d) {
    if (Math.abs(v) < 1e-9) v = 0;
    return v.toFixed(d === undefined ? 2 : d);
  }

  function stroke(ctx, pts, color, wd, opt) {
    if (!pts || pts.length < 2) return;
    opt = opt || {};
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = wd;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (opt.dash) ctx.setLineDash(opt.dash);
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;
    if (opt.glow) { ctx.shadowColor = opt.glow; ctx.shadowBlur = opt.blur || 10; }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.restore();
  }

  function dot(ctx, x, y, r, color, glow) {
    ctx.save();
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 12; }
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832);
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }

  function text(ctx, str, x, y, color, size, align, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.font = (size || 12.5) + 'px Inter,"Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  // 按进度把一条曲线画出来（0→1 从左到右生长）
  function grow(ctx, pts, prog, color, wd, opt) {
    if (prog <= 0 || !pts.length) return;
    var n = Math.max(2, Math.round(pts.length * clamp(prog, 0, 1)));
    stroke(ctx, pts.slice(0, n), color, wd, opt);
  }

  // 极淡的水平网格，给图一点"纸面"感
  function hgrid(ctx, x0, x1, y0, y1, rows, alpha) {
    for (var i = 0; i <= rows; i++) {
      var y = y0 + (y1 - y0) * i / rows;
      stroke(ctx, [[x0, y], [x1, y]], C.grid, 1, { alpha: alpha === undefined ? 1 : alpha });
    }
  }

  var REG = window.__FIGS__ || (window.__FIGS__ = {});
  window.MPDE = {
    C: C,
    // 各讲的图是独立 IIFE，拿不到这里的私有函数，所以显式挂出来
    u: { clamp: clamp, lerp: lerp, easeOut: easeOut, mix: mix, heat: heat,
         fmt: fmt, stroke: stroke, dot: dot, text: text, grow: grow, hgrid: hgrid },
    fig: function (id, def) {
      REG[id] = def;
      // 图可能是先于注册出现的（运行时先跑、图后注册），这里补一次装配
      var els = document.querySelectorAll('figure.fig[data-fig="' + id + '"]');
      for (var i = 0; i < els.length; i++) {
        if (!els[i].__mpdeInit) { els[i].__mpdeInit = 1; setup(els[i]); }
      }
    }
  };

  /* ---------------- 装配与主循环 ---------------- */
  var insts = [];

  function setup(el) {
    var def = REG[el.getAttribute('data-fig')];
    if (!def) return;
    var cv = el.querySelector('canvas');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    var box = el.querySelector('.fig-c');
    var target = def.init(), cur = {};
    for (var k in target) cur[k] = target[k];

    var inst = {
      el: el, def: def, cv: cv, ctx: ctx, target: target, cur: cur,
      W: 0, H: 0, playing: false, ap: 0, apStart: 0, seen: false,
      dirty: true, timeInput: null, playBtn: null
    };

    function size() {
      var w = el.clientWidth - 36;
      if (w < 60) w = 600;
      var h = Math.min(Math.round(w * (def.hRatio || 0.72)), 580);
      inst.W = w; inst.H = h;
      var dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      inst.dirty = true;
    }

    function syncPlay() {
      if (!inst.playBtn) return;
      inst.playBtn.textContent = inst.playing ? '⏸ 暂停' : '▶ 播放';
      inst.playBtn.className = inst.playing ? 'on' : '';
    }

    (def.ctrl || []).forEach(function (c) {
      var lab = document.createElement('label');
      var nm = document.createElement('span'); nm.textContent = c.label;
      var inp = document.createElement('input');
      inp.type = 'range'; inp.min = c.min; inp.max = c.max; inp.step = c.step; inp.value = target[c.k];
      inp.addEventListener('input', function () {
        target[c.k] = parseFloat(inp.value);
        if (def.time && c.k === 't') { inst.playing = false; syncPlay(); cur.t = target.t; }
        inst.dirty = true;
      });
      lab.appendChild(nm); lab.appendChild(inp);
      box.appendChild(lab);
      if (c.k === 't') inst.timeInput = inp;
    });

    if (def.time) {
      inst.playBtn = document.createElement('button');
      inst.playBtn.addEventListener('click', function () {
        inst.playing = !inst.playing; syncPlay();
      });
      box.insertBefore(inst.playBtn, box.firstChild);
      syncPlay();
    }

    (def.toggles || []).forEach(function (t) {
      var lab = document.createElement('label');
      var inp = document.createElement('input');
      inp.type = 'checkbox'; inp.checked = !!target[t[0]];
      inp.addEventListener('change', function () { target[t[0]] = inp.checked ? 1 : 0; inst.dirty = true; });
      lab.appendChild(inp);
      var sp = document.createElement('span'); sp.textContent = t[1];
      lab.appendChild(sp); box.appendChild(lab);
    });

    // 互斥的分段按钮：def.btns = [{ k:'mode', items:[{label:'甲',v:0},{label:'乙',v:1}] }]
    (def.btns || []).forEach(function (grp) {
      var wrap = document.createElement('span');
      wrap.className = 'fig-btns';
      (grp.items || []).forEach(function (it) {
        var btn = document.createElement('button');
        btn.textContent = it.label;
        btn.addEventListener('click', function () {
          target[grp.k] = it.v;
          Array.prototype.forEach.call(wrap.querySelectorAll('button'), function (x) {
            x.className = (x === btn) ? 'on' : '';
          });
          inst.dirty = true;
        });
        if (target[grp.k] === it.v) btn.className = 'on';
        wrap.appendChild(btn);
      });
      box.appendChild(wrap);
    });

    if (def.drag) {
      var dragging = false;
      function pos(ev) {
        var r = cv.getBoundingClientRect();
        var p = ev.touches ? ev.touches[0] : ev;
        return { x: (p.clientX - r.left) * (inst.W / r.width), y: (p.clientY - r.top) * (inst.H / r.height) };
      }
      function down(ev) {
        dragging = true;
        var p = pos(ev); def.drag(target, p.x, p.y, inst.W, inst.H);
        inst.dirty = true; ev.preventDefault();
      }
      function move(ev) {
        if (!dragging) return;
        var p = pos(ev); def.drag(target, p.x, p.y, inst.W, inst.H);
        inst.dirty = true; ev.preventDefault();
      }
      cv.addEventListener('mousedown', down);
      cv.addEventListener('touchstart', down, { passive: false });
      window.addEventListener('mousemove', move);
      cv.addEventListener('touchmove', move, { passive: false });
      window.addEventListener('mouseup', function () { dragging = false; });
      window.addEventListener('touchend', function () { dragging = false; });
      cv.style.cursor = 'grab';
    }

    if (window.ResizeObserver) {
      new ResizeObserver(function () { size(); }).observe(el);
    } else {
      window.addEventListener('resize', function () { size(); });
    }
    size();
    insts.push(inst);
  }

  Array.prototype.forEach.call(document.querySelectorAll('figure.fig[data-fig]'), setup);

  // 入图才开始生长
  if (window.IntersectionObserver) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        for (var i = 0; i < insts.length; i++) {
          if (insts[i].el === en.target && !insts[i].seen) {
            insts[i].seen = true;
            insts[i].apStart = performance.now();
            insts[i].dirty = true;
          }
        }
      });
    }, { threshold: 0.22 });
    insts.forEach(function (i) { io.observe(i.el); });
  } else {
    insts.forEach(function (i) { i.seen = true; i.ap = 1; });
  }

  var last = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;

    for (var i = 0; i < insts.length; i++) {
      var inst = insts[i], def = inst.def, tgt = inst.target, cur = inst.cur;
      var moving = false;

      if (inst.seen && inst.ap < 1) {
        inst.ap = clamp((now - inst.apStart) / 900, 0, 1);
        moving = true;
      }

      if (inst.playing) {
        tgt.t += dt * 0.085;
        if (tgt.t > 1) tgt.t -= 1;
        cur.t = tgt.t;
        if (inst.timeInput) inst.timeInput.value = tgt.t;
        moving = true;
      }

      for (var k in tgt) {
        if (k === 't') continue;
        var d = tgt[k] - cur[k];
        if (Math.abs(d) > 1e-4) {
          cur[k] += d * Math.min(1, dt * 11);
          moving = true;
        } else cur[k] = tgt[k];
      }

      if (moving || inst.dirty) {
        inst.ctx.clearRect(0, 0, inst.W, inst.H);
        try { def.draw(inst.ctx, inst.W, inst.H, cur, inst.ap); } catch (e) {}
        inst.dirty = false;
      }
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
