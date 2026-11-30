"""一条命令体检：环境、结构、产物一致性、文风检查、死链、体积。

这是这个项目的"CI"。所有能机器判的都在这里，判不了的（这句话有没有新信息、
这一步凭什么成立）在 docs/写作规范.md 里，只能人读。

用法：
    python 工具/check.py            # 全量体检，硬问题返回 1
    python 工具/check.py --strict   # 把 lint 的"待看"也算失败
    python 工具/check.py --quiet    # 只输出问题

约定：只读。不写文件、不启动浏览器、不改任何产物。
"""

import json
import re
import subprocess
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable

OK, WARN, BAD = "[ok]", "[!]", "[x]"

results = []  # (级别, 分组, 文字)


def add(level, group, text):
    results.append((level, group, text))


def run(args, timeout=300):
    """跑子进程，返回 (returncode, stdout+stderr)。"""
    p = subprocess.run([PY] + args, cwd=ROOT, capture_output=True,
                       text=True, encoding="utf-8", errors="replace", timeout=timeout)
    return p.returncode, (p.stdout or "") + (p.stderr or "")


# ───────────────────────────────────────── 环境
def check_env():
    if sys.version_info < (3, 12):
        add(BAD, "环境", f"Python {sys.version.split()[0]}，构建需要 3.12"
                          "（PATH 上的 python 是 3.13，没装 playwright）")
    else:
        add(OK, "环境", f"Python {sys.version.split()[0]}")

    try:
        import playwright  # noqa: F401
        add(OK, "环境", "playwright 可用（构建期用它渲染公式）")
    except Exception:
        add(BAD, "环境", "缺 playwright：pip install -r requirements.txt && playwright install chromium")

    need = ["marked.min.js", "tex-svg.js", "pdf.min.js", "input/tex/extensions/color.js"]
    missing = [f for f in need if not (ROOT / "vendor" / f).exists()]
    if missing:
        add(BAD, "环境", "vendor 缺文件：" + "、".join(missing))
    else:
        add(OK, "环境", "vendor 齐全（marked / MathJax / color 扩展 / pdf.js）")

    cfg = ROOT / "工具" / "ai-config.json"
    if not cfg.exists():
        add(WARN, "环境", "没有 工具/ai-config.json：页面只能「复制提问」，阅读不受影响")
    else:
        c = json.loads(cfg.read_text(encoding="utf-8"))
        if c.get("provider") == "none" or not c.get("api_key"):
            add(WARN, "环境", "回答模型未启用（provider=none）：只能复制提问")
        else:
            add(OK, "环境", f"回答模型 {c.get('model', '?')}")


# ───────────────────────────────────────── 结构
def load_toc():
    return json.loads((ROOT / "工具" / "toc.json").read_text(encoding="utf-8"))


def check_structure():
    toc = load_toc()
    entries = [s for c in toc["chapters"] for s in c["sections"]]
    planned = [s for s in entries if s.get("href")]
    add(OK, "结构", f"目录 {len(toc['chapters'])} 章 / {len(entries)} 讲，已写 {len(planned)} 讲")

    bad = []
    for s in planned:
        html = ROOT / s["href"]
        md = html.with_suffix(".md")
        if not html.exists():
            bad.append(f"{s['id']} 缺 html")
        if not md.exists():
            bad.append(f"{s['id']} 缺 md")
    for p in toc.get("prep") or []:
        if p.get("href") and not (ROOT / p["href"]).exists():
            bad.append(f"预备 {p['id']} 缺 html")
    if bad:
        add(BAD, "结构", "目录指向的文件不存在：" + "；".join(bad))
    else:
        add(OK, "结构", "目录登记的页面都在")

    # 内容目录里没登记进 toc 的正文
    known = {s["href"] for s in planned if s.get("href")}
    known |= {p["href"] for p in (toc.get("prep") or []) if p.get("href")}
    orphans = []
    for d in ("00-预备", "01-讲义", "02-课件整理"):
        for md in (ROOT / d).rglob("*.md"):
            rel = md.relative_to(ROOT).as_posix()
            if d != "02-课件整理" and rel.replace(".md", ".html") not in known:
                orphans.append(rel)
    if orphans:
        add(WARN, "结构", "这些 md 没进 toc.json（不会出现在目录里）：" + "、".join(orphans))
    else:
        add(OK, "结构", "内容目录与目录数据一致")

    code, out = run(["工具/gen_index.py", "--check"])
    if code:
        add(BAD, "结构", "index.html 与 toc.json 不一致：python 工具/gen_index.py")
    else:
        add(OK, "结构", "index.html 与 toc.json 一致")


# ───────────────────────────────────────── 产物
def check_build():
    code, out = run(["工具/build.py", "--check"])
    if code:
        tail = [l for l in out.strip().splitlines() if l.strip()][-1:]
        add(BAD, "产物", f"有产物落后于源（{tail[0] if tail else ''}）：python 工具/build.py")
    else:
        n = re.search(r"(\d+) 个产物", out)
        add(OK, "产物", f"{n.group(1) if n else '?'} 个产物与源一致")


