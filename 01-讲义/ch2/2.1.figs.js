/* 2.1 的交互图：
   f1 特征线就是新的坐标轴（例一的两族直线，拖动点读 ξ η）
   f2 每一点允许几个方向（方向场，Δ 过零时两族合成一族再消失）
   f3 开篇：u_ξη=0 的解是两列反向行走的波（波速 1 与 3）
   f4 Tricomi 方程：一条轴把平面分成三种类型
   f5 椭圆型的坐标网格
   f6 二次型 Q=1 的等高线：椭圆 / 双曲线 / 两条平行线（由 2.2 挪来）
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid;

  /* 把一条参数曲线裁进矩形：逐点判断，出界就断开 */
  function clipCurve(pts, x0, x1, y0, y1) {
    var out = [], seg = [];
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      var inside = p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
      if (inside) {
        seg.push(p);
      } else if (seg.length > 1) {
        out.push(seg); seg = [];
      } else {
        seg = [];
      }
    }
    if (seg.length > 1) out.push(seg);
    return out;
  }

  /* ---------------- f1：特征线就是新的坐标轴 ---------------- */
  var f1 = {
    hRatio: 0.66,
    init: function () { return { px: 0.6, py: 0.4 }; },
    drag: function (t, x, y, W, H) {
      var box = frame(W, H);
      t.px = clamp((x - box.x0) / (box.x1 - box.x0) * 4.4 - 2.2, -2.2, 2.2);
      t.py = clamp((box.y1 - y) / (box.y1 - box.y0) * 4.4 - 2.2, -2.2, 2.2);
    },
    draw: function (ctx, W, H, s, ap) {
      var b = frame(W, H), X = b.X, Y = b.Y;
      var x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1;
      var R = 2.2;

      hgrid(ctx, x0, x1, y0, y1, 6, 0.4);
      stroke(ctx, [[x0, Y(0)], [x1, Y(0)]], C.axis, 1);
      stroke(ctx, [[X(0), y0], [X(0), y1]], C.axis, 1);
      text(ctx, 'x', x1 + 8, Y(0) + 1, C.dim, 12);
      text(ctx, 'y', X(0) - 12, y0 - 12, C.dim, 12);

      /* 两族特征线：y = C − 3x（青，ξ 族）与 y = x + C（黄，η 族） */
      var i, Cv, pts, segs, k;
      for (Cv = -8; Cv <= 8; Cv += 1) {
        pts = [];
        for (i = 0; i <= 120; i++) {
          var xx = -R + 2 * R * i / 120;
          pts.push([X(xx), Y(Cv - 3 * xx)]);
        }
        segs = clipCurve(pts, x0, x1, y0, y1);
        for (k = 0; k < segs.length; k++) stroke(ctx, segs[k], C.curve, 1.1, { alpha: 0.42 });
      }
      for (Cv = -8; Cv <= 8; Cv += 1) {
        pts = [];
        for (i = 0; i <= 120; i++) {
          var xx2 = -R + 2 * R * i / 120;
          pts.push([X(xx2), Y(xx2 + Cv)]);
        }
        segs = clipCurve(pts, x0, x1, y0, y1);
        for (k = 0; k < segs.length; k++) stroke(ctx, segs[k], C.hi, 1.1, { alpha: 0.4 });
      }

      /* 过当前点的那两条：加亮 */
      var px = s.px, py = s.py, xi = 3 * px + py, et = py - px;
      pts = [];
      for (i = 0; i <= 120; i++) {
        var t1 = -R + 2 * R * i / 120;
        pts.push([X(t1), Y(xi - 3 * t1)]);
      }
      segs = clipCurve(pts, x0, x1, y0, y1);
      for (k = 0; k < segs.length; k++) stroke(ctx, segs[k], C.curve, 2, { glow: C.curve, blur: 8 });
      pts = [];
      for (i = 0; i <= 120; i++) {
        var t2 = -R + 2 * R * i / 120;
        pts.push([X(t2), Y(t2 + et)]);
      }
      segs = clipCurve(pts, x0, x1, y0, y1);
      for (k = 0; k < segs.length; k++) stroke(ctx, segs[k], C.hi, 2, { glow: C.hi, blur: 8 });

      dot(ctx, X(px), Y(py), 5.2, C.text, 'rgba(207,216,227,.9)');

      /* 读数栏：右侧 */
      var rx = x1 + 22;
      if (rx > W - 132) rx = W - 132;
      text(ctx, '点 (x, y)', rx, y0 + 18, C.dim, 11);
      text(ctx, '(' + fmt(px) + ', ' + fmt(py) + ')', rx, y0 + 36, C.text, 13);
      text(ctx, 'ξ = 3x + y', rx, y0 + 74, C.curve, 12);
      text(ctx, fmt(xi), rx, y0 + 92, C.text, 13);
      text(ctx, 'η = y − x', rx, y0 + 130, C.hi, 12);
      text(ctx, fmt(et), rx, y0 + 148, C.text, 13);
      text(ctx, '两条线的交点', rx, y1 - 26, C.faint, 10.5);
      text(ctx, '由 (ξ, η) 定住', rx, y1 - 10, C.faint, 10.5);
    }
  };

  function frame(W, H) {
    var pad = 54, right = 148;
    var x0 = pad, x1 = W - right, y0 = 30, y1 = H - 34;
    var R = 2.2;
    return {
      x0: x0, x1: x1, y0: y0, y1: y1,
      X: function (v) { return x0 + (v + R) / (2 * R) * (x1 - x0); },
      Y: function (v) { return y1 - (v + R) / (2 * R) * (y1 - y0); }
    };
  }

  /* ---------------- f2：每一点允许几个方向 ---------------- */
  var f2 = {
    hRatio: 0.52,
    init: function () { return { a12: 0.9, a22: -1.0 }; },
    ctrl: [
      { k: 'a12', min: -2, max: 2, step: 0.02, label: 'a₁₂' },
      { k: 'a22', min: -2, max: 2, step: 0.02, label: 'a₂₂' }
    ],
    draw: function (ctx, W, H, s) {
      var a11 = 1, a12 = s.a12, a22 = s.a22;
      var D = a12 * a12 - a11 * a22;
      /* 方向场画在一个正方形里，横竖同尺度，线段的倾角才是真倾角 */
      var pad = 46, right = 168, y0 = 24, y1 = H - 26;
      var side = Math.min(W - pad - right, y1 - y0);
      var x0 = pad, x1 = pad + side;
      var cy = (y0 + y1) / 2;
      y0 = cy - side / 2; y1 = cy + side / 2;

      hgrid(ctx, x0, x1, y0, y1, 4, 0.35);
      stroke(ctx, [[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]], C.axis, 1);
      stroke(ctx, [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]], C.axis, 1);

      var roots = [];
      if (D > 1e-6) {
        roots = [a12 + Math.sqrt(D), a12 - Math.sqrt(D)];
      } else if (D > -1e-6) {
        roots = [a12];
      }

      var cols = [C.curve, C.hi];
      var nx = 17, ny = 11, i, j, r, phi = 0;
      for (i = 0; i <= nx; i++) {
        for (j = 0; j <= ny; j++) {
          var cx = x0 + (x1 - x0) * i / nx;
          var cy = y0 + (y1 - y0) * j / ny;
          for (r = 0; r < roots.length; r++) {
            /* 方向 (1, m)：正方形里横竖同尺度，倾角即真倾角 */
            var m = roots[r];
            var vx = 1, vy = -m;
            var L = Math.hypot(vx, vy);
            if (L < 1e-9) continue;
            vx = vx / L * 9; vy = vy / L * 9;
            stroke(ctx, [[cx - vx, cy - vy], [cx + vx, cy + vy]],
              cols[r], 1.5, { alpha: 0.55 + 0.45 * (r === 0 ? 1 : 0.9) });
          }
        }
      }

      if (roots.length === 0) {
        text(ctx, '没有实根：一个方向也没有', (x0 + x1) / 2, y0 + 26, C.faint, 12.5, 'center');
      }

      var rx = x1 + 20;
      text(ctx, 'a₁₁ = 1', rx, y0 + 16, C.dim, 11.5);
      text(ctx, 'Δ = a₁₂² − a₁₁a₂₂', rx, y0 + 44, C.dim, 11);
      text(ctx, fmt(D), rx, y0 + 64, Math.abs(D) < 1e-6 ? C.curve2 : (D > 0 ? C.curve : C.warn), 15);
      text(ctx, '特征方程的根', rx, y0 + 100, C.dim, 11);
      if (roots.length === 2) {
        text(ctx, fmt(roots[0]), rx, y0 + 120, C.curve, 12.5);
        text(ctx, fmt(roots[1]), rx, y0 + 140, C.hi, 12.5);
        text(ctx, '两族', rx, y0 + 168, C.dim, 11);
      } else if (roots.length === 1) {
        text(ctx, fmt(roots[0]), rx, y0 + 120, C.curve2, 12.5);
        text(ctx, '一族（重根）', rx, y0 + 148, C.dim, 11);
      } else {
        text(ctx, '无', rx, y0 + 120, C.warn, 12.5);
        text(ctx, '零族', rx, y0 + 148, C.dim, 11);
      }
    }
  };

  /* ---------------- f3：u_ξη = 0 的解是两列波 ---------------- */
  var f3 = {
    hRatio: 0.40,
    time: true,
    init: function () { return { t: 0.25 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: 't' }],
    draw: function (ctx, W, H, s) {
      var pad = 52, x0 = pad, x1 = W - pad, y0 = 30, y1 = H - 44;
      var L = 10, T = s.t * 2.4;
      var yc = y1 - (y1 - y0) * 0.12, amp = (y1 - y0) * 0.40;
      var X = function (v) { return x0 + v / L * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };

      hgrid(ctx, x0, x1, y0, yc, 3, 0.4);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, 'y', x1 + 12, yc - 10, C.dim, 12);

      function bump(s0, w) { return function (v) { return Math.exp(-Math.pow(v - s0, 2) / w); }; }
      var F = bump(7.5, 1.7), G = bump(3.0, 1.5);

      /* 只画"有值"的那一段：尾巴贴在轴上会把坐标轴涂成曲线的颜色 */
      function segments(fn, shift, sign, thr) {
        var out = [], seg = [], i;
        for (i = 0; i <= 260; i++) {
          var v = -2 + (L + 4) * i / 260;
          var h = fn(v);
          if (h > thr) seg.push([X(v + sign * shift), Y(h)]);
          else { if (seg.length > 1) out.push(seg); seg = []; }
        }
        if (seg.length > 1) out.push(seg);
        return out;
      }

      function drawSegs(segs, col, wd, opt) {
        for (var i = 0; i < segs.length; i++) stroke(ctx, segs[i], col, wd, opt);
      }

      /* 虚线：t=0 时的位置，用来说明"形状没变、只是走了" */
      drawSegs(segments(F, 0, 1, 0.02), C.ghost, 1.2, { dash: [4, 4], alpha: 0.8 });
      drawSegs(segments(G, 0, 1, 0.02), C.ghost, 1.2, { dash: [4, 4], alpha: 0.8 });

      /* 和画在下层、更粗：两条分量在它里面走 */
      var sumSegs = [], seg = [], j;
      for (j = 0; j <= 260; j++) {
        var vv = -2 + (L + 4) * j / 260;
        var hh = F(vv + 3 * T) + G(vv - T);
        if (hh > 0.02) seg.push([X(vv), Y(hh)]);
        else { if (seg.length > 1) sumSegs.push(seg); seg = []; }
      }
      if (seg.length > 1) sumSegs.push(seg);
      drawSegs(sumSegs, C.text, 3.4, { alpha: 0.55 });

      drawSegs(segments(F, 3 * T, -1, 0.02), C.curve, 2, { glow: C.curve, blur: 7 });
      drawSegs(segments(G, T, 1, 0.02), C.hi, 2, { glow: C.hi, blur: 7 });

      text(ctx, 'F(y + 3x) 向左', x0 + 6, y0 + 8, C.curve, 11.5);
      text(ctx, 'G(y − x) 向右', x1 - 6, y0 + 8, C.hi, 11.5, 'right');
      text(ctx, 'x = ' + fmt(T) + '（x 扮演时间）', x0 + 6, y1 + 22, C.dim, 11);
      text(ctx, '粗白线是两者之和；虚线是 x = 0 时的两条', x1 - 6, y1 + 22, C.faint, 11, 'right');
    }
  };

  /* ---------------- f4：Tricomi 方程 ---------------- */
  var f4 = {
    hRatio: 0.66,
    init: function () { return { px: 0.4, py: 1.1 }; },
    drag: function (t, x, y, W, H) {
      var b = tri(W, H);
      t.px = clamp((x - b.x0) / (b.x1 - b.x0) * 6.0 - 3.0, -3.0, 3.0);
      t.py = clamp((b.y1 - y) / (b.y1 - b.y0) * 4.8 - 2.4, -2.4, 2.4);
    },
    draw: function (ctx, W, H, s) {
      var b = tri(W, H), X = b.X, Y = b.Y;
      var x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1;

      /* 两个区域各自的底色：上半椭圆（青），下半双曲（绿） */
      ctx.save();
      ctx.fillStyle = 'rgba(88,196,221,.055)';
      ctx.fillRect(x0, y0, x1 - x0, Y(0) - y0);
      ctx.fillStyle = 'rgba(131,193,103,.05)';
      ctx.fillRect(x0, Y(0), x1 - x0, y1 - Y(0));
      ctx.restore();

      hgrid(ctx, x0, x1, y0, y1, 6, 0.35);
      stroke(ctx, [[x0, Y(0)], [x1, Y(0)]], C.axis, 1.4);
      stroke(ctx, [[X(0), y0], [X(0), y1]], C.axis, 1);

      var i, k, pts, segs, Cv;

      /* 上半平面：标准型的两族坐标线 ξ=x（竖线）与 η=(2/3)y^{3/2}（横线） */
      for (Cv = -3; Cv <= 3; Cv += 1) {
        if (Cv === 0) continue;
        stroke(ctx, [[X(Cv), y0], [X(Cv), Y(0)]], C.curve, 1, { alpha: 0.32 });
      }
      for (Cv = 0.5; Cv <= 2.4; Cv += 0.45) {
        var yy = Math.pow(1.5 * Cv, 2 / 3);
        if (yy > 2.4) continue;
        stroke(ctx, [[x0, Y(yy)], [x1, Y(yy)]], C.hi, 1, { alpha: 0.22 });
      }

      /* 下半平面：两族特征线 x = C ± (2/3)(−y)^{3/2} */
      for (Cv = -4; Cv <= 4; Cv += 0.8) {
        for (k = -1; k <= 1; k += 2) {
          pts = [];
          for (i = 0; i <= 80; i++) {
            var yv = -2.4 + 2.4 * i / 80;
            var sh = (2 / 3) * Math.pow(-yv, 1.5);
            pts.push([X(Cv + k * sh), Y(yv)]);
          }
          segs = clipCurve(pts, x0, x1, y0, y1);
          for (var q = 0; q < segs.length; q++) {
            stroke(ctx, segs[q], k > 0 ? C.curve : C.curve2, 1.3, { alpha: 0.55 });
          }
        }
      }

      /* 区域标签：垫一层底色，免得压在曲线上读不清 */
      function chip(str, cx, cy, col) {
        ctx.save();
        ctx.font = '11.5px Inter,"Segoe UI","Microsoft YaHei",sans-serif';
        var w = ctx.measureText(str).width + 12;
        ctx.fillStyle = 'rgba(14,18,26,.78)';
        ctx.fillRect(cx - 6, cy - 9, w, 18);
        ctx.restore();
        text(ctx, str, cx, cy, col, 11.5);
      }
      chip('椭圆型  y > 0', x0 + 8, y0 + 16, C.curve);
      chip('抛物型  y = 0', x0 + 8, Y(0) - 14, C.dim);
      chip('双曲型  y < 0', x0 + 8, y1 - 16, C.curve2);

      /* 可拖的点。Δ=−y：y>0 处 Δ<0 是椭圆型，y<0 处 Δ>0 是双曲型 */
      var px = s.px, py = s.py, D = -py;
      var type, col;
      if (D < -0.02) { type = '椭圆型'; col = C.curve; }
      else if (D > 0.02) { type = '双曲型'; col = C.curve2; }
      else { type = '抛物型'; col = C.hi; }
      dot(ctx, X(px), Y(py), 5.4, col, col);

      var rx = x1 + 16;
      if (rx > W - 118) rx = W - 118;
      text(ctx, '点 (x, y)', rx, y0 + 14, C.dim, 10.5);
      text(ctx, '(' + fmt(px) + ', ' + fmt(py) + ')', rx, y0 + 32, C.text, 12.5);
      text(ctx, 'Δ = −y', rx, y0 + 66, C.dim, 11);
      text(ctx, fmt(D), rx, y0 + 86, col, 14);
      text(ctx, type, rx, y0 + 114, col, 12.5);
    }
  };

  function tri(W, H) {
    var pad = 48, right = 122;
    var x0 = pad, x1 = W - right, y0 = 26, y1 = H - 30;
    return {
      x0: x0, x1: x1, y0: y0, y1: y1,
      X: function (v) { return x0 + (v + 3.0) / 6.0 * (x1 - x0); },
      Y: function (v) { return y1 - (v + 2.4) / 4.8 * (y1 - y0); }
    };
  }

  /* ---------------- f5：椭圆型的坐标网格 ---------------- */
  var f5 = {
    hRatio: 0.66,
    init: function () { return { px: 1.15, py: 0.55 }; },
    drag: function (t, x, y, W, H) {
      var b = ell(W, H);
      t.px = clamp((x - b.x0) / (b.x1 - b.x0) * 4.8 - 2.4, -2.4, 2.4);
      t.py = clamp((b.y1 - y) / (b.y1 - b.y0) * 4.8 - 2.4, -2.4, 2.4);
    },
    draw: function (ctx, W, H, s) {
      var b = ell(W, H), X = b.X, Y = b.Y;
      var x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1;
      var i, k, pts, segs, Cv, q;

      hgrid(ctx, x0, x1, y0, y1, 6, 0.35);
      stroke(ctx, [[x0, Y(0)], [x1, Y(0)]], C.axis, 1);
      stroke(ctx, [[X(0), y0], [X(0), y1]], C.axis, 1);

      /* α = x² − y² = C 的一族：C>0 时按 y 参数化（左右两支），C<0 时按 x 参数化（上下两支） */
      function alphaBranch(Cv, sign, n) {
        var pts = [], i;
        for (i = 0; i <= n; i++) {
          var t = -2.7 + 5.4 * i / n;
          if (Cv >= 0) pts.push([X(sign * Math.sqrt(t * t + Cv)), Y(t)]);
          else pts.push([X(t), Y(sign * Math.sqrt(t * t - Cv))]);
        }
        return pts;
      }

      for (Cv = -3.0; Cv <= 3.0; Cv += 0.45) {
        if (Math.abs(Cv) < 0.2) continue;
        for (k = -1; k <= 1; k += 2) {
          segs = clipCurve(alphaBranch(Cv, k, 140), x0, x1, y0, y1);
          for (q = 0; q < segs.length; q++) stroke(ctx, segs[q], C.curve, 1.15, { alpha: 0.36 });
        }
      }

      /* β = 2xy = C 的一族 */
      for (Cv = -6; Cv <= 6; Cv += 0.7) {
        if (Math.abs(Cv) < 0.12) continue;
        pts = [];
        for (i = 0; i <= 200; i++) {
          var xx = -2.6 + 5.2 * i / 200;
          if (Math.abs(xx) < 0.02) continue;
          pts.push([X(xx), Y(Cv / (2 * xx))]);
        }
        segs = clipCurve(pts, x0, x1, y0, y1);
        for (q = 0; q < segs.length; q++) stroke(ctx, segs[q], C.hi, 1.15, { alpha: 0.34 });
      }

      /* 过当前点的两条曲线加亮，再画一小段切线，看正交 */
      var px = s.px, py = s.py;
      var A = px * px - py * py, B = 2 * px * py;

      /* 过该点的 α 曲线：C=A，用 A 的符号决定参数化方向；只取经过 (px,py) 的那一支 */
      (function () {
        var sA = A >= 0 ? (Math.sign(px) || 1) : (Math.sign(py) || 1);
        segs = clipCurve(alphaBranch(A, sA, 200), x0, x1, y0, y1);
        for (var q2 = 0; q2 < segs.length; q2++) {
          stroke(ctx, segs[q2], C.curve, 2.1, { glow: C.curve, blur: 8 });
        }
      })();

      var pts2 = [];
      for (k = 0; k <= 200; k++) {
        var xx2 = -2.7 + 5.4 * k / 200;
        if (Math.abs(xx2) < 0.02) continue;
        pts2.push([X(xx2), Y(B / (2 * xx2))]);
      }
      segs = clipCurve(pts2, x0, x1, y0, y1);
      for (q = 0; q < segs.length; q++) stroke(ctx, segs[q], C.hi, 2.1, { glow: C.hi, blur: 8 });

      /* 两条切线：斜率 −x/y 与 y/x，乘积为 −1 */
      if (Math.abs(py) > 0.12 && Math.abs(px) > 0.12) {
        var m1 = -px / py, m2 = py / px, L = 0.42;
        var v1 = [L, m1 * L], v2 = [L, m2 * L];
        var n1 = Math.hypot(v1[0], v1[1]), n2 = Math.hypot(v2[0], v2[1]);
        v1 = [v1[0] / n1, v1[1] / n1]; v2 = [v2[0] / n2, v2[1] / n2];
        var sx = (x1 - x0) / 4.8, sy = (y1 - y0) / 4.8;
        stroke(ctx, [[X(px) - v1[0] * sx * 0.9, Y(py) + v1[1] * sy * 0.9],
                     [X(px) + v1[0] * sx * 0.9, Y(py) - v1[1] * sy * 0.9]], C.curve, 1.2, { dash: [3, 3], alpha: 0.9 });
        stroke(ctx, [[X(px) - v2[0] * sx * 0.9, Y(py) + v2[1] * sy * 0.9],
                     [X(px) + v2[0] * sx * 0.9, Y(py) - v2[1] * sy * 0.9]], C.hi, 1.2, { dash: [3, 3], alpha: 0.9 });
      }

      dot(ctx, X(px), Y(py), 5.2, C.text, 'rgba(207,216,227,.9)');

      var rx = x1 + 18;
      if (rx > W - 126) rx = W - 126;
      text(ctx, '点 (x, y)', rx, y0 + 16, C.dim, 10.5);
      text(ctx, '(' + fmt(px) + ', ' + fmt(py) + ')', rx, y0 + 34, C.text, 12.5);
      text(ctx, 'α = x² − y²', rx, y0 + 70, C.curve, 11.5);
      text(ctx, fmt(A), rx, y0 + 88, C.text, 12.5);
      text(ctx, 'β = 2xy', rx, y0 + 124, C.hi, 11.5);
      text(ctx, fmt(B), rx, y0 + 142, C.text, 12.5);
      text(ctx, '两族切线互相垂直', rx, y1 - 24, C.faint, 10.5);
    }
  };

  function ell(W, H) {
    var pad = 50, right = 128;
    var x0 = pad, x1 = W - right, y0 = 26, y1 = H - 30;
    return {
      x0: x0, x1: x1, y0: y0, y1: y1,
      X: function (v) { return x0 + (v + 2.4) / 4.8 * (x1 - x0); },
      Y: function (v) { return y1 - (v + 2.4) / 4.8 * (y1 - y0); }
    };
  }

  /* ---------------- f6：Q=1 的等高线，三个名字的来历（由 2.2 挪来） ---------------- */
  var f6 = {
    hRatio: 0.56,
    init: function () { return { a11: 1.0, a12: 0.35, a22: 0.8 }; },
    ctrl: [
      { k: 'a11', min: -1.5, max: 1.5, step: 0.02, label: 'a₁₁' },
      { k: 'a12', min: -1.1, max: 1.1, step: 0.02, label: 'a₁₂' },
      { k: 'a22', min: -1.5, max: 1.5, step: 0.02, label: 'a₂₂' }
    ],
    draw: function (ctx, W, H, s) {
      var a11 = s.a11, a12 = s.a12, a22 = s.a22;
      var D = a12 * a12 - a11 * a22;
      var pad = 44, right = 150, y0 = 22, y1 = H - 24;
      var side = Math.min(W - pad - right, y1 - y0);
      var x0 = pad, x1 = pad + side;
      var cy = (y0 + y1) / 2;
      y0 = cy - side / 2; y1 = cy + side / 2;
      var R = 2.2;
      var X = function (v) { return x0 + (v + R) / (2 * R) * side; };
      var Y = function (v) { return y1 - (v + R) / (2 * R) * side; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.32);
      stroke(ctx, [[x0, Y(0)], [x1, Y(0)]], C.axis, 1);
      stroke(ctx, [[X(0), y0], [X(0), y1]], C.axis, 1);
      text(ctx, 'p', x1 + 8, Y(0) - 10, C.dim, 12);
      text(ctx, 'q', X(0) - 12, y0 - 8, C.dim, 12);

      /* 光栅化 Q 的符号与 |Q|−1 的零线：用 marching squares 抽 Q=1 的等值线 */
      var N = 110, i, j;
      var val = [], gx0 = -R, gx1 = R, gy0 = -R, gy1 = R;
      for (j = 0; j <= N; j++) {
        var row = [];
        for (i = 0; i <= N; i++) {
          var xx = gx0 + (gx1 - gx0) * i / N;
          var yy = gy0 + (gy1 - gy0) * j / N;
          row.push(a11 * xx * xx + 2 * a12 * xx * yy + a22 * yy * yy - 1);
        }
        val.push(row);
      }
      function at(i, j) { return val[j][i]; }
      function pxi(i) { return X(gx0 + (gx1 - gx0) * i / N); }
      function pyi(j) { return Y(gy0 + (gy1 - gy0) * j / N); }

      var segs = [];
      for (j = 0; j < N; j++) {
        for (i = 0; i < N; i++) {
          var v00 = at(i, j), v10 = at(i + 1, j),
              v11 = at(i + 1, j + 1), v01 = at(i, j + 1);
          var ax = pxi(i), ay = pyi(j), bx = pxi(i + 1), by = pyi(j + 1);
          var cr = [];
          function cross(va, vb, pa, pb) {
            var t = Math.abs(va - vb) < 1e-12 ? 0.5 : va / (va - vb);
            cr.push([pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t]);
          }
          if ((v00 > 0) !== (v10 > 0)) cross(v00, v10, [ax, ay], [bx, ay]);
          if ((v10 > 0) !== (v11 > 0)) cross(v10, v11, [bx, ay], [bx, by]);
          if ((v01 > 0) !== (v11 > 0)) cross(v01, v11, [ax, by], [bx, by]);
          if ((v00 > 0) !== (v01 > 0)) cross(v00, v01, [ax, ay], [ax, by]);
          if (cr.length === 2) segs.push([cr[0], cr[1]]);
          else if (cr.length === 4) { segs.push([cr[0], cr[1]]); segs.push([cr[2], cr[3]]); }
        }
      }
      var col = Math.abs(D) < 0.03 ? C.curve2 : (D > 0 ? C.curve : C.hi);
      for (i = 0; i < segs.length; i++) {
        stroke(ctx, [segs[i][0], segs[i][1]], col, 2, { glow: col, blur: 6 });
      }
      if (!segs.length) {
        text(ctx, 'Q = 1 没有实曲线', (x0 + x1) / 2, Y(0) - 18, C.faint, 12, 'center');
      }

      var rx = x1 + 18;
      text(ctx, 'Q = a₁₁p² + 2a₁₂pq + a₂₂q²', rx, y0 + 14, C.dim, 10.5);
      text(ctx, 'Δ = a₁₂² − a₁₁a₂₂', rx, y0 + 48, C.dim, 11);
      text(ctx, fmt(D), rx, y0 + 68, col, 15);
      var name = Math.abs(D) < 0.03 ? '退化' : (D > 0 ? '不定' : '定号');
      var shape = Math.abs(D) < 0.03 ? '两条平行线' : (D > 0 ? '双曲线' : '椭圆');
      text(ctx, name + '：' + shape, rx, y0 + 96, col, 12);
      text(ctx, 'Q = 1', rx, y1 - 40, C.faint, 10.5);
      text(ctx, '就是这条曲线', rx, y1 - 24, C.faint, 10.5);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
  window.MPDE.fig('f4', f4);
  window.MPDE.fig('f5', f5);
  window.MPDE.fig('f6', f6);
})();
