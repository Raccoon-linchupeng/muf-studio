/* 内容总览（原卡牌图鉴）回归探针 · 2026-10-19
 * 判据：
 *  ① 首页按钮 = 4（卡牌图鉴已撤下）
 *  ② 卡组配置有「内容总览」入口 → 打开规则入门页（rule-card ≥ 12）
 *  ③ 四个页签齐全：关键词条目（通用6+阵营3）+ 边界 3 条；军备 12 张；全卡池 115 张
 *  ④ 全卡池搜索「锁链」命中 >0 且 < 全量；统帅筛选 = 12
 *  ⑤ dexScreen 层级高于卡组配置（computed z-index 310 > 300）
 *  ⑥ 0 页面错误
 */
const path=require('path'),fs=require('fs');
const J=require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML=fs.readFileSync(path.join(__dirname,'demo','index.html'),'utf8');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const fails=[];const chk=(ok,m)=>{console.log((ok?'✅ ':'❌ ')+m);if(!ok)fails.push(m);};
(async()=>{
const errs=[];const vc=new J.VirtualConsole();vc.on('jsdomError',e=>errs.push(((e&&e.message)||String(e)).slice(0,140)));
const dom=new J.JSDOM(HTML,{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/',virtualConsole:vc});
const w=dom.window,d=w.document;await wait(800);
const click=el=>{if(!el)return;el.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));};

// ① 首页按钮
const homeBtns=[...d.querySelectorAll('.title-btns .home-btn,.title-btns .go')].filter(b=>b.id!=='skipCoachBtn');
chk(homeBtns.length===4,'首页按钮 = 4（'+homeBtns.map(b=>b.textContent).join('/')+'）');
chk(!d.getElementById('menuDex'),'首页不再有「卡牌图鉴」');

// ② 卡组配置 → 内容总览
click(d.getElementById('menuDecks'));await wait(80);
const dexBtn=d.getElementById('dkDexBtn');
chk(!!dexBtn&&dexBtn.textContent==='内容总览','卡组配置出现「内容总览」入口');
click(dexBtn);await wait(80);
const scr=d.getElementById('dexScreen');
chk(!!scr&&scr.classList.contains('open'),'内容总览打开');
chk(d.querySelectorAll('.rule-card').length>=12,'规则入门条目 ≥ 12（'+d.querySelectorAll('.rule-card').length+'）');
const zi=w.getComputedStyle(scr).zIndex;
chk(+zi>300,'dexScreen z-index = '+zi+'（高于卡组配置 300）');

// ③ 页签
const tabs=[...d.querySelectorAll('#dexTabs button')].map(b=>b.textContent);
chk(tabs.join('/')==='规则入门/关键词/军备/全卡池','页签 = '+tabs.join('/'));
click(tabs?d.querySelectorAll('#dexTabs button')[1]:null);await wait(60);
const kwAll=[...d.querySelectorAll('.kw-item')];
chk(kwAll.length>=12,'关键词条目 ≥ 12（通用6+阵营3+边界3 = '+kwAll.length+'）');
chk(/关键词 \d+ 个/.test(d.getElementById('dexCount').textContent),'计数显示关键词个数');
click(d.querySelectorAll('#dexTabs button')[2]);await wait(60);
chk(d.querySelectorAll('.dex-armgrid .armcard').length===12,'军备 12 张（'+d.querySelectorAll('.dex-armgrid .armcard').length+'）');
// ④ 全卡池
click(d.querySelectorAll('#dexTabs button')[3]);await wait(60);
const total=d.querySelectorAll('#dexGrid .dex-card').length;
chk(total===115,'全卡池 115 张（'+total+'）');
const q=d.getElementById('dexQ');q.value='锁链';q.oninput();await wait(60);
const hit=d.querySelectorAll('#dexGrid .dex-card').length;
chk(hit>0&&hit<total,'搜索「锁链」命中 '+hit+'（0 < hit < '+total+'）');
q.value='';q.oninput();await wait(60);
click([...d.querySelectorAll('.dex-chip[data-t]')].find(b=>b.dataset.t==='cmdr'));await wait(60);
chk(d.querySelectorAll('#dexGrid .dex-card').length===12,'统帅筛选 = 12');
chk(errs.length===0,'页面错误 '+errs.length+' 条'+(errs.length?'：'+errs.join(' | '):''));
console.log('\n'+(fails.length?'❌ 硬失败 '+fails.length+' 条':'✅ 全部通过'));
process.exit(fails.length?1:0);
})();
