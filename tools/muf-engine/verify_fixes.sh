#!/usr/bin/env bash
# 反证驱动（必须用 bash 跑：本机 Node 起不了子进程）
#   对 verify_fixes.js 里每个案例：种 bug → 跑它声明的那个用例 → **判退出码**
#   退出码 != 0 = 测试抓住 bug（红）= 合格
#   退出码 == 0 = 测试仍绿 = 测试是瞎的，必须重写
# ⚠️ 别抓 emoji 判红，看退出码。
set -u
cd "$(dirname "$0")"
NODE="${MUF_NODE:-node}"
command -v "$NODE" >/dev/null 2>&1 || { echo "❌ 找不到 node：请把 node 放进 PATH，或用 MUF_NODE 指定路径"; exit 1; }

# 先确认基线是绿的（不种 bug 时该用例必须通过，否则反证没有意义）
echo "=== 基线自检 ==="
if ! "$NODE" card_test.js >/tmp/_vf_baseline.txt 2>&1; then
  echo "❌ 基线不是绿的 —— 源文件可能残留着上一次没还原干净的 bug，先修好再跑反证"
  tail -5 /tmp/_vf_baseline.txt
  exit 1
fi
echo "✅ 基线全绿（card_test 全通过）"
# ⚠️ 记录跑前指纹：跑完后必须逐字节一致 —— 这是"反证器不会污染源文件"的硬保证
# ⚠️⚠️ 必须**连 demo/index.html 一起**指纹（2026-10-15 补）：有的案（如 BC 草稿残影）
#     `file: DEMO` 直接改 demo/index.html —— 只盯 engine/ai 会漏掉它，
#     跑完表面"指纹一致"，其实 demo 还留着种进去的 bug（表现：`sync_demo --check` 忽然报过期）。
BEFORE=$(md5sum core/engine.js core/ai.js demo/index.html | awk '{print $1}' | tr '\n' ' ')

pass=0; redfail=0; greenfail=0; miss=0; obsolete=0; n=0
NCASE=$("$NODE" verify_fixes.js count)
for i in $(seq 0 $((NCASE - 1))); do
  n=$((n + 1))
  out=$("$NODE" verify_fixes.js "$i" 2>&1); rc=$?
  if [ $rc -ne 0 ]; then
    echo "[$i] ⚠️ 锚点未命中/出错：$out"
    "$NODE" verify_fixes.js restore >/dev/null 2>&1
    miss=$((miss + 1)); continue
  fi
  case "$out" in
    *"|| OBSOLETE ||"*)
      echo "[$i] ⏸ 已废弃（不计入不合格）：$(printf '%s' "$out" | awk -F' \\|\\| ' '{print $1}')"
      obsolete=$((obsolete + 1)); continue ;;
  esac
  name=$(printf '%s' "$out" | awk -F' \\|\\| ' '{print $1}')
  runner=$(printf '%s' "$out" | awk -F' \\|\\| ' '{print $2}')
  id=$(printf '%s' "$out" | awk -F' \\|\\| ' '{print $3}')

  # 种 bug 后跑该用例
  "$NODE" "$runner" "$id" >"/tmp/rev_$i.txt" 2>&1; trc=$?
  hit=$(grep -c '^[✅❌]' "/tmp/rev_$i.txt")
  # 命中用例数为 0 = 过滤没匹配到任何用例 → 反证无效
  if [ "$hit" -eq 0 ]; then
    echo "[$i] ⚠️ 用例「$id」未找到（命中 0 项）→ 反证无效"
    miss=$((miss + 1))
  elif [ $trc -ne 0 ]; then
    echo "[$i] ✅ 红 → 测试抓住  「$name」｜$id"
    redfail=$((redfail + 1))
  else
    echo "[$i] ❌ 仍绿！测试是瞎的 「$name」｜$id"
    greenfail=$((greenfail + 1))
  fi
  "$NODE" verify_fixes.js restore >/dev/null 2>&1
done

AFTER=$(md5sum core/engine.js core/ai.js demo/index.html | awk '{print $1}' | tr '\n' ' ')
echo "---------------------------------------------"
if [ "$BEFORE" = "$AFTER" ]; then
  echo "✅ 源文件指纹一致（跑完后与跑前逐字节相同 —— 反证器没污染源码）"
else
  echo "❌ 源文件被改动了！跑前=$BEFORE / 跑后=$AFTER  →  先核对 core/engine.js、core/ai.js、demo/index.html"
fi
echo "合计 $n 案：红(合格) $redfail ｜ 仍绿(不合格) $greenfail ｜ 无效 $miss ｜ 已废弃(不计) $obsolete"
[ $greenfail -eq 0 ] && [ $miss -eq 0 ] && echo "结论：全部反证通过 ✅" || echo "结论：存在问题，见上 ⚠️"
