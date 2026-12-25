'use strict';

// Stateless fetcher for a GitHub Actions job. It returns validated rows only.
require('./sync-feed.js');
const API = 'https://api.github.com';
const RAW = 'https://raw.githubusercontent.com/marksixdata/marksix-draws-dataset/main/data/';
const CLOUD = 'https://wbkd29r4.qwenwork.host/api/';
const fileFor = k => k === 'hk' ? 'hkjc.csv' : k === 'mo9' ? 'macau.csv' : null;
const headers = {'user-agent':'number-notes-public-updater/1.0','accept':'text/csv,application/json'};

async function get(url, timeout=18000) {
  const r=await fetch(url,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});
  const text=await r.text();
  return {status:r.status,headers:r.headers,text};
}
async function readSource(url) {
  const r=await get(url);if(r.status!==200)throw new Error('HTTP '+r.status);
  if(r.text.length>3000000)throw new Error('资料过大');
  if(/json/i.test(r.headers.get('content-type')||'')||url.includes('/contents/')) {
    const o=JSON.parse(r.text);if(typeof o.content!=='string')throw new Error('GitHub 内容格式无效');
    return {text:Buffer.from(o.content.replace(/\s/g,''),'base64').toString('utf8'),headers:r.headers};
  }
  return {text:r.text,headers:r.headers};
}
async function fetchRows(k,base) {
  if(k==='moOld'){
    if(!Array.isArray(base))throw new Error('资料来源或历史格式无效');
    const mod=require('./oldfeed34.cjs');
    if(!mod||typeof mod.fetchOld!=='function')throw new Error('老澳门资料源未安装');
    const parsed=await mod.fetchOld(base);
    if(!Array.isArray(parsed))throw new Error('老澳门资料格式无效');
    return globalThis.DrawFeed.append(base,parsed,k);
  }
  const file=fileFor(k);if(!file||!Array.isArray(base))throw new Error('资料来源或历史格式无效');
  const candidates=[
    {name:'raw',url:RAW+file},
    {name:'contents',url:API+'/repos/marksixdata/marksix-draws-dataset/contents/data/'+file},
    {name:'cloud',url:CLOUD+(k==='hk'?'hkjc':'macau')+'.csv',cloud:true}
  ];
  const valid=[];const errors=[];
  for(const c of candidates){
    try {
      const got=await readSource(c.url);
      if(c.cloud&&String(got.headers.get('x-feed-state')||'').toLowerCase()!=='fresh')continue;
      const parsed=globalThis.DrawFeed.parse(got.text,k);
      const add=globalThis.DrawFeed.append(base,parsed,k);
      const latest=parsed.at(-1)?.[1]||'';
      valid.push({name:c.name,add,latest});
    } catch(e){
      if(/冲突|不一致/.test(e.message))throw e;
      errors.push(c.name+': '+e.message)
    }
  }
  valid.sort((a,b)=>b.latest.localeCompare(a.latest));
  const chosen=valid[0],current=chosen?.add||[];
  function agree(a,b){
    for(let i=0;i<Math.min(a.length,b.length);i++)if(String(a[i])!==String(b[i]))throw Error('多个来源对同一期的记录不一致');
  }
  for(const entry of valid)agree(current,entry.add);
  // A successful HTTP response can still be a draw behind. Check by local draw date,
  // allowing the evening run to settle before the display's late-warning threshold.
  const last=current.at(-1)||base.at(-1);
  const date=globalThis.Core?.schedule(k,last)?.date;
  const due=!date||Date.now()>=Date.parse(date+'T21:30:00+08:00');
  if(due){
    let extra;
    try{
      extra=k==='hk'?await require('./fallbackHK38.cjs').fetchHK(base):await require('./fallbackMO38.cjs').fetchNew(base);
    }catch(e){
      if(/冲突|不一致/.test(e.message))throw e;
      console.warn(k,'secondary feeds not confirmed:',e.message.slice(0,90));
    }
    if(extra){
      agree(current,extra);
      if(extra.length>current.length)return extra;
    }
  }
  if(!chosen)throw new Error('没有可用的公开资料'+(errors.length?'：'+errors.join('；'):''));
  return current;
}
module.exports={fetchRows};
