/* 3.2 的交互图：
   f1 球面波：鼓包沿半径往外走，峰值按 1/r 衰减（形状不变）
   f2 球面平均：以 M 为心的球面上取平均，半径缩到 0 就回到 M 点的值
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, text = U.text, hgrid = U.hgrid;

  function segments(fn, X, Y, from, to, thr, n) {
    var out = [], seg = [], i;
    n = n || 240;
    for (i = 0; i <= n; i++) {
      var v = from + (to - from) * i / n;
      var h = fn(v);
      if (h > thr) seg.push([X(v), Y(h)]);
      else { if (seg.length > 1) out.push(seg); seg = []; }
    }
    if (seg.length > 1) out.push(seg);
    return out;
  }
  function drawSegs(ctx, segs, col, wd, opt) {
    for (var i = 0; i < segs.length; i++) stroke(ctx, segs[i], col, wd, opt);
  }

  /* ---------------- f1：球面波，1/r 衰减 ---------------- */
  var f1 = {
    hRatio: 0.44,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.004, label: '时间' }],
    draw: function (ctx, W, H, s) {
      var pad = 56, x0 = pad, x1 = W - pad, y0 = 26, y1 = H - 50;
      var rMax = 9, T = s.t * 4.0;
      var yc = y1 - (y1 - y0) * 0.18, amp = (y1 - y0) * 0.62;
      var X = function (v) { return x0 + v / rMax * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };

      hgrid(ctx, x0, x1, y0, yc, 3, 0.35);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, 'r', x1 + 12, yc - 10, C.dim, 12);

      /* 1/r 包络 */
      drawSegs(ctx, segments(function (r) { return 4 / Math.max(r, 0.6); }, X, Y, 0.6, rMax, 0.02),
        C.ghost, 1.2, { dash: [5, 5] });
      drawSegs(ctx, segments(function (r) { return -4 / Math.max(r, 0.6); }, X, Y, 0.6, rMax, 0.02),
        C.ghost, 1.2, { dash: [5, 5] });

      /* 波形：G(r - at)/r，峰值归一化到 1（乘常数 4） */
      var wave = function (r) {
        var z = r - (3.2 + T);
        return 4 * Math.exp(-z * z / 1.1) / Math.max(r, 0.6);
      };
      drawSegs(ctx, segments(wave, X, Y, 0.6, rMax, 0.02), C.curve, 2.4, { glow: C.curve, blur: 7 });

      /* t=0 的位置 */
      var wave0 = function (r) {
        var z = r - 3.2;
        return 4 * Math.exp(-z * z / 1.1) / Math.max(r, 0.6);
      };
      drawSegs(ctx, segments(wave0, X, Y, 0.6, rMax, 0.02), C.ghost, 1, { dash: [4, 4], alpha: 0.55 });

      var peakR = 3.2 + T;
      text(ctx, '峰值 ≈ ' + fmt(4 / Math.max(peakR, 0.6)), x0 + 6, y0 + 8, C.curve, 11.5);
      text(ctx, '虚线是 ±1/r 的包络', x1 - 6, y0 + 8, C.faint, 11, 'right');
      text(ctx, 't = ' + fmt(T) + '，波包中心在 r = ' + fmt(3.2 + T), x0 + 6, y1 + 26, C.dim, 11);
      text(ctx, '波形不变，只是越跑越矮', x1 - 6, y1 + 26, C.faint, 11, 'right');
    }
  };

  /* ---------------- f2：球面平均 ---------------- */
  var f2 = {
    hRatio: 0.62,
    init: function () { return { rr: 1.5 }; },
    ctrl: [{ k: 'rr', min: 0.15, max: 2.2, step: 0.02, label: '球面半径 r' }],
    draw: function (ctx, W, H, s) {
      var cx = W * 0.40, cy = H * 0.54;
      var RMAX = 2.2;
      var Rmax = Math.min(W * 0.24, H * 0.30);
      var k = Rmax / RMAX;
      var r = s.rr;

      /* 斜投影：(x,y,z) -> 屏幕；k 把半径归一化，保证球不被画框裁掉 */
      function P(x, y, z) {
        return [cx + (x - y) * 0.866 * k, cy + (x + y) * 0.34 * k - z * k];
      }

      /* 三个大圆：xy、xz、yz */
      var th, i, pts;
      var circles = [
        function (a) { return [Math.cos(a), Math.sin(a), 0]; },
        function (a) { return [Math.cos(a), 0, Math.sin(a)]; },
        function (a) { return [0, Math.cos(a), Math.sin(a)]; }
      ];
      for (i = 0; i < circles.length; i++) {
        pts = [];
        for (th = 0; th <= 2 * Math.PI + 0.01; th += 0.08) {
          var q = circles[i](th);
          pts.push(P(r * q[0], r * q[1], r * q[2]));
        }
        stroke(ctx, pts, C.curve, 1.4, { alpha: 0.8 });
      }

      /* 球面上的取样点 */
      for (i = 0; i < 10; i++) {
        var a = 2 * Math.PI * i / 10;
        var pt = P(r * Math.cos(a) * 0.7, r * Math.sin(a) * 0.7, r * Math.sqrt(0.51));
        U.dot(ctx, pt[0], pt[1], 3, C.hi);
      }

      /* 中心 M */
      var c = P(0, 0, 0);
      U.dot(ctx, c[0], c[1], 4.5, C.text, C.text);
      text(ctx, 'M', c[0] + 8, c[1] + 14, C.text, 12);

      /* 半径线 */
      stroke(ctx, [c, P(r, 0, 0)], C.dim, 1, { dash: [4, 4] });
      text(ctx, 'r', (c[0] + P(r, 0, 0)[0]) / 2, (c[1] + P(r, 0, 0)[1]) / 2 - 8, C.dim, 11.5);

      /* 读数 */
      var rx = W * 0.72;
      text(ctx, '在球面上取平均', rx, H * 0.30, C.curve, 12);
      text(ctx, 'ū(r, t) = 球面上 u 的平均', rx, H * 0.38, C.dim, 11);
      text(ctx, 'r = ' + fmt(r), rx, H * 0.46, C.text, 12);
      text(ctx, 'r → 0 时，球缩成一点，', rx, H * 0.56, C.faint, 11);
      text(ctx, '平均值就是 u(M, t)', rx, H * 0.62, C.faint, 11);
      text(ctx, 'rū 满足一维波动方程', rx, H * 0.72, C.curve2, 11.5);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
