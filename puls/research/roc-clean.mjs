// Проверка: Моментум над EMA200 (дел 13) со и без викенд-свеќи за форекс/злато. CLEAN=1 ги тргa.
import fs from 'fs';
const R='/home/claude/darionmitoski20-del.github.io/puls/research/data/';
const CLEAN=process.env.CLEAN==='1';
const OPEN=b=>{const d=new Date(b[0]),w=d.getUTCDay(),h=d.getUTCHours();return (w>=1&&w<=4)||(w===5&&h<21)};
const load=(p,fx)=>{const d=JSON.parse(fs.readFileSync(R+p));const a=Array.isArray(d)?d:d.bars;return CLEAN&&fx?a.filter(OPEN):a};
const ema=(c,p)=>{const k=2/(p+1),o=[c[0]];for(let i=1;i<c.length;i++)o.push(c[i]*k+o[i-1]*(1-k));return o};
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
const mk=[];for(const c of ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','DOGE','LINK','LTC'])mk.push({n:c,fx:0,k:load(c+'_4h.json',0),fee:0.002});
for(const p of ['EURUSD','GBPUSD','AUDUSD','NZDUSD','USDCAD','USDCHF','XAUUSD'])mk.push({n:p,fx:1,k:load('forex/'+p+'_4h.json',1),fee:p==='XAUUSD'?0.0004:0.0002});
for(const m of mk){m.c=m.k.map(x=>x[4]);m.A=atr(m.k);m.E=ema(m.c,200)}
function run(m,rp,sm,T,fee){const {k,c,A,E}=m,tr=[];let busy=-1;
 for(let i=210;i<k.length-2;i++){if(i<=busy||A[i]==null)continue;const r0=c[i]/c[i-rp]-1,r1=c[i-1]/c[i-1-rp]-1;
  const dir=r0>0&&r1<=0&&c[i]>E[i]?1:r0<0&&r1>=0&&c[i]<E[i]?-1:0;if(!dir)continue;
  const e=k[i+1][1],risk=sm*A[i],s=e-dir*risk,t=e+dir*T*risk;let r=null,j=i+1;
  for(;j<Math.min(k.length,i+101);j++){const hs=dir===1?k[j][3]<=s:k[j][2]>=s,ht=dir===1?k[j][2]>=t:k[j][3]<=t;if(hs){r=-1;break}if(ht){r=T;break}}
  if(r==null){j=Math.min(j,k.length-1);r=dir*(k[j][4]-e)/risk}
  r-=fee*e/risk;tr.push({i,t:k[i][0],r});busy=j}return tr}
const sum=a=>a.reduce((x,y)=>x+y,0);
const [rp,sm,T]=[10,2.5,4];
console.log(CLEAN?'=== ЧИСТО (форекс/злато без викенд-свеќи) ===':'=== СУРОВО (како што е сега) ===');
let live=[],liveHo=[];
for(const m of mk){const t=run(m,rp,sm,T,m.fee),cut=Math.floor(m.k.length*0.7);const ho=t.filter(x=>x.i>=cut);
  if(m.fx||['BTC'].includes(m.n))console.log(m.n.padEnd(7),'свеќи',m.k.length,'тр',t.length,'вкупно',sum(t.map(x=>x.r)).toFixed(1)+'R','скриено',sum(ho.map(x=>x.r)).toFixed(1)+'R');
  if(!m.fx||m.n==='XAUUSD'||m.n==='EURUSD'){live.push(...t);liveHo.push(...ho)}}
console.log('ЖИВА КОШНИЦА (10 крипто + злато + EUR/USD): трговии',live.length,'вкупно',sum(live.map(x=>x.r)).toFixed(0)+'R','скриено',sum(liveHo.map(x=>x.r)).toFixed(0)+'R','('+liveHo.length+' тр)');
const fxOnly=mk.filter(m=>m.fx);let fa=0,fh=0,fn=0;for(const m of fxOnly){const t=run(m,rp,sm,T,m.fee),cut=Math.floor(m.k.length*0.7);fa+=sum(t.map(x=>x.r));fh+=sum(t.filter(x=>x.i>=cut).map(x=>x.r));fn+=t.length}
console.log('само 7-те форекс/злато пазари: трговии',fn,'вкупно',fa.toFixed(0)+'R','скриено',fh.toFixed(0)+'R');
