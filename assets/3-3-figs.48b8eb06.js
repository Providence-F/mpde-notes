/* 3.3 的交互图：
   f1 两个半球投到同一块圆盘（侧视图，横轴 ρ、纵轴 ζ）
   f2 同一个初值：三维一刀切断、二维拖着尾巴（原点处的 u-t 曲线）
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, text = U.text, hgrid = U.hgrid;

  /* ---------------- f1：球面压成圆盘 ---------------- */
  var f1 = {
    hRatio: 0.66,
    init: function () { return { rr: 2.0 }; },
    ctrl: [{ k: 'rr', min: 0.8, max: 3.0, step: 0.02, label: '球面半径 at' }],
    draw: function (ctx, W, H, s) {
      var pad = 44, right = W - 250, y0 = 26, y1 = H - 44;
      var x0 = pad, x1 = right;
      var side = Math.min(x1 - x0, y1 - y0);
      var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      var R = s.rr, sc = side / 2 / 3.3;
      var X = function (v) { return cx + v * sc; };
      var Y = function (v) { return cy - v * sc; };

      /* 坐标轴 */
      stroke(ctx, [[X(-3.2), Y(0)], [X(3.2), Y(0)]], C.axis, 1);
      stroke(ctx, [[X(0), Y(-3.1)], [X(0), Y(3.1)]], C.axis, 1);
      text(ctx, 'ρ', X(3.2) + 8, Y(0) - 8, C.dim, 12);
      text(ctx, 'ζ', X(0) + 8, Y(3.1) - 6, C.dim, 12);

      /* 整圆（球面的侧视轮廓） */
      var pts = [], i, a;
      for (i = 0; i <= 120; i++) {
        a = 2 * Math.PI * i / 120;
        pts.push([X(R * Math.cos(a)), Y(R * Math.sin(a))]);
      }
      stroke(ctx, pts, C.ghost, 1.4, { alpha: 0.8 });

      /* 上半球与下半球 */
      var up = [], low = [];
      for (i = 0; i <= 60; i++) {
        a = Math.PI * i / 60;
        up.push([X(R * Math.cos(a)), Y(R * Math.sin(a))]);
        low.push([X(R * Math.cos(a)), Y(-R * Math.sin(a))]);
      }
      stroke(ctx, up, C.curve, 2.4, { glow: C.curve, blur: 6 });
      stroke(ctx, low, C.hi, 2.4, { glow: C.hi, blur: 6 });
      text(ctx, '上半球', X(R * 0.62), Y(R * 0.86), C.curve, 11.5);
      text(ctx, '下半球', X(R * 0.62), Y(-R * 0.86), C.hi, 11.5);

      /* 圆盘：ζ=0 上的线段 */
      ctx.save();
      ctx.globalAlpha = 0.95;
      stroke(ctx, [[X(-R), Y(0)], [X(R), Y(0)]], C.curve2, 5);
      ctx.restore();

      /* 同一个 ρ，上下各投一次 */
      var rhos = [-0.62, 0, 0.62];
      for (i = 0; i < rhos.length; i++) {
        var rho = rhos[i] * R;
        var hh = Math.sqrt(Math.max(R * R - rho * rho, 0));
        stroke(ctx, [[X(rho), Y(hh)], [X(rho), Y(0)]], C.dim, 1, { dash: [3, 3], alpha: 0.8 });
        stroke(ctx, [[X(rho), Y(-hh)], [X(rho), Y(0)]], C.dim, 1, { dash: [3, 3], alpha: 0.8 });
        U.dot(ctx, X(rho), Y(0), 3.2, C.curve2);
      }

      /* 读数 */
      var rx = right + 18;
      text(ctx, '粗线是圆盘 C（半径 at）', rx, y0 + 16, C.curve2, 11.5);
      text(ctx, '同一个 ρ，投下来是同一点', rx, y0 + 40, C.dim, 11);
      text(ctx, '两半的贡献相同，所以乘 2', rx, y0 + 60, C.dim, 11);
      text(ctx, 'dS = ' + 'at / √(a²t² − ρ²) · dξdη', rx, y0 + 90, C.text, 11);
      text(ctx, '球面 S 上的积分', rx, y0 + 126, C.curve, 11.5);
      text(ctx, '= 圆盘 C 上带权的积分 × 2', rx, y0 + 146, C.curve2, 11.5);
      text(ctx, 'at = ' + fmt(R), rx, y1 - 12, C.dim, 11);
    }
  };

  /* ---------------- f2：三维切断 vs 二维拖尾 ---------------- */
  var f2 = {
    hRatio: 0.52,
    init: function () { return { a: 1 }; },
    draw: function (ctx, W, H) {
      var pad = 62, x0 = pad, x1 = W - pad, y0 = 30, y1 = H - 56;
      var tMax = 3.2;
      var X = function (t) { return x0 + t / tMax * (x1 - x0); };
      var Y = function (u) { return y1 - u / 1.15 * (y1 - y0); };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.3);
      stroke(ctx, [[x0, y1], [x1, y1]], C.axis, 1);
      stroke(ctx, [[x0, y0], [x0, y1]], C.axis, 1);
      text(ctx, 't', x1 + 10, y1 - 8, C.dim, 12);
      text(ctx, 'u', x0 - 14, y0 + 6, C.dim, 12);

      /* 三维：at < 1 时 1，之后 0（单位球内 φ=1） */
      var p3 = [];
      var t3 = 1.0;
      p3.push([X(0), Y(1)]);
      p3.push([X(t3), Y(1)]);
      p3.push([X(t3), Y(0)]);
      p3.push([X(tMax), Y(0)]);
      stroke(ctx, p3, C.curve2, 2.2, { glow: C.curve2, blur: 6 });

      /* 二维：at ≤ 1 时 1；之后 1 − t/√(t²−1) */
      var p2 = [], i, t, u;
      for (i = 0; i <= 240; i++) {
        t = tMax * i / 240;
        if (t <= 1.0001) u = 1;
        else u = 1 - t / Math.sqrt(t * t - 1);
        p2.push([X(t), Y(u)]);
      }
      stroke(ctx, p2, C.curve, 2.4, { glow: C.curve, blur: 7 });

      /* 参考线 at = 1 */
      stroke(ctx, [[X(1), Y(0)], [X(1), Y(1.08)]], C.dim, 1, { dash: [4, 4] });
      text(ctx, 'at = 1', X(1) + 6, Y(1.12), C.dim, 11);

      text(ctx, '绿：三维（单位球内 φ=1）', x1 - 8, y0 + 6, C.curve2, 11.5, 'right');
      text(ctx, '青：二维（单位圆内 φ=1）', x1 - 8, y0 + 26, C.curve, 11.5, 'right');
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
