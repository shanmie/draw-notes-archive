'use strict';

// Offline contract tests for the shared New Macau verifier.  The fixtures are
// synthetic and deliberately avoid any live result or account data.
const assert = require('node:assert/strict');
const { verifyCurrent } = require('./new-macau.cjs');

const target = ['2028001', '2028-01-01', 3, 11, 19, 27, 35, 43, 47];
const base = [
  ['2027363', '2027-12-29', 1, 5, 9, 14, 22, 31, 38],
  ['2027364', '2027-12-30', 2, 6, 10, 15, 23, 32, 39],
  ['2027365', '2027-12-31', 4, 7, 12, 18, 26, 34, 41]
];
const now = Date.parse('2028-01-01T21:36:00+08:00');
const csvHeader = 'issue,date,n1,n2,n3,n4,n5,n6,special';
const quick = {
  version: 1,
  at: new Date(now).toISOString(),
  areas: { mo: { id: target[0], date: target[1], balls: target.slice(2), state: 'match', groups: ['188', 'xam'] } }
};

function response(body, status = 200, headers = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status, headers: { date: new Date(now).toUTCString(), age: '0', 'cache-control': 'no-store', ...headers }
  });
}
function xamPage(row = target) {
  const [id, day, ...balls] = row;
  const slots = balls.map((n, i) => `<div class="draw-ball-slot${i === 6 ? ' draw-ball-slot--special' : ''}" data-history-position="${i}">${i === 6 ? '<span>+</span><span>特碼</span>' : ''}<span class="pub-ball" data-wave="red">${n}</span></div>`).join('');
  return `<title>新澳門六合彩官方網站 · 澳門六合彩歷史記錄</title><a href="/index/history/route.php?region=am&amp;year=2028&amp;month=1" aria-current="page">澳門六合彩</a><article class="pub-draw-record"><h2>第 ${id} 期</h2><time datetime="${day}T21:35:40+08:00">${day} 21:35:40</time>${slots}</article>`;
}
function csv(row = target) { return `${csvHeader}\n${base.map(r => r.join(',')).join('\n')}\n${row.join(',')}`; }
function fetcher({ xam = true, csvText = csv(), quickBody = quick, all188Down = true } = {}) {
  return async url => {
    const u = String(url);
    if (/quick\.json/.test(u)) return response(quickBody);
    if (all188Down && (/188|xamlhc/.test(u))) return response('upstream unavailable', 520);
    if (/macau\.csv/.test(u)) return csvText===null ? response("late",520) : response(csvText);
    if (xam && /xam128|route\.php|history\/macau/.test(u)) return response(xamPage());
    return response('not found', 404);
  };
}
async function accepted(opts = {}) {
  const got = await verifyCurrent(base, null, fetcher(opts), () => now);
  assert.deepEqual(got?.row, target, 'accepted row preserves the six-number sort and special number');
  return got;
}

