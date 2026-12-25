// Златен пробив на опсег на 5м (Лондон 07:00, Њујорк 13:30, Азија→Лондон): провизии 1×/2×/4× и доцнење на влезот 10/15 мин, 25.12.2026.
import fs from 'fs';import zlib from 'zlib';
const D='/home/claude/darionmitoski20-del.github.io/puls/research/data/scalp/';
const OPEN=b=>{const d=new Date(b[0]);const w=d.getUTCDay(),h=d.getUTCHours();return w>=1&&w<=4||(w===5&&h<21)};
const F=process.argv[2]||'XAUUSD_5m.json.gz',BM=+(process.argv[3]||5),COST=0.35;
const k=JSON.parse(zlib.gunzipSync(fs.readFileSync(D+F))).filter(OPEN);
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
const A=atr(k),utc=k.map(b=>{const d=new Date(b[0]);return d.getUTCHours()*60+d.getUTCMinutes()}),day=k.map(b=>Math.floor(b[0]/864e5));
const sum=a=>a.reduce((x,y)=>x+y,0),t0=k[0][0],t1=k.at(-1)[0],cut=t0+(t1-t0)*0.7,weeks=(t1-t0)/6048e5;
const by={};for(let i=0;i<k.length;i++)(by[day[i]]??=[]).push(i);
function signals({start,len,win,stop,T,endMin}){const tr=[];
  for(const idx of Object.values(by)){let h=-1e18,l=1e18,n=0;const need=Math.round(len/BM);for(const i of idx){const m=utc[i];if(m>=start&&m<start+len){h=Math.max(h,k[i][2]);l=Math.min(l,k[i][3]);n++}}
    if(n<need*0.8||h<=l)continue;
    for(const i of idx){const m=utc[i];if(m<start+len||m>=start+len+win||A[i]==null)continue;const dir=k[i][4]>h?1:k[i][4]<l?-1:0;if(!dir)continue;
      const rng=h-l,sd=stop==='range'?rng:stop==='half'?rng/2:1.5*A[i];if(sd<0.5*A[i])break;
      let ex=i+1;while(ex+1<k.length&&day[ex+1]===day[i]&&utc[ex+1]<endMin)ex++;tr.push({i,dir,sd,T,ex});break}}return tr}
function sim(trs,delay=0,cm=1){const out=[];let busy=-1;
  for(const t of trs){const i=t.i;if(i+1+delay<=busy||i+2+delay>=k.length)continue;const e0=k[i+1][1],s=e0-t.dir*t.sd,tg=e0+t.dir*t.T*t.sd;let e=e0,start=i+1,r=null,j;
    if(delay>0){let hs=false,ht=false;for(j=i+1;j<=i+delay;j++){const b=k[j];const a1=t.dir===1?b[3]<=s:b[2]>=s,a2=t.dir===1?b[2]>=tg:b[3]<=tg;if(a1){hs=true;break}if(a2){ht=true;break}}
      if(hs){out.push({t:k[i+1][0],r:-1-COST*cm/t.sd,dir:t.dir});busy=j;continue}if(ht)continue;e=k[i+delay][4];start=i+delay+1}
    const ex=Math.min(t.ex,k.length-1);j=start;for(;j<=ex;j++){const b=k[j];const a1=t.dir===1?b[3]<=s:b[2]>=s,a2=t.dir===1?b[2]>=tg:b[3]<=tg;if(a1){r=t.dir*(s-e)/t.sd;break}if(a2){r=t.dir*(tg-e)/t.sd;break}}
    if(r==null){j=ex;r=t.dir*(k[j][4]-e)/t.sd}r-=COST*cm/t.sd;out.push({t:k[start][0],r,dir:t.dir});busy=j}return out}
const FAMS={'Лондон 30 мин (07:00)':{start:420,len:30,win:180,endMin:960},'Азија→Лондон (00–07)':{start:0,len:420,win:240,endMin:960},'Њујорк 30 мин (13:30)':{start:810,len:30,win:180,endMin:1200}};
const q=t=>{const d=new Date(t);return String(d.getUTCFullYear()).slice(2)+'Q'+(Math.floor(d.getUTCMonth()/3)+1)};
const rows=[];
for(const [nm,f] of Object.entries(FAMS))for(const stop of ['range','half','atr'])for(const T of [1,1.5,2,3]){
  const trs=signals({...f,stop,T});const a=sim(trs),b2=sim(trs,0,2),b4=sim(trs,0,4),d2=sim(trs,2),d3=sim(trs,3);if(a.length<60)continue;
  const qs={};for(const x of a){const z=q(x.t);qs[z]=(qs[z]||0)+x.r}
  const avgSd=sum(trs.map(x=>x.sd))/trs.length;
  rows.push({nm,stop,T,N:a.length,w:a.filter(x=>x.r>0).length/a.length*100,avg:sum(a.map(x=>x.r))/a.length,tot:sum(a.map(x=>x.r)),tr:sum(a.filter(x=>x.t<cut).map(x=>x.r)),ho:sum(a.filter(x=>x.t>=cut).map(x=>x.r)),h2:sum(b2.filter(x=>x.t>=cut).map(x=>x.r)),t2:sum(b2.map(x=>x.r)),t4:sum(b4.map(x=>x.r)),d2:sum(d2.map(x=>x.r)),d3:sum(d3.map(x=>x.r)),wk:a.length/weeks,pq:Object.values(qs).filter(v=>v>0).length,nq:Object.keys(qs).length,L:sum(a.filter(x=>x.dir===1).map(x=>x.r)),S:sum(a.filter(x=>x.dir===-1).map(x=>x.r)),sd:avgSd})}
console.log(`${F}: ${k.length} свеќи (работни), ${(weeks/52).toFixed(2)} год, спред $${COST}`);
console.log('семејство                   стоп  цел | сигн/нед тр  погод% просек | вкупно тр ск | 2×  4× | доцн.10мин 15мин | кварт+ | LONG SHORT | просечен стоп $');
for(const r of rows.sort((a,b)=>a.nm.localeCompare(b.nm)||b.avg-a.avg))console.log(`${r.nm.padEnd(26)} ${r.stop.padEnd(5)} ${String(r.T).padEnd(3)} | ${r.wk.toFixed(1).padStart(4)} ${String(r.N).padStart(4)} ${r.w.toFixed(0).padStart(3)}% ${r.avg.toFixed(3).padStart(7)}R | ${r.tot.toFixed(0).padStart(4)}R ${r.tr.toFixed(0).padStart(4)} ${r.ho.toFixed(0).padStart(4)} | ${r.t2.toFixed(0).padStart(4)} ${r.t4.toFixed(0).padStart(4)} | ${r.d2.toFixed(0).padStart(4)} ${r.d3.toFixed(0).padStart(4)} | ${r.pq}/${r.nq} | ${r.L.toFixed(0).padStart(4)} ${r.S.toFixed(0).padStart(4)} | ${r.sd.toFixed(1)}`);
