// Златен Donchian пробив на 15м: мрежа од 128 комбинации (N, стоп×ATR, цел R, сесија), чисти податоци, 25.12.2026.
import fs from 'fs';import zlib from 'zlib';
const D='/home/claude/darionmitoski20-del.github.io/puls/research/data/scalp/';
const OPEN=b=>{const d=new Date(b[0]);const w=d.getUTCDay(),h=d.getUTCHours();return w>=1&&w<=4||(w===5&&h<21)};
const F=process.argv[2]||'XAUUSD_15m.json.gz',COST=+(process.argv[3]||0.35),BARMIN=+(process.argv[4]||15);
const k=JSON.parse(zlib.gunzipSync(fs.readFileSync(D+F))).filter(OPEN);
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
const A=atr(k),utc=k.map(b=>{const d=new Date(b[0]);return d.getUTCHours()*60+d.getUTCMinutes()});
const sum=a=>a.reduce((x,y)=>x+y,0);const t0=k[0][0],t1=k.at(-1)[0],cut=t0+(t1-t0)*0.7,weeks=(t1-t0)/6048e5;
function run({N,sk,T,ses,hold,dirs},cm=1){const out=[];let busy=-1;
  for(let i=N+1;i<k.length-1;i++){if(i<=busy||A[i]==null)continue;if(ses&&(utc[i]<420||utc[i]>=1020))continue;
    let h=-1e18,l=1e18;for(let j=i-N;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}
    const dir=k[i][4]>h?1:k[i][4]<l?-1:0;if(!dir||(dirs&&dirs!==dir))continue;
    const e=k[i+1][1],sd=sk*A[i],s=e-dir*sd,tg=e+dir*T*sd;let r=null,j=i+1;const ex=Math.min(k.length-1,i+1+hold);
    for(;j<=ex;j++){const b=k[j];const hs=dir===1?b[3]<=s:b[2]>=s,ht=dir===1?b[2]>=tg:b[3]<=tg;if(hs){r=-1;break}if(ht){r=T;break}}
    if(r==null){j=ex;r=dir*(k[j][4]-e)/sd}r-=COST*cm/sd;out.push({t:k[i+1][0],r,dir});busy=j}
  return out}
const per=96*15/BARMIN; // барови во 24ч
const HOLD=Math.round(per);
const Ns=[0.25,0.5,1,2].map(x=>Math.round(x*per));
console.log(`${F}: ${k.length} свеќи (само работни), ${(weeks/52).toFixed(2)} год; N во 6ч/12ч/24ч/48ч = ${Ns.join('/')} барови`);
const rows=[];
for(const N of Ns)for(const sk of [1,1.5,2,3])for(const T of [1.5,2,3,4])for(const ses of [0,1]){const p={N,sk,T,ses,hold:HOLD};const a=run(p),b=run(p,2);if(a.length<40)continue;
  const tr=a.filter(x=>x.t<cut),ho=a.filter(x=>x.t>=cut);const qs={};for(const x of a){const d=new Date(x.t);const z=d.getUTCFullYear()+'Q'+(Math.floor(d.getUTCMonth()/3)+1);qs[z]=(qs[z]||0)+x.r}
  rows.push({p,N:a.length,w:a.filter(x=>x.r>0).length/a.length*100,avg:sum(a.map(x=>x.r))/a.length,tot:sum(a.map(x=>x.r)),tr:sum(tr.map(x=>x.r)),ho:sum(ho.map(x=>x.r)),h2:sum(b.filter(x=>x.t>=cut).map(x=>x.r)),tot2:sum(b.map(x=>x.r)),wk:a.length/weeks,pq:Object.values(qs).filter(v=>v>0).length,nq:Object.keys(qs).length,L:sum(a.filter(x=>x.dir===1).map(x=>x.r)),S:sum(a.filter(x=>x.dir===-1).map(x=>x.r))})}
const good=r=>r.tr>0&&r.ho>0&&r.h2>0;
console.log(`комб ${rows.length}, позитивни вкупно ${rows.filter(r=>r.tot>0).length}, тр+ск+2× ${rows.filter(good).length}, просек ${(sum(rows.map(r=>r.avg))/rows.length).toFixed(3)}R, вкупно со 2× провизија позитивни ${rows.filter(r=>r.tot2>0).length}`);
const marg=(key,vals,f=r=>r.p[key])=>vals.map(v=>{const r=rows.filter(x=>f(x)===v);return `${v}: ${(sum(r.map(x=>x.avg))/r.length).toFixed(3)}R (${r.filter(good).length}/${r.length})`}).join(' | ');
console.log('по N      :',marg('N',Ns));console.log('по стоп   :',marg('sk',[1,1.5,2,3]));console.log('по цел    :',marg('T',[1.5,2,3,4]));console.log('по сесија :',marg('ses',[0,1]));
const top=[...rows].filter(good).sort((a,b)=>b.wk-a.wk).slice(0,0);
console.log('\nНајчести сигнали меѓу оние што ги поминуваат сите тестови (сортирано по сигнали/недела):');
for(const r of rows.filter(good).sort((a,b)=>b.wk-a.wk).slice(0,8))console.log(JSON.stringify(r.p).padEnd(46),`сигн/нед ${r.wk.toFixed(1)} N${r.N} погод ${r.w.toFixed(0)}% просек ${r.avg.toFixed(3)}R вкупно ${r.tot.toFixed(0)}R тр ${r.tr.toFixed(0)} ск ${r.ho.toFixed(0)} 2× ${r.h2.toFixed(0)} кварт+ ${r.pq}/${r.nq} LONG ${r.L.toFixed(0)} SHORT ${r.S.toFixed(0)}`);
console.log('\nНајстабилни (највеќе позитивни квартали, потоа просек):');
for(const r of rows.filter(good).sort((a,b)=>b.pq/b.nq-a.pq/a.nq||b.avg-a.avg).slice(0,8))console.log(JSON.stringify(r.p).padEnd(46),`сигн/нед ${r.wk.toFixed(1)} N${r.N} погод ${r.w.toFixed(0)}% просек ${r.avg.toFixed(3)}R вкупно ${r.tot.toFixed(0)}R тр ${r.tr.toFixed(0)} ск ${r.ho.toFixed(0)} 2× ${r.h2.toFixed(0)} кварт+ ${r.pq}/${r.nq} LONG ${r.L.toFixed(0)} SHORT ${r.S.toFixed(0)}`);
