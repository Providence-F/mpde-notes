"""把 Markdown 转成单文件 HTML：公式构建期渲染成 SVG，交互图与提问功能内联。

产物不含任何外部依赖，双击即开。视觉风格参照 3Blue1Brown：深底、青色主色、宽松行距。

用法（必须用 Python 3.12 绝对路径，PATH 上的 python 缺包）：
    python 工具/build.py                 # 转换全部阅读内容（00-/01-/02- 与 README.md）
    python 工具/build.py 01-讲义/ch1/1.1.md
    python 工具/build.py --check         # 只检查产物是否落后于源，不写文件、不开浏览器

构建范围是白名单（CONTENT_DIRS + README.md），不是"全库 *.md"。
docs/ 里的文档是给人读的项目文档，不该被渲染成一页页 900KB 的网页；
以前 rglob 全库会把 docs 也一起构建，属于隐性污染，已在 2026-11-27 治理时收紧。
"""

import hashlib
import html as htmlmod
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor"

# 会被构建成网页的目录。新增内容目录要同时改这里和 docs/README.md 的地图。
CONTENT_DIRS = ("00-预备", "01-讲义", "02-课件整理")
# README.md 会被构建成 README.html，首页页脚链到它。
EXTRA_SOURCES = ("README.md",)
# 产物第一行的生成标记。--check 靠它判断 HTML 是哪个版本的源渲染出来的。
BANNER = "<!-- 由 工具/build.py 生成，勿手改。源：%s sha256:%s -->"
BANNER_RE = re.compile(r"由 工具/build\.py 生成，勿手改。源：(\S+) sha256:([0-9a-f]{12})")

FIG_BLOCK = re.compile(
    r"^:::fig[ \t]+(\w+)[ \t]*\|[ \t]*([^|\n]*?)[ \t]*\|[ \t]*(.+?)[ \t]*$\n^:::[ \t]*$", re.M)
CHECK_BLOCK = re.compile(
    r"^:::check[ \t]+(.+?)[ \t]*\|[ \t]*(.+?)[ \t]*$\n^:::[ \t]*$", re.M)
# 多行块：头一行是标题（可用 | 分出第二段），其余到 ::: 是正文。
# 正文不留在 md 里（marked 遇到 HTML 块中的空行会把块切断），
# 单独存进 payload，浏览器端再交给 marked 渲染。
MULTI_BLOCK = re.compile(
    r"^:::(derive|aside|patch|check|fold)[ \t]+([^\n]*?)[ \t]*\n(.*?)^:::[ \t]*$", re.M | re.S)
# \hl{…} 标出这一步变化的部分，渲染成黄色。允许一层嵌套花括号（\frac{a}{b}）。
HL_PATTERN = re.compile(r"\\hl\{((?:[^{}]|\{[^{}]*\})*)\}")


# 围栏代码块：里面的 $$ 会被公式管线当成真公式，块标记 ::: 也会被当成新块。
# 所以先把它们摘出来，最后再放回去。
FENCE_RE = re.compile(r"(^```[^\n]*\n.*?^```)", re.M | re.S)


