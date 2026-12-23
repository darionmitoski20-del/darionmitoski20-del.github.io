// Пулс · втор дел: стратегијата на Милош HundredX („liquidity sweep“)
// Ликвидност = недопрени дна/врвови на 4 ч. Сигнал кога на 15 мин или 1 ч свеќата фитилува
// под (над) таа ликвидност и затвора назад над (под) неа, во насока на 4-часовниот тренд.
// Стоп 2×ATR зад фитилот, цел = следната недопрена ликвидност на спротивната страна.
// Посебна состојба (milos-state.json) за да не се меша со статистиката на Пулс.
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'ENA'];
const TFS = [['15m', '15 мин', 96], ['1h', '1 ч', 48]];       // рамка за реакција, име, макс. свеќи
const MS = {'15m': 9e5, '1h': 36e5, '4h': 144e5};
const L = 3, FEE = 0.002, BUF = 2, MIN_RR = 2;   // стоп 2×ATR зад фитилот, цел најмалку 1:2 (тест 17.12: −61R → −6R)
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./milos-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#milos';
const TAG = '🔵 МИЛОШ · liquidity sweep';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Милош: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p >= 1 ? p.toLocaleString('en-US', {minimumFractionDigits: p >= 100 ? 2 : 4, maximumFractionDigits: p >= 100 ? 2 : 4})
  : p.toLocaleString('en-US', {minimumSignificantDigits: 4, maximumSignificantDigits: 4});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
function when(t, sec = true) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}${sec ? ':' + p.second : ''}`;
}
function dur(ms) { const m = Math.round(ms / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
  return d ? `${d} д ${h} ч` : h ? `${h} ч ${m % 60} мин` : `${m} мин`; }

async function load(sym, tf) {
  for (const h of HOSTS) {
    try {
      const r = await fetch(`${h}/api/v3/klines?symbol=${sym}USDT&interval=${tf}&limit=1000`, {signal: AbortSignal.timeout(15000)});
      if (r.ok) return (await r.json()).slice(0, -1).map(x => ({t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5]}));
    } catch {}
  }
  return null;
}
const NEW_OFF = true;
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
const atrOf = k => { const o = Array(k.length).fill(0); let a = 0;
  for (let i = 1; i < k.length; i++) { const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i-1].c), Math.abs(k[i].l - k[i-1].c));
    a = i <= 14 ? (a * (i - 1) + tr) / i : (a * 13 + tr) / 14; o[i] = a; } return o; };
const trendAt = (A, i) => { const c = A.c[i]; return c > A.e50[i] && A.e20[i] > A.e50[i] ? 1 : c < A.e50[i] && A.e20[i] < A.e50[i] ? -1 : 0; };

// свинг дна/врвови на 4 ч; познати дури кога ќе се затворат L свеќи по нив
function pivots(k) { const P = [];
  for (let j = L; j < k.length - L; j++) { let lo = true, hi = true;
    for (let d = 1; d <= L; d++) { if (k[j-d].l <= k[j].l || k[j+d].l <= k[j].l) lo = false; if (k[j-d].h >= k[j].h || k[j+d].h >= k[j].h) hi = false; }
    if (lo) P.push({side: -1, lvl: k[j].l, known: k[j + L].t + MS['4h']});
    if (hi) P.push({side: 1, lvl: k[j].h, known: k[j + L].t + MS['4h']}); }
  return P; }
// ликвидноста е „собрана“ ако цената поминала преку неа после формирањето
function hit(p, b) { return p.side === -1 ? b.l < p.lvl : b.h > p.lvl; }

// бара sweep на свеќа i; ги користи 4ч свеќите пред прозорецот и пониските свеќи до i-1
function sweepAt(k, i, P, h4, tf) {
  const w0 = k[0].t, b = k[i], live = [];
  for (const p of P) {
    if (p.known > b.t) continue;
    let taken = false;
    for (const x of h4) { if (x.t < p.known) continue; if (x.t + MS['4h'] > w0) break; if (hit(p, x)) { taken = true; break; } }
    if (!taken) for (let j = 0; j < i; j++) { if (k[j].t < p.known) continue; if (hit(p, k[j])) { taken = true; break; } }
    if (!taken) live.push(p);
  }
  let best = null;
  for (const p of live) {
    if (p.side === -1 && b.l < p.lvl && b.c > p.lvl && (!best || p.lvl < best.lvl)) best = {dir: 1, lvl: p.lvl};
    if (p.side === 1 && b.h > p.lvl && b.c < p.lvl && (!best || p.lvl > best.lvl)) best = {dir: -1, lvl: p.lvl};
  }
  if (!best) return null;
  const a = atrOf(k)[i], dir = best.dir, entry = b.c, stop = dir === 1 ? b.l - BUF * a : b.h + BUF * a;
  let tgt = null;
  for (const p of live) { if (p.side !== dir || hit(p, b)) continue;
    if (dir === 1 && p.lvl > entry && (tgt === null || p.lvl < tgt)) tgt = p.lvl;
    if (dir === -1 && p.lvl < entry && (tgt === null || p.lvl > tgt)) tgt = p.lvl; }
  if (tgt === null) return null;
  const rr = Math.abs(tgt - entry) / Math.abs(entry - stop);
  if (rr < MIN_RR) return null;
  return {dir, lvl: best.lvl, entry, stop, tgt, rr, wick: dir === 1 ? b.l : b.h};
}

let S = {};
try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Милош досега: ${w} погодоци, ${l} стопови · ${h.length ? Math.round(w / h.length * 100) : 0}% · ${sign(h.reduce((s, x) => s + x.r, 0))}R`; };

