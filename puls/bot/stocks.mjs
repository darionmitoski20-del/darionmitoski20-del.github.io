// Пулс · цени на акции од Twelve Data
// Ботот ги симнува и ги снима во puls/data/stocks/, а страницата ги чита од таму
// (така API клучот останува скриен во GitHub Secrets).
// Бесплатен план: 8 повици во минута, 800 дневно.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';

export const STOCKS = ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'SPY'];
const IV = {'15m': ['15min', 9e5], '1h': ['1h', 36e5], '4h': ['4h', 144e5], '1d': ['1day', 864e5]};
// колку стари смеат да бидат податоците пред да се симнат пак
const STALE = {'15m': 10 * 6e4, '1h': 45 * 6e4, '4h': 120 * 6e4, '1d': 6 * 36e5};
const DIR = new URL('../data/stocks/', import.meta.url);
const file = (s, tf) => new URL(`${s}_${tf}.json`, DIR);

function ny(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false})
    .formatToParts(d).map(x => [x.type, x.value]));
  return {wd: p.weekday, min: (+p.hour % 24) * 60 + +p.minute, date: `${p.year}-${p.month}-${p.day}`};
}
// берзата: понеделник–петок 9:30–16:00 по њујоршко време (+15 мин за последната свеќа)
export function marketOpen(d = new Date()) {
  const n = ny(d);
  return !['Sat', 'Sun'].includes(n.wd) && n.min >= 570 && n.min <= 975;
}

function read(s, tf) { try { return JSON.parse(readFileSync(file(s, tf), 'utf8')); } catch { return null; } }
export function loadStock(s, tf) {
  const f = read(s, tf);
  return f ? f.bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5]})) : null;
}

let used = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function fetchTD(s, tf, key) {
  if (used && used % 8 === 0) { console.log('Twelve Data: чекам 61 секунда (лимит 8 повици во минута)…'); await sleep(61000); }
  used++;
  const [iv, ms] = IV[tf];
  const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${s}&interval=${iv}&outputsize=1000&timezone=UTC&order=asc&apikey=${key}`,
    {signal: AbortSignal.timeout(20000)});
  const j = await r.json();
  if (j.status !== 'ok' || !Array.isArray(j.values)) throw new Error(`${s} ${tf}: ${j.message || r.status}`);
  const now = Date.now(), n = ny();
  let bars = j.values.map(v => [
    Date.parse(v.datetime.length === 10 ? v.datetime + 'T00:00:00Z' : v.datetime.replace(' ', 'T') + 'Z'),
    +v.open, +v.high, +v.low, +v.close, +(v.volume || 0)]);
  // последната свеќа може уште да не е затворена: ја отфрламе
  if (tf === '1d') { const last = bars.at(-1); if (last && new Date(last[0]).toISOString().slice(0, 10) === n.date && marketOpen()) bars.pop(); }
  else bars = bars.filter(b => b[0] + ms <= now);
  return bars;
}

export async function refreshStocks(key) {
  mkdirSync(DIR, {recursive: true});
  const now = Date.now(), open = marketOpen();
  let n = 0;
  for (const s of STOCKS) for (const tf of Object.keys(IV)) {
    const f = read(s, tf);
    const stale = !f || now - f.fetched >= STALE[tf];
    // во текот на ноќта и викендот: само ако последниот пат симнавме додека берзата работеше
    const need = stale && (tf === '1d' || open || !f || marketOpen(new Date(f.fetched)));
    if (!need) continue;
    try {
      const bars = await fetchTD(s, tf, key);
      writeFileSync(file(s, tf), `{"sym":"${s}","tf":"${tf}","fetched":${now},"bars":[\n` + bars.map(b => JSON.stringify(b)).join(',\n') + '\n]}\n');
      n++;
    } catch (e) { console.log('Twelve Data грешка:', e.message); }
  }
  console.log(`Twelve Data: освежени ${n} фајлови, ${used} повици. Берзата е ${open ? 'отворена' : 'затворена'}.`);
}
