import fs from 'fs';
const R='/home/claude/darionmitoski20-del.github.io/puls/research/data/';
const load=p=>{const d=JSON.parse(fs.readFileSync(R+p));return Array.isArray(d)?d:d.bars};
const ema=(c,p)=>{const k=2/(p+1),o=[c[0]];for(let i=1;i<c.length;i++)o.push(c[i]*k+o[i-1]*(1-k));return o};
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
function prep(k){const c=k.map(x=>x[4]);return {k,c,A:atr(k),e20:ema(c,20),e50:ema(c,50),e200:ema(c,200)}}
const sigs={
 'пробив 20 + EMA200':(d,i)=>{const {k,c,e200}=d;let h=-1e9,l=1e9;for(let j=i-20;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}return c[i]>h&&c[i]>e200[i]?1:c[i]<l&&c[i]<e200[i]?-1:0},
 'пробив 10 + EMA50':(d,i)=>{const {k,c,e50}=d;let h=-1e9,l=1e9;for(let j=i-10;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}return c[i]>h&&c[i]>e50[i]?1:c[i]<l&&c[i]<e50[i]?-1:0},
 'повлекување EMA20 (тренд 20>50>200)':(d,i)=>{const {k,c,e20,e50,e200}=d;return e20[i]>e50[i]&&e50[i]>e200[i]&&k[i][3]<=e20[i]&&c[i]>e20[i]?1:e20[i]<e50[i]&&e50[i]<e200[i]&&k[i][2]>=e20[i]&&c[i]<e20[i]?-1:0},
 'EMA20/50 вкрстување':(d,i)=>{const {e20,e50}=d;return e20[i]>e50[i]&&e20[i-1]<=e50[i-1]?1:e20[i]<e50[i]&&e20[i-1]>=e50[i-1]?-1:0},
 'надворешна свеќа (engulfing) во тренд':(d,i)=>{const {k,c,e50}=d;const b=k[i-1];return c[i]>k[i][1]&&c[i]>b[2]&&k[i][1]<=b[4]&&c[i]>e50[i]?1:c[i]<k[i][1]&&c[i]<b[3]&&k[i][1]>=b[4]&&c[i]<e50[i]?-1:0},
};
function run(d,sig,sm,T,fee){const {k,A}=d,tr=[];let busy=-1;
  for(let i=210;i<k.length-2;i++){if(i<=busy||A[i]==null)continue;const dir=sig(d,i);if(!dir)continue;
    const e=k[i+1][1],risk=sm*A[i],s=e-dir*risk,t=e+dir*T*risk;let r=null,j=i+1;
    for(;j<Math.min(k.length,i+1+100);j++){const hs=dir===1?k[j][3]<=s:k[j][2]>=s,ht=dir===1?k[j][2]>=t:k[j][3]<=t;if(hs){r=-1;break}if(ht){r=T;break}}
    if(r==null){j=Math.min(j,k.length-1);r=dir*(k[j][4]-e)/risk}
    r-=fee*e/risk;tr.push({i,r});busy=j}
  return tr}
const sets=[];
for(const tf of ['1h','4h']){
 for(const c of ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','DOGE','LINK','LTC'])sets.push({n:c+tf,tf,d:prep(load(c+'_'+tf+'.json')),fee:0.002,g:'крипто'});
 for(const p of ['EURUSD','GBPUSD','AUDUSD','NZDUSD','USDCAD','USDCHF'])sets.push({n:p+tf,tf,d:prep(load('forex/'+p+'_'+tf+'.json')),fee:0.0002,g:'форекс'});
 sets.push({n:'XAU'+tf,tf,d:prep(load('forex/XAUUSD_'+tf+'.json')),fee:0.0004,g:'злато'});
}
const rows=[];
for(const [name,sig] of Object.entries(sigs))for(const sm of [0.5,1])for(const T of [3,5])for(const tf of ['1h','4h']){
  let tr=[],ho=[],pos=0,n=0,wk=0;
  for(const s of sets.filter(x=>x.tf===tf)){const t=run(s.d,sig,sm,T,s.fee);if(t.length<20)continue;n++;
    const L=s.d.k.length,cut=Math.floor(L*0.7);const a=t.filter(x=>x.i<cut).map(x=>x.r),b=t.filter(x=>x.i>=cut).map(x=>x.r);
    tr.push(...a);ho.push(...b);if(t.reduce((x,y)=>x+y.r,0)>0)pos++;
    const span=(s.d.k.at(-1)[0]-s.d.k[0][0])/6048e5;wk+=t.length/span}
  const S=x=>x.reduce((a,b)=>a+b,0);
  rows.push({name,sm,T,tf,n,pos,trn:tr.length,trR:S(tr),hoN:ho.length,hoR:S(ho),w:(tr.concat(ho).filter(x=>x>0).length/(tr.length+ho.length)*100),perWk:wk/n});
}
rows.sort((a,b)=>b.trR-a.trR);
console.log('ТОП по тренинг (70%) → скриено (30%), пул од сите пазари');
for(const r of rows.slice(0,10))console.log(r.name.padEnd(38),r.tf,'стоп',r.sm+'ATR','цел',r.T+'R','| пазари+',r.pos+'/'+r.n,'погодоци',r.w.toFixed(0)+'%','сигн/недела по пазар',r.perWk.toFixed(1),'| тренинг',r.trR.toFixed(0)+'R','скриено',r.hoR.toFixed(0)+'R ('+r.hoN+')');
console.log('--- колку од сите '+rows.length+' комбинации се позитивни на тренинг И скриено:',rows.filter(r=>r.trR>0&&r.hoR>0).length);
console.log('--- просек сите комбинации: тренинг',(rows.reduce((a,r)=>a+r.trR,0)/rows.length).toFixed(0)+'R','скриено',(rows.reduce((a,r)=>a+r.hoR,0)/rows.length).toFixed(0)+'R');
