// Плацебо: истото правило на златото со измешани денови (300 пати), за да се види дали +157R е над среќа.
import fs from 'fs';import zlib from 'zlib';
const D='/home/claude/darionmitoski20-del.github.io/puls/research/data/scalp/';
const OPEN=b=>{const d=new Date(b[0]);const w=d.getUTCDay(),h=d.getUTCHours();return w>=1&&w<=4||(w===5&&h<21)};
const base=JSON.parse(zlib.gunzipSync(fs.readFileSync(D+'XAUUSD_15m.json.gz'))).filter(OPEN);
const N=96,SK=1.5,T=4,COST=0.35,HOLD=96;
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
function total(k){const A=atr(k);let busy=-1,tot=0,n=0;
  for(let i=N+1;i<k.length-1;i++){if(i<=busy||A[i]==null)continue;let h=-1e18,l=1e18;for(let j=i-N;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}
    const dir=k[i][4]>h?1:k[i][4]<l?-1:0;if(!dir)continue;const e=k[i+1][1],sd=SK*A[i],s=e-dir*sd,tg=e+dir*T*sd;let r=null,j=i+1;const ex=Math.min(k.length-1,i+1+HOLD);
    for(;j<=ex;j++){const b=k[j];const hs=dir===1?b[3]<=s:b[2]>=s,ht=dir===1?b[2]>=tg:b[3]<=tg;if(hs){r=-1;break}if(ht){r=T;break}}
    if(r==null){j=ex;r=dir*(k[j][4]-e)/sd}r-=COST/sd;tot+=r;n++;busy=j}return [tot,n]}
const real=total(base);
// блокови = UTC денови
const days=[];let cur=-1;for(const b of base){const d=Math.floor(b[0]/864e5);if(d!==cur){days.push([]);cur=d}days.at(-1).push(b)}
let seed=987654321;const rnd=()=>(seed=(seed*1664525+1013904223)%4294967296)/4294967296;
function shuffled(){const idx=days.map((_,i)=>i);for(let i=idx.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}
  const out=[];let P=base[0][1],t=base[0][0];
  for(const di of idx){const d=days[di],f=P/d[0][1];for(const b of d){out.push([t,b[1]*f,b[2]*f,b[3]*f,b[4]*f]);t+=9e5}P=out.at(-1)[4]}return out}
const M=300,res=[];for(let m=0;m<M;m++)res.push(total(shuffled())[0]);res.sort((a,b)=>a-b);
const mean=res.reduce((a,b)=>a+b,0)/M,sd=Math.sqrt(res.reduce((a,b)=>a+(b-mean)**2,0)/M);
console.log(`Прави податоци: ${real[1]} тр, ${real[0].toFixed(0)}R`);
console.log(`Измешани денови (${M} пати): просек ${mean.toFixed(0)}R, стандардно отстапување ${sd.toFixed(0)}R, 5% ${res[Math.floor(M*0.05)].toFixed(0)}R, медијана ${res[M/2].toFixed(0)}R, 95% ${res[Math.floor(M*0.95)].toFixed(0)}R, 99% ${res[Math.floor(M*0.99)].toFixed(0)}R, најдобар ${res.at(-1).toFixed(0)}R`);
console.log(`Колку измешани патеки ја достигнуваат вистинската вредност: ${res.filter(x=>x>=real[0]).length}/${M}`);
