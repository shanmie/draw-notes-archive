// Only the supplied history prefix is visible here. Main numbers are immutable.
(function(root){
'use strict';
const names=['短期趋势','中期变化','频率遗漏','干支波色','随机对照'];
const ids=names.map((_,i)=>'s29'+i),pool=Array.from({length:49},(_,i)=>i+1);
function hash(s){
 let x=2166136261;
 for(let i=0;i<s.length;i++)x=Math.imul(x^s.charCodeAt(i),16777619);
 x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return (x^(x>>>16))>>>0
}
const pad=n=>String(n).padStart(2,'0'),fmt=x=>Number(x.toFixed(3));
// Compare observed counts to the group sizes at the time of each draw.
const fields=['animal','stem','element','earth','color'];
const titles=['生肖','天干','纳音','地支五行','波色'];
const charts=new Map();
function chartsFor(date){
 const z=GZChart.chart(date);
 if(!charts.has(z.year)){
  const counts=fields.map(f=>{const m={};for(const n of pool){const a=z.cells[n][f];m[a]=(m[a]||0)+1}return m});
  charts.set(z.year,{cells:z.cells,counts})
 }
 return charts.get(z.year)
}
function culture(rows,k){
 const tail=rows.slice(-60),observed=fields.map(()=>({})),expected=fields.map(()=>({}));
 for(const r of tail){
  const {cells,counts}=chartsFor(r[1]),c=cells[r[8]];
  for(let i=0;i<fields.length;i++){
   const a=c[fields[i]],o=observed[i],e=expected[i];o[a]=(o[a]||0)+1;
   for(const [v,x] of Object.entries(counts[i]))e[v]=(e[v]||0)+x
  }
 }
 const date=Core.schedule(k,rows.at(-1),Date.parse(rows.at(-1)[1]+'T12:00:00+08:00')).date||rows.at(-1)[1];
 const cells=chartsFor(date).cells;
 return n=>{
  const cell=cells[n],parts=fields.map((f,i)=>{
   const v=cell[f],a=observed[i][v]||0,e=(expected[i][v]||0)/49;
   return {v,a,e,s:(a-e)/Math.sqrt(1+e*(1-e/tail.length))}
  });
  return {score:parts.reduce((s,p)=>s+p.s,0)/fields.length,cell,parts,window:tail.length,date}
 }
}
function run(rows,k,base,detail){
 if(!Array.isArray(rows)||rows.length<10)throw Error('特别号模拟至少需要 10 期。');
 const fixed=base||Forecast.predict(rows,5);
 if(fixed.length!==5||fixed.some(g=>!Core.okNums(g.nums)))throw Error('请先核对 5 组正码。');
 const n=rows.length,seed=k+'|'+n+'|'+rows.at(-1).join('/'),m=Math.min(30,n),aLen=Math.ceil(m/2),bLen=m-aLen;
 const blank=()=>Array(50).fill(0),freq=blank(),recent=blank(),early=blank(),trend=blank(),count=blank(),gap=blank().fill(n);
 for(let age=0;age<n;age++){
  const x=rows[n-age-1][8];freq[x]++;gap[x]=Math.min(gap[x],age);
  if(age<10){trend[x]+=10-age;count[x]++}
  if(age<aLen)recent[x]++;else if(age<m)early[x]++
 }
 const attrs=culture(rows,k);
 const methods=[
  x=>trend[x],
  x=>recent[x]/aLen-early[x]/bLen,
  x=>.5*(freq[x]-n/49)/Math.sqrt(1+n/49)+.5*Math.min(gap[x],98)/49,
  x=>attrs(x).score,
  x=>hash(seed+'|control|'+x)
 ];
 const used=[],details=[];
 const groups=fixed.map((g,i)=>{
  const options=pool.filter(x=>!g.nums.includes(x)&&!used.includes(x)).map(x=>({x,s:Math.round(methods[i](x)*1e8)/1e8,t:hash(seed+'|tie|'+i+'|'+x)}));
  options.sort((a,b)=>b.s-a.s||b.t-a.t);
  const {x,s}=options[0];
  if(detail){
   const info=attrs(x),tied=options.filter(v=>v.s===s).length;
   const summary=[
    `近 10 期出现 ${count[x]} 次，按远近加权得 ${s} 分。`,
    `最近 ${aLen} 期开出 ${recent[x]} 次，之前 ${bLen} 期开出 ${early[x]} 次，频率差 ${fmt(s*100)} 个百分点。`,
    `全部 ${n} 期出现 ${freq[x]} 次，连续 ${gap[x]} 期未开。`,
    `${info.cell.animal} · ${info.cell.pair} · ${info.cell.tone} · ${info.cell.color}波。按预计开奖日 ${info.date} 对照生肖图。`,
    `从 ${options.length} 个候选中按本期固定种子打乱取 1 个。同一地区同一份资料得到相同结果。`
   ][i];
   const text=[
    '上期出现记 10 分，往前每期少 1 分，最早一期记 1 分。只统计特别号。',
    `把近 ${m} 期分成前后两段，按后段出现比例减去前段出现比例排序。`,
    '出现次数减去随机期望，再除以期望加 1 的平方根。这个数和遗漏期数除以 49 的结果各占一半，遗漏最多计 98 期。',
    `近 ${info.window} 期按每期生肖图校正各类别大小，比较实际与理论次数的标准化差值，五项等权。${info.parts.map((p,j)=>titles[j]+p.v+' '+p.a+' 次（预期 '+p.e.toFixed(1)+'）').join('、')}。`,
    '这组不按冷热或生肖选取。它是排除本组正码和前组特别号后的随机对照，另列公平随机的理论值。'
   ][i];
   details.push({name:names[i],summary,text,excluded:[...g.nums],earlier:used.slice(),tied,score:fmt(s),candidates:options.length,ranking:options.slice(0,3).map(o=>pad(o.x))})
  }
  used.push(x);return {id:g.id,nums:g.nums.slice(),special:x}
 });
 return {groups,details}
}
root.Special29=Object.freeze({names,ids,predict:(rows,k,base)=>run(rows,k,base,false).groups,audit:(rows,k,base)=>run(rows,k,base,true)})
})(globalThis);
