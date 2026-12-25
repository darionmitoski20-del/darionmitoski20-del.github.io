import fs from 'fs';
const R='/home/claude/darionmitoski20-del.github.io/puls/research/data/forex/';
const load=p=>{const d=JSON.parse(fs.readFileSync(R+p));return Array.isArray(d)?d:d.bars};
const PIP=0.0001,SL=15*PIP,TP=45*PIP,COST=1*PIP; // 1 pip round-trip cost
const ema=(c,p)=>{const k=2/(p+1),o=[c[0]];for(let i=1;i<c.length;i++)o.push(c[i]*k+o[i-1]*(1-k));return o};
function sim(k,sig){ // sig: array of {i,dir} entry at open of i+1
  const out=[];let busy=-1;
  for(const {i,dir} of sig){ if(i<=busy||i+2>=k.length)continue;
    const e=k[i+1][1],s=e-dir*SL,t=e+dir*TP;let r=null,j=i+1;
    for(;j<Math.min(k.length,i+1+200);j++){
      const hs=dir===1?k[j][3]<=s:k[j][2]>=s,ht=dir===1?k[j][2]>=t:k[j][3]<=t;
      if(hs){r=-1;break}if(ht){r=3;break}}
    if(r==null){j=Math.min(j,k.length-1);r=dir*(k[j][4]-e)/SL}
    r-=COST/SL;out.push(r);busy=j}
  return out}
const rules={
 'случаен (по тренд EMA50)':(k)=>{const c=k.map(x=>x[4]),e=ema(c,50),s=[];for(let i=60;i<k.length;i+=15)s.push({i,dir:e[i]>e[i-5]?1:-1});return s},
 'повлекување кон EMA20 во тренд':(k)=>{const c=k.map(x=>x[4]),a=ema(c,20),b=ema(c,50),s=[];for(let i=60;i<k.length;i++){if(a[i]>b[i]&&k[i][3]<=a[i]&&c[i]>a[i])s.push({i,dir:1});if(a[i]<b[i]&&k[i][2]>=a[i]&&c[i]<a[i])s.push({i,dir:-1})}return s},
 'пробив на 20 свеќи + тренд':(k)=>{const c=k.map(x=>x[4]),b=ema(c,100),s=[];for(let i=100;i<k.length;i++){let h=-1e9,l=1e9;for(let j=i-20;j<i;j++){h=Math.max(h,k[j][2]);l=Math.min(l,k[j][3])}if(c[i]>h&&c[i]>b[i])s.push({i,dir:1});if(c[i]<l&&c[i]<b[i])s.push({i,dir:-1})}return s},
 'RSI14 враќање (<30/>70)':(k)=>{const c=k.map(x=>x[4]),s=[];let ag=0,al=0;for(let i=1;i<c.length;i++){const d=c[i]-c[i-1];const g=Math.max(d,0),l=Math.max(-d,0);if(i<=14){ag+=g/14;al+=l/14}else{ag=(ag*13+g)/14;al=(al*13+l)/14}if(i>=14){const rsi=100-100/(1+ag/(al||1e-9));if(rsi<30)s.push({i,dir:1});if(rsi>70)s.push({i,dir:-1})}}return s},
};
const pairs=['EURUSD','GBPUSD','AUDUSD','NZDUSD','USDCAD','USDCHF'];
for(const tf of ['15m','1h']){
  console.log('=== '+tf+' · стоп 15 пипса, цел 45 пипса · трошок 1 пипс');
  for(const [name,fn] of Object.entries(rules)){
    let all=[],hid=[],pos=0,n=0;
    for(const p of pairs){let k;try{k=load(p+'_'+tf+'.json')}catch(e){continue}
      const t=sim(k,fn(k));if(t.length<10)continue;n++;all.push(...t);hid.push(...t.slice(Math.floor(t.length*0.7)));if(t.reduce((a,b)=>a+b,0)>0)pos++}
    const w=x=>x.length?(x.filter(v=>v>0).length/x.length*100).toFixed(0)+'%':'-';
    const s=x=>x.reduce((a,b)=>a+b,0).toFixed(0);
    console.log(name.padEnd(34),'парови+',pos+'/'+n,'трговии',String(all.length).padStart(4),'погодоци',w(all),'вкупно',s(all)+'R','| скриено',hid.length,'тр.',w(hid),s(hid)+'R');
  }
}
