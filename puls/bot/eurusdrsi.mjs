// Пулс · дванаесетти дел: EUR/USD, RSI враќање (4 ч). Експеримент.
// Сигнал (на затворена 4 ч свеќа): RSI(14) < 25 → LONG, RSI(14) > 75 → SHORT. Влез на отворање на следната свеќа.
// Стоп 1,5×ATR, цел 1,5×ATR (1R), најмногу 60 свеќи. Состојба: eurusdrsi-state.json. Тест: research/eurusd-results.txt.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {indicators} from './logic.mjs';

const SYM = 'EUR/USD', FEE = 0.0002, H4 = 144e5, DAY = 864e5;
const DIR = new URL('../data/forex/', import.meta.url), FILE = new URL('EURUSD_4h.json', DIR), STATE = new URL('./eurusdrsi-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#eurusdrsi';
const TAG = '💶 EUR/USD · RSI враќање (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: KEY} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('EUR/USD RSI: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p.toFixed(5);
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

// --- податоци (Twelve Data, само кога ќе се затвори нова 4 ч свеќа) ---
mkdirSync(DIR, {recursive: true});
const readF = () => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return null; } };
function marketClosedNow(d = new Date()) { const wd = d.getUTCDay(), h = d.getUTCHours(); return wd === 6 || (wd === 0 && h < 21) || (wd === 5 && h >= 22); }
async function refresh() {
  const f = readF(), now = Date.now();
  if (f && Math.floor(now / H4) === Math.floor(f.fetched / H4)) return;            // нема нова свеќа од последниот пат
  if (f && marketClosedNow() && marketClosedNow(new Date(f.fetched))) return;
  if (!KEY) return;
  try {
    const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(SYM)}&interval=4h&outputsize=500&timezone=UTC&order=asc&apikey=${KEY}`, {signal: AbortSignal.timeout(20000)});
    const j = await r.json(); if (j.status !== 'ok' || !Array.isArray(j.values)) { console.log(`EUR/USD RSI: ${j.message || r.status}`); return; }
    const bars = j.values.map(v => [Date.parse(v.datetime.replace(' ', 'T') + 'Z'), +v.open, +v.high, +v.low, +v.close]).filter(b => b[0] + H4 <= now);
    writeFileSync(FILE, JSON.stringify({fetched: now, bars}));
  } catch (e) { console.log(`EUR/USD RSI: грешка ${e.message}`); }
}

const MAXB = 60;

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 EUR/USD RSI досега: ${w} цел, ${l} стоп, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + x.rNet, 0))}R со провизии`; };

await refresh();
const f = readF();
if (!f || f.bars.length < 250) { console.log('EUR/USD RSI: нема доволно податоци'); process.exit(0); }
const k = f.bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: 0})), n = k.length, A = indicators(k);
let sent = 0;

// 1) отворени: влез = отворање на следната свеќа од сигналот
for (const o of [...S.open]) {
  const i = k.findIndex(b => b.t === o.t); if (i < 0 || i + 1 >= n) continue;
  const entry = k[i + 1].o, risk = 1.5 * o.atr, stop = entry - o.dir * risk, tgt = entry + o.dir * risk;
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
  const line = res === 'win' ? `🎯 ${head}\nСтигна целта (1R): ${fmt(exit)} (${sign(pct)}%)`
    : res === 'loss' ? `🛑 ${head}\nГо фати стопот: ${fmt(exit)} (${sign(pct)}%)`
    : `⏰ ${head}\nИстече по ${MAXB} свеќи. Затворен на ${fmt(exit)} (${sign(pct)}%)`;
  await send(`${TAG}\n${line}\n${sign(r)}R · со провизии ${sign(rNet)}R\nВлез беше: ${fmt(entry)} · сигнал од ${when(o.t + H4)}\n\n${totals()}`); sent++;
}

// 2) нов сигнал на последните затворени свеќи
for (const i of [n - 2, n - 1]) {
  const b = k[i], id = String(b.t);
  if (S.seen[id] || i < 210 || Date.now() - (b.t + H4) > 2 * H4) continue;
  S.seen[id] = 1;
  const up = A.r[i] < 25, dn = A.r[i] > 75;
  if (!up && !dn) continue;
  const d = up ? 1 : -1, entry = b.c, R = 1.5 * A.a[i], stop = entry - d * R, tgt = entry + d * R, feeR = FEE * entry / R, long = d === 1;
  if (S.open.length) { console.log('EUR/USD RSI: веќе има отворен'); continue; }
  await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${SYM} · 4 ч`,
    `Влез: околу ${fmt(entry)} (затворање на 4 ч свеќата) · вовлези на отворање на следната`, `📨 Испратено: ${when(Date.now())}`,
    `Стоп: ${fmt(stop)} (${chg(entry, stop)}) · 1,5×ATR`, sizeLine(entry, stop), `Цел: ${fmt(tgt)} (${chg(entry, tgt)}) · 1× ризикот (1,5×ATR)`,
    `Ризик 1% од сметката · провизијата (spread) изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу ${MAXB} свеќи (10 дена)`, '',
    `Зошто: RSI(14) е ${A.r[i].toFixed(1).replace('.', ',')}, односно ${long ? 'силно распродадена (под 25)' : 'силно прекупена (над 75)'} на 4 ч. Историски EUR/USD често се враќа кон просекот.`, '',
    '⚠️ Експеримент со слаб доказ: тест на EUR/USD 4 ч (2,7 години, со провизии): 70 трговии, ~60% погодок, +12R вкупно (скриени 30%: +6R). Само околу 5 од 20 проверени комбинации на стоп/цел се плус, добивките се мали, а LONG и SHORT не се еднакви. Околу 1 сигнал на две недели.',
    SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
  S.open.push({coin: SYM, dir: d, atr: A.a[i], t: b.t, at: Date.now()}); sent++;
}
const cut = Date.now() - 10 * DAY; for (const id of Object.keys(S.seen)) if (+id < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`EUR/USD RSI: ${n} свеќи, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
