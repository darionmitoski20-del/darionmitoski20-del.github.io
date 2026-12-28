// Пулс · седми дел: „3 EMA“ на форекс и злато, дневна рамка. Експеримент.
// Парови: EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD, XAU/USD (Twelve Data, бесплатен план).
// Сигнал: EMA9 ја пресекува EMA21 во насока на EMA55 (затворање над/под EMA55). LONG и SHORT.
// Стоп 2×ATR, цел 3× ризикот, најмногу 30 дена. Состојба: forex-state.json. Тест: research/forex-test.mjs.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {indicators} from './logic.mjs';

const PAIRS = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'XAU/USD'];
const FEE = s => s === 'XAU/USD' ? 0.0004 : 0.0002; // spread: круг во проценти од цената
const DAY = 864e5, MAXBARS = 30, STALE = 6 * 36e5;
const DIR = new URL('../data/forex/', import.meta.url), STATE = new URL('./forex-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#forex';
const TAG = '💱 ФОРЕКС · 3 EMA (дневен)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: KEY} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Форекс: нема Telegram податоци.'); process.exit(0); }

const dec = s => s === 'USD/JPY' ? 3 : s === 'XAU/USD' ? 2 : 5;
const fmt = (s, p) => p.toLocaleString('en-US', {minimumFractionDigits: dec(s), maximumFractionDigits: dec(s)});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
const dstr = t => { const d = new Date(t); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`; };
async function send(text) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return; if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true}); throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); } } }

// --- податоци ---
mkdirSync(DIR, {recursive: true});
const fname = s => new URL(`${s.replace('/', '')}_1d.json`, DIR);
const readF = s => { try { return JSON.parse(readFileSync(fname(s), 'utf8')); } catch { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function marketClosedNow(d = new Date()) { const wd = d.getUTCDay(), h = d.getUTCHours(); return wd === 6 || (wd === 0 && h < 21) || (wd === 5 && h >= 22); }
let used = 0;
async function refresh(s) {
  const f = readF(s); const now = Date.now();
  if (f && (now - f.fetched < STALE || (marketClosedNow() && marketClosedNow(new Date(f.fetched))))) return;
  if (!KEY) return;
  if (used && used % 8 === 0) await sleep(61000); used++;
  try {
    const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(s)}&interval=1day&outputsize=400&timezone=UTC&order=asc&apikey=${KEY}`, {signal: AbortSignal.timeout(20000)});
    const j = await r.json(); if (j.status !== 'ok' || !Array.isArray(j.values)) { console.log(`Форекс ${s}: ${j.message || r.status}`); return; }
    const bars = j.values.map(v => [Date.parse(v.datetime.length === 10 ? v.datetime + 'T00:00:00Z' : v.datetime.replace(' ', 'T') + 'Z'), +v.open, +v.high, +v.low, +v.close, 0]).filter(b => b[0] + DAY <= now);
    writeFileSync(fname(s), JSON.stringify({fetched: now, bars}));
  } catch (e) { console.log(`Форекс ${s}: грешка ${e.message}`); }
}
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Форекс досега: ${w} погодоци, ${l} стопови, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

let ok = 0, sent = 0;
for (const sym of PAIRS) {
  await refresh(sym);
  const f = readF(sym); if (!f || f.bars.length < 260) { console.log(`Форекс ${sym}: нема податоци`); continue; } ok++;
  const k = f.bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]})), A = indicators(k), c = k.map(x => x.c), e9 = ema(c, 9), e21 = ema(c, 21), e55 = ema(c, 55);

  for (const o of S.open.filter(x => x.coin === sym)) {
    let res = null, exit = null, at = o.last;
    for (const b of k) { if (b.t <= o.last) continue; o.bars++; at = b.t;
      if (o.dir === 1 ? b.l <= o.stop : b.h >= o.stop) { res = 'loss'; exit = o.stop; break; }
      if (o.dir === 1 ? b.h >= o.tgt : b.l <= o.tgt) { res = 'win'; exit = o.tgt; break; }
      if (o.bars >= MAXBARS) { res = 'expired'; exit = b.c; break; } }
    o.last = at; if (!res) continue;
    const risk = Math.abs(o.entry - o.stop), r = o.dir * (exit - o.entry) / risk, rNet = r - FEE(sym) / (risk / o.entry), pct = o.dir * (exit / o.entry - 1) * 100;
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin: sym, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt: Math.min(at + DAY, Date.now())}); S.history = S.history.slice(-400);
    const head = `${sym} · дневен · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта: ${fmt(sym, exit)} (${sign(pct)}%) · ${sign(r)}R` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: ${fmt(sym, exit)} (${sign(pct)}%) · ${sign(r)}R`
      : `⏰ ${head}\nИстече по ${MAXBARS} дена. Затворен на ${fmt(sym, exit)} (${sign(pct)}%) · ${sign(r)}R`;
    await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nСигнал од: ${dstr(o.t)} · затворен на дневната свеќа од ${dstr(at)}\n\n${totals()}`); sent++;
  }

  for (const i of [k.length - 2, k.length - 1]) {
    const b = k[i], id = `${sym}|${b.t}`;
    if (S.seen[id] || i < 210 || Date.now() - (b.t + DAY) > 3 * DAY) continue;
    S.seen[id] = 1;
    const d = e9[i - 1] <= e21[i - 1] && e9[i] > e21[i] && c[i] > e55[i] ? 1 : e9[i - 1] >= e21[i - 1] && e9[i] < e21[i] && c[i] < e55[i] ? -1 : 0;
    if (!d) continue;
    if (S.open.some(o => o.coin === sym)) { console.log(`Форекс ${sym}: веќе има отворен`); continue; }
    const R = 2 * A.a[i], entry = b.c, stop = entry - d * R, tgt = entry + d * 3 * R, feeR = FEE(sym) / (R / entry), long = d === 1;
    await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${sym} · дневен`,
      `Влез: околу ${fmt(sym, entry)} (затворање на ${dstr(b.t)}) · вовлези на отворање на следната дневна свеќа`, `📨 Испратено: ${when(Date.now())}`,
      `Стоп: ${fmt(sym, stop)} (${chg(entry, stop)}) · 2×ATR`, sizeLine(entry, stop), `Цел: ${fmt(sym, tgt)} (${chg(entry, tgt)}) · 3× ризикот`,
      `Ризик / добивка 1 : 3 · провизијата (spread) изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу ${MAXBARS} дена`, '',
      `Зошто: EMA9 го пресече EMA21 ${long ? 'нагоре' : 'надолу'}, а цената е ${long ? 'над' : 'под'} EMA55 (${fmt(sym, e55[i])}).`, `Не важи ако цената стигне до стопот ${fmt(sym, stop)}.`, '',
      '⚠️ Експеримент: во тестот (5 пара + злато, 18 години дневни податоци, со провизии) +50,8R на 557 трејдови, скриени 30%: +45,5R, најголем пад −29,7R, и LONG и SHORT во плус. Но на други 7 пара истото правило беше −26R (на скриените 30% околу нула), па доказот е послаб отколку што изгледа. Сигнали има ретко (околу 2–3 месечно) и има серии на загуби.',
      SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
    S.open.push({coin: sym, dir: d, entry, stop, tgt, rr: 3, t: b.t, at: Date.now(), last: b.t, bars: 0}); sent++;
  }
}
const cut = Date.now() - 10 * DAY; for (const id of Object.keys(S.seen)) if (+id.split('|')[1] < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Форекс: проверени ${ok}/${PAIRS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
