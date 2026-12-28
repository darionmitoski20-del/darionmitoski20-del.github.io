// Пулс · трет дел: пробив на акции (дневна рамка, само LONG)
// Сигнал: дневна свеќа затвора над највисокиот врв од претходните 10 дена, над EMA200, ADX ≥ 20.
// Стоп 2×ATR под влезот, цел 3× ризикот, најмногу 30 дена. Акции: AAPL, NVDA, TSLA, MSFT, SPY.
// Посебна состојба (breakout-state.json) за да не се меша со другите делови.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';
import {STOCKS, loadStock} from './stocks.mjs';

const FEE = 0.002, LOOK = 10, MAXBARS = 30, DAY = 864e5;
const STATE = new URL('./breakout-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#breakout';
const TAG = '🟣 ПРОБИВ · акции (дневен)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Пробив: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
const dstr = t => { const d = new Date(t); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`; };
function when(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}
async function send(text) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return;
      if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true});
      throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); }
  }
}

let S = {};
try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Пробив досега: ${w} погодоци, ${l} стопови, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

let ok = 0, sent = 0;
for (const sym of STOCKS) {
  const k = loadStock(sym, '1d'); if (!k || k.length < 260) { console.log(`Пробив ${sym}: нема дневни податоци`); continue; } ok++;

  // следење на отворените
  for (const o of S.open.filter(x => x.coin === sym)) {
    let res = null, exit = null, at = o.last;
    for (const b of k) { if (b.t <= o.last) continue; o.bars++; at = b.t;
      if (b.l <= o.stop) { res = 'loss'; exit = o.stop; break; }
      if (b.h >= o.tgt) { res = 'win'; exit = o.tgt; break; }
      if (o.bars >= MAXBARS) { res = 'expired'; exit = b.c; break; } }
    o.last = at; if (!res) continue;
    const risk = o.entry - o.stop, r = (exit - o.entry) / risk, rNet = r - FEE / (risk / o.entry), pct = (exit / o.entry - 1) * 100;
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin: sym, dir: 1, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt: at + DAY});
    S.history = S.history.slice(-300);
    const head = `${sym} (акција) · дневен · LONG`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
      : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
      : `⏰ ${head}\nИстече по ${MAXBARS} дена. Затворен на $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`;
    await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nСигнал од: ${dstr(o.t)} · затворен на дневната свеќа од ${dstr(at)}\n\n${totals()}`);
    sent++;
  }

  // нов сигнал на последните затворени дневни свеќи (свеж: до 4 дена, поради викенд)
  const A = indicators(k);
  for (const i of [k.length - 2, k.length - 1]) {
    const b = k[i], id = `${sym}|${b.t}`;
    if (S.seen[id] || Date.now() - (b.t + DAY) > 4 * DAY) continue;
    let mx = -Infinity; for (let j = i - LOOK; j < i; j++) mx = Math.max(mx, k[j].h);
    S.seen[id] = 1;
    if (!(b.c > mx && b.c > A.e200[i] && A.adx[i] >= 20)) continue;
    if (S.open.some(o => o.coin === sym)) { console.log(`Пробив ${sym}: веќе има отворен`); continue; }
    const R = 2 * A.a[i], entry = b.c, stop = entry - R, tgt = entry + 3 * R, feeR = FEE / (R / entry);
    await send([
      TAG,
      `🟢 LONG · ${sym} (акција) · дневен`,
      `Влез: околу $${fmt(entry)} (затворање на ${dstr(b.t)}) · вовлези на отворање следниот берзански ден`,
      `📨 Испратено: ${when(Date.now())}`,
      `Стоп: $${fmt(stop)} (${chg(entry, stop)}) · 2×ATR`,
      sizeLine(entry, stop),
      `Цел: $${fmt(tgt)} (${chg(entry, tgt)}) · 3× ризикот`,
      `Ризик / добивка 1 : 3 · провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу ${MAXBARS} дена`,
      '',
      `Зошто: цената затвори над највисокиот врв од претходните ${LOOK} дена ($${fmt(mx)}), над 200-дневниот просек ($${fmt(A.e200[i])}) и трендот е силен (ADX ${A.adx[i].toFixed(0)}).`,
      `Не важи ако затвори под $${fmt(stop)}.`,
      '',
      '⚠️ Експеримент: во тестот (5 акции, 4 години, само LONG, со провизии) беше во плус, но има само 69 сигнали, па доказот е слаб. Другите делови се одделни.',
      SITE,
      'Едукативна анализа, не финансиски совет.',
    ].join('\n'));
    S.open.push({coin: sym, dir: 1, entry, stop, tgt, rr: 3, t: b.t, at: Date.now(), last: b.t, bars: 0});
    sent++;
  }
}
const cutoff = Date.now() - 10 * DAY;
for (const id of Object.keys(S.seen)) if (+id.split('|')[1] < cutoff) delete S.seen[id];
S.updated = new Date().toISOString();
writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Пробив: проверени ${ok}/${STOCKS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
