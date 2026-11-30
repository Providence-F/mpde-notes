/* 1.5 的交互图：
   f1 两列波相遇：位移相加
   f2 拆开，再加回来：三条简单的解，和它们的和
   f3 无限多项加起来，才贴住原来那条曲线
   f4 非线性：解的倍数不再是解
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* ---------------- f1：两列波相遇 ---------------- */
  var f1 = {
    hRatio: 0.86,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    draw: function (ctx, W, H, s) {
      var pad = 58, left = pad, right = W - pad;
      var laneH = (H - 120) / 3;
      var t = s.t * 2;                       /* 0 → 2，两个脉冲在这一段里交错 */
      var w = 0.055;
      var c1 = 0.2 + 0.3 * t, c2 = 0.8 - 0.3 * t;
      var p1 = function (x) { return Math.exp(-Math.pow((x - c1) / w, 2)); };
      var p2 = function (x) { return Math.exp(-Math.pow((x - c2) / w, 2)); };

      var lanes = [
        { title: '波 1（向右）', f: p1, col: C.curve, amp: 0.85 },
        { title: '波 2（向左）', f: p2, col: C.curve2, amp: 0.85 },
        { title: '两者相加', f: function (x) { return p1(x) + p2(x); }, col: C.hi, amp: 1.7 }
      ];

      for (var L = 0; L < 3; L++) {
        var top = 42 + L * (laneH + 22);
        var mid = top + laneH / 2;
        var sc = laneH / 2 - 6;

        stroke(ctx, [[left, mid], [right, mid]], C.axis, 1);
        text(ctx, lanes[L].title, left, top - 12, C.text, 12.5);

        var pts = [];
        for (var i = 0; i <= 200; i++) {
          var x = i / 200;
          pts.push([left + x * (right - left), mid - lanes[L].f(x) * sc / lanes[L].amp]);
        }
        stroke(ctx, pts, lanes[L].col, L === 2 ? 2.8 : 2.2,
          L === 2 ? { glow: 'rgba(244,211,69,.22)' } : { glow: 'rgba(88,196,221,.18)' });
      }

      var over = Math.abs(c1 - c2) < 0.12;
      text(ctx, 't = ' + fmt(t, 2) + (over ? '　两个脉冲重叠：下排的峰值，是两处位移碰巧同时发生'
        : '　两个脉冲各自走着，谁也没变'), pad, H - 48, over ? C.hi : C.dim, 12.5);
      text(ctx, '最下排的形状，永远等于上面两排逐点相加', pad, H - 24, C.dim, 12);
    }
  };

  /* ---------------- f2：拆开，再加回来 ---------------- */
  var f2 = {
    hRatio: 0.74,
    init: function () { return { ph: 0 }; },
    ctrl: [{ k: 'ph', min: 0, max: 6.283, step: 0.01, label: '第二项的相位' }],
    draw: function (ctx, W, H, s) {
      var pad = 58, left = pad, right = W - pad;
      var top0 = 44, laneH = (H - 132) / 4;
      var k = 2 * Math.PI;

      var us = [
        function (x) { return Math.sin(k * x); },
        function (x) { return 0.7 * Math.sin(2 * k * x + s.ph); },
        function (x) { return 0.5 * Math.sin(3 * k * x); }
      ];

      /* 图例放在最上面的一行，免得压在曲线上 */
      var lg = [
        ['u₁ = sin(2πx)', C.curve],
        ['u₂ = 0.7·sin(4πx+φ)', C.curve2],
        ['u₃ = 0.5·sin(6πx)', C.hi],
        ['u = u₁+u₂+u₃', C.warn]
      ];
      var lx = left;
      for (var q = 0; q < lg.length; q++) {
        stroke(ctx, [[lx, 22], [lx + 16, 22]], lg[q][1], 2.6);
        text(ctx, lg[q][0], lx + 22, 22, lg[q][1], 12);
        /* 宽度用实测，别用字符数猜：混排里下标和希腊字母都很宽 */
        ctx.font = '12px Inter,"Segoe UI","Microsoft YaHei",sans-serif';
        lx += 22 + ctx.measureText(lg[q][0]).width + 20;
      }

      for (var L = 0; L < 4; L++) {
        var top = top0 + L * (laneH + 16);
        var mid = top + laneH / 2;
        var sc = laneH / 2 - 4;
        stroke(ctx, [[left, mid], [right, mid]], C.axis, 1);

        var pts = [];
        for (var i = 0; i <= 240; i++) {
          var x = i / 240;
          var v = L < 3 ? us[L](x) : us[0](x) + us[1](x) + us[2](x);
          pts.push([left + x * (right - left), mid - v * sc]);
        }
        if (L < 3) {
          stroke(ctx, pts, [C.curve, C.curve2, C.hi][L], 2.2);
        } else {
          stroke(ctx, pts, C.warn, 2.8, { glow: 'rgba(252,98,85,.22)' });
        }
      }

      text(ctx, '拖相位 φ：三条各自都在变，和也跟着变，但"和"始终是解',
        pad, H - 32, C.dim, 12.5);
    }
  };

  /* ---------------- f3：无限多项加起来 ---------------- */
  /* 中间被提起的三角形初始位移，它的正弦级数系数 */
  var target = function (x) { return x < 0.5 ? 2 * x : 2 * (1 - x); };
  var coef = function (n) {
    if (n % 2 === 0) return 0;
    return 8 / (n * n * Math.PI * Math.PI) * (n % 4 === 1 ? 1 : -1);
  };
  var partial = function (x, N) {
    var v = 0;
    for (var n = 1; n <= N; n += 2) v += coef(n) * Math.sin(n * Math.PI * x);
    return v;
  };

  var f3 = {
    hRatio: 0.60,
    init: function () { return { N: 5 }; },
    ctrl: [{ k: 'N', min: 1, max: 39, step: 2, label: '项数' }],
    draw: function (ctx, W, H, s) {
      var pad = 52, top = 42, bot = H - 96;
      var base = bot - 18, amp = (base - top) * 0.86;
      var X = function (x) { return pad + x * (W - 2 * pad); };
      var Y = function (v) { return base - v * amp; };

      hgrid(ctx, pad, W - pad, top, base, 3, 0.5);
      stroke(ctx, [[pad, base], [W - pad, base]], C.axis, 1);
      text(ctx, 'x', W - pad + 10, base - 14, C.dim, 12);
      text(ctx, 'u', pad - 8, top - 4, C.dim, 12, 'right');

      /* 目标形状（虚线） */
      var tgt = [];
      for (var i = 0; i <= 120; i++) tgt.push([X(i / 120), Y(target(i / 120))]);

      /* 部分和 */
      var N = Math.round(s.N / 2) * 2 + 1;
      var sum = [];
      for (var k = 0; k <= 240; k++) {
        var x = k / 240;
        sum.push([X(x), Y(partial(x, N))]);
      }
      stroke(ctx, sum, C.curve, 2.4, { glow: 'rgba(88,196,221,.28)' });
      /* 目标形状画在上面，否则会被部分和盖住 */
      stroke(ctx, tgt, 'rgba(190,205,220,.65)', 2, { dash: [7, 5] });

      /* 误差 */
      var err = 0;
      for (var m = 0; m <= 240; m++) {
        var xx = m / 240;
        err = Math.max(err, Math.abs(partial(xx, N) - target(xx)));
      }

      text(ctx, '取了 ' + N + ' 项', X(0.02), top - 8, C.curve, 12.5);
      text(ctx, '与目标形状的最大偏差 ' + fmt(err, 3), W - pad, top - 8, C.dim, 12, 'right');
      text(ctx, N <= 3 ? '项太少：只看见一个大鼓包'
        : N <= 11 ? '开始贴近了，但峰顶还差一截'
          : '峰顶越来越尖——无限多项的极限才是原来那个三角形',
        pad, H - 44, C.dim, 12.5);
      text(ctx, '每一项都是同一个方程的解，它们的和仍然是解',
        pad, H - 22, C.dim, 12);
      text(ctx, '浅色虚线：初始形状', W - pad, H - 22, 'rgba(190,205,220,.75)', 11.5, 'right');
    }
  };

  /* ---------------- f4：非线性，解的倍数不再是解 ---------------- */
  var f4 = {
    hRatio: 0.58,
    init: function () { return { c: 1.6 }; },
    ctrl: [{ k: 'c', min: -2, max: 2, step: 0.02, label: '乘上的常数 c' }],
    draw: function (ctx, W, H, s) {
      var pad = 58, top = 44, ybot = H - 158;
      var y0 = top + (ybot - top) * 0.45;          /* 零线放在中间，下面留出负值 */
      var amp = (ybot - top) * 0.40;
      var X = function (x) { return pad + (x + 1) / 2 * (W - 2 * pad); };
      var Y = function (v) { return y0 - v * amp; };

      hgrid(ctx, pad, W - pad, top, ybot, 4, 0.5);
      stroke(ctx, [[pad, y0], [W - pad, y0]], C.axis, 1);
      text(ctx, 'x = −1', pad, ybot + 18, C.faint, 11);
      text(ctx, 'x = 1', W - pad, ybot + 18, C.faint, 11, 'right');

      var t0 = 1;                                  /* 取 t = 1 这一条时间切片 */
      var u = function (x) { return x / (t0 + 1); };
      var cu = function (x) { return s.c * x / (t0 + 1); };

      var p1 = [], p2 = [];
      for (var i = 0; i <= 160; i++) {
        var x = -1 + 2 * i / 160;
        p1.push([X(x), Y(u(x))]);
        p2.push([X(x), Y(cu(x))]);
      }
      stroke(ctx, p1, C.curve, 2.4, { glow: 'rgba(88,196,221,.22)' });
      stroke(ctx, p2, C.hi, 2.8, { glow: 'rgba(244,211,69,.20)' });

      /* 残差 */
      var res = function (x) { return (s.c * s.c - s.c) * x / Math.pow(t0 + 1, 2); };
      var zero = Math.abs(s.c * s.c - s.c) < 0.02;
      var pr = [];
      for (var m = 0; m <= 160; m++) {
        var xr = -1 + 2 * m / 160;
        pr.push([X(xr), Y(res(xr))]);
      }
      stroke(ctx, pr, zero ? C.curve2 : C.warn, 2.2, { dash: [6, 4] });

      text(ctx, 'u = x/(t+1)（青）', pad + 6, top + 6, C.curve, 12);
      text(ctx, 'c·u = cx/(t+1)（黄）', pad + 6, top + 26, C.hi, 12);
      text(ctx, '残差 (c²−c)x/(t+1)²（虚线）', pad + 6, top + 46, zero ? C.curve2 : C.warn, 12);

      text(ctx, 'c = ' + fmt(s.c, 2) + '　残差 = ' + fmt(s.c * s.c - s.c, 3) +
        '（t = 1 处）', pad, ybot + 44, C.text, 12.5);
      text(ctx, zero ? (Math.abs(s.c) < 0.02 ? 'c = 0：零函数，对任何方程都是解'
        : 'c = 1：没有改变什么，当然还是解')
        : 'c 不等于 0 或 1：cu 不再是解——系数跑到了平方里',
        pad, ybot + 68, zero ? C.curve2 : C.warn, 12.5);
      text(ctx, '在线性方程里，这条虚线应当处处贴着横轴', pad, ybot + 92, C.dim, 12.5);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
  window.MPDE.fig('f4', f4);
})();
