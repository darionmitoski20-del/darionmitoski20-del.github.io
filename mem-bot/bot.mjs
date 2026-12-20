// Мем-бот: проба со виртуелни пари. Нема паричник и не праќа налози.
import fs from "node:fs";
const START=120,COST=.015,API="https://api.dexscreener.com",FILE=process.env.STATE_FILE||"state.json";
const CHECKS=Number(process.env.CHECKS||4),GAP=Number(process.env.GAP_MS||60000);
const now=()=>Date.now(),num=x=>{const n=Number(x);return Number.isFinite(n)?n:0};
const book=()=>({cash:START,open:[],done:[],eq:[],peak:START,dd:0,cool:{}});
const S=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,"utf8")):{bot:book(),rnd:book(),funnel:null};
let addrs=S.addrs||[],lastFind=0;
async function get(p){const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
 try{const r=await fetch(API+p,{signal:c.signal});if(!r.ok)throw Error("HTTP "+r.status);return await r.json()}finally{clearTimeout(t)}}
function norm(p){return{a:p.baseToken?.address,s:p.baseToken?.symbol||"?",pair:p.pairAddress,px:num(p.priceUsd),liq:num(p.liquidity?.usd),cap:num(p.marketCap||p.fdv),
 v1:num(p.volume?.h1),m5:num(p.priceChange?.m5),h1:num(p.priceChange?.h1),b5:num(p.txns?.m5?.buys),s5:num(p.txns?.m5?.sells),s1:num(p.txns?.h1?.sells),born:num(p.pairCreatedAt)}}
async function liveMarket(){
 if(Date.now()-lastFind>60000||!addrs.length){
  const r=await Promise.allSettled(["/token-profiles/latest/v1","/token-boosts/latest/v1","/token-boosts/top/v1"].map(get));
  const ok=r.filter(x=>x.status==="fulfilled"&&Array.isArray(x.value));
  if(!ok.length)throw r[0].reason||Error("нема податоци");
  const f=ok.flatMap(x=>x.value).filter(x=>x?.chainId==="solana"&&x.tokenAddress).map(x=>x.tokenAddress);
  addrs=[...new Set([...f,...addrs])].slice(0,120);lastFind=Date.now()}
 const held=[...S.bot.open,...S.rnd.open].map(p=>p.a),all=[...new Set([...held,...addrs])],chunks=[];
 for(let i=0;i<all.length;i+=30)chunks.push(all.slice(i,i+30));
 const res=await Promise.all(chunks.map(c=>get("/tokens/v1/solana/"+c.join(","))));
 const m=new Map(),heldPair={};[...S.bot.open,...S.rnd.open].forEach(p=>heldPair[p.a]=p.pair);
 for(const raw of res.flat()){const t=norm(raw);if(!t.a||!(t.px>0))continue;const o=m.get(t.a),h=heldPair[t.a];
  if(!o||(h?t.pair===h||(o.pair!==h&&t.liq>o.liq):t.liq>o.liq))m.set(t.a,t)}
 if(!m.size)throw Error("празен одговор");return m}

// ---- правила
const safe=t=>t.liq>=25000&&t.cap>0&&t.liq/t.cap>=.03&&t.v1>=20000&&t.s1>=20&&t.born>0&&now()-t.born>=18e5;
const signal=t=>t.h1<=-8&&t.m5>=1.5&&t.m5<=15&&t.b5>t.s5;
const cost=(size,liq)=>Math.min(.5,COST+(liq>0?2*size/liq:.5));
const value=(b)=>b.cash+b.open.reduce((s,p)=>s+p.q*p.last*(1-cost(p.q*p.last,p.liqNow)),0);
const can=(b,t)=>b.open.length<4&&!b.open.some(p=>p.a===t.a)&&!(b.cool[t.a]>now());
function buy(b,t){const size=Math.min(b.cash,value(b)*.1);if(size<1)return false;b.cash-=size;
 b.open.push({a:t.a,s:t.s,pair:t.pair,size,q:size*(1-cost(size,t.liq))/t.px,inp:t.px,last:t.px,top:t.px,liq0:t.liq,liqNow:t.liq,t0:now(),miss:0});return true}
function sell(b,p,why,px){const gross=p.q*px,out=px>0?gross*(1-cost(gross,p.liqNow)):0;b.cash+=out;b.open=b.open.filter(x=>x!==p);
 b.cool[p.a]=now()+36e5;b.done.push({s:p.s,a:p.a,t0:p.t0,t1:now(),size:p.size,pnl:out-p.size,inp:p.inp,out:px,why})}
function manage(b,m){for(const p of [...b.open]){const t=m.get(p.a);if(!t){p.miss++;p.gone??=now();if(p.miss>=5&&now()-p.gone>=18e5)sell(b,p,"цената исчезна",0);continue}
  p.miss=0;delete p.gone;p.last=t.px;p.liqNow=t.liq;p.top=Math.max(p.top,t.px);const r=t.px/p.inp-1;
  if(t.liq<p.liq0*.6)sell(b,p,"падна ликвидноста",t.px);else if(r<=-.08)sell(b,p,"stop-loss",t.px);
  else if(p.top/p.inp>=1.1&&t.px<=p.top*.92)sell(b,p,"заштита на профит",t.px);else if(now()-p.t0>=72e5)sell(b,p,"истече време",t.px)}}
function mark(b){const v=value(b);b.peak=Math.max(b.peak,v);b.dd=Math.max(b.dd,1-v/b.peak);b.eq.push([now(),+v.toFixed(3)]);
 if(b.eq.length>1500)b.eq=b.eq.filter((_,i)=>i%2===0||i===b.eq.length-1)}
function trade(m){manage(S.bot,m);manage(S.rnd,m);const all=[...m.values()],ok=all.filter(safe),sig=ok.filter(signal).sort((x,y)=>y.v1/y.liq-x.v1/x.liq);let n=0;
 for(const t of sig)if(can(S.bot,t)&&buy(S.bot,t)){n++;const pool=ok.filter(x=>can(S.rnd,x));if(pool.length)buy(S.rnd,pool[Math.floor(Math.random()*pool.length)])}
 S.funnel=[all.length,ok.length,sig.length,n];mark(S.bot);mark(S.rnd)}


let ok=0,error="";
for(let i=0;i<CHECKS;i++){
 if(i)await new Promise(r=>setTimeout(r,GAP));
 try{trade(await liveMarket());ok++;console.log("проверка",i+1,S.funnel,value(S.bot).toFixed(2),value(S.rnd).toFixed(2))}
 catch(e){error=String(e?.message||e);console.log("грешка",error)}}
for(const b of[S.bot,S.rnd])for(const a in b.cool)if(b.cool[a]<now())delete b.cool[a];
S.addrs=addrs;S.status={at:now(),ok:ok>0,error:ok?"":error};if(ok)S.lastOk=now();
fs.writeFileSync(FILE,JSON.stringify(S));
