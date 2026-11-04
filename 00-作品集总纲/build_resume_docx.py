# -*- coding: utf-8 -*-
"""
林楚朋 · 策划版简历 → DOCX 生成脚本
------------------------------------
为什么要脚本：简历内容会随项目事实变（卡数 / 用例数 / 链接触口），
手改 Word 必然出现"改了正文忘了改标题"的漂移。改内容只改本文件，重跑即可。

运行：
  ./.venv/Scripts/python.exe build_resume_docx.py
输出：
  同目录下  林楚朋-策划版简历-202611.docx
"""
import os
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "林楚朋-策划版简历-202611.docx")

FONT = "微软雅黑"
INK = RGBColor(0x1C, 0x24, 0x30)
INK2 = RGBColor(0x3B, 0x47, 0x57)
INK3 = RGBColor(0x6B, 0x77, 0x87)
RULE = "BFC5CF"

doc = Document()

# ---------- 页面 ----------
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
sec.top_margin = Cm(1.5)
sec.bottom_margin = Cm(1.4)
sec.left_margin = Cm(1.9)
sec.right_margin = Cm(1.9)

# ---------- 默认样式 ----------
normal = doc.styles["Normal"]
normal.font.name = FONT
normal.font.size = Pt(10)
normal.font.color.rgb = INK2
normal._element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
normal.paragraph_format.space_before = Pt(0)
normal.paragraph_format.space_after = Pt(2)
normal.paragraph_format.line_spacing = 1.22


def _font(run, size=10, bold=False, color=INK2, name=FONT):
    run.font.name = name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), name)


def rich(p, text, size=10, color=INK2, bold=False, mark=False):
    """支持 **加粗** 与 [[待核对内容]]（黄底）的简易富文本"""
    import re
    tokens = re.split(r"(\*\*.+?\*\*|\[\[.+?\]\])", text)
    for tk in tokens:
        if not tk:
            continue
        if tk.startswith("**") and tk.endswith("**"):
            r = p.add_run(tk[2:-2]); _font(r, size, True, color)
        elif tk.startswith("[[") and tk.endswith("]]"):
            r = p.add_run(tk[2:-2]); _font(r, size, bold, color)
            r.font.highlight_color = 7  # 黄色高亮，便于你定位待补内容
        else:
            r = p.add_run(tk); _font(r, size, bold, color)
    return p


def para(text="", size=10, color=INK2, bold=False, after=2, before=0, indent=0):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(before)
    if indent:
        p.paragraph_format.left_indent = Cm(indent)
    rich(p, text, size, color, bold)
    return p


def bullet(text, size=9.5):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.left_indent = Cm(0.55)
    p.paragraph_format.first_line_indent = Cm(-0.35)
    rich(p, text, size, INK2)
    return p


def section(title):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(9)
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(title)
    _font(r, 11, True, INK)
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "3")
    bottom.set(qn("w:color"), RULE)
    pBdr.append(bottom)
    pPr.append(pBdr)
    return p


# ================= 抬头 =================
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(1)
r = p.add_run("林楚朋")
_font(r, 21, True, INK)

para("**求职意向：系统策划 / 数值策划**　｜　23 岁　｜　男　｜　深圳 / 广州　｜　一周内到岗", 9.5, INK, after=1)
para("13774580768　｜　534056057@qq.com", 9.5, INK2, after=1)
para("在线试玩：https://muf-demo.pages.dev　｜　作品集 PDF：林楚朋-系统数值策划-作品集-202611.pdf", 9.5, INK2, after=6)

# ================= 个人概述 =================
section("个人概述")
para("湖南大学（985）软件工程毕业的转行策划。独立完成一款卡牌对战游戏的 **设计文档 → 数值建模 → 配表 → 规则引擎 → 可玩 Demo → 自动化验证** 全链路闭环，"
     "并已发布为网页版可直接试玩。此前任后端 / 数据开发工程师，能读懂程序与接口、评估实现成本，与程序和美术高效协作。确认转行后用作品而非宣言证明决心。", 9.8, INK, after=2)

# ================= 核心作品 =================
section("核心作品")
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(2)
rich(p, "**《万界归墟》M-UNIVERSE'S FIGHT**　｜　独立卡牌对战游戏 · 策划 + 程序　｜　2026.03 - 至今", 10, INK, True)

para("内容设计", 9.8, INK, True, before=2, after=1)
bullet("独立完成 **127 张卡** 的设计与数值配置：103 张常规卡 + 12 名统帅（三段成长线）+ 12 件军备；同名卡 ≤3、统帅阵营约束等构筑规则自洽。")
bullet("设计 8 套风格迥异的预组卡组与 3 场景新手教学；卡组编辑器支持导入 / 导出。")
bullet("机制深度举例：军营满 7 槽时的溢出替换决策、统帅同名升级、城池伤害锁链结算（减益免疫 / AOE 扩散 / 护盾全挡交互）——每个机制均有设计推导文档。")

para("数值设计", 9.8, INK, True, before=3, after=1)
bullet("费用-身材锚点：对标炉石 / LoR / MTG / 影之诗 / Marvel Snap 五款竞品实测，确认 `攻 + 血 = 2C + 1` 后再采用，而非照搬「行业标准」。")
bullet("机制定价表：给模型里没有定价的 10 个机制逐项估值并标注失效条件；AOE、城池直伤、法术护盾、锁链 ×N 单独建模。")
bullet("调参日志：完整记录 7 条被推翻的自我判断，其中包含一次「发现工具不可信 → 停掉调参、先重建可验证引擎」的转向。")

