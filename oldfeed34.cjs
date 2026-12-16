'use strict';

// 独立的老澳门资料抓取器。来源页必须明确写出“老澳门六合彩”，否则不接收。
const SOURCES = Object.freeze([
  'https://macajuc.com/drawNotice.php?lottery=oldmacau_lhc',
  'https://654lh.com/index.php?lot=macau&p=history'
]);
function cleanHTML(html) {
  return String(html || '').replace(/<!--[\s\S]*?-->/g, '');
}

function parseNotice(html) {
  const text = cleanHTML(html);
  if(!/class="lotteryTitle-l">老澳门六合彩<\/div>/.test(text)||!text.includes("老澳门六合彩開獎歷史"))throw Error("非老澳门公告");
  const out = [];
  const re = /data-history-issue=["'](\d{7})["']([\s\S]*?)(?=data-history-issue=["']\d{7}["']|$)/gi;
  let m;
  while ((m = re.exec(text))) {
    const issue = m[1], block = m[2];
    // The old-Macau page stores the draw timestamp and each ball as data-pos.
    const tm = block.match(/((?:20\d{2})[-\/]\d{1,2}[-\/]\d{1,2})/i);
    const date = tm ? tm[1].replace(/\//g, '-').replace(/-(\d)(?=-)/, '-0$1').replace(/-(\d)$/, '-0$1') : '';
    const balls = [];
    const br = /data-history-ball[^>]*data-pos=["'](\d)["'][\s\S]*?<div[^>]*class=["'][^"']*hisCode-item-number[^"']*["'][^>]*>[\s\S]*?<span[^>]*>\s*(\d{1,2})\s*<\/span>/gi;
    let b;
    while ((b = br.exec(block))) balls[Number(b[1]) - 1] = Number(b[2]);
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || balls.length !== 7 || [...balls].some(n => !Number.isInteger(n))) continue;
    const nums = balls.slice(0, 6).sort((a, b) => a - b), special = balls[6];
    if (new Set([...nums, special]).size !== 7 || nums.some(n => n < 1 || n > 49) || special < 1 || special > 49) continue;
    out.push([issue, date, ...nums, special]);
  }
  const byIssue = new Map();
  for (const row of out) { if(byIssue.has(row[0]))throw Error("重复期号"); byIssue.set(row[0], row); }
  return [...byIssue.values()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0], 'en', { numeric: true }));
}

require('./sync-feed.js');
function validate(rows){
  if(!rows.length)throw Error('未取得开奖记录');
  const parsed=DrawFeed.parse(rows.map(r=>r.join(',')).join('\n'),'moOld');
  if(JSON.stringify(parsed)!==JSON.stringify(rows))throw Error('历史开奖顺序或字段错误');
  for(let i=1;i<rows.length;i++)if(Date.parse(rows[i][1])-Date.parse(rows[i-1][1])!==86400000)throw Error('历史开奖不连续');
  return rows;
}
function parse654(html){
  if(!/<h2>\s*老澳门六合彩\s*·\s*开奖记录\s*<\/h2>/.test(html)||!html.includes('name="lot" value="macau"'))throw Error('非老澳门记录');
  const rows=[];
  for(const [,row] of html.matchAll(/<article class="history-record">([\s\S]*?)<\/article>/g)){
    const id=row.match(/<strong>(\d{7})<small>/)?.[1],day=row.match(/class="record-date">(\d{4}-\d\d-\d\d) /)?.[1];
    const ns=Array.from(row.matchAll(/class="record-orb [^"]+">(\d{1,2})<\/span>/g),b=>+b[1]);
    const special=Number(row.match(/特别号\s*<b>(\d{1,2})<\/b>/)?.[1]);
    if(!id||!day||ns.length!==7||!row.includes('record-special')||ns[6]!==special)throw Error('老澳门开奖格式有变');
    rows.push([id,day,...ns.slice(0,6).sort((a,b)=>a-b),special]);
  }
  return validate(rows.reverse());
}
async function load(url,parse,fetcher=fetch){
  const res=await fetcher(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(16000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const html=await res.text();
  if(html.length>3500000)throw Error('响应过长');
  return validate(parse(html));
}
function compare(a,b){
  const by=new Map(a.map(t=>[t[0],t]));
  let count=0;
  for(const row of b)if(by.has(row[0])){
    if(String(by.get(row[0]))!==String(row))throw Error('老澳门记录冲突 '+row[0]);
    count++;
  }
  if(count<3)throw Error('可比记录不足');
  return count;
}
async function fetchOld(base=[],fetcher=fetch){
  const results=await Promise.allSettled([load(SOURCES[0],parseNotice,fetcher),load(SOURCES[1],parse654,fetcher)]);
  const records=results.filter(x=>x.status==='fulfilled').map(x=>x.value).sort((a,b)=>b.at(-1)[1].localeCompare(a.at(-1)[1]));
  if(!records.length)throw Error('未取得老澳门公告，保留上次记录');
  if(records.length===2)compare(...records);
  if(base.length)compare(base,records[0]);
  return records[0];
}
module.exports={SOURCES,parseNotice,parse654,validate,fetchOld,load,compare};
