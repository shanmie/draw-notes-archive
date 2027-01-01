'use strict';
// Public new-Macau results only. Compare the seven positions before sorting the first six.
const {candidate,addDays}=require('./baodian.cjs');
const extraDraws=require('./corroborate.cjs');
const {createHash}=require('node:crypto');
const CSV='https://raw.githubusercontent.com/marksixdata/marksix-draws-dataset/main/data/macau.csv';

function utcDate(s) {
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.valueOf()) || d.toISOString().slice(0, 10) !== s) throw new Error(`日期无效：${s}`);
  return d;
}
function dayOfYear(s) { const d = utcDate(s); return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1; }
function normalize(row, region, today) {
  if (!Array.isArray(row) || row.length !== 9) throw new Error(`${region} 每期必须有期号、日期、六个正码和特别号`);
  const id = String(row[0]), date = String(row[1]); utcDate(date);
  if (date > today) throw new Error(`${region} ${id} 日期不能在未来`);
  const m = /^(\d{4})(\d{3})$/.exec(id);
  if (region!=='mo'||!m||Number(m[1])!==Number(date.slice(0,4))||Number(m[2])!==dayOfYear(date))
    throw Error('新澳门期号与日期不一致');
  if(row.slice(2).some(n=>typeof n!=='number'&&!(typeof n==='string'&&/^\d{1,2}$/.test(n))))throw Error('号码格式无效');
  const nums = row.slice(2).map(Number);
  if (nums.length !== 7 || !nums.every(Number.isInteger) || nums.some(n => n < 1 || n > 49) || new Set(nums).size !== 7) throw new Error(`${region} ${id} 号码必须为 1 至 49 且不重复`);
  return [id, date, ...nums.slice(0, 6).sort((a, b) => a - b), nums[6]];
}
function consecutive(a, b, region) {
  if (region === 'mo') {
    const next = new Date(Date.parse(`${a[1]}T00:00:00Z`) + 86400000), expectedDate = next.toISOString().slice(0, 10);
    const ay = Number(a[0].slice(0, 4)), by = Number(b[0].slice(0, 4)), ai = Number(a[0].slice(4)), bi = Number(b[0].slice(4));
    return b[1] === expectedDate && ((ay === by && bi === ai + 1) || (by === ay + 1 && bi === 1));
  }
  return false;
}
function splitCsv(text) {
  const rows = []; let row = [], value = '', quote = false;
  for (let i = 0; i < text.length; i += 1) { const ch = text[i];
    if (ch === '"') { if (quote && text[i + 1] === '"') { value += '"'; i += 1; } else quote = !quote; }
    else if (ch === ',' && !quote) { row.push(value.trim()); value = ''; }
    else if ((ch === '\n' || ch === '\r') && !quote) { if (ch === '\r' && text[i + 1] === '\n') i += 1; row.push(value.trim()); if (row.some(Boolean)) rows.push(row); row = []; value = ''; }
    else value += ch;
  }
  if(quote)throw Error('CSV 引号未闭合');
  if (value || row.length) { row.push(value.trim()); if (row.some(Boolean)) rows.push(row); }
  return rows;
}
// The maintained dataset has 21 attribute columns after the seven balls.
// Require an exact, versioned projection. Never infer a shifted special column.
function targetCsv(text,target,day,order){
 const rows=splitCsv(text.replace(/^\uFEFF/,'')),header=rows.shift()||[];
 const core='issue,date,n1,n2,n3,n4,n5,n6,special';
 const extended=core+',z1,z2,z3,z4,z5,z6,z_special,w1,w2,w3,w4,w5,w6,w_special,e1,e2,e3,e4,e5,e6,e_special';
 if(![core,extended].some(h=>h.split(',').length===header.length&&h===header.join(',')))throw Error('CSV 未核实的表头');
 const lines=rows.filter(r=>r[0]===target||r[1]===day);
 if(!lines.length&&rows.length){
  const last=rows.at(-1);
  if(/^\d{7}$/.test(last[0])&&/^\d{4}-\d\d-\d\d$/.test(last[1])&&last[1]<day)
   throw Error('CSV 尚未更新到 '+target+'，末期 '+last[0]+'（'+last[1]+'）');
 }
 if(lines.length!==1||lines[0][0]!==target||lines[0][1]!==day||lines[0].length!==header.length||
    lines[0].slice(2,9).some(n=>!/^\d{1,2}$/.test(n)))throw Error('CSV 目标期格式或完整性不足');
 const row=normalize(lines[0].slice(0,9),'mo',day);
 if(order)order.push(...lines[0].slice(2,9).map(Number));
 return row;
}
function bookLines(text){
 return String(text||'').replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi,'\n').replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]+>/g,'\n').replace(/&nbsp;|&#160;|&#xa0;/gi,' ').replace(/澳門/g,'澳门').replace(/＋/g,'+');
}
function challenge(text){
 return /(?:安全验证|安全驗證|滑块验证|滑塊驗證|验证您是真人|verify you are human|just a moment\.\.\.)/i.test(bookLines(text).slice(0,1200));
}
const due=(region,date)=>Date.parse(date+(region==='mo'?'T21:35:00+08:00':'T21:30:00+08:00'));
const HISTORY_URL='https://188kjw.vip/xamlhc';
function parseHistory(raw,now,order,day=new Date(+now+28800000).toISOString().slice(0,10)){
 if(challenge(raw))throw Error('188 返回安全验证页');
 const text=bookLines(String(raw).replace(/<!--[\s\S]*?-->/g,' '))
  .replace(/(?<=\d)\s*、\s*(?=\d)/g,' ').replace(/[\s|]+/g,' ').trim();
 // The rendered H1 may contain a boundary between the game and subtitle.
 // Keep the region and uniqueness guards, including for clipped page text.
 const titles=[...text.matchAll(/(新澳门|澳门|香港|宾果)\s*六合彩\s*(?:-\s*)?实时开奖结果/g)];
 if(titles.length!==1||titles[0][1]!=='新澳门'||text.split('最新开奖').length!==2||titles[0].index>text.indexOf('最新开奖'))throw Error('缺唯一新澳门开奖栏');
 const m=text.match(/最新开奖\s*·\s*第\s*(\d{7})\s*期\s*(\d{4}-\d\d-\d\d)\s+(\d\d:\d\d:\d\d)\s+((?:\d{1,2}\s+){5}\d{1,2}\s*\+\s*\d{1,2})(?=\s|$)(?!\s*(?:\+|\d{1,2}\b))/);
 if(!m)throw Error('最新开奖时间或七球不完整');
 if(m[2]!==day)throw Error('最新期未就绪，页面为 '+m[1]+' '+m[2]);
 const at=Date.parse(day+'T'+m[3]+'+08:00');
 if(!Number.isFinite(at)||at<due('mo',day)-180000||at>+now||due('mo',day)>+now)throw Error('尚未到公布时间');
 const row=normalize([m[1],m[2],...m[4].split(/\s*\+\s*|\s+/)],'mo',day);
 const lines=[...text.matchAll(/\b(\d{7})\s+(\d{4}-\d\d-\d\d)\s+((?:\d{1,2}\s+){5}\d{1,2}\s*\+\s*\d{1,2})(?=\s|$)(?!\s*(?:\+|\d{1,2}\b))/g)].filter(x=>x[1]===m[1]);
 if(lines.length!==1||lines[0].index<=m.index)throw Error('历史行缺失或不唯一');
 const r=lines[0],second=normalize([r[1],r[2],...r[3].split(/\s*\+\s*|\s+/)],'mo',day);
 const balls=x=>x.split(/\s*\+\s*|\s+/).map(Number);
 if(second.join()!==row.join()||balls(r[3]).join()!==balls(m[4]).join())throw Error('历史页内部冲突');
 if(order)order.push(...balls(m[4]));
 return row;
}
// rel=alternate JSON links on the 188 live and history pages. Both must
// describe the same draw. Together these are still just one 188 witness.
const API188='https://188kjw.vip/api/xamlhc/';
function parse188Pair(pair,day,now,order){
 const [a,b]=pair.map(c=>{
  if(c.error)throw Error(c.error);
  let v;try{v=JSON.parse(c.text)}catch{throw Error('188 原站数据格式待核')}
  if(c.meta.via!=='direct'||v?.slug!=='xamlhc'||v.name!=='新澳门六合彩'||v.timezone!=='Asia/Shanghai'||v.period_seconds!==86400)
   throw Error('188 原站栏目待核');
  return v;
 });
 const item=a.latest;
 if(!item||!Array.isArray(b.draws)||b.count!==b.draws.length||!b.draws.length||!Array.isArray(item.codes)||
    !item.codes.every(Number.isInteger)||typeof item.issue!=='string'||typeof item.time!=='string'||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(item.time))throw Error('188 原站数据不完整');
 const time=Date.parse(item.time.replace(' ','T')+'+08:00');
 if(item.time.slice(0,10)!==day||!(time>=due('mo',day)-180000&&time<=+now&&due('mo',day)<=+now)||
    new Date(time).toISOString()!==item.time_iso)throw Error('188 原站最新期未就绪');
 const first=b.draws[0];
 if(first?.issue!==item.issue||b.draws.filter(d=>d?.issue===item.issue||d?.time?.slice(0,10)===day).length!==1)
  throw Error('188 原站历史行未就绪');
 if(first.time!==item.time||first.time_iso!==item.time_iso||JSON.stringify(first.codes)!==JSON.stringify(item.codes))
  throw Error('188 原站最新与历史冲突');
 const row=normalize([item.issue,day,...item.codes],'mo',day);
 order.push(...item.codes);
 return row;
}
// Use only the original monthly series mapped to mo9. There are other
// series at this host with the same issue identifiers and different draws.
function xamUrl(day){
 utcDate(day);
 return 'https://www.xam128.com/index/history/route.php?month='+Number(day.slice(5,7))+'&region=am&year='+day.slice(0,4);
}
function parseXam(html,now,day,prior){
 const page=String(html).replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi,'');
 const selected='/index/history/route.php?region=am&amp;year='+day.slice(0,4)+'&amp;month='+Number(day.slice(5,7));
 const titles=page.match(/<title>[^<]*<\/title>/g)||[];
 if(challenge(page)||titles.length!==1||!/^<title>新澳門六合彩官方網站\s*·\s*澳門六合彩歷史記錄<\/title>$/.test(titles[0])||
    !page.includes('<a href="'+selected+'" aria-current="page">澳門六合彩</a>'))throw Error('XAM 栏目或月份未确认');
 const parts=page.match(/<article class="pub-draw-record">[\s\S]*?<\/article>/g)||[];
 const target=day.slice(0,4)+String(dayOfYear(day)).padStart(3,'0');
 const rows=parts.filter(p=>p.includes('第 '+target+' 期')||p.includes('datetime="'+day+'T'));
 if(rows.length!==1||rows[0]!==parts[0])throw Error('XAM 最新记录未就绪或重复');
 function unpack(part){
  const ids=[...part.matchAll(/<h2>第 (\d{7}) 期<\/h2>/g)];
  const times=[...part.matchAll(/<time datetime="(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)\+08:00">\1 \2<\/time>/g)];
  if(ids.length!==1||times.length!==1)throw Error('XAM 期号或日期不完整');
  const [,date,clock]=times[0],at=Date.parse(date+'T'+clock+'+08:00'),slot=due('mo',date);
  if(!(at>=slot-180000&&at<=+now&&+now>=slot))throw Error('XAM 开奖时间待核');
  const slots=[...part.matchAll(/<div class="draw-ball-slot( draw-ball-slot--special)?"\s+data-history-position="(\d+)"[^>]*>([\s\S]*?)<\/div>/g)];
  if(slots.length!==7||(part.match(/class="pub-ball"/g)||[]).length!==7)throw Error('XAM 七球不完整');
  const order=slots.map(([,special,pos,body],i)=>{
   const ball=body.match(/<span class="pub-ball" data-wave="[a-z]+">(\d{1,2})<\/span>/);
   if(!ball||pos!==String(i)||!!special!==(i===6)||body.includes('>特碼<')!==(i===6)||body.includes('>+<')!==(i===6))
    throw Error('XAM 七球位置待核');
   return Number(ball[1]);
  });
  return {row:normalize([ids[0][1],date,...order],'mo',day),order};
 }
 const current=unpack(parts[0]);
 if(current.row[0]!==target||current.row[1]!==day)throw Error('XAM 期号日期冲突');
 if(!prior||!consecutive(prior,current.row,'mo'))throw Error('XAM 与存档未衔接');
 // On day one the previous draw belongs to a different monthly page.
 if(prior[1].slice(0,7)===day.slice(0,7)){
  if(!parts[1])throw Error('XAM 上期记录未就绪');
  if(unpack(parts[1]).row.join()!==prior.join())throw Error('XAM 与上期存档冲突');
 }
 return current;
}
// A checked relay report can attest 188 only. It never votes for a second
// feed. An independent request from this runner must confirm the raw order.
const RELAY='https://d3ev8rmr.qwenwork.host/api/quick.json';
function readRelay(e,slot,target,day,now){
 const m=e?.meta;
 if(e?.error||!m||m.role!=='relay'||m.via!=='direct'||m.url!==RELAY||
    m.http!==200||!m.digest||!m.bytes||m.bytes>8192||!/^0$/.test(m.age??'0')||
    !/(?:^|,\s*)no-store(?:,|$)/i.test(m.control||'')||m.warning||
    /stale|expired|updating/i.test(m.cache||''))throw Error('快查无新鲜回执');
 const p=JSON.parse(e.text),q=p?.areas?.mo,b=q?.balls,g=q?.groups;
 const started=Date.parse(m.start),ended=Date.parse(m.at),stamp=Date.parse(p.at),server=Date.parse(m.date);
 // Upstream 188 is coalesced for at most 20 s by the pinned relay.
 if(p.version!==1||!Number.isFinite(stamp)||new Date(stamp).toISOString()!==p.at||
    !(stamp>=slot&&started>=slot&&started<=ended&&ended<=now&&stamp>=started-11000&&stamp<=ended+5000&&
    server>=started-2000&&server<=ended+5000&&now-stamp<40000&&now-ended<30000))throw Error('快查核对时间无效');
 if(q?.state==='conflict')throw Error('快查报告来源冲突');
 if(q?.id!==target||q.date!==day||q.state!=='match'||!Array.isArray(g)||g.length!==new Set(g).size||
    !g.includes('188')||!g.includes('xam')||g.some(x=>!['188','xam','138','marksix'].includes(x))||
    !Array.isArray(b)||b.length!==7||new Set(b).size!==7||!b.every(n=>Number.isInteger(n)&&n>0&&n<=49))
  throw Error('快查未取得当期完整 188 与 XAM 核验');
 return {row:normalize([target,day,...b],'mo',day),order:b.slice(),checkedAt:p.at,until:Math.min(stamp+40000,ended+30000)};
}

