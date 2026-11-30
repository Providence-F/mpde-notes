/* 1.2 的交互图：
   f1 弦上一小段，两端张力怎么分解（顺带看弧长变化）
   f2 一根杆里一小段的热量收支
   f3 热传导的终点：一块板慢慢摊平到稳态
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid, heat = U.heat;

  /* ---------------- f1：两端张力怎么分解 ---------------- */
  var f1 = {
    hRatio: 0.72,
    init: function () { return { sL: 0.05, sR: 0.30, dec: 1 }; },
    ctrl: [
      { k: 'sL', min: -0.6, max: 0.6, step: 0.01, label: '左端斜率' },
      { k: 'sR', min: -0.6, max: 0.6, step: 0.01, label: '右端斜率' }
    ],
    toggles: [['dec', '显示分解']],
    draw: function (ctx, W, H, s) {
      var pad = 48;
      var top = 30, bot = H - 118;
      var yc = (top + bot) / 2;
      var x0 = Math.round(W * 0.30), x1 = Math.round(W * 0.70);
      var span = x1 - x0;

      hgrid(ctx, pad, W - pad, top, bot, 4, 0.6);

      /* 弦用三次 Hermite，两端的画布斜率严格等于 −sL / −sR。
         横纵同比例，所以图上量出来的角度就是读数里的 α，不是缩放过的一半。 */
      var avgSlope = (s.sL + s.sR) / 2;
      var yA = yc + avgSlope * span / 2;
      var yB = yc - avgSlope * span / 2;
      var yAt = function (t) {
        var t2 = t * t, t3 = t2 * t;
        var h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t;
        var h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
        return h00 * yA + h10 * (-s.sL * span) + h01 * yB + h11 * (-s.sR * span);
      };

      var N = 96, pts = [];
      for (var i = 0; i <= N; i++) {
        var t = i / N;
        pts.push([x0 + t * span, yAt(t)]);
      }
      stroke(ctx, pts, C.curve, 2.6, { glow: 'rgba(88,196,221,.32)' });

      /* 弧长要和「原来的长度」比，也就是横跨的 span，不是两端连线。
         用弦长做分母的话，一条斜直的弦也会算成 1，永远看不出被拉长。 */
      var arcLen = 0;
      for (var j = 1; j < pts.length; j++) {
        arcLen += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
      }
      var ratio = arcLen / span;

      /* 水平分量两端相等（水平方向没有加速度），所以两端取同一个像素长度 HL。
         张力 T = H/cosα 两端只差一个二阶小量；竖直分量 = H tanα = T sinα。 */
      var HL = Math.min(100, x0 - pad - 10, W - pad - x1 - 10, (bot - top) * 0.22);
      var tanL = s.sL, tanR = s.sR;
      var cosL = 1 / Math.sqrt(1 + tanL * tanL), sinL = tanL * cosL;
      var cosR = 1 / Math.sqrt(1 + tanR * tanR), sinR = tanR * cosR;

      var lx = x0 - HL, lyT = yA + HL * tanL;     // 左端 T 的落点
      var rx = x1 + HL, ryT = yB - HL * tanR;     // 右端 T 的落点

      function arrow(ax, ay, bx, by, col, wd) {
        stroke(ctx, [[ax, ay], [bx, by]], col, wd);
        var dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
        if (L < 7) return;
        dx /= L; dy /= L;
        var px = -dy * 4.6, py = dx * 4.6;
        stroke(ctx, [[bx - dx * 9 + px, by - dy * 9 + py], [bx, by],
          [bx - dx * 9 - px, by - dy * 9 - py]], col, wd);
      }

      if (s.dec) {
        // 左端：水平分量、竖直分量，加两条虚线围成矩形，T 是对角线
        arrow(x0, yA, lx, yA, C.dim, 1.8);
        arrow(x0, yA, x0, lyT, C.warn, 1.8);
        stroke(ctx, [[lx, yA], [lx, lyT]], C.dim, 1, { dash: [4, 4], alpha: 0.5 });
        stroke(ctx, [[lx, lyT], [x0, lyT]], C.dim, 1, { dash: [4, 4], alpha: 0.5 });

        // 右端同理
        arrow(x1, yB, rx, yB, C.dim, 1.8);
        arrow(x1, yB, x1, ryT, C.warn, 1.8);
        stroke(ctx, [[rx, yB], [rx, ryT]], C.dim, 1, { dash: [4, 4], alpha: 0.5 });
        stroke(ctx, [[rx, ryT], [x1, ryT]], C.dim, 1, { dash: [4, 4], alpha: 0.5 });

        text(ctx, 'T cosα', x0 - HL / 2, yA + (tanL >= 0 ? -11 : 11), C.dim, 11.5, 'center');
        text(ctx, 'T sinα', x0 + 8, lyT + (tanL >= 0 ? 10 : -10), C.warn, 11.5, 'left');
        text(ctx, 'T cosα′', x1 + HL / 2, yB + (tanR >= 0 ? 11 : -11), C.dim, 11.5, 'center');
        text(ctx, 'T sinα′', x1 - 8, ryT + (tanR >= 0 ? -10 : 10), C.warn, 11.5, 'right');
      }

      arrow(x0, yA, lx, lyT, C.hi, 2.2);
      arrow(x1, yB, rx, ryT, C.hi, 2.2);
      text(ctx, 'T', lx - 7, lyT + (tanL > 0 ? 9 : -9), C.hi, 12, 'right');
      text(ctx, 'T′', rx + 7, ryT + (tanR > 0 ? -9 : 9), C.hi, 12, 'left');

      dot(ctx, x0, yA, 4, C.curve, 'rgba(88,196,221,.55)');
      dot(ctx, x1, yB, 4, C.curve, 'rgba(88,196,221,.55)');

      var degL = Math.atan(tanL) * 180 / Math.PI;
      var degR = Math.atan(tanR) * 180 / Math.PI;
      var yb = H - 100;
      text(ctx, '左端 α = ' + fmt(degL, 1) + '°　tanα = ' + fmt(tanL, 3) +
        '　sinα = ' + fmt(sinL, 3), pad, yb, C.text, 11.5);
      text(ctx, '右端 α′ = ' + fmt(degR, 1) + '°　tanα′ = ' + fmt(tanR, 3) +
        '　sinα′ = ' + fmt(sinR, 3), pad, yb + 18, C.text, 11.5);
      text(ctx, '竖直分量 ÷ 水平分量 = tanα：左 ' + fmt(tanL, 3) + '，右 ' + fmt(tanR, 3),
        pad, yb + 36, C.text, 11.5);

      var flat = Math.abs(ratio - 1) < 0.03;
      text(ctx, '弧长 / Δx = ' + fmt(ratio, 4) +
        (flat ? '（微小振动下 ≈ 1，弦没被拉长）' : '（斜率不小时弦会被拉长，1 + ½uₓ² ≈ ' +
          fmt(1 + (tanL * tanL + tanR * tanR) / 4, 4) + '）'),
        pad, yb + 54, flat ? C.curve2 : C.hi, 11.5);

      var net = tanR - tanL;
      var quiet = Math.abs(net) < 0.02;
      text(ctx, quiet ? '两端斜率相同：竖直分量相等，合力为 0，这一点不加速'
        : '竖直合力 = ' + fmt(net, 3) + ' × 水平分量，方向' + (net > 0 ? '向上' : '向下'),
        pad, H - 22, quiet ? C.curve2 : C.text, 12.5);
    }
  };

  /* ---------------- f2：一小段杆的热量收支 ---------------- */
  var f2 = {
    hRatio: 0.62,
    init: function () { return { x: 0.32, w: 0.12 }; },
    ctrl: [
      { k: 'x', min: 0.05, max: 0.9, step: 0.005, label: '小段位置' },
      { k: 'w', min: 0.03, max: 0.3, step: 0.005, label: '小段宽度' }
    ],
    draw: function (ctx, W, H, s) {
      var pad = 50, top = 34, bot = H - 92;
      var k = 1.0;                       // 热传导系数（图上取 1）
      var U1 = function (x) { return 0.5 + 0.36 * Math.cos(2 * Math.PI * x); };
      var Ux = function (x) { return -0.36 * 2 * Math.PI * Math.sin(2 * Math.PI * x); };

      var X = function (x) { return pad + x * (W - 2 * pad); };
      var Y = function (v) { return bot - v * (bot - top) * 0.92; };

      hgrid(ctx, pad, W - pad, top, bot, 3, 0.5);
      stroke(ctx, [[pad, bot], [W - pad, bot]], C.axis, 1);
      text(ctx, 'x', W - pad + 12, bot - 12, C.dim, 12);
      text(ctx, 'u', pad - 12, top + 4, C.dim, 12, 'right');

      // 温度曲线
      var pts = [];
      for (var i = 0; i <= 160; i++) {
        var t = i / 160;
        pts.push([X(t), Y(U1(t))]);
      }
      stroke(ctx, pts, C.curve, 2.4, { glow: 'rgba(88,196,221,.25)' });

      // 选中的小段
      var xa = s.x, xb = s.x + s.w;
      ctx.save();
      ctx.fillStyle = 'rgba(244,211,69,.10)';
      ctx.fillRect(X(xa), top - 6, X(xb) - X(xa), bot - top + 12);
      ctx.restore();
      stroke(ctx, [[X(xa), top - 6], [X(xa), bot + 6]], C.hi, 1, { dash: [4, 4], alpha: 0.8 });
      stroke(ctx, [[X(xb), top - 6], [X(xb), bot + 6]], C.hi, 1, { dash: [4, 4], alpha: 0.8 });

      var qa = -k * Ux(xa), qb = -k * Ux(xb);      // 热流密度，沿 +x 为正
      var uA = U1(xa), uB = U1(xb);
      var yA = Y(uA), yB = Y(uB);

      // 面上的热流箭头：左面 q>0 表示往右流（进小段），右面 q>0 表示往右流（出小段）
      function flux(x, y, q, inward) {
        var dir = q >= 0 ? 1 : -1;
        // 长度严格正比于 |q|：两根箭头谁长谁短，就是热流谁大谁小
        var len = 36 * Math.min(1, Math.abs(q) / 2.3);
        if (len < 5) return;
        var x2 = x + dir * len;
        var col = dir > 0 ? C.warn : C.curve2;
        stroke(ctx, [[x, y], [x2, y]], col, 2.4);
        var hx = dir > 0 ? 7 : -7;
        stroke(ctx, [[x2 - hx, y - 5], [x2, y], [x2 - hx, y + 5]], col, 2.4);
        text(ctx, inward ? '进' : '出', x2 + (dir > 0 ? 10 : -10), y - 12, col, 11,
          dir > 0 ? 'left' : 'right');
      }
      flux(X(xa), yA, qa, true);
      flux(X(xb), yB, qb, false);

      // 读数
      var net = qa - qb;                 // 净流入（按截面积为 1）
      var yb = H - 72;
      text(ctx, '左面 q = ' + fmt(qa, 2) + '（向右为正），右面 q = ' + fmt(qb, 2),
        pad, yb, C.text, 12);
      text(ctx, '净流入 = q(左) − q(右) = ' + fmt(net, 3) +
        '　（右边的斜率比左边' + (net > 0 ? '大' : '小') + '，所以净' + (net > 0 ? '流入' : '流出') + '）',
        pad, yb + 18, net > 0 ? C.hi : C.curve2, 12);
      text(ctx, '净流入 ÷ Δx = ' + fmt(net / s.w, 3) + '　→ 这正是二阶差商，取极限就是 uₓₓ',
        pad, yb + 36, C.dim, 12);
    }
  };

  /* ---------------- f3：热传导的终点 ---------------- */
  var N3 = 32;                       // 网格
  var TS = 16;                       // 快照数
  var S0 = 100, RATIO = 1.3;         // 快照间隔按等比增长：暂态变化快，越往后越慢
  var DT = 2e-5;                     // dt/dx² ≈ 0.019，远低于稳定极限 0.25
  var snaps = [];                    // 算好的快照
  var cur = null;                    // 当前状态（与快照分开，否则会被覆盖）

  function stepsAt(k) { return Math.round(S0 * Math.pow(RATIO, k)); }
  function timeAt(idx) {
    var s = 0;
    for (var i = 0; i < idx; i++) s += stepsAt(i);
    return s * DT;
  }

  function newGrid() {
    var g = [];
    for (var i = 0; i < N3; i++) g.push(new Float64Array(N3));
    for (var j = 0; j < N3; j++) g[0][j] = 1;      // 上边是热的
    return g;
  }

  function copyGrid(g) {
    var c = [];
    for (var i = 0; i < N3; i++) c.push(new Float64Array(g[i]));
    return c;
  }

  function simulateTo(idx) {
    // 第 0 张快照必须是「还没开始」的那一帧，否则滑块在最左边时
    // 图上已经传了一段，和「刚放下」的说明对不上
    if (!cur) { cur = newGrid(); snaps.push(copyGrid(cur)); }
    while (snaps.length <= idx) {
      var dt = DT, dx = 1 / (N3 - 1);
      var nStep = stepsAt(snaps.length - 1);   // 越往后每格走得越久
      var ng = [];
      for (var i2 = 0; i2 < N3; i2++) ng.push(new Float64Array(N3));
      for (var s2 = 0; s2 < nStep; s2++) {
        for (var r = 0; r < N3; r++) {
          for (var c = 0; c < N3; c++) {
            // 四条边都是给定温度：上边 1，其余三边 0。稳态才是一个
            // 由边界定死的调和函数；若按绝热处理，稳态会退化成整块均匀。
            if (r === 0) { ng[r][c] = 1; continue; }
            if (r === N3 - 1 || c === 0 || c === N3 - 1) { ng[r][c] = 0; continue; }
            var v = cur[r][c] + dt / (dx * dx) *
              (cur[r - 1][c] + cur[r + 1][c] + cur[r][c - 1] + cur[r][c + 1] - 4 * cur[r][c]);
            ng[r][c] = v < 0 ? 0 : (v > 1 ? 1 : v);
          }
        }
        var tmp = cur; cur = ng; ng = tmp;
      }
      snaps.push(copyGrid(cur));
    }
  }

  var f3 = {
    hRatio: 0.78,
    time: true,
    init: function () { return { t: 0 }; },
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.005, label: '时间' }],
    draw: function (ctx, W, H, s) {
      var pad = 54, top = 40;
      var side = Math.min(W - 2 * pad, H - top - 96);
      if (side < 120) side = 120;
      var idx = Math.round(clamp(s.t, 0, 1) * (TS - 1));
      simulateTo(idx);

      var g = snaps[idx];
      var cw = side / N3;
      for (var r = 0; r < N3; r++) {
        for (var c = 0; c < N3; c++) {
          var v = clamp(g[r][c], 0, 1);
          ctx.fillStyle = heat(v);
          ctx.fillRect(pad + c * cw, top + r * cw, cw + 0.6, cw + 0.6);
        }
      }
      stroke(ctx, [[pad, top], [pad + side, top], [pad + side, top + side], [pad, top + side]],
        C.axis, 1);

      var tval = timeAt(idx);
      text(ctx, '上边恒温 1，其余三边恒温 0', pad, top - 14, C.dim, 12);
      text(ctx, 't = ' + fmt(tval, 2), pad + side, top - 14, C.hi, 12, 'right');
      text(ctx, idx === 0 ? '刚放下：上边 1，其余 0'
        : idx < 5 ? '热量往下渗，下面还是冷的'
          : idx < 11 ? '越渗越慢，形状一点点定下来'
            : '几乎不再变化：uₜ → 0，剩下的就是 Δu = 0',
        pad, top + side + 26, C.text, 12.5);
      text(ctx, '稳态只由边界条件决定，初始温度被忘掉了',
        pad, top + side + 46, C.dim, 12);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
})();
