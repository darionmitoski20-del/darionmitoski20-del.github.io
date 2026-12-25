import fs from 'fs';
const R='/home/claude/darionmitoski20-del.github.io/puls/research/data/';
const load=(p)=>{const d=JSON.parse(fs.readFileSync(R+p));return Array.isArray(d)?d:d.bars};
function atr(k,p=14){const a=Array(k.length).fill(null);let s=0;for(let i=1;i<k.length;i++){const tr=Math.max(k[i][2]-k[i][3],Math.abs(k[i][2]-k[i-1][4]),Math.abs(k[i][3]-k[i-1][4]));if(i<=p){s+=tr;if(i===p)a[i]=s/p}else a[i]=(a[i-1]*(p-1)+tr)/p}return a}
// variant: 'zone' stop beyond gap far edge; 'atr' stop 1.5 ATR. target T R.
function test(k,fee,variant,T,minGap=0.5,look=30){
  const A=atr(k),tr=[];let busy=-1;
  const gaps=[]; // {dir:'bull'|'bear', lo, hi, i}
  for(let i=2;i<k.length-2;i++){
    if(A[i]==null)continue;
    if(k[i][3]>k[i-2][2]&&(k[i][3]-k[i-2][2])>=minGap*A[i])gaps.push({d:1,lo:k[i-2][2],hi:k[i][3],i,dead:0});
    if(k[i][2]<k[i-2][3]&&(k[i-2][3]-k[i][2])>=minGap*A[i])gaps.push({d:-1,lo:k[i][2],hi:k[i-2][3],i,dead:0});
    if(i<=busy)continue;
    for(const g of gaps){
      if(g.dead||i-g.i>look||i<=g.i+1)continue;
      let dir=0;
      if(g.d===1&&k[i][4]<g.lo)dir=-1;      // bullish gap closed below -> inverse = short
      if(g.d===-1&&k[i][4]>g.hi)dir=1;      // bearish gap closed above -> long
      if(!dir)continue;
      g.dead=1;
      const e=k[i+1][1];let stop;
      if(variant==='zone')stop=dir===1?g.lo-0.1*A[i]:g.hi+0.1*A[i];else stop=dir===1?e-1.5*A[i]:e+1.5*A[i];
      const risk=Math.abs(e-stop);if(risk<0.3*A[i]||risk>4*A[i])continue;
      const tg=e+dir*T*risk;let r=null,j=i+1;
      for(;j<Math.min(k.length,i+1+60);j++){
        const hitS=dir===1?k[j][3]<=stop:k[j][2]>=stop,hitT=dir===1?k[j][2]>=tg:k[j][3]<=tg;
        if(hitS){r=-1;break}if(hitT){r=T;break}
      }
      if(r==null){j=Math.min(j,k.length-1);r=dir*(k[j][4]-e)/risk}
      r-=fee*e/risk;tr.push(r);busy=j;break;
    }
  }
  return tr;
}
const sum=a=>a.reduce((x,y)=>x+y,0);
const sets=[];
for(const c of ['BTC','ETH','SOL','BNB','XRP','ADA','AVAX','DOGE','LINK','LTC','ENA'])for(const tf of ['1h','4h'])sets.push([c+' '+tf,load(c+'_'+tf+'.json'),0.002]);
for(const p of ['EURUSD','GBPUSD','USDJPY','AUDUSD','USDCAD','NZDUSD','XAUUSD'])for(const tf of ['1h','4h','1d']){try{sets.push([p+' '+tf,load('forex/'+p+'_'+tf+'.json'),p==='XAUUSD'?0.0004:0.0002])}catch(e){}}
for(const [variant,T] of [['zone',2],['zone',1],['atr',2],['atr',1]]){
  let all=[],hid=[],pos=0,n=0,h2=[];
  for(const [name,k,fee] of sets){
    const t=test(k,fee,variant,T);if(t.length<15)continue;
    const c=Math.floor(t.length*0.7);all.push(...t);hid.push(...t.slice(c));
    const t2=test(k,fee*2,variant,T);h2.push(...t2.slice(Math.floor(t2.length*0.7)));
    n++;if(sum(t)>0)pos++;
  }
  const w=all.filter(x=>x>0).length;
  console.log(variant,'T='+T,'| набори',n,'позитивни',pos,'| трговии',all.length,'погодоци',(w/all.length*100).toFixed(0)+'%','вкупно',sum(all).toFixed(0)+'R','просек',(sum(all)/all.length).toFixed(3)+'R','| скриено',hid.length,sum(hid).toFixed(0)+'R','2×провизии',sum(h2).toFixed(0)+'R');
}
