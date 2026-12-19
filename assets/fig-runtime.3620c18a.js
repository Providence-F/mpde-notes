/* 数学绘图扩展：坐标轴刻度、积分区域、箭头、图例、公式的 Unicode 近似。
 *
 * 独立文件，不依赖 fig-runtime.js：挂在 window.MPDE.u 上，
 * 1.1 的老写法（自带运行时）也能直接用这些函数。
 *
 * 为什么要它：画布上只能 fillText，公式拿不到 MathJax 的 SVG，
 * 所以画布里的公式只能是"近似"。这里把常用的一批 LaTeX 记号
 * 映射成 Unicode，让图上的标注能读；精确的公式仍然交给正文的 MathJax。
 * 职责分工：图负责几何，公式负责精确。
 */
(function () {
  'use strict';

  var MPDE = window.MPDE = window.MPDE || {};
  var U = MPDE.u = MPDE.u || {};

  /* 没有公共运行时时的兜底调色板 */
  var C = MPDE.C || {
    grid: 'rgba(30,36,43,.065)', grid2: 'rgba(30,36,43,.11)',
    axis: '#94A0AE', curve: '#1B5E8A', curve2: '#2B7A4B', warn: '#C83E37',
    hi: '#B87308', ghost: '#B8C0C9', text: '#1E242B', dim: '#5B6673', muted: '#67727E', faint: '#8A94A0'
  };

  function fmt(v, d) {
    if (Math.abs(v) < 1e-9) v = 0;
    return v.toFixed(d === undefined ? 2 : d);
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* 本文件自带最基础的描线与写字，不依赖公共运行时，
     这样 1.1 的老写法（没有 MPDE.u）也能用这些函数。 */
  function stroke(ctx, pts, color, wd, opt) {
    if (!pts || pts.length < 2) return;
    opt = opt || {};
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = wd;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (opt.dash) ctx.setLineDash(opt.dash);
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
    ctx.restore();
  }

  function text(ctx, str, x, y, color, size, align) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = (size || 12.5) + 'px "Noto Sans SC","PingFang SC","Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  /* ---------------------------------------------------------------- mathtext */

  /* Unicode 上下标覆盖有限，只映射常用的；映射不到的保留原字符。 */
  var SUB = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ',
    m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ',
    u: 'ᵤ', v: 'ᵥ', x: 'ₓ', y: 'ᵧ'
  };
  var SUP = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', k: 'ᵏ', n: 'ⁿ', x: 'ˣ', y: 'ʸ',
    i: 'ⁱ', j: 'ʲ', t: 'ᵗ', T: 'ᵀ', p: 'ᵖ'
  };
  var SYM = {
    partial: '∂', nabla: '∇', Delta: 'Δ', int: '∫',
    oint: '∮', sum: '∑', prod: '∏', sqrt: '√', infty: '∞',
    approx: '≈', neq: '≠', leq: '≤', geq: '≥', ll: '≪', gg: '≫',
    pm: '±', mp: '∓', to: '→', rightarrow: '→', leftarrow: '←',
    cdot: '·', times: '×', div: '÷', ast: '∗', star: '⋆',
    in: '∈', subset: '⊂', cup: '∪', cap: '∩', forall: '∀',
    exists: '∃', ldots: '…', cdots: '…', dots: '…', circ: '∘',
    parallel: '∥', perp: '⊥', angle: '∠', deg: '°',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ',
    mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
    tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ',
    Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
    sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec',
    csc: 'csc', exp: 'exp', ln: 'ln', log: 'log', lim: 'lim',
    max: 'max', min: 'min', det: 'det'
  };

  function scriptOf(ch, table) {
    return table[ch] || ch;
  }

  /* 把一个 LaTeX 片段转成 Unicode 近似。 */
  function mathtext(s) {
    if (s === undefined || s === null) return '';
    var t = String(s);

    /* \frac{a}{b} → a/b */
    t = t.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (_, a, b) {
      return a + '/' + b;
    });
    /* \text{...} / \mathrm{...} → 内容 */
    t = t.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\s*\{([^{}]*)\}/g, '$1');
    /* 上下标 */
    t = t.replace(/_\{([^{}]*)\}/g, function (_, body) {
      var o = '';
      for (var i = 0; i < body.length; i++) o += scriptOf(body[i], SUB);
      return o;
    });
    t = t.replace(/\^\{([^{}]*)\}/g, function (_, body) {
      var o = '';
      for (var i = 0; i < body.length; i++) o += scriptOf(body[i], SUP);
      return o;
    });
    /* 单字符上下标 */
    t = t.replace(/_([A-Za-z0-9])/g, function (_, ch) { return scriptOf(ch, SUB); });
    t = t.replace(/\^([A-Za-z0-9+\-])/g, function (_, ch) { return scriptOf(ch, SUP); });
    /* 反斜杠命令 */
    t = t.replace(/\\([A-Za-z]+)/g, function (_, name) {
      return SYM[name] !== undefined ? SYM[name] : name;
    });
    /* 剩下的排版命令直接去掉 */
    t = t.replace(/\\[,;:!]/g, ' ');
    t = t.replace(/\\(quad|qquad)/g, '  ');
    t = t.replace(/\\\\/g, ' ');
    return t;
  }

  /* ------------------------------------------------------------------ 公式排版 */

  /* Unicode 的上标字符只覆盖拉丁字母和数字，τ、f 这类排不出来。
     所以这里做真正的分段排版：把 LaTeX 片段切成「基线 / 下标 / 上标」三档，
     上下标用小一号的字，并向上或向下偏移若干像素。 */

  /* 把 LaTeX 片段切成若干段：{t: 文字, k: 'b'|'sub'|'sup'} */
  function parseMath(s) {
    var out = [], i = 0, buf = '';
    function flush() {
      if (buf) { out.push({ t: buf, k: 'b' }); buf = ''; }
    }
    while (i < s.length) {
      var c = s[i];
      if (c === '_' || c === '^') {
        flush();
        var k = c === '_' ? 'sub' : 'sup';
        var body = '';
        if (s[i + 1] === '{') {
          var depth = 1, j = i + 2;
          while (j < s.length && depth > 0) {
            if (s[j] === '{') depth++;
            else if (s[j] === '}') depth--;
            j++;
          }
          body = s.slice(i + 2, j - 1);
          i = j;
        } else {
          body = s[i + 1] || '';
          i += 2;
        }
        out.push({ t: body, k: k });
      } else {
        buf += c;
        i++;
      }
    }
    flush();
    return out;
  }

  /* 把 LaTeX 命令换成 Unicode（不动上下标，那部分由 parseMath 处理） */
  function latexCommands(s) {
    var t = String(s);
    /* \frac{a}{b} → a/b */
    t = t.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (_, a, b) {
      return a + '/' + b;
    });
    t = t.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\s*\{([^{}]*)\}/g, '$1');
    t = t.replace(/\\([A-Za-z]+)/g, function (_, name) {
      return SYM[name] !== undefined ? SYM[name] : name;
    });
    t = t.replace(/\\[,;:!]/g, ' ');
    t = t.replace(/\\(quad|qquad)/g, '  ');
    t = t.replace(/\\\\/g, ' ');
    return t;
  }

  /* mtext(ctx, latex, x, y, o)
   * o = { color, size, align, sub, sup }
   *   align: 'left' | 'center' | 'right'，以 x 为基准
   *   sub/sup: 上下标相对基线的偏移（像素），默认按字号自动
   * 返回整段文字的宽度。 */
  function mtext(ctx, latex, x, y, o) {
    o = o || {};
    var size = o.size || 13;
    var segs = parseMath(latexCommands(String(latex)));
    var subOff = o.sub === undefined ? size * 0.30 : o.sub;
    var supOff = o.sup === undefined ? -size * 0.42 : o.sup;
    var subSize = size * 0.72, supSize = size * 0.72;

    /* 先量总宽 */
    var widths = [], total = 0;
    for (var i = 0; i < segs.length; i++) {
      var sz = segs[i].k === 'b' ? size : (segs[i].k === 'sub' ? subSize : supSize);
      ctx.save();
      ctx.font = sz + 'px Inter,"Segoe UI","Microsoft YaHei",sans-serif';
      var w = ctx.measureText(segs[i].t).width;
      ctx.restore();
      widths.push(w);
      total += w;
    }
    var cx = x;
    if (o.align === 'center') cx = x - total / 2;
    else if (o.align === 'right') cx = x - total;

    for (var j = 0; j < segs.length; j++) {
      var sg = segs[j];
      var ss = sg.k === 'b' ? size : (sg.k === 'sub' ? subSize : supSize);
      var off = sg.k === 'sub' ? subOff : (sg.k === 'sup' ? supOff : 0);
      ctx.save();
      ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
      ctx.fillStyle = o.color || C.text;
      ctx.font = ss + 'px Inter,"Segoe UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(sg.t, cx, y + off);
      ctx.restore();
      cx += widths[j];
    }
    return total;
  }

  /* ------------------------------------------------------------------ 坐标轴 */

  /* axes(ctx, o)
   * o = {
   *   x0, x1, y0, y1 : 绘图区的像素范围
   *   fx(v), fy(v)   : 数据值 → 像素（不给则按 o.dx0..o.dx1 线性映射）
   *   xt, yt         : [{v, label}] 刻度
   *   xl, yl         : 轴名
   *   grid           : 是否在刻度处画极淡的网格
   * }
   */
  function axes(ctx, o) {
    var x0 = o.x0, x1 = o.x1, y0 = o.y0, y1 = o.y1;
    var fx = o.fx || function (v) {
      return x0 + (v - o.dx0) / (o.dx1 - o.dx0) * (x1 - x0);
    };
    var fy = o.fy || function (v) {
      return y1 - (v - o.dy0) / (o.dy1 - o.dy0) * (y1 - y0);
    };
    var col = o.color || C.axis;
    var lab = o.labelColor || C.faint;

    /* 轴线 */
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y1); ctx.lineTo(x1, y1);
    ctx.moveTo(x0, y0); ctx.lineTo(x0, y1);
    ctx.stroke();
    ctx.restore();

    function tick(list, map, horizontal) {
      (list || []).forEach(function (t) {
        var p = map(t.v);
        ctx.save();
        ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
        ctx.beginPath();
        if (horizontal) { ctx.moveTo(p, y0); ctx.lineTo(p, y1); }
        else { ctx.moveTo(x0, p); ctx.lineTo(x1, p); }
        ctx.stroke();
        ctx.restore();
        var label = t.label !== undefined ? t.label : fmt(t.v, t.d !== undefined ? t.d : 2);
        text(ctx, label, horizontal ? p : x0 - 10, horizontal ? y1 + 14 : p,
          lab, t.size || 10.5, horizontal ? 'center' : 'right');
      });
    }
    tick(o.xt, fx, true);
    tick(o.yt, fy, false);

    if (o.xl) text(ctx, o.xl, x1 + 10, y1 - 2, C.dim, 12);
    /* 轴名放在上端刻度数字的上方，免得压住最上面那个刻度 */
    if (o.yl) text(ctx, o.yl, x0 - 8, y0 - 16, C.dim, 12);
  }

  /* 竖网格：现在只有 hgrid */
  function vgrid(ctx, x0, x1, y0, y1, cols, alpha) {
    for (var i = 0; i <= cols; i++) {
      var x = x0 + (x1 - x0) * i / cols;
      stroke(ctx, [[x, y0], [x, y1]], C.grid, 1, { alpha: alpha === undefined ? 1 : alpha });
    }
  }

  /* 积分区域：把折线到基线之间填上 */
  function area(ctx, pts, baseY, color, alpha) {
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 0.18 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], baseY);
    for (var i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[pts.length - 1][0], baseY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* 箭头 */
  function arrow(ctx, ax, ay, bx, by, col, wd, head) {
    wd = wd || 2;
    head = head || 8;
    stroke(ctx, [[ax, ay], [bx, by]], col, wd);
    var dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    if (L < head + 2) return;
    dx /= L; dy /= L;
    var px = -dy * head * 0.55, py = dx * head * 0.55;
    stroke(ctx, [[bx - dx * head + px, by - dy * head + py], [bx, by],
      [bx - dx * head - px, by - dy * head - py]], col, wd);
  }

  /* 图例：items = [[标签, 颜色], ...] */
  function legend(ctx, x, y, items, o) {
    o = o || {};
    var size = o.size || 12;
    var gap = o.gap || 20;
    var lx = x;
    items.forEach(function (it) {
      stroke(ctx, [[lx, y], [lx + 16, y]], it[1], o.wd || 2.6);
      text(ctx, it[0], lx + 22, y, it[1], size);
      ctx.save();
      ctx.font = size + 'px Inter,"Segoe UI","Microsoft YaHei",sans-serif';
      lx += 22 + ctx.measureText(it[0]).width + gap;
      ctx.restore();
    });
    return lx - x;
  }

  U.axes = axes;
  U.vgrid = vgrid;
  U.area = area;
  U.arrow = arrow;
  U.legend = legend;
  U.mathtext = mathtext;
  U.mtext = mtext;
  MPDE.mt = mathtext;
})();

