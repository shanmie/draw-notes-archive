'use strict';
// Read public draw cards in a separate, read-only Actions job. Never persist a profile or page.
const fs = require('node:fs');
const {parseCards} = require('./baodian.cjs');
// The second homepage is linked on the first. Both show the same three public result cards.
const pages = [
  'https://6fr12149966.49966gd.app:8445/ok.html',
  'https://yybbgg49966.49966gg.app:8446/ok.html#49966'
];
const regions = ['hk','mo9','moOld'];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function read(page,homepage) {
  const resp = await page.goto(homepage, {waitUntil:'domcontentloaded',timeout:22000});
  if (!resp?.ok()) throw Error('HTTP '+(resp?.status() || 'error'));
  let cards = {};
  for(let n=0;n<35;n++){
    const url=new URL(page.url());
    if(url.origin!==new URL(homepage).origin)throw Error('Unexpected redirect');
    const text=(await page.locator('body').innerText({timeout:4000})).slice(0,20000);
    if(/站点创建成功/.test(text)&&/本页面由系统自动生成/.test(text))throw Error('Default hosting page');
    if(/六合宝典/.test(await page.title())&&url.pathname==='/ok.html'){
      cards=parseCards(text);
      if(regions.every(k=>cards[k]))return cards;
    }
    await sleep(800);
  }
  if(/验证|安全检查|challenge|verification|security|captcha/i.test(await page.title()))throw Error('Verification required');
  if(!regions.some(k=>cards[k]))throw Error('No draw page');
  return cards;
}
async function collect() {
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({
    executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless:!process.env.DISPLAY, timeout:20000,
    env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:'C.UTF-8',
      ...(process.env.DISPLAY?{DISPLAY:process.env.DISPLAY,XAUTHORITY:process.env.XAUTHORITY}:{})}
  });
  const results=[];
  try {
    let selected=0;
    for (let attempt=0;attempt<3 && selected<pages.length;attempt++) {
      const ctx=await browser.newContext({
        locale:'zh-CN',timezoneId:'Asia/Hong_Kong',viewport:{width:1280,height:900},acceptDownloads:false
      });
      try {
        const page=await ctx.newPage();
        // Load the normal public page and its resources. Do not interact with verification prompts.
        page.on('popup',popup=>popup.close().catch(()=>{}));
        console.log('Checking public Baodian homepage',selected+1);
        const observed=await read(page,pages[selected]);
        results.push(observed);
        console.log('Public card issues',regions.map(k=>k+'='+(observed[k]?.issue||'pending')).join(' '));
        if (regions.every(k=>results.filter(x=>x[k]&&JSON.stringify(x[k])===JSON.stringify(observed[k])).length>=2)) break;
      } catch(err) {
        if(err.message==='Verification required'){
          console.warn('::warning::Public site verification required. Stopping public page checks for this run.');
          break;
        }
        selected++;
        const detail=err.message.match(/net::ERR_[A-Z_]+|HTTP \d+|Timeout|Unexpected redirect|Default hosting page|No draw page/i);
        console.log('Card read unavailable:',detail?.[0]||'no verified response');
      } finally { await ctx.close(); }
      if(attempt<2&&selected<pages.length)await sleep(2100);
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
  if(!regions.every(k=>cards[k]?.issue))console.warn('::warning::Some Baodian cards were unavailable. Check the independent feed results below.');
}
if(require.main===module)main().catch(()=>{console.warn('::warning::Browser unavailable, keep independent feeds enabled.');process.exitCode=1});