para("工程实现", 9.8, INK, True, before=3, after=1)
bullet("自研 JavaScript 规则引擎 v3.0：判定层与演出层分离（状态快照 + 事件重放），整局可被脚本重跑。")
bullet("测试体系：**163 条**规则用例全绿；600 局自动化对战 0 崩溃；**77 案**反证测试覆盖「测试假绿」风险；构建产物 6 段漂移校验。")
bullet("工具链：主表（Excel）为唯一卡牌数据源 → 构建脚本 → 引擎 / Demo 同步校验，配置即数据。")
para("交付物：网页版可直接试玩（首包 0.68MB）/ 20 页作品集 PDF / 机制与数值设计文档集", 9.3, INK3, before=2, after=2)

# ================= 项目经历 =================
section("项目经历")

p = doc.add_paragraph(); p.paragraph_format.space_after = Pt(1)
rich(p, "**企业级数据分类分级系统**　｜　项目负责人　｜　2024.12 - 2025.05", 9.8, INK, True)
bullet("独立完成业务调研与竞品分析，将模糊的合规需求（贴合《数据安全法》）提炼为可执行功能清单，主导架构与功能规划。")
bullet("设计「向导式可视化配置」交互方案：用户培训时长 2 小时 → 30 分钟（−75%）；上线首周用户主动使用率 80%。")
bullet("数据分类准确率稳定 95%+，累计处理文件超 1 万份；独立完成全栈开发与落地。")

p = doc.add_paragraph(); p.paragraph_format.space_before = Pt(4); p.paragraph_format.space_after = Pt(1)
rich(p, "**直饮水智能物联网管理项目**　｜　项目负责人　｜　2023.09 - 2024.01", 9.8, INK, True)
bullet("统筹整体业务流程规划与功能设计：重构运维工单流转规则，操作步骤 7 步 → 3 步，降低操作流失率。")
bullet("设计设备数据实时上报与异常自动告警机制：故障平均响应 48 小时 → 2 小时（−96%）。")

p = doc.add_paragraph(); p.paragraph_format.space_before = Pt(4); p.paragraph_format.space_after = Pt(1)
rich(p, "**福建闽东电力 · 计算机信创替换项目**　｜　产品专员（实习）　｜　2024.09 - 2025.01", 9.8, INK, True)
bullet("开展业务部门需求调研与访谈，将业务诉求转化为可落地的技术开发需求；参与交互逻辑优化与前端原型梳理。")
bullet("收集整理试用反馈、汇总问题清单，推动版本迭代。")

# ================= 工作经历 =================
section("工作经历")

p = doc.add_paragraph(); p.paragraph_format.space_after = Pt(1)
rich(p, "**深圳浩丰源科技**　｜　后端开发工程师　｜　2025.11 - 2026.02", 9.8, INK, True)
bullet("参与招投标合规风控 SaaS 后端开发：校验规则配置化、风险数据管理、资质巡检定时任务；开发维护 30+ 业务接口。")
bullet("复杂规则系统的工程实现经验。离职原因：短期外包项目，业务线于项目期末结束（合同期满）。")

p = doc.add_paragraph(); p.paragraph_format.space_before = Pt(4); p.paragraph_format.space_after = Pt(1)
rich(p, "**福建顶点软件**　｜　数据开发工程师　｜　2025.06 - 2025.10", 9.8, INK, True)
bullet("参与证券交易与清算系统（光大证券投保报送模块：日均 10 万+ 笔请求，上线后零重大故障）。")
bullet("高严谨度数据系统经验：SQL 性能优化、跨环境一致性校验（迁移周期 −40%、零故障上线 3 次）。")

para("2026.03 - 2026.09　家庭事务与个人方向调整；期间系统复盘职业方向并确认转入游戏行业，随后独立完成上述完整游戏作品。", 9.2, INK3, before=3, after=2)

# ================= 技能 =================
section("技能")
bullet("**策划 / 数值**：单卡价值评估 · 费用身材锚点 · 关键词定价 · 成长曲线 · 资源循环 · 平衡性验证 · 竞品对标")
bullet("**工具**：Excel / openpyxl（公式与数据透视）· SQL · Python（蒙特卡洛模拟、脚本化配表）· HTML（策划工具）")
bullet("**技术**：Java / Python / JavaScript；可独立完成引擎级原型，能评估功能实现成本、与程序无障碍对齐")
bullet("[[待核对：是否写 Unity 基础——你实际会到什么程度？]]", 9.2)

# ================= 游戏经历 =================
section("游戏经历")
bullet("卡牌对战品类深度玩家：[[待核对：填你段位 / 时长最有底气的那款（炉石 / 杀戮尖塔 / 影之诗等）]]")
bullet("对卡牌机制设计有系统思考：《万界归墟》的统帅升级、军营满替换等机制均有对标竞品的取舍分析（见设计文档）。")

# ================= 自我评价 =================
section("自我评价")
bullet("两段开发经历让我确认：技术是我做游戏的工具，不是终点；确认方向后用数月独立交付了完整的可玩游戏作品。")
bullet("证券级数据系统的严谨习惯（校验、回归、反证）迁移到了游戏规则设计——每个机制都经得起自动化测试。")
bullet("能写、能算、能落地：需求提炼、数值配置、引擎实现、测试验证一人闭环。")

# ---------- 属性 ----------
doc.core_properties.title = "林楚朋 - 系统/数值策划简历"
doc.core_properties.author = "林楚朋"
doc.core_properties.comments = "内容稿 v2 · 2026-11-04；标黄处待确认"

doc.save(OUT)
print("WROTE:", OUT)
