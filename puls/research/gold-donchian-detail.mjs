// Златен Donchian пробив на 15м: детали (квартали, LONG/SHORT, 2×/4× провизија, интервал на доверба). Со DELAY=1 [CONS=1]: доцнење на влезот 7/15 мин.
import fs from 'fs';import zlib from 'zlib';
const D='/home/claude/darionmitoski20-del.github.io/puls/research/data/scalp/';
const OPEN=b=>{const d=new Date(b[0]);const w=d.getUTCDay(),h=d.getUTCHours();return w>=1&&w<=4||(w===5&&h<21)};
const F=process.argv[2]||'XAUUSD_15m.json.gz',BARMIN=+(process.argv[3]||15),COST=0.35;
const k=JSON.parse(zlib.gunzipSync(fs.readFileSync(D+F))).filter(OPEN);
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
const A=atr(k),utc=k.map(b=>{const d=new Date(b[0]);return d.getUTCHours()*60+d.getUTCMinutes()});
const sum=a=>a.reduce((x,y)=>x+y,0);const t0=k[0][0],t1=k.at(-1)[0],cut=t0+(t1-t0)*0.7,weeks=(t1-t0)/6048e5;
function run({N,sk,T,ses,hold,delay=0},cm=1){const out=[];let busy=-1;
  for(let i=N+1;i<k.length-2;i++){if(i<=busy||A[i]==null)continue;if(ses&&(utc[i]<420||utc[i]>=1020))continue;
    let h=-1e18,l=1e18;for(let j=i-N;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}
    const dir=k[i][4]>h?1:k[i][4]<l?-1:0;if(!dir)continue;
    const e0=k[i+1][1],sd=sk*A[i],s=e0-dir*sd,tg=e0+dir*T*sd;let e=e0,start=i+1;
    if(delay>0){const b=k[i+1];const hs=dir===1?b[3]<=s:b[2]>=s,ht=dir===1?b[2]>=tg:b[3]<=tg;if(process.env.CONS){if(hs){out.push({t:k[i+1][0],r:-1-COST*cm/sd,dir,sd,e:e0});busy=i+1;continue}if(ht)continue}else if(hs||ht)continue;e=delay>=1?b[4]:(b[1]+b[4])/2;start=i+2}
    let r=null,j=start;const ex=Math.min(k.length-1,i+1+hold);
    for(;j<=ex;j++){const b=k[j];const hs=dir===1?b[3]<=s:b[2]>=s,ht=dir===1?b[2]>=tg:b[3]<=tg;if(hs){r=dir*(s-e)/sd;break}if(ht){r=dir*(tg-e)/sd;break}}
    if(r==null){j=ex;r=dir*(k[j][4]-e)/sd}r-=COST*cm/sd;out.push({t:k[start][0],r,dir,sd,e});busy=j}
  return out}
function stats(a){let c=0,pk=0,dd=0,streak=0,ms=0;for(const x of a){c+=x.r;pk=Math.max(pk,c);dd=Math.max(dd,pk-c);if(x.r<0){streak++;ms=Math.max(ms,streak)}else streak=0}return {dd,ms}}
function boot(a,B=2000){const r=a.map(x=>x.r),n=r.length,m=[];let s=1234567;const rnd=()=>(s=(s*1664525+1013904223)%4294967296)/4294967296;for(let b=0;b<B;b++){let t=0;for(let i=0;i<n;i++)t+=r[Math.floor(rnd()*n)];m.push(t/n)}m.sort((x,y)=>x-y);return [m[Math.floor(B*0.025)],m[Math.floor(B*0.975)]]}
const per=96*15/BARMIN,HOLD=Math.round(per);
const CF=JSON.parse(process.argv[4]||'[]');
const cfgs=CF.length?CF:[];
for(const c of cfgs){ if(process.env.DELAY){const rr=[0,0.5,1].map(d=>{const a=run({...c,hold:HOLD,delay:d});return `доцнење ${d===0?'0':d===0.5?'~7мин':'15мин'}: ${a.length} тр, просек ${(sum(a.map(x=>x.r))/a.length).toFixed(3)}R, вкупно ${sum(a.map(x=>x.r)).toFixed(0)}R, скриено ${sum(a.filter(x=>x.t>=cut).map(x=>x.r)).toFixed(0)}R`});console.log(`\nN=${c.N} стоп ${c.sk} цел ${c.T} сес ${c.ses}:\n   `+rr.join('\n   '));continue}
const p={...c,hold:HOLD};const a=run(p),b2=run(p,2),b4=run(p,4);const st=stats(a);const [lo,hi]=boot(a);
  const qs={};for(const x of a){const d=new Date(x.t);const z=String(d.getUTCFullYear()).slice(2)+'Q'+(Math.floor(d.getUTCMonth()/3)+1);qs[z]=(qs[z]||0)+x.r}
  const tr=a.filter(x=>x.t<cut),ho=a.filter(x=>x.t>=cut);
  console.log(`\nN=${c.N} стоп ${c.sk}×ATR цел ${c.T}R сесија ${c.ses?'07–17 UTC':'цел ден'}: сигн/нед ${(a.length/weeks).toFixed(1)}, трговии ${a.length}, погодоци ${(a.filter(x=>x.r>0).length/a.length*100).toFixed(0)}%, просек ${(sum(a.map(x=>x.r))/a.length).toFixed(3)}R (95% интервал ${lo.toFixed(2)}…${hi.toFixed(2)}), вкупно ${sum(a.map(x=>x.r)).toFixed(0)}R`);
  console.log(`   тренинг ${sum(tr.map(x=>x.r)).toFixed(0)}R (${tr.length}) | скриено ${sum(ho.map(x=>x.r)).toFixed(0)}R (${ho.length}) | 2× пров. ${sum(b2.map(x=>x.r)).toFixed(0)}R | 4× пров. ${sum(b4.map(x=>x.r)).toFixed(0)}R | LONG ${sum(a.filter(x=>x.dir===1).map(x=>x.r)).toFixed(0)}R (${a.filter(x=>x.dir===1).length}) SHORT ${sum(a.filter(x=>x.dir===-1).map(x=>x.r)).toFixed(0)}R (${a.filter(x=>x.dir===-1).length}) | пад ${st.dd.toFixed(0)}R, најдолга серија загуби ${st.ms} | просечен стоп $${(sum(a.map(x=>x.sd))/a.length).toFixed(1)}`);
  console.log('   по квартал:',Object.entries(qs).map(([z,v])=>z+':'+v.toFixed(0)).join(' '))}
