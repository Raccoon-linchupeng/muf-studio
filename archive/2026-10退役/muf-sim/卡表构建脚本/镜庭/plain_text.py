# -*- coding: utf-8 -*-
"""把《MUF-镜庭卡牌清单-v1.xlsx》改成**纯文本**：
   ① 所有单元格数字格式 = 文本（'@'）—— 你再编辑时不会把 "2/3" 变成日期、"−2.8" 变成别的
   ② 去掉数据校验（下拉）—— 不再拦截你输入列表以外的自定义值
   ③ 去掉条件格式（Δ 高亮）—— 不再自动改你的字色/底色

保留：内容、列宽、冻结窗格、自动筛选、表头加粗。
⚠️ 本脚本只做"格式"层面的修改，**不动任何单元格的值**，所以你手改过的内容不会被覆盖。

用法（在项目根目录执行）：
    python muf-sim/卡表构建脚本/镜庭/plain_text.py
"""
import sys
import openpyxl
from openpyxl.formatting.formatting import ConditionalFormattingList

P = sys.argv[1] if len(sys.argv) > 1 else "MUF-镜庭卡牌清单-v1.xlsx"

wb = openpyxl.load_workbook(P)

n = 0
for ws in wb.worksheets:
    for row in ws.iter_rows():
        for c in row:
            c.number_format = '@'      # ① 文本
            n += 1
    # ② 去掉数据校验
    ws.data_validations.dataValidation.clear()
    # ③ 去掉条件格式
    ws.conditional_formatting = ConditionalFormattingList()

wb.save(P)

wb2 = openpyxl.load_workbook(P)
print("已处理：", P)
print("  单元格数：%d（全部设为文本格式）" % n)
for ws in wb2.worksheets:
    print("  [%s] 校验=%d 条件格式=%d 冻结=%s 筛选=%s"
          % (ws.title, len(ws.data_validations.dataValidation),
             len(ws.conditional_formatting._cf_rules), ws.freeze_panes, ws.auto_filter.ref))
