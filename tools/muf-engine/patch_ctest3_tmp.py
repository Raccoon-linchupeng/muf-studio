import io
p='card_test.js'
s=io.open(p,encoding='utf-8').read()

def rep(old,new,cnt=1):
    global s
    assert old in s, 'MISS: '+old[:80]
    s=s.replace(old,new,cnt)

# ① duel：格挡提到拍 5，拍 7 只过牌结算
rep("""  if (!M.commitAttack(g, s.P, [att.uid], [])) return false;
  flush(s);                                                   // 冲掉「攻击时」技能栈
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }])) return false;
  flush(s);                                                   // 冲掉「格挡时」技能栈
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);""",
"""  if (!M.commitAttack(g, s.P, [att.uid], [])) return false;
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }])) return false;
  flush(s);                                                   // ⭐ 2026-10-29：格挡+栈+战斗一起结算""")

# ② toBeat7：同上（去掉拍 4 排水，格挡提前）
rep("""  M.commitAttack(g, s.P, [att.uid], []);
  flush(s);
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }]);
  flush(s);
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  return g;""",
"""  M.commitAttack(g, s.P, [att.uid], []);
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }]);
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  return g;""")

# ③ fightMulti：同上
rep("""  if (!M.commitAttack(g, s.P, pairs.map(function (p) { return p[0].uid; }), [])) return null;
  s.order = g.combat.attackers.map(function (u) { return u.name; });   // 记下"从左到右"的实际顺序
  flush(s);                                        // ⚠️ 单位若带「攻击时」技能 → 卡在拍 4，必须先冲
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, pairs.map(function (p) { return { attackerUid: p[0].uid, blockerUid: p[1].uid }; }))) return null;
  flush(s);                                        // 同理，「格挡时」技能
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);""",
"""  if (!M.commitAttack(g, s.P, pairs.map(function (p) { return p[0].uid; }), [])) return null;
  s.order = g.combat.attackers.map(function (u) { return u.name; });   // 记下"从左到右"的实际顺序
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, pairs.map(function (p) { return { attackerUid: p[0].uid, blockerUid: p[1].uid }; }))) return null;
  flush(s);                                        // ⭐ 2026-10-29：格挡+栈+战斗一起结算""")

# ④ KW-拍5法术：改断言——防守方快速法术解掉唯一攻击者 → 栈结算+战斗一起 → 无攻击（城池不掉）✓
rep("""  var atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: null }));
  M.humanCommitBlock(g, atkList);            // 确认防守（无格挡）= 过牌①
  M.pass(g, s.P); M.step(g, null);           // 进攻方过牌② → 栈结算 + 战斗一起结算
  var settled = g.combat === null;
  return [beatBefore === 5 && played === true && inStack === 1 && settled && (s.O.cityHp < city0),
          '打前拍=' + beatBefore + '｜法术打出=' + played + '｜入栈 ' + inStack + ' 张｜确认防守后双方过牌 → '
          + (settled ? '栈+战斗一起结算 ✓' : '未结算 ✗') + '｜城池 ' + city0 + '→' + s.O.cityHp + '（未格挡攻击应兑现）'];""",
"""  var atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: null }));
  M.humanCommitBlock(g, atkList);            // 确认防守（无格挡）= 过牌①
  M.pass(g, s.P); M.step(g, null);           // 进攻方过牌② → 栈结算 + 战斗一起结算
  var settled = g.combat === null;
  var atkDead = !M.aliveUnits(s.P).some(u => u.uid === att.uid);
  return [beatBefore === 5 && played === true && inStack === 1 && settled && atkDead && s.O.cityHp === city0,
          '打前拍=' + beatBefore + '｜法术打出=' + played + '｜入栈 ' + inStack + ' 张｜确认防守后双方过牌 → '
          + (settled ? '栈+战斗一起结算 ✓' : '未结算 ✗') + '｜防守方快速法术解掉唯一攻击者 → 无攻击（城池 ' + city0 + '→' + s.O.cityHp + ' 不掉 ✓）'];""")

io.open(p,'w',encoding='utf-8',newline='').write(s)
print('ok')
