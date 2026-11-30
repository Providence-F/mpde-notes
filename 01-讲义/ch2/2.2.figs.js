/* 2.2 的交互图：
   f2 退化的二次型是一张柱面（例 2.2.1 的 Q=1，沿零特征方向平移不变）
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* ---------------- f2：退化的二次型是一张柱面 ---------------- */
  var f2 = {
    hRatio: 0.72,
    init: function () { return { s0: 0.55 }; },
    ctrl: [{ k: 's0', min: -1.15, max: 1.15, step: 0.01, label: '沿 ξ 平移' }],
    draw: function (ctx, W, H, s) {
      var cx = W * 0.46, cy = H * 0.52;
      var S = Math.min(W * 0.26, H * 0.42);
      function P(v) {
        return [cx + (v[0] - v[2]) * 0.866 * S,
                cy + ((v[0] + v[2]) * 0.5 - v[1]) * S];
      }

      /* 坐标轴：b1 是零特征方向 */
      function axis(v, col, label, lx, ly, align) {
        var a = P([0, 0, 0]), b = P(v);
        stroke(ctx, [a, b], col, 1.2, { alpha: 0.9 });
        text(ctx, label, b[0] + lx, b[1] + ly, col, 11.5, align || (lx < 0 ? 'right' : 'left'));
      }

      /* 柱面：两条椭圆 + 若干条母线 */
      function ellipse(sv, col, wd, dash, alpha) {
        var pts = [], i;
        for (i = 0; i <= 90; i++) {
          var th = 6.2832 * i / 90;
          pts.push(P([sv, 0.5 * Math.cos(th), (1 / 3) * Math.sin(th)]));
        }
        stroke(ctx, pts, col, wd, { dash: dash, alpha: alpha });
      }

      axis([1.62, 0, 0], C.hi, 'b₁  λ = 0', 6, 14);
      axis([0, 1.30, 0], C.curve, 'b₂  λ = 4', -8, -16, 'center');
      axis([0, 0, 1.62], C.curve2, 'b₃  λ = 9', -4, 14, 'right');

      /* 远端的椭圆先画，颜色暗一点：柱面有前后 */
      ellipse(-1.15, C.ghost, 1.2, [5, 5], 0.9);
      var k;
      for (k = 0; k < 8; k++) {
        var th2 = 6.2832 * k / 8;
        var p1 = P([-1.15, 0.5 * Math.cos(th2), (1 / 3) * Math.sin(th2)]);
        var p2 = P([1.15, 0.5 * Math.cos(th2), (1 / 3) * Math.sin(th2)]);
        stroke(ctx, [p1, p2], C.ghost, 1, { alpha: 0.55 });
      }
      ellipse(1.15, C.dim, 1.3, null, 0.75);

      /* 高亮的椭圆：拖 s0 让它沿轴滑动，形状不变 */
      ellipse(s.s0, C.curve, 2.2, null, 1);

      text(ctx, 'Q = 4η² + 9ζ² = 1', 18, 22, C.text, 12.5);
      text(ctx, '沿 ξ 方向没有二次项，', 18, 44, C.dim, 11);
      text(ctx, '所以 Q = 1 是一张柱面', 18, 62, C.dim, 11);
      text(ctx, '椭圆半轴：η 方向 1/2，ζ 方向 1/3', W - 20, H - 14, C.faint, 10.5, 'right');
    }
  };

  window.MPDE.fig('f2', f2);
})();
