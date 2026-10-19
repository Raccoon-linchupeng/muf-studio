# -*- coding: utf-8 -*-
"""
MUF 引擎 · 第 0 步：数据层导出器
=================================
唯一数据源：E:\\Desktop\\M-UNIVERSE'S FIGHT\\MUF-完整卡牌清单-v1.xlsx（6 表）
输出：      tools/muf-engine/data/muf_data.json

设计约束（来自《02-数值与评估/MUF-引擎化启动评估-v1.md》§五）：
  - "规则内核与表现层彻底分开" → 本脚本只产出【纯数据】，不含任何规则逻辑。
  - 未来 Unity / Godot 可复用同一份 JSON，网页端亦同。
  - 规则口径与开关**不在这里**，集中在同目录 params.json。

用法：
  python export_data.py            # 导出
  python export_data.py --check    # 导出并打印摘要

路径推导：本脚本位置 = <项目根>/tools/muf-engine/ → 项目根 = 上两级。
"""

import os
import sys
import json
import re
import argparse
from datetime import datetime

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))           # tools/muf-engine -> tools -> <项目根>
XLSX = r"E:\Desktop\M-UNIVERSE'S FIGHT\MUF-完整卡牌清单-v1.xlsx"   # 主表：唯一权威卡牌源
OUT_DIR = os.path.join(HERE, "data")
OUT = os.path.join(OUT_DIR, "muf_data.json")

# 阵营 → 英文代码（与 ID 前缀一致）
FACTION_CODE = {"沙河王座": "SD", "苍穹神域": "GD", "赤壁": "CB", "镜庭": "MZ"}


# ---------- 小工具 ----------
def norm(v):
    """去空白；空串 → None。"""
    if v is None:
        return None
    if isinstance(v, str):
        s = v.strip()
        return s if s else None
    return v


def num(v):
    """尽量转数值；转不动就原样返回。"""
    v = norm(v)
    if v is None:
        return None
    if isinstance(v, bool):
        return v
    if isinstance(v, (int, float)):
        return int(v) if isinstance(v, float) and v.is_integer() else v
    try:
        f = float(v)
        return int(f) if f.is_integer() else f
    except (TypeError, ValueError):
        return v


def split_kw(s):
    """关键词串 → 列表（顿号/逗号/斜杠/空格 分隔）。"""
    if not s:
        return []
    return [x for x in re.split(r"[、,，/／\s]+", s.strip()) if x]


def rows_of(ws, min_row=2):
    return [r for r in ws.iter_rows(min_row=min_row, values_only=True) if norm(r[0])]


# ---------- 各表解析 ----------
def parse_cards(wb):
    ws = wb["常规卡"]
    out = []
    for r in rows_of(ws):
        faction = norm(r[0])
        out.append({
            "id": norm(r[1]),
            "faction": faction,
            "faction_code": FACTION_CODE.get(faction),
            "name": norm(r[2]),
            "cost": num(r[3]),
            "type": norm(r[4]),            # 单位 / 法术
            "spell_speed": norm(r[5]),     # 瞬时 / 同步 / 行动（单位为空）
            "atk": num(r[6]),
            "hp": num(r[7]),
            "keywords": norm(r[8]),
            "keywords_list": split_kw(norm(r[8])),
            "effect": norm(r[9]),
            "flavor": norm(r[10]),
            "status": norm(r[11]),         # 已设计 / 衍生
            "vp_total": num(r[12]),
            "vp_budget": num(r[13]),
            "delta": num(r[14]),
        })
    return out


def parse_commanders(wb):
    ws = wb["统帅"]
    groups, order = {}, []
    for r in rows_of(ws):
        cid = norm(r[1])
        if cid not in groups:
            faction = norm(r[0])
            groups[cid] = {
                "id": cid,
                "faction": faction,
                "faction_code": FACTION_CODE.get(faction),
                "name": norm(r[2]),
                "cost": num(r[3]),
                "levels": [],
            }
            order.append(cid)
        groups[cid]["levels"].append({
            "level": norm(r[4]),           # Lv1 / Lv2 / Lv3
            "stats": norm(r[5]),           # 如 "5/5"
            "atk_gain": num(r[6]),
            "hp_gain": num(r[7]),
            "vp_stats": num(r[8]),
            "vp_keywords": num(r[9]),
            "vp_extra": num(r[10]),
            "vp_total": num(r[11]),
            "vp_budget": num(r[12]),
            "delta": num(r[13]),
            "ability": norm(r[14]),
            "upgrade_cond": norm(r[15]),
        })
    return [groups[c] for c in order]


def parse_armaments(wb):
    ws = wb["军备值选项"]
    out = []
    for r in rows_of(ws):
        faction = norm(r[0])
        out.append({
            "faction": faction,
            "faction_code": FACTION_CODE.get(faction),
            "tier": num(r[1]),             # 1 / 2 / 3
            "supply_cost": num(r[2]),      # 1 / 2 / 3 军备值
            "type": norm(r[3]),
            "spell_speed": norm(r[4]),
            "name": norm(r[5]),
            "effect": norm(r[6]),
            "vp_total": num(r[7]),
            "vp_budget": num(r[8]),
            "delta": num(r[9]),
            "loss_pct": norm(r[10]),
            "hook": norm(r[11]),
            "note": norm(r[12]),
        })
    return out


def parse_sheet_raw(wb, name):
    """整表原样导出（用于费用曲线 / 口径参考这类混合表）。"""
    ws = wb[name]
    return [[norm(c) for c in r] for r in ws.iter_rows(values_only=True)]


# ---------- 主流程 ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="导出后打印摘要")
    args = ap.parse_args()

    if not os.path.exists(XLSX):
        sys.exit(f"[×] 主表不存在：{XLSX}")

    wb = openpyxl.load_workbook(XLSX, data_only=True)

    cards = parse_cards(wb)
    commanders = parse_commanders(wb)
    armaments = parse_armaments(wb)
    cost_curve = parse_sheet_raw(wb, "费用曲线")
    reference = parse_sheet_raw(wb, "口径参考")

    data = {
        "meta": {
            "schema_version": "1.0",
            "exported_at": datetime.now().isoformat(timespec="seconds"),
            "source_xlsx": XLSX,
            "generator": "tools/muf-engine/export_data.py",
            "note": "纯数据层，不含规则；规则口径与开关见同目录 params.json",
            "counts": {
                "cards": len(cards),
                "cards_playable": sum(1 for c in cards if c["status"] == "已设计"),
                "cards_token": sum(1 for c in cards if c["status"] == "衍生"),
                "commanders": len(commanders),
                "armaments": len(armaments),
            },
        },
        "cards": cards,
        "commanders": commanders,
        "armaments": armaments,
        "cost_curve": cost_curve,
        "reference": reference,
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"[√] 已导出 → {OUT}")
    print(f"    卡牌 {len(cards)}（可入构筑 {data['meta']['counts']['cards_playable']} / 衍生 {data['meta']['counts']['cards_token']}）")
    print(f"    统帅 {len(commanders)}（共 {sum(len(c['levels']) for c in commanders)} 级）")
    print(f"    军备选项 {len(armaments)}")

    if args.check:
        by_fac = {}
        for c in cards:
            by_fac[c["faction"]] = by_fac.get(c["faction"], 0) + 1
        print("    卡牌按阵营：", by_fac)
        # 抽查两张
        for pid in ("SD-01", "MZ-24"):
            hit = next((c for c in cards if c["id"] == pid), None)
            if hit:
                print(f"    抽查 {pid}: {hit['name']} {hit['cost']}费 {hit['type']} Δ={hit['delta']}")


if __name__ == "__main__":
    main()
