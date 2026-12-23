// Симнува историја за форекс парови од Twelve Data (само за истражување; ботот не го користи).
// Бесплатен план: 8 повици во минута. Клучот е само во GitHub Secrets и никогаш не се печати.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
const KEY = process.env.TWELVEDATA_KEY;
if (!KEY) { console.log('Нема TWELVEDATA_KEY.'); process.exit(1); }
const PAIRS = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD', 'EUR/JPY', 'GBP/JPY', 'EUR/GBP', 'EUR/CHF', 'AUD/JPY', 'EUR/AUD', 'GBP/CHF', 'CAD/JPY', 'XAU/USD'];
const IV = { '15m': ['15min', 9e5], '1h': ['1h', 36e5], '4h': ['4h', 144e5], '1d': ['1day', 864e5] };
const dir = new URL('./data/forex/', import.meta.url); mkdirSync(dir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let used = 0;
for (const p of PAIRS) for (const [tf, [iv, ms]] of Object.entries(IV)) {
  if (existsSync(new URL(`${p.replace('/', '')}_${tf}.json`, dir))) continue; // веќе го имаме
  if (used && used % 8 === 0) { console.log('чекам 61 секунда (лимит 8 повици/мин)'); await sleep(61000); }
  used++;
  try {
    const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(p)}&interval=${iv}&outputsize=5000&timezone=UTC&order=asc&apikey=${KEY}`, { signal: AbortSignal.timeout(30000) });
    const j = await r.json();
    if (j.status !== 'ok' || !Array.isArray(j.values)) { console.log(`${p} ${tf}: ${j.message || r.status}`); continue; }
    const now = Date.now();
    const rows = j.values.map(v => [Date.parse(v.datetime.length === 10 ? v.datetime + 'T00:00:00Z' : v.datetime.replace(' ', 'T') + 'Z'), +v.open, +v.high, +v.low, +v.close, 0]).filter(b => b[0] + ms <= now);
    writeFileSync(new URL(`${p.replace('/', '')}_${tf}.json`, dir), '[\n' + rows.map(x => JSON.stringify(x)).join(',\n') + '\n]');
    console.log(`${p} ${tf}: ${rows.length} свеќи, ${new Date(rows[0][0]).toISOString().slice(0, 10)} → ${new Date(rows.at(-1)[0]).toISOString().slice(0, 10)}`);
  } catch (e) { console.log(`${p} ${tf}: грешка ${e.message}`); }
}
