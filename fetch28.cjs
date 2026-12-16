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
    } catch(e){errors.push(c.name+': '+e.message)}
  }
  if(!valid.length)throw new Error('没有可用的公开资料'+(errors.length?'：'+errors.join('；'):''));
  valid.sort((a,b)=>b.latest.localeCompare(a.latest));
  const chosen=valid[0];
  // If two sources reach the same date but disagree, refuse the batch.
  const same=valid.filter(x=>x.latest===chosen.latest);
  for(const x of same)if(JSON.stringify(x.add)!==JSON.stringify(chosen.add))throw new Error('多个公开来源在最新期次存在冲突');
  return chosen.add;
}
module.exports={fetchRows};
