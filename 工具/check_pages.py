"""全站回归自检：把「每一页都还能正常读」变成一条命令。

对每一讲/每一篇预备：
  - 公式是否都排好了（mjx-container 数 > 0，mjx-merror = 0）
  - 页面里有没有漏排版的 LaTeX 源码
  - 顶部条、提问问号在不在
  - 交互图有没有真的画出来（画布不是空白）
  - 有没有 JS 报错

用法：
    python 工具/check_pages.py
    python 工具/check_pages.py 01-讲义/ch1/1.2.html
"""

import pathlib
import sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT = [
    "00-预备/ch1-01-偏导数.html", "00-预备/ch1-02-全微分与链式法则.html",
    "00-预备/ch1-03-微元法.html", "00-预备/ch1-04-线性与齐次.html",
    "01-讲义/ch1/1.1.html", "01-讲义/ch1/1.2.html", "01-讲义/ch1/1.3.html",
    "01-讲义/ch1/1.4.html", "01-讲义/ch1/1.5.html",
]

PROBE = """({
  mjx: document.querySelectorAll('mjx-container').length,
  merr: document.querySelectorAll('mjx-merror').length,
  raw: document.body.innerText.indexOf('$$') >= 0,
  qk: document.querySelectorAll('.qk-capsule').length,
  old: document.querySelectorAll('.qk-g,.sp-ask').length,
  derive: document.querySelectorAll('.derive').length,
  aside: document.querySelectorAll('details.aside').length,
  patch: document.querySelectorAll('.patch').length,
  figs: document.querySelectorAll('figure.fig canvas').length,
  ink: Array.from(document.querySelectorAll('figure.fig canvas')).some(function (c) {
    var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (var i = 3; i < d.length; i += 4000) if (d[i] > 0) return true;
    return false;
  })
})"""


def main():
    targets = sys.argv[1:] or DEFAULT
    bad = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for rel in targets:
            path = (ROOT / rel).resolve()
            if not path.exists():
                print("找不到", rel)
                bad += 1
                continue
            page = browser.new_page(viewport={"width": 1000, "height": 1000})
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)[:120]))
            page.on("console",
                    lambda m: errs.append("console:" + m.text[:120]) if m.type == "error" else None)
            page.goto(path.as_uri(), wait_until="load")
            page.wait_for_timeout(700)
            info = page.evaluate(PROBE)
            page.close()
            problems = []
            if info["mjx"] == 0:
                problems.append("公式一个都没排上")
            if info["merr"]:
                problems.append("%d 处公式出错" % info["merr"])
            if info["raw"]:
                problems.append("页面里还留着未排版的 $$")
            if info["figs"] and not info["ink"]:
                problems.append("有图但画布是空的")
            if info["qk"] != 1:
                problems.append("提问入口胶囊不是 1 个")
            if info["old"]:
                problems.append("还留着旧的提问入口")
            if errs:
                problems.append("JS 报错: " + errs[0])
            status = "OK " if not problems else "!! "
            print("%s%-34s 公式%-4d 入口%-4d 推导块%-2d 选读%-2d 补丁%d 图%d%s"
                  % (status, rel.split("/")[-1], info["mjx"], info["qk"], info["derive"],
                     info["aside"], info["patch"], info["figs"],
                     ("  ← " + "；".join(problems)) if problems else ""))
            if problems:
                bad += 1
        browser.close()
    print("\n%d/%d 页有问题" % (bad, len(targets)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
