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
  let cards = {},lastText='';
  // The heading often appears before the special number. Check all three independently.
  for (let n=0; n<30; n++) {
    if (new URL(page.url()).origin !== new URL(homepage).origin) throw Error('Unexpected redirect');
    lastText = (await page.locator('body').innerText({timeout:3500})).slice(0,20000);
    cards = parseCards(lastText);
    if (regions.every(k => cards[k])) break;
    await sleep(800);
  }
  if(!regions.every(k=>cards[k])){
    const title=await page.title();
    const pageNames=['六合宝典','安全验证','安全检查','正在加载','访问受限','Access Denied','403 Forbidden','404 Not Found','Just a moment...'];
    const kind=/验证|安全检查|challenge|verification|captcha/i.test(title)?'verification page':
      /六合宝典/.test(title)?'Baodian homepage':'other page';
    // Log only fixed categories. Never print third-party text, browser identifiers, or cookies.
    const phrases=['禁止','区域','海外','地区','国家','访问','拒绝','拦截','验证','环境','网络','错误','代理','安全','升级','跳转','浏览器','线路','大陆','保护','防火墙','证书','异常','超时','阻止','不支持','已停止','微信','手机','请使用','请打开','网址','维护','域名','加载','刷新','重试','点击','继续','denied','forbidden','blocked','Access','China','region','country','restricted','protection','security','verify','javascript','loading','captcha','unavailable','redirect','error','Unsupported','request','proxy','VPN','403','404','502','503'];
    const markers=phrases.filter(s=>(title+' '+lastText).toLowerCase().includes(s.toLowerCase()));
    console.log('Public page status',pageNames.includes(title)?title:'unclassified',JSON.stringify(markers));
    const headings=(lastText.match(/(?:香港|新澳门|澳门)\s*第\s*\d+\s*期/g)||[]).length;
    console.log('Incomplete public draw page:',kind,'region headings',headings,'characters',lastText.length);
    if(kind==='verification page')throw Error('Verification required');
  }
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
    for (let attempt=0;attempt<3;attempt++) {
      const ctx=await browser.newContext({
        locale:'zh-CN',timezoneId:'Asia/Hong_Kong',viewport:{width:1280,height:900},acceptDownloads:false
      });
      try {
        const page=await ctx.newPage();
        // Load the normal public page and its resources. Do not interact with verification prompts.
        page.on('popup',popup=>popup.close().catch(()=>{}));
        const observed=await read(page);
        results.push(observed);
        console.log('Public card issues',regions.map(k=>k+'='+(observed[k]?.issue||'pending')).join(' '));
        if (regions.every(k=>results.filter(x=>x[k]&&JSON.stringify(x[k])===JSON.stringify(observed[k])).length>=2)) break;
      } catch(err) {
        if(err.message==='Verification required'){
          console.warn('::warning::Public site verification required. Stopping public page checks for this run.');
          break;
        }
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