(async () => {
  await accepted();
  await accepted({csvText:null});

  // Before the 21:35 cutoff, a complete-looking page is still rejected.
  assert.equal(await verifyCurrent(base, null, fetcher(), () => Date.parse('2028-01-01T21:34:59+08:00')), null);

  // A stale relay receipt cannot certify a draw.
  const stale = structuredClone(quick);
  stale.at = new Date(now - 90000).toISOString();
  await assert.rejects(verifyCurrent(base, null, fetcher({quickBody:stale}), () => now), /时间无效/);

  // A single 188 group is insufficient, even when the seven numbers look valid.
  const oneSource = structuredClone(quick);
  oneSource.areas.mo.groups = ['188'];
  await assert.rejects(verifyCurrent(base,null,fetcher({quickBody:oneSource}),()=>now), /未取得/);

  // Wrong order and wrong date are vetoes, never a best-effort write.
  const wrongOrder = structuredClone(quick);
  wrongOrder.areas.mo.balls = [11, 3, 19, 27, 35, 43, 47];
  await assert.rejects(verifyCurrent(base,null,fetcher({quickBody:wrongOrder}),()=>now), /顺序冲突/);
  const wrongDate = structuredClone(quick);
  wrongDate.areas.mo.date = '2028-01-02';
  await assert.rejects(verifyCurrent(base,null,fetcher({quickBody:wrongDate}),()=>now), /未取得/);

  // A conflicting direct source must raise a conflict and stop the write.
  const conflictCsv = csv(['2028001', '2028-01-01', 3, 11, 19, 27, 35, 43, 48]);
  await assert.rejects(() => verifyCurrent(base, null, fetcher({ csvText: conflictCsv }), () => now), /conflict|冲突|mismatch/i);

  // An incomplete base, a gap, or a different region must never be bridged.
  assert.equal(await verifyCurrent(base.slice(0, 2), null, fetcher(), () => now), null);
  const gap = [...base.slice(0, 2), ['2027365', '2027-12-31', 4, 7, 12, 18, 26, 34, 41]];
  gap.push(['2028002', '2028-01-03', 4, 8, 12, 20, 28, 36, 44]);
  assert.equal(await verifyCurrent(gap, null, fetcher(), () => now), null);

  // Existing same-issue data is idempotent and does not rewrite the archive.
  assert.equal(await verifyCurrent([...base, target], null, fetcher(), () => now), null);
  // Direct HTML, the pair of JSON endpoints and the relay all compare the
  // original positions. A transport fallback cannot override a stale 200.
  const direct = '新澳门六合彩 - 实时开奖结果 最新开奖 · 第 2028001 期 2028-01-01 21:35:40 03 11 19 27 35 43 + 47 历史 2028001 2028-01-01 03 11 19 27 35 43 + 47';
  const html = async u => u.endsWith('/xamlhc') ? response(direct) : fetcher()(u);
  const card = {issue:1,nextIssue:2,month:1,day:2,nums:target.slice(2),confirmed:true};
  assert.deepEqual((await verifyCurrent(base,card,html,()=>now)).row,target);
  const flipped = {...card,nums:[11,3,19,27,35,43,47]};
  await assert.rejects(verifyCurrent(base,flipped,html,()=>now),/冲突/);
  const entry={issue:target[0],codes:target.slice(2),time:'2028-01-01 21:35:40',time_iso:'2028-01-01T13:35:40.000Z'};
  const api={slug:'xamlhc',name:'新澳门六合彩',timezone:'Asia/Shanghai',period_seconds:86400};
  const json = async u => u.endsWith('/latest') ? response({...api,latest:entry}) :
    u.endsWith('/draws') ? response({...api,count:1,draws:[entry]}) : fetcher()(u);
  assert.deepEqual((await verifyCurrent(base,null,json,()=>now)).row,target);
  const stalePage=async u=>u.endsWith('/xamlhc')?response(direct.replaceAll('2028-01-01','2027-12-31')):fetcher()(u);
  await assert.rejects(verifyCurrent(base,null,stalePage,()=>now),/未就绪/);
  await assert.rejects(verifyCurrent(base,null,fetcher({csvText:null,xam:false}),()=>now),/等待/);
  await assert.rejects(verifyCurrent(base,null,fetcher({csvText:csv().replace('special','unknown')}),()=>now),/表头/);
  await assert.rejects(verifyCurrent(base,null,fetcher({csvText:csv().replace('4,7,12','4,8,12')}),()=>now),/冲突/);
  await accepted({csvText:csvHeader+'\n'+base.at(-1).join(',')});

  const {readNewMacau}=require('./baodian-merge.cjs');
  let ms=now,retries=0;
  const options={clock:()=>ms,sleep:async n=>{retries++;ms+=n},fetcher:async url=>{
    if(url.endsWith('/quick.json')){
      if(!retries)return response('waiting',520);
      return response({...quick,at:new Date(ms).toISOString()},200,{date:new Date(ms).toUTCString()});
    }
    return fetcher()(url);
  }};
  const saved=structuredClone(base);
  assert.deepEqual(await readNewMacau(base,null,{},options),[target]);
  assert.deepEqual(base,saved);
  assert.equal(retries,1);
  assert.deepEqual(await readNewMacau([...base,target],null,{},options),[]);
  await assert.rejects(readNewMacau(base,{conflict:true},{},options),/conflict/);
  assert.equal(retries,1);
  const missing={...options,clock:()=>now,previous:async()=>[base.at(-1),target],fetcher:html};
  assert.deepEqual(await readNewMacau(base.slice(0,-1),null,{},missing),[base.at(-1),target]);
  assert.deepEqual(await readNewMacau(base.slice(0,-1),null,{},{...missing,clock:()=>now-120000}),[base.at(-1)]);
  assert.equal(retries,1);

  console.log('OK: shared New Macau cutoff, cross-year continuity, quick fallback, source groups, freshness, order, conflict, gap, and idempotence');
})().catch(err => { console.error(err); process.exitCode = 1; });
