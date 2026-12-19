/* 4.3 的交互图：
   f1 驻波模态：每个模态整条弦同步上下振动，节点始终不动（周期归一化，播放无缝循环）
   f2 拨弦运动：三角形初值拆成奇模态，各自按 ω_n=nω_1 振动，合出平顶梯形波在两端反射
   f3 热传导平滑与平衡：高频模态按 e^(-n²π²a²t/l²) 迅速消失；绝热端保留 n=0 常数模态停在平均温度
   f4 矩形域拉普拉斯方程：边界高频起伏在内部呈双曲正弦指数衰减
   运行时由 工具/fig-runtime.js 提供，这里只写图本身。 */
(function () {
  'use strict';
  var M = window.MPDE, C = M.C, U = M.u;
  var clamp = U.clamp, fmt = U.fmt, stroke = U.stroke, dot = U.dot,
      text = U.text, hgrid = U.hgrid, heat = U.heat, mix = U.mix;

  /* ---------------- f1：纯驻波模态 ---------------- */
  var f1 = {
    hRatio: 0.52,
    time: true,
    init: function () { return { t: 0, n: 1 }; },
    ctrl: [
      { k: 'n', min: 1, max: 4, step: 1, label: '模态 n' },
      { k: 't', min: 0, max: 1, step: 0.004, label: '相位 t/T₁' }
    ],
    draw: function (ctx, W, H, s) {
      var pad = 56, x0 = pad, x1 = W - pad, y0 = 32, y1 = H - 64;
      var n = Math.round(s.n), T = s.t;
      var yc = (y0 + y1) / 2, amp = (y1 - y0) * 0.40;
      var X = function (v) { return x0 + v * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.26);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, '0', x0, y1 + 12, C.faint, 10.5, 'center');
      text(ctx, 'l', x1, y1 + 12, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 12, yc, C.dim, 11.5);

      /* 包络线：±sin(nπx/l) */
      var env1 = [], env2 = [], i, v;
      for (i = 0; i <= 220; i++) {
        v = i / 220;
        var sv = Math.sin(n * Math.PI * v);
        env1.push([X(v), Y(sv)]);
        env2.push([X(v), Y(-sv)]);
      }
      stroke(ctx, env1, C.ghost, 1.3, { dash: [4, 4] });
      stroke(ctx, env2, C.ghost, 1.3, { dash: [4, 4] });

      /* 弦：sin(nπx/l)·cos(2πnt) */
      var cosT = Math.cos(2 * Math.PI * n * T);
      var pts = [];
      for (i = 0; i <= 260; i++) {
        v = i / 260;
        pts.push([X(v), Y(Math.sin(n * Math.PI * v) * cosT)]);
      }
      stroke(ctx, pts, C.curve, 2.7, { glow: C.curve, blur: 8 });

      /* 第一处波腹标示 */
      var xAnti = 1 / (2 * n);
      stroke(ctx, [[X(xAnti), yc], [X(xAnti), Y(cosT)]], C.hi, 1.3, { dash: [2, 2], alpha: 0.7 });
      dot(ctx, X(xAnti), Y(cosT), 3.2, C.hi);

      /* 两端固定点与内点波节 */
      dot(ctx, X(0), yc, 4.2, C.hi);
      dot(ctx, X(1), yc, 4.2, C.hi);
      for (i = 1; i < n; i++) {
        dot(ctx, X(i / n), yc, 4, C.curve2, C.curve2);
      }

      text(ctx, '虚线：空间形状 ±sin(' + n + 'πx/l)   |   黄点：固定端点与波腹', x0, 15, C.dim, 11.5);
      text(ctx, 'n = ' + n + '（内点波节 ' + (n - 1) + ' 个）', x1, 15, C.curve2, 11.5, 'right');
      text(ctx, '角频率 ωₙ = ' + n + '·ω₁（波长 λ = ' + (n === 1 ? '2l' : (n === 2 ? 'l' : '2l/' + n)) + '）',
        x0, H - 28, C.text, 12);
      text(ctx, 't/T₁ = ' + fmt(T, 2) + '   |   绿点始终不动，所有点同相上下运动',
        x1, H - 28, C.faint, 11, 'right');
    }
  };

  /* ---------------- f2：拨弦运动（奇模态合成） ---------------- */
  var f2 = {
    hRatio: 0.58,
    time: true,
    init: function () { return { t: 0, N: 7, showModes: 1, showInit: 1 }; },
    ctrl: [
      { k: 'N', min: 1, max: 15, step: 2, label: '叠加模态数 N' },
      { k: 't', min: 0, max: 1, step: 0.004, label: '时间 t/T₁' }
    ],
    toggles: [
      ['showModes', '画出前 3 个奇模态 (n=1,3,5)'],
      ['showInit', '画出初始三角形']
    ],
    draw: function (ctx, W, H, s) {
      var pad = 56, x0 = pad, x1 = W - pad, y0 = 32, y1 = H - 64;
      var N = Math.round(s.N), T = s.t;
      var yc = (y0 + y1) / 2, amp = (y1 - y0) * 0.41;
      var X = function (v) { return x0 + v * (x1 - x0); };
      var Y = function (v) { return yc - v * amp; };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.25);
      stroke(ctx, [[x0, yc], [x1, yc]], C.axis, 1);
      text(ctx, '0', x0, y1 + 12, C.faint, 10.5, 'center');
      text(ctx, 'l', x1, y1 + 12, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 12, yc, C.dim, 11.5);

      /* 初始三角形 */
      if (s.showInit) {
        stroke(ctx, [[X(0), Y(0)], [X(0.5), Y(1)], [X(1), Y(0)]], C.ghost, 1.5, { dash: [5, 4] });
      }

      function coeff(k) {
        if (k % 2 === 0) return 0;
        var sign = ((k - 1) / 2) % 2 === 0 ? 1 : -1;
        return sign * 8 / (k * k * Math.PI * Math.PI);
      }

      /* 前 3 个奇模态（n=1,3,5） */
      if (s.showModes) {
        var oddList = [
          { k: 1, col: C.curve2 },
          { k: 3, col: C.hi },
          { k: 5, col: '#6D4C9A' }
        ];
        for (var j = 0; j < oddList.length; j++) {
          var m = oddList[j].k;
          if (m > N) continue;
          var ampM = coeff(m) * Math.cos(2 * Math.PI * m * T);
          var mp = [];
          for (var i = 0; i <= 200; i++) {
            var xv = i / 200;
            mp.push([X(xv), Y(ampM * Math.sin(m * Math.PI * xv))]);
          }
          stroke(ctx, mp, oddList[j].col, 1.3, { alpha: 0.65 });
        }
      }

      /* 合成后的弦 */
      var sumPts = [];
      for (var i2 = 0; i2 <= 280; i2++) {
        var xx = i2 / 280;
        var val = 0;
        for (var k = 1; k <= N; k += 2) {
          val += coeff(k) * Math.cos(2 * Math.PI * k * T) * Math.sin(k * Math.PI * xx);
        }
        sumPts.push([X(xx), Y(val)]);
      }
      stroke(ctx, sumPts, C.curve, 2.7, { glow: C.curve, blur: 7 });
      dot(ctx, X(0), yc, 4, C.hi);
      dot(ctx, X(1), yc, 4, C.hi);

      text(ctx, '青线：前 ' + N + ' 项合成的弦 u(x,t)   |   细线：n = 1, 3, 5 各自振荡', x0, 15, C.dim, 11.5);
      text(ctx, '偶模态全为零 (a₂=a₄=0)', x1, 15, C.muted, 11, 'right');
      text(ctx, 't/T₁ = ' + fmt(T, 2) + '（模态 n 以 n 倍速度振荡）', x0, H - 30, C.text, 11.5);
      text(ctx, N >= 5
        ? '多个驻波叠加后，弦顶削平并向外跑出折角——与第 3 章行波等价'
        : '把 N 调大到 9 以上，看驻波如何拼出平顶折角',
      x0, H - 12, C.faint, 11);
    }
  };

  /* ---------------- f3：热传导高频衰减与绝热平衡 ---------------- */
  var M_MAX = 14;
  var phiSin = null, phiCos = null;
  function initTemp(x) {
    return 0.85 * Math.exp(-32 * (x - 0.30) * (x - 0.30))
         + 0.35 * Math.exp(-140 * (x - 0.72) * (x - 0.72))
         + 0.12 * Math.sin(7 * Math.PI * x) * Math.sin(Math.PI * x);
  }
  function ensureHeatCoeffs() {
    if (phiSin) return;
    phiSin = new Array(M_MAX + 1);
    phiCos = new Array(M_MAX + 1);
    var Q = 400, i, n;
    for (n = 0; n <= M_MAX; n++) {
      var sSum = 0, cSum = 0;
      for (i = 0; i < Q; i++) {
        var x = (i + 0.5) / Q;
        var fx = initTemp(x);
        if (n >= 1) sSum += fx * Math.sin(n * Math.PI * x);
        cSum += fx * Math.cos(n * Math.PI * x);
      }
      phiSin[n] = n === 0 ? 0 : (2 * sSum / Q);
      phiCos[n] = n === 0 ? (cSum / Q) : (2 * cSum / Q);
    }
  }

  var f3 = {
    hRatio: 0.58,
    time: true,
    init: function () { return { bc: 0, t: 0 }; },
    btns: [{
      k: 'bc', items: [
        { label: '两端恒温 0°C (Dirichlet)', v: 0 },
        { label: '两端绝热 (Neumann)', v: 1 }
      ]
    }],
    ctrl: [{ k: 't', min: 0, max: 1, step: 0.004, label: '时间演化 t' }],
    draw: function (ctx, W, H, s) {
      ensureHeatCoeffs();
      var bc = Math.round(s.bc);
      var tau = 0.28 * s.t * s.t; /* 前半段细看高频尖刺融化，后半段看趋于稳态 */

      var pad = 48, x0 = pad, x1 = Math.round(W * 0.63);
      var y0 = 34, y1 = H - 60;
      var X = function (v) { return x0 + v * (x1 - x0); };
      var Y = function (u) { return y1 - (u / 1.1) * (y1 - y0); };

      hgrid(ctx, x0, x1, y0, y1, 4, 0.25);
      stroke(ctx, [[x0, y1], [x1, y1]], C.axis, 1);
      stroke(ctx, [[x0, y0], [x0, y1]], C.axis, 1);
      text(ctx, '0', x0, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'l', x1, y1 + 14, C.faint, 10.5, 'center');
      text(ctx, 'x', x1 + 10, y1 - 2, C.dim, 11.5);
      text(ctx, '0°C', x0 - 6, y1, C.faint, 10, 'right');

      /* 初始曲线（虚线） */
      var p0 = [], pts = [], i, n;
      for (i = 0; i <= 220; i++) {
        var xv = i / 220;
        p0.push([X(xv), Y(initTemp(xv))]);
        var u = bc === 1 ? phiCos[0] : 0;
        for (n = 1; n <= M_MAX; n++) {
          var decay = Math.exp(-n * n * Math.PI * Math.PI * tau);
          if (bc === 0) u += phiSin[n] * decay * Math.sin(n * Math.PI * xv);
          else u += phiCos[n] * decay * Math.cos(n * Math.PI * xv);
        }
        pts.push([X(xv), Y(u)]);
      }
      stroke(ctx, p0, C.ghost, 1.4, { dash: [4, 4] });

      /* 绝热模式画平均温度线 c_0 */
      if (bc === 1) {
        var yAvg = Y(phiCos[0]);
        stroke(ctx, [[x0, yAvg], [x1, yAvg]], C.hi, 1.4, { dash: [6, 4], alpha: 0.85 });
        text(ctx, '稳态平衡温度 c₀ = ' + fmt(phiCos[0], 2), x1 - 4, yAvg - 12, C.hi, 10.5, 'right');
      }

      stroke(ctx, pts, C.curve, 2.7, { glow: C.curve, blur: 7 });
      if (bc === 0) {
        dot(ctx, X(0), Y(0), 4, C.hi);
        dot(ctx, X(1), Y(0), 4, C.hi);
      } else {
        dot(ctx, X(0), pts[0][1], 4, C.curve2);
        dot(ctx, X(1), pts[pts.length - 1][1], 4, C.curve2);
      }

      text(ctx, '虚线：初始温度 φ(x)   |   青线：t 时刻的温度 u(x,t)', x0, 16, C.dim, 11.5);

      /* 右侧：前 7 阶模态残留幅度 */
      var sx0 = Math.round(W * 0.70), sx1 = W - 26;
      stroke(ctx, [[sx0, y1], [sx1, y1]], C.axis, 1);
      text(ctx, '各模态当前振幅 |cₙ|e^(-λₙa²t)', sx0, 16, C.dim, 11);
      var barCount = 7;
      var slot = (sx1 - sx0) / barCount;
      var scale = 0.65;
      for (n = 0; n < barCount; n++) {
        var cRaw = bc === 0 ? Math.abs(phiSin[n]) : Math.abs(phiCos[n]);
        var dec = Math.exp(-n * n * Math.PI * Math.PI * tau);
        var val = (bc === 0 && n === 0) ? 0 : (cRaw * dec);
        var bh = clamp(val / scale, 0, 1) * (y1 - y0 - 14);
        var bx = sx0 + n * slot + slot * 0.16;
        var bw = Math.max(6, slot * 0.68);
        if (bh > 1) {
          ctx.save();
          ctx.fillStyle = n === 0 ? C.hi : (n <= 2 ? C.curve : C.curve2);
          ctx.globalAlpha = 0.85;
          ctx.fillRect(bx, y1 - bh, bw, bh);
          ctx.restore();
        }
        text(ctx, 'n=' + n, bx + bw / 2, y1 + 13, n === 0 && bc === 0 ? C.ghost : C.dim, 9.5, 'center');
      }

      text(ctx, '演化因子 τ = a²t/l² = ' + fmt(tau, 3), x0, H - 22, C.text, 11.5);
      text(ctx, bc === 0
        ? '高频模态按 n² 倍速先衰减，最后全部降温到 0°C'
        : 'λ₀ = 0 对应常数模态永不衰减，热量无处逃逸，最终停在平均温度 c₀',
      x0, H - 6, bc === 1 ? C.hi : C.muted, 11);
    }
  };

  /* ---------------- f4：矩形域拉普拉斯方程 ---------------- */
  var f4 = {
    hRatio: 0.58,
    init: function () { return { mode: 0, n: 2, ratio: 1.0 }; },
    btns: [{
      k: 'mode', items: [
        { label: '单模态 sin(nπx/a)', v: 0 },
        { label: '顶边局部加热（方波）', v: 1 }
      ]
    }],
    ctrl: [
      { k: 'n', min: 1, max: 6, step: 1, label: '边界波数 n' },
      { k: 'ratio', min: 0.6, max: 1.8, step: 0.05, label: '高宽比 b/a' }
    ],
    draw: function (ctx, W, H, s) {
      var mode = Math.round(s.mode);
      var n = Math.round(s.n);
      var r = s.ratio;

      /* 左侧矩形区域 */
      var boxW = Math.round(W * 0.44);
      var boxH = Math.round(clamp(boxW * r, 100, H - 96));
      var x0 = 54, x1 = x0 + Math.round(boxH / r);
      var y1 = H - 56, y0 = y1 - boxH;

      var nx = 54, ny = 42;
      var cw = (x1 - x0) / nx, ch = (y1 - y0) / ny;

      function evalLap(xv, yv) {
        if (mode === 0) {
          return Math.sin(n * Math.PI * xv) * Math.sinh(n * Math.PI * yv) / Math.sinh(n * Math.PI * r);
        }
        var sum = 0;
        for (var k = 1; k <= 19; k += 2) {
          var ck = (2 / (k * Math.PI)) * (Math.cos(k * Math.PI * 0.25) - Math.cos(k * Math.PI * 0.75));
          sum += ck * Math.sin(k * Math.PI * xv) * Math.sinh(k * Math.PI * yv) / Math.sinh(k * Math.PI * r);
        }
        return sum;
      }

      function colorOf(val) {
        if (val >= 0) return heat(clamp(val, 0, 1));
        var t = clamp(-val, 0, 1);
        return t < 0.5 ? mix([246, 243, 236], [224, 158, 66], t / 0.5)
          : mix([224, 158, 66], [168, 84, 14], (t - 0.5) / 0.5);
      }

      for (var ix = 0; ix < nx; ix++) {
        var xv = (ix + 0.5) / nx;
        for (var iy = 0; iy < ny; iy++) {
          var yv = r * (iy + 0.5) / ny;
          ctx.fillStyle = colorOf(evalLap(xv, yv));
          ctx.fillRect(x0 + ix * cw, y1 - (iy + 1) * ch, cw + 0.6, ch + 0.6);
        }
      }

      stroke(ctx, [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], C.axis, 1.4);
      text(ctx, 'u=0', x0 - 6, (y0 + y1) / 2, C.dim, 10, 'right');
      text(ctx, 'u=0', x1 + 6, (y0 + y1) / 2, C.dim, 10, 'left');
      text(ctx, 'u=0 (y=0)', (x0 + x1) / 2, y1 + 14, C.dim, 10.5, 'center');
      text(ctx, mode === 0 ? ('u(x,b) = sin(' + n + 'πx/a)') : 'u(x,b) = 局部热块',
        (x0 + x1) / 2, y0 - 12, C.hi, 11, 'center');

      /* 右侧：纵向衰减曲线 Y_n(y) = sinh(nπy/a) / sinh(nπb/a) */
      var px0 = Math.round(W * 0.63), px1 = W - 36;
      var py0 = y0, py1 = y1;
      stroke(ctx, [[px0, py1], [px1, py1]], C.axis, 1);
      stroke(ctx, [[px0, py0], [px0, py1]], C.axis, 1);
      text(ctx, '纵向包络 Y(y) 随高度变化', px0, py0 - 12, C.dim, 11.5);
      text(ctx, 'y=0', px0 - 6, py1, C.faint, 10, 'right');
      text(ctx, 'y=b', px0 - 6, py0, C.faint, 10, 'right');
      text(ctx, '1', px1, py1 + 14, C.faint, 10, 'center');
      text(ctx, '0', px0, py1 + 14, C.faint, 10, 'center');

      var refPts = [], curPts = [], kEff = mode === 0 ? n : 3;
      for (var j = 0; j <= 120; j++) {
        var yy = r * j / 120;
        var yScreen = py1 - (j / 120) * (py1 - py0);
        var v1 = Math.sinh(Math.PI * yy) / Math.sinh(Math.PI * r);
        var vk = Math.sinh(kEff * Math.PI * yy) / Math.sinh(kEff * Math.PI * r);
        refPts.push([px0 + v1 * (px1 - px0), yScreen]);
        curPts.push([px0 + vk * (px1 - px0), yScreen]);
      }
      stroke(ctx, refPts, C.ghost, 1.5, { dash: [4, 4] });
      stroke(ctx, curPts, C.curve, 2.5, { glow: C.curve, blur: 6 });

      text(ctx, '虚线：n = 1 衰减包络', px1 - 4, py1 - 36, C.muted, 10.5, 'right');
      text(ctx, '青线：n = ' + kEff + ' 双曲正弦剖面', px1 - 4, py1 - 18, C.curve, 10.5, 'right');

      var midVal = Math.sinh(kEff * Math.PI * 0.5 * r) / Math.sinh(kEff * Math.PI * r);
      text(ctx, '矩形中点高度处的衰减比例 = ' + fmt(midVal, 3) + '（青=正、黄=负）',
        x0, H - 14, C.text, 11.5);
    }
  };

  window.MPDE.fig('f1', f1);
  window.MPDE.fig('f2', f2);
  window.MPDE.fig('f3', f3);
  window.MPDE.fig('f4', f4);
})();
