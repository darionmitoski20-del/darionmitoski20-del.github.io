// Пулс · тринаесетти дел: „Моментум над EMA200“ (4 ч) на 10 крипто монети + злато + EUR/USD. Експеримент со слаб доказ.
// Сигнал (затворена 4 ч свеќа): ROC(10) го преминува нулата во насока на EMA200 (цена над EMA200 → LONG, под → SHORT).
// Влез на отворање на следната свеќа. Стоп 2,5×ATR, цел 4× ризикот, најмногу 100 свеќи (од 25.12: стабилно плато во мрежа од 256 комбинации). Состојба: roc200-state.json.
// Тест: 17 пазари, 4 ч, со провизии; скриени 30% и двојни провизии позитивни. Истата идеја ја даваат и RSI50/MACD+EMA200/Ичимоку.
import {sizeLine, partRisk} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';

const MS = 144e5, DAY = 864e5, MAXB = 100;
const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'AVAX', 'DOGE', 'LINK', 'LTC'];
const FX = {'XAU/USD': {file: 'XAUUSD_4h.json', fee: 0.0004}, 'EUR/USD': {file: 'EURUSD_4h.json', fee: 0.0002}};
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const DIR = new URL('../data/forex/', import.meta.url), STATE = new URL('./roc200-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#roc200';
const TAG = '🧭 Моментум над EMA200 (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Моментум EMA200: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p >= 100 ? p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : p >= 10 ? p.toLocaleString('en-US', {minimumFractionDigits: 3, maximumFractionDigits: 3})
  : p >= 1 ? p.toLocaleString('en-US', {minimumFractionDigits: 5, maximumFractionDigits: 5}) : p.toLocaleString('en-US', {minimumSignificantDigits: 4, maximumSignificantDigits: 4});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
async function loadCoin(sym) {
  for (const h of HOSTS) { try { const r = await fetch(`${h}/api/v3/klines?symbol=${sym}USDT&interval=4h&limit=1000`, {signal: AbortSignal.timeout(15000)});
    if (r.ok) return (await r.json()).slice(0, -1).map(x => ({t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4]})); } catch {} }
  return null; }
function loadFx(file) { try { return JSON.parse(readFileSync(new URL(file, DIR), 'utf8')).bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]})); } catch { return null; } }
async function send(text) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return; if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true}); throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); } } }
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };
function atr(k, p = 14) { const a = Array(k.length).fill(null); let s = 0;
  for (let i = 1; i < k.length; i++) { const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c));
    if (i <= p) { s += tr; if (i === p) a[i] = s / p; } else a[i] = (a[i - 1] * (p - 1) + tr) / p; }
  return a; }

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Моментум EMA200 досега: ${w} цел, ${l} стоп, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

const markets = [...COINS.map(c => ({sym: c + '/USDT', fee: 0.002, get: () => loadCoin(c)})), ...Object.entries(FX).map(([sym, v]) => ({sym, fee: v.fee, get: async () => loadFx(v.file)}))];
let ok = 0, sent = 0;
for (const m of markets) {
  const k = await m.get(); if (!k || k.length < 260) { console.log(`Моментум EMA200 ${m.sym}: нема податоци`); continue; } ok++;
  const n = k.length, c = k.map(x => x.c), E = ema(c, 200), A = atr(k), FEE = m.fee;

  for (const o of S.open.filter(x => x.coin === m.sym)) {
    const i = k.findIndex(b => b.t === o.t); if (i < 0 || i + 1 >= n) continue;
    const entry = k[i + 1].o, risk = 2.5 * o.atr, stop = entry - o.dir * risk, tgt = entry + o.dir * 4 * risk;
    let res = null, exit = null, at = null;
    for (let j = i + 1; j < n; j++) { const b = k[j];
      if (o.dir === 1 ? b.l <= stop : b.h >= stop) { res = 'loss'; exit = stop; at = b.t; break; }
      if (o.dir === 1 ? b.h >= tgt : b.l <= tgt) { res = 'win'; exit = tgt; at = b.t; break; }
      if (j >= i + MAXB) { res = 'expired'; exit = b.c; at = b.t; break; } }
    if (!res) { o.entry = entry; o.stop = stop; o.tgt = tgt; continue; }
    const r = o.dir * (exit - entry) / risk, rNet = r - FEE * entry / risk, pct = o.dir * (exit / entry - 1) * 100;
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin: m.sym, dir: o.dir, entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt: Math.min(at + MS, Date.now())});
    S.history = S.history.slice(-400);
    const head = `${m.sym} · 4 ч · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта (4R): ${fmt(exit)} (${sign(pct)}%)` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: ${fmt(exit)} (${sign(pct)}%)`
      : `⏰ ${head}\nИстече по ${MAXB} свеќи. Затворен на ${fmt(exit)} (${sign(pct)}%)`;
    await send(`${TAG}\n${line}\n${sign(r)}R · со провизии ${sign(rNet)}R\nВлез беше: ${fmt(entry)} · сигнал од ${when(o.t + MS)}\n\n${totals()}`); sent++;
  }

  for (const i of [n - 2, n - 1]) {
    const b = k[i], id = `${m.sym}|${b.t}`;
    if (S.seen[id] || i < 210 || Date.now() - (b.t + MS) > 2 * MS + 10 * 6e4) continue;
    S.seen[id] = 1;
    const r0 = c[i] / c[i - 10] - 1, r1 = c[i - 1] / c[i - 11] - 1;
    const d = r0 > 0 && r1 <= 0 && c[i] > E[i] ? 1 : r0 < 0 && r1 >= 0 && c[i] < E[i] ? -1 : 0;
    if (!d) continue;
    if (S.open.some(o => o.coin === m.sym)) { console.log(`Моментум EMA200 ${m.sym}: веќе има отворен`); continue; }
    const R = 2.5 * A[i], entry = b.c, stop = entry - d * R, tgt = entry + d * 4 * R, feeR = FEE * entry / R, long = d === 1;
    await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${m.sym} · 4 ч`,
      `Влез: околу ${fmt(entry)} · вовлези на отворање на следната свеќа (🕒 ${when(b.t + MS)} њујоршко време)`, `📨 Испратено: ${when(Date.now())}`,
      `Стоп: ${fmt(stop)} (${chg(entry, stop)}) · 2,5×ATR`, sizeLine(entry, stop, partRisk('roc200')), `Цел: ${fmt(tgt)} (${chg(entry, tgt)}) · 4× ризикот`,
      `Ризик 0,25% од сметката по сигнал (има многу пазари истовремено) · провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу ${MAXB} свеќи (16 дена)`, '',
      `Зошто: моментумот (10 свеќи) стана ${long ? 'позитивен' : 'негативен'}, а цената е ${long ? 'над' : 'под'} EMA200, односно во насока на долгорочниот тренд.`, '',
      '⚠️ Експеримент: тест на 17 пазари (4 ч, со провизии): ~36% погодоци, просек +0,25R по трговија, 15 од 17 пазари во плус, скриени 30% +167R (двојни провизии +153R), плус во сите години 2024/2025/2026 (2026 е најсилната). Најголем пад −70R, серија до 19 загуби по ред. Истата идеја ја даваат и RSI50, MACD и Ичимоку над EMA200. Крипто пазарите се меѓусебно поврзани, па не се 17 независни докази.',
      SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
    S.open.push({coin: m.sym, dir: d, atr: A[i], t: b.t, at: Date.now()}); sent++;
  }
}
const cut = Date.now() - 4 * DAY; for (const id of Object.keys(S.seen)) if (+id.split('|')[1] < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Моментум EMA200: проверени ${ok}/${markets.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
