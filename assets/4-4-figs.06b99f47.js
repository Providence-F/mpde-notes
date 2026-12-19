/* 4.4 的交互图：
   f1 模态振子与共振：把外力投影到各个特征模态上，各模态完全解耦，外力频率撞上 ω_n 时发生共振
   f2 卷积积分的画面：一连串离散脉冲各自激起正弦余振，切得越细越贴合 Duhamel 积分
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* 预计算偏心局部推力 g(x) 在 sin(nπx) 上的前 5 个模态系数 */
  var locCoeffs = null;
  function localProfile(x) {
    return 2.6 * Math.exp(-90 * (x - 0.30) * (x - 0.30));
  }
  function ensureLoc() {
    if (locCoeffs) return;
    locCoeffs = [0];
    var Q = 300;
    for (var n = 1; n <= 5; n++) {
      var sum = 0;
      for (var i = 0; i < Q; i++) {
        var x = (i + 0.5) / Q;
        sum += localProfile(x) * Math.sin(n * Math.PI * x);
      }
      locCoeffs.push(2 * sum / Q);
    }
  }

  function modeResp(fn, wn, w, t) {
    if (Math.abs(fn) < 1e-8) return 0;
    var d = w - wn;
    if (Math.abs(d) < 0.015) {
      return fn / (2 * wn * wn) * (Math.sin(wn * t) - wn * t * Math.cos(wn * t));
    }
    return fn * (wn * Math.sin(w * t) - w * Math.sin(wn * t)) / (wn * (wn * wn - w * w));
  }

  /* ---------------- f1：模态振子与共振 ---------------- */
  var f1 = {
    hRatio: 0.66,
    time: true,
    init: function () { return { mode: 0, w: 1.0, t: 0.65 }; },
    btns: [{
      k: 'mode', items: [
        { label: '只推第 1 模态 sin(πx/l)', v: 0 },
        { label: '偏心局部推力 (x = 0.3l)', v: 1 }
      ]
    }],
    ctrl: [
      { k: 'w', min: 0.5, max: 3.4, step: 0.05, label: '外力频率 ω' },
      { k: 't', min: 0, max: 1, step: 0.004, label: '推进时间 t' }
    ],
    draw: function (ctx, W, H, s) {
      ensureLoc();
      var mode = Math.round(s.mode);
      var w = s.w;
      var TMAX = 16.0;
      var T = s.t * TMAX;

      var fn = [0, 1, 0, 0, 0, 0];
      if (mode === 1) fn = locCoeffs;

      /* 上区：真实弦位移 u(x,t) 与外力分布 f(x,t) */
      var x0 = 84, x1 = W - 40;
      var topY0 = 30, topY1 = Math.round(H * 0.40);
      var ycTop = (topY0 + topY1) / 2;
      var ampTop = (topY1 - topY0) * 0.44;
      var X = function (xv) { return x0 + xv * (x1 - x0); };
      var Ytop = function (v) { return ycTop - clamp(v / 7.8, -1.05, 1.05) * ampTop; };

      hgrid(ctx, x0, x1, topY0, topY1, 2, 0.24);
      stroke(ctx, [[x0, ycTop], [x1, ycTop]], C.axis, 1);
      text(ctx, '0', x0, topY1 + 10, C.faint, 10, 'center');
      text(ctx, 'l', x1, topY1 + 10, C.faint, 10, 'center');

      /* 画出外力曲线（缩放显示） */
      var fPts = [], uPts = [], i, xv;
      var forceSin = Math.sin(w * T);
      var curTn = [0];
      for (var n = 1; n <= 5; n++) curTn.push(modeResp(fn[n], n, w, T));

      for (i = 0; i <= 220; i++) {
        xv = i / 220;
        var fVal = mode === 0 ? Math.sin(Math.PI * xv) : localProfile(xv);
        fPts.push([X(xv), ycTop - (fVal * forceSin / 2.6) * ampTop * 0.65]);
        var uVal = 0;
        for (n = 1; n <= 5; n++) uVal += curTn[n] * Math.sin(n * Math.PI * xv);
        uPts.push([X(xv), Ytop(uVal)]);
      }
      stroke(ctx, fPts, C.hi, 1.4, { dash: [4, 4], alpha: 0.75 });
      stroke(ctx, uPts, C.curve, 2.5, { glow: C.curve, blur: 6 });
      dot(ctx, X(0), ycTop, 3.8, C.hi);
      dot(ctx, X(1), ycTop, 3.8, C.hi);

      text(ctx, '青线：弦位移 u(x,t)   |   黄虚线：外力 f(x,t)', x0, 14, C.dim, 11.5);
      text(ctx, '固有频率 ω₁=1, ω₂=2, ω₃=3', x1, 14, C.muted, 11, 'right');

      /* 下区：前 3 个模态坐标 T_1(t), T_2(t), T_3(t) 随时间演化 */
      var botTop = Math.round(H * 0.48), botEnd = H - 46;
      var laneH = (botEnd - botTop) / 3;
      var cols = [C.curve, C.hi, C.curve2];
      var resHit = 0;

      for (n = 1; n <= 3; n++) {
        var ly0 = botTop + (n - 1) * laneH;
        var lyc = ly0 + laneH * 0.52;
        var lamp = laneH * 0.40;
        var isRes = Math.abs(w - n) < 0.10 && Math.abs(fn[n]) > 0.05;
        if (isRes) resHit = n;

        stroke(ctx, [[x0, lyc], [x1, lyc]], C.axis, 1);
        var tr = [];
        var steps = 200;
        for (i = 0; i <= steps; i++) {
          var tau = T * i / steps;
          var px = x0 + (tau / TMAX) * (x1 - x0);
          var val = modeResp(fn[n], n, w, tau);
          tr.push([px, lyc - clamp(val / 7.8, -1.05, 1.05) * lamp]);
        }
        if (tr.length > 1) {
          stroke(ctx, tr, isRes ? C.warn : cols[n - 1], isRes ? 2.2 : 1.7);
          var lastP = tr[tr.length - 1];
          dot(ctx, lastP[0], lastP[1], 3.5, isRes ? C.warn : cols[n - 1]);
        }
        /* 若外力在该模态无分量，提示零激发 */
        var lbl = 'T' + n + '(t) (ω' + n + '=' + n + ')';
        text(ctx, lbl, x0 - 6, lyc, isRes ? C.warn : cols[n - 1], 10, 'right');
        if (Math.abs(fn[n]) < 1e-6) {
          text(ctx, 'f' + n + ' = 0：完全不被激发', x0 + 10, lyc - 10, C.faint, 10);
        } else if (isRes) {
          text(ctx, '共振！外力节奏撞上 ω' + n + '，振幅线性增长', x1 - 4, ly0 + 10, C.warn, 10.5, 'right');
        }
      }

      text(ctx, '当前 ω = ' + fmt(w, 2) + '，t = ' + fmt(T, 1), x0, H - 16, resHit ? C.warn : C.text, 11.5);
      text(ctx, resHit
        ? ('ω 逼近第 ' + resHit + ' 模态固有频率，第 ' + resHit + ' 个振子被越推越高')
        : (mode === 0 ? '外力只推第 1 模态，所以第 2、3 模态纹丝不动' : '偏心推力同时含多种模态成分，把 ω 调到 1 或 2 看选择性共振'),
      x1, H - 16, C.muted, 11, 'right');
    }
  };

  /* ---------------- f2：卷积积分由一串脉冲叠加而成 ---------------- */
  var f2 = {
    hRatio: 0.56,
    time: true,
    init: function () { return { M: 8, t: 0.72 }; },
    ctrl: [
      { k: 'M', min: 3, max: 24, step: 1, label: '脉冲切分数 M' },
      { k: 't', min: 0, max: 1, step: 0.004, label: '观察时刻 t' }
    ],
    draw: function (ctx, W, H, s) {
      var Msteps = Math.round(s.M);
      var TMAX = 8.0;
      var T = s.t * TMAX;
      var wn = 1.6;

      function f1(tau) {
        return 1.45 * Math.exp(-(tau - 2.2) * (tau - 2.2) / 1.15);
      }

      var pad = 54, x0 = pad, x1 = W - pad;
      var X = function (tau) { return x0 + (tau / TMAX) * (x1 - x0); };

      /* 上区：外力曲线与脉冲切片 */
      var topY0 = 32, topY1 = Math.round(H * 0.38);
      var Yf = function (v) { return topY1 - (v / 1.65) * (topY1 - topY0); };
      hgrid(ctx, x0, x1, topY0, topY1, 2, 0.22);
      stroke(ctx, [[x0, topY1], [x1, topY1]], C.axis, 1);

      var dt = TMAX / Msteps;
      var k, i;
      for (k = 0; k < Msteps; k++) {
        var tk = (k + 0.5) * dt;
        var fk = f1(tk);
        var bx = X(k * dt), bw = Math.max(2, (x1 - x0) / Msteps - 1.5);
        var active = tk <= T;
        ctx.save();
        ctx.fillStyle = active ? C.curve : C.ghost;
        ctx.globalAlpha = active ? 0.34 : 0.16;
        ctx.fillRect(bx, Yf(fk), bw, topY1 - Yf(fk));
        ctx.restore();
      }
      var fPts = [];
      for (i = 0; i <= 200; i++) {
        var tv = TMAX * i / 200;
        fPts.push([X(tv), Yf(f1(tv))]);
      }
      stroke(ctx, fPts, C.hi, 1.8, { alpha: 0.85 });
      stroke(ctx, [[X(T), topY0], [X(T), H - 52]], C.text, 1, { dash: [3, 3], alpha: 0.5 });

      text(ctx, '外力模态分量 f₁(τ)：每一条矩形都是 τₖ 时刻的一次小推力 f₁(τₖ)Δτ', x0, 15, C.dim, 11.5);

      /* 下区：每份推力留下的正弦余振与累加响应 */
      var botY0 = Math.round(H * 0.48), botY1 = H - 56;
      var yc = (botY0 + botY1) / 2, amp = (botY1 - botY0) * 0.42;
      var Yr = function (v) { return yc - (v / 2.2) * amp; };
      hgrid(ctx, x0, x1, botY0, botY1, 4, 0.22);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, 'τ / t', x1 + 8, yc, C.dim, 11);

      /* 画出前几个已经触发的小余振（只画最显眼的几条，免得乱） */
      var stepDraw = Math.max(1, Math.floor(Msteps / 6));
      for (k = 0; k < Msteps; k += stepDraw) {
        var tk2 = (k + 0.5) * dt;
        if (tk2 >= T) continue;
        var ampK = f1(tk2) * dt / wn;
        var wp = [];
        for (i = 0; i <= 100; i++) {
          var tEval = tk2 + (T - tk2) * i / 100;
          wp.push([X(tEval), Yr(ampK * Math.sin(wn * (tEval - tk2)))]);
        }
        stroke(ctx, wp, C.curve2, 1.1, { alpha: 0.48 });
      }

      /* 精确连续积分 vs 离散脉冲之和（在 [0, T] 上） */
      var exactPts = [], discPts = [];
      var curPts = 180;
      for (i = 0; i <= curPts; i++) {
        var tt = T * i / curPts;
        /* 离散脉冲叠加 */
        var dSum = 0;
        for (k = 0; k < Msteps; k++) {
          var tk3 = (k + 0.5) * dt;
          if (tk3 <= tt) dSum += (f1(tk3) * dt / wn) * Math.sin(wn * (tt - tk3));
        }
        discPts.push([X(tt), Yr(dSum)]);

        /* 精细数值积分作精确真值对照 */
        var exSum = 0, Q = 90;
        if (tt > 1e-6) {
          var hq = tt / Q;
          for (var q = 0; q < Q; q++) {
            var tq = (q + 0.5) * hq;
            exSum += f1(tq) * Math.sin(wn * (tt - tq)) * hq;
          }
          exSum /= wn;
        }
        exactPts.push([X(tt), Yr(exSum)]);
      }
      if (exactPts.length > 1) stroke(ctx, exactPts, C.hi, 1.8, { dash: [5, 4] });
      if (discPts.length > 1) stroke(ctx, discPts, C.curve, 2.5, { glow: C.curve, blur: 6 });

      text(ctx, '细绿线：单次敲击激起的余振   |   青线：离散余振之和   |   黄虚线：连续积分真值', x0, botY0 - 10, C.dim, 11);
      text(ctx, '当前切分数 M = ' + Msteps + '，观察时刻 t = ' + fmt(T, 2), x0, H - 18, C.text, 11.5);
      text(ctx, Msteps >= 16 ? '切得越细，离散累加就贴合成 Duhamel 卷积积分' : '把切分数 M 往右拖，看青线如何迅速贴合黄虚线',
        x1, H - 18, C.muted, 11, 'right');
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
