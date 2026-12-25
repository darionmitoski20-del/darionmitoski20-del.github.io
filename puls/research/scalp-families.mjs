// Скалпинг-семејства (пробив на опсег, Donchian, RSI, VWAP) на злато/EUR/GBP, 15м и 5м, 25.12.2026. Само работни свеќи (пон–пет до 21 UTC): давателот враќа лажни викенд-свеќи. Тренинг 70% / скриено 30%, 1× и 2× провизија.
import fs from 'fs';import zlib from 'zlib';
const D='/home/claude/darionmitoski20-del.github.io/puls/research/data/scalp/';
const OPEN=b=>{const d=new Date(b[0]);const w=d.getUTCDay(),h=d.getUTCHours();return w>=1&&w<=4||(w===5&&h<21)};
const RAW=process.env.RAW==='1';
const load=f=>{const k=JSON.parse(zlib.gunzipSync(fs.readFileSync(D+f)));return RAW?k:k.filter(OPEN)};
const SETS={'XAU 15m':{f:'XAUUSD_15m.json.gz',cost:0.35},'EUR 15m':{f:'EURUSD_15m.json.gz',cost:0.00012},'GBP 15m':{f:'GBPUSD_15m.json.gz',cost:0.00015},'XAU 5m':{f:'XAUUSD_5m.json.gz',cost:0.35}};
const only=process.argv[2]?process.argv[2].split(','):Object.keys(SETS);
const data={};for(const n of only){try{const k=load(SETS[n].f);data[n]={k,cost:SETS[n].cost,A:atr(k),utc:k.map(b=>{const d=new Date(b[0]);return d.getUTCHours()*60+d.getUTCMinutes()}),day:k.map(b=>Math.floor(b[0]/864e5))};}catch(e){console.log('нема',n)}}
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
function sim(S,trs,costMul=1){ // trs: {i,dir,sd,T,exitI}
  const k=S.k,out=[];let busy=-1;
  for(const t of trs){ if(t.i<=busy||t.i>=k.length-1)continue; const e=k[t.i][1],s=e-t.dir*t.sd,tg=e+t.dir*t.T*t.sd;let r=null,j=t.i;
    for(;j<=Math.min(t.exitI,k.length-1);j++){const b=k[j];const hs=t.dir===1?b[3]<=s:b[2]>=s,ht=t.dir===1?b[2]>=tg:b[3]<=tg;if(hs){r=-1;break}if(ht){r=t.T;break}}
    if(r==null){j=Math.min(j,k.length-1);r=t.dir*(k[j][4]-e)/t.sd}
    r-=S.cost*costMul/t.sd;out.push({t:k[t.i][0],r});busy=j}
  return out}
// --- стратегии: враќаат листа од трговии
const donch=(S,{N,sk,T,ses})=>{const k=S.k,A=S.A,tr=[];for(let i=N+1;i<k.length-1;i++){if(A[i]==null)continue;if(ses){const m=S.utc[i];if(m<420||m>=1020)continue}
  let h=-1e18,l=1e18;for(let j=i-N;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}
  const dir=k[i][4]>h?1:k[i][4]<l?-1:0;if(dir)tr.push({i:i+1,dir,sd:sk*A[i],T,exitI:i+1+96})}return tr};
const rangeBo=(S,{start,len,win,stop,T,endMin})=>{const k=S.k,A=S.A,tr=[];const byDay={};
  for(let i=0;i<k.length;i++)(byDay[S.day[i]]??=[]).push(i);
  for(const idx of Object.values(byDay)){let h=-1e18,l=1e18,n=0;const need=Math.round(len/(S.k[1][0]-S.k[0][0])*6e4);
    for(const i of idx){const m=S.utc[i];if(m>=start&&m<start+len){h=Math.max(h,k[i][2]);l=Math.min(l,k[i][3]);n++}}
    if(n<need*0.8||h<=l)continue;
    for(const i of idx){const m=S.utc[i];if(m<start+len||m>=start+len+win||A[i]==null)continue;
      const dir=k[i][4]>h?1:k[i][4]<l?-1:0;if(!dir)continue;
      const rng=h-l;const sd=stop==='range'?rng:stop==='half'?rng/2:1.5*A[i];if(sd<0.5*A[i])break;
      let exitI=i+1;while(exitI+1<k.length&&S.day[exitI+1]===S.day[i]&&S.utc[exitI+1]<endMin)exitI++;
      tr.push({i:i+1,dir,sd,T,exitI});break}}
  return tr};
const rsiB=(S,{lo,sk,T})=>{const k=S.k,A=S.A,c=k.map(b=>b[4]),tr=[];let ag=0,al=0;const r=Array(k.length).fill(null);for(let i=1;i<c.length;i++){const d=c[i]-c[i-1],g=Math.max(d,0),l=Math.max(-d,0);if(i<=14){ag+=g/14;al+=l/14}else{ag=(ag*13+g)/14;al=(al*13+l)/14}if(i>=14)r[i]=100-100/(1+ag/(al||1e-12))}
  for(let i=20;i<k.length-1;i++){if(A[i]==null||r[i]==null)continue;const dir=r[i]<lo?1:r[i]>100-lo?-1:0;if(dir)tr.push({i:i+1,dir,sd:sk*A[i],T,exitI:i+1+48})}return tr};
