/* 4.2 的交互图：
   f1 打靶实验：把 λ 从负拖到正，观察 X'' = -λX 如何只在离散的特征值处命中右端边界
   f2 混合边界的图解法：tan(γ) 与直线 -γ/(hl) 的交点给出特征值 γ_n，右侧同步画出对应特征函数
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid, mtext = U.mtext;

  function findRobinRoots(hl, count) {
    var roots = [];
    for (var n = 1; n <= count; n++) {
      var lo = (n - 0.5) * Math.PI + 1e-4;
      var hi = n * Math.PI - 1e-4;
      for (var it = 0; it < 36; it++) {
        var mid = 0.5 * (lo + hi);
        var f = Math.tan(mid) + mid / hl;
        if (f < 0) lo = mid; else hi = mid;
      }
      roots.push(0.5 * (lo + hi));
    }
    return roots;
  }

  /* ---------------- f1：打靶实验 ---------------- */
  var f1 = {
    hRatio: 0.62,
    init: function () { return { bc: 0, lam: 4.0 }; },
    btns: [{
      k: 'bc', items: [
        { label: '两端固定 X(0)=X(l)=0', v: 0 },
        { label: '两端自由 X\'(0)=X\'(l)=0', v: 1 },
        { label: '左固定右弹性 X(0)=0, X\'+hX=0', v: 2 }
      ]
    }],
    ctrl: [{ k: 'lam', min: -4, max: 28, step: 0.05, label: '参数 λ' }],
    draw: function (ctx, W, H, s) {
      var bc = Math.round(s.bc);
      var lam = s.lam;
      var L = Math.PI;
      var h = 1.0;

      /* 主绘图区：x ∈ [0, π] */
      var x0 = 54, x1 = W - 54, y0 = 36, y1 = H - 104;
      var yc = (y0 + y1) / 2, amp = (y1 - y0) * 0.41;
      var X = function (xv) { return x0 + (xv / L) * (x1 - x0); };
      var Y = function (yv) { return yc - yv * amp; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.24);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      stroke(ctx, [[x0, y0], [x0, y1]], C.axis, 1);
      text(ctx, '0', x0, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'l = π', x1, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 12, yc, C.dim, 11.5);

      /* 计算未归一化解及其导数，再按区间最大幅值归一 */
      function evalRaw(xv) {
        var b, y, dy;
        if (bc === 1) {
          if (lam > 0.002) {
            b = Math.sqrt(lam);
            y = Math.cos(b * xv);
            dy = -b * Math.sin(b * xv);
          } else if (lam < -0.002) {
            b = Math.sqrt(-lam);
            y = Math.cosh(b * xv);
            dy = b * Math.sinh(b * xv);
          } else {
            y = 1 - 0.5 * lam * xv * xv;
            dy = -lam * xv;
          }
        } else {
          if (lam > 0.002) {
            b = Math.sqrt(lam);
            y = Math.sin(b * xv) / b;
            dy = Math.cos(b * xv);
          } else if (lam < -0.002) {
            b = Math.sqrt(-lam);
            y = Math.sinh(b * xv) / b;
            dy = Math.cosh(b * xv);
          } else {
            y = xv - lam * xv * xv * xv / 6;
            dy = 1 - 0.5 * lam * xv * xv;
          }
        }
        return [y, dy];
      }

      var N = 260, i, maxAbs = 1e-9;
      var vals = [];
      for (i = 0; i <= N; i++) {
        var xv = L * i / N;
        var res = evalRaw(xv);
        vals.push([xv, res[0], res[1]]);
        if (Math.abs(res[0]) > maxAbs) maxAbs = Math.abs(res[0]);
      }

      /* 判断是否命中当前边界条件 */
      var endR = vals[N];
      var endY = endR[1] / maxAbs;
      var endDy = endR[2] / maxAbs;
      var hit = false, missText = '', hitMode = -1;
      var eigs = [];
      if (bc === 0) {
        eigs = [1, 4, 9, 16, 25];
        for (i = 0; i < eigs.length; i++) {
          if (Math.abs(lam - eigs[i]) < 0.18) { hit = true; hitMode = i + 1; break; }
        }
        missText = 'X(l) = ' + fmt(endY, 2) + (hit ? '（命中零点！）' : ' ≠ 0（未命中）');
      } else if (bc === 1) {
        eigs = [0, 1, 4, 9, 16, 25];
        for (i = 0; i < eigs.length; i++) {
          if (Math.abs(lam - eigs[i]) < 0.18) { hit = true; hitMode = i; break; }
        }
        missText = "X'(l) = " + fmt(endDy, 2) + (hit ? '（切线水平，命中！）' : ' ≠ 0（斜率未平）');
      } else {
        var robinG = findRobinRoots(h * L, 5);
        for (i = 0; i < robinG.length; i++) eigs.push((robinG[i] / L) * (robinG[i] / L));
        for (i = 0; i < eigs.length; i++) {
          if (Math.abs(lam - eigs[i]) < 0.18) { hit = true; hitMode = i + 1; break; }
        }
        var resRobin = endDy + h * endY;
        missText = "X'(l)+hX(l) = " + fmt(resRobin, 2) + (hit ? '（满足弹性约束！）' : ' ≠ 0（斜率未对齐）');
      }

      /* 构造屏幕曲线，并找出内点零点 */
      var pts = [], zeros = [];
      for (i = 0; i <= N; i++) {
        var yn = vals[i][1] / maxAbs;
        pts.push([X(vals[i][0]), Y(yn)]);
        if (i > 2 && i < N - 2) {
          var yprev = vals[i - 1][1] / maxAbs;
          if ((yprev < 0 && yn >= 0) || (yprev > 0 && yn <= 0)) {
            var xz = vals[i - 1][0] + (vals[i][0] - vals[i - 1][0]) * Math.abs(yprev) / (Math.abs(yprev) + Math.abs(yn) + 1e-12);
            zeros.push(xz);
          }
        }
      }

      var curveCol = hit ? C.curve : (lam <= 0 && bc !== 1 ? C.warn : C.hi);
      stroke(ctx, pts, curveCol, hit ? 2.8 : 2.3, hit ? { glow: C.curve, blur: 9 } : {});

      /* 左端点与右端点标记 */
      dot(ctx, X(0), Y(vals[0][1] / maxAbs), 4, C.text);
      if (bc === 0) {
        dot(ctx, X(L), Y(0), 5, hit ? C.curve : C.ghost);
        dot(ctx, X(L), Y(endY), 4.5, hit ? C.curve : C.warn);
      } else if (bc === 1) {
        /* 画出实际切线与水平目标参考线 */
        var px = X(L), py = Y(endY);
        var dxT = 26;
        stroke(ctx, [[px - dxT, py], [px + 18, py]], C.ghost, 1.4, { dash: [4, 3] });
        var slopePx = -endDy * (amp / ((x1 - x0) / L));
        var norm = Math.hypot(1, slopePx);
        var ux = 26 / norm, uy = 26 * slopePx / norm;
        stroke(ctx, [[px - ux, py - uy], [px + ux * 0.7, py + uy * 0.7]], hit ? C.curve : C.warn, 2.2);
        dot(ctx, px, py, 4.5, hit ? C.curve : C.warn);
      } else {
        /* Robin：画出实际切线 vs 目标斜率 -h*X(l) */
        var rpx = X(L), rpy = Y(endY);
        var tgtSlopePx = -(-h * endY) * (amp / ((x1 - x0) / L));
        var tn = Math.hypot(1, tgtSlopePx);
        stroke(ctx, [[rpx - 28 / tn, rpy - 28 * tgtSlopePx / tn], [rpx + 18 / tn, rpy + 18 * tgtSlopePx / tn]],
          C.hi, 1.6, { dash: [4, 3] });
        var actSlopePx = -endDy * (amp / ((x1 - x0) / L));
        var an = Math.hypot(1, actSlopePx);
        stroke(ctx, [[rpx - 24 / an, rpy - 24 * actSlopePx / an], [rpx + 16 / an, rpy + 16 * actSlopePx / an]],
          hit ? C.curve : C.warn, 2.2);
        dot(ctx, rpx, rpy, 4.5, hit ? C.curve : C.warn);
      }

      /* 内点零点 */
      for (i = 0; i < zeros.length; i++) {
        dot(ctx, X(zeros[i]), Y(0), 4, C.curve2, hit ? C.curve2 : null);
      }

      /* 顶部状态解释 */
      var physHint = lam < -0.002 ? 'λ < 0：曲率把曲线往外推（指数弯折），回不到边界'
        : (Math.abs(lam) <= 0.002
          ? (bc === 1 ? 'λ = 0：水平常函数，两端斜率刚好都为零（特征模态 n = 0）' : 'λ = 0：曲率为零，直线一旦倾斜就回不到零')
          : 'λ > 0：曲率把曲线拉回轴线，参数越大弯得越急');
      text(ctx, physHint, x0, 16, lam < 0 ? C.warn : (hit ? C.curve : C.dim), 11.5);
      text(ctx, hit ? ('命中特征值 λ_' + hitMode + ' = ' + fmt(lam, 2) + '（内点零点 ' + zeros.length + ' 个）')
        : ('内点零点：' + zeros.length + ' 个'),
      x1, 16, hit ? C.curve : C.muted, 11.5, 'right');

      /* 底部 λ 谱线 */
      var ry = H - 46;
      var rx0 = x0, rx1 = x1;
      var R = function (v) { return rx0 + (v - (-4)) / (28 - (-4)) * (rx1 - rx0); };
      stroke(ctx, [[rx0, ry], [rx1, ry]], C.axis, 1.5);
      text(ctx, 'λ 谱线', rx0 - 8, ry, C.dim, 10.5, 'right');
      for (i = 0; i < eigs.length; i++) {
        var ex = R(eigs[i]);
        stroke(ctx, [[ex, ry - 7], [ex, ry + 7]], C.hi, 1.8);
        text(ctx, fmt(eigs[i], bc === 2 ? 1 : 0), ex, ry + 16, C.faint, 9.5, 'center');
      }
      /* 当前 λ 光标 */
      var cx = R(clamp(lam, -4, 28));
      dot(ctx, cx, ry, 5, hit ? C.curve : C.warn, hit ? C.curve : null);

      text(ctx, 'λ = ' + fmt(lam, 2) + '   |   ' + missText, x0, H - 12, hit ? C.curve : C.text, 12);
      if (bc === 2) {
        text(ctx, '黄虚线：弹性边界要求斜率 −h·X(l)（取 h = 1）', x1, H - 12, C.faint, 10.5, 'right');
      }
    }
  };

  /* ---------------- f2：混合边界超越方程图解 ---------------- */
  var f2 = {
    hRatio: 0.56,
    init: function () { return { hl: 1.5 }; },
    ctrl: [{ k: 'hl', min: 0.1, max: 12, step: 0.05, label: '弹簧无量纲刚度 hl' }],
    draw: function (ctx, W, H, s) {
      var hl = s.hl;
      var roots = findRobinRoots(hl, 3);

      /* 左侧：tan(γ) 与 -γ/(hl) 的交点 */
      var x0 = 46, x1 = Math.round(W * 0.57), y0 = 32, y1 = H - 56;
      var gMax = 3.25 * Math.PI, vMax = 6.2;
      var yc = (y0 + y1) / 2;
      var X = function (g) { return x0 + (g / gMax) * (x1 - x0); };
      var Y = function (v) { return yc - (v / vMax) * (y1 - y0) * 0.46; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.22);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      stroke(ctx, [[x0, y0], [x0, y1]], C.axis, 1);
      text(ctx, 'γ', x1 + 8, yc, C.dim, 11.5);

      /* 渐近线 (k + 0.5)π */
      var k, j;
      for (k = 0; k < 3; k++) {
        var ga = (k + 0.5) * Math.PI;
        stroke(ctx, [[X(ga), y0], [X(ga), y1]], C.ghost, 1, { dash: [3, 4] });
        text(ctx, (2 * k + 1) + 'π/2', X(ga), y1 + 14, C.faint, 9.5, 'center');
        var gn = (k + 1) * Math.PI;
        text(ctx, (k + 1) + 'π', X(gn), yc + 13, C.faint, 9.5, 'center');
      }

      /* y = tan(γ) 分支 */
      var seg = [];
      for (j = 0; j <= 400; j++) {
        var g = gMax * j / 400;
        var tv = Math.tan(g);
        if (Math.abs(tv) > vMax || (seg.length && Math.abs(tv - Math.tan(gMax * (j - 1) / 400)) > 4)) {
          if (seg.length > 1) stroke(ctx, seg, C.curve, 2);
          seg = [];
        } else {
          seg.push([X(g), Y(tv)]);
        }
      }
      if (seg.length > 1) stroke(ctx, seg, C.curve, 2);

      /* y = -γ/(hl) 直线 */
      var lineEndG = Math.min(gMax, vMax * hl);
      stroke(ctx, [[X(0), Y(0)], [X(lineEndG), Y(-lineEndG / hl)]], C.hi, 2.2);

      /* 交点 γ_1, γ_2, γ_3 */
      for (k = 0; k < roots.length; k++) {
        var rk = roots[k];
        var yk = Math.tan(rk);
        stroke(ctx, [[X(rk), yc], [X(rk), Y(yk)]], C.hi, 1, { dash: [2, 3], alpha: 0.7 });
        dot(ctx, X(rk), Y(yk), 4.5, C.hi, C.hi);
        dot(ctx, X(rk), yc, 3.2, C.hi);
      }

      text(ctx, '青线 y = tan γ   |   黄线 y = −γ / (hl)', x0, 15, C.dim, 11.5);

      /* 右侧：前 3 个特征函数 sin(γ_n x/l) */
      var rx0 = Math.round(W * 0.65), rx1 = W - 26;
      var RX = function (u) { return rx0 + u * (rx1 - rx0); };
      var cols = [C.curve, C.curve2, '#6D4C9A'];
      text(ctx, '对应的前 3 个特征模态', rx0, 15, C.dim, 11.5);
      for (k = 0; k < 3; k++) {
        var bandTop = y0 + 12 + k * ((y1 - y0 - 18) / 3);
        var bandH = (y1 - y0 - 26) / 3;
        var byc = bandTop + bandH * 0.55;
        var bamp = bandH * 0.40;
        stroke(ctx, [[rx0, byc], [rx1, byc]], C.axis, 1);
        var mpts = [];
        for (j = 0; j <= 120; j++) {
          var xv = j / 120;
          mpts.push([RX(xv), byc - Math.sin(roots[k] * xv) * bamp]);
        }
        stroke(ctx, mpts, cols[k], 2);
        dot(ctx, RX(1), byc - Math.sin(roots[k]) * bamp, 3.5, C.hi);
        text(ctx, 'γ' + (k + 1) + ' = ' + fmt(roots[k], 2) + ' (' + fmt(roots[k] / Math.PI, 2) + 'π)',
          rx1, bandTop + 6, cols[k], 10.5, 'right');
      }

      text(ctx, '交点给出 γ₁=' + fmt(roots[0], 2) + ', γ₂=' + fmt(roots[1], 2) + ', γ₃=' + fmt(roots[2], 2),
        x0, H - 24, C.text, 11.5);
      text(ctx, hl < 0.6
        ? 'hl 很小（弹簧极软，接近自由端）：γₙ 靠近 (n − 1/2)π'
        : (hl > 5 ? 'hl 很大（弹簧极硬，接近固定端）：γₙ 贴近 nπ，右端被压回零'
          : '每段 (nπ−π/2, nπ) 恰好只有一个交点，所以特征值可数且严格递增'),
      x0, H - 8, C.muted, 11);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
})();