/* Shared figure runtime (core) — prepended with 工具/fig-math.js at build time.
   Pure Canvas 2D, no dependencies.  Improvements over the legacy runtime:
   - a single animation loop that sleeps when all figures are idle;
   - on-demand mounting (app.js loads this file + a lecture's figs.js only when
     the first lab of that lecture approaches the viewport);
   - reset / focus-mode (expand) controls, pointer-event dragging, numeric
     readouts, reduced-motion support, and no swallowed draw errors. */
(function () {
  'use strict';
  var M = window.MPDE = window.MPDE || {};
  var C = M.C = {
    grid: 'rgba(27,36,48,.065)', grid2: 'rgba(27,36,48,.11)',
    axis: '#8E9AA8', curve: '#175C7E', curve2: '#2C7657', warn: '#B4533D',
    hi: '#A96A16', ghost: '#B5BDC7', text: '#1B2430', dim: '#5B6673',
    muted: '#6B7684', faint: '#8A94A0'
  };
  var U = M.u = M.u || {};

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function mix(c1, c2, t) {
    return 'rgb(' + Math.round(lerp(c1[0], c2[0], t)) + ',' +
      Math.round(lerp(c1[1], c2[1], t)) + ',' + Math.round(lerp(c1[2], c2[2], t)) + ')';
  }
  function heat(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? mix([246, 243, 236], [112, 174, 210], t / 0.5)
      : mix([112, 174, 210], [22, 76, 118], (t - 0.5) / 0.5);
  }
  function fmt(v, d) {
    if (Math.abs(v) < 1e-9) v = 0;
    return v.toFixed(d === undefined ? 2 : d);
  }
  function stroke(ctx, pts, color, wd, opt) {
    if (!pts || pts.length < 2) return;
    opt = opt || {};
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = wd; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (opt.dash) ctx.setLineDash(opt.dash);
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke(); ctx.restore();
  }
  function dot(ctx, x, y, r, color) {
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = color; ctx.fill(); ctx.restore();
  }
  function text(ctx, str, x, y, color, size, align, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.font = (size || 12.5) + 'px "PingFang SC","Microsoft YaHei","Noto Sans SC","Segoe UI",sans-serif';
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y); ctx.restore();
  }
  function grow(ctx, pts, prog, color, wd, opt) {
    if (prog <= 0 || !pts.length) return;
    var n = Math.max(2, Math.round(pts.length * clamp(prog, 0, 1)));
    stroke(ctx, pts.slice(0, n), color, wd, opt);
  }
  function hgrid(ctx, x0, x1, y0, y1, rows, alpha) {
    for (var i = 0; i <= rows; i++) {
      var y = y0 + (y1 - y0) * i / rows;
      stroke(ctx, [[x0, y], [x1, y]], C.grid, 1, { alpha: alpha === undefined ? 1 : alpha });
    }
  }
  U.clamp = clamp; U.lerp = lerp; U.easeOut = easeOut; U.mix = mix; U.heat = heat;
  U.fmt = fmt; U.stroke = stroke; U.dot = dot; U.text = text; U.grow = grow; U.hgrid = hgrid;

  var REG = {};
  var insts = [];
  var raf = 0, lastFrame = 0;
  var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var scrim = null;

  M.fig = function (id, def) { REG[id] = def; };

  function wake() {
    if (!raf) {
      lastFrame = performance.now();
      raf = requestAnimationFrame(loop);
    }
  }

  function stepString(c, v) {
    var st = Math.abs(Number(c.step) || 0.01);
    var dec = st >= 1 ? 0 : (st >= 0.1 ? 1 : (st >= 0.01 ? 2 : 3));
    return Number(v).toFixed(dec);
  }

  function loop(now) {
    raf = 0;
    var dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    var again = false;
    for (var i = 0; i < insts.length; i++) {
      var inst = insts[i], def = inst.def, tgt = inst.target, cur = inst.cur, moving = false;
      if (inst.seen && inst.ap < 1 && !inst.reduced) {
        inst.ap = clamp((now - inst.apStart) / 900, 0, 1);
        moving = true;
        if (inst.ap < 1) again = true;
      }
      if (inst.playing) {
        var span = (inst.tMax - inst.tMin) || 1;
        tgt.t += dt * 0.085 * span;
        while (tgt.t > inst.tMax) tgt.t -= span;
        cur.t = tgt.t;
        if (inst.timeInput) inst.timeInput.value = tgt.t;
        if (inst.timeOut) inst.timeOut.textContent = stepString(inst.inputs.t.c, tgt.t);
        moving = true; again = true;
      }
      for (var k in tgt) {
        if (k === 't') continue;
        var d = tgt[k] - cur[k];
        if (Math.abs(d) > 1e-4) {
          cur[k] += d * Math.min(1, dt * 11);
          moving = true; again = true;
        } else {
          cur[k] = tgt[k];
        }
      }
      if (moving || inst.dirty) {
        inst.ctx.clearRect(0, 0, inst.W, inst.H);
        try {
          def.draw(inst.ctx, inst.W, inst.H, cur, inst.ap);
        } catch (e) {
          if (!inst.errored) {
            inst.errored = true;
            console.error('[mpde figure ' + inst.figId + '] draw failed:', e);
          }
        }
        inst.dirty = false;
      }
      if (inst.playing || (inst.seen && inst.ap < 1 && !inst.reduced)) again = true;
    }
    if (again) wake();
  }

  function syncPlay(inst) {
    if (!inst.playBtn) return;
    inst.playBtn.classList.toggle('is-playing', inst.playing);
    var tx = inst.playBtn.querySelector('.play-tx');
    if (tx) tx.textContent = inst.playing ? '暂停' : '播放';
    inst.playBtn.setAttribute('aria-label', inst.playing ? '暂停动画' : '播放动画');
  }

  function syncGroups(inst) {
    for (var k in inst.groups) {
      var g = inst.groups[k];
      Array.prototype.forEach.call(g.wrap.querySelectorAll('button'), function (b) {
        b.classList.toggle('on', String(b.getAttribute('data-v')) === String(inst.target[g.grp.k]));
      });
    }
  }

  function resetInst(inst) {
    var def = inst.def, init = def.init();
    inst.playing = false; syncPlay(inst);
    for (var k in init) { inst.target[k] = init[k]; inst.cur[k] = init[k]; }
    for (var ck in inst.inputs) {
      var it = inst.inputs[ck];
      it.inp.value = init[ck];
      it.out.textContent = stepString(it.c, init[ck]);
    }
    for (var i = 0; i < inst.checks.length; i++) {
      var chk = inst.checks[i];
      chk.inp.checked = !!init[chk.k];
    }
    syncGroups(inst);
    if (!inst.seen) { inst.seen = true; inst.ap = 1; }
    inst.dirty = true; wake();
  }

  function expandedInst() {
    for (var i = 0; i < insts.length; i++) {
      if (insts[i].el.classList.contains('is-expanded')) return insts[i];
    }
    return null;
  }

  function ensureScrim() {
    if (scrim) return;
    scrim = document.createElement('div');
    scrim.className = 'lab-scrim';
    scrim.setAttribute('aria-hidden', 'true');
    scrim.addEventListener('click', function () { collapseAll(); });
    document.body.appendChild(scrim);
  }

  function collapseInst(inst, updateClass) {
    inst.el.classList.remove('is-expanded');
    if (inst.expandBtn) inst.expandBtn.setAttribute('aria-label', '放大交互图');
    if (updateClass !== false) {
      if (!expandedInst()) {
        document.documentElement.classList.remove('lab-open');
        if (scrim) scrim.classList.remove('on');
      }
      requestAnimationFrame(function () { inst.size(true); wake(); });
    }
  }

  function collapseAll() {
    var cur = expandedInst();
    if (cur) collapseInst(cur, true);
  }

  function expandInst(inst) {
    ensureScrim();
    var prev = expandedInst();
    if (prev && prev !== inst) collapseInst(prev, false);
    inst.el.classList.add('is-expanded');
    if (inst.expandBtn) inst.expandBtn.setAttribute('aria-label', '退出放大');
    document.documentElement.classList.add('lab-open');
    scrim.classList.add('on');
    inst.seen = true;
    requestAnimationFrame(function () { inst.size(true); wake(); });
  }

  function setup(el) {
    if (el.__mpdeMounted) return;
    var figId = el.getAttribute('data-fig');
    var def = REG[figId];
    if (!def) return;
    var stage = el.querySelector('.lab-stage');
    var cv = el.querySelector('canvas');
    var box = el.querySelector('.fig-c');
    if (!stage || !cv || !box) return;
    var ctx = cv.getContext('2d');
    var init = def.init ? def.init() : {};
    var target = {}, cur = {};
    for (var k in init) { target[k] = init[k]; cur[k] = init[k]; }

    var inst = {
      el: el, stage: stage, def: def, figId: figId, cv: cv, ctx: ctx, box: box,
      target: target, cur: cur, W: 0, H: 0, playing: false, ap: 0, apStart: 0,
      seen: false, dirty: true, timeInput: null, timeOut: null, playBtn: null,
      inputs: {}, checks: [], groups: {}, reduced: !!motionQuery.matches,
      errored: false, expandBtn: el.querySelector('[data-lab-expand]'),
      size: null, tMin: 0, tMax: 1
    };

    inst.size = function (force) {
      var expanded = el.classList.contains('is-expanded');
      var w = stage.clientWidth || Math.max(280, el.clientWidth - 52);
      var h = Math.min(Math.round(w * (def.hRatio || 0.72)), expanded ? Math.min(720, window.innerHeight * 0.62) : 580);
      if (!force && w === inst.W && h === inst.H) return;
      inst.W = w; inst.H = h;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      inst.dirty = true;
      el.classList.add('is-ready');
      el.classList.remove('is-loading', 'is-error');
      wake();
    };

    /* ---- controls ---- */
    if (def.time) {
      var pb = document.createElement('button');
      pb.type = 'button'; pb.className = 'ctl-play';
      pb.innerHTML = '<span class="play-ic" aria-hidden="true"></span><span class="play-tx">播放</span>';
      pb.addEventListener('click', function () {
        inst.playing = !inst.playing;
        if (inst.playing && inst.cur.t >= inst.tMax - 1e-9) inst.target.t = inst.tMin;
        if (inst.playing) { inst.seen = true; if (inst.ap < 1 && inst.reduced) inst.ap = 1; }
        syncPlay(inst); wake();
      });
      box.appendChild(pb);
      inst.playBtn = pb;
      syncPlay(inst);
    }

    (def.ctrl || []).forEach(function (c) {
      var lab = document.createElement('label');
      lab.className = 'ctl ctl-range';
      var name = document.createElement('span');
      name.className = 'ctl-name'; name.textContent = c.label;
      var inp = document.createElement('input');
      inp.type = 'range'; inp.min = c.min; inp.max = c.max; inp.step = c.step; inp.value = target[c.k];
      inp.setAttribute('aria-label', c.label);
      var out = document.createElement('output');
      out.className = 'ctl-val'; out.textContent = stepString(c, target[c.k]);
      inp.addEventListener('input', function () {
        target[c.k] = parseFloat(inp.value);
        out.textContent = stepString(c, target[c.k]);
        if (def.time && c.k === 't') {
          inst.playing = false; syncPlay(inst); cur.t = target.t;
        }
        inst.dirty = true; wake();
      });
      lab.appendChild(name); lab.appendChild(inp); lab.appendChild(out);
      box.appendChild(lab);
      inst.inputs[c.k] = { inp: inp, out: out, c: c };
      if (c.k === 't') {
        inst.timeInput = inp; inst.timeOut = out;
        inst.tMin = parseFloat(c.min); inst.tMax = parseFloat(c.max);
        if (isNaN(inst.tMin)) inst.tMin = 0;
        if (isNaN(inst.tMax)) inst.tMax = 1;
      }
    });

    (def.toggles || []).forEach(function (t) {
      var lab = document.createElement('label');
      lab.className = 'ctl ctl-check';
      var inp = document.createElement('input');
      inp.type = 'checkbox'; inp.checked = !!target[t[0]];
      inp.addEventListener('change', function () {
        target[t[0]] = inp.checked ? 1 : 0;
        inst.dirty = true; wake();
      });
      var sp = document.createElement('span'); sp.textContent = t[1];
      lab.appendChild(inp); lab.appendChild(sp); box.appendChild(lab);
      inst.checks.push({ k: t[0], inp: inp });
    });

    (def.btns || []).forEach(function (grp) {
      var wrap = document.createElement('span');
      wrap.className = 'ctl-group fig-btns';
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', grp.k);
      (grp.items || []).forEach(function (it) {
        var btn = document.createElement('button');
        btn.type = 'button'; btn.textContent = it.label; btn.setAttribute('data-v', it.v);
        btn.addEventListener('click', function () {
          target[grp.k] = it.v; syncGroups(inst); inst.dirty = true; wake();
        });
        wrap.appendChild(btn);
      });
      box.appendChild(wrap);
      inst.groups[grp.k] = { grp: grp, wrap: wrap };
    });
    syncGroups(inst);

    if (def.drag) {
      var dragging = false;
      var toCanvas = function (ev) {
        var r = cv.getBoundingClientRect();
        return { x: (ev.clientX - r.left) * (inst.W / Math.max(1, r.width)), y: (ev.clientY - r.top) * (inst.H / Math.max(1, r.height)) };
      };
      var dragMove = function (ev) {
        if (!dragging) return;
        var p = toCanvas(ev);
        def.drag(inst.target, p.x, p.y, inst.W, inst.H);
        inst.dirty = true; wake(); ev.preventDefault();
      };
      cv.addEventListener('pointerdown', function (ev) {
        dragging = true;
        try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
        cv.classList.add('is-dragging');
        dragMove(ev);
      });
      cv.addEventListener('pointermove', dragMove);
      var endDrag = function (ev) {
        if (!dragging) return;
        dragging = false; cv.classList.remove('is-dragging');
        try { cv.releasePointerCapture(ev.pointerId); } catch (e) {}
      };
      cv.addEventListener('pointerup', endDrag);
      cv.addEventListener('pointercancel', endDrag);
    }

    var resetBtn = el.querySelector('[data-lab-reset]');
    if (resetBtn) resetBtn.addEventListener('click', function () { resetInst(inst); });
    if (inst.expandBtn) {
      inst.expandBtn.addEventListener('click', function () {
        if (el.classList.contains('is-expanded')) collapseInst(inst, true); else expandInst(inst);
      });
    }

    /* ---- sizing / visibility ---- */
    if (window.ResizeObserver) {
      new ResizeObserver(function () { inst.size(false); }).observe(stage);
    } else {
      window.addEventListener('resize', function () { inst.size(true); });
    }
    inst.size(true);

    if ('IntersectionObserver' in window && !inst.reduced) {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            inst.seen = true; inst.ap = 0; inst.apStart = performance.now();
            io.disconnect(); wake();
            break;
          }
        }
      }, { threshold: 0.16 });
      io.observe(el);
    } else {
      inst.seen = true; inst.ap = 1;
    }

    el.__mpdeMounted = 1;
    insts.push(inst);
    wake();
  }

  M.mount = function (target) {
    var els;
    if (!target) els = document.querySelectorAll('.lab[data-fig]');
    else if (target.nodeType === 1) els = target.matches('.lab[data-fig]') ? [target] : target.querySelectorAll('.lab[data-fig]');
    else if (typeof target === 'string') els = document.querySelectorAll(target);
    else els = target;
    Array.prototype.forEach.call(els, setup);
  };

  if (window.ResizeObserver) {
    var prevW = window.innerWidth;
    window.addEventListener('resize', function () {
      if (window.innerWidth === prevW) return;
      prevW = window.innerWidth;
      var ex = expandedInst();
      if (ex) ex.size(true);
    }, { passive: true });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && expandedInst()) {
      collapseAll();
      e.preventDefault();
    }
  });
})();
