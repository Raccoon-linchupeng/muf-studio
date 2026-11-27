# -*- coding: utf-8 -*-
"""MUF · BGM v2 生成器（2026-11-27）

把「归墟 BGM」八首按选段裁成游戏循环，统一响度，编码成 mp3，并生成
`data/bgm_v1.js`（base64，供 demo 单文件 / 发布构建外置）。

用法：
    python tools/muf-engine/make_bgm_v2.py
    python tools/muf-engine/make_bgm_v2.py --src "D:/somewhere/归墟BGM"

口径：
    · 01/02/03/04/05/06 → 64kbps 单声道（氛围/中频，体积优先）
    · 07/08             → 96kbps 立体声（这两首的宽度是设计的一部分）
    · 目标响度 -16 LUFS；04/05 是 LRA 2.1/2.6 的“一直很满”，取 -17 LUFS
    · 真峰值 -1.5 dBTP；30ms 淡入淡出防爆音（循环点仍建议在编辑器里做 1–2 小节交叉淡化）
"""
import argparse
import base64
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT_JS = os.path.join(ROOT, 'data', 'bgm_v1.js')
SRC_DEFAULT = r'C:\Users\林.DESKTOP-M8I1KVG\Doubao\chats\2026-11-27\new-chat\归墟BGM'

# key / 源文件 / 起始秒 / 循环长度 / 目标 LUFS / 声道 / 码率
TRACKS = [
    dict(key='home', file='01_寂静环带.mp3',          start=2,   dur=60, target=-16, ch=1, br='64k', note='首页'),
    dict(key='sd',   file='02_千柱之城.mp3',          start=136, dur=60, target=-16, ch=1, br='64k', note='沙河'),
    dict(key='gd',   file='08_归墟之门.mp3',          start=28,  dur=60, target=-16, ch=2, br='96k', note='苍穹'),
    dict(key='cb',   file='03_第七码头的证词.mp3',    start=20,  dur=60, target=-16, ch=1, br='64k', note='赤壁'),
    dict(key='mz',   file='04_圣骸礼拜堂.mp3',        start=0,   dur=48, target=-17, ch=1, br='64k', note='镜庭'),
    dict(key='jr1',  file='07_恶魔的邀舞.mp3',        start=137, dur=60, target=-16, ch=2, br='96k', note='征途 1–3'),
    dict(key='jr2',  file='05_铁与汗.mp3',            start=77,  dur=60, target=-17, ch=1, br='64k', note='征途 4–6'),
    dict(key='jr3',  file='06_废土街区第三区.mp3',    start=20,  dur=60, target=-16, ch=1, br='64k', note='征途 7'),
]

FFMPEG = 'ffmpeg'


def run(cmd):
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       text=True, encoding='utf-8', errors='replace')
    if p.returncode != 0:
        raise RuntimeError('命令失败：%s\n%s' % (' '.join(cmd), p.stderr[-2000:]))
    return p


def cut(src, tr, wav):
    fade_out = max(0.0, tr['dur'] - 0.03)
    af = ('afade=t=in:st=0:d=0.03,afade=t=out:st=%.3f:d=0.03' % fade_out)
    # ⚠️ -ss 必须放在 -i 之前（输入 seek）：放 -i 之后会让输出 PTS 从 start 开始，
    #    afade 的 st=59.97 落在 PTS 136 之前 ⇒ 整段从第 0 秒就被淡出成静音。
    run([FFMPEG, '-y', '-ss', str(tr['start']), '-i', src, '-t', str(tr['dur']),
         '-af', af, '-ar', '44100', '-ac', str(tr['ch']), wav])


def measure(wav, target):
    af = ('loudnorm=I=%s:TP=-2.0:LRA=11:print_format=json' % target)
    p = run([FFMPEG, '-hide_banner', '-nostats', '-i', wav, '-af', af, '-f', 'null', '-'])
    text = p.stderr
    i, j = text.rfind('{'), text.rfind('}')
    if i < 0 or j <= i:
        raise RuntimeError('loudnorm 没有输出 JSON：\n' + text[-1200:])
    return json.loads(text[i:j + 1])