def preprocess(md: str):
    """返回 (md, blocks, fences)。blocks 的正文在浏览器端单独渲染。"""
    blocks = []
    fences = []

    def keep_fence(m):
        fences.append(m.group(1))
        return "\n@@FENCE%d@@\n" % (len(fences) - 1)

    md = FENCE_RE.sub(keep_fence, md)

    def fig(m):
        fid, title, cap = m.group(1), m.group(2), m.group(3)
        # 必须写成单行 HTML 块，中间不能有空行，否则 marked 会切断
        return ('<figure class="fig" data-fig="%s"><div class="fig-h">%s</div>'
                '<div class="fig-body"><canvas></canvas></div>'
                '<div class="fig-c"></div><figcaption>%s</figcaption></figure>'
                % (fid, htmlmod.escape(title), htmlmod.escape(cap)))

    def check(m):
        q, a = m.group(1), m.group(2)
        return ('<details class="check"><summary>%s</summary><p>%s</p></details>'
                % (htmlmod.escape(q), htmlmod.escape(a)))

    def multi(m):
        kind, head, body = m.group(1), m.group(2).strip(), m.group(3).strip("\n")
        parts = head.split("|", 1)
        blocks.append({
            "kind": kind,
            "title": parts[0].strip(),
            "goal": parts[1].strip() if len(parts) > 1 else "",
            "body": body,
        })
        # 占位符独占一行，后面留一个空行：marked 把它当 HTML 块，
        # 空行保证块在这里结束，后面的正文照常解析。
        return '\n<div data-blk="%d"></div>\n' % (len(blocks) - 1)

    md = FIG_BLOCK.sub(fig, md)
    md = CHECK_BLOCK.sub(check, md)
    # \hl{…}：这一步变化的部分。必须放在抽取块正文之前，
    # 否则正文里的 \hl 会被漏掉。
    md = HL_PATTERN.sub(lambda m: "{\\color{#F4D345}{" + m.group(1) + "}}", md)
    md = MULTI_BLOCK.sub(multi, md)
    # marked 对「：**中文**」这种紧贴全角标点的加粗会漏判，这里直接换掉
    md = re.sub(r"\*\*(?=\S)(.+?)(?<=\S)\*\*", r"<strong>\1</strong>", md)
    return md, blocks, fences


