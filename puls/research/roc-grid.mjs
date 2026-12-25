import fs from 'fs';
const R='/home/claude/darionmitoski20-del.github.io/puls/research/data/';
const load=p=>{const d=JSON.parse(fs.readFileSync(R+p));return Array.isArray(d)?d:d.bars};
const ema=(c,p)=>{const k=2/(p+1),o=[c[0]];for(let i=1;i<c.length;i++)o.push(c[i]*k+o[i-1]*(1-k));return o};
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
const mk=[];
for(const c of ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','DOGE','LINK','LTC'])mk.push({n:c,k:load(c+'_4h.json'),fee:0.002});
for(const p of ['EURUSD','GBPUSD','AUDUSD','NZDUSD','USDCAD','USDCHF','XAUUSD'])mk.push({n:p,k:load('forex/'+p+'_4h.json'),fee:p==='XAUUSD'?0.0004:0.0002});
for(const m of mk){m.c=m.k.map(x=>x[4]);m.A=atr(m.k);m.E={};for(const p of [100,150,200,300])m.E[p]=ema(m.c,p)}
function run(m,rp,ep,sm,T,fee){const {k,c,A}=m,E=m.E[ep],tr=[];let busy=-1;
 for(let i=310;i<k.length-2;i++){if(i<=busy||A[i]==null)continue;const r0=c[i]/c[i-rp]-1,r1=c[i-1]/c[i-1-rp]-1;
  const dir=r0>0&&r1<=0&&c[i]>E[i]?1:r0<0&&r1>=0&&c[i]<E[i]?-1:0;if(!dir)continue;
  const e=k[i+1][1],risk=sm*A[i],s=e-dir*risk,t=e+dir*T*risk;let r=null,j=i+1;
  for(;j<Math.min(k.length,i+101);j++){const hs=dir===1?k[j][3]<=s:k[j][2]>=s,ht=dir===1?k[j][2]>=t:k[j][3]<=t;if(hs){r=-1;break}if(ht){r=T;break}}
  if(r==null){j=Math.min(j,k.length-1);r=dir*(k[j][4]-e)/risk}
  r-=fee*e/risk;tr.push({i,t:k[i][0],r});busy=j}return tr}
const sum=a=>a.reduce((x,y)=>x+y,0);
const rows=[];
for(const rp of [5,10,15,20])for(const ep of [100,150,200,300])for(const sm of [1,1.5,2,2.5])for(const T of [2,3,4,5]){
 let tr=[],ho=[],ho2=[],pos=0,n=0;
 for(const m of mk){const t=run(m,rp,ep,sm,T,m.fee);if(t.length<15)continue;n++;const cut=Math.floor(m.k.length*0.7);
  tr.push(...t.filter(x=>x.i<cut).map(x=>x.r));ho.push(...t.filter(x=>x.i>=cut).map(x=>x.r));if(sum(t.map(x=>x.r))>0)pos++;
  ho2.push(...run(m,rp,ep,sm,T,m.fee*2).filter(x=>x.i>=cut).map(x=>x.r))}
 rows.push({rp,ep,sm,T,pos,n,trn:tr.length,tr:sum(tr),ho:sum(ho),hoN:ho.length,ho2:sum(ho2)})}
const both=rows.filter(r=>r.tr>0&&r.ho>0);
console.log('ROC×EMA мрежа (4 ч, 17 пазари, '+rows.length+' комбинации): позитивни на тренинг И скриено:',both.length,'| и со двојни провизии:',rows.filter(r=>r.tr>0&&r.ho>0&&r.ho2>0).length);
console.log('просек на сите: тренинг',(sum(rows.map(r=>r.tr))/rows.length).toFixed(0)+'R скриено',(sum(rows.map(r=>r.ho))/rows.length).toFixed(0)+'R');
for(const key of ['rp','ep','sm','T']){const o={};for(const r of rows){o[r[key]]=o[r[key]]||[0,0,0];o[r[key]][0]+=r.tr;o[r[key]][1]+=r.ho;o[r[key]][2]+=(r.tr>0&&r.ho>0)?1:0}
 console.log(key.padEnd(3),Object.entries(o).map(([k,v])=>`${k}: тр ${v[0].toFixed(0)}R ск ${v[1].toFixed(0)}R (${v[2]} ок)`).join(' | '))}
console.log('--- топ 8 по скриено (со двојни провизии позитивно):');
for(const r of rows.filter(r=>r.tr>0&&r.ho2>0).sort((a,b)=>b.ho-a.ho).slice(0,8))console.log(`ROC${r.rp} EMA${r.ep} стоп ${r.sm}ATR цел ${r.T}R | пазари+ ${r.pos}/${r.n} | тренинг ${r.tr.toFixed(0)}R скриено ${r.ho.toFixed(0)}R (${r.hoN}) 2×пров ${r.ho2.toFixed(0)}R`);
// портфолио на најдобрата стандардна (10,200,1.5,3): по година и месец
const all=[];for(const m of mk)all.push(...run(m,10,200,1.5,3,m.fee));all.sort((a,b)=>a.t-b.t);
const by={},bm={};for(const x of all){const d=new Date(x.t),y=d.getUTCFullYear(),mo=y+'-'+String(d.getUTCMonth()+1).padStart(2,'0');by[y]=(by[y]||0)+x.r;bm[mo]=(bm[mo]||0)+x.r}
console.log('--- портфолио ROC10/EMA200/1.5/3: трговии',all.length,'вкупно',sum(all.map(x=>x.r)).toFixed(0)+'R');
console.log('по година:',Object.entries(by).map(([k,v])=>k+': '+v.toFixed(0)+'R').join(' | '));
const mv=Object.values(bm);let eq=0,pk=0,dd=0;for(const x of all){eq+=x.r;pk=Math.max(pk,eq);dd=Math.max(dd,pk-eq)}
console.log('месеци во плус:',mv.filter(v=>v>0).length+'/'+mv.length,'| најголем пад',dd.toFixed(0)+'R','| најлош месец',Math.min(...mv).toFixed(0)+'R','најдобар',Math.max(...mv).toFixed(0)+'R');
let ls=0,mx=0;for(const x of all){if(x.r<0){ls++;mx=Math.max(mx,ls)}else ls=0}console.log('најдолга серија загуби по ред:',mx);
console.log('\n=== средина на платото vs сегашно ===');
for(const [rp,ep,sm,T] of [[10,200,1.5,3],[10,200,2,4],[10,200,2,5],[10,200,2.5,4]]){
 let tr=[],ho=[],ho2=[],pos=0,n=0;const all2=[];
 for(const m of mk){const t=run(m,rp,ep,sm,T,m.fee);if(t.length<15)continue;n++;const cut=Math.floor(m.k.length*0.7);
  tr.push(...t.filter(x=>x.i<cut).map(x=>x.r));ho.push(...t.filter(x=>x.i>=cut).map(x=>x.r));if(sum(t.map(x=>x.r))>0)pos++;all2.push(...t);
  ho2.push(...run(m,rp,ep,sm,T,m.fee*2).filter(x=>x.i>=cut).map(x=>x.r))}
 all2.sort((a,b)=>a.t-b.t);let eq=0,pk=0,dd=0,ls=0,mx=0;for(const x of all2){eq+=x.r;pk=Math.max(pk,eq);dd=Math.max(dd,pk-eq);if(x.r<0){ls++;mx=Math.max(mx,ls)}else ls=0}
 const w=all2.filter(x=>x.r>0).length/all2.length*100;
 const by={};for(const x of all2){const y=new Date(x.t).getUTCFullYear();by[y]=(by[y]||0)+x.r}
 console.log(`ROC${rp} EMA${ep} стоп ${sm}ATR цел ${T}R | пазари+ ${pos}/${n} | трговии ${all2.length} погодоци ${w.toFixed(0)}% просек ${(eq/all2.length).toFixed(3)}R вкупно ${eq.toFixed(0)}R | тренинг ${sum(tr).toFixed(0)} скриено ${sum(ho).toFixed(0)} 2×пров ${sum(ho2).toFixed(0)} | пад ${dd.toFixed(0)}R серија загуби ${mx} | ${Object.entries(by).map(([k,v])=>k+':'+v.toFixed(0)).join(' ')}`)}