def encode(wav, out, tr, m):
    af = ('loudnorm=I=%s:TP=-2.0:LRA=11'
          ':measured_I=%s:measured_TP=%s:measured_LRA=%s:measured_thresh=%s:offset=%s:linear=true'
          % (tr['target'], m['input_i'], m['input_tp'], m['input_lra'],
             m['input_thresh'], m['target_offset']))
    run([FFMPEG, '-y', '-i', wav, '-af', af, '-ar', '44100', '-ac', str(tr['ch']),
         '-c:a', 'libmp3lame', '-b:a', tr['br'], out])


def verify(mp3):
    p = run([FFMPEG, '-hide_banner', '-nostats', '-i', mp3,
             '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    text = p.stderr
    s = text[text.rfind('Summary:'):]
    def grab(pat, default='?'):
        mm = re.search(pat, s)
        return mm.group(1) if mm else default
    return (grab(r'I:\s+(-?[\d.]+) LUFS'),
            grab(r'LRA:\s+(-?[\d.]+) LU'),
            grab(r'Peak:\s+(-?[\d.]+) dBFS'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=SRC_DEFAULT)
    args = ap.parse_args()
    if not os.path.isdir(args.src):
        print('❌ 找不到源目录：%s' % args.src)
        return 2
    tmp = tempfile.mkdtemp(prefix='muf_bgm_')
    rows = []
    entries = []
    try:
        for tr in TRACKS:
            src = os.path.join(args.src, tr['file'])
            if not os.path.isfile(src):
                print('❌ 缺文件：%s' % src)
                return 2
            wav = os.path.join(tmp, tr['key'] + '.wav')
            mp3 = os.path.join(tmp, tr['key'] + '.mp3')
            cut(src, tr, wav)
            m = measure(wav, tr['target'])
            encode(wav, mp3, tr, m)
            i, lra, tp = verify(mp3)
            data = base64.b64encode(io.open(mp3, 'rb').read()).decode('ascii')
            entries.append((tr['key'], data))
            rows.append((tr['key'], tr['note'], tr['dur'], tr['target'], i, lra, tp,
                         os.path.getsize(mp3) / 1024.0))
            print('  %-4s %-10s %3ds → I=%s LRA=%s TP=%s  %6.1fKB'
                  % (tr['key'], tr['note'], tr['dur'], i, lra, tp, rows[-1][-1]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    header = '''/* ⭐ BGM v2（2026-11-27）：8 条，按「首页 / 四城 / 征途三段」分配
 *   来源：用户提供的「归墟 BGM」组曲（AI 生成；商用授权口径待确认，见 README-测试者.md）
 *   处理：选段裁剪 → loudnorm（01/02/03/06/07/08 = -16 LUFS；04/05 = -17 LUFS）
 *         · TP -1.5 dBTP · 30ms 淡入淡出
 *   编码：01/02/03/04/05/06 = 64kbps 单声道 · 07/08 = 96kbps 立体声 · 44.1kHz
 *   分配：home=01 寂静环带 / sd=02 千柱之城 / gd=08 归墟之门 / cb=03 第七码头
 *         mz=04 圣骸礼拜堂 / jr1=07 恶魔的邀舞 / jr2=05 铁与汗 / jr3=06 废土街区
 *   ⚠️ 由 tools/muf-engine/make_bgm_v2.py 生成，不要手改。 */
window.MUF_BGM = {
'''
    body = ',\n'.join('  %s: "data:audio/mpeg;base64,%s"' % (k, v) for k, v in entries)
    js = header + body + '\n};\n'
    io.open(OUT_JS, 'w', encoding='utf-8', newline='\n').write(js)
    print('\n✅ 写入 %s（%.2f MB）' % (OUT_JS, os.path.getsize(OUT_JS) / 1048576.0))
    print('   %-4s %-10s %4s %7s %8s %6s %7s %9s' % ('key', 'slot', 'dur', 'target', 'I', 'LRA', 'TP', 'size'))
    for r in rows:
        print('   %-4s %-10s %3ds %7s %8s %6s %7s %8.1fKB' % r)
    return 0


if __name__ == '__main__':
    sys.exit(main())
