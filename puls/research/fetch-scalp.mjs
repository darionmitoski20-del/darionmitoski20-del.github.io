// Симнува подолга историја на 5м и 15м свеќи за злато и EUR/USD од Twelve Data (само за истражување на скалпинг; ботот не го користи).
// Бесплатен план: 8 повици во минута. Клучот е само во GitHub Secrets и никогаш не се печати.
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const KEY = process.env.TWELVEDATA_KEY;
if (!KEY) { console.log('Нема TWELVEDATA_KEY.'); process.exit(1); }
const JOBS = [ // [симбол, интервал, ms, страници од по 5000 свеќи]
  ['XAU/USD', '15min', 9e5, 10], ['EUR/USD', '15min', 9e5, 10], ['XAU/USD', '5min', 3e5, 6], ['GBP/USD', '15min', 9e5, 6],
];
const dir = new URL('./data/scalp/', import.meta.url); mkdirSync(dir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmt = t => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
let calls = 0;
async function page(sym, iv, end) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (calls) await sleep(8000); calls++;
    const u = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=${iv}&outputsize=5000&timezone=UTC&order=desc${end ? '&end_date=' + encodeURIComponent(end) : ''}&apikey=${KEY}`;
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(40000) });
      const j = await r.json();
      if (j.status === 'ok' && Array.isArray(j.values)) return j.values;
      console.log(`${sym} ${iv}: ${j.message || r.status}`.slice(0, 200));
      if (/minute|credits|limit/i.test(j.message || '')) { await sleep(61000); continue; }
      return [];
    } catch (e) { console.log(`${sym} ${iv}: грешка ${e.message}`); await sleep(5000); }
  }
  return [];
}
for (const [sym, iv, ms, pages] of JOBS) {
  const map = new Map(); let end = null;
  for (let p = 0; p < pages; p++) {
    const vals = await page(sym, iv, end);
    if (!vals.length) break;
    let added = 0;
    for (const v of vals) { const t = Date.parse(v.datetime.replace(' ', 'T') + 'Z'); if (!map.has(t)) { map.set(t, [t, +v.open, +v.high, +v.low, +v.close]); added++; } }
    const oldest = Math.min(...map.keys());
    console.log(`${sym} ${iv} страница ${p + 1}: +${added}, најстара ${fmt(oldest)}`);
    if (!added) break;
    end = fmt(oldest - 1000);
  }
  const now = Date.now(), rows = [...map.values()].filter(b => b[0] + ms <= now).sort((a, b) => a[0] - b[0]);
  if (!rows.length) { console.log(`${sym} ${iv}: нема податоци`); continue; }
  writeFileSync(new URL(`${sym.replace('/', '')}_${iv.replace('min', 'm')}.json.gz`, dir), gzipSync(JSON.stringify(rows)));
  console.log(`${sym} ${iv}: ${rows.length} свеќи, ${fmt(rows[0][0])} → ${fmt(rows.at(-1)[0])}`);
}
