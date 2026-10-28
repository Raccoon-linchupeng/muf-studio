/* 三裁决探针 v2：织镜入栈 / 拍 7 跳过 / 决斗 */
const path=require('path'),fs=require('fs');
const J=require('./jsdom_loader');
const HTML=fs.readFileSync(path.join(__dirname,'demo','index.html'),'utf8');
const fails=[];const chk=(ok,m)=>{console.log((ok?'✅ ':'❌ ')+m);if(!ok)fails.push(m);};
require('./data/slice_v1.js');
require('./core/engine.js');
const M=globalThis.MUF;
// ⭐ 2026-10-29：whyNot 有 turn 检查 → 探针直调 humanPlayAI/aiSupply 时临时切 active（仅探针豁免）
(function(){
  const _hpa=M.humanPlayAI;
  M.humanPlayAI=function(g,p,c,t,slot,opts){const a0=g.active;g.active=p.idx;try{return _hpa(g,p,c,t,slot,opts);}finally{g.active=a0;}};
  const _sup=M.humanSupply;
  M.humanSupply=function(g,tier,t){const p=g.players[g.human];const a0=g.active;g.active=p.idx;try{return _sup(g,tier,t);}finally{g.active=a0;}};
})();

let uid=100;
function scene(fac){const g=M.newGame({seed:9,human:0,p0:fac,p1:fac==='SD'?'GD':'SD'});
 g.phase='action';g.active=0;g.token=0;g.attacksLeft=1;g.opening=null;g.human=0;
 [g.players[0],g.players[1]].forEach(p=>{p.energy=0;p.hand=[];p.bench=[];p.deck=[];p.discard=[];});
 g.players[0].energy=99;return g;}
const inst=(P,id,kind)=>{const c={uid:uid++,def:(kind==='commander'?M.CMDR:M.CARD)[id],cardId:id,owner:P.idx,kind:kind||'unit'};P.hand.push(c);return c;};
function declareAndToBeat3(g){ g.phase='action'; g.attacksLeft=1; g.token=0; g.active=0; M.humanDeclare(g); M.pass(g,g.players[1]); M.step(g,null); M.step(g,null); g.pending={type:'attack'}; g.active=0; }

/* A. 织镜入栈 */
{ const g=scene('MZ'),P=g.players[0];
  const mc=inst(P,'MC-01','commander');M.humanPlayAI(g,P,mc,[]);
  const atkC=inst(P,'SD-23');M.humanPlayAI(g,P,atkC,[]);
  const atkU=M.benchUnits(P).find(u=>u.cardId==='SD-23');
  declareAndToBeat3(g);
  const ok=M.humanCommitAttack(g,[atkU.uid],[],{});
  const st=g.stack.filter(x=>/织镜/.test(x.skillName||''));
  chk(ok&&st.length===1,'织镜 入栈（1 条，Lv1 ×1）');
  const tgt=M.allUnits(P).find(u=>u.cardId==='SD-23');
  // ⭐ 2026-10-28：栈要双方各过一次牌才结算
  for (let i=0;i<4 && M.liveStack(g);i++){ M.pass(g,g.players[g.active]); M.step(g,null); }
  chk(tgt.atk>=1&&M.allUnits(P).find(u=>u.cardId==='SD-23').hp>=4,'织镜结算后目标获得加成');
  chk(P.weaveCount===1,'weaveCount 结算时 +1（='+P.weaveCount+'）');
}
/* B. 拍 7 跳过 */
{ const g=scene('CB'),P=g.players[0],O=g.players[1];
  const atkC=inst(P,'SD-23');M.humanPlayAI(g,P,atkC,[]);
  O.energy=99;const f=inst(O,'GD-01');M.humanPlayAI(g,O,f,[]);
  const city0=O.cityHp;
  declareAndToBeat3(g);
  const atkU=M.benchUnits(P).find(u=>u.cardId==='SD-23');
  M.humanCommitAttack(g,[atkU.uid],[],{});
  const atkList=g.combat.attackers.map(a=>({attackerUid:a.uid,blockerUid:null}));
  M.humanCommitBlock(g,atkList);                       // 防守方确认防守（空配对、无动作）
  chk(g.combat===null,'防守方无操作 → 跳过拍 7 直接结算（combat 已收）');
  chk(O.cityHp<city0,'未格挡伤害兑现（城池 '+city0+'→'+O.cityHp+'）');
}
/* B2. 有动作 → 拍 7（白盒：直接置 defActed，绕开跨回合时序干扰） */
{ const g=scene('CB'),P=g.players[0],O=g.players[1];
  const atkC=inst(P,'SD-23');M.humanPlayAI(g,P,atkC,[]);
  declareAndToBeat3(g);
  const atkU=M.benchUnits(P).find(u=>u.cardId==='SD-23');
  M.humanCommitAttack(g,[atkU.uid],[],{});
  g.combat.defActed = true;                              // 模拟"防守方摆了格挡/打了法术"
  const atkList=g.combat.attackers.map(a=>({attackerUid:a.uid,blockerUid:null}));
  M.humanCommitBlock(g,atkList);
  chk(g.combat && g.combat.beat === 7, '有动作 → 拍 7 照旧（beat=' + (g.combat?g.combat.beat:'已结算') + '）');
  if (g.combat) {
    M.humanPass(g,P); M.step(g,null);                    // 进攻方过牌 = 过牌② → 结算
    chk(g.combat === null, '拍 7 进攻方过牌 → 结算');
  }
}
/* C. 决斗：指定敌军营单位强制格挡 */
{ const g=scene('GD'),P=g.players[0],O=g.players[1];
  const dcard=Object.keys(M.CARD).find(id=>(M.CARD[id].keywords_list||[]).includes('决斗'));
  const atkC=inst(P,dcard);M.humanPlayAI(g,P,atkC,[]);
  const atkU=M.benchUnits(P).find(u=>u.cardId===dcard);
  O.energy=99;const foe=inst(O,'SD-15');M.humanPlayAI(g,O,foe,[]);
  const bu=M.benchUnits(O)[0];
  declareAndToBeat3(g);
  M.humanCommitAttack(g,[atkU.uid],[{attackerUid:atkU.uid,blockerUid:bu.uid}],{});
  const atkList=g.combat.attackers.map(a=>({attackerUid:a.uid,blockerUid:null}));
  M.humanCommitBlock(g,atkList);                       // 防守方无动作
  const onField=M.fieldUnits(O).some(u=>u.uid===bu.uid);
  chk(onField,'决斗：敌军营单位被拉上战场对位（强制格挡生效）');
}
console.log('\n'+(fails.length?'❌ 硬失败 '+fails.length+' 条':'✅ 全部通过'));
process.exit(fails.length?1:0);
