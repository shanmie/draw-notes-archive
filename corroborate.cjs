'use strict';
// Direct public reports only. A mirror and its origin must never cast two votes.
// A different host alone does not prove independent upstream production.
const pages=Object.freeze({
 h654:'https://654lh.com/history/macau_new.html',
 tao:'https://taotielotto.com/lottery/xamlhc/history',
 h138:'https://1386668.com/api/public/history?limit=10',
 xamApi:'https://www.xam128.com/api/v1/draws/am'
});
const names={h654:'654 历史',tao:'淘铁历史',h138:'138 历史',xamApi:'XAM 接口',xam:'XAM 月页',csv:'公开 CSV',primary:'188 直连'};
const iso=ms=>new Date(ms+28800000).toISOString().slice(0,10);
function issue(d){
 const y=d.slice(0,4);
 return y+String(1+(Date.parse(d)-Date.parse(y+'-01-01'))/86400000).padStart(3,'0');
}
const requireThat=(ok,why='来源格式待核')=>{if(!ok)throw Error(why)};
function draw(id,d,balls,now,clock){
 requireThat(typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&
   iso(Date.parse(d))===d&&id===issue(d)&&Array.isArray(balls)&&balls.length===7&&
   balls.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=49)&&new Set(balls).size===7);
 const slot=Date.parse(d+'T21:35:00+08:00');
 requireThat(now>=slot,'尚未到核验时间');
 if(clock!==undefined){
  requireThat(/^2[12]:[0-5]\d:[0-5]\d$/.test(clock));
  const time=Date.parse(d+'T'+clock+'+08:00');
  requireThat(time>=slot-180000&&time<=now,'日期或时间待核');
 }
 return {row:[id,d,...balls.slice(0,6).sort((a,b)=>a-b),balls[6]],order:balls.slice()};
}
function htmlRows(key,t,now){
 const tao=key==='tao';
 const html=t.replace(/<((?:script|style|noscript|template))\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi,'');
 const title=tao?/<h1>\s*新澳门六合彩\s*-\s*历史开奖\s*<\/h1>/g:/<h2>\s*新澳门六合彩\s*·\s*开奖记录\s*<\/h2>/g;
 requireThat((html.match(title)||[]).length===1&&(tao||html.includes('name="lot" value="macau_new"')));
 const rx=tao?/<tr>\s*<td>(\d{7})<\/td>\s*<td>(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)<\/td>[\s\S]*?<\/tr>/g:
 /<article class="history-record"><div class="record-head"><div><strong>(\d{7})<small>[^]*?<span class="record-date">(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)<\/span>[^]*?<\/article>/g;
 const items=[...html.matchAll(rx)];
 requireThat(items.length>=4&&items.length<=500);
 const seen=new Set();
 for(const [,id,d] of items){
  requireThat(!seen.has(id)&&!seen.has(d),'历史重复期冲突');seen.add(id);seen.add(d);
 }
 return items.slice(0,4).map(([block,id,d,clock])=>{
  const rxBall=tao?/<span class="ball ball-[a-z]+">(\d{1,2})<\/span>/g:/<span class="record-orb [^"]+">(\d{1,2})<\/span>/g;
  const special=tao?/class="ball-wrap special">\s*<span class="special-tag">特<\/span>\s*<span class="ball ball-[a-z]+">(\d{1,2})<\/span>/g:/特别号\s*<b>(\d{1,2})<\/b>/g;
  const balls=[...block.matchAll(rxBall)].map(m=>Number(m[1]));
  const marked=[...block.matchAll(special)];
  requireThat(marked.length===1&&balls[6]===Number(marked[0][1]),'特别号位置冲突');
  if(!tao)requireThat(block.includes('record-unit record-special')&&block.includes('已入库'));
  return draw(id,d,balls,now,clock);
 });
}
function parse(kind,text,base,day,now){
 if(!Object.hasOwn(pages,kind)||iso(now)!==day||now<Date.parse(day+'T21:35:00+08:00')||
    base.length<3||base.at(-1)[1]!==iso(Date.parse(day)-86400000))return null;
 const target=issue(day);
 let rows;
 if(kind==='xamApi'){
  const q=JSON.parse(text),x=q.data;
  requireThat(q.region==='am'&&q.mode==='latest'&&typeof x?.drawn_at==='string');
  if(x.draw_date<day&&x.period!==target)return null;
  requireThat(x.drawn_at.startsWith(x.draw_date+'T')&&/T\d\d:\d\d:\d\d\+08:00$/.test(x.drawn_at));
  rows=[draw(x.period,x.draw_date,x.numbers,now,x.drawn_at.slice(11,19))];
 }else if(kind==='h138'){
  const q=JSON.parse(text),a=q.data;
  requireThat(q.source==='published draw history'&&Array.isArray(a)&&a.length>=4&&a.length<=10);
  requireThat(new Set(a.map(r=>r.issue)).size===a.length&&new Set(a.map(r=>r.date)).size===a.length,'历史重复期冲突');
  rows=a.slice(0,4).map(r=>{
   requireThat(Array.isArray(r.numbers)&&r.numbers.length===6);
   return draw(r.issue,r.date,[...r.numbers,r.special],now);
  });
 }else rows=htmlRows(kind,text,now);
 if(rows[0].row[1]<day&&!rows.some(x=>x.row[0]===target))return null;
 requireThat(rows[0].row[0]===target&&rows[0].row[1]===day,'目标期冲突');
 for(let i=1;i<rows.length;i++){
  const old=base.at(-i);
  requireThat(old[1]===iso(Date.parse(day)-i*86400000)&&rows[i].row.join()===old.join(),'历史衔接冲突');
 }
 return rows[0];
}
function fresh(m,day,now){
 const t=Date.parse(m?.at),start=Date.parse(m?.start),server=Date.parse(m?.date),slot=Date.parse(day+'T21:35:00+08:00');
 if(!m||m.via!=='direct'||m.http!==200||!m.bytes||!m.digest||m.error||m.warning||
   /expired|stale|updating/i.test(m.cache||'')||!/^\d+$/.test(m.age??'0'))return false;
 const age=Number(m.age||0);
 return iso(now)===day&&start>=slot&&start<=t&&now>=t&&now-t<60000&&age<=60&&
    t-age*1000>=slot-180000&&server>=slot-180000&&server<=t+5000&&t-server<=60000&&
    ![...(m.control||'').matchAll(/(?:^|,)\s*(?:s-)?max-age\s*=\s*"?(\d+)/ig)].some(x=>age>0&&age>=Number(x[1]));
}
// Called only if the usual pair is unavailable. Poll all extra sources in
// parallel. An explicit conflict overrides any majority. The XAM API and
// monthly page share a group. A new pair must include a 3-row history check.
async function choose(base,day,capture,clock,seeds=[]){
 const entries=Object.entries(pages).filter(([k])=>k!=='xamApi'||!seeds.some(x=>x.key==='xam'));
 const responses=await Promise.all(entries.map(async([key,url])=>{
  let r;try{r=await capture(key,url)}catch{return null}
  if(!r||r.error||r.meta?.url!==url||r.meta.role!==key||!fresh(r.meta,day,clock()))return null;
  try{
   const x=parse(key,r.text,base,day,clock());
   return x?{key,meta:r.meta,...x}:null;
  }catch(e){if(e.message.includes('冲突'))throw e;return null}
 }));
 const all=seeds.concat(responses.filter(Boolean)),now=clock();
 const groups=new Map();
 for(const x of all){
  if(x.row[0]!==issue(day)||x.row[1]!==day||x.row.join()!==all[0].row.join()||
     x.order.join()!==all[0].order.join())throw Error('新澳门来源或七球原序冲突');
  if(!fresh(x.meta,day,now))continue;
  const group=x.key==='xamApi'?'xam':x.key;
  if(!groups.has(group))groups.set(group,x);
 }
 const accepted=[...groups.values()];
 if(accepted.length<2||!accepted.some(x=>['tao','h654','h138'].includes(x.key)))return null;
 return {...accepted[0],keys:accepted.map(x=>x.key),source:accepted.map(x=>names[x.key]).join(' + '),
  until:Math.min(...accepted.map(x=>Date.parse(x.meta.at)+60000))};
}
// A match without both 188 and XAM does not attest 188. Use only to
// veto contradictory direct observations; never add a vote from this list.
function hint(receipt,day){
 if(!receipt||receipt.error)return null;
 let p;try{p=JSON.parse(receipt.text)}catch{return null}
 const q=p?.areas?.mo;
 if(p?.version!==1||!q)return null;
 if(q.state==='conflict')return {conflict:true};
 if(q.state==='pending')return {pending:true};
 const g=q.groups,b=q.balls;
 if(q.state!=='match'||q.id!==issue(day)||q.date!==day||!Array.isArray(g)||g.length<2||
    new Set(g).size!==g.length||g.some(k=>!['188','xam','138','marksix'].includes(k))||
    !Array.isArray(b)||b.length!==7||new Set(b).size!==7||!b.every(n=>Number.isInteger(n)&&n>=1&&n<=49))return null;
 return {other:!g.includes('188')||!g.includes('xam'),order:b};
}
function prepare(capture){
 // The caller memoizes each role during a single run, including on retries.
 return Promise.all(Object.entries(pages).map(([role,url])=>capture(role,url))).catch(()=>null);
}
module.exports={parse,choose,hint,prepare};
