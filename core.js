// Auditable scoring and evaluation. Dates are Hong Kong calendar dates.
(function(){
'use strict';
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'});
const day=(stamp=Date.now())=>calendar.format(new Date(stamp));
const nameOf=id=>id==='joint29'?'逐期联合':/^s29[0-4]$/.test(id)?'特别号 · '+['短期趋势','中期变化','频率遗漏','干支波色','随机对照'][+id[3]]:/^cover[2-5]$/.test(id)?'分散组合 '+'ABCDE'[Number(id.slice(-1))-1]:/^fallback[1-5]$/.test(id)?'补充组合':Engine.methods.find(m=>m.id===id)?.name || '手动组合';
const nextId=id=>String(id||'').replace(/(\d+)$/,s=>String(Number(s)+1).padStart(s.length,'0'));
const moId=date=>date.slice(0,4)+String(1+(Date.parse(date)-Date.parse(date.slice(0,4)+'-01-01'))/86400000).padStart(3,'0');
const tomorrow=date=>new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
const nextDraw=(k,r)=>{
 if(k==='mo9'||k==='moOld')return moId(tomorrow(r[1]));
 const m=/^(\d{2})\/(\d{3})$/.exec(String(r?.[0]||''));
 if(k==='hk'&&m&&hkNextDate(r[1]).slice(0,4)!==r[1].slice(0,4))return String((Number(m[1])+1)%100).padStart(2,'0')+'/001';
 return nextId(r[0]);
};
// Expected next draw date in the Hong Kong calendar.  Macau's public feed is
// a daily sequence, while Hong Kong normally draws on Tuesday, Thursday and
// Saturday.  This is an estimate used for display and lateness warnings.
// Date-only holiday exceptions from the stored HK calendar. No target balls
// are available here. Without these, the usual week pattern can select the
// pre-festival year card for the first draw after Lunar New Year.
const hkFestivalDates=Object.freeze({'2022-01-27':'2022-02-05','2023-01-19':'2023-01-26','2025-01-25':'2025-02-02'});
const hkNextDate=date=>{
 if(Object.hasOwn(hkFestivalDates,date))return hkFestivalDates[date];
 const d=new Date(date+'T00:00:00Z');
 for(let i=1;i<=7;i++){d.setUTCDate(d.getUTCDate()+1);if([2,4,6].includes(d.getUTCDay()))return d.toISOString().slice(0,10)}
 return tomorrow(date)
};
const hkClock=stamp=>new Date(Number(stamp)+8*3600000).toISOString().slice(11,16);
const schedule=(k,r,stamp=Date.now())=>{
 const target=nextDraw(k,r);
 if(k!=='hk'&&k!=='mo9'&&k!=='moOld')return {target,date:'',late:false,estimated:false};
 // Preserve original estimates on already dated records, just as the web client does.
 const moved=k==='hk'&&r[0]==='26/136'&&r[1]==='2026-12-24'&&stamp>=Date.parse('2026-12-25T10:00:00+08:00');
 const date=moved?'2026-12-27':(k==='mo9'||k==='moOld')?tomorrow(r[1]):hkNextDate(r[1]);
 const today=day(stamp),late=today>date||(today===date&&hkClock(stamp)>='22:30');
 return {target,date,late,estimated:true}
};
const key=r=>r.join('|');
const score=(nums,row,mode='main',hk=true)=>{
 const main=row.slice(2,8),special=nums.includes(row[8]),count=nums.filter(n=>main.includes(n)).length;
 if(mode==='extra')return {hits:+special,special,won:special,tier:0,prize:null};
 let tier=count===6?1:count>=3?(13-count*2-Number(special)):0;
 const paid3=tier===3&&key(row)==='24/104|2024-09-19|5|18|21|24|44|47|20'?19200:null;
 return {hits:count,special,won:count>=3,tier:hk?tier:0,prize:hk?[0,null,null,paid3,9600,640,320,40][tier]:null};
};
function assess(items,money){
 let hits=0,wins=0,unknown=0,amount=0,longest=0,miss=0,dist=Array(7).fill(0),tiers=Array(8).fill(0);
 for(const s of items){
  hits+=s.hits;wins+=+s.won;dist[s.hits]++;tiers[s.tier]++;
  if(money){if(s.prize===null)unknown++;else amount+=s.prize}
  miss=s.won?0:miss+1;longest=Math.max(longest,miss)
 }
 const n=items.length;
 return {n,hits,wins,unknown,dist,tiers,amount,longest,net:money&&!unknown?amount-10*n:null};
}
const combos=(n,k)=>{let x=1;for(let j=1;j<=k;j++)x=x*(n-j+1)/j;return x};
const nullMass=new Map();
function distribution(n,mode){
 const cacheKey=mode+'_'+n;
 if(nullMass.has(cacheKey))return nullMass.get(cacheKey);
 const q=[3,4,5,6].reduce((sum,k)=>sum+combos(6,k)*combos(43,6-k),0)/13983816;
 const unit=mode==='wins'?[1-q,q]:mode==='extra'?[43/49,6/49]:Array.from({length:7},(_,k)=>combos(6,k)*combos(43,6-k)/13983816);
 let p=new Float64Array(1);p[0]=1;
 for(let i=1;i<=n;i++){
  const next=new Float64Array(p.length+unit.length-1);
  for(let j=0;j<p.length;j++)if(p[j]!==0)for(let k=0;k<unit.length;k++)next[j+k]+=p[j]*unit[k];
  p=next
 }
 for(let i=p.length-2;i>=0;i--)p[i]+=p[i+1];
 if(nullMass.size>12)nullMass.clear();
 nullMass.set(cacheKey,p);return p;
}
function evaluate(rows,tape,opts,hk){
 const {mode}=opts,money=hk&&mode==='main',n=tape.length,base=Engine.baseline(n,mode);
 const dist=distribution(n,mode),wd=mode==='main'?distribution(n,'wins'):dist;
 const bounds={mean:base.prize,lo:wd.findIndex(v=>v<=.975)-1,hi:wd.findIndex(v=>v<=.025)-1};
 if(bounds.hi<0)bounds.hi=n;if(bounds.lo<0)bounds.lo=0;
 const scores=Engine.methods.map(m=>{
  const list=tape.map(({i,picks})=>({i,id:rows[i][0],date:rows[i][1],row:rows[i],nums:picks[m.id],...score(picks[m.id],rows[i],mode,hk)}));
  const tally=assess(list,money);
  const p=Math.min(1,dist[tally.hits]||0);
  const wp=Math.min(1,wd[tally.wins]||0);
  const peak=list.reduce((a,c)=>c.prize>a.prize?c:a,list[0]);
  return {...m,...tally,list,p,adj:Math.min(1,p*(Engine.methods.length-1)),wp,winAdj:Math.min(1,wp*(Engine.methods.length-1)),peak};
 });
 return {scores,n,money,base,bounds};
}
function snapshotStatus(a,rows,disputes,revisions=[]){
 const row=rows.find(r=>r[0]===a.target);
 const prior=rows.find(r=>r[0]===a.last[0]);
 if(disputes.some(c=>[a.target,a.last[0]].includes(c.old[0])||[a.target,a.last[0]].includes(c.next[0])||(row&&c.next[1]===row[1])))return {text:'资料冲突',row,ok:false};
 if(revisions.some(c=>c.keep==='next'&&(c.old[0]===a.target||c.next[0]===a.target)))return {text:'结果曾修订',row,ok:false};
 if(!row)return {text:rows.at(-1)?.[1]>a.last[1]?'待查期号':'等候开奖',row:null,ok:false};
 if(!prior||key(prior)!==key(a.last)||rows.indexOf(prior)+1!==rows.indexOf(row)||row[1]<=prior[1]||Records.merge([],[prior,row]).gaps.length)return {text:'期次不连续',row,ok:false};
 if(!/^(.+[\/.-])(\d+)$/.test(a.last[0])&&nextId(a.last[0])!==a.target&&!(a.last[0]===moId(a.last[1])&&a.target===moId(tomorrow(a.last[1]))&&row[1]===tomorrow(a.last[1])))return {text:'期号待确认',row,ok:false};
 if(row[1]===a.day)return {text:'同日未核时',row,ok:false};
 if(row[1]<a.day)return {text:'历史补录',row,ok:false};
 return {text:'已核对',row,ok:true};
}
function cleanRows(text,kind){
 let result=Records.parse(text);
 if(result.length===0)throw Error('请至少提供一期记录。');
 return result.map(r=>{
  if(r[1]>day())throw Error('第 '+r[0]+' 期日期在未来，请检查。');
  if(r[1]<'2002-08-01')throw Error('只接受 2002 年 8 月起的 49 号制资料。');
  if(kind==='hk'){
   const m=/^(\d{2}|\d{4})[\/.-](\d{1,3})$/.exec(r[0]);
   if(!m||m[1].slice(-2)!==r[1].slice(2,4)||!Number(m[2]))throw Error('香港期号须与年份相符，如 26/001。');
   return [m[1].slice(-2)+'/'+m[2].padStart(3,'0'),...r.slice(1)]
  }
  if((kind==='mo9'||kind==='moOld')&&r[0]!==moId(r[1]))throw Error('澳门公开资料的期号应为年份加当年第几天。其他来源请另建资料。');
  return r
 });
}
const okNums=p=>Array.isArray(p)&&p.length===6&&new Set(p).size===6&&p.every(x=>Number.isInteger(x)&&x>0&&x<50);
const okId=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9./_-]{0,39}$/i.test(s);
function verifyStore(db){
 if(db?.version!==1||!db.sources||!db.sources.hk||!db.sources.mo||!Array.isArray(db.ledger)||!Number.isFinite(db.limit)||db.limit<0||db.limit>1e8)throw Error('备份版本或结构不符。');
 for(const [k,s] of Object.entries(db.sources)){
  if(!/^(hk|mo\d*|moOld)$/.test(k)||typeof s.name!=='string'||!s.name.trim()||s.name.length>36||!Array.isArray(s.rows)||!Array.isArray(s.conflicts)||!Array.isArray(s.logs))throw Error('来源配置无效。');
  if(s.rows.length){
   const rs=cleanRows(s.rows.map(r=>r.join(',')).join('\n'),k);
   if(rs.length!==s.rows.length||rs.length>3000||rs.some((r,i)=>!okId(r[0])||JSON.stringify(r)!==JSON.stringify(s.rows[i]))||Records.merge([],rs).rows.length!==rs.length)throw Error('备份中有异常期次。');
  }
  if(s.resolved&&!Array.isArray(s.resolved))throw Error('核对记录有误。');
  for(const c of [...s.conflicts,...(s.resolved||[])])for(const r of [c.old,c.next]){
   if(!okId(r[0])||JSON.stringify(cleanRows(r.join(','),k)[0])!==JSON.stringify(r))throw Error('冲突记录异常。')
  }
  if(s.gzArchive!==undefined)GZ.validArchive(s.gzArchive,k);
  const arch=new Set();
  for(const a of s.logs){
   if(!okId(a.target)||!['main','extra'].includes(a.mode)||![10,20,30,50,100].includes(a.w)||!Number.isInteger(a.seed)||typeof a.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(a.day)||!Number.isFinite(a.stamp)||day(a.stamp)!==a.day||!okId(a.last[0])||key(cleanRows(a.last.join(','),k)[0])!==key(a.last)||!a.picks||!Object.keys(a.picks).length||!Object.entries(a.picks).every(([id,p])=>[...Engine.methods.map(m=>m.id),'manual','joint29','s290','s291','s292','s293','s294','cover2','cover3','cover4','cover5','fallback1','fallback2','fallback3','fallback4','fallback5'].includes(id)&&okNums(p)))throw Error('留档记录校验失败。')
   if(a.slots!==undefined&&(!a.slots||typeof a.slots!=='object'||!Object.entries(a.slots).every(([id,slot])=>Object.hasOwn(a.picks,id)&&typeof slot==='string'&&/^[A-E]$/.test(slot))))throw Error('留档组别异常。');
   if(a.specials!==undefined&&(!a.specials||a.mode!=='main'||typeof a.specials!=='object'||Array.isArray(a.specials)||Object.keys(a.picks).length!==Object.keys(a.specials).length||!Object.entries(a.specials).every(([id,n])=>Object.hasOwn(a.picks,id)&&Number.isInteger(n)&&n>=1&&n<=49&&!a.picks[id].includes(n))))throw Error('留档特别号校验失败。');
   for(const id of Object.keys(a.picks)){const x=[a.target,a.mode,id].join(':');if(arch.has(x))throw Error('存在重复留档。');arch.add(x)}
  }
 }
 for(const l of db.ledger)if(![l.cost,l.award].every(x=>Number.isFinite(x)&&x>=0&&x<=1e8)||typeof l.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(l.date)||typeof l.note!=='string'||l.note.length>60||!Number.isInteger(l.id))throw Error('账目校验失败。');
 return db
}
globalThis.Core={day,nameOf,nextId,nextDraw,moId,tomorrow,hkNextDate,schedule,score,assess,evaluate,snapshotStatus,cleanRows,okNums,okId,verifyStore,distribution}
})();
