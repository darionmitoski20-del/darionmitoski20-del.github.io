// Иста логика како во puls/index.html (индикатори, одлука, тест на скриени податоци)
export const FEE=0.002,SPLIT=0.7;
function ema(a,n){const k=2/(n+1),o=[a[0]];for(let i=1;i<a.length;i++)o.push(a[i]*k+o[i-1]*(1-k));return o}
function rsi(c,n=14){const o=Array(c.length).fill(50);let g=0,l=0;
  for(let i=1;i<c.length;i++){const d=c[i]-c[i-1],up=Math.max(d,0),dn=Math.max(-d,0);
    if(i<=n){g+=up/n;l+=dn/n}else{g=(g*(n-1)+up)/n;l=(l*(n-1)+dn)/n}
    if(i>=n)o[i]=l===0?100:100-100/(1+g/l)}return o}
function atr(k,n=14){const o=[k[0].h-k[0].l];for(let i=1;i<k.length;i++){const tr=Math.max(k[i].h-k[i].l,Math.abs(k[i].h-k[i-1].c),Math.abs(k[i].l-k[i-1].c));o.push((o[i-1]*(n-1)+tr)/n)}return o}
function indicators(k){
  const c=k.map(x=>x.c),e12=ema(c,12),e26=ema(c,26),macd=c.map((_,i)=>e12[i]-e26[i]),sig=ema(macd,9);
  return{k,c,e20:ema(c,20),e50:ema(c,50),e200:ema(c,200),r:rsi(c),a:atr(k),hist:macd.map((m,i)=>m-sig[i]),v:k.map(x=>x.v)}}


function verdict(A,i){
  const c=A.c[i],e20=A.e20[i],e50=A.e50[i],e200=A.e200[i],r=A.r[i],a=A.a[i],h=A.hist[i],hp=A.hist[i-1];
  const avgv=A.v.slice(i-20,i).reduce((s,x)=>s+x,0)/20,vr=A.v[i]/avgv,ap=a/c*100;
  const t=c>e50&&e20>e50?1:c<e50&&e20<e50?-1:0,m=r>55?1:r<45?-1:0,mh=h>0&&h>hp?1:h<0&&h<hp?-1:0;
  const score=2*t+m+mh;let dir=score>=3?1:score<=-3?-1:0,note='';
  if(dir===1&&r>75){dir=0;note='Цената е прерастегната нагоре (RSI над 75). Подобро да се почека корекција.'}
  if(dir===-1&&r<25){dir=0;note='Цената е прерастегната надолу (RSI под 25). Ризично е да се влезе short сега.'}
  const R=1.5*a,lv=dir?{entry:c,stop:c-dir*R,t1:c+dir*R*1.5,t2:c+dir*R*3}:null;
  const conf=Math.min(92,Math.round(48+Math.abs(score)*8+(vr>1.2?6:0)+(dir&&Math.sign(c-e200)===dir?4:0)));
  return{dir,score,conf,lv,note,c,e20,e50,e200,r,ap,vr,t,m,mh}}


const IDEAS=[
  {id:'H-001',name:'Тренд + моментум (главна)',sig:(A,i)=>verdict(A,i).dir},
  {id:'H-002',name:'RSI враќање (под 30 / над 70)',sig:(A,i)=>A.r[i]<30&&A.r[i-1]>=30?1:A.r[i]>70&&A.r[i-1]<=70?-1:0},
  {id:'H-003',name:'Пресек EMA 20 / EMA 50',sig:(A,i)=>A.e20[i]>A.e50[i]&&A.e20[i-1]<=A.e50[i-1]?1:A.e20[i]<A.e50[i]&&A.e20[i-1]>=A.e50[i-1]?-1:0},
  {id:'H-004',name:'Пробив на 20 свеќи',sig:(A,i)=>{let hi=-Infinity,lo=Infinity;for(let j=i-20;j<i;j++){hi=Math.max(hi,A.k[j].h);lo=Math.min(lo,A.k[j].l)}return A.c[i]>hi?1:A.c[i]<lo?-1:0}}];

/* симулација: стоп 1.5×ATR, цел 1.5R, најмногу 48 свеќи */
function sim(A,sig,from,to,costMult){
  const out=[];let i=Math.max(from,210);
  while(i<to-1){const dir=sig(A,i);if(!dir){i++;continue}
    const entry=A.c[i],R=1.5*A.a[i],stop=entry-dir*R,t1=entry+dir*R*1.5,end=Math.min(to,i+49);
    let j=i+1,exit=null;
    for(;j<end;j++){const b=A.k[j];
      if(dir===1?b.l<=stop:b.h>=stop){exit=stop;break}
      if(dir===1?b.h>=t1:b.l<=t1){exit=t1;break}}
    if(exit===null){j=end-1;exit=A.c[j]}
    const gross=dir*(exit-entry)/entry,cost=FEE*costMult,risk=R/entry;
    out.push({i,j,t:A.k[i].t,te:A.k[j].t,dir,gross,net:gross-cost,risk,r:(gross-cost)/risk,gr:gross/risk});
    i=j+1}
  return out}
function stats(T){const n=T.length,w=T.filter(x=>x.net>0).length,sum=T.reduce((s,x)=>s+x.r,0),g=T.reduce((s,x)=>s+x.gr,0);
  return{n,w,wr:n?w/n*100:0,avg:n?sum/n:0,sum,g}}
function judge(si,so){
  if(so.n<5)return['НЕЈАСНА','mid','Премалку сигнали на скриените податоци за суд.'];
  if(so.sum>0)return['ЖИВА','ok','Заработува и на скриените податоци, со двојни трошоци.'];
  if(so.g>0)return['МРТВА','no','Трошоците ја јадат предноста.'];
  if(si.sum>0)return['МРТВА','no','Пренаучена: работи само на старите податоци.'];
  return['МРТВА','no','Губи и на старите и на скриените податоци.']}


export {ema,rsi,atr,indicators,verdict,IDEAS,sim,stats,judge};
