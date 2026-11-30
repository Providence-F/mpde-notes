"""从 工具/toc.json 生成首页 index.html。

首页的目录只有这一个来源：新增一讲时，只在 toc.json 里填一个 href，
首页、顶部条、目录抽屉会同时更新，不会出现三处对不上。

用法：
    python 工具/gen_index.py
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOC = ROOT / "工具" / "toc.json"
OUT = ROOT / "index.html"
THEME_FILE = ROOT / "工具" / "theme.css"

CSS = """  body {
    margin:0; background:var(--bg); color:var(--ink);
    font-family:var(--font-ui); font-size:var(--fs-home); line-height:var(--lh-home);
    -webkit-font-smoothing:antialiased;
  }
  .wrap { max-width:720px; margin:0 auto; padding:96px 32px 140px; }

  .eyebrow { font-size:12px; letter-spacing:.2em; color:var(--dim); margin-bottom:20px; }
  h1 { font-size:2.6em; line-height:1.28; font-weight:600; color:var(--ink);
       margin:0 0 20px; letter-spacing:.01em; }
  .lede { color:var(--muted); margin:0 0 16px; max-width:34em; }
  .stat { font-size:13px; color:var(--dim); margin:0 0 64px; }
  .stat b { color:var(--accent); font-weight:600; }

  .ch { margin:0 0 52px; }
  .ch-h { display:flex; align-items:baseline; gap:12px;
          padding-bottom:12px; border-bottom:1px solid var(--line); margin-bottom:8px; }
  .ch-n { font-size:12px; color:var(--dim); letter-spacing:.16em; flex:none; }
  .ch-t { font-size:15px; color:var(--ink-2); font-weight:600; }
  .ch-r { margin-left:auto; font-size:12px; color:var(--dim); flex:none; letter-spacing:.04em; }

  ul.secs { list-style:none; margin:0; padding:0; }
  ul.secs li { margin:0; }
  .row { display:flex; align-items:center; gap:16px;
         padding:12px 14px; margin:2px 0;
         border-radius:var(--r-sm); text-decoration:none; color:inherit;
         transition:background var(--e1); }
  .row .n { font-size:12.5px; color:var(--dim); width:2.1em; flex:none;
            font-variant-numeric:tabular-nums; transition:color var(--e1); }
  .row .t { font-size:15px; color:var(--ink-2); }
  .row .go { margin-left:auto; font-size:12.5px; color:var(--dim); flex:none;
             opacity:0; transition:opacity var(--e1), color var(--e1); }

  a.row:hover { background:var(--surface); }
  a.row:hover .n { color:var(--accent); }
  a.row:hover .t { color:var(--ink); }
  a.row:hover .go { opacity:1; color:var(--accent); }

  a.row.resume .n { color:var(--accent); }
  a.row.resume .t { color:var(--ink); }
  a.row.resume .go { opacity:1; color:var(--accent); }

  li.todo .row { cursor:default; }
  li.todo .n, li.todo .t { color:var(--dim); }

  footer { margin-top:72px; padding-top:24px; border-top:1px solid var(--line);
           font-size:12.5px; color:var(--dim); line-height:1.9; }
  footer a { color:var(--muted); text-decoration:none; border-bottom:1px solid var(--line-strong); }
  footer a:hover { color:var(--accent); border-color:var(--accent); }

  @media (max-width:620px) {
    .wrap { padding:64px 20px 100px; }
    h1 { font-size:2em; }
    .ch-r { display:none; }
  }"""

RESUME = """<script>
try {
  var last = JSON.parse(localStorage.getItem('mpde.last') || 'null');
  if (last && last.id) {
    var row = document.getElementById('sec-' + last.id);
    if (row) {
      row.classList.add('resume');
      var go = row.querySelector('.go');
      if (go) go.textContent = '继续读 →';
    }
  }
} catch (e) {}
</script>"""


def build_html(toc: dict) -> str:
    chapters = toc["chapters"]
    total = sum(len(c["sections"]) for c in chapters)
    done = sum(1 for c in chapters for s in c["sections"] if s.get("href"))

    parts = []
    for ch in chapters:
        ids = [s["id"] for s in ch["sections"]]
        rng = f"{ids[0]} – {ids[-1]}" if ids else ""
        rows = []
        for s in ch["sections"]:
            if s.get("href"):
                rows.append(
                    '      <li><a class="row" id="sec-%s" href="%s">\n'
                    '        <span class="n">%s</span><span class="t">%s</span>'
                    '<span class="go">开始读 →</span></a></li>'
                    % (s["id"], s["href"], s["id"], s["title"]))
            else:
                rows.append(
                    '      <li class="todo"><div class="row">\n'
                    '        <span class="n">%s</span><span class="t">%s</span></div></li>'
                    % (s["id"], s["title"]))
        parts.append(
            '  <section class="ch">\n'
            '    <div class="ch-h">\n'
            '      <span class="ch-n">%s</span>\n'
            '      <span class="ch-t">%s</span>\n'
            '      <span class="ch-r">%s</span>\n'
            '    </div>\n'
            '    <ul class="secs">\n%s\n    </ul>\n'
            '  </section>' % (ch["no"], ch["title"], rng, "\n".join(rows)))

    prep = toc.get("prep") or []
    if prep:
        rows = []
        for it in prep:
            rows.append(
                '      <li><a class="row" href="%s">'
                '<span class="n">%s</span><span class="t">%s</span>'
                '<span class="go">读 →</span></a></li>' % (it["href"], it["id"], it["title"]))
        parts.append(
            '  <section class="ch prep">\n'
            '    <div class="ch-h">\n'
            '      <span class="ch-n">预备</span>\n'
            '      <span class="ch-t">读讲义之前可能需要的</span>\n'
            '    </div>\n'
            '    <ul class="secs">\n%s\n    </ul>\n'
            '  </section>' % "\n".join(rows))

    stat = ("已写好 <b>%d</b> 讲，其余按顺序补" % done) if done < total else ("全 %d 讲已写好" % total)
    theme = THEME_FILE.read_text(encoding="utf-8")

    return """<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s</title>
<style>
%s
%s
</style>
</head>
<body>
<div class="wrap">

  <div class="eyebrow">讲义 · %d 讲</div>
  <h1>%s</h1>
  <p class="lede">%s</p>
  <p class="stat">%s</p>

%s

  <footer>
    材料只有这门课的 16 份课件，不含课件以外的数学内容。<br>
    读到卡住的地方，点正文里的那一句就能问。 · <a href="README.html">说明</a>
  </footer>

</div>
%s
</body>
</html>
""" % (toc["course"], theme, CSS, total, toc["course"], toc.get("tagline", ""), stat,
       "\n\n".join(parts), RESUME)


def main() -> int:
    toc = json.loads(TOC.read_text(encoding="utf-8"))
    html = build_html(toc)

    if "--check" in sys.argv:
        cur = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if cur != html:
            print("index.html 已过期：python 工具/gen_index.py")
            return 1
        print("index.html 与 toc.json 一致。")
        return 0

    OUT.write_text(html, encoding="utf-8", newline="\n")
    total = sum(len(c["sections"]) for c in toc["chapters"])
    done = sum(1 for c in toc["chapters"] for s in c["sections"] if s.get("href"))
    print(f"index.html 已生成（{done}/{total} 讲可读）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