RUNTIME = """<!doctype html>
<html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>
{theme}
  body {{
    margin:0; background:var(--bg); color:var(--ink);
    font-family:var(--font-ui); font-size:var(--fs-read); line-height:var(--lh-read);
    -webkit-font-smoothing:antialiased; text-rendering:optimizeLegibility;
  }}
  main {{ max-width:46em; margin:0 auto; padding:72px 30px 180px; }}
  h1 {{ font-size:2em; line-height:1.4; margin:0 0 1.2em; font-weight:600; color:var(--ink); letter-spacing:.01em; }}
  h2 {{ font-size:1.4em; margin:3.6em 0 1.1em; font-weight:600; color:var(--ink);
       padding-bottom:.5em; border-bottom:1px solid var(--line); }}
  h3 {{ font-size:1.12em; margin:2.4em 0 .7em; font-weight:600; color:var(--ink-2); }}
  h4 {{ font-size:1em; margin:1.7em 0 .5em; color:var(--muted); }}
  p {{ margin:1.15em 0; }}
  strong {{ color:var(--ink); font-weight:600; }}
  a {{ color:var(--accent); text-decoration:none; }}
  a:hover {{ text-decoration:underline; }}
  blockquote {{
    margin:1.8em 0; padding:.2em 0 .2em 1.2em; border-left:2px solid var(--line-strong);
    color:var(--ink-2);
  }}
  blockquote p {{ margin:.45em 0; }}
  blockquote strong {{ color:var(--ink); }}
  code {{ font-family:var(--font-mono); font-size:.88em;
    background:var(--surface); padding:.14em .4em; border-radius:4px; color:var(--ink-2); }}
  pre {{ background:var(--surface-2); border:1px solid var(--line); padding:16px 18px;
    overflow-x:auto; border-radius:var(--r-md); line-height:1.7; }}
  pre code {{ background:none; padding:0; }}
  table {{ border-collapse:collapse; width:100%; margin:1.8em 0; font-size:.93em; }}
  th,td {{ border:1px solid var(--line); padding:9px 13px; text-align:left; vertical-align:top; }}
  th {{ background:var(--surface); font-weight:600; color:var(--ink-2); }}
  tr:nth-child(even) td {{ background:rgba(255,255,255,.012); }}
  hr {{ border:none; border-top:1px solid var(--line); margin:3em 0; }}
  ul,ol {{ padding-left:1.45em; }}
  li {{ margin:.5em 0; }}
  li::marker {{ color:var(--dim); }}
  mjx-container {{ color:var(--ink) !important; }}
  mjx-container[display="true"] {{ margin:1.4em 0 !important; }}

  /* ---- 思考题：不套盒子，只留一道黄线 ---- */
  details.check {{ margin:2em 0; padding:.1em 0 .1em 1.1em;
    border-left:2px solid var(--warn); }}
  details.check summary {{ cursor:pointer; font-weight:600; color:var(--warn); }}
  details.check summary:hover {{ color:var(--ink); }}
  details.check p {{ margin:.6em 0 0; color:var(--ink-2); }}

  /* ---- 交互图：唯一需要实底的对象 ---- */
  figure.fig {{ margin:2.4em 0; padding:18px 18px 14px; background:var(--surface);
    border:1px solid var(--line); border-radius:var(--r-md); }}
  figure.fig .fig-h {{ font-size:.95em; font-weight:600; color:var(--ink-2); margin-bottom:12px;
    letter-spacing:.02em; }}
  figure.fig canvas {{ display:block; width:100%; border-radius:4px; cursor:default; }}
  figure.fig .fig-c {{ display:flex; flex-wrap:wrap; gap:10px 18px; align-items:center; margin-top:12px; }}
  figure.fig figcaption {{ margin-top:10px; font-size:.85em; line-height:1.75; color:var(--muted);
    border-top:1px solid var(--line); padding-top:10px; }}
  figure.fig label {{ display:flex; align-items:center; gap:7px; font-size:.84em; color:var(--muted); }}
  figure.fig input[type=range] {{ width:130px; accent-color:var(--accent); }}
  figure.fig button {{ background:var(--surface-2); color:var(--ink-2); border:1px solid var(--line-strong);
    border-radius:var(--r-sm); padding:4px 12px; font-size:.84em; cursor:pointer; font-family:inherit; }}
  figure.fig button:hover {{ border-color:var(--accent); color:var(--accent); }}
  figure.fig button.on {{ background:var(--accent-soft); border-color:var(--accent); color:var(--accent); }}
  figure.fig .fig-btns {{ display:inline-flex; gap:6px; align-items:center; }}
  figure.fig .fig-btns button {{ padding:4px 10px; font-size:.82em; }}

  /* ---- 推导：正文里的证明，不是卡片 ---- */
  .derive {{ margin:2.8em 0; padding:0; background:none; border:0; }}
  .derive .d-h {{ display:flex; align-items:baseline; gap:.7em; flex-wrap:wrap;
    padding-bottom:.55em; border-bottom:1px solid var(--line); margin-bottom:1em; }}
  .derive .d-title {{ font-size:1.12em; font-weight:600; color:var(--ink); letter-spacing:.01em; }}
  .derive .d-goal {{ color:var(--muted); font-size:.9em; }}
  .derive .d-plan {{ margin:.2em 0 .55em; color:var(--ink-2); font-size:.94em; line-height:1.8; }}
  .derive .d-plan::before {{ content:"路线："; color:var(--dim); font-size:.9em; }}
  .derive .d-sym {{ margin:.1em 0 .5em; color:var(--muted); font-size:.88em; line-height:1.8; }}
  .derive .d-sym::before {{ content:"符号："; color:var(--dim); }}
  .derive .d-have,.derive .d-want {{ font-size:.93em; color:var(--ink-2); margin:.2em 0; line-height:1.8; }}
  .derive .d-have b,.derive .d-want b {{ color:var(--dim); font-weight:500; font-size:.9em; }}
  .derive .d-row {{ position:relative; margin:1.5em 0 0; padding-left:2.2em; }}
  .derive .d-act {{ color:var(--ink); font-size:1em; font-weight:600; line-height:1.75; }}
  .derive .d-act i {{ position:absolute; left:0; top:.12em; width:1.6em; font-style:normal;
    font-size:.82em; font-weight:500; color:var(--dim); font-variant-numeric:tabular-nums; }}
  .derive .d-math {{ margin:.5em 0 .35em; overflow-x:auto; overflow-y:hidden; }}
  .derive .d-math mjx-container[display="true"] {{ margin:.25em 0 !important; text-align:left !important; }}
  .derive .d-math mjx-container[display="true"] svg {{ max-width:100%; height:auto; }}
  .derive .d-why {{ color:var(--muted); font-size:.9em; line-height:1.85; }}
  .derive .d-note {{ color:var(--muted); font-size:.9em; }}
  /* @op：用到的恒等式／操作；@need：用到的概念。两者都贴在它解释的那一步下面。 */
  .derive .d-op, .derive .d-need {{ margin:.75em 0 .1em; padding:.5em .75em;
    border-radius:0 5px 5px 0; font-size:.92em; line-height:1.85; }}
  .derive .d-op {{ border-left:2px solid var(--accent); background:rgba(88,196,221,.055); color:var(--ink-2); }}
  .derive .d-need {{ border-left:2px solid var(--ok); background:rgba(131,193,103,.06); color:var(--ink-2); }}
  .derive .d-tag {{ display:inline-block; margin-right:.6em; padding:0 .45em; border-radius:4px;
    font-size:.68em; font-weight:600; letter-spacing:.05em; border:1px solid currentColor;
    vertical-align:.14em; white-space:nowrap; }}
  .derive .d-op .d-tag {{ color:var(--accent); }}
  .derive .d-need .d-tag {{ color:var(--ok); }}
  .derive .d-op .d-note, .derive .d-need .d-note {{ margin:.35em 0 0; }}
  .derive .d-guess {{ margin-top:1.8em; padding-left:2.4em; border-left:2px solid var(--warn); }}
  .derive .d-guess .d-act {{ color:var(--warn); font-size:.92em; }}
  .derive .d-guess .d-act i {{ left:.2em; color:var(--warn); }}
  .derive .d-gq {{ margin:.3em 0; color:var(--warn); }}
  .derive .d-ans {{ margin:.4em 0 .1em; }}
  .derive .d-ans summary {{ cursor:pointer; color:var(--warn); font-size:.88em; }}
  .derive .d-ansb {{ color:var(--ink-2); font-size:.9em; margin-top:.3em; }}

  /* ---- 选读 / 折叠：去掉实底，只留一条发丝线 ---- */
  details.aside {{ margin:2em 0; border:0; border-top:1px solid var(--line); background:none; }}
  details.aside summary {{ cursor:pointer; padding:.85em 0 .4em; color:var(--ink-2); font-size:.93em; }}
  details.aside summary::before {{ content:"选读 ▸ "; color:var(--dim); font-size:.86em; }}
  details.aside[open] summary::before {{ content:"选读 ▾ "; }}
  details.aside .aside-b {{ padding:0 0 .9em; }}
  details.fold {{ margin:2em 0; border:0; border-top:1px solid var(--line); background:none; }}
  details.fold summary {{ cursor:pointer; padding:.85em 0 .4em; color:var(--ink-2); font-size:.93em; }}
  details.fold summary::before {{ content:"▸ "; color:var(--dim); }}
  details.fold[open] summary::before {{ content:"▾ "; }}
  details.fold .fold-b {{ padding:0 0 .9em; }}
  details.fold .fold-b table {{ margin:.6em 0 1em; }}

  /* ---- 即时小补丁：一道绿线，不要底色 ---- */
  .patch {{ margin:1.8em 0; padding:.1em 0 .1em 1.1em; border-left:2px solid var(--ok); }}
  .patch .patch-h {{ color:var(--ok); font-weight:600; font-size:.92em; margin-bottom:.3em; }}
  .patch .patch-b {{ color:var(--ink-2); font-size:.94em; }}
  .patch .patch-b p {{ margin:.4em 0; }}
  details.check .ck-hint {{ color:var(--warn); font-size:.9em; margin:.5em 0 0; }}
  details.check .ck-b {{ margin-top:.5em; color:var(--ink-2); }}
  details.check .ck-b p {{ margin:.5em 0; }}
</style></head>
<body><main id="out"></main>
<script type="application/json" id="src">{payload}</script>
<script src="{marked}"></script>
<script src="{mathjax}"></script>
<script>
const payload = JSON.parse(document.getElementById('src').textContent);
const md = (typeof payload === 'string') ? payload : payload.md;
const blocks = (typeof payload === 'string') ? [] : (payload.blocks || []);
const fences = (typeof payload === 'string') ? [] : (payload.fences || []);
const store = [];
const stash = (tex, display) => {{
  const i = store.push({{ tex, display }}) - 1;
  return 'xQxMATHxQx' + i + 'xQx';
}};
const stashText = (s) => String(s)
  .replace(/\\$\\$([\\s\\S]+?)\\$\\$/g, (m, tex) => stash(tex, true))
  .replace(/(?<!\\\\)\\$([^$\\n]+?)\\$/g, (m, tex) => stash(tex, false));
// marked 对紧贴全角标点的加粗会漏判，这里补一刀
const bold = (s) => String(s).replace(/\\*\\*(?=\\S)(.+?)(?<=\\S)\\*\\*/g, '<strong>$1</strong>');
const inline = (s) => marked.parseInline ? marked.parseInline(bold(s)) : bold(s);

/* 推导块：@plan 路线图 / @sym 符号 / @have 手上有什么 / @want 要得到什么
   / @step 动作 + 公式 / @why 凭什么 / @op 用了哪条恒等式 / @need 用到的概念
   / @guess 先猜再看 */
function deriveHtml(b) {{
  const lines = b.body.split('\\n');
  let out = '<section class="derive">';
  out += '<div class="d-h"><span class="d-title">' + inline(b.title) + '</span>';
  if (b.goal) out += '<span class="d-goal">' + inline(b.goal) + '</span>';
  out += '</div>';
  let open = false, n = 0;
  const closeRow = () => {{ if (open) {{ out += '</div>'; open = false; }} }};
  const openRow = (act, cls) => {{
    closeRow();
    out += '<div class="d-row' + (cls ? ' ' + cls : '') + '">';
    if (act) out += '<div class="d-act">' + act + '</div>';
    open = true;
  }};
  for (let i = 0; i < lines.length; i++) {{
    const raw = lines[i];
    const line = raw.trim();
    if (!line) continue;
    if (line.charAt(0) === '@') {{
      const sp = line.indexOf(' ');
      const key = sp < 0 ? line.slice(1) : line.slice(1, sp);
      const val = sp < 0 ? '' : line.slice(sp + 1).trim();
      if (key === 'plan') {{ closeRow(); out += '<div class="d-plan">' + inline(val) + '</div>'; continue; }}
      if (key === 'sym') {{ closeRow(); out += '<div class="d-sym">' + inline(val) + '</div>'; continue; }}
      if (key === 'have') {{ closeRow(); out += '<div class="d-have"><b>手上：</b>' + inline(val) + '</div>'; continue; }}
      if (key === 'want') {{ closeRow(); out += '<div class="d-want"><b>要得到：</b>' + inline(val) + '</div>'; continue; }}
      if (key === 'step') {{ n++; openRow('<i>' + n + '</i>' + inline(val)); continue; }}
      if (key === 'why') {{ if (!open) openRow(''); out += '<div class="d-why">' + inline(val) + '</div>'; continue; }}
      if (key === 'op' || key === 'need') {{
        /* @op 用到的恒等式/操作；@need 用到而读者可能不知道的概念。
           两者的说明文字都写在 "|" 后面。 */
        const parts = val.split('|');
        const name = parts[0].trim();
        const desc = parts.slice(1).join('|').trim();
        const cls = key === 'op' ? 'd-op' : 'd-need';
        const tag = key === 'op' ? '用到的恒等式' : '概念';
        if (!open) openRow('');
        out += '<div class="' + cls + '"><span class="d-tag">' + tag + '</span>' + inline(name);
        if (desc) out += '<div class="d-note">' + inline(desc) + '</div>';
        out += '</div>';
        continue;
      }}
      if (key === 'guess') {{
        const parts = val.split('|');
        openRow('<i>?</i>先猜再看', 'd-guess');
        out += '<div class="d-gq">' + inline(parts[0].trim()) + '</div>';
        if (parts.length > 1) out += '<details class="d-ans"><summary>揭晓</summary><div class="d-ansb">' + inline(parts[1].trim()) + '</div></details>';
        closeRow();
        continue;
      }}
    }}
    if (/^xQxMATHxQx\\d+xQx$/.test(line)) {{
      // 公式在 stash 阶段已经变成占位符，多行公式也被合成了一行
      if (!open) openRow('');
      out += '<div class="d-math">' + line + '</div>';
      continue;
    }}
    if (!open) openRow('');
    out += '<div class="d-note">' + inline(line) + '</div>';
  }}
  closeRow();
  out += '</section>';
  return out;
}}

function blockHtml(b) {{
  const body = stashText(b.body);
  if (b.kind === 'derive') {{
    const bb = {{ kind: b.kind, title: b.title, goal: b.goal, body: body }};
    return deriveHtml(bb);
  }}
  if (b.kind === 'aside') {{
    return '<details class="aside"><summary>' + inline(b.title) + '</summary>'
      + '<div class="aside-b">' + marked.parse(bold(body)) + '</div></details>';
  }}
  if (b.kind === 'fold') {{
    return '<details class="fold"><summary>' + inline(b.title) + '</summary>'
      + '<div class="fold-b">' + marked.parse(bold(body)) + '</div></details>';
  }}
  if (b.kind === 'patch') {{
    return '<div class="patch"><div class="patch-h">' + inline(b.title) + '</div>'
      + '<div class="patch-b">' + marked.parse(bold(body)) + '</div></div>';
  }}
  if (b.kind === 'check') {{
    let s = '<details class="check"><summary>' + inline(b.title) + '</summary>';
    if (b.goal) s += '<p class="ck-hint">' + inline(b.goal) + '</p>';
    s += '<div class="ck-b">' + marked.parse(bold(body)) + '</div></details>';
    return s;
  }}
  return '';
}}

let protectedMd = stashText(md);
let html = marked.parse(protectedMd, {{ mangle:false, headerIds:false }});
if (blocks.length) {{
  blocks.forEach(function (b, i) {{
    const tag = '<div data-blk="' + i + '"></div>';
    if (html.indexOf(tag) >= 0) html = html.split(tag).join(blockHtml(b));
  }});
}}
if (fences.length) {{
  // 代码块最后再放回去：里面的 $$ 和 ::: 都是给人看的，不该被公式管线和新块管线碰
  fences.forEach(function (f, i) {{
    const tag = '@@FENCE' + i + '@@';
    const rendered = marked.parse(f);
    if (html.indexOf('<p>' + tag + '</p>') >= 0) {{
      html = html.split('<p>' + tag + '</p>').join(rendered);
    }} else {{
      html = html.split(tag).join(rendered);
    }}
  }});
}}
html = html.replace(/xQxMATHxQx(\\d+)xQx/g, (m, i) => {{
  const it = store[+i];
  const body = it.tex.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const attr = body.replace(/"/g,'&quot;');
  const inner = it.display ? '$$' + body + '$$' : '\\\\(' + body + '\\\\)';
  // 包一层带源码的 span：MathJax 渲染成 SVG 后选不中文字，靠这个属性把 LaTeX 取回来
  return '<span class="tex" data-tex="' + attr + '">' + inner + '</span>';
}});
document.getElementById('out').innerHTML = html;
(MathJax.startup ? MathJax.startup.promise : Promise.resolve())
  .then(() => MathJax.typesetPromise())
  .then(() => {{ window.__ready = true; }})
  .catch((e) => {{
    // 排版失败必须让人看见：缺一个扩展就会整页放弃排版，
    // 那样页面会静悄悄地显示一堆 LaTeX 源码。
    window.__mathError = String((e && e.message) || e);
    window.__ready = true;
  }});
</script></body></html>
"""


