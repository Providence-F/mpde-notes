/* 3.1 的交互图：
   f1 导语：一个鼓包松手后分成两列（半高、反向、形状不变）
   f2 达朗贝尔三项分解：位移项 / 速度项 / 总和，可勾选
   f3 受迫振动积的是哪块区域：过 (x,t) 的两条特征线与 τ=0 围成的三角形
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, text = U.text, hgrid = U.hgrid;

  /* 一个钟形鼓包，峰在 0 */
  function bump(v) { return Math.exp(-v * v / 0.9); }

  /* 把一条曲线画成若干段，只保留高于阈值的部分（否则尾巴会把坐标轴涂成曲线色） */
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

  /* ---------------- f1：一个鼓包分成两列 ---------------- */
  var f1 = {
    hRatio: 0.44,
    time: true,
    init: function () { return { t: 0.16 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.004, label: '时间' }],
    draw: function (ctx, W, H, s) {
      var pad = 54, x0 = pad, x1 = W - pad, y0 = 26, y1 = H - 48;
      var L = 7, T = s.t * 3.0;
      var yc = y1 - (y1 - y0) * 0.12, amp = (y1 - y0) * 0.54;
      var X = function (v) { return x0 + (v + L) / (2 * L) * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };

      hgrid(ctx, x0, x1, y0, yc, 3, 0.35);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, 'x', x1 + 12, yc - 10, C.dim, 12);

      /* 虚线：t=0 时的鼓包，用来说明"形状没变、只是分开了" */
      drawSegs(ctx, segments(function (v) { return bump(v); }, X, Y, -L, L, 0.02),
        C.ghost, 1.2, { dash: [4, 4], alpha: 0.9 });

      /* 和：真实的弦 */
      drawSegs(ctx, segments(function (v) {
        return 0.5 * bump(v - T) + 0.5 * bump(v + T);
      }, X, Y, -L, L, 0.02), C.text, 3.2, { alpha: 0.5 });

      /* 两半 */
      drawSegs(ctx, segments(function (v) { return 0.5 * bump(v - T); }, X, Y, -L, L, 0.02),
        C.curve, 2, { glow: C.curve, blur: 7 });
      drawSegs(ctx, segments(function (v) { return 0.5 * bump(v + T); }, X, Y, -L, L, 0.02),
        C.hi, 2, { glow: C.hi, blur: 7 });

      text(ctx, '青色：右行的半份 F(x − at)', x0 + 4, y0 + 6, C.curve, 11.5);
      text(ctx, '黄色：左行的半份 G(x + at)', x1 - 4, y0 + 6, C.hi, 11.5, 'right');
      text(ctx, 't = ' + fmt(T) + '，a = 1', x0 + 4, y1 + 24, C.dim, 11);
      text(ctx, '粗线是两者之和；虚线是 t = 0 时的鼓包', x1 - 4, y1 + 24, C.faint, 11, 'right');
    }
  };

  /* ---------------- f2：三项分别长什么样 ---------------- */
  var f2 = {
    hRatio: 0.52,
    time: true,
    init: function () { return { t: 0.35, mode: 0, sa: 1, sb: 1, sc: 1, ss: 1 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.004, label: '时间' }],
    btns: [{
      k: 'mode', items: [
        { label: '只有初始位移', v: 0 },
        { label: '只有初始速度', v: 1 }
      ]
    }],
    toggles: [
      ['sa', '右行项'], ['sb', '左行项'], ['sc', '速度项'], ['ss', '总和']
    ],
    draw: function (ctx, W, H, s) {
      var pad = 54, x0 = pad, x1 = W - pad, y0 = 24, y1 = H - 52;
      var L = 7, T = s.t * 3.0, A = 1;
      var yc = y1 - (y1 - y0) * 0.14, amp = (y1 - y0) * 0.58;
      var X = function (v) { return x0 + (v + L) / (2 * L) * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };
      var mode = Math.round(s.mode);

      /* 初始速度取一小段常数，积分出来是一个平台 */
      var psiHalf = 0.55;
      function psi(v) { return Math.abs(v) <= psiHalf ? 1 : 0; }
      /* 积分项：∫_{x-at}^{x+at} ψ /(2a)，a=1，ψ 是高度 1 的平台 */
      function velTerm(v) {
        var lo = v - A * T, hi = v + A * T;
        var a = Math.max(lo, -psiHalf), b = Math.min(hi, psiHalf);
        return b > a ? (b - a) / (2 * A) : 0;
      }

      var phiA = function (v) { return mode === 0 ? 0.5 * bump(v - A * T) : 0; };
      var phiB = function (v) { return mode === 0 ? 0.5 * bump(v + A * T) : 0; };
      var phiC = function (v) { return mode === 1 ? velTerm(v) : 0; };
      var sum = function (v) { return phiA(v) + phiB(v) + phiC(v); };

      hgrid(ctx, x0, x1, y0, yc, 3, 0.35);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, 'x', x1 + 12, yc - 10, C.dim, 12);

      if (s.ss) drawSegs(ctx, segments(sum, X, Y, -L, L, 0.004), C.text, 3.2, { alpha: 0.5 });
      if (s.sa) drawSegs(ctx, segments(phiA, X, Y, -L, L, 0.004), C.curve, 2, { glow: C.curve, blur: 6 });
      if (s.sb) drawSegs(ctx, segments(phiB, X, Y, -L, L, 0.004), C.hi, 2, { glow: C.hi, blur: 6 });
      if (s.sc) drawSegs(ctx, segments(phiC, X, Y, -L, L, 0.004), C.curve2, 2, { glow: C.curve2, blur: 6 });

      /* 图例：只列当前可能出现的项 */
      var lx = x0 + 4;
      if (mode === 0) {
        text(ctx, '青：½φ(x − at)', lx, y0 + 6, C.curve, 11, 'left');
        text(ctx, '黄：½φ(x + at)', lx + 132, y0 + 6, C.hi, 11, 'left');
      } else {
        text(ctx, '绿：速度项 ½∫ψ/(2a)', lx, y0 + 6, C.curve2, 11, 'left');
      }
      text(ctx, '灰：总和（真实的弦）', x1 - 4, y0 + 6, C.faint, 11, 'right');
      text(ctx, 't = ' + fmt(T), x0 + 4, y1 + 26, C.dim, 11);
      text(ctx, mode === 0 ? 'ψ = 0：鼓包一分为二' : 'φ = 0：平台向两边张开、高度不变',
        x1 - 4, y1 + 26, C.faint, 11, 'right');
    }
  };

  /* ---------------- f3：受迫振动积的是哪块区域 ---------------- */
  var f3 = {
    hRatio: 0.60,
    init: function () { return { px: 2.0, pt: 1.5 }; },
    drag: function (t, x, y, W, H) {
      var b = box(W, H);
      t.px = clamp((x - b.x0) / (b.x1 - b.x0) * 8 - 4, -3.6, 3.6);
      t.pt = clamp((b.y1 - y) / (b.y1 - b.y0) * 3, 0.2, 2.9);
    },
    draw: function (ctx, W, H, s) {
      var b = box(W, H), X = b.X, Y = b.Y;
      var x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1;
      var A = 1, px = s.px, pt = s.pt;

      hgrid(ctx, x0, x1, y0, y1, 4, 0.32);
      stroke(ctx, [[x0, Y(0)], [x1, Y(0)]], C.axis, 1);
      stroke(ctx, [[X(0), y0], [X(0), y1]], C.axis, 1);
      text(ctx, 'ξ', x1 + 10, Y(0) - 10, C.dim, 12);
      text(ctx, 'τ', X(0) - 14, y0 - 10, C.dim, 12);

      /* 积分区域：0 ≤ τ ≤ pt，|ξ − px| ≤ A(pt − τ) */
      var apex = [X(px), Y(pt)];
      var left = [X(px - A * pt), Y(0)];
      var right = [X(px + A * pt), Y(0)];

      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = C.curve;
      ctx.beginPath();
      ctx.moveTo(apex[0], apex[1]);
      ctx.lineTo(left[0], left[1]);
      ctx.lineTo(right[0], right[1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      stroke(ctx, [left, apex, right], C.curve, 1.6);
      stroke(ctx, [left, right], C.curve, 1.6);

      /* 顶点与投影 */
      ctx.save();
      ctx.globalAlpha = 0.5;
      stroke(ctx, [[X(px), Y(0)], apex], C.dim, 1, { dash: [4, 4] });
      ctx.restore();
      U.dot(ctx, apex[0], apex[1], 4.5, C.hi, C.hi);
      text(ctx, '(x, t)', apex[0] + 10, apex[1] - 10, C.hi, 11.5);

      text(ctx, '这一块就是积分区域', x0 + 8, y0 + 12, C.curve, 11.5);
      text(ctx, 't = ' + fmt(pt) + '，底边半宽 at = ' + fmt(A * pt), x0 + 8, y1 + 22, C.dim, 11);
      text(ctx, '面积 = a·t² = ' + fmt(A * pt * pt), x1 - 8, y1 + 22, C.faint, 11, 'right');
    }
  };

  function box(W, H) {
    var pad = 58, x0 = pad, x1 = W - pad, y0 = 30, y1 = H - 52;
    return {
      x0: x0, x1: x1, y0: y0, y1: y1,
      X: function (v) { return x0 + (v + 4) / 8 * (x1 - x0); },
      Y: function (v) { return y1 - v / 3 * (y1 - y0); }
    };
  }

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
})();
