'use strict';
const {candidate,addDays}=require('./baodian.cjs');
const {fetchRows}=require('./fetch28.cjs');
const keys=['hk','mo9','moOld'];
const day=now=>new Date(now+28800000).toISOString().slice(0,10);
const label=k=>({hk:'Hong Kong',mo9:'New Macau',moOld:'Old Macau'})[k];

function readCards(raw) {
  const cards={};
  if(!raw||raw.length>2000)return cards;
  let src;try{src=JSON.parse(raw)}catch{return cards}
  for(const k of keys){
    const c=src?.[k];
    if(c?.conflict===true){cards[k]={conflict:true};continue}
    if(!c||![c.issue,c.nextIssue,c.month,c.day].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=366))continue;
    if(c.month>12||c.day>31||!Array.isArray(c.nums)||c.nums.length!==7||
       !c.nums.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=49)||new Set(c.nums).size!==7)continue;
    cards[k]={issue:c.issue,nextIssue:c.nextIssue,month:c.month,day:c.day,nums:c.nums,confirmed:c.confirmed===true};
  }
  return cards;
}
function conflict(k){throw Error(label(k)+' source conflict. No write for this region.')}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function match(card,row){
  return card.issue===Number(row[0].slice(-3)) &&
    same(row.slice(2),[...card.nums.slice(0,6).sort((a,b)=>a-b),card.nums[6]]);
}
function reconcile(k,base,rows,card,now=Date.now()){
  if(!keys.includes(k)||!base.length)throw Error('Invalid series');
  const today=day(now), recent=base.slice(-3);
  // Never commit an incomplete drawing, a preview or an early result from another feed.
  const additions=rows.filter(r=>Date.parse(r[1]+'T21:30:00+08:00')<=now);
  const finish=(batch,note)=>({
    batch:globalThis.DrawFeed.append(base,recent.concat(batch),k,today),
    note
  });
  if(card?.conflict)conflict(k);
  if(!card)return finish(additions,'Original feeds only');
  const context=recent.concat(additions);
  const matching=context.find(r=>Number(r[0].slice(-3))===card.issue);
  if(matching){
    if(!match(card,matching))conflict(k);
    return finish(additions,'Baodian matched '+matching[0]+(matching===context.at(-1)?'':' (previous issue)'));
  }
  // Hong Kong draws have no daily issue-to-date mapping. Use an independently dated draw.
  if(k==='hk')return finish(additions,'Baodian pending an independent dated Hong Kong result');
  if(!card.confirmed)return finish(additions,'Waiting for a second independent page load');
  const row=candidate(k,card,base.concat(additions),now);
  if(row&&row[1]===addDays(context.at(-1)[1],1))
    return finish([...additions,row],'Baodian confirmed twice '+row[0]);
  return finish(additions,'No continuous new Baodian draw yet');
}
function sourceLabel(k,card,independent,rows,batch,latest){
  const tail=batch.at(-1);
  const used=card && tail && match(card,tail);
  const verified=tail && rows.some(r=>same(r,tail));
  if(used && verified)return '六合宝典与独立来源一致';
  if(used && k!=='hk' && card.confirmed)return '六合宝典两次核对一致';
  if(verified)return '备用公开来源已补入';
  if(card && match(card,latest))return '六合宝典与现有记录一致';
  if(!independent)return '未取得可核实的新数据，保留原记录';
  return card?'六合宝典暂未核实新期，备用来源无新增':'六合宝典未返回有效记录，备用来源无新增';
}
// Only the live mo9 row goes through the two-page check. Keep the ordinary
// historical importer for missed prior dates and exclude today's row from it.
async function readNewMacau(base,card,report,options={}){
 const {verifyCurrent}=require('./new-macau.cjs');
 const {clock=Date.now,fetcher=fetch,previous=fetchRows,sleep=ms=>new Promise(r=>setTimeout(r,ms))}=options;
 const today=day(clock()),latest=base.at(-1);
 if(card?.conflict)conflict('mo9');
 const past=addDays(latest[1],1)<today
  ?(await previous('mo9',base)).filter(r=>r[1]<today)
  :[];
 const history=base.concat(past);
 const held=card&&history.slice(-3).find(r=>card.issue===Number(r[0].slice(-3)));
 if(held&&!match(card,held))conflict('mo9');
 const last=history.at(-1);
 const finish=(extra,description)=>{
  if(report)report.source=description;
  console.log('New Macau',description);
  return reconcile('mo9',base,past.concat(extra),null,clock()).batch;
 };
 if(last[1]>=today||addDays(last[1],1)!==today||clock()<Date.parse(today+'T21:35:00+08:00'))
  return finish([],past.length?'历史补齐':'未到新期或已归档');
 for(let attempt=0;attempt<2;attempt++){
  if(day(clock())!==today)break;
  try{
   const result=await verifyCurrent(history,card,fetcher,clock);
   if(result)return finish([result.row],result.source);
   break;
  }catch(err){
   if(/冲突|不一致|conflict/i.test(err.message))conflict('mo9');
   if(attempt===0&&clock()<Date.parse(today+'T21:45:00+08:00')&&
      (err.pending||/未就绪|未取得|时间无效|快查无新鲜/.test(err.message))){
    await sleep(21000);
    continue;
   }
   console.warn('New Macau checks pending:',err.message.slice(0,90));
   break;
  }
 }
 return finish([],'等待新澳门当期双源核验');
}

async function readRegion(k,base,cards,loader=fetchRows,report){
  if(k==='mo9'&&loader===fetchRows)return readNewMacau(base,cards.mo9,report);
  let rows=[],independent=true;
  try{rows=await loader(k,base)}
  catch(e){
    if(/冲突|不一致|mismatch|conflict/i.test(e.message))conflict(k);
    independent=false;
    console.warn(k,'Independent feeds unavailable or late');
  }
  const result=reconcile(k,base,rows,cards[k]);
  if(report)report.source=sourceLabel(k,cards[k],independent,rows,result.batch,base.at(-1));
  console.log(label(k),independent?result.note:'Independent feeds unavailable: '+result.note);
  return result.batch;
}
// A same-issue announcement may defer only the overdue warning. It can never change a sealed forecast.
function dueDate(k,row,card,estimated){
  if(k!=='hk'||!card?.confirmed||!match(card,row))return estimated;
  for(let i=1;i<=10;i++){
    const d=addDays(row[1],i);
    if(Number(d.slice(5,7))===card.month&&Number(d.slice(8))===card.day&&
       (card.nextIssue===card.issue+1||card.nextIssue===1&&d.slice(0,4)!==row[1].slice(0,4)))return d;
  }
  return estimated;
}
module.exports={readNewMacau,readCards,reconcile,readRegion,dueDate,sourceLabel};
