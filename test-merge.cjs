'use strict';
const assert=require('node:assert/strict');
const merge=require('./independent-merge.cjs');
assert.deepEqual(Object.keys(merge).sort(),['dueDate','readNewMacau','readRegion','reconcile']);
assert.equal(merge.dueDate('hk',['27/001','2027-01-02'], '2027-01-03'),'2027-01-03');
assert.throws(()=>merge.reconcile('unknown',[['x','2027-01-01',1,2,3,4,5,6,7]],[]),/Invalid series/);
console.log('independent history merge tests passed');
const fs=require('node:fs');
require('./sync-feed.js');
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

for(const k of Object.keys(prior)){
 const base=prior[k],row=latest[k],before=structuredClone(base)
 assert.deepEqual(merge.reconcile(k,base,[row],at).batch,[row])
 assert.deepEqual(merge.reconcile(k,base,[row],at-120000).batch,[])
 assert.deepEqual(merge.reconcile(k,base,[],at).batch,[])
 assert.deepEqual(base,before)
}
const jobs=fs.readFileSync('.github/workflows/keep.yml','utf8');
assert.doesNotMatch(jobs,/public-cards|playwright|baodian/i)
assert.doesNotMatch(fs.readFileSync('archive28.cjs','utf8'),/BAODIAN_CARDS|readCards/)
assert.equal(fs.existsSync('.github/workflows/public-read.yml'),false)
console.log('OK: three regions, cutoff, missing draws, immutable history and no browser workflow')
