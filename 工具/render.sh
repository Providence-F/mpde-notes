#!/bin/sh
# 把一讲课件的每页渲染成 PNG。
# 背景：workbuddy-pdf 整份渲染到第 8 页会中断，所以先 -f split 拆成单页 PDF，再逐页渲染。
# 用法：sh 工具/render.sh ch1-1.1 [dpi]

set -u
SKILL="D:/APP/WorkBuddy/resources/app.asar.unpacked/resources/plugins/workbuddy-builtin/skills/workbuddy-pdf/scripts/run.sh"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ID="${1:?用法: sh 工具/render.sh ch1-1.1 [dpi]}"
DPI="${2:-200}"

SRC="$ROOT/src/ascii/$ID.pdf"
SPLIT="$ROOT/build/split-$ID"
OUT="$ROOT/03-图/pages/$ID"

# src/ascii 是派生目录（不入库）。缺了就从 src/raw 复制一份再继续。
if [ ! -f "$SRC" ]; then
  echo "src/ascii/$ID.pdf 不在，先从 src/raw 复制……"
  "${PY:-python}" "$ROOT/工具/prepare_src.py" || exit 1
fi
[ -f "$SRC" ] || { echo "找不到 $SRC"; exit 1; }

if [ ! -d "$SPLIT" ] || [ "$(ls "$SPLIT" | wc -l)" -eq 0 ]; then
  mkdir -p "$SPLIT"
  sh "$SKILL" "$SRC" "$SPLIT/" -f split -q >/dev/null 2>&1
fi

mkdir -p "$OUT"
TOTAL=$(ls "$SPLIT"/*.pdf 2>/dev/null | wc -l)
echo "$ID: 共 $TOTAL 页，dpi=$DPI"

i=0
for f in "$SPLIT"/*.pdf; do
  i=$((i + 1))
  num=$(basename "$f" .pdf | sed 's/page-//')
  target="$OUT/page-$num.png"
  [ -f "$target" ] && continue
  tmp="$OUT/.tmp-$num"
  mkdir -p "$tmp"
  sh "$SKILL" "$f" "$tmp/" -f png --dpi "$DPI" -q >/dev/null 2>&1
  if [ -f "$tmp/page-0001.png" ]; then
    mv "$tmp/page-0001.png" "$target"
  else
    echo "  第 $num 页失败"
  fi
  rm -rf "$tmp"
  [ $((i % 10)) -eq 0 ] && echo "  $i/$TOTAL"
done

echo "完成：$OUT 共 $(ls "$OUT"/*.png 2>/dev/null | wc -l) 张"
