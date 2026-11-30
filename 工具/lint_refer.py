#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""lint_refer：查"读者能不能在页面上定位这一句在说谁"。

三套现有 lint 查的是论证与文风：
  lint_style  讲课件 / 元话语 / 复述
  lint_jumps  公式之间有没有衔接
  lint_depth  @why 是否复述 / 概念有没有解释 / 有没有配图

它们不查"这一项/这一段范围/这一步"指谁。这个脚本补三件机械事，
只输出"待看清单"，不判错——定位是语义判断，规则只能缩小范围。

它查不出"第三项"这种指代，因为正文往往根本不写"第三项"；是读者在
提问时才用位置指代。缺的是名字，不是多余的词。项名这件事机械规则
做不准，留给"提问回归集"，不在这个脚本里假装能查。

用法：
    python 工具/lint_refer.py
    python 工具/lint_refer.py 01-讲义/ch1/1.3.md
"""

from __future__ import print_function

import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT = [
    os.path.join(ROOT, "01-讲义", "ch1", name)
    for name in ("1.2.md", "1.3.md", "1.4.md", "1.5.md")
]

# 规则 1：术语首现。第一次出现的那一行及后两行，若没有定义词，提示。
TERMS = [
    "本构关系", "傅里叶定律", "位势方程", "累次积分", "定解问题",
    "积分变量", "温度没有惯性", "狄利克雷", "诺伊曼", "罗宾",
]
DEFINE = re.compile(r"(是|指|就是|所谓|叫|合称|定义|即|说的是|意思是|=)")

# 规则 2：推导块中段有没有把目的再说一遍。
GOAL = re.compile(r"(在证|要证|目的|数还|数剩|自由度|不是为了|回头|这一步是|整条路线|拉远)")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read().split("\n")


def rule_terms(lines):
    hits = []
    text = "\n".join(lines)
    for term in TERMS:
        idx = text.find(term)
        while idx >= 0:
            line_no = text[:idx].count("\n") + 1
            if not lines[line_no - 1].startswith("#"):
                break
            idx = text.find(term, idx + len(term))
        if idx < 0:
            continue
        line_no = text[:idx].count("\n") + 1
        window = "\n".join(lines[line_no - 1:line_no + 2])
        pos = window.find(term)
        tail = window[pos + len(term):pos + len(term) + 60]
        if not DEFINE.search(tail):
            hits.append((term, line_no, lines[line_no - 1].strip()[:90]))
    return hits


def rule_derive_goal(lines):
    hits = []
    i = 0
    while i < len(lines):
        if lines[i].startswith(":::derive"):
            start = i
            j = i + 1
            while j < len(lines) and not lines[j].startswith(":::"):
                j += 1
            body = lines[start:j]
            steps = sum(1 for x in body if x.startswith("@step"))
            if steps >= 3:
                lo = len(body) // 3
                hi = len(body) * 2 // 3
                middle = "\n".join(body[lo:hi])
                if not GOAL.search(middle):
                    hits.append((start + 1, steps, body[0][:60]))
            i = j + 1
        else:
            i += 1
    return hits


def rule_fig_caption(lines):
    hits = []
    for i, line in enumerate(lines, 1):
        m = re.match(r"^:::fig\s+(\w+)\s*\|\s*([^|]*)\|\s*(.+)$", line)
        if not m:
            continue
        cap = m.group(3)
        head = cap[:50]
        if not re.search(r"(是|指|表示|画的是|就是)", head):
            hits.append((i, m.group(1), head[:50]))
    return hits


def main():
    paths = sys.argv[1:] or DEFAULT
    total = {"term": 0, "goal": 0, "fig": 0}
    for path in paths:
        if not os.path.exists(path):
            continue
        lines = read(path)
        name = os.path.relpath(path, ROOT).replace("\\", "/")
        print("\n== %s" % name)

        terms = rule_terms(lines)
        total["term"] += len(terms)
        print("  术语首现未解释：%d 处" % len(terms))
        for term, line_no, ctx in terms:
            print("    %4d  %s ｜ %s" % (line_no, term, ctx))

        goals = rule_derive_goal(lines)
        total["goal"] += len(goals)
        print("  推导块中段无目的句：%d 处（@step ≥ 3）" % len(goals))
        for line_no, steps, title in goals:
            print("    %4d  %d 步 ｜ %s" % (line_no, steps, title))

        figs = rule_fig_caption(lines)
        total["fig"] += len(figs)
        print("  图注首句未点名主体：%d 处" % len(figs))
        for line_no, fid, head in figs:
            print("    %4d  f%s ｜ %s" % (line_no, fid, head))

    print("\n合计：术语首现 %d，推导块无目的 %d，图注未点名 %d"
          % (total["term"], total["goal"], total["fig"]))
    print("说明：这些是待看项，不是错误。判断标准见 docs/调研-讲义为什么难读.md §5.4。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
