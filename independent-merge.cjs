'use strict';
const {fetchRows}=require('./fetch28.cjs');
const keys=['hk','mo9','moOld'];
const day=now=>new Date(now+28800000).toISOString().slice(0,10);
const addDays=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const label=k=>({hk:'Hong Kong',mo9:'New Macau',moOld:'Old Macau'})[k];
function conflict(k){throw Error(label(k)+' source conflict. No write for this region.')}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function reconcile(k,base,rows,now=Date.now()){
 if(!keys.includes(k)||!base.length)throw Error('Invalid series');
 const today=day(now),recent=base.slice(-3);
 const additions=rows.filter(r=>Date.parse(r[1]+'T21:30:00+08:00')<=now);
 return {batch:globalThis.DrawFeed.append(base,recent.concat(additions),k,today),note:additions.length?'Independent feeds appended':'Independent feeds only'};
}
async function readNewMacau(base,report,options={}){
 const {verifyCurrent}=require('./new-macau.cjs');
 const {clock=Date.now,fetcher=fetch,previous=fetchRows,sleep=ms=>new Promise(r=>setTimeout(r,ms))}=options;
 const today=day(clock()),latest=base.at(-1);
 const past=addDays(latest[1],1)<today?(await previous('mo9',base)).filter(r=>r[1]<today):[];
 const history=base.concat(past),last=history.at(-1);
 const finish=(extra,description)=>{if(report)report.source=description;console.log('New Macau',description);return reconcile('mo9',base,past.concat(extra),clock()).batch};
 if(last[1]>=today||addDays(last[1],1)!==today||clock()<Date.parse(today+'T21:35:00+08:00'))return finish([],past.length?'Historical backfill':'Not due or already archived');
 for(let attempt=0;attempt<2;attempt++){
  if(day(clock())!==today)break;
  try{const result=await verifyCurrent(history,fetcher,clock);if(result)return finish([result.row],result.source);break}
  catch(err){
   if(/冲突|不一致|conflict/i.test(err.message))conflict('mo9');
   if(attempt===0&&clock()<Date.parse(today+'T21:45:00+08:00')&&(err.pending||/未就绪|未取得|时间无效|快查无新鲜/.test(err.message))){await sleep(21000);continue}
   console.warn('New Macau checks pending:',err.message.slice(0,90));break;
  }
 }
 return finish([],'Waiting for New Macau independent verification');
}
async function readRegion(k,base,loader=fetchRows,report){
 if(k==='mo9'&&loader===fetchRows)return readNewMacau(base,report);
 let rows=[],independent=true;
 try{rows=await loader(k,base)}catch(e){if(/冲突|不一致|mismatch|conflict/i.test(e.message))conflict(k);independent=false;console.warn(k,'Independent feeds unavailable or late')}
 const result=reconcile(k,base,rows);
 if(report)report.source=rows.length?'Independent public history appended':'No new independently verified history';
 console.log(label(k),independent?result.note:'Independent feeds unavailable: '+result.note);
 return result.batch;
}
function dueDate(k,row,estimated){return estimated}
module.exports={readNewMacau,reconcile,readRegion,dueDate};