def rel(path: Path, start: Path) -> str:
    return os.path.relpath(path, start).replace("\\", "/")


def source_digest(md: Path) -> str:
    """源指纹：md 及其同名 figs.js。用来判断产物是否落后于源。

    只覆盖"内容"这一类输入。改 theme.css / site.js / toc.json 这类模板输入时
    所有页面都会变，那时直接全量重建，--check 不会替你判断。

    换行先归一：同一个文件在 Windows 上签出成 CRLF、在别处是 LF，
    内容没变就不该判成"落后"。
    """
    def norm(p: Path) -> bytes:
        return p.read_bytes().replace(b"\r\n", b"\n")

    h = hashlib.sha256()
    h.update(norm(md))
    figs = md.with_suffix(".figs.js")
    if figs.exists():
        h.update(norm(figs))
    return h.hexdigest()[:12]


def out_digest(out: Path):
    """产物里记录的源指纹。没生成过返回 None，老版本无标记返回空串。"""
    if not out.exists():
        return None
    head = out.read_text(encoding="utf-8", errors="ignore")[:400]
    m = BANNER_RE.search(head)
    return m.group(2) if m else ""


def default_targets():
    """构建白名单：内容目录下的 md + README.md。"""
    targets = []
    for d in CONTENT_DIRS:
        targets += sorted((ROOT / d).rglob("*.md"))
    for name in EXTRA_SOURCES:
        p = ROOT / name
        if p.exists():
            targets.append(p)
    return targets


