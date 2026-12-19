/* 1.3 的交互图：
   f1 三种支承：约束落在哪个量上
   f2 一个脉冲走到端点：固定端与自由端的回法不同（有限差分数值模拟）
   f3 端点上的弹簧有多硬，端点就有多"死"
   f4 表面上两笔热量账要对平
   f5 接缝处：位移连续，斜率跳变
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* 三次 Hermite：给定两端的位置与斜率，画一段曲线 */
  function hermite(p0, m0, p1, m1, n) {
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, t2 = t * t, t3 = t2 * t;
      var h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t;
      var h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      pts.push([h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1]);
    }
    return pts;
  }

  function arrow(ctx, ax, ay, bx, by, col, wd) {
    stroke(ctx, [[ax, ay], [bx, by]], col, wd);
    var dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    if (L < 8) return;
    dx /= L; dy /= L;
    var px = -dy * 4.6, py = dx * 4.6;
    stroke(ctx, [[bx - dx * 9 + px, by - dy * 9 + py], [bx, by],
      [bx - dx * 9 - px, by - dy * 9 - py]], col, wd);
  }

  /* 墙式的支座 */
  function wall(ctx, x, yTop, yBot, col) {
    stroke(ctx, [[x, yTop - 10], [x, yBot + 10]], col, 2);
    for (var d = 0; d < 6; d++) {
      stroke(ctx, [[x - 3, yBot + 4 + d * 8], [x - 13, yBot + 12 + d * 8]], col, 1,
        { alpha: 0.5 });
    }
  }

  /* 弹簧：从 (x, yTop) 挂到 (x, yBot) */
  function spring(ctx, x, yTop, yBot, w, col) {
    var coils = 7, span = yBot - yTop;
    ctx.beginPath();
    ctx.moveTo(x, yTop);
    for (var c = 1; c <= coils; c++) {
      var y = yTop + span * c / (coils + 1);
      ctx.lineTo(x + (c % 2 ? w : -w), y);
    }
    ctx.lineTo(x, yBot);
    ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();
  }

  /* ---------------- f1：边界条件在函数图像上的样子 ---------------- */
  var f1 = {
    hRatio: 0.58,
    init: function () { return { mode: 0, sig: 1.0 }; },
    btns: [{
      k: 'mode', items: [
        { label: '固定端', v: 0 },
        { label: '自由端', v: 1 },
        { label: '弹性支撑端', v: 2 }
      ]
    }],
    ctrl: [{ k: 'sig', min: 0, max: 4, step: 0.02, label: 'σ = k/T' }],
    draw: function (ctx, W, H, s) {
      var mode = Math.round(s.mode);
      var pad = 64, top = 52, bot = H - 118;
      var x0 = pad, x1 = W - 172;
      var amp = (bot - top) * 0.86;

      /* 三种端点：末端的高度与切线斜率各不相同 */
      var A = 0.62, sL = 0;
      var hEnd, slope;
      if (mode === 0) { hEnd = 0; slope = -0.85; }        /* 固定端：位置被钉住 */
      else if (mode === 1) { hEnd = A; slope = 0; }        /* 自由端：切线水平 */
      else { hEnd = A / (1 + s.sig); slope = -s.sig * hEnd; } /* Robin：斜率与高度挂钩 */

      var us = hermite(0, 0.85, hEnd, slope, 110);
      var pts = [];
      for (var i = 0; i < us.length; i++) {
        pts.push([x0 + (i / (us.length - 1)) * (x1 - x0), bot - us[i][0] * amp]);
      }

      /* 坐标轴：横轴 x，纵轴 u */
      U.axes(ctx, {
        x0: x0, x1: x1, y0: top, y1: bot,
        fx: function (v) { return x0 + v * (x1 - x0); },
        fy: function (v) { return bot - v * amp; },
        xt: [{ v: 0, label: '0' }, { v: 0.5, label: '0.5' }, { v: 1, label: '1' }],
        yt: [{ v: 0, label: '0' }, { v: 0.3, label: '0.3' }, { v: 0.6, label: '0.6' }],
        xl: 'x', yl: 'u'
      });
      text(ctx, 'x = L', x1, bot + 16, C.dim, 11.5, 'center');

      stroke(ctx, pts, C.curve, 2.6, { glow: 'rgba(88,196,221,.28)' });

      var yE = bot - hEnd * amp;
      /* 端点处的切线：斜率即 u_x(L,t)。只有斜率被约束时才画它。 */
      var tanL = 34;
      if (mode !== 0) {
        var tanY = slope * amp * (tanL / (x1 - x0));
        stroke(ctx, [[x1 - tanL, yE - tanY], [x1 + tanL, yE + tanY]], C.hi, 1.6,
          { dash: [6, 5], alpha: 0.9 });
      }
      dot(ctx, x1, yE, 4.4, C.curve, 'rgba(88,196,221,.55)');

      /* 端点高度：到轴的虚线 */
      stroke(ctx, [[x1, yE], [x1, bot]], C.dim, 1, { dash: [3, 4], alpha: 0.7 });

      var what, cond;
      if (mode === 0) {
        /* 固定端：钉子把端点钉在轴上 */
        stroke(ctx, [[x1 + 8, bot - 8], [x1 + 30, bot - 8]], C.ghost, 2.2);
        for (var d = 0; d < 5; d++) {
          stroke(ctx, [[x1 + 10 + d * 5, bot - 8], [x1 + 6 + d * 5, bot - 20]],
            C.ghost, 1, { alpha: 0.55 });
        }
        stroke(ctx, [[x1 + 8, bot - 8], [x1 + 8, yE]], C.hi, 1.8);
        dot(ctx, x1 + 8, yE, 3.6, C.hi);
        what = '固定端：端点的位置被钉死，斜率不管';
        cond = 'u(L,t) = 0';
        text(ctx, '端点被钉在轴上', x1 + 34, yE - 26, C.hi, 12, 'left');
        text(ctx, '斜率自由', x1 + 34, yE - 10, C.dim, 11.5, 'left');
      } else if (mode === 1) {
        what = '自由端：端点的高度不管，但那里的弦必须是平的';
        cond = 'uₓ(L,t) = 0';
        text(ctx, '切线水平', x1 + 34, yE - 26, C.hi, 12, 'left');
        text(ctx, '高度自由', x1 + 34, yE - 10, C.dim, 11.5, 'left');
      } else {
        /* 弹性支撑端：端点接一根弹簧，弹簧另一头固定在上面的横梁上。
           端点被拉离平衡位置 u 时，弹簧给出回复力 −k·u，
           与张力的竖直分量 T·u_x 配平：T·u_x = −k·u。 */
        var beamY = top - 26;
        stroke(ctx, [[x1 - 34, beamY], [x1 + 34, beamY]], C.ghost, 2.4);
        for (var b = 0; b < 6; b++) {
          stroke(ctx, [[x1 - 30 + b * 12, beamY], [x1 - 34 + b * 12, beamY + 11]],
            C.ghost, 1, { alpha: 0.5 });
        }
        spring(ctx, x1, beamY, yE, 9, C.curve2);
        text(ctx, '弹簧 k', x1 + 14, beamY + 10, C.curve2, 11.5, 'left');

        what = '弹性支撑端：端点的高度和斜率按一个系数挂钩';
        cond = 'uₓ(L,t) = −σ·u(L,t)';
        text(ctx, '斜率随高度变', x1 + 34, yE - 26, C.hi, 12, 'left');
        text(ctx, '回复力 −k·u 与张力配平', x1 + 34, yE - 10, C.dim, 11.5, 'left');
      }
      text(ctx, what, pad, H - 78, C.text, 13);
      text(ctx, '条件：' + cond, pad, H - 54, C.hi, 13.5);
      text(ctx, '同一个方程，末端换一种约束，整条曲线就换一种走法',
        pad, H - 28, C.dim, 12.5);
    }
  };

  /* ---------------- f2：脉冲走到端点 ---------------- */
  /* 有限差分模拟一维波动方程，只为看形状，不涉及第 3 章的解析解 */
  var N2 = 141, DX2 = 1 / (N2 - 1), LAM2 = 0.4, DT2 = LAM2 * DX2;
  var FPS = 25, FRAMES2 = 36;                 // 每帧 25 步，总时长 2.5
  var snaps2 = null;

  function initCond2() {
    var u = new Float64Array(N2 + 2), v = new Float64Array(N2 + 2);
    var c = 0.25, w = 0.05;
    for (var i = 1; i <= N2; i++) {
      var x = (i - 1) * DX2;
      var d = (x - c) / w;
      u[i] = Math.exp(-d * d);
      /* 右行波：u_t(x,0) = -a·φ'(x) */
      v[i] = (2 * (x - c) / (w * w)) * Math.exp(-d * d);
    }
    return [u, v];
  }

  function step2(up, uc, un, free) {
    /* 幽灵点必须加在"被读取的那一层"uc 上。若加在写出层 un 上，
       镜像关系会滞后一帧，自由端的反射系数会变成 2/3。 */
    if (free) { uc[0] = uc[2]; uc[N2 + 1] = uc[N2 - 1]; }
    else { uc[0] = 0; uc[N2 + 1] = 0; }
    for (var i = 1; i <= N2; i++) {
      if (!free && (i === 1 || i === N2)) { un[i] = 0; continue; }
      un[i] = 2 * uc[i] - up[i] + LAM2 * LAM2 *
        (uc[i + 1] - 2 * uc[i] + uc[i - 1]);
    }
  }

  function build2() {
    if (snaps2) return;
    snaps2 = { fix: [], fre: [] };
    var c0 = initCond2();
    var runs = [
      { free: false, arr: snaps2.fix },
      { free: true, arr: snaps2.fre }
    ];
    for (var r = 0; r < runs.length; r++) {
      /* 时间层 0 是初位移；时间层 1 由初位移加初速度一步得到 */
      var u0 = c0[0], v0 = c0[1];
      var prev = new Float64Array(N2 + 2);
      var cur = new Float64Array(N2 + 2);
      var next = new Float64Array(N2 + 2);
      for (var i = 1; i <= N2; i++) {
        prev[i] = u0[i];
        cur[i] = u0[i] + DT2 * v0[i];
      }
      var snap0 = new Float64Array(N2 + 2);
      for (var j = 1; j <= N2; j++) snap0[j] = cur[j];
      runs[r].arr.push(snap0);
      for (var f = 1; f < FRAMES2; f++) {
        for (var k = 0; k < FPS; k++) {
          step2(prev, cur, next, runs[r].free);
          var tmp = prev; prev = cur; cur = next; next = tmp;
        }
        var snap = new Float64Array(N2 + 2);
        for (var m = 1; m <= N2; m++) snap[m] = cur[m];
        runs[r].arr.push(snap);
      }
    }
  }

  var f2 = {
    hRatio: 0.78,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    draw: function (ctx, W, H, s) {
      build2();
      var idx = Math.round(clamp(s.t, 0, 1) * (FRAMES2 - 1));
      var pad = 58;
      var rowH = (H - 124) / 2;
      var titles = [
        ['固定端：u = 0', '回来的脉冲上下翻转了'],
        ['自由端：uₓ = 0', '回来的脉冲原样返回']
      ];

      for (var r = 0; r < 2; r++) {
        var top = 40 + r * (rowH + 40);
        var bot = top + rowH - 18;
        var arr = r === 0 ? snaps2.fix : snaps2.fre;
        var g = arr[idx];

        hgrid(ctx, pad, W - pad, top, bot, 3, 0.45);
        stroke(ctx, [[pad, bot], [W - pad, bot]], C.axis, 1);

        /* 端点的画法：固定端是墙，自由端是滚轮 */
        if (r === 0) {
          wall(ctx, pad - 14, top, bot, C.ghost);
          wall(ctx, W - pad + 14, top, bot, C.ghost);
        } else {
          stroke(ctx, [[pad - 14, bot], [pad + 14, bot]], C.ghost, 2);
          stroke(ctx, [[pad - 14, bot - 12], [pad, bot], [pad + 14, bot - 12]], C.ghost, 1.6);
          stroke(ctx, [[W - pad - 14, bot], [W - pad + 14, bot]], C.ghost, 2);
          stroke(ctx, [[W - pad - 14, bot - 12], [W - pad, bot], [W - pad + 14, bot - 12]], C.ghost, 1.6);
        }

        var pts = [];
        for (var i = 1; i <= N2; i++) {
          var x = (i - 1) * DX2;
          pts.push([pad + x * (W - 2 * pad), bot - g[i] * (bot - top) * 0.78]);
        }
        stroke(ctx, pts, C.curve, 2.4, { glow: 'rgba(88,196,221,.25)' });

        /* 标出脉冲现在在哪 */
        var peak = 0, px = 0;
        for (var j = 1; j <= N2; j++) {
          if (Math.abs(g[j]) > Math.abs(peak)) { peak = g[j]; px = (j - 1) * DX2; }
        }
        if (Math.abs(peak) > 0.04) {
          var ypk = bot - peak * (bot - top) * 0.78;
          dot(ctx, pad + px * (W - 2 * pad), ypk, 4, C.hi);
        }

        text(ctx, titles[r][0], pad, top - 14, C.text, 12.5);
        text(ctx, titles[r][1], W - pad, top - 14, C.hi, 12.5, 'right');
      }

      var tval = idx * FPS * DT2;
      text(ctx, 't = ' + fmt(tval, 2) + '（数值模拟：一维波动方程的有限差分解）',
        pad, H - 26, C.dim, 12);
      text(ctx, '同一个脉冲、同一个方程，只因端点不同，回来的样子差一个符号',
        W - pad, H - 26, C.dim, 12, 'right');
    }
  };

  /* ---------------- f3：端点上的弹簧有多硬 ---------------- */
  var f3 = {
    hRatio: 0.62,
    init: function () { return { sig: 1.2 }; },
    ctrl: [{ k: 'sig', min: 0, max: 6, step: 0.02, label: 'σ = k/T' }],
    draw: function (ctx, W, H, s) {
      var pad = 58, top = 44;
      var x0 = pad, x1 = Math.round(W * 0.56);
      var base = H - 128;
      var amp = (base - top) * 0.92;

      var h = 1 / (1 + s.sig);          // 端点位移（归一化）
      var mL = -s.sig * h;              // 端点斜率 = -σ·u(L)，正是那个平衡条件
      var us = hermite(0, 0.85, h, mL, 90);

      hgrid(ctx, x0, x1, top, base, 4, 0.5);
      stroke(ctx, [[x0, base], [x1, base]], C.axis, 1);
      text(ctx, 'u', x0 - 12, top, C.dim, 12, 'right');
      text(ctx, 'x = L', x1 + 12, base + 20, C.dim, 11.5, 'left');

      var pts = [];
      for (var i = 0; i < us.length; i++) {
        pts.push([x0 + (i / (us.length - 1)) * (x1 - x0), base - us[i][0] * amp]);
      }
      stroke(ctx, pts, C.curve, 2.6, { glow: 'rgba(88,196,221,.28)' });

      var yEnd = base - us[us.length - 1][0] * amp;
      wall(ctx, x0 - 16, base - 6, base + 6, C.ghost);

      /* 端点处的一对平衡力：张力的竖直分量（向上）与弹簧力（向下） */
      var F = s.sig * h;
      var len = 12 + 40 * Math.min(1, F / 2.2);
      arrow(ctx, x1, yEnd, x1, yEnd - len, C.hi, 2.2);
      arrow(ctx, x1, yEnd, x1, yEnd + len, C.curve2, 2.2);
      text(ctx, '张力竖直分量', x1 + 8, yEnd - len, C.hi, 11.5, 'left');
      text(ctx, '弹簧力', x1 + 8, yEnd + len, C.curve2, 11.5, 'left');

      /* 弹簧本体 */
      spring(ctx, x1, yEnd, base + 6, 9, C.curve2);
      stroke(ctx, [[x1 - 20, base + 6], [x1 + 24, base + 6]], C.curve2, 2);
      for (var d = 0; d < 6; d++) {
        stroke(ctx, [[x1 - 17 + d * 8, base + 6], [x1 - 24 + d * 8, base + 15]], C.curve2, 1, { alpha: 0.5 });
      }
      dot(ctx, x1, yEnd, 4.2, C.curve, 'rgba(88,196,221,.55)');

      /* 右边的小图：端点位移随 σ 怎么变 */
      var px0 = Math.round(W * 0.66), px1 = W - 44;
      var pt0 = top + 12, pt1 = base - 24;
      hgrid(ctx, px0, px1, pt0, pt1, 3, 0.45);
      stroke(ctx, [[px0, pt1], [px1, pt1]], C.axis, 1);
      stroke(ctx, [[px0, pt0], [px0, pt1]], C.axis, 1);
      var curve = [];
      for (var k = 0; k <= 60; k++) {
        var sg = k / 60 * 6;
        curve.push([px0 + sg / 6 * (px1 - px0), pt1 - (1 / (1 + sg)) * (pt1 - pt0)]);
      }
      stroke(ctx, curve, C.curve2, 2.2);
      dot(ctx, px0 + s.sig / 6 * (px1 - px0), pt1 - h * (pt1 - pt0), 4.4, C.hi);
      text(ctx, 'u(L) 随 σ 变化', px0, pt0 - 12, C.dim, 12);
      text(ctx, 'σ', px1 + 8, pt1 - 2, C.dim, 11.5);
      text(ctx, 'u', px0 - 8, pt0 + 2, C.dim, 11.5, 'right');

      /* 读数 */
      text(ctx, 'u(L) = ' + fmt(h, 3) + '，　uₓ(L) = −σ·u(L) = ' + fmt(mL, 3),
        pad, H - 78, C.text, 12.5);
      text(ctx, '检验：uₓ + σu = ' + fmt(mL + s.sig * h, 3) + '（恒为零）',
        pad, H - 56, C.curve2, 12.5);
      var word = s.sig < 0.12 ? 'σ ≈ 0：没有弹簧，端点是自由的，切线水平'
        : s.sig > 3 ? 'σ 很大：弹簧极硬，端点几乎不动，退化成固定端'
          : 'σ 中等：端点让一点，位移和斜率互相牵制';
      text(ctx, word, pad, H - 32, C.dim, 12.5);
      text(ctx, '(uₓ + σu)|₍ₓ=L₎ = 0', W - pad, H - 32, C.hi, 13, 'right');
    }
  };

  /* ---------------- f4：表面上两笔热量账要对平 ---------------- */
  var f4 = {
    hRatio: 0.58,
    init: function () { return { u: 60, u1: 20 }; },
    ctrl: [
      { k: 'u', min: 0, max: 100, step: 0.5, label: '表面温度 u' },
      { k: 'u1', min: 0, max: 100, step: 0.5, label: '外界温度 u₁' }
    ],
    draw: function (ctx, W, H, s) {
      var pad = 56, top = 40, bot = H - 116;
      var UIN = 80;                          // 物体深处的温度
      var qIn = UIN - s.u;                   // 内部传到表面的热流
      var qOut = s.u - s.u1;                 // 外界带走的热流

      var bx0 = pad, bx1 = Math.round(W * 0.40);
      hgrid(ctx, bx0, bx1, top, bot, 4, 0.45);
      var T = function (v) { return bot - (v / 100) * (bot - top); };
      stroke(ctx, [[bx0, T(UIN)], [bx1, T(UIN)]], C.grid2, 1, { dash: [4, 4] });
      stroke(ctx, [[bx0, T(UIN)], [bx0, T(0)]], C.grid2, 1, { dash: [4, 4] });
      text(ctx, '物体内部深处 u = ' + UIN, bx0 + 6, T(UIN) - 12, C.dim, 11.5);

      /* 内部到表面的温度分布 */
      stroke(ctx, [[bx0, T(UIN)], [bx1, T(s.u)]], C.curve, 2.4, { glow: 'rgba(88,196,221,.22)' });
      stroke(ctx, [[bx0, bot], [bx1, bot]], C.axis, 1);
      stroke(ctx, [[bx1, top - 6], [bx1, bot + 6]], C.curve, 2.4);
      text(ctx, '表面', bx1 + 6, T(s.u) - 12, C.curve, 11.5);
      stroke(ctx, [[bx1, T(s.u1)], [W - pad, T(s.u1)]], C.curve2, 1.4, { dash: [5, 5], alpha: 0.8 });
      text(ctx, '外界介质 u₁ = ' + fmt(s.u1, 0), W - pad, T(s.u1) - 14, C.curve2, 11.5, 'right');

      /* 两笔账：两根柱子 */
      var cx = Math.round(W * 0.60), cw = 44, cbase = H - 132, cmax = 110;
      var scale = cmax / 120;
      function bar(x, val, col, label) {
        var len = Math.abs(val) * scale;
        var up = val >= 0;
        var y1 = up ? cbase - len : cbase;
        ctx.fillStyle = col;
        ctx.fillRect(x - cw / 2, y1, cw, len);
        stroke(ctx, [[x - cw / 2 - 6, cbase], [x + cw / 2 + 6, cbase]], C.axis, 1);
        text(ctx, label, x, cbase + 18, C.dim, 11.5, 'center');
        text(ctx, (up ? '+' : '−') + fmt(Math.abs(val), 1), x, y1 - 12, col, 12, 'center');
      }
      bar(cx - 74, qIn, C.curve, '内部传入');
      bar(cx + 74, qOut, C.curve2, '外部带走');

      /* 表面上的两个箭头 */
      var yS = T(s.u);
      arrow(ctx, bx1 - 40, yS, bx1 - 8, yS, C.curve, 2.2);
      arrow(ctx, bx1 + 8, yS, bx1 + 40, yS, C.curve2, 2.2);

      var diff = qIn - qOut;
      var balanced = Math.abs(diff) < 0.5;
      var eq = (UIN + s.u1) / 2;
      text(ctx, '表面温度 u = ' + fmt(s.u, 1) + '　　平衡时应该是 u = (u深 + u₁)/2 = ' + fmt(eq, 1),
        pad, H - 62, C.text, 12.5);
      text(ctx, balanced ? '两笔账对平：表面不再升也不再降，温度停在这里'
        : (diff > 0 ? '内部传进来的比带走的多：表面还在升温' : '带走的比传进来的多：表面还在降温'),
        pad, H - 38, balanced ? C.curve2 : C.hi, 12.5);
    }
  };

  /* ---------------- f5：接缝处，位移连续、斜率跳变 ---------------- */
  /* ---------------- f5：两种材料接起来的弦 ----------------
     物理：接缝两侧波速不同（张力相同、线密度不同），但接缝处位移与斜率都连续。
     图上画的是同一条光滑的弦被"一分为二"：接缝前后是同一段曲线，
     变的只是它所满足的方程。 */
  var f5 = {
    hRatio: 0.54,
    init: function () { return { x0: 0.45, a: 1.6 }; },
    ctrl: [
      { k: 'x0', min: 0.2, max: 0.8, step: 0.005, label: '接缝位置' },
      { k: 'a', min: 0.6, max: 2.2, step: 0.02, label: '两段的波速比 a₂/a₁' }
    ],
    draw: function (ctx, W, H, s) {
      var pad = 64, top = 44, base = H - 116;
      var amp = (base - top) * 0.9;
      var X = function (x) { return pad + x * (W - 2 * pad); };

      U.axes(ctx, {
        x0: pad, x1: W - pad, y0: top, y1: base,
        fx: function (v) { return X(v); },
        fy: function (v) { return base - v * amp; },
        xt: [{ v: 0, label: '0' }, { v: s.x0, label: 'x₀' }, { v: 1, label: 'l' }],
        yt: [{ v: 0, label: '0' }],
        xl: 'x', yl: 'u'
      });

      var x0 = s.x0, h = 0.78;
      /* 整条弦是一条光滑曲线：在接缝处位移与斜率都连续，所以没有折角 */
      var mL = -0.9, mR = -0.9;
      var L = hermite(0, 0.9, h, mL, 60);
      var R = hermite(h, mR, 0, -0.7, 60);
      var pts = [];
      var i, t;
      for (i = 0; i < L.length; i++) {
        t = i / (L.length - 1);
        pts.push([X(t * x0), base - L[i][0] * amp]);
      }
      for (i = 0; i < R.length; i++) {
        t = i / (R.length - 1);
        pts.push([X(x0 + t * (1 - x0)), base - R[i][0] * amp]);
      }
      stroke(ctx, pts, C.curve, 2.8, { glow: 'rgba(88,196,221,.28)' });

      var xs = X(x0), ys = base - h * amp;
      stroke(ctx, [[xs, top - 8], [xs, base + 8]], C.hi, 1, { dash: [4, 4], alpha: 0.75 });
      dot(ctx, xs, ys, 4.6, C.hi);

      /* 两段用不同底色标出：同一条弦，分属两个方程 */
      stroke(ctx, [[pad, base + 32], [xs, base + 32]], C.curve2, 3);
      stroke(ctx, [[xs, base + 32], [W - pad, base + 32]], C.hi, 3);
      text(ctx, '第一段：a₁²u₁ₓₓ', (pad + xs) / 2, base + 52, C.curve2, 12, 'center');
      text(ctx, '第二段：a₂²u₂ₓₓ', (xs + W - pad) / 2, base + 52, C.hi, 12, 'center');

      /* 切线：两段斜率相同，所以接缝处光滑 */
      var tanL = 30;
      stroke(ctx, [[xs - tanL, ys - mL * amp * tanL / (W - 2 * pad)], [xs + 4, ys]],
        C.curve2, 1.8, { dash: [5, 4], alpha: 0.9 });
      stroke(ctx, [[xs - 4, ys], [xs + tanL, ys + mR * amp * tanL / (W - 2 * pad)]],
        C.hi, 1.8, { dash: [5, 4], alpha: 0.9 });

      text(ctx, '接缝 x = ' + fmt(x0, 2), xs, base + 14, C.dim, 11.5, 'center');
      text(ctx, '位移连续：u₁(x₀,t) = u₂(x₀,t) = ' + fmt(h, 2), pad, H - 44, C.curve, 12.5);
      text(ctx, '斜率连续：u₁ₓ = u₂ₓ = ' + fmt(mL, 2), pad, H - 22, C.curve, 12.5);
      text(ctx, 'a₂/a₁ = ' + fmt(s.a, 2) + '：换的是方程，条件不变',
        W - pad, H - 44, C.dim, 12.5, 'right');
    }
  };

  /* ---------------- f6：同一块区域，换个方向数 ---------------- */
  /* ∫₀ᵗ∫₀^τ f(s)ds dτ 与 ∫₀ᵗ(t−s)f(s)ds 数的是同一块区域，
     只是切条带的方向不同。图把那块区域画出来。 */
  var f6 = {
    hRatio: 0.80,
    time: true,
    init: function () { return { t: 1, tt: 1, mode: 0 }; },
    ctrl: [
      { k: 'tt', min: 0.3, max: 1, step: 0.01, label: '积分上限 t' },
      { k: 't', min: 0, max: 1, step: 0.005, label: '扫过' }
    ],
    btns: [{
      k: 'mode', items: [
        { label: '按 τ 切', v: 0 },
        { label: '按 s 切', v: 1 }
      ]
    }],
    draw: function (ctx, W, H, s) {
      var mode = Math.round(s.mode);
      var pad = 76, top = 48, bot = H - 108;
      var right = W - 210;
      var T = s.tt;

      /* (s,τ) → 像素 */
      var X = function (sv) { return pad + sv / T * (right - pad); };
      var Y = function (tv) { return bot - tv / T * (bot - top); };

      /* 区域：0 ≤ s ≤ τ ≤ t */
      var region = [[X(0), Y(0)], [X(0), Y(T)], [X(T), Y(T)]];
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = C.curve;
      ctx.beginPath();
      ctx.moveTo(region[0][0], region[0][1]);
      for (var r = 1; r < region.length; r++) ctx.lineTo(region[r][0], region[r][1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      stroke(ctx, region, C.axis, 1.4);
      stroke(ctx, [[X(0), Y(0)], [X(T), Y(T)]], C.dim, 1.2, { dash: [5, 4] });

      /* 条带 */
      var N = 12;
      var done = s.t * N;
      for (var k = 0; k < N; k++) {
        var on = k < done;
        var cur = on && k === Math.floor(done) - 1;
        var col = cur ? C.hi : (on ? C.curve : C.grid2);
        var wdt = cur ? 2.4 : (on ? 1.8 : 1);
        if (mode === 0) {
          /* 按 τ 切：固定 τ，s 从 0 到 τ */
          var tv = (k + 0.5) / N * T;
          stroke(ctx, [[X(0), Y(tv)], [X(tv), Y(tv)]], col, wdt,
            { alpha: on ? 0.95 : 0.5 });
        } else {
          /* 按 s 切：固定 s，τ 从 s 到 t */
          var sv = (k + 0.5) / N * T;
          stroke(ctx, [[X(sv), Y(sv)], [X(sv), Y(T)]], col, wdt,
            { alpha: on ? 0.95 : 0.5 });
        }
      }

      /* 坐标轴 */
      U.axes(ctx, {
        x0: pad, x1: right, y0: top, y1: bot,
        fx: function (v) { return X(v); },
        fy: function (v) { return Y(v); },
        xt: [{ v: 0, label: '0' }, { v: T / 2, label: fmt(T / 2, 2) }, { v: T, label: fmt(T, 2) }],
        yt: [{ v: 0, label: '0' }, { v: T / 2, label: fmt(T / 2, 2) }, { v: T, label: fmt(T, 2) }],
        xl: 's', yl: 'τ'
      });
      text(ctx, 'τ = t', X(T), Y(T) - 14, C.dim, 11, 'right');

      /* 右侧：两种切法的算式 */
      var rx = right + 30;
      text(ctx, mode === 0 ? '按 τ 切：固定 τ' : '按 s 切：固定 s', rx, top + 24,
        mode === 0 ? C.curve : C.hi, 13);
      text(ctx, mode === 0 ? '每条从 s=0 到 s=τ' : '每条从 τ=s 到 τ=t', rx, top + 44, C.dim, 12);
      text(ctx, mode === 0 ? '长度 = τ' : '高度 = t − s', rx, top + 66, C.text, 13);

      var fml = mode === 0
        ? '\\int_0^t \\int_0^\\tau f(s)\\,ds\\,d\\tau'
        : '\\int_0^t (t-s)\\,f(s)\\,ds';
      U.mtext(ctx, fml, rx, top + 94, { color: C.text, size: 14 });

      var curIdx = Math.min(N - 1, Math.max(0, Math.floor(done)));
      var val = mode === 0 ? (curIdx + 0.5) / N * T : T - (curIdx + 0.5) / N * T;
      text(ctx, '第 ' + (curIdx + 1) + ' 条：' + (mode === 0 ? '长度 ' : '高度 ') + fmt(val, 3),
        rx, top + 122, C.text, 12);

      text(ctx, '两条切法数的是同一块三角形区域，所以总数相同——那个 t − s 就是"按 s 切时每条有多高"',
        pad, H - 56, C.dim, 12.5);
      text(ctx, '被积函数 f(s) = uₓₓ(x,s) 在每一条上的值不变，只是取样的条带换了',
        pad, H - 30, C.dim, 12);
    }
  };

  /* ---------------- f7：解是一族曲线 ---------------- */
  var f7 = {
    hRatio: 0.58,
    init: function () { return { A: 0.8, k: 1 }; },
    ctrl: [
      { k: 'A', min: -1.2, max: 1.2, step: 0.02, label: 'φ 的幅值' },
      { k: 'k', min: 1, max: 4, step: 1, label: 'φ 的形状' }
    ],
    draw: function (ctx, W, H, s) {
      var pad = 64, top = 50, bot = H - 104;
      var x0 = pad, x1 = W - 60;

      /* y 取五个值，偏移半个周期开头：这样无论 k 取几，五条曲线都分得开 */
      var ys = [0.4, 1.4, 2.4, 3.4, 4.4];
      var phis = ys.map(function (yv) { return s.A * Math.sin(s.k * yv); });
      var lo = -1 + Math.min.apply(null, phis);
      var hi = 1 + Math.max.apply(null, phis);
      var c = (lo + hi) / 2, half = (hi - lo) / 2;
      var mid = top + (bot - top) * 0.46;
      var amp = (bot - top) * 0.44 / half;
      var fy = function (v) { return mid - (v - c) * amp; };

      var yt = [{ v: lo, label: fmt(lo, 1) }];
      if (lo < -0.01 && hi > 0.01) yt.push({ v: 0, label: '0' });
      yt.push({ v: hi, label: fmt(hi, 1) });

      U.axes(ctx, {
        x0: x0, x1: x1, y0: top, y1: bot,
        fx: function (v) { return x0 + v / (2 * Math.PI) * (x1 - x0); },
        fy: fy,
        xt: [{ v: 0, label: '0' }, { v: Math.PI, label: 'π' }, { v: 2 * Math.PI, label: '2π' }],
        yt: yt,
        xl: 'x', yl: 'u'
      });

      /* φ(y) = A·sin(k·y)：五条曲线只是上下平移 */
      var cols = [C.curve2, C.curve, C.hi, C.warn, C.grid2];
      for (var j = 0; j < 5; j++) {
        var pts = [];
        for (var i = 0; i <= 160; i++) {
          var x = i / 160 * 2 * Math.PI;
          var u = Math.sin(x) + phis[j];
          pts.push([x0 + x / (2 * Math.PI) * (x1 - x0), fy(u)]);
        }
        stroke(ctx, pts, cols[j], j === 2 ? 2.6 : 1.9,
          { alpha: j === 2 ? 1 : 0.9, glow: j === 2 ? 'rgba(88,196,221,.22)' : null });
      }

      text(ctx, '斜率都一样：uₓ = cos x', x1, top - 14, C.hi, 12.5, 'right');
      text(ctx, 'φ(y) = ' + fmt(s.A, 2) + '·sin(' + fmt(s.k, 2) + '·y)',
        pad, H - 58, C.text, 12.5);
      text(ctx, 'y 取 0.4、1.4、2.4、3.4、4.4 五个值，得到五条平移量不同的曲线',
        pad, H - 34, C.dim, 12.5);
      text(ctx, '差别只在 φ(y) 这一项，它是任意函数',
        x1, H - 58, C.dim, 12.5, 'right');
    }
  };

  /* ---------------- f8：挂着小球的接缝 ----------------
     物理：接缝处挂着有质量的小球，弦在那里被拽出一个 V 形折角（接缝是最低点）。
     两端固定在 u = 0，球把结点拽到 u_J：
        左段斜率 u₁ₓ = u_J / x₀   （负），右段斜率 u₂ₓ = −u_J / (l − x₀)  （正）
     准静态平衡 T(sinθ₁ + sinθ₂) = mg，小角下 sinθ ≈ tanθ ≈ 斜率，于是
        T(u₂ₓ − u₁ₓ) = m·g
     图上画的就是这个：两支沿弦方向朝外的张力 T₁、T₂，加一支向下的 mg。 */
  var f8 = {
    hRatio: 0.42,
    init: function () { return { m: 0.6 }; },
    ctrl: [{ k: 'm', min: 0, max: 1.0, step: 0.01, label: '小球质量 m（T = 1, g = 1）' }],
    draw: function (ctx, W, H, s) {
      var pad = 74, top = 26, bot = H - 46;
      var x0 = pad, x1 = W - 236;
      var x0s = 0.42;                       /* 接缝位置 x₀/l */

      var uJ = -s.m * x0s * (1 - x0s);     /* 结点的下沉量（负值） */
      var u1 = uJ / x0s;                   /* 左段斜率（负） */
      var u2 = -uJ / (1 - x0s);            /* 右段斜率（正） */

      var uHi = 0.09, uLo = -0.27;
      var yZero = top + uHi / (uHi - uLo) * (bot - top);
      var amp = (bot - top) / (uHi - uLo);
      var X = function (v) { return x0 + v * (x1 - x0); };
      var Y = function (u) { return yZero - u * amp; };

      var jx = X(x0s), jy = Y(uJ);

      /* 坐标：u = 0 的水平线就是两端固定的高度 */
      stroke(ctx, [[x0 - 12, Y(0)], [x1 + 16, Y(0)]], C.axis, 1.2);
      stroke(ctx, [[x0, Y(uLo)], [x0, Y(uHi)]], C.axis, 1.2);
      text(ctx, 'u', x0 - 9, Y(uHi) + 12, C.dim, 12, 'right');
      text(ctx, 'x', x1 + 20, Y(0) - 7, C.dim, 12);
      text(ctx, '0', x0 - 9, Y(0) - 7, C.faint, 10.5, 'right');
      text(ctx, 'x₀', jx, Y(0) + 16, C.faint, 11, 'center');
      text(ctx, 'l', x1 + 6, Y(0) + 16, C.faint, 11);

      /* 两端固定支座 */
      stroke(ctx, [[x0 - 17, Y(0) - 7], [x0 - 17, Y(0) + 7]], C.ghost, 2.4);
      stroke(ctx, [[x1 + 17, Y(0) - 7], [x1 + 17, Y(0) + 7]], C.ghost, 2.4);

      /* 弦：两段直线（忽略弦自重时，每段都是两力杆） */
      stroke(ctx, [[X(0), Y(0)], [jx, jy]], C.curve, 2.8, { glow: 'rgba(88,196,221,.22)' });
      stroke(ctx, [[jx, jy], [X(1), Y(0)]], C.curve, 2.8, { glow: 'rgba(88,196,221,.22)' });

      /* 结点处的水平参考线，θ₁、θ₂ 都是它与弦的夹角 */
      stroke(ctx, [[jx - 58, jy], [jx + 58, jy]], C.ghost, 1, { dash: [4, 4], alpha: 0.6 });

      /* 两支张力：沿弦、朝外 */
      var T1 = 30, T2 = 30;
      var dxL = X(0) - jx, dyL = Y(0) - jy;
      var lenL = Math.hypot(dxL, dyL) || 1; dxL /= lenL; dyL /= lenL;
      var dxR = X(1) - jx, dyR = Y(0) - jy;
      var lenR = Math.hypot(dxR, dyR) || 1; dxR /= lenR; dyR /= lenR;
      U.arrow(ctx, jx + dxL * 11, jy + dyL * 11, jx + dxL * (11 + T1), jy + dyL * (11 + T1),
        C.curve2, 2.2);
      U.arrow(ctx, jx + dxR * 11, jy + dyR * 11, jx + dxR * (11 + T2), jy + dyR * (11 + T2),
        C.hi, 2.2);
      /* 标签挪到弦的外侧，免得压住弦，也免得跟 θ₁、θ₂ 撞在一起 */
      text(ctx, 'T₁', jx + dxL * (11 + T1) - dyL * 16, jy + dyL * (11 + T1) + dxL * 16,
        C.curve2, 12, 'center');
      text(ctx, 'T₂', jx + dxR * (11 + T2) + dyR * 16, jy + dyR * (11 + T2) - dxR * 16,
        C.hi, 12, 'center');

      /* 两个夹角：θ₁ 是左段与水平线的夹角，θ₂ 是右段的 */
      var aL = Math.atan2(dyL, dxL); if (aL > 0) aL -= 2 * Math.PI;   /* 落在 (−π, 0] */
      var aR = Math.atan2(dyR, dxR);                                    /* 落在 [−π/2, 0) */
      var R = 34;
      var arc = function (a0, a1) {
        if (Math.abs(a1 - a0) < 0.01) return;
        var pts = [];
        for (var i = 0; i <= 14; i++) {
          var a = a0 + (a1 - a0) * i / 14;
          pts.push([jx + R * Math.cos(a), jy + R * Math.sin(a)]);
        }
        stroke(ctx, pts, C.dim, 1.4);
      };
      arc(-Math.PI, aL);
      arc(0, aR);
      var mid1 = (-Math.PI + aL) / 2, mid2 = aR / 2;
      /* θ 标签放在夹角内部；夹角退化成 0 时不画 */
      if (Math.abs(aL + Math.PI) > 0.06) {
        text(ctx, 'θ₁', jx + (R * 0.62) * Math.cos(mid1), jy + (R * 0.62) * Math.sin(mid1),
          C.curve2, 12, 'center');
      }
      if (Math.abs(aR) > 0.06) {
        text(ctx, 'θ₂', jx + (R * 0.62) * Math.cos(mid2), jy + (R * 0.62) * Math.sin(mid2),
          C.hi, 12, 'center');
      }

      /* 小球与重力 */
      var ballR = 4 + 6 * Math.min(1, s.m);
      dot(ctx, jx, jy, ballR, C.warn, 'rgba(252,98,85,.3)');
      var arrowLen = 42 * Math.min(1, s.m);
      if (arrowLen > 3) {
        U.arrow(ctx, jx, jy + ballR, jx, jy + ballR + arrowLen, C.warn, 2.2);
        text(ctx, 'mg', jx + 11, jy + ballR + 14, C.warn, 12, 'left');
      }

      /* 右侧读数 */
      var rx = x1 + 34;
      text(ctx, 'm = ' + fmt(s.m, 2), rx, top + 10, C.text, 13.5);
      text(ctx, s.m < 0.02 ? '没有小球：' : '小球在这里：', rx, top + 32, C.dim, 12.5);
      text(ctx, s.m < 0.02 ? '弦是直的，两侧斜率接上'
        : '弦被拽出一个折角', rx, top + 52, s.m < 0.02 ? C.curve2 : C.hi, 12.5);
      text(ctx, 'u_J = ' + fmt(uJ, 3), rx, top + 78, C.dim, 12);
      text(ctx, 'u₁ₓ = ' + fmt(u1, 2), rx, top + 100, C.curve2, 12);
      text(ctx, 'u₂ₓ = ' + fmt(u2, 2), rx, top + 120, C.hi, 12);
      text(ctx, '差 = ' + fmt(u2 - u1, 2), rx, top + 144, C.text, 12.5);
      text(ctx, '= m·g/T（准静态）', rx, top + 164, C.text, 12.5);
      text(ctx, '位移处处连续：接缝只有一个点', rx, top + 194, C.dim, 12);
    }
  };

  /* ---------------- f9：例一 弹性杆的纵振动 ----------------
     初始位移是一条直线 φ(x) = (b/l)·x：左端过原点，右端被拉高。
     左端固定 → u(0,t)=0 ✓（直线过原点，相容）。
     右端自由 → E·u_x(l,t)=0，即那里的切线要水平；
     但初始直线的切线斜率是 b/l ≠ 0 —— 初值与边界条件在右端对不上。
     这不是画错，是真的不相容：没有古典解，只有弱解（1.4 讲）。 */
  var f9 = {
    hRatio: 0.54,
    init: function () { return { b: 0.6 }; },
    ctrl: [{ k: 'b', min: 0.15, max: 1.2, step: 0.01, label: '拉伸比例 b/l' }],
    draw: function (ctx, W, H, s) {
      var pad = 118, top = 44, bot = H - 112;
      var right = Math.round(W * 0.60);
      var X = function (x) { return pad + x * (right - pad); };
      var Y = function (u) { return bot - u * (bot - top) * 0.82; };

      U.axes(ctx, {
        x0: pad, x1: right, y0: top, y1: bot,
        fx: X, fy: Y,
        xt: [{ v: 0, label: '0' }, { v: 0.5, label: 'l/2' }, { v: 1, label: 'l' }],
        yt: [{ v: 0, label: '0' }, { v: 0.5, label: '' }, { v: 1, label: '' }],
        xl: 'x', yl: 'u'
      });

      /* 初始形状：一条直线 */
      var b = s.b;
      stroke(ctx, [[X(0), Y(0)], [X(1), Y(b)]], C.curve, 2.8, { glow: 'rgba(88,196,221,.24)' });
      text(ctx, 't = 0 的初始形状：一条直线', pad, top - 12, C.dim, 12);

      /* 左端：固定 */
      stroke(ctx, [[pad - 16, Y(0) - 7], [pad - 16, Y(0) + 7]], C.ghost, 2.4);
      for (var d = 0; d < 5; d++) {
        stroke(ctx, [[pad - 14 + d * 5, Y(0) + 7], [pad - 18 + d * 5, Y(0) + 16]],
          C.ghost, 1, { alpha: 0.5 });
      }
      dot(ctx, X(0), Y(0), 4.4, C.curve);
      text(ctx, '固定端 u(0,t) = 0', X(0) + 8, Y(0) - 14, C.curve2, 11.5, 'left');

      /* 右端：自由端 */
      var xe = X(1), ye = Y(b);
      dot(ctx, xe, ye, 4.4, C.curve);
      /* 实际切线（斜的） */
      var tan = 46;
      var dy = b * (bot - top) * 0.82 * tan / (right - pad);
      stroke(ctx, [[xe - tan, ye - dy], [xe + 4, ye]], C.warn, 2);
      /* 自由端要求的切线（水平的） */
      stroke(ctx, [[xe - tan, ye], [xe + tan, ye]], C.hi, 1.8, { dash: [6, 5] });
      text(ctx, '实际切线', xe - tan - 6, ye - dy + 14, C.warn, 11.5, 'right');
      text(ctx, '要求', xe + 8, ye + 12, C.hi, 11.5, 'left');

      /* 冲突标记 */
      var mx = xe - 24, my = ye + 18;
      stroke(ctx, [[mx - 6, my - 6], [mx + 6, my + 6]], C.warn, 2.2);
      stroke(ctx, [[mx - 6, my + 6], [mx + 6, my - 6]], C.warn, 2.2);

      /* 右侧读数 */
      var rx = right + 44;
      text(ctx, '初始条件', rx, top + 6, C.dim, 12);
      U.mtext(ctx, '\\varphi(x) = (b/l)\\,x', rx, top + 28, { color: C.text, size: 13.5 });
      text(ctx, '一根均匀拉伸的杆，形状是直线', rx, top + 50, C.dim, 11.5);

      text(ctx, '边界条件', rx, top + 82, C.dim, 12);
      U.mtext(ctx, 'u(0,t)=0,\\quad E\\,u_x(l,t)=0', rx, top + 104, { color: C.text, size: 13 });
      text(ctx, '左端钉死，右端不受力', rx, top + 126, C.dim, 11.5);

      text(ctx, '左端对得上', rx, top + 158, C.curve2, 12.5);
      text(ctx, '直线过原点', rx, top + 178, C.dim, 11.5);
      text(ctx, '右端对不上', rx, top + 202, C.warn, 12.5);
      text(ctx, '斜率 = b/l = ' + fmt(b, 2) + '，但要的是 0', rx, top + 222, C.dim, 11.5);

      text(ctx, '这就是 2.3 节说的"初值和边界条件打架"：', pad, H - 62, C.warn, 12.5);
      text(ctx, '右端在 t=0 就有应力，应力波立刻从那里往回传。所以没有古典解，只有弱解。',
        pad, H - 38, C.text, 12.5);
    }
  };

  /* ---------------- f10：例二 均匀杆导热的三种边界 ----------------
     同一根杆，三种端点条件。初始温度是中间高、两边低的一团。
     Dirichlet 端：端点值被定死 → 图像上端点必须过那条水平线。
     Neumann 端：端点绝热 → 图像上端点的切线必须水平。 */
  var f10 = {
    hRatio: 0.52,
    init: function () { return { mode: 0 }; },
    btns: [{
      k: 'mode', items: [
        { label: '两端零度', v: 0 },
        { label: '两端绝热', v: 1 },
        { label: '一零度一绝热', v: 2 }
      ]
    }],
    draw: function (ctx, W, H, s) {
      var mode = Math.round(s.mode);
      var pad = 66, top = 44, bot = H - 116;
      var right = Math.round(W * 0.62);
      var X = function (x) { return pad + x * (right - pad); };
      var Y = function (u) { return bot - u * (bot - top) * 0.8; };

      /* 初始温度：一团中间高 */
      var u0 = function (x) { return 0.62 * Math.sin(Math.PI * x); };

      U.axes(ctx, {
        x0: pad, x1: right, y0: top, y1: bot,
        fx: X, fy: Y,
        xt: [{ v: 0, label: '0' }, { v: 0.5, label: 'l/2' }, { v: 1, label: 'l' }],
        yt: [{ v: 0, label: '0' }],
        xl: 'x', yl: 'u'
      });

      /* 两端各是什么条件 */
      var leftD = (mode === 0 || mode === 2);
      var rightD = (mode === 0);
      var leftN = !leftD, rightN = !rightD;

      /* u = 0 的水平线（零度端要落在这条线上） */
      stroke(ctx, [[pad - 10, Y(0)], [right + 10, Y(0)]], C.grid2, 1.2, { dash: [4, 4] });
      text(ctx, '0 ℃', pad - 16, Y(0) - 8, C.faint, 10.5, 'right');

      /* 初始温度曲线 */
      var pts = [];
      for (var i = 0; i <= 120; i++) {
        var x = i / 120;
        pts.push([X(x), Y(u0(x))]);
      }
      stroke(ctx, pts, C.curve, 2.8, { glow: 'rgba(88,196,221,.24)' });
      text(ctx, 't = 0 的温度分布', pad, top - 12, C.dim, 12);

      /* 左端 */
      drawEnd(ctx, X(0), Y(u0(0)), Y(0), leftD, leftN, 'left');
      /* 右端 */
      drawEnd(ctx, X(1), Y(u0(1)), Y(0), rightD, rightN, 'right');
      /* 热流方向：q = −k·u_x，热总是从热的地方流向冷的地方。
         峰顶左侧 uₓ > 0，热流向左；右侧 uₓ < 0，热流向右。 */
      for (var k2 = 1; k2 <= 5; k2++) {
        var xa = k2 / 6;
        var up = u0(xa + 0.01) > u0(xa - 0.01);
        var px = X(xa), py = Y(u0(xa));
        var dir = up ? -1 : 1;             /* 左侧向左，右侧向右 */
        U.arrow(ctx, px, py - 11, px + 16 * dir, py - 11, C.hi, 1.8, 7);
      }

      /* 读数 */
      var rx = right + 34;
      text(ctx, mode === 0 ? '两端保持零度' : mode === 1 ? '两端绝热' : '左端零度、右端绝热',
        rx, top + 8, C.text, 13);
      text(ctx, leftD ? 'u(0,t) = 0' : 'uₓ(0,t) = 0', rx, top + 34, leftD ? C.curve2 : C.hi, 12.5);
      text(ctx, rightD ? 'u(l,t) = 0' : 'uₓ(l,t) = 0', rx, top + 56, rightD ? C.curve2 : C.hi, 12.5);
      text(ctx, leftD ? '端点被按在 0 ℃ 上' : '端点绝热：热量不流出去', rx, top + 82,
        C.dim, 11.5);
      text(ctx, rightD ? '端点被按在 0 ℃ 上' : '端点绝热：热量不流出去', rx, top + 104,
        C.dim, 11.5);

      text(ctx, '左端', pad + 34, bot - 14, leftD ? C.curve2 : C.hi, 11.5);
      text(ctx, '右端', right - 34, bot - 14, rightD ? C.curve2 : C.hi, 11.5, 'right');

      text(ctx, '三行都是齐次边界条件。区别只在端点约束的是值还是斜率。',
        pad, H - 62, C.text, 12.5);
      text(ctx, '绝热端 = 图像上切线水平的地方，因为热流密度 q = −k·uₓ，uₓ = 0 就没有热流。',
        pad, H - 38, C.dim, 12.5);
    }
  };

  /* 一端的标记：零度（值定死）画温度计，绝热（斜率定死）画保温层。
     标记一律画在轴线内侧，免得伸出绘图区。 */
  function drawEnd(ctx, ex, ey, yZero, isD, isN, side) {
    var inward = side === 'left' ? 1 : -1;
    if (isD) {
      /* 端点被按在 0 ℃ 上：画一个接地的热库（贴在 0 ℃ 那条线上） */
      stroke(ctx, [[ex, ey], [ex, yZero]], C.curve2, 1.6, { dash: [4, 3] });
      dot(ctx, ex, ey, 4.4, C.curve2);
      var bx = ex + 22 * inward;
      stroke(ctx, [[bx - 9, yZero - 10], [bx - 9, yZero + 2]], C.curve2, 2);
      stroke(ctx, [[bx - 9, yZero - 10], [bx + 9, yZero - 10]], C.curve2, 2);
      for (var g = 0; g < 4; g++) {
        stroke(ctx, [[bx - 10 + g * 8, yZero - 10], [bx - 14 + g * 8, yZero - 19]], C.curve2, 1,
          { alpha: 0.5 });
      }
    } else {
      /* 绝热：端点切线水平，画一段保温层 */
      stroke(ctx, [[ex - 14, ey], [ex + 14, ey]], C.hi, 1.8, { dash: [6, 5] });
      dot(ctx, ex, ey, 4.4, C.hi);
      var wx = ex + 20 * inward;
      stroke(ctx, [[wx, ey - 12], [wx, ey + 12]], C.hi, 2.2);
      stroke(ctx, [[wx - 4, ey - 12], [wx + 4, ey - 12]], C.hi, 2.2);
      stroke(ctx, [[wx - 4, ey + 12], [wx + 4, ey + 12]], C.hi, 2.2);
    }
  }

  /* ---------------- f11：例三 柱形管里气体的扩散 ----------------
     左端封闭（uₓ(0,t)=0，绝热），右端开放（u(l,t)=u₀）。
     初始管内处处没有这种气体（u ≡ 0）。
     拖时间看浓度从开口端往里推进——这是有限差分数值模拟。 */
  var ND = 121, DXD = 1 / (ND - 1), RTD = 0.45;
  var DTD = RTD * DXD * DXD;
  var FRD = 44, FPSD = 120, snapD = null;

  function initD() {
    var u = new Float64Array(ND + 2);
    return u;                      /* 初始处处 0 */
  }

  function stepD(cur, next) {
    /* 左端封闭、绝热：幽灵点加在被读的那一层上 */
    cur[0] = cur[2];
    for (var i = 1; i <= ND; i++) {
      next[i] = cur[i] + RTD * (cur[i + 1] - 2 * cur[i] + cur[i - 1]);
    }
    next[ND + 1] = 1;              /* 右端开放：浓度被外面定死 */
  }

  function buildD() {
    if (snapD) return;
    snapD = [];
    var cur = initD(), next = new Float64Array(ND + 2);
    var s0 = new Float64Array(ND + 2);
    snapD.push(s0);
    for (var f = 1; f < FRD; f++) {
      for (var k = 0; k < FPSD; k++) {
        stepD(cur, next);
        var tmp = cur; cur = next; next = tmp;
      }
      var s = new Float64Array(ND + 2);
      for (var j = 1; j <= ND; j++) s[j] = cur[j];
      snapD.push(s);
    }
  }

  var f11 = {
    hRatio: 0.56,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    draw: function (ctx, W, H, s) {
      buildD();
      var idx = Math.round(clamp(s.t, 0, 1) * (FRD - 1));
      var g = snapD[idx];

      var pad = 92, top = 44, bot = H - 116;
      var right = Math.round(W * 0.60);
      var X = function (x) { return pad + x * (right - pad); };
      var Y = function (u) { return bot - u * (bot - top) * 0.82; };

      U.axes(ctx, {
        x0: pad, x1: right, y0: top, y1: bot,
        fx: X, fy: Y,
        xt: [{ v: 0, label: '0' }, { v: 0.5, label: 'l/2' }, { v: 1, label: 'l' }],
        yt: [{ v: 0, label: '0' }, { v: 1, label: 'u₀' }],
        xl: 'x', yl: 'u'
      });

      /* 管子：左端封口，右端开口 */
      stroke(ctx, [[pad - 22, top - 8], [pad - 22, bot + 10]], C.ghost, 2.6);
      stroke(ctx, [[right + 20, top - 8], [right + 20, bot + 10]], C.ghost, 2.6);
      text(ctx, '封闭', pad - 28, top - 14, C.dim, 11.5, 'right');
      text(ctx, '开口', right + 26, top - 14, C.dim, 11.5, 'left');

      /* 外面恒定的浓度 u₀ */
      stroke(ctx, [[right, Y(1)], [right + 18, Y(1)]], C.hi, 2);
      text(ctx, '管外 u₀', right + 22, Y(1) - 12, C.hi, 11.5, 'left');

      /* 浓度曲线 */
      var pts = [];
      for (var i = 1; i <= ND; i++) {
        var x = (i - 1) * DXD;
        pts.push([X(x), Y(g[i])]);
      }
      stroke(ctx, pts, C.curve, 2.8, { glow: 'rgba(88,196,221,.24)' });

      /* 封闭端绝热：那里切线水平 */
      stroke(ctx, [[X(0) - 14, Y(g[1])], [X(0) + 14, Y(g[1])]], C.hi, 1.6, { dash: [6, 5] });

      /* 前沿位置：从左往右扫，第一次超过阈值的地方就是前沿 */
      var front = 0, thr = 0.05;
      for (var j = 1; j <= ND; j++) {
        if (g[j] > thr) { front = (j - 1) * DXD; break; }
      }
      if (front > 0.01) {
        stroke(ctx, [[X(front), Y(0)], [X(front), Y(1)]], C.warn, 1.2, { dash: [4, 4], alpha: 0.6 });
        text(ctx, '前沿 x ≈ ' + fmt(front, 2) + 'l', X(front) - 6, Y(0) + 16, C.warn, 11, 'right');
      }

      var tval = idx * FPSD * DTD;
      text(ctx, 't = ' + fmt(tval, 3) + '（扩散方程的有限差分解）', pad, H - 62, C.dim, 12);
      text(ctx, idx === 0 ? '刚放进管子：里面一点这种气体都没有'
        : '气体从开口端往里渗，前沿越推越深',
        pad, H - 38, idx === 0 ? C.hi : C.text, 12.5);

      /* 右栏 */
      var rx = right + 76;
      text(ctx, '边界条件', rx, top + 6, C.dim, 12);
      U.mtext(ctx, 'u_x(0,t)=0,\\quad u(l,t)=u_0', rx, top + 28, { color: C.text, size: 13 });
      text(ctx, '封闭端绝热：分子出不去', rx, top + 52, C.dim, 11.5);
      text(ctx, '开口端浓度被外面定死', rx, top + 74, C.dim, 11.5);
      text(ctx, '初始条件', rx, top + 106, C.dim, 12);
      U.mtext(ctx, 'u(x,0)=0', rx, top + 128, { color: C.text, size: 13 });
      text(ctx, '一开始管内没有这种气体', rx, top + 152, C.dim, 11.5);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
  window.MPDE.fig('f4', f4);
  window.MPDE.fig('f5', f5);
  window.MPDE.fig('f6', f6);
  window.MPDE.fig('f7', f7);
  window.MPDE.fig('f8', f8);
  window.MPDE.fig('f9', f9);
  window.MPDE.fig('f10', f10);
  window.MPDE.fig('f11', f11);
})();
