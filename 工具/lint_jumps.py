"""跳步检查：把「推导不跳步」从口号变成能跑的检查。

只读脚本，不改任何文件。对每一讲报四类问题：

1. 公式之间没有衔接文字：两个独立公式紧挨着，中间没有任何说明。
2. 跳步用语：出现「显然 / 易见 / 容易验证 / 直接验证可知 / 直接可得 /
   整理得 / 不难得到」这类把过程省略掉的词。
3. 折叠问答没有答案。
4. 残留的 \\hl{…}（说明 \\hl 没被替换掉）。

用法：
    python 工具/lint_jumps.py                 # 检查全部讲义
    python 工具/lint_jumps.py 01-讲义/ch1/1.2.md
"""

import io
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

JUMP_WORDS = [
    "显然", "易见", "容易验证", "直接验证可知", "直接可得", "不难得到",
    "整理得", "整理即得", "类似可得", "同理可得", "容易看出", "不难看出",
]

BLOCK_RE = re.compile(
    r"^:::(derive|aside|patch|check|fig)[ \t]+([^\n]*?)\n(.*?)^:::[ \t]*$",
    re.M | re.S)
CHECK_RE = re.compile(
    r"^:::check[ \t]+([^\n]*?)(?:[ \t]*\|[ \t]*([^\n]*?))?[ \t]*$", re.M)
DISPLAY_RE = re.compile(r"^\$\$.*\$\$\s*$")


def strip_blocks(text):
    """把块内容挖掉，返回 (剩余正文, 块列表)。"""
    blocks = []

    def take(m):
        blocks.append((m.group(1), m.group(2), m.group(3)))
        return "\n"

    return BLOCK_RE.sub(take, text), blocks


def check_file(path):
    text = path.read_text(encoding="utf-8")
    body, blocks = strip_blocks(text)
    problems = []

    # 1) 相邻两个独立公式，中间没有一句话
    lines = body.split("\n")
    i = 0
    while i < len(lines):
        if not DISPLAY_RE.match(lines[i].strip()):
            i += 1
            continue
        # 这一串连续公式的起点与终点
        start = i
        while start - 1 >= 0 and DISPLAY_RE.match(lines[start - 1].strip()):
            start -= 1
        end = i
        while end + 1 < len(lines) and DISPLAY_RE.match(lines[end + 1].strip()):
            end += 1
        # 这一串之前那句话以冒号结尾的，是「并列列出」，不算跳步
        prev = ""
        k = start - 1
        while k >= 0 and lines[k].strip() == "":
            k -= 1
        if k >= 0:
            prev = lines[k].strip()
        if prev.endswith(("：", ":")):
            i = end + 1
            continue
        j = i + 1
        while j < len(lines) and lines[j].strip() == "":
            j += 1
        if j < len(lines) and DISPLAY_RE.match(lines[j].strip()):
            problems.append(("公式之间没有衔接文字", i + 1,
                             lines[i].strip()[:60] + "  →  " + lines[j].strip()[:60]))
        i = end + 1

    # 2) 跳步用语（「不显然」这类否定用法不算）
    for i, line in enumerate(lines):
        for w in JUMP_WORDS:
            idx = line.find(w)
            if idx < 0:
                continue
            before = line[max(0, idx - 1):idx]
            if before in ("不", "非", "未"):
                continue
            problems.append(("跳步用语：" + w, i + 1, line.strip()[:80]))
            break

    # 3) 折叠问答没有答案
    for m in CHECK_RE.finditer(body):
        q = (m.group(1) or "").strip()
        a = (m.group(2) or "").strip() if m.group(2) is not None else ""
        if not a:
            problems.append(("折叠问答没有答案", body[:m.start()].count("\n") + 1, q[:70]))

    # 4) 残留的 \hl
    for i, line in enumerate(lines):
        if "\\hl{" in line:
            problems.append(("残留 \\hl", i + 1, line.strip()[:70]))

    return problems


def main():
    if len(sys.argv) > 1:
        targets = [Path(a) if Path(a).is_absolute() else ROOT / a for a in sys.argv[1:]]
    else:
        targets = sorted(p for p in (ROOT / "01-讲义").rglob("*.md"))
        targets += sorted(p for p in (ROOT / "00-预备").rglob("*.md"))

    total = 0
    for path in targets:
        if not path.exists():
            print("找不到", path)
            continue
        problems = check_file(path)
        rel = path.relative_to(ROOT) if str(path).startswith(str(ROOT)) else path
        if not problems:
            print("%-28s 干净" % str(rel))
            continue
        print("%-28s %d 处" % (str(rel), len(problems)))
        total += len(problems)
        for kind, line, snippet in problems:
            print("   L%-4d %s | %s" % (line, kind, snippet))
    print("\n合计 %d 处" % total)
    return 0


if __name__ == "__main__":
    sys.exit(main())
