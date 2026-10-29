import io
p='core/engine.js'
s=io.open(p,encoding='utf-8').read()

def rep(old,new,cnt=1):
    global s
    assert old in s, 'MISS: '+old[:80]
    s=s.replace(old,new,cnt)

# ① 栈结算后的去向（用户裁决 2026-10-29：结算后直接推进，不回旧拍）
rep("""      if (g.stackPass >= 2) {                       // ⭐ 2026-10-28：连续两次过牌才结算（双方各一次）
        // ⭐ 2026-10-11 修：栈的结算**只管栈**。战斗是否结算由「该拍的结算条件」决定
        //    （拍 7 = 连续两次过牌，见 stepCombat case 7）—— 不再在这里"顺手"把战斗也结算掉。
        //    修前：`settleCombat = (beat===7 && atkPassed)` → 拍 7 只要有人在栈上过牌，
        //    栈与战斗**一次性**结算，剩下的那一方**再也拿不到自己的拍 7 窗口**
        //    （用户实测原话："这里法术栈结算后，就直接结算攻击与格挡，哪里还可以再行动一次…"）。
        var curBeat = g.combat ? g.combat.beat : -1;
        resolveStack(g);
        if (g.winner !== null) return;
        if (g.combat) {
          g.combat.beat = g.combat.afterStack;
          // 回到该去的拍，把行动权交回该拍的行动方；
          // 唯独「本来就在拍 7」= 留在拍 7，行动权沿用 endAction 的结果（攻守交替，**不重置**）。
          if (curBeat !== 7) g.active = (g.combat.beat === 2 || g.combat.beat === 5) ? g.combat.def.idx : g.combat.att.idx;
        } else { g.active = 1 - g.stackCaster; g.passCount = 0; }
        return;
      }""",
"""      if (g.stackPass >= 2) {                       // ⭐ 2026-10-28：连续两次过牌才结算（双方各一次）
        // ⭐ 2026-10-29 用户裁决（回跳 bug 定稿）：栈结算后**直接按拍序推进**，不回 afterStack。
        //    · 拍 2 的响应链结算完 → 进攻方摆人（拍 3）
        //    · 拍 3/5/7 的响应链结算完 → 战斗伤害 → 战斗结束（行动权归防守方）
        //    · 行动环节的响应链结算完 → 轮到对手的完整行动段
        resolveStack(g);
        if (g.winner !== null) return;
        if (g.combat) {
          if (g.combat.afterStack === 2) {
            g.combat.beat = 3; g.active = g.combat.att.idx;
            log(g, '【拍 3】轮到进攻方摆人上战场'); return;
          }
          combatPrestrike(g, g.combat);
          resolveStack(g, true);                    // defer 技能（火攻等）此刻随 pairs 求值
          if (g.winner !== null) { g.combat = null; return; }
          resolveCombat(g, g.combat);
          if (g.winner === null) finishCombat(g);
          return;
        }
        g.active = 1 - g.stackCaster; g.passCount = 0;
        return;
      }""")

# ② WHY_TEXT：turn 条目
rep("""  other:     { tag: '不可打出', text: '现在不满足打出条件' }""",
"""  turn:      { tag: '还没轮到你', text: '等对手的行动段结束（或过牌）' },
  other:     { tag: '不可打出', text: '现在不满足打出条件' }""")

io.open(p,'w',encoding='utf-8',newline='').write(s)
print('step advance ok')
