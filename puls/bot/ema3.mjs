// Пулс · петти дел: „3 EMA“ — класична TradingView стратегија (препишана од нула), крипто на 4 ч. Експеримент.
// Сигнал: EMA9 ја пресекува EMA21 во насока на EMA55 (затворање над/под EMA55). LONG и SHORT.
// Стоп 2×ATR, цел 3× ризикот, најмногу 60 свеќи (10 дена). Состојба: ema3-state.json.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'ENA'];
const FEE = 0.002, MS = 144e5, MAXBARS = 60;
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./ema3-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#ema3';
const TAG = '🟤 3 EMA · крипто (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('3 EMA: нема Telegram податоци.'); process.exit(0); }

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

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 3 EMA досега: ${w} погодоци, ${l} стопови, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

let ok = 0, sent = 0;
for (const coin of COINS) {
  const k = await load(coin); if (!k || k.length < 300) { console.log(`3 EMA ${coin}: нема податоци`); continue; } ok++;
  const A = indicators(k), c = k.map(x => x.c), f = ema(c, 9), sl = ema(c, 21), tr = ema(c, 55);

  for (const o of S.open.filter(x => x.coin === coin)) {
    let res = null, exit = null, at = o.last;
    for (const b of k) { if (b.t <= o.last) continue; o.bars++; at = b.t;
      if (o.dir === 1 ? b.l <= o.stop : b.h >= o.stop) { res = 'loss'; exit = o.stop; break; }
      if (o.dir === 1 ? b.h >= o.tgt : b.l <= o.tgt) { res = 'win'; exit = o.tgt; break; }
      if (o.bars >= MAXBARS) { res = 'expired'; exit = b.c; break; } }
    o.last = at; if (!res) continue;
    const risk = Math.abs(o.entry - o.stop), r = o.dir * (exit - o.entry) / risk, rNet = r - FEE / (risk / o.entry), pct = o.dir * (exit / o.entry - 1) * 100, closedAt = Math.min(at + MS, Date.now());
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt}); S.history = S.history.slice(-400);
    const head = `${coin}/USDT · 4 ч · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
      : `⏰ ${head}\nИстече по ${MAXBARS} свеќи. Затворен на $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`;
    await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nВлез: $${fmt(o.entry)} · ${when(o.at)}\nЗатворен: ${when(closedAt)}\n\n${totals()}`); sent++;
  }

  for (const i of [k.length - 2, k.length - 1]) {
    const b = k[i], at = b.t + MS, id = `${coin}|${b.t}`;
    if (S.seen[id] || Date.now() - at > 2 * MS + 10 * 6e4 || i < 210) continue;
    S.seen[id] = 1;
    const d = f[i - 1] <= sl[i - 1] && f[i] > sl[i] && c[i] > tr[i] ? 1 : f[i - 1] >= sl[i - 1] && f[i] < sl[i] && c[i] < tr[i] ? -1 : 0;
    if (!d) continue;
    if (S.open.some(o => o.coin === coin)) { console.log(`3 EMA ${coin}: веќе има отворен`); continue; }
    const R = 2 * A.a[i], entry = b.c, stop = entry - d * R, tgt = entry + d * 3 * R, feeR = FEE / (R / entry), long = d === 1;
    await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${coin}/USDT · 4 ч`, `Влез: $${fmt(entry)} · 🕒 ${when(at)} (њујоршко време)`, `📨 Испратено: ${when(Date.now())}`,
      `Стоп: $${fmt(stop)} (${chg(entry, stop)}) · 2×ATR`, sizeLine(entry, stop), `Цел: $${fmt(tgt)} (${chg(entry, tgt)}) · 3× ризикот`,
      `Ризик / добивка 1 : 3 · провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу 10 дена`, '',
      `Зошто: EMA9 го пресече EMA21 ${long ? 'нагоре' : 'надолу'}, а цената е ${long ? 'над' : 'под'} EMA55 ($${fmt(tr[i])}).`, `Не важи ако цената стигне до стопот $${fmt(stop)}.`, '',
      '⚠️ Слаб експеримент: во тестот (11 коини, 500 дена, со провизии) вкупно само +8R со пад до −74R. LONG −60R, SHORT +68R: добивката доаѓа од падот на пазарот, не од сигурно правило. Може да даде повеќе сигнали во иста насока истовремено.',
      SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
    S.open.push({coin, dir: d, entry, stop, tgt, rr: 3, t: b.t, at, last: b.t, bars: 0}); sent++;
  }
}
const cut = Date.now() - 3 * 864e5; for (const id of Object.keys(S.seen)) if (+id.split('|')[1] < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`3 EMA: проверени ${ok}/${COINS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
