'use strict';
// New Macau only. These non-official publications are separate from the old-Macau feed.
require('./sync-feed.js');
function extract(html,i){
 const clean=String(html).replace(/<!--[\s\S]*?-->/g,'');
 const definitions=[
  [/<h1>\s*新澳门六合彩\s*-\s*历史开奖\s*<\/h1>/, /<tr>\s*<td>(\d{7})<\/td>\s*<td>(\d{4}-\d\d-\d\d) [\s\S]*?<\/tr>/g, /<span class="ball ball-[a-z]+">(\d{1,2})<\/span>/g, /class="ball-wrap special">\s*<span class="special-tag">特<\/span>\s*<span class="ball ball-[a-z]+">(\d{1,2})<\/span>/],
  [/<title>新澳門六合彩[^<]*歷史記錄/, /<article class="pub-draw-record">\s*<header[^>]*>\s*<h2>第\s*(\d{7})\s*期<\/h2>[^]*?<time datetime="(\d{4}-\d\d-\d\d)T[^]*?<\/article>/g, /<span class="pub-ball" data-wave="[a-z]+">(\d{1,2})<\/span>/g, /<span class="pub-sr-only">特碼<\/span>\s*<span class="pub-ball" data-wave="[a-z]+">(\d{1,2})<\/span>/],
  [/<h2>\s*新澳门六合彩\s*·\s*开奖记录\s*<\/h2>/, /<article class="history-record"><div class="record-head"><div><strong>(\d{7})<small>[^]*?<span class="record-date">(\d{4}-\d\d-\d\d) [^]*?<\/article>/g, /<span class="record-orb [^"]+">(\d{1,2})<\/span>/g, /特别号\s*<b>(\d{1,2})<\/b>/]
 ];
 const [title,rows,balls,special]=definitions[i];
 if(!title.test(clean)||(i===2&&!clean.includes('name="lot" value="macau_new"')))throw Error('非新澳门历史');
 const data=[];
 for(const [part,id,date] of clean.matchAll(rows)){
  const ns=Array.from(part.matchAll(balls),m=>+m[1]);
  if(ns.length!==7||ns[6]!==Number(part.match(special)?.[1]))throw Error('未确认新澳门特别号');
  data.push([id,date,...ns].join(','));
 }
 if(data.length<3)throw Error('新澳门重叠期数不足');
 return DrawFeed.parse(data.join('\n'),'mo9');
}
async function fetchNew(base,fetcher=fetch){
 const date=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const urls=['https://taotielotto.com/lottery/xamlhc/history',
   'https://www.xam128.com/index/history/route.php?month='+date.slice(5,7)+'&region=am&year='+date.slice(0,4),
   'https://654lh.com/history/macau_new.html'];
 const all=await Promise.allSettled(urls.map(async(url,i)=>{
  const r=await fetcher(url,{signal:AbortSignal.timeout(14000),redirect:'error',cache:'no-store'});
  if(!r.ok||+r.headers?.get('content-length')>3000000)throw Error('HTTP');
  const html=await r.text();if(html.length>3000000)throw Error('响应过长');
  return DrawFeed.append(base,extract(html,i),'mo9');
 }));
 const batches=all.filter(x=>x.status==='fulfilled').map(x=>x.value).sort((a,b)=>b.length-a.length);
 if(batches.length<2)throw Error('新澳门未取得两个可比来源');
 // Only the contiguous prefix seen on at least two sites can enter the ledger.
 const checked=[];
 for(let i=0;i<batches[1].length;i++){
  const values=batches.map(a=>a[i]).filter(Boolean);
  if(values.some(v=>String(v)!==String(values[0])))throw Error('新澳门来源冲突');
  checked.push(values[0]);
 }
 return checked;
}
module.exports={extract,fetchNew};