const vwapPb=(S,{sk,T})=>{const k=S.k,A=S.A,tr=[];let sum=0,n=0,cur=-1;const dayOf=t=>Math.floor((t-22*36e5)/864e5);
  const dc={};for(let i=0;i<k.length;i++){dc[dayOf(k[i][0])]=k[i][4]}
  for(let i=1;i<k.length-1;i++){const dd=dayOf(k[i][0]);if(dd!==cur){cur=dd;sum=0;n=0}const tp=(k[i][2]+k[i][3]+k[i][4])/3;sum+=tp;n++;const v=sum/n;if(n<20||A[i]==null)continue;
    const p1=dc[dd-1],p5=dc[dd-6];if(p1==null||p5==null)continue;const m=S.utc[i];if(m<420||m>=1020)continue;
    const up=p1>p5,dn=p1<p5;
    if(up&&k[i][3]<=v&&k[i][4]>v)tr.push({i:i+1,dir:1,sd:sk*A[i],T,exitI:i+1+48});
    if(dn&&k[i][2]>=v&&k[i][4]<v)tr.push({i:i+1,dir:-1,sd:sk*A[i],T,exitI:i+1+48})}return tr};
const FAM={
 'Donchian пробив (15м)':{fn:donch,grid:{N:[20,48,96,192],sk:[1,1.5,2,3],T:[1.5,2,3,4],ses:[0,1]}},
 'Азиски опсег → лондонски пробив':{fn:rangeBo,grid:{start:[0],len:[420],win:[240],stop:['range','half','atr'],T:[1,1.5,2,3],endMin:[960]}},
 'Лондон 30 мин пробив (07:00 UTC)':{fn:rangeBo,grid:{start:[420],len:[30],win:[180],stop:['range','half','atr'],T:[1,1.5,2,3],endMin:[960]}},
 'Лондон 30 мин пробив (08:00 UTC)':{fn:rangeBo,grid:{start:[480],len:[30],win:[180],stop:['range','half','atr'],T:[1,1.5,2,3],endMin:[960]}},
 'Њујорк 30 мин пробив (13:30 UTC)':{fn:rangeBo,grid:{start:[810],len:[30],win:[180],stop:['range','half','atr'],T:[1,1.5,2,3],endMin:[1200]}},
 'Њујорк 30 мин пробив (14:30 UTC)':{fn:rangeBo,grid:{start:[870],len:[30],win:[180],stop:['range','half','atr'],T:[1,1.5,2,3],endMin:[1260]}},
 'RSI bounce (контрола)':{fn:rsiB,grid:{lo:[20,25,30],sk:[1,1.5,2],T:[1,1.5,2]}},
 'VWAP/просек повлекување во дневен тренд':{fn:vwapPb,grid:{sk:[1,1.5,2],T:[1.5,2,3]}},
};
const combos=g=>Object.entries(g).reduce((a,[k,v])=>a.flatMap(x=>v.map(y=>({...x,[k]:y}))),[{}]);
const sum=a=>a.reduce((x,y)=>x+y,0);
for(const [name,S] of Object.entries(data)){
  const t0=S.k[0][0],t1=S.k.at(-1)[0],cut=t0+(t1-t0)*0.7,weeks=(t1-t0)/6048e5;
  console.log(`\n##### ${name}: ${S.k.length} свеќи, ${new Date(t0).toISOString().slice(0,10)} → ${new Date(t1).toISOString().slice(0,10)} (${(weeks/52).toFixed(1)} год.), спред ${S.cost}`);
  for(const [fn_,{fn,grid}] of Object.entries(FAM)){
    const rows=[];
    for(const p of combos(grid)){const trs=fn(S,p);const a=sim(S,trs),b=sim(S,trs,2);
      const tr=a.filter(x=>x.t<cut).map(x=>x.r),ho=a.filter(x=>x.t>=cut).map(x=>x.r),ho2=b.filter(x=>x.t>=cut).map(x=>x.r);
      if(a.length<30)continue;
      const yrs={};for(const x of a){const y=new Date(x.t).getUTCFullYear();yrs[y]=(yrs[y]||0)+x.r}
      rows.push({p,N:a.length,w:a.filter(x=>x.r>0).length/a.length*100,avg:sum(a.map(x=>x.r))/a.length,tr:sum(tr),ho:sum(ho),ho2:sum(ho2),wk:a.length/weeks,yrs})}
    if(!rows.length){console.log(fn_.padEnd(42),'премалку трговии');continue}
    const good=rows.filter(r=>r.tr>0&&r.ho>0&&r.ho2>0);
    const best=[...good].sort((a,b)=>b.avg-a.avg)[0];
    console.log(fn_.padEnd(42),`комб ${rows.length}, позитивни тр+ск+2×: ${good.length} (${(good.length/rows.length*100).toFixed(0)}%), просек сите ${(sum(rows.map(r=>r.avg))/rows.length).toFixed(3)}R`+(best?` | најдобра: ${JSON.stringify(best.p)} N${best.N} погодоци ${best.w.toFixed(0)}% просек ${best.avg.toFixed(3)}R сигн/нед ${best.wk.toFixed(1)} тр ${best.tr.toFixed(0)} ск ${best.ho.toFixed(0)} 2× ${best.ho2.toFixed(0)} год ${Object.entries(best.yrs).map(([y,v])=>y+':'+v.toFixed(0)).join(' ')}`:''));
  }
}