def check_drift(targets) -> int:
    """只比对指纹，不渲染。返回落后/缺失的文件数。"""
    stale = []
    for md in targets:
        out = md.with_suffix(".html")
        want, got = source_digest(md), out_digest(out)
        if got is None:
            stale.append((md, "未生成"))
        elif got != want:
            stale.append((md, "落后" if got else "无生成标记（旧版产物）"))
    for md, why in stale:
        print(f"  {rel(md, ROOT)}  →  {why}")
    if stale:
        print(f"\n{len(stale)} 个产物需要重建：python 工具/build.py")
    else:
        print(f"{len(targets)} 个产物的源指纹全部一致。")
    return len(stale)


def load_theme() -> str:
    """读全站设计令牌，作为 {theme} 的替换值插入 RUNTIME。

    注意：str.format 只解析模板本身的花括号，不会递归解析替换值，
    所以这里的花括号不能再双写，否则样式里会留下 {{ }}。
    """
    f = ROOT / "工具" / "theme.css"
    if not f.exists():
        raise SystemExit("缺少 工具/theme.css：全站样式现在只有一个来源。")
    return f.read_text(encoding="utf-8")


def build_all(targets, browser, theme: str) -> None:
    for md in targets:
        text = md.read_text(encoding="utf-8")
        title = md.stem
        for line in text.splitlines():
            if line.startswith("# "):
                title = line[2:].strip()
                break

        tmp = md.with_suffix(".tmp.html")
        md_text, blocks, fences = preprocess(text)
        tmp.write_text(
            RUNTIME.format(
                theme=theme,
                title=title,
                payload=json.dumps({"md": md_text, "blocks": blocks, "fences": fences},
                                   ensure_ascii=False),
                marked=rel(VENDOR / "marked.min.js", md.parent),
                mathjax=rel(VENDOR / "tex-svg.js", md.parent),
            ),
            encoding="utf-8",
            newline="\n",
        )

        page = browser.new_page(viewport={"width": 900, "height": 1200})
        page.goto(tmp.as_uri(), wait_until="load")
        page.wait_for_function("window.__ready === true", timeout=180000)

        page.evaluate("document.querySelectorAll('script').forEach(s => s.remove())")
        html = page.evaluate("document.documentElement.outerHTML")
        n_math = page.evaluate("document.querySelectorAll('mjx-container').length")
        n_err = page.evaluate("document.querySelectorAll('mjx-merror').length")
        math_err = page.evaluate("window.__mathError || ''")
        page.close()
        tmp.unlink()

        extras = []
        figs = md.with_suffix(".figs.js")
        if figs.exists():
            fig_src = figs.read_text(encoding="utf-8")
            # 1.1 的那份是自带运行时的老写法；新的只写图，运行时用公共的
            if "var C = {" not in fig_src:
                rt = ROOT / "工具" / "fig-runtime.js"
                if rt.exists():
                    extras.append(rt.read_text(encoding="utf-8"))
            # 数学绘图扩展（带刻度的坐标轴、积分区域、公式的 Unicode 近似）：
            # 总是注入，且放在各讲 figs.js 之前，老写法也能取到。
            fm = ROOT / "工具" / "fig-math.js"
            if fm.exists():
                extras.append(fm.read_text(encoding="utf-8"))
            extras.append(fig_src)

        ask = ROOT / "工具" / "ask-ai.js"
        # 只给阅读材料加提问；README 和 docs 不加
        content_dir = any(str(md).replace(str(ROOT), "").startswith(sep + d)
                          for d in ("00-", "01-", "02-") for sep in ("\\", "/"))
        if content_dir:
            # 站点层：顶部条、目录抽屉、阅读进度、位置记忆，数据来自 工具/toc.json
            toc_file = ROOT / "工具" / "toc.json"
            if toc_file.exists():
                toc = json.loads(toc_file.read_text(encoding="utf-8"))
                extras.append("window.__TOC__ = " + json.dumps(toc, ensure_ascii=False) + ";")
            site = ROOT / "工具" / "site.js"
            if site.exists():
                extras.append(site.read_text(encoding="utf-8"))

            # 这一讲的先修 / 未学清单，复制提问时要用
            cmap_file = ROOT / "工具" / "course-map.json"
            if cmap_file.exists():
                cmap = json.loads(cmap_file.read_text(encoding="utf-8"))
                entry = cmap.get(md.stem)
                if entry:
                    extras.append("window.__CMAP__ = "
                                  + json.dumps(entry, ensure_ascii=False) + ";")

            # 回答里的公式要运行时排版；相对路径才能在 file:// 下也成立
            extras.append("window.__MJX__ = "
                          + json.dumps(rel(VENDOR / "tex-svg.js", md.parent)) + ";")

        if ask.exists() and content_dir:
            extras.append(ask.read_text(encoding="utf-8"))

        if extras:
            html = html.replace("</body>", "<script>\n" + "\n".join(extras) + "\n</script></body>")

        out = md.with_suffix(".html")
        banner = BANNER % (rel(md, ROOT), source_digest(md))
        out.write_text("<!doctype html>\n" + banner + "\n" + html, encoding="utf-8", newline="\n")
        kb = out.stat().st_size // 1024
        flag = "" if n_err == 0 else f"  ⚠ {n_err} 处公式出错"
        if math_err:
            flag += f"  ⚠⚠ 公式排版整体失败：{math_err[:140]}"
        extra = "  ＋交互图" if figs.exists() else ""
        print(f"{rel(md, ROOT)} -> {out.name}  ({kb} KB, {n_math} 个公式){extra}{flag}")


def main() -> int:
    argv = sys.argv[1:]
    check = "--check" in argv
    paths = [a for a in argv if not a.startswith("--")]

    if paths:
        targets = [Path(a) if Path(a).is_absolute() else ROOT / a for a in paths]
    else:
        targets = default_targets()

    targets = [p for p in targets if p.exists()]
    if not targets:
        print("没有要转换的文件")
        return 0

    if check:
        return 1 if check_drift(targets) else 0

    from playwright.sync_api import sync_playwright

    theme = load_theme()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        build_all(targets, browser, theme)
        browser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
