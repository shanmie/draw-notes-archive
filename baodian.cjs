'use strict';
const labels = {'香港':'hk','新澳门':'mo9','澳门':'moOld'};
const validDate = d => typeof d==='string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const addDays = (s,n) => validDate(s)?new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10):null;
const dayOf = s => validDate(s)?(Date.parse(s)-Date.parse(s.slice(0,4)+'-01-01'))/86400000+1:null;
const validNums = a => Array.isArray(a)&&a.length===7&&a.every(n=>Number.isInteger(n)&&n>0&&n<=49)&&new Set(a).size===7;
const numberLines = a => a.filter(x=>/^\d{1,2}$/.test(x)).map(Number);

function parseCards(text){
  const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim());
  const found=[],out={hk:null,mo9:null,moOld:null};
  for(const [at,line]of lines.entries()){
    if(/^快乐8\s*第/.test(line))break;
    const m=line.match(/^(新澳门|澳门|香港)\s*第\s*(\d{1,3})\s*期$/);
    if(m)found.push({at,k:labels[m[1]],issue:+m[2]});
  }
  for(const [i,{at,k,issue}]of found.entries()){
    if(found.filter(v=>v.k===k).length!==1)continue;
    const part=lines.slice(at+1,found[i+1]?.at);
    const stop=part.findIndex(x=>/^第\s*\d+\s*期\s*[:：]|^挑码助手|^快乐8\s*第/.test(x));
    const f=part[stop]?.match(/^第\s*(\d{1,3})\s*期\s*[:：]\s*(\d{1,2})月(\d{1,2})日/);
    if(!f)continue;
    const body=part.slice(0,stop),p=body.indexOf('+'),nums=numberLines(body);
    if(p<0||body.lastIndexOf('+')!==p||numberLines(body.slice(0,p)).length!==6||!validNums(nums))continue;
    const nextIssue=+f[1],month=+f[2],day=+f[3];
    if(issue<1||issue>366||nextIssue<1||nextIssue>366||month<1||month>12||day<1||day>31)continue;
    out[k]={issue,nums,nextIssue,month,day};
  }
  return out;
}
function candidate(k,card,base,now=Date.now(),datedRow){
  const last=base?.at(-1);
  if(!['hk','mo9','moOld'].includes(k)||!validDate(last?.[1])||!validNums(card?.nums)||!Number.isFinite(now))return null;
  let date;
  if(k==='hk'){
    date=datedRow?.[1];
    if(!validDate(date)||date<=last[1])return null;
    const oldYear=+last[1].slice(0,4),year=+date.slice(0,4);
    if(year>oldYear+1||card.issue!==(year===oldYear?Number(last[0].slice(-3))+1:1))return null;
    if(card.nextIssue!==card.issue+1&&!(card.nextIssue===1&&card.month===1&&date.slice(5,7)==='12'))return null;
  }else{
    date=addDays(last[1],1);
    const next=addDays(date,1);
    if(dayOf(date)!==card.issue||dayOf(next)!==card.nextIssue||
      +next.slice(5,7)!==card.month||+next.slice(8)!==card.day)return null;
  }
  if(now<Date.parse(date+'T21:30:00+08:00'))return null;
  const id=(k==='hk'?date.slice(2,4)+'/':date.slice(0,4))+String(card.issue).padStart(3,'0');
  const row=[id,date,...card.nums.slice(0,6).sort((a,b)=>a-b),card.nums[6]];
  if(k==='hk'&&JSON.stringify(row)!==JSON.stringify(datedRow))return null;
  return row;
}
module.exports={parseCards,candidate,dayOf,addDays};
