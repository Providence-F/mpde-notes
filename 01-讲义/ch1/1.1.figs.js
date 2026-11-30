/* 1.1 讲义的交互图。纯 Canvas 2D，无依赖。
   每张图是 <figure class="fig" data-fig="ID">，由本文件就地渲染。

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

  /* ---------------- f2 邻居的平均 ---------------- */
  var f2 = {
    hRatio: 0.54,
    init: function () { return { T1: 0.25, T2: 0.80, T3: 0.40 }; },
    ctrl: [
      { k: 'T1', min: 0, max: 1, step: 0.01, label: '左邻' },
      { k: 'T2', min: 0, max: 1, step: 0.01, label: '本点' },
      { k: 'T3', min: 0, max: 1, step: 0.01, label: '右邻' }
    ],
    draw: function (ctx, W, H, s, ap) {
      var pad = 40, top = 26, base = H - 44;
      var xs = [W * 0.22, W * 0.5, W * 0.78];
      var vals = [s.T1, s.T2, s.T3];
      var yv = function (v) { return base - v * (base - top); };
      var avg = (s.T1 + s.T3) / 2;
      var e = easeOut(ap);

      hgrid(ctx, pad - 14, W - pad + 14, top, base, 4, .7);
      stroke(ctx, [[pad - 14, base], [W - pad + 14, base]], C.axis, 1.2);

      // 平均线：从左边展开
      var avgY = yv(avg);
      grow(ctx, [[pad - 10, avgY], [W - pad + 10, avgY]], e, C.hi, 1.5, { dash: [6, 5], alpha: .85 });

      // 三根竖线
      for (var i = 0; i < 3; i++) {
        var h = (base - yv(vals[i])) * e;
        var col = i === 1 ? C.curve : '#4d5b6e';
        stroke(ctx, [[xs[i], base], [xs[i], base - h]], col, i === 1 ? 3 : 2.2, { alpha: i === 1 ? 1 : .8 });
        dot(ctx, xs[i], base - h, i === 1 ? 5.5 : 4.5, col, i === 1 ? 'rgba(88,196,221,.55)' : null);
      }

      // 差值箭头
      var d = s.T2 - avg, y1 = yv(s.T2), y2 = avgY;
      if (Math.abs(y1 - y2) > 2 && ap > .55) {
        var col2 = d > 0 ? C.warn : C.curve2;
        var dir = d > 0 ? 1 : -1;
        var a2 = easeOut((ap - .55) / .45);
        stroke(ctx, [[xs[1], y1], [xs[1], y1 + (y2 - y1) * a2]], col2, 2, { alpha: .95 });
        var ay = y2 - dir * 1;
        ctx.save();
        ctx.fillStyle = col2;
        ctx.beginPath();
        ctx.moveTo(xs[1], ay);
        ctx.lineTo(xs[1] - 5.5, ay - dir * 9);
        ctx.lineTo(xs[1] + 5.5, ay - dir * 9);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      var fade = clamp((ap - .45) / .55, 0, 1);
      text(ctx, '邻居的平均 ' + fmt(avg), W - pad + 4, avgY - 13, C.hi, 12, 'right', fade * .95);
      text(ctx, '本点 ' + fmt(s.T2), xs[1], y1 - 18, C.curve, 12, 'center', fade);
      text(ctx, '比平均' + (d > 0 ? '高 ' : '低 ') + fmt(Math.abs(d)), W / 2, 14, C.dim, 12.5, 'center', fade);
    }
  };

  /* ---------------- f3 离散到连续 ---------------- */
  var U3 = function (x) { return 0.5 + 0.30 * Math.cos(2 * Math.PI * x) + 0.09 * Math.cos(6 * Math.PI * x + 0.9); };
  var D2U3 = function (x) {
    return -0.30 * 4 * Math.PI * Math.PI * Math.cos(2 * Math.PI * x)
      - 0.09 * 36 * Math.PI * Math.PI * Math.cos(6 * Math.PI * x + 0.9);
  };

  var f3 = {
    hRatio: 0.58,
    init: function () { return { N: 20, x0: 0.5 }; },
    ctrl: [{ k: 'N', min: 3, max: 80, step: 1, label: '采样点数' }],
    drag: function (s, mx, W) { s.x0 = clamp(mx / W, 0.18, 0.82); },
    draw: function (ctx, W, H, s, ap) {
      var pad = 34, top = 26, base = H - 54;
      var X = function (x) { return pad + x * (W - 2 * pad); };
      var Y = function (v) { return base - (v - 0.1) / 0.85 * (base - top); };
      var e = easeOut(ap);

      hgrid(ctx, pad, W - pad, top, base, 4, .55);
      stroke(ctx, [[pad, base], [W - pad, base]], C.axis, 1.2);

      // 真曲线：粗、淡，作为"背景真相"
      var truth = [];
      for (var i = 0; i <= 240; i++) truth.push([X(i / 240), Y(U3(i / 240))]);
      grow(ctx, truth, e, C.ghost, 7, { alpha: .9 });

      var N = Math.max(2, Math.round(s.N)), h = 1 / (N - 1);
      var poly = [];
      for (var j = 0; j < N; j++) poly.push([X(j * h), Y(U3(j * h))]);
      grow(ctx, poly, clamp((e - .15) / .85, 0, 1), C.curve, 2, { glow: 'rgba(88,196,221,.35)' });
      if (e > .5) {
        for (var k2 = 0; k2 < N; k2++) dot(ctx, poly[k2][0], poly[k2][1], 2.1, C.curve);
      }

      if (ap < .8) return;
      var x0 = clamp(s.x0, h, 1 - h);
      var a = U3(x0 - h), b = U3(x0), c = U3(x0 + h);
      var chordY = (a + c) / 2;
      stroke(ctx, [[X(x0 - h), Y(a)], [X(x0 + h), Y(c)]], C.hi, 2, { alpha: .95 });
      stroke(ctx, [[X(x0), Y(b)], [X(x0), Y(chordY)]], C.hi, 1.4, { dash: [4, 4], alpha: .9 });
      dot(ctx, X(x0), Y(b), 6, C.curve, 'rgba(88,196,221,.5)');
      dot(ctx, X(x0), Y(chordY), 4.4, C.hi);

      var fade = clamp((ap - .8) / .2, 0, 1);
      var sd = (c - 2 * b + a) / (h * h), tr = D2U3(x0);
      text(ctx, '二阶差分 ' + fmt(sd, 1), pad, H - 26, C.hi, 12.5, 'left', fade);
      text(ctx, 'u″ ' + fmt(tr, 1), pad + 124, H - 26, C.dim, 12.5, 'left', fade);
      text(ctx, 'h = ' + fmt(h), W - pad, H - 26, C.dim, 12, 'right', fade);
      text(ctx, '拖这条竖线换位置', pad, 14, C.faint, 11.5, 'left', fade * .9);
    }
  };

  /* ---------------- f5 1/r 的平均值性质 ---------------- */
  var f5cache = null;

  var f5 = {
    hRatio: 0.84,
    init: function () { return { rho: 0.17, px: 0.62, py: -0.38 }; },
    ctrl: [{ k: 'rho', min: 0.08, max: 0.34, step: 0.005, label: '球面半径' }],
    drag: function (s, mx, my, W, H) {
      var cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 30;
      var x = (mx - cx) / R, y = -(my - cy) / R;
      var r = Math.hypot(x, y);
      if (r < 0.18) r = 0.18;
      if (r > 1.02) { x *= 1.02 / r; y *= 1.02 / r; }
      s.px = x; s.py = y;
    },
    draw: function (ctx, W, H, s, ap) {
      var cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 30;
      var e = easeOut(ap);

      // 热力图只在尺寸变化时重算一次
      if (!f5cache || f5cache.w !== W) {
        var N = 140, img = ctx.createImageData(N, N);
        for (var iy = 0; iy < N; iy++) {
          for (var ix = 0; ix < N; ix++) {
            var x = (ix / (N - 1) * 2 - 1) * 1.25, y = (1 - iy / (N - 1) * 2) * 1.25;
            var r = Math.hypot(x, y), v = 1 / Math.max(r, 0.10);
            var u = Math.min(1, Math.log(v) / Math.log(9.5));
            var col = heat(u).match(/\d+/g);
            var o = (iy * N + ix) * 4;
            img.data[o] = +col[0]; img.data[o + 1] = +col[1]; img.data[o + 2] = +col[2]; img.data[o + 3] = 255;
          }
        }
        var tmp = document.createElement('canvas'); tmp.width = tmp.height = N;
        tmp.getContext('2d').putImageData(img, 0, 0);
        f5cache = { c: tmp, w: W };
      }

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R * e, 0, 6.2832); ctx.clip();
      ctx.globalAlpha = clamp(e * 1.2, 0, 1);
      ctx.drawImage(f5cache.c, cx - R * 1.25 * e, cy - R * 1.25 * e, R * 2.5 * e, R * 2.5 * e);
      ctx.restore();

      // 等高环
      ctx.save();
      for (var rf = 0.25; rf <= 1.0; rf += 0.25) {
        ctx.beginPath(); ctx.arc(cx, cy, R * rf * e, 0, 6.2832);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.05 + 0.05 * (1 - rf)) + ')';
        ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();

      if (ap < .55) return;
      var fade = clamp((ap - .55) / .45, 0, 1);
      var px = s.px, py = s.py, rp = Math.hypot(px, py);
      var PX = cx + px * R, PY = cy - py * R;
      var PR = (s.rho / rp) * R;

      // 虚线圆缓慢转动，让画面有"活着"的感觉
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -(performance.now() / 90) % 11;
      ctx.beginPath(); ctx.arc(PX, PY, PR, 0, 6.2832);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * fade) + ')';
      ctx.lineWidth = 1.6; ctx.stroke();
      ctx.restore();
      dot(ctx, PX, PY, 5.2, '#ffffff', 'rgba(255,255,255,.55)');

      var M = 1024, sum = 0, bad = false;
      for (var a = 0; a < M; a++) {
        var z = 1 - 2 * (a + 0.5) / M;
        var rr2 = Math.sqrt(Math.max(0, 1 - z * z));
        var th = a * 2.399963229728653;
        var qx = px + s.rho * rr2 * Math.cos(th);
        var qy = py + s.rho * rr2 * Math.sin(th);
        var qz = s.rho * z;
        var qr = Math.sqrt(qx * qx + qy * qy + qz * qz);
        if (qr < 0.13) { bad = true; break; }
        sum += 1 / qr;
      }
      var here = 1 / rp, avg = bad ? null : sum / M;

      // 读数块
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(8,12,18,.82)';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(12, 12, 218, 70, 7); else ctx.rect(12, 12, 218, 70);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();

      text(ctx, 'P 点 1/r = ' + fmt(here, 3), 22, 33, '#eafaff', 12.5, 'left', fade);
      text(ctx, '球面平均 = ' + (bad ? '—' : fmt(avg, 3)), 22, 52, '#eafaff', 12.5, 'left', fade);
      if (!bad) text(ctx, '相差 ' + fmt(Math.abs(avg - here) / here * 100, 2) + '%', 22, 71, C.curve, 12, 'left', fade);
      text(ctx, '拖动白点换个位置', W - 14, H - 12, 'rgba(255,255,255,.5)', 11.5, 'right', fade);
    }
  };

  /* ---------------- f6 三个方程 ---------------- */
  var PHI = function (x) { return Math.sin(Math.PI * x) * Math.exp(-Math.pow((x - 0.5) / 0.11, 2)); };
  var PHIO = function (x) { var y = ((x % 2) + 2) % 2; return y <= 1 ? PHI(y) : -PHI(2 - y); };
  var F6C = null, F6LAP = null;

  function f6coef() {
    if (F6C) return F6C;
    F6C = [];
    for (var n = 1; n <= 40; n++) {
      var bi = 0, NS = 600;
      for (var m = 0; m < NS; m++) bi += PHI((m + 0.5) / NS) * Math.sin(n * Math.PI * (m + 0.5) / NS);
      F6C.push(2 * bi / NS);
    }
    return F6C;
  }
  function lapSolve(N) {
    var g = new Float64Array(N * N);
    for (var i = 0; i < N; i++) g[i] = 1;
    var h = new Float64Array(N * N);
    for (var it = 0; it < 700; it++) {
      h.set(g);
      for (var y = 1; y < N - 1; y++) {
        for (var x = 1; x < N - 1; x++) {
          g[y * N + x] = 0.25 * (h[(y - 1) * N + x] + h[(y + 1) * N + x] + h[y * N + x - 1] + h[y * N + x + 1]);
        }
      }
    }
    return { g: g, N: N };
  }

  var f6 = {
    hRatio: 1.06,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    draw: function (ctx, W, H, s, ap) {
      var pad = 30, top0 = 6, gap = 14;
      var rowH = (H - 2 * top0 - 2 * gap) / 3;
      var X = function (x) { return pad + x * (W - 2 * pad); };
      var co = f6coef();
      var fade = clamp((ap - .2) / .8, 0, 1);

      for (var i = 0; i < 2; i++) {
        var y0 = top0 + i * (rowH + gap);
        var base = y0 + rowH - 10;
        var amp = (rowH - 42) * 0.92;

        hgrid(ctx, pad, W - pad, y0 + 20, base, 2, .5);
        stroke(ctx, [[pad, base], [W - pad, base]], C.axis, 1);

        if (i === 0) {
          var cw = 0.42 * s.t, pt = [];
          for (var k = 0; k <= 180; k++) {
            var x = k / 180;
            pt.push([X(x), base - 0.5 * (PHIO(x - cw) + PHIO(x + cw)) * amp]);
          }
          grow(ctx, pt, clamp((ap - .1) * 1.4, 0, 1), C.curve, 2.2,
            { glow: 'rgba(88,196,221,.35)' });
        } else {
          var pts2 = [];
          for (var k2 = 0; k2 <= 180; k2++) {
            var x2 = k2 / 180, v = 0;
            for (var n = 1; n <= 40; n++) {
              v += co[n - 1] * Math.sin(n * Math.PI * x2) * Math.exp(-0.14 * n * n * Math.PI * Math.PI * s.t);
            }
            pts2.push([X(x2), base - v * amp]);
          }
          grow(ctx, pts2, clamp((ap - .1) * 1.4, 0, 1), C.warn, 2.2, { glow: 'rgba(252,98,85,.32)' });

          var ghost = [];
          for (var k3 = 0; k3 <= 180; k3++) {
            var x3 = k3 / 180;
            ghost.push([X(x3), base - PHI(x3) * amp]);
          }
          grow(ctx, ghost, clamp((ap - .1) * 1.4, 0, 1), C.ghost, 1.4, { dash: [5, 5], alpha: .85 });
        }
      }

      text(ctx, '波动  u\u209C\u209C = a²Δu', pad, top0 + 12, C.curve, 12.5, 'left', fade);
      text(ctx, '热传导  u\u209C = a²Δu', pad, top0 + rowH + gap + 12, C.warn, 12.5, 'left', fade);
      text(ctx, '灰虚线＝初始', W - pad, top0 + rowH + gap + 12, C.dim, 11.5, 'right', fade * .9);

      if (ap < .45) return;
      var f2b = clamp((ap - .45) / .55, 0, 1);
      var y3 = top0 + 2 * (rowH + gap);
      var sq = Math.min(rowH - 26, 118);
      var ox = pad, oy = y3 + 24;
      if (!F6LAP) F6LAP = lapSolve(44);
      var L = F6LAP, cell = sq / L.N;

      ctx.save();
      ctx.globalAlpha = f2b;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(ox, oy, sq, sq, 4); else ctx.rect(ox, oy, sq, sq);
      ctx.clip();
      for (var iy = 0; iy < L.N; iy++) {
        for (var ix = 0; ix < L.N; ix++) {
          ctx.fillStyle = heat(L.g[iy * L.N + ix]);
          ctx.fillRect(ox + ix * cell, oy + iy * cell, cell + 0.7, cell + 0.7);
        }
      }
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = f2b;
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(ox, oy, sq, sq, 4); else ctx.rect(ox, oy, sq, sq);
      ctx.stroke();
      ctx.restore();

      var tx = ox + sq + 18, ty = oy + 14;
      text(ctx, '拉普拉斯  Δu = 0', tx, ty, '#c9b8e6', 12.5, 'left', f2b);
      text(ctx, '边界：上边 1，其余 0', tx, ty + 22, C.dim, 11.5, 'left', f2b * .95);
      text(ctx, '内部由边界定死', tx, ty + 42, C.dim, 11.5, 'left', f2b * .95);
      text(ctx, '不随时间变', tx, ty + 62, C.dim, 11.5, 'left', f2b * .95);
    }
  };

  /* ---------------- f7 线性叠加 ---------------- */
  var f7 = {
    hRatio: 0.54,
    time: true,
    init: function () { return { t: 0, m1: 1, m3: 1 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    toggles: [['m1', '解 1'], ['m3', '解 2']],
    draw: function (ctx, W, H, s, ap) {
      var pad = 32, top = 26, bot = H - 42;
      var mid = (top + bot) / 2, amp = (bot - top) / 2 - 6;
      var X = function (x) { return pad + x * (W - 2 * pad); };
      var Y = function (v) { return mid - v * amp / 1.58; };
      var e = easeOut(ap);
      var fade = clamp((ap - .3) / .7, 0, 1);

      hgrid(ctx, pad, W - pad, top, bot, 4, .5);
      stroke(ctx, [[pad, mid], [W - pad, mid]], C.axis, 1);

      var w = 2 * Math.PI * 0.55 * s.t;
      var u1 = function (x) { return Math.sin(Math.PI * x) * Math.cos(w); };
      var u3 = function (x) { return 0.55 * Math.sin(2 * Math.PI * x) * Math.cos(2 * w); };

      function pts(fn) {
        var a = [];
        for (var k = 0; k <= 200; k++) { var x = k / 200; a.push([X(x), Y(fn(x))]); }
        return a;
      }

      if (s.m1 > .5) grow(ctx, pts(u1), e, C.curve, 1.7, { dash: [7, 5], alpha: .95 });
      if (s.m3 > .5) grow(ctx, pts(u3), e, C.curve2, 1.7, { dash: [7, 5], alpha: .95 });
      if (s.m1 > .5 && s.m3 > .5) {
        grow(ctx, pts(function (x) { return u1(x) + u3(x); }), e, C.hi, 2.6,
          { glow: 'rgba(244,211,69,.35)' });
      }

      text(ctx, 't = ' + fmt(s.t), W - pad, H - 14, C.dim, 12, 'right', fade);
      text(ctx, '虚线：两个解　实线：它们的和', pad, H - 14, C.dim, 12, 'left', fade);
    }
  };

  var REG = { f2: f2, f3: f3, f5: f5, f6: f6, f7: f7 };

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
