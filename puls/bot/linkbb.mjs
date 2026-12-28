// Пулс · единаесетти дел: LINK, Боленџер 2σ враќање (4 ч). Силен експеримент со слаб доказ.
// Сигнал: затворање под долната лента (SMA20 − 2σ) → LONG; над горната (SMA20 + 2σ) → SHORT. Влез на отворање следна свеќа.
// Стоп 2×ATR, цел 1,5×ATR (0,75R), најмногу 30 свеќи. Состојба: linkbb-state.json. Тест: research/freq50-results.txt, freq50-check-results.txt.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';

const COINS = ['LINK'];
const FEE = 0.002, MS = 144e5, MAXBARS = 30;
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./linkbb-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#linkbb';
const TAG = '🔗 LINK · Боленџер (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('LINK Боленџер: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p >= 1 ? p.toLocaleString('en-US', {minimumFractionDigits: p >= 100 ? 2 : 4, maximumFractionDigits: p >= 100 ? 2 : 4}) : p.toLocaleString('en-US', {minimumSignificantDigits: 4, maximumSignificantDigits: 4});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
async function load(sym) {
  for (const h of HOSTS) { try { const r = await fetch(`${h}/api/v3/klines?symbol=${sym}USDT&interval=4h&limit=1000`, {signal: AbortSignal.timeout(15000)});
    if (r.ok) return (await r.json()).slice(0, -1).map(x => ({t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5]})); } catch {} }
  return null; }
async function send(text) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return; if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true}); throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); } } }
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };

const sma = (a, n, i) => { let s = 0; for (let x = i - n + 1; x <= i; x++) s += a[x]; return s / n; };
const sdv = (a, n, i, m) => { let s = 0; for (let x = i - n + 1; x <= i; x++) s += (a[x] - m) ** 2; return Math.sqrt(s / n); };

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.rNet > 0).length;
  return `📊 LINK Боленџер досега: ${w} во плус, ${h.length - w} во минус · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

let ok = 0, sent = 0;
for (const coin of COINS) {
  const k = await load(coin); if (!k || k.length < 300) { console.log(`LINK Боленџер ${coin}: нема податоци`); continue; } ok++;
  const A = indicators(k), c = k.map(x => x.c);

  // следење: влез = отворање на свеќата по сигналот (како во тестот)
  for (const o of S.open.filter(x => x.coin === coin)) {
    const i = k.findIndex(b => b.t === o.t); if (i < 0 || i + 1 >= k.length) continue;
    const entry = k[i + 1].o, risk = 2 * o.atr, stop = entry - o.dir * risk, tgt = entry + o.dir * 1.5 * o.atr;
    let res = null, exit = null, at = null;
    for (let j = i + 1; j < k.length; j++) { const b = k[j];
      if (o.dir === 1 ? b.l <= stop : b.h >= stop) { res = 'loss'; exit = stop; at = b.t; break; }
      if (o.dir === 1 ? b.h >= tgt : b.l <= tgt) { res = 'win'; exit = tgt; at = b.t; break; }
      if (j >= i + MAXBARS) { res = 'expired'; exit = b.c; at = b.t; break; } }
    if (!res) { o.entry = entry; o.stop = stop; o.tgt = tgt; continue; }
    const r = o.dir * (exit - entry) / risk, rNet = r - FEE / (risk / entry), pct = o.dir * (exit / entry - 1) * 100, closedAt = Math.min(at + MS, Date.now());
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin, dir: o.dir, entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt}); S.history = S.history.slice(-400);
    const head = `${coin}/USDT · 4 ч · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
      : `⏰ ${head}\nИстече по ${MAXBARS} свеќи. Затворен на $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`;
    await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nВлез беше: $${fmt(entry)}\nЗатворен: ${when(closedAt)}\n\n${totals()}`); sent++;
  }

  for (const i of [k.length - 2, k.length - 1]) {
    const b = k[i], at = b.t + MS, id = `${coin}|${b.t}`;
    if (S.seen[id] || Date.now() - at > 2 * MS + 10 * 6e4 || i < 210) continue;
    S.seen[id] = 1;
    const m = sma(c, 20, i), s = sdv(c, 20, i, m), d = c[i] < m - 2 * s ? 1 : c[i] > m + 2 * s ? -1 : 0;
    if (!d) continue;
    if (S.open.some(o => o.coin === coin)) { console.log(`LINK Боленџер ${coin}: веќе има отворен`); continue; }
    const R = 2 * A.a[i], entry = b.c, stop = entry - d * R, tgt = entry + d * 1.5 * A.a[i], feeR = FEE / (R / entry), long = d === 1;
    await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${coin}/USDT · 4 ч`, `Влез: околу $${fmt(entry)} · вовлези на отворање на следната свеќа (🕒 ${when(at)} њујоршко време)`, `📨 Испратено: ${when(Date.now())}`,
      `Стоп: $${fmt(stop)} (${chg(entry, stop)}) · 2×ATR`, sizeLine(entry, stop), `Цел: $${fmt(tgt)} (${chg(entry, tgt)}) · 1,5×ATR (0,75× ризикот)`,
      `Цел помала од стопот: по тестот ~60% погодок, но една загуба носи −1R, а добивка само +0,75R. Провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу 5 дена`, '',
      `Зошто: цената затвори ${long ? 'под долната' : 'над горната'} Боленџер лента (2σ), односно е растегната ${long ? 'надолу' : 'нагоре'} од просекот и обично се враќа.`,
      '⚠️ Силен експеримент со слаб доказ: тестот на LINK (4 ч, 500 дена, со провизии) 149 трговии, 62% погодок, +8R, скриени +3R. Но истото правило на другите 10 коини губи (вкупно −146R), па LINK е најверојатно случајност од пребарувањето.',
      SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
    S.open.push({coin, dir: d, atr: A.a[i], t: b.t, at: Date.now()}); sent++;
  }
}
const cut = Date.now() - 3 * 864e5; for (const id of Object.keys(S.seen)) if (+id.split('|')[1] < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`LINK Боленџер: проверени ${ok}/${COINS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
