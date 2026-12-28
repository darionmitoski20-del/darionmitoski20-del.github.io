// Пулс · RSI2 враќање на акции (дневна рамка, само LONG) — експеримент
// Сигнал: затвора над 200-дневниот просек и RSI(2) < 10 → влез на отворање следниот ден.
// Излез: затвора над 5-дневниот просек, или стоп 3×ATR, или најмногу 10 дена. Акции: AAPL, NVDA, TSLA, MSFT, SPY.
// Посебна состојба (rsi2-state.json).
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';
const sma5 = (k, j) => { let s = 0; for (let x = j - 4; x <= j; x++) s += k[x].c; return s / 5; };
const rsi2 = (k, i) => { let g = 0, l = 0; for (let x = i - 1; x <= i; x++) { const d = k[x].c - k[x - 1].c; if (d > 0) g += d; else l -= d; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
import {STOCKS, loadStock} from './stocks.mjs';

const FEE = 0.002, MAXBARS = 10, STOPM = 3, DAY = 864e5;
const STATE = new URL('./rsi2-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#rsi2';
const TAG = '⚪ RSI2 · акции (дневен)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('RSI2: нема Telegram податоци.'); process.exit(0); }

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
const totals = () => { const h = S.history, w = h.filter(x => x.pct > 0).length;
  return `📊 RSI2 досега: ${w} во плус, ${h.filter(x => x.pct <= 0).length} во минус · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

let ok = 0, sent = 0;
for (const sym of STOCKS) {
  const k = loadStock(sym, '1d'); if (!k || k.length < 260) { console.log(`RSI2 ${sym}: нема дневни податоци`); continue; } ok++;
  const A = indicators(k);

  // следење: од сигналната свеќа; влез = отворање следниот ден; излез по правилата од тестот
  for (const o of S.open.filter(x => x.coin === sym)) {
    const i = k.findIndex(b => b.t === o.t); if (i < 0 || i + 1 >= k.length) continue;
    o.entry ??= k[i + 1].o; const risk = o.atr * STOPM, stop = o.entry - risk;
    let res = null, exit = null, at = null;
    for (let j = i + 1; j < k.length; j++) {
      if (k[j].l <= stop) { res = 'loss'; exit = Math.min(stop, k[j].o); at = k[j].t; break; }
      if (k[j].c > sma5(k, j)) { res = 'win'; exit = k[j].c; at = k[j].t; break; }
      if (j >= i + 1 + MAXBARS) { res = 'expired'; exit = k[j].c; at = k[j].t; break; }
    }
    if (!res) continue;
    const r = (exit - o.entry) / risk, rNet = r - FEE / (risk / o.entry), pct = (exit / o.entry - 1) * 100;
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin: sym, dir: 1, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt: at + DAY});
    S.history = S.history.slice(-300);
    const head = `${sym} (акција) · дневен · LONG`;
    const line = res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%)`
      : res === 'win' ? `✅ ${head}\nИзлез: цената затвори над 5-дневниот просек, $${fmt(exit)} (${sign(pct)}%)`
      : `⏰ ${head}\nИстече по ${MAXBARS} дена. Затворен на $${fmt(exit)} (${sign(pct)}%)`;
    await send(`${TAG}\n${line}\nВлез беше: $${fmt(o.entry)} · со провизии ${sign(rNet)}R (1R = 3×ATR)\nЗатворен на дневната свеќа од ${dstr(at)}\n\n${totals()}`);
    sent++;
  }

  // нов сигнал на последните затворени дневни свеќи (свеж: до 4 дена, поради викенд)
  for (const i of [k.length - 2, k.length - 1]) {
    const b = k[i], id = `${sym}|${b.t}`;
    if (i < 200 || S.seen[id] || Date.now() - (b.t + DAY) > 4 * DAY) continue;
    S.seen[id] = 1;
    const rs = rsi2(k, i);
    if (!(b.c > (() => { let s = 0; for (let x = i - 199; x <= i; x++) s += k[x].c; return s / 200; })() && rs < 10)) continue;
    if (S.open.some(o => o.coin === sym)) { console.log(`RSI2 ${sym}: веќе има отворен`); continue; }
    const atr = A.a[i], stop = b.c - STOPM * atr, tgt5 = sma5(k, i);
    await send([
      TAG,
      `🟢 LONG · ${sym} (акција) · дневен`,
      `Влез: на отворање на следниот берзански ден (затворањето на ${dstr(b.t)} беше $${fmt(b.c)})`,
      `📨 Испратено: ${when(Date.now())}`,
      `Стоп: околу $${fmt(stop)} (${chg(b.c, stop)}) · 3×ATR под влезот`,
      sizeLine(b.c, stop),
      `Излез: кога дневната свеќа ќе затвори над 5-дневниот просек (сега $${fmt(tgt5)}), најмногу ${MAXBARS} дена. Нема фиксна цел.`,
      '',
      `Зошто: акцијата е над 200-дневниот просек (тренд нагоре), но RSI(2) е ${rs.toFixed(1).replace('.', ',')}, односно силно распродадена за 2 дена. Историски се враќа брзо.`,
      '',
      '⚠️ Експеримент со слаб доказ: во тестот (5 акции, 4 години, провизија 0,2%) 64% погодок и +65% вкупно, но речиси сета добивка е од 2024, а 2025 беше негативна. Просечниот губиток (2,9%) е поголем од просечната добивка (1,9%). Со двојни провизии на скриените податоци е близу нула.',
      SITE,
      'Едукативна анализа, не финансиски совет.',
    ].join('\n'));
    S.open.push({coin: sym, dir: 1, entry: null, atr, t: b.t, at: Date.now()});
    sent++;
  }
}
const cutoff = Date.now() - 10 * DAY;
for (const id of Object.keys(S.seen)) if (+id.split('|')[1] < cutoff) delete S.seen[id];
S.updated = new Date().toISOString();
writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`RSI2: проверени ${ok}/${STOCKS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
