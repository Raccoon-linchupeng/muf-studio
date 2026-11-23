# -*- coding: utf-8 -*-
"""一键：改完数据源 → 重建主表 → 回填公式缓存 → 写回。

解决「用户开着 xlsx 时 build.py / recalc.py 写不进原文件」的问题：
全程只对临时文件操作，最后用 shutil.copyfile 一次性覆盖。

用法:
    python rebuild.py            # 完整流程
    python rebuild.py --dry      # 只构建到临时文件，不写回

前置：本机无 LibreOffice → recalc 走 formulas 引擎（已装）。
"""
import os, sys, shutil, subprocess, json, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
PY = sys.executable
TMP = os.path.abspath(os.path.join(HERE, "..", "..", ".workbuddy", "tmp"))
TMP_XLSX = os.path.join(TMP, "master_build.xlsx")
MASTER = r"E:\Desktop\M-UNIVERSE'S FIGHT\MUF-完整卡牌清单-v1.xlsx"

RECALC_CANDIDATES = [
    r"C:\Users\林.DESKTOP-M8I1KVG\.workbuddy\plugins\cache\workbuddy-builtin\sheetagent"
    r"\5.7.6-wb.40409493.g306add2a.h2bbe757cd444\skills\excel-generation\scripts\recalc.py",
]


def find_recalc():
    for p in RECALC_CANDIDATES:
        if os.path.exists(p):
            return p
    # 兜底：扫插件缓存里所有版本的 recalc.py。
    # ⚠️ 2026-11-21 修：插件目录从 `sheetagent/.../excel-generation` 改成了
    #    `workbuddy-sheetagent/.../workbuddy-sheet-generation`，旧版只扫前者 ⇒ 找不到
    #    ⇒ 主表写回整个被跳过（改动静默丢失）。
    base = r"C:\Users\林.DESKTOP-M8I1KVG\.workbuddy\plugins\cache\workbuddy-builtin"
    hits = []
    if os.path.isdir(base):
        for pkg in os.listdir(base):
            root = os.path.join(base, pkg)
            if not os.path.isdir(root):
                continue
            for ver in os.listdir(root):
                for sk in ("excel-generation", "workbuddy-sheet-generation"):
                    p = os.path.join(root, ver, "skills", sk, "scripts", "recalc.py")
                    if os.path.exists(p):
                        hits.append(p)
    if hits:
        return sorted(hits)[-1]
    return None


def run(cmd, env=None, cwd=None):
    e = dict(os.environ)
    if env:
        e.update(env)
    r = subprocess.run(cmd, env=e, cwd=cwd, capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def main():
    dry = "--dry" in sys.argv
    os.makedirs(TMP, exist_ok=True)

    print("[1/4] 重建主表 → 临时文件")
    if os.path.exists(TMP_XLSX):
        os.remove(TMP_XLSX)
    rc, out = run([PY, os.path.join(HERE, "build.py")], env={"MUF_OUT": TMP_XLSX}, cwd=HERE)
    print("      " + out.strip().replace("\n", "\n      "))
    if rc != 0 or not os.path.exists(TMP_XLSX):
        print("!! 构建失败"); sys.exit(1)

    print("[2/4] 回填公式缓存值")
    recalc = find_recalc()
    if not recalc:
        print("!! 找不到 recalc.py"); sys.exit(1)
    rc, out = run([PY, recalc, TMP_XLSX])
    try:
        j = json.loads(out)
        print("      status=%s errors=%s formulas=%s engine=%s"
              % (j.get("status"), j.get("total_errors"), j.get("total_formulas"), j.get("engine")))
        if j.get("status") != "success" or j.get("total_errors"):
            print("!! 重算未完全成功：", out[:400]); sys.exit(1)
    except Exception:
        print("      (原始输出)", out[:400])

    print("[3/4] 回读校验")
    import openpyxl
    wb = openpyxl.load_workbook(TMP_XLSX, data_only=True)
    for t, key in (("统帅", "总VP"), ("常规卡", "Δ")):
        ws = wb[t]
        hdr = [ws.cell(1, c).value for c in range(1, ws.max_column + 1)]
        if key not in hdr:
            continue
        i = hdr.index(key) + 1
        vals = [ws.cell(r, i).value for r in range(2, ws.max_row + 1)]
        print("      %s.%s：%d/%d 行有缓存值" % (t, key, len([v for v in vals if v is not None]), len(vals)))
    print("      常规卡 %d 行 / 统帅 %d 行 / 军备值 %d 行"
          % (wb["常规卡"].max_row - 1, wb["统帅"].max_row - 1, wb["军备值选项"].max_row - 1))

    if dry:
        print("[4/4] --dry：不回写。新表在 %s" % TMP_XLSX)
        return

    print("[4/4] 写回主表")
    try:
        shutil.copyfile(TMP_XLSX, MASTER)
    except PermissionError:
        # 退路：手工覆盖（对某些共享锁有效）
        try:
            with open(TMP_XLSX, "rb") as fi, open(MASTER, "wb") as fo:
                fo.write(fi.read())
        except PermissionError:
            print()
            print("!! 主表被占用，无法写入：%s" % MASTER)
            print("!! 请关闭 Excel / 预览器后重跑：python rebuild.py")
            print("!! 已重建好的表在：%s" % TMP_XLSX)
            sys.exit(2)
    print("      OK → %s (%d bytes)" % (MASTER, os.path.getsize(MASTER)))


if __name__ == "__main__":
    main()
