/* 1.4 的交互图：
   f1 尖角会被抹平：折线初值在热传导下变光滑（弱解）
   f2 初值越来越像，解越来越离谱
   f3 同一个初值误差，解可以差多远
   f4 反推：噪声被放大
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* ---------------- f1：尖角会被抹平 ---------------- */
  var NH = 121, DXH = 1 / (NH - 1), RTH = 0.4;      // dt/dx²
  var DTH = RTH * DXH * DXH;
  var FRH = 40, FPSH = 45, snapH = null;

  function initH() {
    var u = new Float64Array(NH + 2);
    for (var i = 1; i <= NH; i++) {
      var x = (i - 1) * DXH;
      u[i] = Math.max(0, 1 - 2 * Math.abs(x - 0.5));   // 折线：中间一个尖角
    }
    return u;
  }

  function stepH(cur, next) {
    /* 绝热端：幽灵点加在被读的那一层上 */
    cur[0] = cur[2]; cur[NH + 1] = cur[NH - 1];
    for (var i = 1; i <= NH; i++) {
      next[i] = cur[i] + RTH * (cur[i + 1] - 2 * cur[i] + cur[i - 1]);
    }
  }

  function buildH() {
    if (snapH) return;
    snapH = [];
    var cur = initH(), next = new Float64Array(NH + 2);
    var s0 = new Float64Array(NH + 2);
    for (var i = 1; i <= NH; i++) s0[i] = cur[i];
    snapH.push(s0);
    for (var f = 1; f < FRH; f++) {
      for (var k = 0; k < FPSH; k++) {
        stepH(cur, next);
        var tmp = cur; cur = next; next = tmp;
      }
      var s = new Float64Array(NH + 2);
      for (var j = 1; j <= NH; j++) s[j] = cur[j];
      snapH.push(s);
    }
  }

  var f1 = {
    hRatio: 0.66,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    draw: function (ctx, W, H, s) {
      buildH();
      var idx = Math.round(clamp(s.t, 0, 1) * (FRH - 1));
      var g = snapH[idx];
      var pad = 58, top = 42, bot = H - 96;
      var right = Math.round(W * 0.58);            // 主图只占左边，右边留给放大镜
      var X = function (x) { return pad + x * (right - pad); };
      var Y = function (v) { return bot - v * (bot - top) * 0.86; };

      hgrid(ctx, pad, right, top, bot, 4, 0.5);
      stroke(ctx, [[pad, bot], [right, bot]], C.axis, 1);
      text(ctx, 'x', right + 12, bot - 6, C.dim, 12);

      var pts = [];
      for (var i = 1; i <= NH; i++) {
        var x = (i - 1) * DXH;
        pts.push([X(x), Y(g[i])]);
      }
      stroke(ctx, pts, C.curve, 2.4, { glow: 'rgba(88,196,221,.25)' });

      /* 尖角的位置 */
      var xc = X(0.5);
      stroke(ctx, [[xc, top - 6], [xc, bot + 6]], C.hi, 1, { dash: [4, 4], alpha: 0.6 });

      /* 放大镜：尖角附近那一小段，独占右边一栏 */
      var zx0 = Math.round(W * 0.64), zw = W - 40 - zx0, zy0 = top + 18, zh = bot - top - 34;
      ctx.fillStyle = 'rgba(251,249,244,.95)';
      ctx.fillRect(zx0, zy0, zw, zh);
      stroke(ctx, [[zx0, zy0], [zx0 + zw, zy0], [zx0 + zw, zy0 + zh], [zx0, zy0 + zh]], C.axis, 1);
      var zx1 = 0.62, zx0v = 0.38;
      var Zx = function (x) { return zx0 + (x - zx0v) / (zx1 - zx0v) * zw; };
      var zmax = 1.05;
      var Zy = function (v) { return zy0 + zh - (v / zmax) * (zh - 16) - 8; };
      var zpts = [], zpts0 = [];
      var g0 = snapH[0];
      for (var k2 = 1; k2 <= NH; k2++) {
        var xx = (k2 - 1) * DXH;
        if (xx < zx0v || xx > zx1) continue;
        zpts.push([Zx(xx), Zy(g[k2])]);
        zpts0.push([Zx(xx), Zy(g0[k2])]);
      }
      stroke(ctx, zpts0, C.ghost, 1.8, { dash: [5, 4] });
      stroke(ctx, zpts, C.curve, 2.2);
      text(ctx, '尖角附近（放大）', zx0, zy0 - 12, C.dim, 11.5);
      text(ctx, '虚线：t = 0 的折线', zx0 + 6, zy0 + zh - 10, C.ghost, 10.5, 'left');

      var tval = idx * FPSH * DTH;
      text(ctx, 't = ' + fmt(tval, 4) + '　（热传导方程的有限差分解，两端绝热）',
        pad, H - 46, C.dim, 12);
      text(ctx, idx === 0 ? '初始时刻：中间一个尖角，那里 uₓₓ 不存在，这还不是古典解'
        : idx < 6 ? '尖角先被磨圆，曲线开始光滑'
          : '整条曲线都光滑了：每一点的 uₓₓ 都算得出来',
        pad, H - 24, idx === 0 ? C.hi : C.curve2, 12.5);
    }
  };

  /* ---------------- f2：初值差 vs 解之差 ---------------- */
  var f2 = {
    hRatio: 0.58,
    init: function () { return { x: 0.25, k: 2 }; },
    ctrl: [
      { k: 'x', min: 0.02, max: 0.60, step: 0.005, label: '推到多远 x' },
      { k: 'k', min: 1, max: 4, step: 1, label: 'k' }
    ],
    draw: function (ctx, W, H, s) {
      var pad = 66, top = 40, bot = H - 74;
      var x0 = pad, x1 = W - 46;
      var lo = -6, hi = 8;
      var yv = function (lg) { return bot - (clamp(lg, lo, hi) - lo) / (hi - lo) * (bot - top); };
      var nMin = 1, nMax = 100;
      var xv = function (n) { return x0 + (Math.log10(n) - 0) / 2 * (x1 - x0); };

      for (var lg = lo; lg <= hi; lg += 2) {
        stroke(ctx, [[x0, yv(lg)], [x1, yv(lg)]], lg === 0 ? C.axis : C.grid, 1);
        text(ctx, '10' + (lg >= 0 ? '⁺' : '⁻') + Math.abs(lg), x0 - 10, yv(lg), C.faint, 10.5, 'right');
      }
      for (var e = 0; e <= 2; e++) {
        var px = x0 + e / 2 * (x1 - x0);
        stroke(ctx, [[px, top], [px, bot]], C.grid, 1);
        text(ctx, '10' + (e === 0 ? '⁰' : '¹' + e), px, bot + 18, C.faint, 10.5, 'center');
      }

      var init = [], sol = [];
      for (var i = 0; i <= 120; i++) {
        var n = Math.pow(10, i / 120 * 2);
        var a = -s.k * Math.log10(n);
        var b = (n * s.x / Math.LN10) - (s.k + 1) * Math.log10(n) - Math.log10(2);
        init.push([xv(n), yv(a)]);
        sol.push([xv(n), yv(b)]);
      }
      stroke(ctx, init, C.curve2, 2.2);
      stroke(ctx, sol, C.warn, 2.4, { glow: 'rgba(252,98,85,.25)' });

      var nx = 30;
      var a2 = -s.k * Math.log10(nx);
      var b2 = (nx * s.x / Math.LN10) - (s.k + 1) * Math.log10(nx) - Math.log10(2);
      dot(ctx, xv(nx), yv(a2), 4, C.curve2);
      dot(ctx, xv(nx), yv(b2), 4, C.warn);

      text(ctx, '初值之差　n⁻ᵏ', x0 + 16, yv(-4.4), C.curve2, 12.5);
      text(ctx, '解之差　eⁿˣ/2nᵏ⁺¹', x0 + 30, yv(3.4), C.warn, 12.5);
      text(ctx, 'n = 30：初值差 ' + fmt(Math.pow(10, a2), 5) +
        '，解的差 ≈ 10^' + fmt(b2, 1), pad, H - 46, C.text, 12.5);
      text(ctx, '横轴 n（对数），纵轴是差的量级（对数）。两条线之间拉开的那段距离，就是"测不准"被放大成"算不准"的地方',
        pad, H - 22, C.dim, 12);
    }
  };

  /* ---------------- f3：解可以差多远 ---------------- */
  var f3 = {
    hRatio: 0.58,
    init: function () { return { k: 2 }; },
    ctrl: [{ k: 'k', min: 1, max: 4, step: 1, label: 'k' }],
    draw: function (ctx, W, H, s) {
      var pad = 66, top = 62, bot = H - 92;
      var x0 = pad, x1 = W - 50;
      var lo = -8, hi = 6;
      var yv = function (lg) { return bot - (clamp(lg, lo, hi) - lo) / (hi - lo) * (bot - top); };
      var xv = function (x) { return x0 + x / 0.7 * (x1 - x0); };

      for (var lg = lo; lg <= hi; lg += 2) {
        stroke(ctx, [[x0, yv(lg)], [x1, yv(lg)]], lg === 0 ? C.axis : C.grid, 1);
        text(ctx, '10' + (lg >= 0 ? '⁺' : '⁻') + Math.abs(lg), x0 - 10, yv(lg), C.faint, 10.5, 'right');
      }
      for (var k = 0; k <= 7; k++) {
        var px = x0 + k / 7 * (x1 - x0);
        stroke(ctx, [[px, top], [px, bot]], C.grid, 1);
        text(ctx, (k / 7 * 0.7).toFixed(1), px, bot + 18, C.faint, 10.5, 'center');
      }
      text(ctx, 'x', x1 + 10, bot - 6, C.dim, 12);

      var ns = [2, 4, 8, 16, 32];
      var cols = [C.dim, C.curve2, C.curve, C.hi, C.warn];
      /* 图例放在上面，免得曲线挤在一起时标签互相压 */
      var lx = x0;
      for (var q = 0; q < ns.length; q++) {
        stroke(ctx, [[lx, top - 26], [lx + 18, top - 26]], cols[q], q >= 3 ? 2.6 : 2);
        text(ctx, 'n = ' + ns[q], lx + 24, top - 26, cols[q], 12);
        lx += 24 + 44;
      }
      text(ctx, '解之差 eⁿˣ/2nᵏ⁺¹', lx + 6, top - 26, C.dim, 12);

      for (var q2 = 0; q2 < ns.length; q2++) {
        var n = ns[q2];
        var pts = [];
        for (var i = 0; i <= 80; i++) {
          var x = i / 80 * 0.7;
          var b = (n * x / Math.LN10) - (s.k + 1) * Math.log10(n) - Math.log10(2);
          pts.push([xv(x), yv(b)]);
        }
        stroke(ctx, pts, cols[q2], q2 >= 3 ? 2.4 : 1.8,
          q2 >= 3 ? { glow: 'rgba(252,98,85,.18)' } : { alpha: 0.85 });
      }

      text(ctx, '它们的初值之差 1/nᵏ 全部小于 ' + fmt(Math.pow(0.5, s.k), 3),
        pad, H - 48, C.curve2, 12.5);
      text(ctx, 'x 越大越糟：同一个测量误差，解可以差到任意大',
        pad, H - 24, C.dim, 12);
    }
  };

  /* ---------------- f4：反推，噪声被放大 ---------------- */
  var f4 = {
    hRatio: 0.60,
    init: function () { return { gain: 1 }; },
    ctrl: [{ k: 'gain', min: 0.2, max: 2, step: 0.02, label: '噪声大小' }],
    draw: function (ctx, W, H, s) {
      var pad = 66, top = 40, bot = H - 92;
      var x0 = pad, x1 = W - 150;
      var lo = -5, hi = 3;
      var yv = function (lg) { return bot - (clamp(lg, lo, hi) - lo) / (hi - lo) * (bot - top); };
      var N4 = 40;
      var xv = function (n) { return x0 + (n - 1) / (N4 - 1) * (x1 - x0); };

      for (var lg = lo; lg <= hi; lg += 2) {
        stroke(ctx, [[x0, yv(lg)], [x1, yv(lg)]], lg === 0 ? C.axis : C.grid, 1);
        text(ctx, '10' + (lg >= 0 ? '⁺' : '⁻') + Math.abs(lg), x0 - 10, yv(lg), C.faint, 10.5, 'right');
      }
      text(ctx, '模态序号 n', x1, bot + 18, C.dim, 12, 'right');

      var A = [], M = [], R = [];
      for (var i = 1; i <= N4; i++) {
        var n = i;
        var a = 1 / (n * n);                       // 真值：衰减
        var eps = 0.02 * s.gain * Math.abs(Math.sin(3.3 * n));
        var meas = a + eps;                        // 测量：叠加噪声
        var rec = meas / a;                        // 反推：除以那个衰减因子
        A.push([xv(n), yv(Math.log10(a))]);
        M.push([xv(n), yv(Math.log10(meas))]);
        R.push([xv(n), yv(Math.log10(rec))]);
      }
      stroke(ctx, A, C.curve2, 2.2);
      stroke(ctx, M, C.hi, 2.2);
      stroke(ctx, R, C.warn, 2.4, { glow: 'rgba(252,98,85,.22)' });
      dot(ctx, A[N4 - 1][0], A[N4 - 1][1], 4, C.curve2);
      dot(ctx, M[N4 - 1][0], M[N4 - 1][1], 4, C.hi);
      dot(ctx, R[N4 - 1][0], R[N4 - 1][1], 4, C.warn);

      text(ctx, '真值（衰减）', x1 + 10, A[N4 - 1][1], C.curve2, 12, 'left');
      text(ctx, '测量值（叠了噪声）', x1 + 10, M[N4 - 1][1], C.hi, 12, 'left');
      text(ctx, '反推结果（噪声被放大）', x1 + 10, R[N4 - 1][1], C.warn, 12, 'left');

      text(ctx, '正问题把第 n 个模态乘上一个小数；反问题要把它除回去，噪声也跟着被放大',
        pad, H - 48, C.text, 12.5);
      text(ctx, '这就是反问题不适定的机制：不是算错了，是算得太"听话"',
        pad, H - 24, C.dim, 12);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
  window.MPDE.fig('f4', f4);
})();