let sent = 0, ok = 0;
for (const coin of COINS) {
  const h4 = await load(coin, '4h'); if (!h4 || h4.length < 200) { console.log(`Милош ${coin}: нема 4ч`); continue; }
  const H = indicators(h4), P = pivots(h4);
  for (const [tf, tfName, maxBars] of TFS) {
    const k = await load(coin, tf); if (!k || k.length < 100) continue; ok++;
    const key = `${coin}|${tf}`;

    // следење на отворените
    for (const o of S.open.filter(x => x.key === key)) {
      let res = null, exit = null, at = o.last;
      for (const b of k) { if (b.t <= o.last) continue; o.bars++; at = b.t;
        if (o.dir === 1 ? b.l <= o.stop : b.h >= o.stop) { res = 'loss'; exit = o.stop; break; }
        if (o.dir === 1 ? b.h >= o.tgt : b.l <= o.tgt) { res = 'win'; exit = o.tgt; break; }
        if (o.bars >= maxBars) { res = 'expired'; exit = b.c; break; } }
      o.last = at; if (!res) continue;
      const r = o.dir * (exit - o.entry) / Math.abs(o.entry - o.stop), pct = o.dir * (exit / o.entry - 1) * 100;
      const rNet = r - FEE / (Math.abs(o.entry - o.stop) / o.entry), closedAt = Math.min(at + MS[tf], Date.now());
      S.open = S.open.filter(x => x !== o);
      S.history.push({key, coin, tf, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt});
      S.history = S.history.slice(-300);
      const head = `${coin}/USDT · ${tfName} · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
      const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
        : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
        : `⏰ ${head}\nИстече по ${maxBars} свеќи. Затворен на $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`;
      await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nВлез: $${fmt(o.entry)} · ${when(o.at, false)}\nЗатворен: ${when(closedAt, false)} (траеше ${dur(closedAt - o.at)})\n\n${totals()}`);
      sent++;
    }

    // исклучено 22.12.2026: нема нови сигнали, отворените се следат до затворање
    if (NEW_OFF) continue;
    // нов сигнал: последните 2 затворени свеќи (ако некое пуштање задоцнило), само свеж
    for (const i of [k.length - 2, k.length - 1]) {
      const b = k[i], at = b.t + MS[tf], id = `${key}|${b.t}`;
      if (S.seen[id] || Date.now() - at > 2 * MS[tf] + 10 * 6e4) continue;
      const s = sweepAt(k, i, P, h4, tf); if (!s) continue;
      // „нема тренд, нема трејд“: само во насока на 4-часовниот тренд
      let j = -1; for (let x = 0; x < h4.length; x++) if (h4[x].t + MS['4h'] <= at) j = x;
      const tr = j >= 60 ? trendAt(H, j) : 0;
      S.seen[id] = 1;
      if (tr !== s.dir) { console.log(`Милош ${key}: sweep ${s.dir}, но 4ч трендот е ${tr} → прескокнат`); continue; }
      if (S.open.some(o => o.key === key)) { console.log(`Милош ${key}: веќе има отворен`); continue; }
      const long = s.dir === 1, feeR = FEE / (Math.abs(s.entry - s.stop) / s.entry);
      await send([
        TAG,
        `${long ? '🟢 LONG' : '🔴 SHORT'} · ${coin}/USDT · ${tfName}`,
        `Влез: $${fmt(s.entry)} · 🕒 ${when(at, false)}`,
        `📨 Испратено: ${when(Date.now())}`,
        `Стоп: $${fmt(s.stop)} (${chg(s.entry, s.stop)}) · 2×ATR зад фитилот`,
        `Цел: $${fmt(s.tgt)} (${chg(s.entry, s.tgt)}) · спротивната ликвидност на 4 ч`,
        `Ризик / добивка 1 : ${s.rr.toFixed(1).replace('.', ',')} · провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R`,
        '',
        `Зошто: цената ${long ? 'отиде под недопреното дно' : 'отиде над недопрениот врв'} на 4 ч ($${fmt(s.lvl)}), ги собра стоповите (фитил до $${fmt(s.wick)}) и затвори назад ${long ? 'над' : 'под'} него. 4-часовниот тренд е ${long ? 'нагоре' : 'надолу'}.`,
        `Не важи ако свеќа затвори ${long ? 'под' : 'над'} $${fmt(s.lvl)}.`,
        '',
        '⚠️ Експеримент: во тестот (11 коини, до 500 дена, со провизии) оваа стратегија беше во минус. Пулс сигналите се одделни.',
        SITE,
        'Едукативна анализа, не финансиски совет.',
      ].join('\n'));
      S.open.push({key, coin, tf, dir: s.dir, entry: s.entry, stop: s.stop, tgt: s.tgt, lvl: s.lvl, rr: +s.rr.toFixed(2), t: b.t, at, last: b.t, bars: 0});
      sent++;
    }
  }
}
// чистење на старите „видени“ ознаки
const cutoff = Date.now() - 3 * 864e5;
for (const id of Object.keys(S.seen)) if (+id.split('|')[2] < cutoff) delete S.seen[id];
S.updated = new Date().toISOString();
writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Милош: проверени ${ok}/${COINS.length * TFS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
