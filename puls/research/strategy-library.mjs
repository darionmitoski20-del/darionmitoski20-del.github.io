import fs from 'fs';
const R='/home/claude/darionmitoski20-del.github.io/puls/research/data/';
const load=p=>{const d=JSON.parse(fs.readFileSync(R+p));return Array.isArray(d)?d:d.bars};
const ema=(c,p)=>{const k=2/(p+1),o=[c[0]];for(let i=1;i<c.length;i++)o.push(c[i]*k+o[i-1]*(1-k));return o};
const sma=(c,p)=>c.map((_,i)=>i<p-1?null:c.slice(i-p+1,i+1).reduce((a,b)=>a+b,0)/p);
const wil=(a,p)=>{const o=Array(a.length).fill(null);let s=0;for(let i=1;i<a.length;i++){if(i<=p){s+=a[i];if(i===p)o[i]=s/p}else o[i]=(o[i-1]*(p-1)+a[i])/p}return o};
function prep(k){
 const n=k.length,c=k.map(x=>x[4]),o=k.map(x=>x[1]),h=k.map(x=>x[2]),l=k.map(x=>x[3]);
 const tr=k.map((x,i)=>i?Math.max(h[i]-l[i],Math.abs(h[i]-c[i-1]),Math.abs(l[i]-c[i-1])):h[i]-l[i]);
 const A=wil(tr,14);
 const e=p=>ema(c,p);const E={9:e(9),20:e(20),21:e(21),50:e(50),55:e(55),8:e(8),100:e(100),200:e(200),12:e(12),26:e(26)};
 const macd=E[12].map((v,i)=>v-E[26][i]);const sig=ema(macd,9);
 // RSI
 const rsi=(p)=>{const o=Array(n).fill(null);let ag=0,al=0;for(let i=1;i<n;i++){const d=c[i]-c[i-1],g=Math.max(d,0),ls=Math.max(-d,0);if(i<=p){ag+=g/p;al+=ls/p}else{ag=(ag*(p-1)+g)/p;al=(al*(p-1)+ls)/p}if(i>=p)o[i]=100-100/(1+ag/(al||1e-12))}return o};
 const rsi14=rsi(14),rsi2=rsi(2);
 const s20=sma(c,20),sd=c.map((_,i)=>{if(i<19)return null;const m=s20[i];return Math.sqrt(c.slice(i-19,i+1).reduce((a,b)=>a+(b-m)**2,0)/20)});
 const hh=(p,i)=>{let m=-1e18;for(let j=i-p;j<i;j++)m=Math.max(m,h[j]);return m},ll=(p,i)=>{let m=1e18;for(let j=i-p;j<i;j++)m=Math.min(m,l[j]);return m};
 // stoch
 const K=c.map((_,i)=>{if(i<13)return null;let a=1e18,b=-1e18;for(let j=i-13;j<=i;j++){a=Math.min(a,l[j]);b=Math.max(b,h[j])}return 100*(c[i]-a)/((b-a)||1e-12)});
 const Ks=K.map((_,i)=>i<15?null:(K[i]+K[i-1]+K[i-2])/3),D=Ks.map((_,i)=>i<17?null:(Ks[i]+Ks[i-1]+Ks[i-2])/3);
 // supertrend 10,3
 const A10=wil(tr,10);const st=Array(n).fill(0);{let fu=0,fl=0,dir=1;for(let i=11;i<n;i++){const m=(h[i]+l[i])/2,u=m+3*A10[i],d=m-3*A10[i];fu=(u<fu||c[i-1]>fu)?u:fu;fl=(d>fl||c[i-1]<fl)?d:fl;if(dir===1&&c[i]<fl)dir=-1;else if(dir===-1&&c[i]>fu)dir=1;st[i]=dir}}
 // SAR
 const sar=Array(n).fill(0);{let dir=1,af=.02,ep=h[0],s=l[0];for(let i=1;i<n;i++){s=s+af*(ep-s);if(dir===1){s=Math.min(s,l[i-1],i>1?l[i-2]:l[i-1]);if(l[i]<s){dir=-1;s=ep;ep=l[i];af=.02}else if(h[i]>ep){ep=h[i];af=Math.min(af+.02,.2)}}else{s=Math.max(s,h[i-1],i>1?h[i-2]:h[i-1]);if(h[i]>s){dir=1;s=ep;ep=h[i];af=.02}else if(l[i]<ep){ep=l[i];af=Math.min(af+.02,.2)}}sar[i]=dir}}
 // ADX/DI
 const pdm=k.map((_,i)=>i&&h[i]-h[i-1]>l[i-1]-l[i]&&h[i]-h[i-1]>0?h[i]-h[i-1]:0),mdm=k.map((_,i)=>i&&l[i-1]-l[i]>h[i]-h[i-1]&&l[i-1]-l[i]>0?l[i-1]-l[i]:0);
 const sA=wil(tr,14),sp=wil(pdm,14),sm=wil(mdm,14);const pdi=sp.map((v,i)=>v==null?null:100*v/sA[i]),mdi=sm.map((v,i)=>v==null?null:100*v/sA[i]);
 const dx=pdi.map((v,i)=>v==null?0:100*Math.abs(v-mdi[i])/((v+mdi[i])||1e-12));const adx=wil(dx.map((v,i)=>i?v:0),14);
 // CCI 20
 const tp=k.map((_,i)=>(h[i]+l[i]+c[i])/3),stp=sma(tp,20);const cci=tp.map((_,i)=>{if(i<19)return null;let md=0;for(let j=i-19;j<=i;j++)md+=Math.abs(tp[j]-stp[i]);md/=20;return (tp[i]-stp[i])/(0.015*(md||1e-12))});
 // HA
 const ha=[];{let po=o[0],pc=c[0];for(let i=0;i<n;i++){const hc=(o[i]+h[i]+l[i]+c[i])/4,ho=i?(po+pc)/2:o[i];ha.push(hc>ho?1:-1);po=ho;pc=hc}}
 // ichimoku simplified
 const mid=(p,i)=>{let a=1e18,b=-1e18;for(let j=i-p+1;j<=i;j++){a=Math.min(a,l[j]);b=Math.max(b,h[j])}return (a+b)/2};
 return {k,n,c,o,h,l,A,E,macd,sig,rsi14,rsi2,s20,sd,hh,ll,K:Ks,D,st,sar,adx,pdi,mdi,cci,ha,mid,tr,s200:sma(c,200)};
}
const S={
 'EMA 9/21 вкрстување':(d,i)=>d.E[9][i]>d.E[21][i]&&d.E[9][i-1]<=d.E[21][i-1]?1:d.E[9][i]<d.E[21][i]&&d.E[9][i-1]>=d.E[21][i-1]?-1:0,
 'Златен крст EMA50/200':(d,i)=>d.E[50][i]>d.E[200][i]&&d.E[50][i-1]<=d.E[200][i-1]?1:d.E[50][i]<d.E[200][i]&&d.E[50][i-1]>=d.E[200][i-1]?-1:0,
 'MACD вкрстување':(d,i)=>d.macd[i]>d.sig[i]&&d.macd[i-1]<=d.sig[i-1]?1:d.macd[i]<d.sig[i]&&d.macd[i-1]>=d.sig[i-1]?-1:0,
 'MACD вкрстување + EMA200':(d,i)=>d.macd[i]>d.sig[i]&&d.macd[i-1]<=d.sig[i-1]&&d.c[i]>d.E[200][i]?1:d.macd[i]<d.sig[i]&&d.macd[i-1]>=d.sig[i-1]&&d.c[i]<d.E[200][i]?-1:0,
 'RSI 30/70 враќање':(d,i)=>d.rsi14[i-1]<30&&d.rsi14[i]>=30?1:d.rsi14[i-1]>70&&d.rsi14[i]<=70?-1:0,
 'RSI 50 + EMA200 тренд':(d,i)=>d.rsi14[i-1]<50&&d.rsi14[i]>=50&&d.c[i]>d.E[200][i]?1:d.rsi14[i-1]>50&&d.rsi14[i]<=50&&d.c[i]<d.E[200][i]?-1:0,
 'RSI2 + SMA200':(d,i)=>d.rsi2[i]<10&&d.c[i]>d.s200[i]?1:d.rsi2[i]>90&&d.c[i]<d.s200[i]?-1:0,
 'Боленџер враќање':(d,i)=>d.sd[i]&&d.c[i]<d.s20[i]-2*d.sd[i]?1:d.sd[i]&&d.c[i]>d.s20[i]+2*d.sd[i]?-1:0,
 'Боленџер пробив':(d,i)=>d.sd[i]&&d.c[i]>d.s20[i]+2*d.sd[i]&&d.c[i-1]<=d.s20[i-1]+2*d.sd[i-1]?1:d.sd[i]&&d.c[i]<d.s20[i]-2*d.sd[i]&&d.c[i-1]>=d.s20[i-1]-2*d.sd[i-1]?-1:0,
 'Донџиан 20 (Turtle)':(d,i)=>d.c[i]>d.hh(20,i)?1:d.c[i]<d.ll(20,i)?-1:0,
 'Донџиан 55 (Turtle 2)':(d,i)=>i>56&&d.c[i]>d.hh(55,i)?1:i>56&&d.c[i]<d.ll(55,i)?-1:0,
 'Стохастик 20/80':(d,i)=>d.D[i]!=null&&d.K[i]>d.D[i]&&d.K[i-1]<=d.D[i-1]&&d.K[i]<20?1:d.D[i]!=null&&d.K[i]<d.D[i]&&d.K[i-1]>=d.D[i-1]&&d.K[i]>80?-1:0,
 'Супертренд (10,3)':(d,i)=>d.st[i]===1&&d.st[i-1]===-1?1:d.st[i]===-1&&d.st[i-1]===1?-1:0,
 'Параболик SAR':(d,i)=>d.sar[i]===1&&d.sar[i-1]===-1?1:d.sar[i]===-1&&d.sar[i-1]===1?-1:0,
 'ADX>25 + DI вкрстување':(d,i)=>d.adx[i]>25&&d.pdi[i]>d.mdi[i]&&d.pdi[i-1]<=d.mdi[i-1]?1:d.adx[i]>25&&d.pdi[i]<d.mdi[i]&&d.pdi[i-1]>=d.mdi[i-1]?-1:0,
 'Ичимоку TK вкрстување':(d,i)=>{if(i<60)return 0;const t=d.mid(9,i),kj=d.mid(26,i),t1=d.mid(9,i-1),k1=d.mid(26,i-1);const sa=(d.mid(9,i-26)+d.mid(26,i-26))/2,sb=d.mid(52,i-26);return t>kj&&t1<=k1&&d.c[i]>Math.max(sa,sb)?1:t<kj&&t1>=k1&&d.c[i]<Math.min(sa,sb)?-1:0},
 'Келтнер пробив':(d,i)=>d.c[i]>d.E[20][i]+2*d.A[i]&&d.c[i-1]<=d.E[20][i-1]+2*d.A[i-1]?1:d.c[i]<d.E[20][i]-2*d.A[i]&&d.c[i-1]>=d.E[20][i-1]-2*d.A[i-1]?-1:0,
 'Внатрешна свеќа пробив':(d,i)=>{const a=d.k[i-1],m=d.k[i-2];return a[2]<m[2]&&a[3]>m[3]?(d.c[i]>m[2]?1:d.c[i]<m[3]?-1:0):0},
 'Енгалфинг во тренд EMA50':(d,i)=>{const b=d.k[i-1];return d.c[i]>d.o[i]&&d.c[i]>b[2]&&d.o[i]<=b[4]&&d.c[i]>d.E[50][i]?1:d.c[i]<d.o[i]&&d.c[i]<b[3]&&d.o[i]>=b[4]&&d.c[i]<d.E[50][i]?-1:0},
 'NR7 пробив':(d,i)=>{if(i<9)return 0;const r=j=>d.h[j]-d.l[j];let nr=true;for(let j=i-7;j<i-1;j++)if(r(i-1)>=r(j))nr=false;return nr?(d.c[i]>d.h[i-1]?1:d.c[i]<d.l[i-1]?-1:0):0},
 'Хајкен-Аши промена + EMA50':(d,i)=>d.ha[i]===1&&d.ha[i-1]===-1&&d.c[i]>d.E[50][i]?1:d.ha[i]===-1&&d.ha[i-1]===1&&d.c[i]<d.E[50][i]?-1:0,
 '3 EMA (8/21/55) поредок':(d,i)=>{const a=d.E[8],b=d.E[21],c=d.E[55];const up=j=>a[j]>b[j]&&b[j]>c[j],dn=j=>a[j]<b[j]&&b[j]<c[j];return up(i)&&!up(i-1)?1:dn(i)&&!dn(i-1)?-1:0},
 'CCI ±100 пробив':(d,i)=>d.cci[i]>100&&d.cci[i-1]<=100?1:d.cci[i]<-100&&d.cci[i-1]>=-100?-1:0,
 'Ларри Вилијамс волатилност':(d,i)=>{const r=d.h[i-1]-d.l[i-1];return d.c[i]>d.o[i]+0*r&&d.c[i]>d.c[i-1]+0.6*r?1:d.c[i]<d.c[i-1]-0.6*r?-1:0},
 'ROC10 + EMA200':(d,i)=>{const r=d.c[i]/d.c[i-10]-1,r1=d.c[i-1]/d.c[i-11]-1;return r>0&&r1<=0&&d.c[i]>d.E[200][i]?1:r<0&&r1>=0&&d.c[i]<d.E[200][i]?-1:0},
 'Повлекување EMA20 во тренд':(d,i)=>{const E=d.E;return E[20][i]>E[50][i]&&E[50][i]>E[200][i]&&d.l[i]<=E[20][i]&&d.c[i]>E[20][i]?1:E[20][i]<E[50][i]&&E[50][i]<E[200][i]&&d.h[i]>=E[20][i]&&d.c[i]<E[20][i]?-1:0},
};
const EXITS=[[1.5,3],[1,2]];
function run(d,sig,sm,T,fee){const {k,A}=d,tr=[];let busy=-1;
 for(let i=210;i<k.length-2;i++){if(i<=busy||A[i]==null)continue;const dir=sig(d,i);if(!dir)continue;
  const e=k[i+1][1],risk=sm*A[i],s=e-dir*risk,t=e+dir*T*risk;let r=null,j=i+1;
  for(;j<Math.min(k.length,i+1+100);j++){const hs=dir===1?k[j][3]<=s:k[j][2]>=s,ht=dir===1?k[j][2]>=t:k[j][3]<=t;if(hs){r=-1;break}if(ht){r=T;break}}
  if(r==null){j=Math.min(j,k.length-1);r=dir*(k[j][4]-e)/risk}
  r-=fee*e/risk;tr.push({i,r});busy=j}return tr}