/* 哈达玛 lab：把"初值差一点、解差很多"画成可拖的实验。
   依赖 工具/fig-runtime.js 提供的 MPDE / C / U。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, text = U.text, hgrid = U.hgrid;

  function log10(v) { return Math.log(Math.max(v, 1e-300)) / Math.LN10; }
  function sci(v) {
    if (!isFinite(v)) return '∞';
    if (v <= 0) return '0';
    var e = Math.floor(log10(v));
    var m = v / Math.pow(10, e);
    if (e >= -2 && e <= 4) return fmt(v, v < 10 ? 2 : 0);
    return fmt(m, 1) + '×10^' + e;
  }

  var lab = {
    hRatio: 0.82,
    init: function () { return { n: 2, k: 2, x: 0.5 }; },
    ctrl: [
      { k: 'n', min: 2, max: 60, step: 1, label: 'n（扰动频率）' },
      { k: 'k', min: 1, max: 4, step: 1, label: 'k（初值差 1/n^k）' },
      { k: 'x', min: 0, max: 0.8, step: 0.01, label: 'x（往右推多远）' }
    ],
    draw: function (ctx, W, H, s) {
      var n = Math.round(s.n), k = Math.round(s.k), x = s.x;
      var initDiff = Math.pow(n, -k);
      var solDiff, amp;
      if (n * x > 30) {
        solDiff = Math.exp(n * x) / 2 / Math.pow(n, k + 1);
        amp = Math.exp(n * x) / (2 * n);
      } else {
        solDiff = (Math.exp(n * x) - Math.exp(-n * x)) / 2 / Math.pow(n, k + 1);
        amp = (Math.exp(n * x) - Math.exp(-n * x)) / (2 * n);
      }

      var pad = 52, x0 = pad, x1 = W - pad;
      var top = 24, topH = Math.round(H * 0.34);
      var midY = top + topH + 60, midH = Math.round(H * 0.14);
      var lowY = midY + midH + 42;

      /* ---------- 上：x=0 处的两条初始变化率 ---------- */
      var RMAX = Math.max(0.3, initDiff * 1.2);
      hgrid(ctx, x0, x1, top, top + topH, 4, 0.55);
      stroke(ctx, [[x0, top + topH], [x1, top + topH]], C.axis, 1);
      stroke(ctx, [[x0, top], [x0, top + topH]], C.axis, 1);
      text(ctx, '① x=0 处的初始变化率', x0, top - 8, C.text, 12);
      text(ctx, 'ψ', x0 - 8, top + 2, C.dim, 11.5, 'right');
      text(ctx, 'y（横向位置）', x1, top + topH + 14, C.dim, 11.5, 'right');

      var N = 480, ptsA = [], ptsB = [];
      for (var i = 0; i < N; i++) {
        var y = 2 * Math.PI * i / (N - 1);
        var ua = 0;
        var ub = Math.sin(n * y) * initDiff;
        var px = x0 + (x1 - x0) * i / (N - 1);
        ptsA.push([px, top + topH * (1 - (ua + RMAX) / (2 * RMAX))]);
        ptsB.push([px, top + topH * (1 - (ub + RMAX) / (2 * RMAX))]);
      }
      stroke(ctx, ptsA, C.curve, 2.2, { alpha: 0.65 });
      stroke(ctx, ptsB, C.hi, 1.5, { alpha: 0.9 });
      text(ctx, 'ψ₀=0', x0 + 8, top + 12, C.curve, 12);
      text(ctx, 'ψ₀+sin(ny)/n^k', x0 + 50, top + 12, C.hi, 12);
      var gapPx = initDiff / (2 * RMAX) * topH;
      text(ctx, (gapPx < 2 ? '两条线在屏幕上几乎重合' : '两条线现在差得看得出来') +
        '；最大间距 ' + sci(initDiff) + '，约 ' + fmt(Math.max(gapPx, 0.01), 2) + ' 像素',
        x0, top + topH + 20, C.dim, 11.5);

      /* ---------- 中：把差值放大，才看得见 ---------- */
      var midBase = midY + midH / 2;
      stroke(ctx, [[x0, midBase], [x1, midBase]], C.axis, 0.8, { dash: [3, 4], alpha: 0.7 });
      var zoom = 0.42 / Math.max(initDiff, 1e-9);
      var ptsD = [];
      for (var j = 0; j < N; j++) {
        var yy = 2 * Math.PI * j / (N - 1);
        var d = Math.sin(n * yy) * initDiff * zoom;
        var px2 = x0 + (x1 - x0) * j / (N - 1);
        ptsD.push([px2, midBase - midH * d]);
      }
      stroke(ctx, ptsD, C.hi, 1.8);
      text(ctx, '② 差值（放大 ' + sci(zoom) + ' 倍）', x0, midY - 12, C.hi, 11.5);
      text(ctx, (zoom < 2 ? '差值本身就是这个正弦' : '放大了才看得见：它就是一个 sin(ny)/n^k'), x0, midY + midH + 16, C.dim, 11.5);

      /* ---------- 下：三条对数读数 ---------- */
      var LO = -6, HI = 12;
      function lx(v) {
        var l = clamp(log10(v), LO, HI);
        return x0 + (l - LO) / (HI - LO) * (x1 - x0);
      }
      var axisY = lowY + 54;
      stroke(ctx, [[x0, axisY], [x1, axisY]], C.axis, 1);
      for (var t = LO; t <= HI; t += 3) {
        var xx = x0 + (t - LO) / (HI - LO) * (x1 - x0);
        stroke(ctx, [[xx, axisY - 4], [xx, axisY + 4]], C.axis, 1);
        text(ctx, '10^' + t, xx, axisY + 16, C.faint, 10.5, 'center');
      }
      text(ctx, '③ 数值（对数刻度，不是时间）', x0, axisY + 34, C.dim, 11.5);

      var rows = [
        { v: initDiff, c: C.curve2, name: '初值差（ψ₀）1/n^k', y: lowY },
        { v: solDiff, c: C.warn, name: '解差 ≈ e^(nx)/(2n^(k+1))', y: lowY + 18 },
        { v: amp, c: C.hi, name: '放大倍数 ≈ e^(nx)/(2n)', y: lowY + 36 }
      ];
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        stroke(ctx, [[x0, row.y], [lx(row.v), row.y]], row.c, 2.2, { alpha: 0.55 });
        U.dot(ctx, lx(row.v), row.y, 3.4, row.c);
        text(ctx, row.name + ' = ' + sci(row.v), x1, row.y - 11, row.c, 11, 'right');
      }

      if (x < 0.005) {
        text(ctx, 'x=0：两条初值完全重合，解也完全重合；把 x 推到右边再看。',
          x0, axisY + 34, C.warn, 12);
      } else if (amp > 1e6) {
        text(ctx, '放大倍数已超出坐标上限 10^12，仍按 10^12 显示。',
          x1, axisY + 34, C.dim, 11, 'right');
      }

      text(ctx, 'n=' + n + '，k=' + k + '，x=' + fmt(x, 2) +
        '　初值差 ' + sci(initDiff) + '　解差 ' + sci(solDiff) + '　放大 ' + sci(amp) + ' 倍',
        x0, H - 12, C.text, 12);
    }
  };

  window.MPDE.fig('lab', lab);
})();
