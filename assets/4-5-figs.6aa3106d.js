/* 4.5 的交互图：
   f1 把非齐次边界“垫平”：u(x,t) = w(x,t) + v(x,t) 的几何分解（动边界弦 & 一端加热杆）
   f2 稳态与瞬态分离：恒定重力下的弦绕着稳态抛物线 w(x) 在 0 与 2w(x) 之间对称振动
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* ---------------- f1：把非齐次边界垫平 ---------------- */
  var f1 = {
    hRatio: 0.62,
    time: true,
    init: function () { return { mode: 0, t: 0.14, showU: 1, showW: 1, showV: 1 }; },
    btns: [{
      k: 'mode', items: [
        { label: '右端正弦晃动 q(t)=A sin(ωt)', v: 0 },
        { label: '左端 0°C、右端恒温 T₀', v: 1 }
      ]
    }],
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.004, label: '时间 t' }],
    toggles: [
      ['showU', '真实解 u = w + v（青线）'],
      ['showW', '基准线 w（黄虚线）'],
      ['showV', '齐次残差 v（绿线，两端钉死在零）']
    ],
    draw: function (ctx, W, H, s) {
      var mode = Math.round(s.mode);
      var pad = 54, x0 = pad, x1 = W - pad, y0 = 34, y1 = H - 62;
      var yc = mode === 0 ? (y0 + y1) / 2 : (y0 + y1) * 0.56;
      var amp = (y1 - y0) * 0.42;
      var X = function (xv) { return x0 + xv * (x1 - x0); };
      var Y = function (val) { return yc - val * amp; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.24);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, '0', x0, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'l', x1, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 12, yc, C.dim, 11.5);

      var wPts = [], vPts = [], uPts = [], i, n;
      var qEnd = 0;

      if (mode === 0) {
        /* 波动方程：l=1, a=1.5, ω_n=1.5nπ, ω=π, t ∈ [0,4] 精确整周期闭合 */
        var A = 0.50, w = Math.PI, a = 1.5, T = 4.0 * s.t;
        qEnd = A * Math.sin(w * T);
        var Tn = [0];
        for (n = 1; n <= 9; n++) {
          var wn = a * n * Math.PI;
          var sign = (n % 2 === 1) ? 1 : -1;
          var pre = (2 * A * w * sign) / (n * Math.PI * (wn * wn - w * w));
          Tn.push(pre * (w * Math.sin(w * T) - wn * Math.sin(wn * T)));
        }
        for (i = 0; i <= 220; i++) {
          var xv = i / 220;
          var wv = qEnd * xv;
          var vv = 0;
          for (n = 1; n <= 9; n++) vv += Tn[n] * Math.sin(n * Math.PI * xv);
          wPts.push([X(xv), Y(wv)]);
          vPts.push([X(xv), Y(vv)]);
          uPts.push([X(xv), Y(wv + vv)]);
        }
      } else {
        /* 热传导：l=1, u(0,t)=0, u(1,t)=0.70, u(x,0)=0 */
        var T0 = 0.70;
        var tau = 0.24 * s.t * s.t;
        qEnd = T0;
        for (i = 0; i <= 220; i++) {
          var xh = i / 220;
          var wh = T0 * xh;
          var vh = 0;
          for (n = 1; n <= 17; n++) {
            var signH = (n % 2 === 1) ? 1 : -1;
            vh -= T0 * (2 * signH / (n * Math.PI)) * Math.exp(-n * n * Math.PI * Math.PI * tau) * Math.sin(n * Math.PI * xh);
          }
          wPts.push([X(xh), Y(wh)]);
          vPts.push([X(xh), Y(vh)]);
          uPts.push([X(xh), Y(wh + vh)]);
        }
      }

      if (s.showW) {
        stroke(ctx, wPts, C.hi, 1.8, { dash: [5, 4], alpha: 0.9 });
        dot(ctx, X(0), Y(0), 4, C.hi);
        dot(ctx, X(1), Y(qEnd), 4.5, C.hi);
      }
      if (s.showV) {
        stroke(ctx, vPts, C.curve2, 2.0, { alpha: 0.9 });
        dot(ctx, X(0), yc, 3.8, C.curve2);
        dot(ctx, X(1), yc, 3.8, C.curve2);
      }
      if (s.showU) {
        stroke(ctx, uPts, C.curve, 2.7, { glow: C.curve, blur: 7 });
        dot(ctx, X(0), Y(0), 4, C.curve);
        dot(ctx, X(1), Y(qEnd), 4.5, C.curve);
      }

      /* 在 x = 0.6l 处画一个直观竖向箭头展示 u = w + v */
      if (s.showU && s.showW) {
        var idxM = Math.round(0.6 * 220);
        var mx = wPts[idxM][0], yW = wPts[idxM][1], yU = uPts[idxM][1];
        if (Math.abs(yU - yW) > 10) {
          U.arrow(ctx, mx, yW, mx, yU, C.curve2, 1.6, 6);
          text(ctx, 'v', mx + 7, 0.5 * (yW + yU), C.curve2, 11);
        }
      }

      text(ctx, '青线 u(x,t) = 黄虚线基准 w(x,t) + 绿线齐次残差 v(x,t)', x0, 16, C.dim, 11.5);
      text(ctx, 'v(0,t)=v(l,t)=0', x1, 16, C.curve2, 11, 'right');
      text(ctx, mode === 0
        ? ('t = ' + fmt(4.0 * s.t, 2) + '   |   右端位移 q(t) = ' + fmt(qEnd, 2))
        : ('演化 τ = ' + fmt(0.24 * s.t * s.t, 3) + '   |   右端恒温 T₀ = ' + fmt(qEnd, 2)),
      x0, H - 26, C.text, 11.5);
      text(ctx, mode === 0
        ? '黄色直尺把动边界扛走，绿色残差 v 的两端始终钉在零轴上'
        : '瞬态绿线 v 衰减归零后，整根杆停在黄色稳态直线 w(x)=T₀x/l 上',
      x0, H - 8, C.muted, 11);
    }
  };

  /* ---------------- f2：稳态抛物线 + 瞬态振动 ---------------- */
  var f2 = {
    hRatio: 0.56,
    time: true,
    init: function () { return { t: 0.12, showW: 1, showV: 1 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.004, label: '时间 t/T₁' }],
    toggles: [
      ['showW', '稳态下垂抛物线 w(x)'],
      ['showV', '纯瞬态振动 v(x,t)（绕零轴）']
    ],
    draw: function (ctx, W, H, s) {
      var pad = 54, x0 = pad, x1 = W - pad, y0 = 32, y1 = H - 62;
      var yc = y0 + (y1 - y0) * 0.28;
      var amp = (y1 - y0) * 0.72;
      var X = function (xv) { return x0 + xv * (x1 - x0); };
      var Y = function (val) { return yc - val * amp; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.24);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, '0', x0, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'l', x1, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 12, yc, C.dim, 11.5);

      /* w(x) = -1.68 * x(1-x) -> 中点下垂 -0.42 */
      var kOverA2 = -3.36;
      var wPts = [], vPts = [], uPts = [], i, m;
      for (i = 0; i <= 220; i++) {
        var xv = i / 220;
        var wv = 0.5 * kOverA2 * xv * (1 - xv);
        var vv = 0;
        for (m = 1; m <= 11; m += 2) {
          var am = (-4 * kOverA2) / (m * m * m * Math.PI * Math.PI * Math.PI);
          vv += am * Math.cos(2 * Math.PI * m * s.t) * Math.sin(m * Math.PI * xv);
        }
        wPts.push([X(xv), Y(wv)]);
        vPts.push([X(xv), Y(vv)]);
        uPts.push([X(xv), Y(wv + vv)]);
      }

      /* 画最大下摆包络 2w(x) */
      var twoWPts = [];
      for (i = 0; i <= 220; i++) {
        var x2 = i / 220;
        twoWPts.push([X(x2), Y(kOverA2 * x2 * (1 - x2))]);
      }
      stroke(ctx, twoWPts, C.ghost, 1.2, { dash: [3, 4] });

      if (s.showW) stroke(ctx, wPts, C.hi, 1.8, { dash: [5, 4], alpha: 0.9 });
      if (s.showV) stroke(ctx, vPts, C.curve2, 1.8, { alpha: 0.78 });
      stroke(ctx, uPts, C.curve, 2.7, { glow: C.curve, blur: 7 });
      dot(ctx, X(0), yc, 4, C.hi);
      dot(ctx, X(1), yc, 4, C.hi);

      text(ctx, '青线 u(x,t)：重力下真实振动的弦   |   黄虚线 w(x)：静平衡抛物线', x0, 15, C.dim, 11.5);
      text(ctx, '灰虚线：2w(x) 最低摆幅', x1, 15, C.faint, 10.5, 'right');

      var midU = 0.5 * kOverA2 * 0.25;
      for (m = 1; m <= 11; m += 2) {
        var sign = ((m - 1) / 2) % 2 === 0 ? 1 : -1;
        midU += ((-4 * kOverA2) / (m * m * m * Math.PI * Math.PI * Math.PI)) * Math.cos(2 * Math.PI * m * s.t) * sign;
      }
      text(ctx, 't/T₁ = ' + fmt(s.t, 2) + '   |   中点位移 u(l/2, t) = ' + fmt(midU, 2),
        x0, H - 24, C.text, 11.5);
      text(ctx, '初始位置在 0，因为惯性冲过平衡线 w(x)，一直摆到 2w(x) 再弹回',
        x0, H - 6, C.muted, 11);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
