
// Reproduce the LARGE number on each card tile. Ignore small sequence numbers.
(function(root){
 const stems='甲乙丙丁戊己庚辛壬癸',branches='子丑寅卯辰巳午未申酉戌亥',animals='鼠牛虎兔龙蛇马羊猴鸡狗猪';
 const branchElements='水土木木土火火土金金土水';
 const tones='海中金 炉中火 大林木 路旁土 剑锋金 山头火 涧下水 城墙土 白蜡金 杨柳木 泉中水 屋上土 霹雳火 松柏木 长流水 沙中金 山下火 平地木 壁上土 金箔金 佛灯火 天河水 大驿土 钗钏金 桑柘木 大溪水 沙中土 天上火 石榴木 大海水'.split(' ');
 const mod=(n,d)=>((n%d)+d)%d;
 const pair=i=>stems[mod(i,10)]+branches[mod(i,12)];
 // Hong Kong Observatory February 2026 calendar, 19 Feb = 甲子.
 const dayIndex=d=>mod((Date.parse(d)-Date.UTC(2026,1,19))/86400000,60);
 const cache=new Map();
 function chart(date){
  const year=Records.lunarYearOf(date);
  if(year<2001||+date.slice(0,4)>2030)throw Error('这一天尚无已核对的春节换年资料。');
  if(cache.has(year))return cache.get(year);
  const cells=[null];
  for(let n=1;n<=49;n++){
   const i=mod(year-1984-(n-1),60),b=i%12,s=i%10,tone=tones[Math.floor(i/2)];
   cells.push(Object.freeze({n,s,b,stem:stems[s],branch:branches[b],pair:pair(i),animal:animals[b],earth:branchElements[b],tone,element:tone.at(-1),color:Records.color(n)}))
  }
  const result=Object.freeze({year,title:pair(year-1984)+'年 · 生肖'+cells[1].animal,cells:Object.freeze(cells)});
  cache.set(year,result);return result
 }
 root.GZChart=Object.freeze({chart,dayIndex,day:d=>pair(dayIndex(d)),stems,branches,animals});
})(globalThis);
