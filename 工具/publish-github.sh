#!/usr/bin/env bash
# 把「可公开的讲义」同步到 GitHub Pages 仓库。
#
# 为什么不是直接 git push：本工作库的 src/raw/ 里有 16 份原始课件 PDF、
# 02-课件整理/ 是逐页整理稿，这些不进公开库；而它们在历史提交里已经存在，
# 直接推就等于公开。所以公开库是独立的「派生发布库」，只含白名单内的路径。
#
# 用法：
#   bash 工具/publish-github.sh              # 提交信息用默认值
#   bash 工具/publish-github.sh "feat: 3.1"  # 自定义提交信息
#
# 首次发布会自动 clone；之后每次都是「拉取 → 覆盖白名单 → 提交 → 推送」。
set -euo pipefail

REPO="${MPDE_PUBLISH_REPO:-Providence-F/mpde-notes}"
SITE="${MPDE_PUBLISH_URL:-https://providence-f.github.io/mpde-notes/}"
MSG="${1:-chore: 同步讲义}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$ROOT/build/_publish"

# 白名单：只发布这些。加路径前先问一句「公开出去有没有版权/隐私问题」。
PUBLIC_PATHS=(
  index.html README.html README.md AGENTS.md ROADMAP.md CHANGELOG.md
  requirements.txt 启动.bat bridge.py .gitignore .gitattributes
  01-讲义 00-预备 docs 工具 vendor
)

# 绝不发布：src/（原始课件 PDF）、02-课件整理/（逐页整理稿）、03-图/（课件截屏）、build/
EXCLUDE_NAMES=(ai-config.json)

echo "→ 暂存区：$STAGE"
mkdir -p "$STAGE"

if [ ! -d "$STAGE/.git" ]; then
  echo "→ 首次发布，克隆 $REPO"
  rm -rf "$STAGE"; mkdir -p "$STAGE"
  git clone "https://github.com/$REPO.git" "$STAGE"
fi

git -C "$STAGE" fetch -q origin main
git -C "$STAGE" reset -q --hard origin/main

# 覆盖白名单路径（先删后拷，保证公开库里不会残留已移除的文件）
for p in "${PUBLIC_PATHS[@]}"; do
  rm -rf "$STAGE/$p"
  cp -r "$ROOT/$p" "$STAGE/$p"
done
for n in "${EXCLUDE_NAMES[@]}"; do
  find "$STAGE" -name "$n" -not -path "*/.git/*" -delete
done

# 密钥兜底：发布前扫一遍，命中就中止
if grep -rIl -E 'sk-[A-Za-z0-9]{16,}|gho_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}' \
     "$STAGE" --exclude-dir=.git 2>/dev/null; then
  echo "✗ 上面这些文件里疑似有密钥，已中止。删掉再发布。" >&2
  exit 1
fi

cd "$STAGE"
git add -A
if git diff --cached --quiet; then
  echo "✓ 公开库已是最新，无需提交"
  echo "  $SITE"
  exit 0
fi

git commit -q -m "$MSG"
git push -q origin main
echo "✓ 已发布：$SITE"
echo "  GitHub Pages 约 30–90 秒后生效。"