const sets=[];
for(const tf of ['1h','4h']){
 for(const c of ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','DOGE','LINK','LTC'])sets.push({tf,d:prep(load(c+'_'+tf+'.json')),fee:0.002});
 for(const p of ['EURUSD','GBPUSD','AUDUSD','NZDUSD','USDCAD','USDCHF'])sets.push({tf,d:prep(load('forex/'+p+'_'+tf+'.json')),fee:0.0002});
 sets.push({tf,d:prep(load('forex/XAUUSD_'+tf+'.json')),fee:0.0004});
}
const rows=[];const sum=x=>x.reduce((a,b)=>a+b,0);
for(const [name,sig] of Object.entries(S))for(const [sm,T] of EXITS)for(const tf of ['1h','4h']){
 let trn=[],ho=[],ho2=[],pos=0,n=0,wk=0;
 for(const s of sets.filter(x=>x.tf===tf)){
  const t=run(s.d,sig,sm,T,s.fee);if(t.length<15)continue;n++;
  const cut=Math.floor(s.d.n*0.7);trn.push(...t.filter(x=>x.i<cut).map(x=>x.r));ho.push(...t.filter(x=>x.i>=cut).map(x=>x.r));
  if(sum(t.map(x=>x.r))>0)pos++;
  const t2=run(s.d,sig,sm,T,s.fee*2);ho2.push(...t2.filter(x=>x.i>=cut).map(x=>x.r));
  wk+=t.length/((s.d.k.at(-1)[0]-s.d.k[0][0])/6048e5)}
 const all=trn.concat(ho);
 rows.push({name,sm,T,tf,n,pos,N:all.length,w:all.filter(x=>x>0).length/all.length*100,trR:sum(trn),hoR:sum(ho),ho2:sum(ho2),avg:sum(all)/all.length,perWk:wk/n,hoN:ho.length});
}
fs.writeFileSync('/tmp/t/lib-rows.json',JSON.stringify(rows));
const good=rows.filter(r=>r.trR>0&&r.hoR>0&&r.ho2>0&&r.pos/r.n>=0.55).sort((a,b)=>b.avg-a.avg);
console.log('Комбинации вкупно:',rows.length,'| позитивни на тренинг+скриено+двојни провизии+≥55% пазари:',good.length);
for(const r of good)console.log(r.name.padEnd(32),r.tf,'стоп',r.sm+'ATR цел',r.T+'R','| пазари+',r.pos+'/'+r.n,'погодоци',r.w.toFixed(0)+'%','сигн/нед/пазар',r.perWk.toFixed(1),'| трговии',r.N,'просек',r.avg.toFixed(3)+'R','тренинг',r.trR.toFixed(0)+'R','скриено',r.hoR.toFixed(0)+'R','2×пров.',r.ho2.toFixed(0)+'R');
console.log('--- просек сите: тренинг',(sum(rows.map(r=>r.trR))/rows.length).toFixed(0)+'R скриено',(sum(rows.map(r=>r.hoR))/rows.length).toFixed(0)+'R; позитивни и на двете:',rows.filter(r=>r.trR>0&&r.hoR>0).length);
const byS={};for(const r of rows){byS[r.name]=byS[r.name]||[0,0];byS[r.name][0]+=r.trR;byS[r.name][1]+=r.hoR}
console.log('--- по стратегија (збир тренинг/скриено, сите изводи):');
for(const [k,v] of Object.entries(byS).sort((a,b)=>b[1][1]-a[1][1]).slice(0,8))console.log(k.padEnd(34),v[0].toFixed(0)+'R',v[1].toFixed(0)+'R');
