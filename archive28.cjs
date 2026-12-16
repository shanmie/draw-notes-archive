'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
require('./records.js');require('./engine.js');require('./core.js');require('./forecast.js');require('./sync-feed.js');
const {fetchRows}=require('./fetch28.cjs');
const keys=['hk','mo9'],hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const day=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const cutoff=date=>Date.parse(date+'T19:00:00+08:00');
const flat=groups=>Buffer.from(groups.flatMap(g=>[...g.nums,g.special]));
const meta=(k,a)=>JSON.stringify([1,k,a.target,a.date,a.last,a.stamp,a.hash]);
const seal=(pub,bytes,label)=>crypto.publicEncrypt({key:pub,oaepHash:'sha256',oaepLabel:Buffer.from(label),padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},bytes).toString('base64');
const score=(groups,row)=>groups.map(g=>[g.nums.filter(n=>row.slice(2,8).includes(n)).length,Number(g.special===row[8])]);
const hitLabel=(k,a)=>meta(k,a)+JSON.stringify([a.actual,a.checked]);
function open(privateKey,k,a){
 const unpack=(s,label)=>crypto.privateDecrypt({key:privateKey,oaepHash:'sha256',oaepLabel:Buffer.from(label),padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(s,'base64'));
 const bytes=unpack(a.sealed,meta(k,a));assert.equal(bytes.length,35);assert.equal(hash(bytes),a.hash);
 const groups=Array.from({length:5},(_,j)=>({id:j?'cover'+(j+1):'ensemble',nums:[...bytes.slice(j*7,j*7+6)],special:bytes[j*7+6]}));
 const scores=a.actual?JSON.parse(unpack(a.results,hitLabel(k,a)).toString()):null;
 if(a.actual)assert.deepEqual(scores,score(groups,a.actual));
 return {target:a.target,date:a.date,last:a.last,stamp:a.stamp,hash:a.hash,groups,actual:a.actual||null,scores,checked:a.checked||null}
}
function advance(k,rows,logs,pub,now){
 const last=rows.at(-1),{target,date}=Core.schedule(k,last,now);
 const next=logs.slice();let changed=false;
 const seen=new Set();
 for(let i=0;i<next.length;i++){
  const a=next[i];assert(!seen.has(a.target));seen.add(a.target);
  assert(a.stamp<cutoff(a.date)&&a.stamp<=now&&a.sealed&&a.hash);
  const pos=rows.findIndex(x=>x[0]===a.target);
  if(pos<0){if(a.actual||a.last[0]!==last[0])throw Error('Historical target mismatched');continue}
  const actual=rows[pos];assert.deepEqual(a.last,rows[pos-1]);
  if(a.stamp>=cutoff(actual[1]))throw Error('Archive after cutoff, do not score');
  if(a.actual){assert.deepEqual(a.actual,actual);continue}
  // The public runner has no read key. Reproduce only from the locked
  // prefix and accept it only if its 35 bytes match the original commitment.
  const groups=Forecast.predict(rows.slice(0,pos),5);
  if(hash(flat(groups))!==a.hash)throw Error('Locked forecast digest mismatch');
  const closed={...a,actual,checked:now};
  closed.results=seal(pub,Buffer.from(JSON.stringify(score(groups,actual))),hitLabel(k,closed));
  next[i]=closed;changed=true
 }
 if(!seen.has(target)&&now<cutoff(date)&&day(now)>=last[1]&&rows.length>=10){
  const groups=Forecast.predict(rows,5),bytes=flat(groups);
  const a={target,date,last,stamp:now,hash:hash(bytes)};
  a.sealed=seal(pub,bytes,meta(k,a));
  next.unshift(a);changed=true
 }
 return {logs:next,changed,target,date,locked:next.some(a=>a.target===target)}
}
function atomic(file,text){
 const temp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(temp,text,{flag:'wx'});assert.equal(fs.readFileSync(temp,'utf8'),text);fs.renameSync(temp,file)
}
async function run(dir=__dirname,initial=false){
 const file=path.join(dir,'archive.json'),pub=fs.readFileSync(path.join(dir,'public.pem'));
 const doc=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(doc.version,1);
 const errors=[];let changed=false;
 for(const k of keys){
  try{
   const seed=JSON.parse(fs.readFileSync(path.join(dir,k+'.json'),'utf8'));
   const feed=doc[k],base=seed.concat(feed.draws);
   if(!initial){
    try{
     const incoming=await fetchRows(k,base);
     const now=Date.now();
     for(const r of incoming){
      if(r[1]>day(now)||now<cutoff(r[1]))throw Error('Result not due')
     }
     base.push(...incoming)
    }catch(e){console.warn(k,'Source unavailable, using last validated history.',e.message.slice(0,105))}
   }
   const now=Date.now(),r=advance(k,base,feed.logs,pub,now);
   if(r.changed||base.length!==seed.length+feed.draws.length){
    changed=true;doc[k]={draws:base.slice(seed.length),logs:r.logs}
   }
   console.log(k,'latest',base.at(-1)[0],'target',r.target,'locked',r.locked,'archives',r.logs.length);
   if(now>Date.parse(r.date+'T23:59:59+08:00'))errors.push(k+' results overdue');
   if(!r.locked&&now<cutoff(r.date))errors.push(k+' missing forecast')
  }catch(e){errors.push(k+' '+e.message.slice(0,150))}
 }
 if(changed)atomic(file,JSON.stringify(doc)+'\n');
 if(errors.length)throw Error(errors.join(' / '));
 return doc
}
module.exports={run,advance,open,score,hash,flat,cutoff,meta,hitLabel};
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1})