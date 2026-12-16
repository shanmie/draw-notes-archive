// Expanding history, independent of the five special-number methods.
// Prediction for index i sees only [0,i). Never pass the result into its own score.
(function(root){
'use strict';
const pool=Array.from({length:49},(_,i)=>i+1),zeros=()=>Array(50).fill(0),matrix=()=>Array.from({length:50},zeros);
function state(){
 return {n:0,main:zeros(),extra:zeros(),mm:matrix(),sm:matrix(),ms:matrix(),ss:matrix(),co:matrix(),last:null}
}
function observe(s,r){
 if(!Array.isArray(r)||r.length!==9||new Set(r.slice(2)).size!==7||!r.slice(2).every(n=>Number.isInteger(n)&&n>=1&&n<=49))throw Error('开奖行应包含不同的 7 个号码。');
 const m=r.slice(2,8),x=r[8],p=s.last;
 for(const n of m){s.main[n]++;s.co[n][x]++}
 s.extra[x]++;
 if(p){
  for(const a of p.m){
   for(const b of m)s.mm[a][b]++;
   s.ms[a][x]++
  }
  for(const b of m)s.sm[p.x][b]++;
  s.ss[p.x][x]++
 }
 s.n++;s.last={m,x,id:r[0]}
}
// A 12-observation prior toward a fair draw reduces sparse transition spikes.
// The last row has no known successor; it cannot enter a transition denominator.
const smooth=(hits,total,p)=>(hits+12*p)/(total+12);
const mean=(nums,f)=>nums.reduce((s,x)=>s+f(x),0)/nums.length;
const count=(nums,f)=>nums.reduce((s,x)=>s+f(x),0);
function order(x,key){
 let h=2166136261;
 for(const c of key+'|'+x)h=Math.imul(h^c.charCodeAt(0),16777619);
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return (h^(h>>>16))>>>0
}
function select(s){
 if(s.n<10)throw Error('逐期联合模拟至少需要 10 期。');
 const {m,x,id}=s.last;
 function rank(eligible,f,tag){
  return eligible.map(n=>({n,score:Math.round(f(n)*1e10),tie:order(n,id+tag)})).sort((a,b)=>b.score-a.score||b.tie-a.tie).map(a=>a.n)
 }
 const nums=rank(pool,n=>
  .48*smooth(s.main[n],s.n,6/49)+
  .32*mean(m,a=>smooth(s.mm[a][n],s.main[a]-1,6/49))+
  .20*smooth(s.sm[x][n],s.extra[x]-1,6/49),'main').slice(0,6).sort((a,b)=>a-b);
 const special=rank(pool.filter(n=>!nums.includes(n)),n=>
  .30*smooth(s.extra[n],s.n,1/49)+
  .30*mean(m,a=>smooth(s.ms[a][n],s.main[a]-1,1/49))+
  .20*smooth(s.ss[x][n],s.extra[x]-1,1/49)+
  .20*mean(nums,a=>smooth(s.co[a][n],s.main[a],1/48)),'special')[0];
 return {id:'joint29',nums,special}
}
function train(rows){const s=state();for(const r of rows)observe(s,r);return s}
function predict(rows){return select(train(rows))}
function walk(rows){
 const s=state(),out=Array(rows.length+1).fill(null);
 for(const r of rows){observe(s,r);if(s.n>=10)out[s.n]=select(s)}
 return out
}
function audit(rows){
 const s=train(rows),group=select(s),{m,x}=s.last,sp=group.special;
 const evidence=group.nums.map(n=>({n,role:'正码',text:`作正码 ${s.main[n]} 次。上期 6 个正码分别与它前后衔接共 ${count(m,a=>s.mm[a][n])} 次，上期特别号 ${x} 之后开出它 ${s.sm[x][n]} 次。`}));
 evidence.push({n:sp,role:'特别号',text:`作特别号 ${s.extra[sp]} 次。上期正码与它前后衔接共 ${count(m,a=>s.ms[a][sp])} 次，上期特别号 ${x} 之后开出它 ${s.ss[x][sp]} 次。与本组 6 个正码同期开出共 ${count(group.nums,a=>s.co[a][sp])} 对。`});
 return {group,summary:`使用全部 ${s.n} 期，统计 ${s.n-1} 对相邻开奖。先选 6 个正码，再参考这组正码与特别号同期开出的历史，从其余 43 个号码里选 1 个。`,evidence}
}
root.Joint29=Object.freeze({predict,audit,walk})
})(globalThis);
