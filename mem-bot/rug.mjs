// Rug Check: проверка на токенот пред купување, преку јавниот API на rugcheck.xyz.
// Ако податоците ги нема, токенот НЕ се купува.
export const MIN_LP=90,MAX_ONE=10,MAX_TOP10=30; // проценти
// R: извештај од /v1/tokens/{mint}/report, pair: пулот од DexScreener. Враќа "" ако е во ред, инаку причина.
export function judge(R,pair){
 if(!R||!Array.isArray(R.topHolders)||!R.topHolders.length||!Array.isArray(R.markets)||!R.markets.length||!R.token)return"нема доволно податоци";
 if(R.rugged)return"означен како rug";
 if(R.token.mintAuthority||R.mintAuthority)return"може да се создаваат нови токени";
 if(R.token.freezeAuthority||R.freezeAuthority)return"може да се замрзнат паричници";
 if(Number(R.transferFee?.pct)>0)return"данок на секој пренос";
 const M=R.markets.find(m=>m.pubkey===pair);
 if(!M)return"пулот не е во извештајот";
 const lp=Number(M.lp?.lpLockedPct);
 if(!(lp>=MIN_LP))return"ликвидноста не е заклучена";
 // самиот пул и заклучените сметки не се сопственици
 const skip=new Set(R.markets.flatMap(m=>[m.pubkey,m.liquidityA,m.liquidityAAccount?.owner,m.liquidityB,m.liquidityBAccount?.owner]).filter(x=>typeof x==="string"));
 for(const[a,k]of Object.entries(R.knownAccounts||{}))if(/AMM|LOCKER/i.test(k?.type||""))skip.add(a);
 const H=R.topHolders.filter(h=>!skip.has(h.address)&&!skip.has(h.owner)).map(h=>Number(h.pct)).sort((a,b)=>b-a);
 if(H.some(x=>!Number.isFinite(x)))return"нема доволно податоци";
 if(H[0]>MAX_ONE)return`еден паричник држи ${H[0].toFixed(0)}%`;
 const t=H.slice(0,10).reduce((s,x)=>s+x,0);
 if(t>MAX_TOP10)return`10 паричници држат ${t.toFixed(0)}%`;
 const d=(R.risks||[]).find(r=>r.level==="danger");
 return d?"опасност: "+String(d.name).slice(0,60):""}
const memo=new Map();
export async function rug(t){
 const c=memo.get(t.a);if(c&&Date.now()-c.at<6e5)return c.why;
 let why;
 try{const r=await fetch("https://api.rugcheck.xyz/v1/tokens/"+t.a+"/report",{signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error("HTTP "+r.status);why=judge(await r.json(),t.pair)}
 catch(e){return"RugCheck не одговори ("+String(e?.message||e).slice(0,40)+")"} // не се памети, ќе проба пак
 memo.set(t.a,{at:Date.now(),why});return why}
