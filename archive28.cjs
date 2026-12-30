'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
require('./records.js');require('./engine.js');require('./core.js');require('./forecast.js');require('./sync-feed.js');
// V29 is additive. The original five-group commitment remains the primary
// record and is never regenerated or overwritten by this study.
require('./gzchart.js');require('./joint29.js');require('./special29.js');
const Joint29=globalThis.Joint29,Special29=globalThis.Special29;
const {readCards,readRegion,dueDate}=require('./baodian-merge.cjs');
// moOld is a separate, explicitly labelled old-Macau feed. Its draw calendar
// follows the same Macau cutoff as mo9, while its rows and archive remain
// completely independent.
const keys=['hk','mo9','moOld'],hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const day=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const cutoff=date=>Date.parse(date+'T19:00:00+08:00');
const flat=groups=>Buffer.from(groups.flatMap(g=>[...g.nums,g.special]));
const meta=(k,a)=>JSON.stringify([1,k,a.target,a.date,a.last,a.stamp,a.hash]);
const seal=(pub,bytes,label)=>crypto.publicEncrypt({key:pub,oaepHash:'sha256',oaepLabel:Buffer.from(label),padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},bytes).toString('base64');
const score=(groups,row)=>groups.map(g=>[g.nums.filter(n=>row.slice(2,8).includes(n)).length,Number(g.special===row[8])]);
const hitLabel=(k,a)=>meta(k,a)+JSON.stringify([a.actual,a.checked]);
const studyMeta=(k,a)=>JSON.stringify([29,k,a.target,a.date,a.last,a.study.stamp,a.study.hash,a.hash]);
const studyHitLabel=(k,a)=>studyMeta(k,a)+JSON.stringify([a.actual,a.checked]);
const v37Meta=(k,a)=>JSON.stringify([37,k,a.target,a.date,a.last,a.stamp,a.hash]);
const v37StudyMeta=(k,a)=>JSON.stringify([37,k,a.target,a.date,a.last,a.study.stamp,a.study.hash,a.hash]);
const v37HitLabel=(k,a)=>v37Meta(k,a)+JSON.stringify([a.actual,a.checked]);
const v37StudyHitLabel=(k,a)=>v37StudyMeta(k,a)+JSON.stringify([a.actual,a.checked]);
require('./renew37.js');
const studyBytes=(prefix,k)=>{
 const base=Forecast.predict(prefix,5);
 const extra=Special29.predict(prefix,k,base);
 const joint=Joint29.predict(prefix);
 assert.equal(extra.length,5); assert.equal(joint?.nums?.length,6);
 const out=[];
 for(const [i,g] of extra.entries()){assert.deepEqual(g.nums,base[i].nums);out.push(g.special)}
 assert.equal(new Set(out).size,5);
 for(const g of [...extra,joint])assert(Core.okNums(g.nums)&&!g.nums.includes(g.special)&&Number.isInteger(g.special)&&g.special>=1&&g.special<=49);
 out.push(...joint.nums,joint.special); return {base,extra,joint,bytes:Buffer.from(out)}
};
const v37Bytes=(prefix,k)=>{
 const out=globalThis.Home37.run(prefix,k),base=out.base,five=out.five,joint=out.joint;
 assert.equal(base.length,5);assert.equal(five.length,5);assert.equal(joint?.nums?.length,6);
 base.forEach((g,i)=>{assert.equal(g.id,'b37'+i);assert(Core.okNums(g.nums)&&!g.nums.includes(g.special))});
 five.forEach((g,i)=>{assert.equal(g.id,'s37'+i);assert(Core.okNums(g.nums)&&!g.nums.includes(g.special))});
 assert.equal(new Set([...base,...five,joint].map(g=>g.special)).size,11);assert([...base,...five,joint].every(g=>g.special!==prefix.at(-1)[8]&&Number.isInteger(g.special)&&g.special>=1&&g.special<=49));
 assert.equal(joint.id,'joint37');assert(Core.okNums(joint.nums)&&!joint.nums.includes(joint.special));
 return {base,five,joint,baseBytes:flat(base),studyBytes:flat([...five,joint])};
};
function open(privateKey,k,a){
 if(a.v===37)return open37(privateKey,k,a);
 const unpack=(s,label)=>crypto.privateDecrypt({key:privateKey,oaepHash:'sha256',oaepLabel:Buffer.from(label),padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(s,'base64'));
 const bytes=unpack(a.sealed,meta(k,a));assert.equal(bytes.length,35);assert.equal(hash(bytes),a.hash);
 const groups=Array.from({length:5},(_,j)=>({id:j?'cover'+(j+1):'ensemble',nums:[...bytes.slice(j*7,j*7+6)],special:bytes[j*7+6]}));
 const scores=a.actual?JSON.parse(unpack(a.results,hitLabel(k,a)).toString()):null;
 if(a.actual)assert.deepEqual(scores,score(groups,a.actual));
 let study=null;
 if(a.study){
  const raw=unpack(a.study.sealed,studyMeta(k,a));assert.equal(raw.length,12);assert.equal(hash(raw),a.study.hash);
  const specials=[...raw.slice(0,5)],joint={id:'joint29',nums:[...raw.slice(5,11)],special:raw[11]};
  const sg=groups.map((g,i)=>({id:Special29.ids[i],nums:g.nums.slice(),special:specials[i]}));
  const ss=a.actual?JSON.parse(unpack(a.study.results,studyHitLabel(k,a)).toString()):null;
  if(a.actual)assert.deepEqual(ss,score(sg.concat(joint),a.actual));
  study={stamp:a.study.stamp,hash:a.study.hash,groups:sg,joint,actual:a.actual||null,scores:ss,checked:a.checked||null};
 }
 return {target:a.target,date:a.date,last:a.last,stamp:a.stamp,hash:a.hash,groups,actual:a.actual||null,scores,checked:a.checked||null,study}
}
function open37(privateKey,k,a){
 assert.equal(a.v,37);
 const unpack=(s,label)=>crypto.privateDecrypt({key:privateKey,oaepHash:'sha256',oaepLabel:Buffer.from(label),padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(s,'base64'));
 const bytes=unpack(a.sealed,v37Meta(k,a));assert.equal(bytes.length,35);assert.equal(hash(bytes),a.hash);
 const base=Array.from({length:5},(_,j)=>({id:'b37'+j,nums:[...bytes.slice(j*7,j*7+6)],special:bytes[j*7+6]}));
 assert(base.every(g=>Core.okNums(g.nums)&&!g.nums.includes(g.special)));
 const scores=a.actual?JSON.parse(unpack(a.results,v37HitLabel(k,a)).toString()):null;
 if(a.actual)assert.deepEqual(scores,score(base,a.actual));
 let study=null;
 if(a.study){const raw=unpack(a.study.sealed,v37StudyMeta(k,a));assert.equal(raw.length,42);assert.equal(hash(raw),a.study.hash);
  const five=Array.from({length:5},(_,j)=>({id:'s37'+j,nums:[...raw.slice(j*7,j*7+6)],special:raw[j*7+6]}));
  const joint={id:'joint37',nums:[...raw.slice(35,41)],special:raw[41]};
  assert([...five,joint].every(g=>Core.okNums(g.nums)&&!g.nums.includes(g.special)));
  const ss=a.actual?JSON.parse(unpack(a.study.results,v37StudyHitLabel(k,a)).toString()):null;
  if(a.actual)assert.deepEqual(ss,score([...five,joint],a.actual));
  study={stamp:a.study.stamp,hash:a.study.hash,groups:five,five,joint,actual:a.actual||null,checked:a.checked||null,scores:ss};
 }
 return {v:37,target:a.target,date:a.date,last:a.last,stamp:a.stamp,hash:a.hash,groups:base,base,five:study?.five||null,joint:study?.joint||null,actual:a.actual||null,scores,checked:a.checked||null,study};
}
// HKJC notice, 27 Dec 2026. The 29 and 31 Dec draws were cancelled.
// Keep the original sealed ticket in place. Never transfer its date or score.
const hkBreak=row=>row?.[0]==='26/137'&&row[1]==='2026-12-27';
function advance(k,rows,logs,pub,now){
 const last=rows.at(-1),{target,date}=k==='hk'&&hkBreak(last)
   ?{target:'27/001',date:'2027-01-02'}:Core.schedule(k,last,now);
 const pause=k==='hk'?rows.findIndex(hkBreak):-1;
 if(pause>=0&&rows[pause+1]){
  const next=rows[pause+1];
  assert(next[0]==='27/001'&&next[1]==='2027-01-02'&&now>=Date.parse('2027-01-02T21:30:00+08:00'),
    'Hong Kong calendar conflict after 26/137');
 }
 const next=logs.slice();let changed=false;
 const seen=new Set();
 for(let i=0;i<next.length;i++){
  const a=next[i];assert(!seen.has(a.target));seen.add(a.target);
  assert(a.v===undefined||a.v===37,'Unsupported archive version');
  assert(a.stamp<cutoff(a.date)&&a.stamp<=now&&a.sealed&&a.hash);
  if(pause>=0&&a.target==='26/138'&&a.date==='2026-12-29'&&hkBreak(a.last)){
   assert.deepEqual(a.last,rows[pause]);assert(!a.actual&&!a.results&&!a.study?.results);
   continue;
  }
  const pos=rows.findIndex(x=>x[0]===a.target);
  if(pos<0){
   if(a.actual||a.last[0]!==last[0])throw Error('Historical target mismatched');
   assert.deepEqual(a.last,last);
   if(a.v===37){
    if(!a.study&&target===a.target&&date===a.date&&now<cutoff(date)){
     const built=v37Bytes(rows,k);assert.equal(hash(built.baseBytes),a.hash);
     const pending={...a,study:{stamp:now,hash:hash(built.studyBytes)}};
     pending.study.sealed=seal(pub,built.studyBytes,v37StudyMeta(k,pending));next[i]=pending;changed=true
    }
    continue
   }
   if(!a.study&&target===a.target&&date===a.date&&now<cutoff(date)){
    const built=studyBytes(rows,k);assert.equal(hash(flat(built.base)),a.hash);
    const pending={...a,study:{stamp:now,hash:hash(built.bytes)}};
    pending.study.sealed=seal(pub,built.bytes,studyMeta(k,pending));
    next[i]=pending;changed=true
   }
   continue
  }
  const actual=rows[pos];assert.deepEqual(a.last,rows[pos-1]);
  assert(now>=cutoff(actual[1]),'Do not score before cutoff');
  if(a.study)assert(a.study.stamp>=a.stamp&&a.study.stamp<cutoff(actual[1])&&a.study.stamp<cutoff(a.date));
  if(a.stamp>=cutoff(actual[1]))throw Error('Archive after cutoff, do not score');
  if(a.actual){assert.deepEqual(a.actual,actual);continue}
  if(a.v===37){
   const built=v37Bytes(rows.slice(0,pos),k);assert.equal(hash(built.baseBytes),a.hash);
   const closed={...a,actual,checked:now};
   closed.results=seal(pub,Buffer.from(JSON.stringify(score(built.base,actual))),v37HitLabel(k,closed));
   if(a.study){assert.equal(hash(built.studyBytes),a.study.hash);closed.study={...a.study};closed.study.results=seal(pub,Buffer.from(JSON.stringify(score([...built.five,built.joint],actual))),v37StudyHitLabel(k,closed))}
   next[i]=closed;changed=true;continue
  }
  // The public runner has no read key. Reproduce only from the locked
  // prefix and accept it only if its 35 bytes match the original commitment.
  const groups=Forecast.predict(rows.slice(0,pos),5);
  if(hash(flat(groups))!==a.hash)throw Error('Locked forecast digest mismatch');
  const closed={...a,actual,checked:now};
  closed.results=seal(pub,Buffer.from(JSON.stringify(score(groups,actual))),hitLabel(k,closed));
  if(a.study){
   const rebuilt=studyBytes(rows.slice(0,pos),k);assert.equal(hash(rebuilt.bytes),a.study.hash);
   const sg=rebuilt.extra.concat([rebuilt.joint]);
   closed.study={...a.study};
   closed.study.results=seal(pub,Buffer.from(JSON.stringify(score(sg,actual))),studyHitLabel(k,closed));
  }
  next[i]=closed;changed=true
 }
 if(!seen.has(target)&&now<cutoff(date)&&day(now)>=last[1]&&rows.length>=10){
  if(next.some(a=>a.target===target))return {logs:next,changed,target,date,locked:true};
  const built=v37Bytes(rows,k),bytes=built.baseBytes;
  const a={v:37,target,date,last,stamp:now,hash:hash(bytes)};
  a.sealed=seal(pub,bytes,v37Meta(k,a));
  a.study={stamp:now,hash:hash(built.studyBytes)};
  a.study.sealed=seal(pub,built.studyBytes,v37StudyMeta(k,a));
  next.unshift(a);changed=true;
  return {logs:next,changed,target,date,locked:true};
 }
 return {logs:next,changed,target,date,locked:next.some(a=>a.target===target)}
}
function atomic(file,text){
 const temp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,text,{flag:'wx'});assert.equal(fs.readFileSync(temp,'utf8'),text);fs.renameSync(temp,file)
}
async function run(dir=__dirname,initial=false,loader){
 const cards=readCards(process.env.BAODIAN_CARDS);
 const file=path.join(dir,'archive.json'),pub=fs.readFileSync(path.join(dir,'public.pem'));
 const doc=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(doc.version,1);
 const errors=[];let changed=false;
 const summary=msg=>{if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,msg+'\n')};
 summary('### 三地开奖同步（北京时间 '+new Date(Date.now()+8*3600000).toISOString().slice(0,16).replace('T',' ')+'）\n\n| 地区 | 最近期号 | 开奖日期 | 特号 | 新增 | 来源核对 |\n| --- | --- | --- | --- | --- | --- |');
 for(const k of keys){
  const region={hk:'香港',mo9:'新澳门',moOld:'老澳门'}[k],report={source:'保留原记录'};
  try{
   const seedFile=path.join(dir,k+'.json');
   if(!fs.existsSync(seedFile)){
    if(k==='moOld')continue;
    throw Error('资料种子不存在：'+k+'.json');
   }
   const seed=JSON.parse(fs.readFileSync(seedFile,'utf8'));
   if(!doc[k]&&k!=='moOld')throw Error('Missing archive');
   const feed=doc[k]||{draws:[],logs:[]};
   const base=seed.concat(feed.draws);
   if(!initial){
    try{
     const incoming=await readRegion(k,base,cards,loader,report);
     const now=Date.now();
     for(const r of incoming){
      if(r[1]>day(now)||now<cutoff(r[1]))throw Error('Result not due')
     }
     base.push(...incoming)
     }catch(e){
     if(/conflict|冲突|不一致/.test(e.message))throw e;
     console.warn(k,'Source unavailable, using last validated history.',e.message.slice(0,105))
    }
   }
   const now=Date.now(),r=advance(k,base,feed.logs,pub,now);
   if(!doc[k]||r.changed||base.length!==seed.length+feed.draws.length){
    changed=true;doc[k]={draws:base.slice(seed.length),logs:r.logs}
   }
   console.log(k,'latest',base.at(-1)[0],'target',r.target,'locked',r.locked,'archives',r.logs.length);
   const due=k==='hk'&&hkBreak(base.at(-1))?r.date:dueDate(k,base.at(-1),cards[k],r.date);
   const last=base.at(-1);
   summary('| '+[region,last[0],last[1],String(last[8]).padStart(2,'0'),base.length-seed.length-feed.draws.length,report.source].join(' | ')+' |');
   if(now>Date.parse(due+'T23:59:59+08:00'))errors.push(k+' results overdue');
   if(!r.locked&&now<cutoff(r.date))errors.push(k+' missing forecast')
  }catch(e){summary('| '+region+' | — | — | — | 0 | 核对未通过，暂停该地区写入 |');errors.push(k+' '+e.message.slice(0,150))}
 }
 if(changed)atomic(file,JSON.stringify(doc)+'\n');
 if(errors.length)throw Error(errors.join(' / '));
 return doc
}
module.exports={run,advance,open,open37,score,hash,flat,cutoff,meta,hitLabel,v37Meta,v37StudyMeta};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1})
