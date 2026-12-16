// Forecast bundles several auditable six-number choices with a separate seventh-number observation.
(function(root){
'use strict';
const ids=['ensemble','balance','ml','decay','cooccur','hot','overdue','cold','repeat','random'];
const names={ensemble:'综合评分',balance:'均衡组合',ml:'逻辑回归',decay:'时间衰减',cooccur:'跟随关系',hot:'追热号',overdue:'遗漏号',cold:'选冷号',repeat:'重号趋势',random:'随机基线'};
function validNums(a){return Array.isArray(a)&&a.length===6&&new Set(a).size===6&&a.every(n=>Number.isInteger(n)&&n>=1&&n<=49)}
function fallback(data,offset,blocked){const start=((offset*7+data.length*3)%49)+1,out=[];for(let j=0;j<49&&out.length<6;j++){const n=((start+j-1)%49)+1;if(!blocked.has(n))out.push(n)}return out.sort((a,b)=>a-b)}
function chooseExtra(data,nums,rank,used,trace){const prev=data.slice(-60).map(r=>r[8]).reverse(),a=[];for(let n=1;n<=49;n++)if(!nums.includes(n)&&!used.has(n)){let f=0,rare=0;for(let i=0;i<prev.length;i++)if(prev[i]===n){f+=Math.exp(-i/18);rare++}const gap=prev.indexOf(n)<0?prev.length:prev.indexOf(n);a.push({n,f,gap,rare,score:[f+Math.min(gap,40)/60,f,gap,-rare+gap/1000,rare+f/10][rank%5]})}a.sort((x,y)=>y.score-x.score||x.n-y.n);if(trace)trace.extra.push({candidates:a,excluded:nums.slice(),earlier:[...used],window:prev.length});return a[0]?.n||[1,2,3,4,5,6,7].find(n=>!nums.includes(n)&&!used.has(n))}

function predictLegacy(data,count=3,rankings=null,trace=null){
 if(!Array.isArray(data)||!Number.isInteger(count)||count<1||count>5||data.length<10)throw Error('组合数量或历史期数不符合要求。');
 const main=rankings||Engine.predict(data,{mode:'main',w:data.length>=20?20:10,seed:42,trace});
 const groups=[],seen=new Set(),used=new Set();
 function add(id,nums){
  if(!validNums(nums)||seen.has(nums.join(',')))return;
  const special=chooseExtra(data,nums,groups.length,used,trace);
  groups.push({id,nums,special});seen.add(nums.join(','));used.add(special)
 }
 for(const id of ids){
  add(id,main[id].slice().sort((a,b)=>a-b));
  if(groups.length===count)break;
 }
 while(groups.length<count){
  const rank=groups.length;
  add('fallback'+(rank+1),fallback(data,rank,new Set(groups.flatMap(g=>g.nums))));
 }
 return groups
}
// Keep the original first selection. For the other groups keep as much
// of each independent method as possible, then fill from unused candidates.
// No tuning against the target draw. Prefixes are stable at 1, 3 and 5.
function predictCoverage(data,count=3,trace=null){
 if(!Array.isArray(data)||!Number.isInteger(count)||count<1||count>5||data.length<10)throw Error('组合数量或历史期数不符合要求。');
 const main=Engine.predict(data,{mode:'main',w:data.length>=20?20:10,seed:42,trace});
 const owners=new Map();
 const choices=ids.filter(id=>validNums(main[id])).map(id=>{
  const a=main[id].slice().sort((a,b)=>a-b);if(trace)owners.set(a,id);return a
 });
 // Keep the old special-number sequence independent of main-number diversification.
 const legacy=predictLegacy(data,count,main,trace);
 const used=new Set(),groups=[];
 const votes=Array(50).fill(0);
 for(const c of choices)for(const n of c)votes[n]++;
 const order=Array.from({length:49},(_,i)=>i+1).sort((a,b)=>votes[b]-votes[a]||((a+data.length)%49)-((b+data.length)%49));
 for(let i=0;i<count;i++){
  const special=legacy[i].special;
  const blocked=n=>used.has(n)||n===special;
  if(i){choices.sort((a,b)=>a.filter(blocked).length-b.filter(blocked).length)}
  const base=choices.shift()||[],nums=Array.from(new Set([...base,...order])).filter(n=>!blocked(n)).slice(0,6).sort((a,b)=>a-b);
  if(trace)trace.plans.push({method:owners.get(base),base,removed:base.filter(blocked),votes});
  nums.forEach(n=>used.add(n));
  groups.push({id:i?'cover'+(i+1):'ensemble',nums,special})
 }
 return groups
}
function predict(data,count=3){return predictCoverage(data,count)}
function comb(n,k){let x=1;for(let i=1;i<=k;i++)x=x*(n-k+i)/i;return x}
function replay(data,count=3,limit=100,compare=false){if(!Array.isArray(data)||!Number.isInteger(count)||count<1||count>5||!Number.isInteger(limit)||limit<1)throw Error('复核参数不符合要求。');const first=Math.max(10,data.length-limit),periods=[],tally=new Map();for(let i=first;i<data.length;i++){const groups=predict(data.slice(0,i),count),row=data[i],main=row.slice(2,8),special=row[8],checked=groups.map(g=>{const hits=g.nums.filter(n=>main.includes(n)).length,specialHit=g.special===special,t=tally.get(g.id)||{id:g.id,name:names[g.id]||(/^cover/.test(g.id)?'分散组合':'')||'备用组合',groups:0,mainHits:0,extraHits:0,atLeast3:0};t.groups++;t.mainHits+=hits;t.extraHits+=+specialHit;t.atLeast3+=+(hits>=3);tally.set(g.id,t);return{id:g.id,nums:g.nums.slice(),special:g.special,hits,specialHit}});const period={index:i,period:row[0],date:row[1],actual:{main:main.slice(),special},groups:checked};
 if(compare)period.before=predictLegacy(data.slice(0,i),count).map(g=>g.nums.filter(n=>main.includes(n)).length);
 periods.push(period)}const n=periods.length,p3=1-(comb(6,0)*comb(43,6)+comb(6,1)*comb(43,5)+comb(6,2)*comb(43,4))/comb(49,6);return{count,limit,periods,summary:[...tally.values()],random:{periods:n,mainMean:n*36/49,extraMean:n/49,mainAtLeast3:n*p3}}}
// Audit the real selection path without a second model or changed tie-breaks.
function audit(data,legacy=false){
 const trace={extra:[],plans:[]};
 const groups=legacy?predictLegacy(data,5,null,trace):predictCoverage(data,5,trace);
 if(legacy)trace.plans=groups.map(g=>({method:g.id,base:g.nums,removed:[]}));
 return {...trace,groups}
}
root.Forecast={audit,predict,predictLegacy,predictCoverage,replay};
})(globalThis);
