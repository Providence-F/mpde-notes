"""从 src/raw/ 的中文原名，重建 src/ascii/ 这套课程号名。

为什么要有这一步：课件原件只保留一份（src/raw/，中文原名，人一眼认得出），
命令行工具（render.sh / render_pdfjs.py）需要 "ch1-1.2.pdf" 这种 ASCII 名。
src/ascii/ 因此是派生目录，已被 .gitignore 排除——换了机器、或别人 clone 下来，
跑一次这个脚本就有；不要把它当第二份真相去手改名。

用法：
    python 工具/prepare_src.py          # 补齐缺的，不动已存在的
    python 工具/prepare_src.py --force  # 按 src/raw 重新覆盖
"""

import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "src" / "raw"
ASCII = ROOT / "src" / "ascii"
# "1.2 典型方程的导出-2024.09.11.pdf" → 课号 1.2
LEADING_NO = re.compile(r"^(\d+)\.(\d+)\s")


def main() -> int:
    force = "--force" in sys.argv
    if not RAW.exists():
        print("找不到 src/raw/：课件原件不在这里")
        return 1

    ASCII.mkdir(exist_ok=True)
    made = skipped = 0
    for pdf in sorted(RAW.glob("*.pdf")):
        m = LEADING_NO.match(pdf.name)
        if not m:
            print(f"  跳过（文件名开头不是课号）：{pdf.name}")
            skipped += 1
            continue
        ch, sec = m.group(1), m.group(2)
        out = ASCII / f"ch{ch}-{ch}.{sec}.pdf"
        if out.exists() and not force:
            continue
        shutil.copy2(pdf, out)
        made += 1
        print(f"  {pdf.name}  →  {out.name}")

    print(f"\nsrc/ascii/ 共 {len(list(ASCII.glob('*.pdf')))} 份（本次写入 {made}，跳过 {skipped}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
