// Мем-бот: проба со виртуелни пари. Нема паричник и не праќа налози.
import fs from "node:fs";
import{execFileSync}from"node:child_process";
import{rug}from"./rug.mjs";
const START=120,COST=.015,API="https://api.dexscreener.com",FILE=process.env.STATE_FILE||"state.json";
// Една сесија: 45 мин бара сигнали, па ги следи отворените позиции додека не се затворат (најмногу уште ~2 часа).
const VERSION=2,ENTRY=Number(process.env.ENTRY_MS||27e5),MAX=Number(process.env.MAX_MS||102e5),GAP=60000,GAP_OPEN=30000,GOAL=100;
const now=()=>Date.now(),num=x=>{const n=Number(x);return Number.isFinite(n)?n:0};
const book=()=>({cash:START,open:[],done:[],eq:[],peak:START,dd:0,cool:{}});
const old=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,"utf8")):null;
const S=old?.v===VERSION?old:{v:VERSION,start:Date.now(),bot:book(),rnd:book(),funnel:null,rej:[],rugs:[0,0],addrs:old?.addrs}; // проба 1 е во proba-1.json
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
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
async function trade(m,entries){manage(S.bot,m);manage(S.rnd,m);
 const all=[...m.values()],ok=all.filter(safe),sig=ok.filter(signal).sort((x,y)=>y.v1/y.liq-x.v1/x.liq);let pass=0,n=0;
 if(entries)for(const t of sig){if(!can(S.bot,t))continue;
  const why=await rug(t);S.rugs[why?1:0]++;
  if(why){S.bot.cool[t.a]=now()+6e5;S.rej.push({s:t.s,a:t.a,t:now(),why});S.rej=S.rej.slice(-60);continue}
  pass++;if(!buy(S.bot,t))continue;n++;
  // случајниот бот купува во истиот момент токен што ги поминал истите проверки
  for(const x of[...shuffle(ok.filter(x=>x!==t&&can(S.rnd,x))).slice(0,8),t])if(can(S.rnd,x)&&(x===t||!await rug(x))){buy(S.rnd,x);break}}
 S.funnel=[all.length,ok.length,sig.length,pass,n];mark(S.bot);mark(S.rnd)}

const t00=Date.now(),held=()=>S.bot.open.length+S.rnd.open.length,finished=()=>S.bot.done.length>=GOAL;
let ok=0,error="",saved=0;
function save(){for(const b of[S.bot,S.rnd])for(const a in b.cool)if(b.cool[a]<now())delete b.cool[a];
 S.addrs=addrs;S.finished=finished();S.status={at:now(),ok:!error,error};
 fs.writeFileSync(FILE,JSON.stringify(S));saved=Date.now();
 if(process.env.SAVE)try{execFileSync("bash",[process.env.SAVE],{stdio:"inherit"})}catch(e){console.log("снимањето не успа, ќе проба пак");return false}
 return true}
while(true){
 const el=Date.now()-t00,entries=el<ENTRY&&!finished();
 if(el>MAX||(!entries&&!held()))break;
 const before=S.bot.done.length+S.rnd.done.length+held()*1000;
 try{await trade(await liveMarket(),entries);ok++;error="";S.lastOk=now();console.log(new Date().toISOString().slice(11,19),S.funnel.join(" > "),value(S.bot).toFixed(2),value(S.rnd).toFixed(2),"отворени",held())}
 catch(e){error=String(e?.message||e);console.log("грешка",error)}
 if(Date.now()-saved>3e5||S.bot.done.length+S.rnd.done.length+held()*1000!==before)save();
 await new Promise(r=>setTimeout(r,held()?GAP_OPEN:GAP))}
for(const r of S.rej.slice(-15))console.log("одбиен",r.s,r.why);
if(!save()&&!save())process.exitCode=1;
