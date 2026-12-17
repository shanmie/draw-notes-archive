// V14. Keep the input strictly chronological. Only actual draws update features.
// Previous outputs are used solely as diversity constraints, never as observations.
(function(root){
 'use strict';
 const pool=Array.from({length:49},(_,i)=>1+i),zero=()=>Array(50).fill(0);
 const methods=[
 ['短期动量','近 10 期按远近加权，与此前最多 20 期的出现率比较。最初只有 10 期时只用近期权重。'],
 ['中期变化','近 30 期分成前后两段，比较出现率的变化，并按样本量校正。'],
 ['频率间隔','根据各号码的历史频率估算平均间隔，比较当前遗漏与这个间隔的接近程度。'],
 ['干支波色','近 60 期逐日对照生肖、天干、纳音五行、地支五行和波色。按各类号码数校正，取五项偏差的平均。'],
 ['随机对照','只按地区、期号和最新开奖生成固定乱序，遵守与其他组相同的去重限制。'],
 ['长期频率','以全部历史的平滑出现率为基准，比较最近 40 期的增幅。'],
 ['尾数跟随','查过去与上期尾数相同的记录，累计随后一期的尾数，按尾数组大小校正。'],
 ['区间均衡','按最近 24 期三个号码区间的出现缺口排序，再比较各号码自身的出现缺口。'],
 ['长期间隔','将当前遗漏与该号码历史平均间隔比较，优先观察相对间隔长的号码。'],
 ['分段活跃','近 60 期分成六段，先比较出现过的段数，再比较总次数。'],
 ['逐期联合','逐期寻找与末期正码、特别号相似的历史记录，按相似程度加权其后一期，再以本组正码与特别号的同期开出记录校正。']
 ];
 const ids=[...Array.from({length:5},(_,i)=>'s37'+i),...Array.from({length:5},(_,i)=>'b37'+i),'joint37'];
 function hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
 function tie(seed,n){let h=Math.imul(seed^n,0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return (h^(h>>>16))>>>0}
 const dims=['animal','stem','element','earth','color'],cards=new Map();
 function chart(date){
  const c=GZChart.chart(date);
  if(!cards.has(c.year)){
   const sizes=dims.map(f=>{const m={};for(const n of pool){const v=c.cells[n][f];m[v]=(m[v]||0)+1}return Object.entries(m)});
   cards.set(c.year,{cells:c.cells,sizes})
  }
  return cards.get(c.year)
 }
 function attributes(rows,end,first,stop,date){
  const n=Math.min(end,60),m=stop-first,obs=dims.map(()=>({})),exp=dims.map(()=>({})),variance=dims.map(()=>({}));
  for(let i=end-n;i<end;i++){
   const r=rows[i],c=chart(r[1]);
   dims.forEach((f,j)=>{
    for(let b=first;b<stop;b++){const key=c.cells[r[b]][f];obs[j][key]=(obs[j][key]||0)+1}
    for(const [key,size] of c.sizes[j]){
     const q=size/49;
     exp[j][key]=(exp[j][key]||0)+m*q;
     variance[j][key]=(variance[j][key]||0)+m*q*(1-q)*(49-m)/48
    }
   })
  }
  const target=chart(date),scores=zero();
  for(const b of pool)for(let j=0;j<dims.length;j++){
   const v=target.cells[b][dims[j]];
   scores[b]+=((obs[j][v]||0)-(exp[j][v]||0))/Math.sqrt(.25+(variance[j][v]||0))/5
  }
  return {scores,obs,exp}
 }
 function features(rows,end,extra,date){
  const start=extra?8:2,stop=extra?9:8,rate=(stop-start)/49,last=rows[end-1],tailHits=zero();
  for(let b=start;b<stop;b++)tailHits[last[b]%10]++;
  const total=zero(),gap=zero().fill(end),quick=zero(),early=zero(),late=zero(),recent=zero(),zone=zero(),short=zero(),turn=zero(),seen=zero(),often=zero();
  const width=Math.min(30,end),a=Math.ceil(width/2),b=width-a,w=width-10;
  const region=n=>n<=16?0:n<=33?1:2;
  for(let age=0;age<end;age++){
   const r=rows[end-1-age],prev=rows[end-2-age];let follow=0;
   if(prev)for(let i=start;i<stop;i++)follow+=tailHits[prev[i]%10];
   for(let i=start;i<stop;i++){
    const x=r[i];total[x]++;if(age<gap[x])gap[x]=age;
    if(age<10)quick[x]+=(10-age)/55;else if(age<width)quick[x]-=1/w;
    if(age<width)(age<a?late:early)[x]++;
    if(age<24){zone[region(x)]++;short[x]++}
    if(age<40)recent[x]++;
    if(age<60){seen[x]|=1<<Math.floor(age/10);often[x]++}
    turn[x%10]+=follow
   }
  }
  const attr=attributes(rows,end,start,stop,date),scores=methods.map(()=>zero());
  for(const x of pool){
   const p=(total[x]+49*rate)/(end+49),z=region(x),len=Math.min(40,end);
   scores[0][x]=quick[x];
   scores[1][x]=(late[x]/a-early[x]/b)/Math.sqrt(1+late[x]+early[x]);
   scores[2][x]=-Math.abs((gap[x]+1)*p-1);
   scores[3][x]=attr.scores[x];
   scores[5][x]=(recent[x]-len*p)/Math.sqrt(1+len*p*(1-p));
   scores[6][x]=turn[x%10]/(x%10?5:4);
   scores[7][x]=-zone[z]/(z===1?17:16)-short[x]/25;
   scores[8][x]=gap[x]*p;
   scores[9][x]=seen[x].toString(2).split('1').length-1+often[x]/61
  }
  return {total,gap,scores,attr}
 }
 function joint(rows,end,main,extra){
  const prev=rows[end-1],tail=new Set(prev.slice(2,8)),p=main.scores[10],q=extra.scores[10];let matches=0,weight=0;
  for(let i=0;i<end-1;i++){
   const a=rows[i],b=rows[i+1];let similar=Number(a[8]===prev[8])*2;
   for(let j=2;j<8;j++)similar+=Number(tail.has(a[j]));
   if(!similar)continue;
   const v=(similar*similar)/(1+(end-2-i)/90);
   for(let j=2;j<8;j++)p[b[j]]+=v;
   q[b[8]]+=v;weight+=v;matches++
  }
  for(const x of pool){p[x]=(p[x]+12*6/49)/(weight+12);q[x]=(q[x]+12/49)/(weight+12)}
  return matches
 }

 function step(rows,end,k,prev,detail){
  const last=rows[end-1],date=Core.schedule(k,last,Date.parse(last[1]+'T12:00:00Z')).date||last[1];
  const main=features(rows,end,false,date),extra=features(rows,end,true,date);
  const similar=joint(rows,end,main,extra);
  const previous=prev?[...prev.five,...prev.base,prev.joint]:[],records=[],audit=[];
  const usedMain=[new Set(),new Set(),new Set()],usedSp=new Set([last[8]]);
  const past=previous.slice(0,10).map(g=>g.special);
  // The independent joint path gets first choice. Methods may share evidence,
  // but the five alternatives in each panel use separate main-number pools.
  for(const j of [10,0,1,2,3,4,5,6,7,8,9]){
   const seed=hash(k+'|'+last.join('/')+'|'+ids[j]),used=usedMain[Math.floor(j/5)];
   const before=previous[j],old=new Set(before?.nums||[]);
   const ordered=(scores,salt)=>pool.slice().sort((a,b)=>Math.round(scores[b]*1e8)-Math.round(scores[a]*1e8)||tie(seed^salt,b)-tie(seed^salt,a)||a-b);
   // Weighted sampling without replacement among up to twelve eligible candidates.
   // Rank weights decline from 12 to 1. The random control uses a direct permutation.
   function sample(order,salt){
    if(j===4)return order;
    const size=Math.min(order.length,12);
    const short=order.slice(0,size).map((x,i)=>({x,value:Math.log((tie(seed^salt,x)+1)/4294967297)/(size-i)}));
    return short.sort((a,b)=>b.value-a.value||a.x-b.x).map(t=>t.x)
   }
   const nums=[];let retained=0;
   for(const x of sample(ordered(main.scores[j],101).filter(n=>!used.has(n)),718)){
    if(used.has(x)||(old.has(x)&&retained===2))continue;
    if(old.has(x))retained++;nums.push(x);used.add(x);
    if(nums.length===6)break
   }
   nums.sort((a,b)=>a-b);
   if(j===10){
    const co=zero();
    for(let i=0;i<end;i++){
     const r=rows[i];for(let b=2;b<8;b++)if(nums.includes(r[b]))co[r[8]]++
    }
    const den=nums.reduce((s,n)=>s+main.total[n],0);
    for(const x of pool)extra.scores[j][x]=.75*extra.scores[j][x]+.25*(co[x]+12/48)/(den+12)
   }
   const excluded=new Set([...usedSp,...nums,...(j===10?[]:past)]);
   if(before)excluded.add(before.special);
   const candidates=ordered(extra.scores[j],501).filter(x=>!excluded.has(x)),special=sample(candidates,921)[0];
   if(nums.length!==6||!special)throw Error('本期可用候选不足');
   usedSp.add(special);records[j]={id:ids[j],nums,special};
   if(detail){
    const details=(stats,x)=>({n:x,count:stats.total[x],gap:stats.gap[x],score:stats.scores[j][x]});
    const c=chart(date).cells[special];
    audit[j]={title:methods[j][0],rule:methods[j][1],date,previous:before,retained,similar,
     extra:details(extra,special),main:nums.map(x=>details(main,x)),candidates:candidates.length,rank:candidates.indexOf(special)+1,
     cell:c,attrs:dims.map((f,q)=>({key:c[f],seen:extra.attr.obs[q][c[f]]||0,expected:extra.attr.exp[q][c[f]]||0}))}
   }
  }
  return {five:records.slice(0,5),base:records.slice(5,10),joint:records[10],audit}
 }
 // A content-checked prefix cache also handles corrections and source switches.
 // Only read an entry for an exact prefix. A later draw is never an input.
 const memo=new Map();
 function path(rows,k,detail=false){
  if(!Array.isArray(rows)||rows.length<10)throw Error('模拟至少需要 10 期。');
  k=k||(/\//.test(rows[0][0])?'hk':'mo9');
  if(!memo.has(k))memo.set(k,{lines:[],steps:[]});
  const {lines,steps}=memo.get(k);
  for(let i=0;i<rows.length;i++){
   const line=JSON.stringify(rows[i]);
   if(lines[i]===line)continue;
   if(lines.length>i){lines.length=i;steps.length=i+1}
   if(i>=9)steps[i+1]=step(rows,i+1,k,steps[i],false);
   lines.push(line)
  }
  return detail?step(rows,rows.length,k,steps[rows.length-1],true):steps.slice(0,rows.length+1)
 }
 const run=(rows,k)=>path(rows,k)[rows.length];
 function replay(rows,k){
  const result=Forecast.replay(rows,5,100),steps=path(rows,k);
  for(const t of result.periods){
   t.before=t.groups.map(g=>g.hits);
   t.groups=steps[t.index].base.map(g=>({...g,hits:g.nums.filter(n=>t.actual.main.includes(n)).length,specialHit:g.special===t.actual.special}))
  }
  delete result.summary;
  return result
 }
 root.Home37=Object.freeze({run,walk:(rows,k)=>path(rows,k),audit:(rows,k)=>path(rows,k,true),methods,ids,replay})
})(globalThis);
