'use strict';
// Read public draw cards in a separate, read-only Actions job. Never persist a profile or page.
const fs = require('node:fs');
const {parseCards} = require('./baodian.cjs');
const homepage = 'https://6fr12149966.49966gd.app:8445/ok.html';
const regions = ['hk','mo9','moOld'];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function read(page) {
  const resp = await page.goto(homepage, {waitUntil:'domcontentloaded',timeout:22000});
  if (!resp?.ok()) throw Error('HTTP '+(resp?.status() || 'error'));
  let cards = {};
  // The heading often appears before the special number. Check all three independently.
  for (let n=0; n<18; n++) {
    if (new URL(page.url()).origin !== new URL(homepage).origin) throw Error('Unexpected redirect');
    const text = await page.locator('body').innerText({timeout:3500});
    cards = parseCards(text.slice(0,20000));
    if (regions.every(k => cards[k])) break;
    await sleep(800);
  }
  return cards;
}
async function collect() {
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({
    executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless:true, timeout:20000, env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'C.UTF-8'}
  });
  const results=[];
  try {
    for (let attempt=0;attempt<3;attempt++) {
      const ctx=await browser.newContext({
        locale:'zh-CN',timezoneId:'Asia/Hong_Kong',viewport:{width:420,height:900},
        serviceWorkers:'block',acceptDownloads:false
      });
      try {
        const page=await ctx.newPage();
        await ctx.route('**/*',route=>{
          const r=route.request(), u=new URL(r.url());
          const main = r.isNavigationRequest() && r.resourceType()==='document';
          if (u.protocol!=='https:' || (main && u.origin!==new URL(homepage).origin) ||
              ['image','font','media'].includes(r.resourceType())) return route.abort();
          return route.continue();
        });
        const observed=await read(page);
        results.push(observed);
        console.log('Public card issues',regions.map(k=>k+'='+(observed[k]?.issue||'pending')).join(' '));
        if (regions.every(k=>results.filter(x=>x[k]&&JSON.stringify(x[k])===JSON.stringify(observed[k])).length>=2)) break;
      } catch(err) {
        const detail=err.message.match(/net::ERR_[A-Z_]+|HTTP \d+|Timeout|Unexpected redirect/i);
        console.log('Card read unavailable:',detail?.[0]||'no verified response');
      } finally { await ctx.close(); }
      if(attempt<2)await sleep(2100);
    }
  } finally { await browser.close(); }
  const cards={};
  for (const k of regions) {
    const seen=results.map(r=>r[k]).filter(Boolean);
    const card=seen.at(-1);
    if (!card)continue;
    if (seen.some(c=>c.issue===card.issue&&String(c.nums)!==String(card.nums))) {
      cards[k]={conflict:true};
      continue;
    }
    cards[k]={...card,confirmed:seen.filter(c=>JSON.stringify(c)===JSON.stringify(card)).length>=2};
  }
  return cards;
}
async function main(){
  const cards=await collect();
  const status=regions.map(k=>k+' '+(cards[k]?.issue||'unavailable')+(cards[k]?.confirmed?' (twice)':''));
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Baodian public draw check · '+status.join(' / ')+'\n');
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'cards='+JSON.stringify(cards)+'\n');
  console.log('Baodian',status.join(' / '));
  if(!regions.some(k=>cards[k]?.issue))console.warn('::warning::Baodian did not return usable cards. Check the original feeds.');
}
if(require.main===module)main().catch(()=>{console.warn('::warning::Browser unavailable, keep independent feeds enabled.');process.exitCode=1});