def check_links():
    """扫生成页里的本地链接与资源引用。"""
    pages = [ROOT / "index.html", ROOT / "README.html"]
    for d in ("00-预备", "01-讲义", "02-课件整理"):
        pages += sorted((ROOT / d).rglob("*.html"))
    dead, mdsrc, scanned = [], [], 0
    for page in pages:
        if not page.exists():
            continue
        scanned += 1
        text = page.read_text(encoding="utf-8", errors="ignore")
        # 页面里内联着 site.js / ask-ai.js，它们的 href 是运行时拼的字符串，
        # 不是真链接；先剥掉脚本和样式，再扫。
        text = re.sub(r"<script[^>]*>.*?</script>", "", text, flags=re.S)
        text = re.sub(r"<style[^>]*>.*?</style>", "", text, flags=re.S)
        for m in re.finditer(r'(?:href|src)="([^"]+)"', text):
            u = m.group(1).strip()
            if not u or u.startswith(("#", "http", "https", "data:", "javascript:", "mailto:")):
                continue
            raw = urllib.parse.unquote(u.split("#")[0].split("?")[0])
            target = (page.parent / raw).resolve()
            if not target.exists():
                dead.append(f"{page.relative_to(ROOT).as_posix()} → {u}")
            elif raw.lower().endswith(".md"):
                mdsrc.append(f"{page.relative_to(ROOT).as_posix()} → {raw}")
    if dead:
        add(BAD, "产物", "死链：" + "；".join(sorted(set(dead))[:6]))
    else:
        add(OK, "产物", f"{scanned} 个页面无死链")
    if mdsrc:
        add(WARN, "产物", f"{len(set(mdsrc))} 条链接指向 .md 源码（浏览器里会显示原文）："
                          + "；".join(sorted(set(mdsrc))[:3]))


# ───────────────────────────────────────── 质量
LINTS = [
    ("lint_style.py", "文风", "错"),
    ("lint_jumps.py", "跳步", None),
    ("lint_depth.py", "深度", "错"),
    ("lint_refer.py", "指称", None),
]


def check_lints(strict):
    for script, name, errkey in LINTS:
        code, out = run(["工具/" + script])
        if code:
            add(BAD, "质量", f"{name}：脚本自身报错，先看 python 工具/{script}")
            continue
        if errkey == "错":
            errs = sum(int(x) for x in re.findall(r"错 (\d+)", out))
            total = re.search(r"合计 (\d+) 处", out)
            n = total.group(1) if total else "?"
            if errs:
                add(BAD, "质量", f"{name}：{errs} 处确定违规（共 {n} 处待看）")
            else:
                add(OK, "质量", f"{name}：0 处违规，{n} 处待看")
        else:
            tail = out.split("合计")[-1] if "合计" in out else ""
            n = sum(int(x) for x in re.findall(r"(?:首现|无目的|未点名)[^\d]{0,4}(\d+)", tail))
            if not n:
                m = re.search(r"合计[： ]?\s*(\d+)", out)
                n = int(m.group(1)) if m else 0
            if n and strict:
                add(BAD, "质量", f"{name}：{n} 处待看（--strict）")
            elif n:
                add(WARN, "质量", f"{name}：{n} 处待看（不是错误，判断标准见 docs）")
            else:
                add(OK, "质量", f"{name}：干净")


# ───────────────────────────────────────── 体积
def du(path):
    p = ROOT / path
    if not p.exists():
        return 0
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file())


def check_size():
    mb = lambda k: du(k) // 1024 // 1024
    # 可清理的：中间产物与隔离区
    tips = {"build": "随时可删", "_backup": "已被 git 取代，可删"}
    junk = [(k, mb(k)) for k in tips if mb(k) > 20]
    if junk:
        add(WARN, "体积", "；".join(f"{k} {v} MB（{tips[k]}）" for k, v in junk))
    else:
        add(OK, "体积", "没有可清理的大目录")

    # 不可清理但要知道的：参考数据与版本库
    keep = [(k, mb(k)) for k in ("03-图", "src", ".git") if mb(k) > 30]
    if keep:
        add(OK, "体积", "常驻：" + "；".join(f"{k} {v} MB" for k, v in keep))


# ───────────────────────────────────────── 输出
def main() -> int:
    strict = "--strict" in sys.argv
    quiet = "--quiet" in sys.argv

    check_env()
    check_structure()
    check_build()
    check_links()
    check_lints(strict)
    check_size()

    group = None
    for level, g, text in results:
        if g != group:
            print(f"\n{g}")
            group = g
        if quiet and level == OK:
            continue
        print(f"  {level} {text}")

    bad = sum(1 for l, _, _ in results if l == BAD)
    warn = sum(1 for l, _, _ in results if l == WARN)
    print(f"\n{'通过' if not bad else '未通过'}：{bad} 个硬问题，{warn} 个提醒。")
    if bad:
        print("硬问题清单见上；修完再跑一次。")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
