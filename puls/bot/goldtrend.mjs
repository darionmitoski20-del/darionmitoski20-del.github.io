// Пулс · десетти дел: „Пулс-тренд“ на злато (XAU/USD), 4 ч. Експеримент.
// Сигнал (на затворена 4 ч свеќа): ADX ≥ 20, цена над/под EMA200, EMA20 над/под EMA50, MACD хистограмот го менува знакот, RSI > 50 / < 50.
// Стоп 2×ATR, цел 3× ризикот, најмногу 60 свеќи. Податоците ги освежува sar.mjs (истиот фајл XAUUSD_4h.json).
// Состојба: goldtrend-state.json. Тест: research/gold-results.txt.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';

const SYM = 'XAU/USD', FEE = 0.0004, H4 = 144e5, DAY = 864e5;
const DIR = new URL('../data/forex/', import.meta.url), FILE = new URL('XAUUSD_4h.json', DIR), STATE = new URL('./goldtrend-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#goldtrend';
const TAG = '🟠 ЗЛАТО · Пулс-тренд (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Злато Пулс-тренд: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
async function send(text) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return; if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true}); throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); } } }

const readF = () => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return null; } };
const MAXB = 60;

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Злато Пулс-тренд досега: ${w} цел, ${l} стоп, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + x.rNet, 0))}R со провизии`; };

const f = readF();
if (!f || f.bars.length < 250) { console.log('Злато Пулс-тренд: нема доволно податоци'); process.exit(0); }
const k = f.bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: 0})), n = k.length, A = indicators(k);
let sent = 0;

// 1) отворени: влез = отворање на следната свеќа од сигналот
for (const o of [...S.open]) {
  const i = k.findIndex(b => b.t === o.t); if (i < 0 || i + 1 >= n) continue;
  const entry = k[i + 1].o, risk = 2 * o.atr, stop = entry - o.dir * risk, tgt = entry + o.dir * 3 * risk;
  let res = null, exit = null, at = null;
  for (let j = i + 1; j < n; j++) { const b = k[j];
    if (o.dir === 1 ? b.l <= stop : b.h >= stop) { res = 'loss'; exit = o.dir === 1 ? Math.min(stop, b.o) : Math.max(stop, b.o); at = b.t; break; }
    if (o.dir === 1 ? b.h >= tgt : b.l <= tgt) { res = 'win'; exit = tgt; at = b.t; break; }
    if (j >= i + MAXB) { res = 'expired'; exit = b.c; at = b.t; break; } }
  if (!res) { o.entry = entry; o.stop = stop; o.tgt = tgt; continue; }
  const r = o.dir * (exit - entry) / risk, rNet = r - FEE * entry / risk, pct = o.dir * (exit / entry - 1) * 100;
  S.open = S.open.filter(x => x !== o);
  S.history.push({coin: SYM, dir: o.dir, entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt: Math.min(at + H4, Date.now())});
  S.history = S.history.slice(-400);
  const head = `${SYM} · 4 ч · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
  const line = res === 'win' ? `🎯 ${head}\nСтигна целта (3R): ${fmt(exit)} (${sign(pct)}%)`
    : res === 'loss' ? `🛑 ${head}\nГо фати стопот: ${fmt(exit)} (${sign(pct)}%)`
    : `⏰ ${head}\nИстече по ${MAXB} свеќи. Затворен на ${fmt(exit)} (${sign(pct)}%)`;
  await send(`${TAG}\n${line}\n${sign(r)}R · со провизии ${sign(rNet)}R\nВлез беше: ${fmt(entry)} · сигнал од ${when(o.t + H4)}\n\n${totals()}`); sent++;
}

// 2) нов сигнал на последните затворени свеќи
for (const i of [n - 2, n - 1]) {
  const b = k[i], id = String(b.t);
  if (S.seen[id] || i < 210 || Date.now() - (b.t + H4) > 2 * H4) continue;
  S.seen[id] = 1;
  const up = A.adx[i] >= 20 && b.c > A.e200[i] && A.e20[i] > A.e50[i] && A.hist[i] > 0 && A.hist[i - 1] <= 0 && A.r[i] > 50;
  const dn = A.adx[i] >= 20 && b.c < A.e200[i] && A.e20[i] < A.e50[i] && A.hist[i] < 0 && A.hist[i - 1] >= 0 && A.r[i] < 50;
  if (!up && !dn) continue;
  const d = up ? 1 : -1, entry = b.c, R = 2 * A.a[i], stop = entry - d * R, tgt = entry + d * 3 * R, feeR = FEE * entry / R, long = d === 1;
  if (S.open.length) { console.log('Злато Пулс-тренд: веќе има отворен'); continue; }
  await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${SYM} · 4 ч`,
    `Влез: околу ${fmt(entry)} (затворање на 4 ч свеќата) · вовлези на отворање на следната`, `📨 Испратено: ${when(Date.now())}`,
    `Стоп: ${fmt(stop)} (${chg(entry, stop)}) · 2×ATR`, sizeLine(entry, stop), `Цел: ${fmt(tgt)} (${chg(entry, tgt)}) · 3× ризикот`,
    `Ризик 1% од сметката · провизијата (spread) изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу ${MAXB} свеќи (10 дена)`, '',
    `Зошто: ${long ? 'цената е над EMA200, EMA20 е над EMA50, MACD хистограмот стана позитивен, RSI е над 50 и трендот е силен (ADX ' + A.adx[i].toFixed(0) + ')' : 'цената е под EMA200, EMA20 е под EMA50, MACD хистограмот стана негативен, RSI е под 50 и трендот е силен (ADX ' + A.adx[i].toFixed(0) + ')'}.`, '',
    '⚠️ Експеримент: во тестот на злато 4 ч (2,7 години, со провизии) +30R на 52 трејдови, 40% погодок, LONG +14R и SHORT +16R, најголем пад −6R, скриени 30%: +15R (со двојни провизии +15R). Малку трејдови, а златото во тој период силно растеше. Со SAR-делот е иста облог на злато.',
    SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
  S.open.push({coin: SYM, dir: d, atr: A.a[i], t: b.t, at: Date.now()}); sent++;
}
const cut = Date.now() - 10 * DAY; for (const id of Object.keys(S.seen)) if (+id < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Злато Пулс-тренд: ${n} свеќи, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
