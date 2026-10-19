# -*- coding: utf-8 -*-
"""md 交付前自检：HTML 实体损坏 / 乱码标记 / 可疑英文串"""
import re, sys, html, io, os

PATS = [
    (r'&#x[0-9A-Fa-f]+;', 'HTML 实体(hex)'),
    (r'&#\d+;', 'HTML 实体(dec)'),
    (r'\[gMASK\]|\[MASK\]|\[sMASK\]|\[MASK\]', 'MASK 乱码'),
    (r'javascript:void', 'javascript:void'),
    (r'\b[Xx][Oo]\b', 'XO'),
    (r'aruhsize|Negro|Trait|Jiang', '已知乱码串'),
]

def scan(path, fix=False):
    with io.open(path, encoding='utf-8') as f:
        s = f.read()
    bad = 0
    for p, name in PATS:
        for m in re.finditer(p, s):
            bad += 1
            print('  [%-16s] %s' % (name, s[max(0, m.start()-40):m.end()+40].replace('\n', ' ')))
    if bad and fix:
        prev = s
        s = html.unescape(s)
        for p, _ in PATS[:2]:
            s = re.sub(p, '', s)
        if s != prev:
            with io.open(path, 'w', encoding='utf-8') as f:
                f.write(s)
            print('  -> 已修复并写回')
    print('%s: %d 处' % (os.path.basename(path), bad))
    return bad

if __name__ == '__main__':
    total = 0
    for p in sys.argv[1:]:
        total += scan(p, fix=True)
    print('TOTAL', total)
