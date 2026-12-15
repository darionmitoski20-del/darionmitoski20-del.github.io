// Симнува подолга историја од Binance за истражување (не се користи од ботот).
import { writeFileSync, mkdirSync } from 'node:fs';
const COINS = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'];
const WANT = { '15m': 8000, '1h': 5000, '4h': 3000 };
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const dir = new URL('./data/', import.meta.url); mkdirSync(dir, { recursive: true });
async function page(sym, tf, end) {
  for (const h of HOSTS) {
    try {
      const u = `${h}/api/v3/klines?symbol=${sym}USDT&interval=${tf}&limit=1000` + (end ? `&endTime=${end}` : '');
      const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
      if (r.ok) return await r.json();
    } catch {}
  }
  throw new Error(`no data ${sym} ${tf}`);
}
for (const c of COINS) for (const [tf, want] of Object.entries(WANT)) {
  let all = [], end;
  while (all.length < want) {
    const p = await page(c, tf, end); if (!p.length) break;
    all = p.concat(all); end = p[0][0] - 1; if (p.length < 1000) break;
  }
  all = all.slice(-want).slice(0, -1); // без последната (незатворена) свеќа
  const rows = all.map(k => [k[0], +k[1], +k[2], +k[3], +k[4], Math.round(+k[5])]);
  writeFileSync(new URL(`${c}_${tf}.json`, dir), '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]');
  console.log(c, tf, rows.length);
}
