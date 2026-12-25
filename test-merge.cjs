'use strict';
const assert=require('node:assert/strict');
const {readCards,readRegion,reconcile,dueDate,sourceLabel}=require('./baodian-merge.cjs');
const {candidate,parseCards}=require('./baodian.cjs');
const latest={
  hk:['26/136','2026-12-24',8,24,26,27,40,46,39],
  mo9:['2026358','2026-12-24',2,20,23,44,46,47,11],
  moOld:['2026358','2026-12-24',5,16,31,32,36,48,10]
};
const prior={
  hk:[['26/133','2026-12-17',9,35,37,42,44,46,43],['26/134','2026-12-19',4,18,19,38,39,42,17],['26/135','2026-12-22',2,19,25,29,33,42,15]],
  mo9:[['2026355','2026-12-21',1,5,12,20,21,42,6],['2026356','2026-12-22',24,26,33,37,39,41,40],['2026357','2026-12-23',2,14,24,25,27,44,45]],
  moOld:[['2026355','2026-12-21',3,8,18,31,36,37,5],['2026356','2026-12-22',3,6,23,32,36,45,2],['2026357','2026-12-23',18,30,31,39,43,47,7]]
};
const at=Date.parse('2026-12-24T21:31:00+08:00');
const cards=readCards(JSON.stringify({
  hk:{issue:136,nextIssue:137,month:12,day:27,nums:[8,24,46,27,40,26,39],confirmed:true},
  mo9:{issue:358,nextIssue:359,month:12,day:25,nums:[23,47,46,20,2,44,11],confirmed:true},
  moOld:{issue:358,nextIssue:359,month:12,day:25,nums:[36,31,32,5,16,48,10],confirmed:true}
}));
assert.deepEqual(readCards('{'),{});
assert.deepEqual(readCards(JSON.stringify({mo9:{...cards.mo9,nums:[1,2,3,4,5,6,1]}})),{});
for(const k of Object.keys(prior)){
  const check=(card=cards[k],rows=[],now=at)=>reconcile(k,prior[k],rows,card,now).batch;
  assert.deepEqual(check(),k==='hk'?[]:[latest[k]]);
  assert.deepEqual(check({...cards[k],confirmed:false}),[]);
  assert.deepEqual(check(cards[k],[latest[k]]),[latest[k]]);
  assert.deepEqual(check(null,[latest[k]]),[latest[k]]);
  assert.deepEqual(check(cards[k],[latest[k]],at-120000),[]);
  assert.deepEqual(reconcile(k,[...prior[k],latest[k]],[],cards[k],at).batch,[]);
  assert.throws(()=>check({conflict:true}),/conflict/);
  assert.throws(()=>check({...cards[k],nums:[1,2,3,4,5,6,7]},[latest[k]]),/conflict/);
}
assert.throws(()=>reconcile('mo9',prior.mo9,[latest.mo9],cards.moOld,at),/conflict/);
assert.match(sourceLabel('mo9',cards.mo9,false,[],[latest.mo9],prior.mo9.at(-1)),/两次核对/);
assert.match(sourceLabel('hk',cards.hk,true,[latest.hk],[latest.hk],prior.hk.at(-1)),/独立来源一致/);
assert.match(sourceLabel('hk',null,true,[latest.hk],[latest.hk],prior.hk.at(-1)),/备用公开来源已补入/);
assert.match(sourceLabel('hk',null,false,[],[],latest.hk),/保留原记录/);
assert.match(sourceLabel('hk',null,true,[],[],latest.hk),/备用来源无新增/);
assert.deepEqual(reconcile('mo9',prior.mo9,[],{...cards.mo9,day:26},at).batch,[]);
assert.deepEqual(reconcile('mo9',prior.mo9,[],{...cards.mo9,issue:359},at).batch,[]);
assert.equal(dueDate('hk',latest.hk,cards.hk,'2026-12-26'),'2026-12-27');
assert.equal(dueDate('hk',latest.hk,{...cards.hk,confirmed:false},'2026-12-26'),'2026-12-26');
require('./core.js');
assert.equal(Core.schedule('hk',latest.hk,at).date,'2026-12-26');
assert.equal(Core.schedule('hk',latest.hk,Date.parse('2026-12-26T23:30:00+08:00')).date,'2026-12-27');
assert.equal(Core.schedule('hk',latest.hk,Date.parse('2026-12-26T23:30:00+08:00')).late,false);
for(const [year,issue] of [[2026,365],[2028,366]]){
  const card={...cards.mo9,issue,nextIssue:1,month:1,day:1};
  const prefix=[[String(year)+(issue-1),year+'-12-30',1,2,3,4,5,6,7]];
  const result=reconcile('mo9',prefix,[],card,Date.parse(year+'-12-31T21:31:00+08:00')).batch;
  assert.equal(result[0][0],String(year)+issue);
}
const first=['27/001','2027-01-02',8,24,26,27,40,46,39];
assert.deepEqual(candidate('hk',{...cards.hk,issue:1,nextIssue:2,month:1,day:5},[latest.hk],Date.parse('2027-01-02T22:00:00+08:00'),first),first);
const text='香港第136期\n08\n24\n46\n27\n40\n26\n+\n39\n第137期: 12月27日\n';
assert.equal(parseCards(text+text).hk,null);
assert.equal(parseCards(text.replace('26\n+','+\n26')).hk,null);
assert.rejects(readRegion('hk',prior.hk,cards,async()=>{throw Error('来源冲突')}),/conflict/).then(()=>console.log('regional merge and calendar checks passed'));
