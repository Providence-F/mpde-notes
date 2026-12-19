/* 3.4 的交互图：
   f1 一张时空图三种看法：依赖区间 / 影响区域 / 决定区域
   f2 同一个特征锥，两种截口：二维填满的圆盘、三维只有一圈球面
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, text = U.text, hgrid = U.hgrid;

  /* ---------------- f1：时空图 ---------------- */
  var f1 = {
    hRatio: 0.66,
    init: function () { return { px: 1.2, pt: 1.6, mode: 0 }; },
    btns: [{
      k: 'mode', items: [
        { label: '依赖区间', v: 0 },
        { label: '影响区域', v: 1 },
        { label: '决定区域', v: 2 }
      ]
    }],
    drag: function (t, x, y, W, H) {
      var b = frame(W, H);
      t.px = clamp((x - b.x0) / (b.x1 - b.x0) * 8 - 4, -3.4, 3.4);
      if (Math.round(t.mode) === 0) t.pt = clamp((b.y1 - y) / (b.y1 - b.y0) * 3, 0.25, 2.8);
    },
    draw: function (ctx, W, H, s) {
      var b = frame(W, H), X = b.X, Y = b.Y;
      var x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1;
      var mode = Math.round(s.mode), A = 1;
      var px = s.px, pt = s.pt;

      hgrid(ctx, x0, x1, y0, y1, 4, 0.3);
      stroke(ctx, [[x0, Y(0)], [x1, Y(0)]], C.axis, 1);
      stroke(ctx, [[X(0), y0], [X(0), y1]], C.axis, 1);
      text(ctx, 'x', x1 + 10, Y(0) - 10, C.dim, 12);
      text(ctx, 't', X(0) - 14, y0 - 10, C.dim, 12);

      function shade(pts, col) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        stroke(ctx, pts, col, 1.5);
      }

      if (mode === 0) {
        /* 依赖区间：过 (px,pt) 的两条特征线与 t=0 围出的三角形，
           截口是线段 [px-at, px+at] */
        var L = [X(px - A * pt), Y(0)], R = [X(px + A * pt), Y(0)];
        var apex = [X(px), Y(pt)];
        shade([apex, L, R], C.curve);
        ctx.save();
        ctx.globalAlpha = 0.9;
        stroke(ctx, [[L[0], Y(0)], [R[0], Y(0)]], C.hi, 4);
        ctx.restore();
        U.dot(ctx, apex[0], apex[1], 4.5, C.hi, C.hi);
        text(ctx, 'M₀(x₀, t₀)', apex[0] + 10, apex[1] - 10, C.hi, 11.5);
        text(ctx, '依赖区间  [x₀ − at₀, x₀ + at₀]', L[0], Y(0) + 20, C.hi, 11.5);
        text(ctx, '这两条斜线就是特征线：x ± at = C', x0 + 8, y0 + 12, C.curve, 11);
        text(ctx, '拖动圆点：t₀ 越大，区间越宽', x1 - 8, y0 + 12, C.faint, 11, 'right');
      } else if (mode === 1) {
        /* 影响区域：初值上一点 (px,0) 向上张开的锥；只画到画框内 */
        var top = Math.min(2.95, 3.9 - Math.abs(px));
        var pL = [X(px - A * top), Y(top)], pR = [X(px + A * top), Y(top)];
        var org = [X(px), Y(0)];
        shade([org, pL, pR], C.curve2);
        U.dot(ctx, org[0], org[1], 4.5, C.hi, C.hi);
        text(ctx, '初值点 x₀', org[0] + 10, org[1] - 12, C.hi, 11.5);
        text(ctx, '影响区域：|x − x₀| ≤ at', x0 + 8, y0 + 12, C.curve2, 11);
        text(ctx, '拖动圆点：锥随初值点平移', x1 - 8, y0 + 12, C.faint, 11, 'right');
      } else {
        /* 决定区域：一段初值 [x1,x2] 向上收成一个三角形 */
        var half = 1.2;
        var xa = px - half, xb = px + half;
        var tApex = (xb - xa) / (2 * A);
        var A1 = [X(xa), Y(0)], B1 = [X(xb), Y(0)], TP = [X((xa + xb) / 2), Y(tApex)];
        shade([A1, B1, TP], C.hi);
        ctx.save();
        ctx.globalAlpha = 0.9;
        stroke(ctx, [[A1[0], Y(0)], [B1[0], Y(0)]], C.hi, 4);
        ctx.restore();
        text(ctx, '这段初值', (A1[0] + B1[0]) / 2, Y(0) + 20, C.hi, 11.5, 'center');
        text(ctx, '决定区域：这两条特征线围出的三角形', x0 + 8, y0 + 12, C.hi, 11);
        text(ctx, '拖动圆点：整段初值左右平移', x1 - 8, y0 + 12, C.faint, 11, 'right');
      }
    }
  };

  function frame(W, H) {
    var pad = 58, x0 = pad, x1 = W - pad, y0 = 28, y1 = H - 56;
    return {
      x0: x0, x1: x1, y0: y0, y1: y1,
      X: function (v) { return x0 + (v + 4) / 8 * (x1 - x0); },
      Y: function (v) { return y1 - v / 3 * (y1 - y0); }
    };
  }

  /* ---------------- f2：同一个锥，两种截口 ---------------- */
  var f2 = {
    hRatio: 0.62,
    init: function () { return { t0: 1.4, dim: 2 }; },
    ctrl: [{ k: 't0', min: 0.5, max: 2.2, step: 0.02, label: '锥高 at' }],
    btns: [{
      k: 'dim', items: [
        { label: '二维：圆盘', v: 2 },
        { label: '三维：球面', v: 3 }
      ]
    }],
    draw: function (ctx, W, H, s) {
      var cx = W * 0.46, cy = H * 0.72;
      var t0 = s.t0, R = t0, A = 1;
      var dim = Math.round(s.dim);
      var sx = 46, sy = 34;          /* 斜投影的比例：x -> 横向，y -> 纵向压缩 */
      var ht = 84;                    /* 每单位时间的像素高度 */

      /* 斜投影：(x,y,t) -> 屏幕 */
      function P(x, y, t) {
        return [cx + (x - y) * 0.866 * sx, cy + (x + y) * 0.5 * sy - t * ht];
      }

      /* 地面（t=0）的淡网格，给一点空间感 */
      var i, j, pts;
      ctx.save();
      ctx.globalAlpha = 0.5;
      for (i = -2; i <= 2; i++) {
        pts = [];
        for (j = -2; j <= 2; j += 0.1) pts.push(P(i, j, 0));
        stroke(ctx, pts, C.grid, 1);
        pts = [];
        for (j = -2; j <= 2; j += 0.1) pts.push(P(j, i, 0));
        stroke(ctx, pts, C.grid, 1);
      }
      ctx.restore();

      /* 时间轴 */
      stroke(ctx, [P(0, 0, 0), P(0, 0, 2.6)], C.axis, 1);
      text(ctx, 't', P(0, 0, 2.6)[0] - 12, P(0, 0, 2.6)[1] - 8, C.dim, 12);

      /* 底圆：t=0、半径 at 的圆，斜投影成椭圆 */
      var base = [];
      for (i = 0; i <= 96; i++) {
        var th = 2 * Math.PI * i / 96;
        base.push(P(R * Math.cos(th), R * Math.sin(th), 0));
      }
      /* 填充与描边分开：二维填满（圆盘），三维只描边（球面） */
      if (dim === 2) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = C.curve;
        ctx.beginPath();
        ctx.moveTo(base[0][0], base[0][1]);
        for (i = 1; i < base.length; i++) ctx.lineTo(base[i][0], base[i][1]);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        stroke(ctx, base, C.curve, 1.8);
        text(ctx, '截口：圆盘（含内部）', base[0][0] + 8, base[0][1] + 16, C.curve, 11);
      } else {
        stroke(ctx, base, C.curve, 1.8);
        /* 背面画虚线，读起来更像一层壳 */
        ctx.save();
        ctx.globalAlpha = 0.45;
        var back = [];
        for (i = 0; i <= 96; i++) {
          var th2 = Math.PI + 2 * Math.PI * i / 96;
          back.push(P(R * Math.cos(th2), R * Math.sin(th2), 0));
        }
        stroke(ctx, back, C.curve, 1.2, { dash: [4, 4] });
        ctx.restore();
        text(ctx, '截口：球面（只有一层）', base[0][0] + 8, base[0][1] + 16, C.curve, 11);
      }

      /* 锥面母线 */
      var apex = P(0, 0, t0);
      for (i = 0; i < 12; i++) {
        var a1 = 2 * Math.PI * i / 12;
        var bp = P(R * Math.cos(a1), R * Math.sin(a1), 0);
        ctx.save();
        ctx.globalAlpha = 0.45;
        stroke(ctx, [apex, bp], C.curve, 1);
        ctx.restore();
      }
      U.dot(ctx, apex[0], apex[1], 4.5, C.hi, C.hi);
      text(ctx, 'M₀（顶点）', apex[0] + 10, apex[1] - 10, C.hi, 11.5);

      text(ctx, '锥面 = 所有特征线', apex[0] + 10, apex[1] + 12, C.dim, 11);
      text(ctx, '锥高 at = ' + fmt(A * t0) + '，底半径 = ' + fmt(R), 36, H - 46, C.dim, 11);
      text(ctx, dim === 2 ? '二维：圆盘上每一点都还在贡献 → 有尾巴'
        : '三维：只有球面上的点在贡献 → 过后归零',
        36, H - 26, dim === 2 ? C.curve : C.curve2, 11);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
