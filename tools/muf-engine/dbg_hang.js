/* 诊断：复现 ui_test 的驱动，在"状态原地打转"时 dump 完整状态 */
const fs = require('fs'), path = require('path'), vm = require('vm');
function mkEl(tag){const el={tagName:tag,style:{},className:'',textContent:'',innerHTML:'',children:[],attrs:{},value:'',disabled:false,onclick:null,appendChild(c){this.children.push(c);return c;},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k]===undefined?null:this.attrs[k];},querySelectorAll(){return [];},addEventListener(){}};return el;}
const EL={};
global.document={getElementById(id){if(!EL[id])EL[id]=mkEl('div');return EL[id];},createElement(t){return mkEl(t);},querySelectorAll(){return[];}};
global.window=global; global.alert=function(){}; global.location={href:''};
require('./data/slice_v1.js'); require('./core/engine.js'); require('./core/ai.js');
const html=fs.readFileSync(path.join(__dirname,'demo/index.html'),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
vm.runInThisContext(scripts[scripts.length-1],{filename:'demo-ui.js'});

function confirmAtkUI(){const g=global.g,me=g.players[g.human];global.ui.attackers={};const us=global.M.aliveUnits(me).filter(u=>u.atk>0||global.M.hasAttackTrigger(u)).slice(0,5);us.forEach(u=>{global.ui.attackers[u.uid]=true;});global.confirmAttack();}
function playWithTargets(c){global.ui.mode='target';global.ui.spell=c;global.ui.tgt=[];(global.M.groups(global.g,global.g.players[global.g.human],c.def.id)||[]).forEach(x=>x.pool.slice(0,x.grp.n||1).forEach(u=>global.ui.tgt.push(u.uid)));global.confirmTargets();}
function markSpell(g){g.__spellTried=(g.__spellTried||0)+1;}
function playedSpellIn(g){return (g.__spellTried||0)>3;}

const TARGET = parseInt(process.argv[2]||'0',10);   // 想看的第 N 次卡死（从0计）
const SCAN = parseInt(process.argv[3]||'60',10);
let hangSeen = 0;
for(let s=0;s<SCAN;s++){
  global.restart(s%2?'GD':'SD');
  let gd=0,lastSig='',repeat=0,acts=[],hit=false,ring=[];
  ring.push=function(x){Array.prototype.push.call(this,x); if(this.length>10)this.shift();};
  function snap(){const gg=global.g,mm=gg.players[gg.human];return 'sup='+mm.supply+' en='+mm.energy+'/'+mm.energyCap+' hand='+mm.hand.length+' bench='+mm.bench.filter(Boolean).length+' field='+mm.field.filter(Boolean).length+' pc='+gg.passCount+' pd='+JSON.stringify(gg.pending);}
  while(true){
    const g=global.g;
    if(!g||g.winner!==null)break;
    if(gd++>900)break;
    const pd=g.pending;
    if(!pd){global.M.run(g,global.MUF_AI);continue;}
    if(pd.type==='opening'){global.confirmOpening();continue;}
    ring.push(snap());
    const sig=pd.type+'|'+(pd.combat||'')+'|'+g.phase+'|'+g.active+'|'+g.stack.length+'|'+g.players[g.human].hand.length;
    if(sig===lastSig){repeat++;}else{repeat=0;lastSig=sig;}
    if(pd.type==='action'&&g.active!==g.human){acts.push('healRun');repeat=0;lastSig='';global.M.run(g,global.MUF_AI);continue;}
    if(repeat>=4){
      if(hangSeen===TARGET){
        const me=g.players[g.human],foe=g.players[1-g.human];
        console.log('=== 第 '+s+' 局 · 卡死点 ===');
        console.log('sig =',sig,' repeat =',repeat);
        console.log('pending =',JSON.stringify(pd));
        console.log('phase =',g.phase,' active =',g.active,' human =',g.human,' token =',g.token,' attacksLeft =',g.attacksLeft);
        console.log('passCount =',g.passCount,' stack =',g.stack.length,' turn =',g.turn,' combat =',g.combat?JSON.stringify({beat:g.combat.beat,att:g.combat.att.idx,def:g.combat.def.idx,defPassed:g.combat.defPassed,atkPassed:g.combat.atkPassed}):'null');
        console.log('me: supply =',me.supply,' energy =',me.energy,'/',me.energyCap,' cityHp =',me.cityHp);
        console.log('me.hand =',me.hand.map(c=>c.cardId+':'+c.def.name+'('+c.def.cost+')').join(', '));
        console.log('me.bench =',me.bench.map(u=>u.cardId+' '+u.atk+'/'+u.hp).join(', ')||'(空)');
        console.log('me.field =',me.field.filter(Boolean).map(u=>u.cardId).join(', ')||'(空)');
        console.log('me.deck =',me.deck.length,'discard =',me.discard.length);
        console.log('foe.cityHp =',foe.cityHp,'foe.bench =',foe.bench.filter(Boolean).length);
        // 军备选项明细
        const tiers=[1,2,3];
        tiers.forEach(t=>{const a=global.M.armInst(me,t);if(a)console.log('  军备 '+t+'费: '+a.def.name+' cost='+a.def.cost+' type='+a.def.type+' canPlay='+global.M.canPlay(g,me,a)+' needTargets='+global.M.needTargets(a.cardId));});
        console.log('--- 最近 10 轮状态快照 ---');
        ring.forEach((r,i)=>console.log('  ['+i+'] '+r));
        console.log('驱动最近动作 =',acts.slice(-14).join(' | '));
        console.log('日志尾 =',g.log.slice(-10).join('\n    '));
        hit=true;
      }
      hangSeen++;
      break;
    }
    if(pd.type==='attack'){const me=g.players[g.human];const us=global.M.aliveUnits(me).filter(u=>u.atk>0||global.M.hasAttackTrigger(u)).slice(0,5);us.forEach(u=>{global.ui.attackers[u.uid]=true;});global.confirmAttack();continue;}
    if((pd.type==='block'||pd.type==='attack')&&g.combat){const me2=g.players[g.human];const sp=me2.hand.filter(c=>c.def.type==='法术'&&M.canPlay(g,me2,c))[0];acts.push('spell:'+(sp?sp.cardId:'无'));if(sp&&!playedSpellIn(g)){markSpell(g);let ok;if(M.needTargets(sp.def.id)){playWithTargets(sp);ok='tgt';}else{ok=(global.onCardClick(sp),'direct');}acts.push('spellPlay='+ok);continue;}}
    acts.push('blk');
    if(pd.type==='block'){global.M.humanCommitBlock(g,global.MUF_AI.autoBlock(g,g.combat));global.render();continue;}
    if(global.ui.mode==='target'){acts.push('finishTgt');{const sp2=global.ui.spell;if(sp2&&global.ui.tgt.length===0){(global.M.groups(g,g.players[g.human],sp2.cardId||sp2.id)||[]).forEach(x=>x.pool.slice(0,x.grp.n||1).forEach(u=>global.ui.tgt.push(u.uid)));}if(global.ui.tgt.length)global.confirmTargets();else global.cancelMode();}continue;}
    if(g.stack.length){acts.push('passStack');global.doPass();continue;}
    if(g.combat){
      if(pd.type==='block'){acts.push('cBlock');global.M.humanCommitBlock(g,global.MUF_AI.autoBlock(g,g.combat));global.render();continue;}
      if(pd.type==='attack'){acts.push('cAtk');confirmAtkUI();continue;}
      acts.push('passCombat'+g.combat.beat);global.doPass();continue;
    }
    const me=g.players[g.human];
    const canAtk=g.token===g.human&&g.attacksLeft>0&&global.M.aliveUnits(me).some(u=>!global.M.hasKw(u,'无法行动')&&(u.atk>0||global.M.hasAttackTrigger(u)));
    if(canAtk){acts.push('declare');global.startAttack();continue;}
    if(me.supply>0){const tier=me.supply;const arm=global.M.armInst(me,tier);acts.push('supplyTry(t'+tier+')');if(arm&&global.M.canPlay(g,me,arm)){if(global.M.needTargets(arm.cardId)){global.ui.mode='target';global.ui.spell=arm;global.ui.supplyTier=tier;(global.M.groups(g,me,arm.cardId)||[]).forEach(x=>x.pool.slice(0,x.grp.n||1).forEach(u=>global.ui.tgt.push(u.uid)));global.confirmTargets();}else{global.M.humanSupply(g,tier);global.render();}continue;}}
    const opts=me.hand.filter(c=>global.M.canPlay(g,me,c));
    if(opts.length){const c=opts[opts.length-1];if(global.M.needTargets(c.def.id)){global.onCardClick(c);const gs=global.M.groups(g,me,c.def.id)||[];gs.forEach(x=>x.pool.slice(0,x.grp.n||1).forEach(u=>global.ui.tgt.push(u.uid)));global.confirmTargets();}else global.onCardClick(c);continue;}
    acts.push('pass');global.doPass();
  }
  if(hit)break;
}