// Limit this reader to the public draws above. No historical archive, account
// or forecast data is sent to a feed. A transport failure differs from a
// complete HTTP response that is stale or has an invalid drawing.
const unavailable = e => e.error === 'transport' ||
  [408,500,502,503,504,520,521,522,523,524].includes(e.meta.http);

async function capture(role,url,fetcher,clock){
 const meta={role,url,via:'direct',start:new Date(clock()).toISOString()};
 const limit=role==='relay'?8192:768*1024;
 try{
  const r=await fetcher(url,{
   signal:AbortSignal.timeout(6500),cache:'no-store',redirect:'error',credentials:'omit',
   headers:{accept:['relay','api','xamApi','h138'].includes(role)?'application/json':role==='csv'?'text/csv':'text/html'}
  });
  meta.http=r.status;
  for(const [key,name] of Object.entries({control:'cache-control',date:'date',age:'age',cache:'cf-cache-status',warning:'warning'}))
   meta[key]=r.headers.get(name);
  if(r.status!==200||r.redirected||Number(r.headers.get('content-length'))>limit){
   await r.body?.cancel().catch(()=>{});
   return {meta,error:'unusable'};
  }
  const chunks=[];let size=0;
  for await(const v of r.body){
   size+=v.length;
   if(size>limit)return {meta,error:'oversized'};
   chunks.push(v);
  }
  const raw=Buffer.concat(chunks);
  meta.bytes=size;meta.digest=createHash('sha256').update(raw).digest('hex');
  meta.at=new Date(clock()).toISOString();
  if(!size||/stale|updating|expired/i.test(meta.cache||'')||/\b11[01]\b/.test(meta.warning||''))
   return {meta,error:'invalid'};
  return {meta,text:raw.toString('utf8')};
 }catch(err){
  return {meta,error:err?.cause?.message==='unexpected redirect'?'redirect':'transport'};
 }
}
const localDay=ms=>new Date(ms+28800000).toISOString().slice(0,10);
function pending(message){
 const err=Error(message);err.pending=true;throw err;
}
async function verifyCurrent(base,card,fetcher=fetch,clock=Date.now){
 const start=clock(),day=localDay(start),slot=due('mo',day),last=base.at(-1);
 if(!last||start<slot||last[1]>=day)return null;
 const target=day.slice(0,4)+String(dayOfYear(day)).padStart(3,'0');
 normalize(last,'mo',day);
 if(!consecutive(last,[target,day],'mo'))return null;
 if(card?.conflict)throw Error('宝典来源冲突');
 // A previous card may still be on screen. It cannot confirm a new draw.
 if(card&&card.issue===Number(last[0].slice(-3))){
  if(normalize([last[0],last[1],...card.nums],'mo',day).join()!==last.join())throw Error('宝典上一期冲突');
  card=null;
 }
 const book=card?candidate('mo9',card,base,start):null;
 if(card&&(!book||book[0]!==target))throw Error('宝典期号日期冲突');
 const get=(role,url)=>capture(role,url,fetcher,clock);
 const [direct,csv]=await Promise.all([get('history',HISTORY_URL),get('csv',CSV)]);
 let rawCsv=null;
 if(!csv.error){
  const order=[];
  try{
   const row=targetCsv(csv.text,target,day,order);
   // Check any overlapping retained records supplied by the CSV.
   const recent=new Map(base.slice(-3).map(r=>[r[0],r]));
   for(const r of splitCsv(csv.text)){
    const old=recent.get(r[0]);
    if(old&&normalize(r.slice(0,9),'mo',day).join()!==old.join())throw Error('CSV 历史冲突');
   }
   rawCsv={row,order};
  }catch(e){if(!e.message.startsWith('CSV 尚未更新'))throw e}
 }else if(!unavailable(csv))throw Error('CSV 未核实');
 const history=unavailable(direct)?Promise.all([get('api',API188+'latest'),get('api',API188+'draws')]):null;
 const monthly=!book&&!rawCsv?await get('xam',xamUrl(day)):null;
 const pair=await history;
 let other=book?{row:book,order:card.nums}:rawCsv;
 async function fallback(primary,hint){
  const seeds=[];
  if(rawCsv)seeds.push({key:'csv',...rawCsv,meta:csv.meta});
  else if(other&&!book)seeds.push({key:'xam',...other,meta:monthly.meta});
  if(primary)seeds.push(primary);
  const result=await extraDraws.choose(base,day,get,clock,seeds);
  if(!result||result.until<=clock()||clock()-start>=60000)pending('等待 XAM 或 CSV 与历史来源核实');
  if(hint?.order&&hint.order.join()!==result.order.join())throw Error('快查与备用来源原序冲突');
  if(book&&card.nums.join()!==result.order.join())throw Error('宝典与备用来源原序冲突');
  return {row:result.row,source:result.source+' 逐球一致，已核历史衔接'};
 }
 if(!other){
  if(monthly?.error&&!unavailable(monthly))pending('等待 XAM 或 CSV');
  if(!monthly?.error)try{other=parseXam(monthly.text,clock(),day,last)}
  catch(e){if(!e.message.includes('最新记录未就绪')||monthly.text.includes('第 '+target+' 期'))throw e}
 }
 let order=[],row,via='188 原页';
 if(pair?.every(unavailable)){
  // The relay counts only as the 188 observation. The other positions
  // must come from this job's own dated CSV or monthly page request.
  const data=await get('relay',RELAY);
  const hint=extraDraws.hint(data,day);
  if(hint?.conflict)throw Error('快查报告来源冲突');
  if(book||!other||unavailable(data)||hint?.pending||hint?.other)return fallback(null,hint);
  const proof=readRelay(data,slot,target,day,clock());
  row=proof.row;order=proof.order;via='188 快查';
 }else if(pair){
  if(pair.some(r=>r.error))pending('等待 188 两份回执');
  row=parse188Pair(pair,day,clock(),order);via='188 最新及历史';
 }else{
  if(direct.error)throw Error('188 原页无效');
  row=parseHistory(direct.text,clock(),order,day);
 }
 if(!other)return fallback({key:'primary',row,order,meta:pair?pair[0].meta:direct.meta});
 if(row[0]!==target||row[1]!==day||[other,rawCsv].some(r=>r&&(r.row.join()!==row.join()||r.order.join()!==order.join())))
  throw Error('新澳门来源或七球顺序冲突');
 if(clock()-start>=60000||localDay(clock())!==day)pending('本次核对过期');
 return {row,source:via+'与'+(book?'宝典':rawCsv?'公开 CSV':'直连 XAM')+' 逐球一致'};
}

module.exports={verifyCurrent};
