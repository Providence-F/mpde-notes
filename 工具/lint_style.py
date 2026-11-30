"""文风检查：只查能被机械判定的退化情形。

规范在 docs/写作规范.md。这份脚本是它的兜底，不是标准本身——
信息增量能不能判定，只能人读。

用法：
    python 工具/lint_style.py                    # 查全部讲义
    python 工具/lint_style.py 01-讲义/ch1/1.3.md

报两类：
    〔错〕确定违反规范
    〔看〕机器判不准，需要人看一眼
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# 正文里不该出现的：讲材料（R1/R4）
RE_SLIDE = re.compile(r"课件\s*p?\s*\d")

# 元话语（R1）：自我定位、跨讲预告、"后面会用"
RE_META = re.compile(
    r"这一讲要做的|本讲要做的|这一讲只有|前面说过|前面已经说|上面说过|下面会|后面会|前面会|"
    r"真正要讲的|这一讲最|这里最|值得记住|最要紧|后面用到|回头看|前面提到的|"
    r"后面讲的|后面会说")

# 段首自评（R5）：给这一节贴重要性标签
RE_SELF_PRAISE = re.compile(
    r"^[^。！？]{0,18}(这是|这一讲|本讲)[^。！？]{0,12}(最|重要|关键|有意思|值钱|核心)")

# 修订痕迹（R8）：这句话只有在知道旧稿或内部讨论时才成立。
# 典型是"把 w 造出来，而不是'令'出来"——读者没读过旧稿，不知道"令"指什么。
RE_SEAM = re.compile(
    r"而不是[^。！？]{0,8}(令|猜|说|写)|不是(从)?天上掉|不是凭空|不用猜|"
    r"这一版|上一版|旧版|改后|原稿|旧稿")

# 对旧稿或"读者"说话（R8）：教材直接对"你"说，不讨论"读者会怎么想"。
RE_READER = re.compile(r"读者(会|可能|看到|读到)|这句话|这个标题|上一句|下一句|这个文本")

# 正文里的课件页码（R1）：页码对照只该出现在文末附录。
RE_PAGE = re.compile(r"（p\d|\(p\d")

# 段落边界
BLOCK_RE = re.compile(r"^:::(derive|aside|patch|check|fig|fold)[ \t]+([^\n]*?)\n(.*?)^:::[ \t]*$",
                      re.M | re.S)

CJK = re.compile(r"[一-鿿]")
STOP = set("的了是在和与就都也而但这那有对为之其个一上下中里要会说把被给让从到不没很更最已以及时候样里外前后点些种个")


def strip_fold(text):
    """文末的 fold 是附录（页码对照），里面提课件是应该的。"""
    return re.sub(r"^:::fold.*?^:::[ \t]*$", "", text, flags=re.M | re.S)


def split_sentences(text):
    out = []
    for line in text.split("\n"):
        if not line.strip():
            continue
        if line.lstrip().startswith(("$$", ":::", "|", "@", "#", ">")):
            continue
        for s in re.split(r"(?<=[。！？；])", line):
            s = s.strip()
            if len(s) >= 4:
                out.append(s)
    return out


def bigrams(s):
    c = CJK.findall(s)
    c = [x for x in c if x not in STOP]
    if len(c) < 2:
        return set()
    return set(c[i] + c[i + 1] for i in range(len(c) - 1))


def check(path):
    text = path.read_text(encoding="utf-8")
    body = strip_fold(text)
    problems = []
    lines = body.split("\n")

    for i, line in enumerate(lines):
        if RE_SLIDE.search(line):
            problems.append(("错", i + 1, "正文里讲课件：" + line.strip()[:56]))
        if RE_META.search(line):
            problems.append(("看", i + 1, "元话语：" + line.strip()[:56]))
        if RE_SEAM.search(line):
            problems.append(("错", i + 1, "修订痕迹：" + line.strip()[:56]))
        if RE_READER.search(line):
            problems.append(("看", i + 1, "在对旧稿/读者说话：" + line.strip()[:56]))
        if RE_PAGE.search(line):
            problems.append(("看", i + 1, "正文出现课件页码：" + line.strip()[:56]))
        if RE_SELF_PRAISE.match(line.strip()):
            problems.append(("看", i + 1, "段首在给自己贴重要性标签：" + line.strip()[:56]))

    # 相邻两句复述
    sents = split_sentences(body)
    for a, b in zip(sents, sents[1:]):
        ga, gb = bigrams(a), bigrams(b)
        if len(ga) >= 4 and len(gb) >= 4:
            j = len(ga & gb) / len(ga | gb)
            if j >= 0.5:
                problems.append(("看", 0, "相邻两句可能在复述：%s ／ %s" % (a[:24], b[:24])))

    return problems


def main():
    if len(sys.argv) > 1:
        targets = [Path(a) if Path(a).is_absolute() else ROOT / a for a in sys.argv[1:]]
    else:
        targets = sorted(p for p in (ROOT / "01-讲义").rglob("*.md"))

    total = 0
    for path in targets:
        if not path.exists():
            print("找不到", path)
            continue
        problems = check(path)
        rel = path.relative_to(ROOT) if str(path).startswith(str(ROOT)) else path
        if not problems:
            print("%-28s 干净" % str(rel))
            continue
        errs = sum(1 for p in problems if p[0] == "错")
        print("%-28s %d 处（错 %d）" % (str(rel), len(problems), errs))
        total += len(problems)
        for kind, line, snippet in problems:
            print("   〔%s〕 L%-4s %s" % (kind, line if line else "-", snippet))
    print("\n合计 %d 处" % total)
    return 0


if __name__ == "__main__":
    sys.exit(main())
