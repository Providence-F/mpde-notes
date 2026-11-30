# -*- coding: utf-8 -*-
"""深度检查：讲义"讲完了"还是"讲透了"。

规范见 docs/写作规范.md。三条规则，都只报〔看〕——除了确定性违反，
否则一律交人判断。脚本是兜底，不是标准本身。

用法：
    python 工具/lint_depth.py                    # 查全部讲义
    python 工具/lint_depth.py 01-讲义/ch1/1.3.md

规则
  1. @why 只是复述 @step：高重合且没有新增实词。
  2. 概念词全站没有解释：词表里的概念只出现在推导块里，别处也没讲。
  3. 推导与配图无回指：推导块附近没有图，也没有一句回指。

校准线：1.1、1.2 零〔错〕级，〔看〕级 ≤ 2 条。
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

CJK = re.compile(r"[一-鿿]")
STOP = set("的了是在和与就都也而但这那有对为之其个一上下中里要会说把被给让从到不没很更最已以及时候样外前后点些种个之且则若如则若")

# 需要解释的概念。词表刻意保守：只放"读者很可能没有"的概念。
CONCEPTS = [
    "换序积分", "累次积分", "分部积分", "高斯公式", "散度定理", "积分因子",
    "能量法", "分离变量", "法向梯度", "弧长", "共轭", "复变", "特征值",
    "逐项求导", "本构关系", "牛顿实验定律", "胡克定律", "傅里叶定律",
]

# 出现这些词，说明附近在解释它
CUES = ["就是", "意思是", "指的是", "等价于", "因为", "叫做", "称为", "换成",
        "这样", "定义", "即", "换", "代替", "假设", "约定"]

DERIVE_RE = re.compile(r"^:::derive[ \t]+([^\n]*?)\n(.*?)^:::[ \t]*$", re.M | re.S)
STEP_RE = re.compile(r"^@(step|why|op|need|guess|plan|sym|have|want)\b[ \t]*(.*)$")


def bigrams(s):
    c = [x for x in CJK.findall(s) if x not in STOP]
    if len(c) < 2:
        return set()
    return set(c[i] + c[i + 1] for i in range(len(c) - 1))


def parse_blocks(text):
    """返回 [(标题, [(前缀, 正文), ...]), ...]"""
    out = []
    for m in DERIVE_RE.finditer(text):
        body = m.group(2)
        items = []
        for line in body.split("\n"):
            if not line.strip():
                continue
            mm = STEP_RE.match(line.strip())
            if mm:
                items.append((mm.group(1), mm.group(2).strip()))
            else:
                items.append(("formula", line.strip()))
        out.append((m.group(1).strip(), items))
    return out


def site_files():
    files = sorted((ROOT / "01-讲义").rglob("*.md"))
    files += sorted((ROOT / "00-预备").rglob("*.md"))
    return files


def check_rule1(text, blocks):
    """@why 只是复述 @step：高重合 + 没有新增实词。"""
    problems = []
    for title, items in blocks:
        cur_step = None
        for i, (kind, val) in enumerate(items):
            if kind == "step":
                cur_step = val
                continue
            if kind != "why" or cur_step is None:
                continue
            A = bigrams(cur_step)
            B = bigrams(val)
            if len(A) < 5 or len(val) < 12 or len(B) < 3:
                continue
            overlap = len(A & B) / min(len(A), len(B))
            new = len(B - A)
            if overlap >= 0.55 and new <= 2:
                problems.append(("看", "『@why 只是复述 @step』：%s ／ %s" % (cur_step[:22], val[:30])))
            cur_step = None
    return problems


def check_rule2(text, alltexts, explained):
    """概念词全站没有解释：只出现了一两次，附近也没有解释的迹象。

    explained 是全站 @need / @op 行里出现过的概念——那两处本来就是
    解释概念的位置，在那里出现过的词不再报。
    """
    problems = []
    body = re.sub(r"^:::fold.*?^:::[ \t]*$", "", text, flags=re.M | re.S)
    for w in CONCEPTS:
        if w not in body or w in explained:
            continue
        total = 0
        expl = False
        for other in alltexts:
            for mm in re.finditer(re.escape(w), other):
                total += 1
                near = other[max(0, mm.start() - 40):mm.start() + 40]
                if any(c in near for c in CUES):
                    expl = True
        if total <= 2 and not expl:
            problems.append(("看", "概念『%s』全站没有解释（出现 %d 次）" % (w, total)))
    return problems


def explained_concepts(alltexts):
    """全站 @need / @op 行里提到的概念——这些位置就是解释它们的地方。"""
    out = set()
    for t in alltexts:
        for m in re.finditer(r"^@(need|op)\b[ \t]*(.*)$", t, flags=re.M):
            for w in CONCEPTS:
                if w in m.group(2):
                    out.add(w)
    return out


def section_of(text, pos):
    """取 pos 所在的小节：从上一个标题（## 或 ###）到下一个同级或更高级标题。"""
    head = None
    for m in re.finditer(r"^#{2,3}[ \t]+(.*)$", text[:pos], flags=re.M):
        head = m
    start = head.start() if head else 0
    nxt = re.search(r"^#{2,3}[ \t]+", text[pos:], flags=re.M)
    end = pos + nxt.start() if nxt else len(text)
    return text[start:end]


def check_rule3(text, blocks):
    """推导所在的小节里既没有图，也没有回指。"""
    problems = []
    for m in DERIVE_RE.finditer(text):
        sec = section_of(text, m.start())
        if ":::fig" in sec:
            continue
        if re.search(r"回到\s*f\d|见图|上图|下图|图上|图里|\bf\d\b", sec):
            continue
        problems.append(("看", "本节没有配图，也没有回指：%s" % m.group(1).strip()[:40]))
    return problems


def main():
    if len(sys.argv) > 1:
        targets = [Path(a) if Path(a).is_absolute() else ROOT / a for a in sys.argv[1:]]
    else:
        targets = sorted((ROOT / "01-讲义").rglob("*.md")) + sorted((ROOT / "00-预备").rglob("*.md"))

    alltexts = [p.read_text(encoding="utf-8") for p in site_files()]
    explained = explained_concepts(alltexts)

    total = 0
    for path in targets:
        if not path.exists():
            print("找不到", path)
            continue
        text = path.read_text(encoding="utf-8")
        blocks = parse_blocks(text)
        problems = []
        problems += check_rule1(text, blocks)
        problems += check_rule2(text, alltexts, explained)
        problems += check_rule3(text, blocks)
        rel = path.relative_to(ROOT) if str(path).startswith(str(ROOT)) else path
        if not problems:
            print("%-30s 干净" % str(rel))
            continue
        errs = sum(1 for p in problems if p[0] == "错")
        print("%-30s %d 处（错 %d）" % (str(rel), len(problems), errs))
        total += len(problems)
        for kind, snippet in problems:
            print("   〔%s〕 %s" % (kind, snippet))
    print("\n合计 %d 处" % total)
    return 0


if __name__ == "__main__":
    sys.exit(main())
