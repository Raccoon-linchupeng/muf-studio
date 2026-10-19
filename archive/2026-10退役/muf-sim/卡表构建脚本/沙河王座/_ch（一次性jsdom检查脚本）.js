const fs=require('fs');const {JSDOM}=require('jsdom');
const dom=new JSDOM(fs.readFileSync('MUF-卡牌管理后台.html','utf8'),{runScripts:'dangerously',url:'http://localhost/',pretendToBeVisual:true});
const w=dom.window;
setTimeout(()=>{
  w.S.champs.forEach(c=>{
    if(c.faction!=='沙河王座') return;
    const lv=w.champLevels(c);
    console.log('=== '+c.name+' | 费 '+c.cost+' | 预算/级 '+ (1.5*(2*c.cost+1)).toFixed(1));
    lv.forEach(x=>console.log('  Lv'+x.lv+' 身材 '+x.absA+'/'+x.absH+' 增量 '+(x.da>0?'+':'')+x.da+'/'+(x.dh>0?'+':'')+x.dh
      +' | 身材VP '+x.body.toFixed(1)+' 关键VP '+x.kv.toFixed(1)+' 附加 '+x.add.toFixed(1)
      +' | 总 '+x.total.toFixed(1)+' | Δ '+(x.delta>0?'+':'')+x.delta.toFixed(1)));
    console.log('  ab1:',c.ab1);console.log('  ab2:',c.ab2);console.log('  ab3:',c.ab3);
  });
},700);
