# -*- coding: utf-8 -*-
"""美术试产：裁水印 → 3:4 卡面 → 卡面尺寸可读性对照表"""
import os
from PIL import Image, ImageDraw

BASE = r"E:\Desktop\M-UNIVERSE'S FIGHT\tools\muf-engine\mockups\art-trial-20261021"
OUT = os.path.join(BASE, "preview")
os.makedirs(OUT, exist_ok=True)

ITEMS = [
    ("CB-03", "系舟之索", os.path.join(BASE, "半写实厚涂数字绘画_暗调史诗卡牌立绘_Legends_of__2026-10-20T16-36-46.png")),
    ("CB-10", "锁而后焚", os.path.join(BASE, "半写实厚涂数字绘画_暗调史诗卡牌立绘_Legends_of__2026-10-20T16-36-44.png")),
    ("CB-26", "夜观天象", os.path.join(BASE, "半写实厚涂数字绘画_暗调史诗卡牌立绘_Legends_of__2026-10-20T16-37-10.png")),
    ("CB-22", "出师表", os.path.join(BASE, "cb22", "半写实厚涂数字绘画_暗调史诗卡牌立绘_Legends_of__2026-10-20T16-38-16.png")),
]

W, H = 1024, 1536
CARD_W, CARD_H = 134, 179  # demo 里 .card 宽 134
THUMB_SCALE = 3

cards = []
for cid, name, path in ITEMS:
    im = Image.open(path).convert("RGB")
    # 3:4 —— 从底部裁掉 171px，正好带走右下角工具水印
    im4 = im.crop((0, 0, W, 1365))
    im4.save(os.path.join(OUT, f"{cid}.png"))
    im4.resize((CARD_W * THUMB_SCALE, CARD_H * THUMB_SCALE), Image.LANCZOS).save(
        os.path.join(OUT, f"{cid}-card3x.png"))
    cards.append((cid, name, im4))

# 对照表：两行，上=1x 卡面尺寸，下=3x
PAD, LABEL_H = 24, 26
cell_w = CARD_W * THUMB_SCALE
sheet_w = PAD + (cell_w + PAD) * 4
row1_h = CARD_H + LABEL_H
row2_h = CARD_H * THUMB_SCALE + LABEL_H
sheet_h = PAD + row1_h + PAD + row2_h + PAD

sheet = Image.new("RGB", (sheet_w, sheet_h), (18, 22, 28))
d = ImageDraw.Draw(sheet)

for i, (cid, name, im4) in enumerate(cards):
    x = PAD + i * (cell_w + PAD)
    y1 = PAD
    t1 = im4.resize((CARD_W, CARD_H), Image.LANCZOS)
    sheet.paste(t1, (x, y1))
    d.text((x, y1 + CARD_H + 4), f"{cid} {name}  (1x {CARD_W}px)", fill=(200, 208, 218))

    y2 = PAD + row1_h + PAD
    t2 = im4.resize((CARD_W * THUMB_SCALE, CARD_H * THUMB_SCALE), Image.LANCZOS)
    sheet.paste(t2, (x, y2))
    d.text((x, y2 + t2.height + 4), f"{cid} {name} (3x)", fill=(200, 208, 218))

sheet_path = os.path.join(OUT, "_contact-sheet.png")
sheet.save(sheet_path)
print("OK", sheet_path, sheet.size)
