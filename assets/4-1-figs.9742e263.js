/* 4.1 的交互图：
   f1 把函数看成向量：上排是两条正弦曲线与离散采样点，下排是它们的逐点乘积与正负面积
   f2 正弦基拼出目标函数：左侧看部分和如何逼近 f(x)=x（带吉布斯尖峰）与三角波，右侧看频谱 |c_n|
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid, mtext = U.mtext;

  /* 把曲线按符号切段并填色：正的填 colPos，负的填 colNeg */
  function fillSigned(ctx, f, X, Y, x0, x1, colPos, colNeg, n) {
    n = n || 420;
    var i, pts = [], prev = null, prevX = x0;

    function flush(seg, positive) {
      if (seg.length < 2) return;
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = positive ? colPos : colNeg;
      ctx.beginPath();
      ctx.moveTo(seg[0][0], seg[0][1]);
      for (var j = 1; j < seg.length; j++) ctx.lineTo(seg[j][0], seg[j][1]);
      ctx.lineTo(seg[seg.length - 1][0], Y(0));
      ctx.lineTo(seg[0][0], Y(0));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (i = 0; i <= n; i++) {
      var x = x0 + (x1 - x0) * i / n;
      var y = f(x);
      var pos = y >= 0;
      if (prev === null) { pts = [[X(x), Y(y)]]; }
      else if (pos !== prev) {
        var xm = prevX + (x - prevX) * Math.abs(f(prevX)) / (Math.abs(f(prevX)) + Math.abs(y) + 1e-12);
        pts.push([X(xm), Y(0)]);
        flush(pts, prev);
        pts = [[X(xm), Y(0)], [X(x), Y(y)]];
      } else {
        pts.push([X(x), Y(y)]);
      }
      prev = pos; prevX = x;
    }
    flush(pts, prev);
  }

  /* ---------------- f1：函数当向量，采样点积变积分 ---------------- */
  var f1 = {
    hRatio: 0.68,
    init: function () { return { m: 1, n: 2, N: 14, showBars: 1 }; },
    ctrl: [
      { k: 'm', min: 1, max: 4, step: 1, label: '模态 m' },
      { k: 'n', min: 1, max: 4, step: 1, label: '模态 n' },
      { k: 'N', min: 8, max: 40, step: 2, label: '采样点数 N' }
    ],
    toggles: [['showBars', '显示离散采样点积']],
    draw: function (ctx, W, H, s) {
      var pad = 54, x0 = pad, x1 = W - pad;
      var m = Math.round(s.m), n = Math.round(s.n), N = Math.round(s.N);
      var X = function (v) { return x0 + v * (x1 - x0); };

      /* 上区：两个待乘的正弦函数 */
      var topY0 = 32, topY1 = Math.round(H * 0.42);
      var yc1 = (topY0 + topY1) / 2, amp1 = (topY1 - topY0) * 0.40;
      var Y1 = function (v) { return yc1 - v * amp1; };

      hgrid(ctx, x0, x1, topY0, topY1, 2, 0.25);
      stroke(ctx, [[x0, yc1], [x1, yc1]], C.axis, 1);
      text(ctx, '0', x0 - 12, yc1, C.faint, 10.5, 'right');
      text(ctx, 'l', x1 + 8, yc1, C.faint, 10.5, 'left');

      var ptsM = [], ptsN = [], i, vv;
      for (i = 0; i <= 260; i++) {
        vv = i / 260;
        ptsM.push([X(vv), Y1(Math.sin(m * Math.PI * vv))]);
        ptsN.push([X(vv), Y1(Math.sin(n * Math.PI * vv))]);
      }
      stroke(ctx, ptsM, C.curve, 2.2, { alpha: 0.9 });
      stroke(ctx, ptsN, C.hi, 2.0, { dash: m === n ? [6, 4] : null, alpha: 0.9 });

      /* 离散采样小圆点与竖杆 */
      if (s.showBars) {
        for (i = 1; i <= N; i++) {
          var xi = (i - 0.5) / N;
          var ym = Math.sin(m * Math.PI * xi);
          var yn = Math.sin(n * Math.PI * xi);
          stroke(ctx, [[X(xi), yc1], [X(xi), Y1(ym)]], C.curve, 1, { alpha: 0.35 });
          dot(ctx, X(xi), Y1(ym), 2.3, C.curve);
          if (m !== n) {
            stroke(ctx, [[X(xi), yc1], [X(xi), Y1(yn)]], C.hi, 1, { alpha: 0.35 });
            dot(ctx, X(xi), Y1(yn), 2.3, C.hi);
          }
        }
      }

      mtext(ctx, '\\varphi_' + m + '(x) = \\sin(' + m + '\\pi x/l)', x0, 16, { color: C.curve, size: 12 });
      mtext(ctx, '\\varphi_' + n + '(x) = \\sin(' + n + '\\pi x/l)', x1, 16, { color: C.hi, size: 12, align: 'right' });

      /* 下区：逐点乘积与正负面积 */
      var botY0 = Math.round(H * 0.50), botY1 = H - 62;
      var yc2 = (botY0 + botY1) / 2, amp2 = (botY1 - botY0) * 0.42;
      var Y2 = function (v) { return yc2 - v * amp2; };

      hgrid(ctx, x0, x1, botY0, botY1, 2, 0.25);
      stroke(ctx, [[x0, yc2], [x1, yc2]], C.axis, 1);
      text(ctx, 'x', x1 + 10, yc2 - 8, C.dim, 11.5);
      text(ctx, '0', x0 - 12, yc2, C.faint, 10.5, 'right');

      var prod = function (v) { return Math.sin(m * Math.PI * v) * Math.sin(n * Math.PI * v); };
      fillSigned(ctx, prod, X, Y2, 0, 1, C.curve, C.hi, 360);

      /* 离散矩形条（面积累加） */
      var riemann = 0;
      var dxPix = (x1 - x0) / N;
      for (i = 1; i <= N; i++) {
        var xk = (i - 0.5) / N;
        var pk = prod(xk);
        riemann += pk / N;
        if (s.showBars) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = pk >= 0 ? C.curve : C.hi;
          var rx = X(xk) - dxPix * 0.36;
          var rw = Math.max(2, dxPix * 0.72);
          var py = Y2(pk);
          ctx.fillRect(rx, Math.min(yc2, py), rw, Math.abs(py - yc2));
          ctx.restore();
        }
      }

      var ptsP = [];
      for (i = 0; i <= 360; i++) {
        vv = i / 360;
        ptsP.push([X(vv), Y2(prod(vv))]);
      }
      stroke(ctx, ptsP, C.text, 2.1, { alpha: 0.9 });

      text(ctx, '乘积 φₘ·φₙ：青色为正、黄色为负', x0, botY0 - 10, C.dim, 11.5);
      var same = (m === n);
      text(ctx, s.showBars
        ? ('离散点积 ∑φₘ(xᵢ)φₙ(xᵢ)Δx = ' + fmt(riemann, 3) + '·l')
        : ('连续积分 ∫₀ˡ φₘφₙ dx = ' + (same ? '0.500·l' : '0.000·l')),
      x0, H - 34, same ? C.curve2 : C.curve, 12.5);
      text(ctx, same
        ? '同一方向自己点乘：处处非负，面积占满一半 (l/2)'
        : '两个不同模态互相垂直：正负块对称抵消，点积为零',
      x1, H - 34, C.muted, 11.5, 'right');
      text(ctx, '当前 Δx = l/' + N + '（把采样点调密，矩形条就贴合成下方整块面积）',
        x0, H - 14, C.faint, 11);
    }
  };

  /* ---------------- f2：正弦叠加拼出目标函数与频谱 ---------------- */
  var f2 = {
    hRatio: 0.62,
    init: function () { return { mode: 0, N: 3, showTerms: 1 }; },
    btns: [{
      k: 'mode', items: [
        { label: '斜线 f(x) = x（右端跳回 0）', v: 0 },
        { label: '三角波（两端为零且连续）', v: 1 }
      ]
    }],
    ctrl: [{ k: 'N', min: 1, max: 25, step: 1, label: '叠加项数 N' }],
    toggles: [['showTerms', '画出前几项模态']],
    draw: function (ctx, W, H, s) {
      var mode = Math.round(s.mode);
      var N = Math.round(s.N);

      function coeff(k) {
        if (mode === 0) return (2 / (k * Math.PI)) * (k % 2 === 1 ? 1 : -1);
        if (k % 2 === 0) return 0;
        var sign = ((k - 1) / 2) % 2 === 0 ? 1 : -1;
        return sign * 8 / (k * k * Math.PI * Math.PI);
      }
      function target(v) {
        return mode === 0 ? v : (1 - Math.abs(2 * v - 1));
      }

      /* 左侧主画布：函数逼近 */
      var pad = 50, x0 = pad, x1 = Math.round(W * 0.64);
      var y0 = 34, y1 = H - 56;
      var yc = mode === 0 ? (y1 - (y1 - y0) * 0.28) : (y1 - (y1 - y0) * 0.22);
      var amp = (y1 - y0) * 0.62;
      var X = function (v) { return x0 + v * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.24);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      stroke(ctx, [[x0, y0], [x0, y1]], C.axis, 1);
      text(ctx, '0', x0 - 8, yc + 12, C.faint, 10.5, 'right');
      text(ctx, 'l', x1, yc + 14, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 10, yc - 2, C.dim, 11.5);

      /* 目标虚线 */
      var tp = [], i, v;
      for (i = 0; i <= 240; i++) {
        v = i / 240;
        tp.push([X(v), Y(target(v))]);
      }
      stroke(ctx, tp, C.ghost, 2.0, { dash: [5, 4] });

      /* 分量波（前 3 个非零项） */
      if (s.showTerms) {
        var termCols = [C.curve2, C.hi, '#6D4C9A'];
        var shown = 0;
        for (var k = 1; k <= Math.min(N, 6) && shown < 3; k++) {
          var ck = coeff(k);
          if (Math.abs(ck) < 1e-6) continue;
          var cp = [];
          for (i = 0; i <= 180; i++) {
            v = i / 180;
            cp.push([X(v), Y(ck * Math.sin(k * Math.PI * v))]);
          }
          stroke(ctx, cp, termCols[shown], 1.2, { alpha: 0.55 });
          shown++;
        }
      }

      /* 部分和 S_N */
      var sp = [], maxPeak = 0, errL1 = 0;
      for (i = 0; i <= 360; i++) {
        v = i / 360;
        var val = 0;
        for (var m = 1; m <= N; m++) val += coeff(m) * Math.sin(m * Math.PI * v);
        sp.push([X(v), Y(val)]);
        if (val > maxPeak) maxPeak = val;
        errL1 += Math.abs(val - target(v)) / 360;
      }
      stroke(ctx, sp, C.curve, 2.6, { glow: C.curve, blur: 6 });

      /* 右端对比提示：f(x)=x 在 x=l 处强行归零 */
      if (mode === 0) {
        dot(ctx, X(1), Y(1), 4, C.ghost);
        dot(ctx, X(1), Y(0), 4.5, C.warn, C.warn);
        text(ctx, 'Sₙ(l)=0 ≠ l', X(1) - 6, Y(-0.16), C.warn, 10.5, 'right');
        text(ctx, maxPeak > 1
          ? ('吉布斯过冲 = +' + fmt((maxPeak - 1) * 100, 1) + '% l')
          : ('当前峰值 ≈ ' + fmt(maxPeak, 2) + '·l（再调大 N 会冲过 l）'),
        X(0.95), Y(Math.min(1.22, maxPeak)) - 14, C.hi, 10.5, 'right');
      } else {
        dot(ctx, X(1), Y(0), 4, C.curve2);
      }

      text(ctx, '虚线：目标函数  |  青线：前 ' + N + ' 项部分和 Sₙ(x)', x0, 16, C.dim, 11.5);

      /* 右侧频谱图：|c_n| for n=1..10 */
      var sx0 = Math.round(W * 0.71), sx1 = W - 26;
      var sy0 = 42, sy1 = y1;
      stroke(ctx, [[sx0, sy1], [sx1, sy1]], C.axis, 1);
      text(ctx, '各模态振幅 |cₙ|', sx0, 16, C.dim, 11.5);
      var maxAmp = mode === 0 ? (2 / Math.PI) : (8 / (Math.PI * Math.PI));
      var nBars = 10;
      var slot = (sx1 - sx0) / nBars;
      for (var b = 1; b <= nBars; b++) {
        var cb = Math.abs(coeff(b));
        var bh = (cb / maxAmp) * (sy1 - sy0 - 16);
        var bx = sx0 + (b - 1) * slot + slot * 0.18;
        var bw = Math.max(4, slot * 0.64);
        var active = b <= N;
        ctx.save();
        ctx.fillStyle = cb < 1e-6 ? C.ghost : (active ? (b <= 3 ? C.hi : C.curve) : C.ghost);
        ctx.globalAlpha = active ? 0.88 : 0.45;
        if (bh > 1) ctx.fillRect(bx, sy1 - bh, bw, bh);
        ctx.restore();
        text(ctx, String(b), bx + bw / 2, sy1 + 12, active ? C.dim : C.faint, 9.5, 'center');
      }
      text(ctx, mode === 0 ? '衰减慢：|cₙ| ∝ 1/n' : '衰减快：|cₙ| ∝ 1/n²（偶项全零）',
        sx0, sy1 + 30, mode === 0 ? C.hi : C.curve2, 10.5);

      text(ctx, '平均偏差 = ' + fmt(errL1, 3) + (mode === 0 ? '·l' : ''), x0, H - 24, C.dim, 11.5);
      text(ctx, mode === 0
        ? '右端不连续：不管加多少项，总在端点旁留着一个约 9% 的尖峰'
        : '连续且两端为零：只加到第 5 项，肉眼就已经几乎贴合',
      x0, H - 8, mode === 0 ? C.warn : C.curve2, 11);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
