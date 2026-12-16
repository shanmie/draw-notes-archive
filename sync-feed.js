(function (root) {
  'use strict';
  const MIN_YEAR = 2025;
  const todayDefault = () => { try { if (typeof Core !== 'undefined' && Core.day) return Core.day(); } catch (_) {} return new Date().toISOString().slice(0, 10); };
  const parseDate = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error('日期格式无效：' + s);
    const d = new Date(s + 'T00:00:00Z');
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Error('日期无效：' + s);
    return s;
  };
  function csvFields(line) {
    const out=[]; let b='', q=false;
    for(let i=0;i<line.length;i++) { const c=line[i]; if(c==='"'){ if(q&&line[i+1]==='"'){b+='"';i++;} else q=!q; } else if(c===','&&!q){out.push(b);b='';} else b+=c; }
    if(q) throw new Error('CSV 引号未闭合'); out.push(b); return out;
  }
  const nums = (a, line) => {
    if (a.length < 7) throw new Error('第'+line+'行号码字段不足');
    const ns=a.slice(0,7).map(x=>{if(!/^\d{1,2}$/.test(x))throw new Error('第'+line+'行号码无效');const n=+x;if(n<1||n>49)throw new Error('第'+line+'行号码超出范围');return n;});
    if(new Set(ns).size!==7)throw new Error('第'+line+'行号码重复');
    return [...ns.slice(0,6).sort((x,y)=>x-y),ns[6]];
  };
  function parse(csv, k) {
    if(typeof csv!=='string')throw new Error('CSV 必须是文本'); if(k!=='hk'&&k!=='mo9'&&k!=='moOld')throw new Error('不支持的资料来源');
    const out=[], seen=new Set(), lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/);
    lines.forEach((raw,i)=>{const line=i+1,s=raw.trim();if(!s)return;const f=csvFields(s);if(i===0&&/^issue$/i.test(f[0]))return;
      if(f.length<9)throw new Error('第'+line+'行字段不足'); const date=parseDate(f[1]); if(+date.slice(0,4)<MIN_YEAR) return;
      if(date>todayDefault())throw new Error('第'+line+'行日期在未来'); const sourceIssue=String(f[0]); let issue;
      if(k==='hk'){if(!/^\d{5,7}$/.test(sourceIssue))throw new Error('第'+line+'行香港期号无效'); const y=sourceIssue.slice(0,-3),n=+sourceIssue.slice(-3);if(!n)throw new Error('第'+line+'行香港期号无效');if(y.slice(-2)!==date.slice(2,4))throw new Error('第'+line+'行香港期号年份不符');issue=y.slice(-2)+'/'+String(n).padStart(3,'0');}
      else {if(!/^\d{7}$/.test(sourceIssue))throw new Error('第'+line+'行澳门期号无效');if(sourceIssue.slice(0,4)!==date.slice(0,4))throw new Error('第'+line+'行澳门期号年份不符');issue=sourceIssue;const jan=new Date(date.slice(0,4)+'-01-01T00:00:00Z');const day=Math.floor((Date.parse(date+'T00:00:00Z')-jan)/86400000)+1;if(day!==+sourceIssue.slice(-3))throw new Error('第'+line+'行澳门期号与日期不符');}
      if(seen.has(issue))throw new Error('期号重复：'+issue);seen.add(issue);out.push([issue,date,...nums(f.slice(2),line)]);
    });
    out.sort((a,b)=>a[1].localeCompare(b[1])||a[0].localeCompare(b[0],'en',{numeric:true})); return out;
  }
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const dateNext=(a,b)=>{const d=new Date(a+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)===b;};
  function append(base,incoming,k,today=todayDefault()) {
    if(k!=='hk'&&k!=='mo9'&&k!=='moOld')throw new Error('不支持的资料来源'); const b=(base||[]).slice(), inc=(incoming||[]).slice();
    for(const r of [...b,...inc]){if(!Array.isArray(r)||r.length!==9)throw new Error('记录结构无效');parseDate(r[1]);if(r[1]>today)throw new Error('记录日期在未来');nums(r.slice(2),0);}
    const bm=new Map(b.map(r=>[r[0],r])), im=new Map(); for(const r of inc){if(im.has(r[0])&&!same(im.get(r[0]),r))throw new Error('新资料存在冲突期号：'+r[0]);im.set(r[0],r);if(bm.has(r[0])&&!same(bm.get(r[0]),r))throw new Error('新旧资料期号内容冲突：'+r[0]);}
    b.sort((x,y)=>x[1].localeCompare(y[1])); inc.sort((x,y)=>x[1].localeCompare(y[1])); if(!b.length)return inc;
    const need=Math.min(3,b.length); for(const r of b.slice(-need))if(!im.has(r[0]))throw new Error('来源滞后：最近重叠记录不足3条');
    if(inc.length&&inc[inc.length-1][1]<b[b.length-1][1])throw new Error('来源滞后：最新日期早于本地记录');
    const newer=inc.filter(r=>!bm.has(r[0])); if(!newer.length)return [];
    let prev=b[b.length-1]; for(const r of newer){
      if(r[1]<=prev[1])throw new Error('日期未递增：'+r[0]);
      if(k==='hk'){const pm=/^(\d{2})\/(\d{3})$/.exec(prev[0]),cm=/^(\d{2})\/(\d{3})$/.exec(r[0]);const ok=(+cm[1]===+pm[1]&&+cm[2]===+pm[2]+1)||(+cm[1]===+pm[1]+1&&+cm[2]===1);if(!ok)throw new Error('香港期号断期：'+prev[0]+' 后不是 '+r[0]);}
      else {const py=+prev[0].slice(0,4),pn=+prev[0].slice(-3),cy=+r[0].slice(0,4),cn=+r[0].slice(-3);const leap=(py%4===0&&py%100!==0)||py%400===0;const ok=(cy===py&&cn===pn+1)||(cy===py+1&&cn===1&&pn===(leap?366:365));if(!ok||!dateNext(prev[1],r[1]))throw new Error('澳门期号或日期断期：'+r[0]);}
      prev=r;
    }
    return newer;
  }
  root.DrawFeed=Object.freeze({parse,append});
})(typeof globalThis!=='undefined'?globalThis:this);
