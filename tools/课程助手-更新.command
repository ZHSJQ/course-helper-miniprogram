#!/bin/bash
# 课程助手 · 更新脚本
# 首次运行：把现有小程序项目接入 GitHub 仓库并同步到最新
# 以后运行：直接 git pull

set -uo pipefail

REPO="https://github.com/ZHSJQ/course-helper-miniprogram.git"

echo "======================================"
echo "   课程助手 · 更新"
echo "======================================"
echo

# ---------- 找项目目录 ----------
CANDIDATES=()
for d in "$HOME/WeChatProjects"/*/; do
  d="${d%/}"
  if [ -f "$d/app.json" ] && [ -d "$d/pages/index" ] && [ -d "$d/utils" ]; then
    CANDIDATES+=("$d")
  fi
done

TARGET=""
if [ ${#CANDIDATES[@]} -eq 1 ]; then
  TARGET="${CANDIDATES[0]}"
elif [ ${#CANDIDATES[@]} -gt 1 ]; then
  echo "找到多个项目，选一个："
  i=1
  for c in "${CANDIDATES[@]}"; do echo "  $i) $c"; i=$((i+1)); done
  printf "输入序号后回车："
  read -r pick
  if [[ "$pick" =~ ^[0-9]+$ ]] && [ "$pick" -ge 1 ] && [ "$pick" -le ${#CANDIDATES[@]} ]; then
    TARGET="${CANDIDATES[$((pick-1))]}"
  fi
else
  echo "没在 ~/WeChatProjects 找到项目。把项目文件夹拖进来后回车："
  read -r TARGET
  TARGET="${TARGET%\"}"; TARGET="${TARGET#\"}"
  TARGET="${TARGET%\'}"; TARGET="${TARGET#\'}"
  TARGET="${TARGET//\\ / }"
fi

if [ ! -d "$TARGET" ]; then
  echo "❌ 目录不存在，退出。"; read -r; exit 1
fi
echo "项目目录：$TARGET"
echo

READY=0
if [ -d "$TARGET/.git" ] \
   && git -C "$TARGET" remote get-url origin >/dev/null 2>&1 \
   && git -C "$TARGET" rev-parse --verify HEAD >/dev/null 2>&1 \
   && git -C "$TARGET" rev-parse --verify origin/main >/dev/null 2>&1; then
  READY=1
fi

if [ "$READY" -eq 1 ]; then
  echo "→ 已接入仓库，同步到远端最新"
  STAMP=$(date +%Y%m%d-%H%M%S)
  [ -f "$TARGET/project.config.json" ] && cp "$TARGET/project.config.json" "$TARGET/project.config.json.bak-$STAMP"
  git -C "$TARGET" fetch origin main
  # 单人项目：仓库是唯一真相，本地改动（多为工具自动改写 project.config.json）直接丢弃
  git -C "$TARGET" reset --hard origin/main
  RESULT=$?
else
  echo "→ 首次接入：初始化仓库并同步到最新"
  echo "   本地未提交的改动会被远端覆盖（会先备份 project.config.json）"
  printf "继续？[y/N] "
  read -r ok
  if [[ ! "$ok" =~ ^[Yy]$ ]]; then echo "已取消。"; read -r; exit 0; fi

  STAMP=$(date +%Y%m%d-%H%M%S)
  [ -f "$TARGET/project.config.json" ] && cp "$TARGET/project.config.json" "$TARGET/project.config.json.bak-$STAMP"

  git -C "$TARGET" init -q
  git -C "$TARGET" remote add origin "$REPO" 2>/dev/null || git -C "$TARGET" remote set-url origin "$REPO"
  git -C "$TARGET" fetch origin main
  git -C "$TARGET" reset --hard origin/main
  RESULT=$?
fi

echo
if [ $RESULT -eq 0 ]; then
  echo "✅ 更新完成，回微信开发者工具点「编译」。"
else
  echo "❌ 更新失败。"
  echo "若是认证错误：先在终端执行 gh auth login，或用 GitHub Desktop 登录一次再试。"
  echo "若提示本地有冲突改动：在项目目录执行 git reset --hard origin/main 后重试。"
fi
echo
echo "按回车关闭窗口。"
read -r
