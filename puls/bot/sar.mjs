// Пулс · осми дел: „Parabolic SAR“ на злато (XAU/USD), 4 ч. Експеримент. Правило од рилс (zerotrade_ai).
// Цената пробие над точките (SAR се префрла под цената) → LONG; под точките → SHORT.
// Стоп = точките (се движат со цената секоја свеќа), цел 3× почетниот ризик. Сигнал само на затворена 4 ч свеќа.
// Состојба: sar-state.json. Тест: research/sar-gold.mjs (резултати во research/sar-gold-results.txt).
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';

const SYM = 'XAU/USD', FEE = 0.0004, H4 = 144e5, DAY = 864e5;
const DIR = new URL('../data/forex/', import.meta.url), FILE = new URL('XAUUSD_4h.json', DIR), STATE = new URL('./sar-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#sar';
const TAG = '🟡 ЗЛАТО · Parabolic SAR (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: KEY} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('SAR: нема Telegram податоци.'); process.exit(0); }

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
    const j = await r.json(); if (j.status !== 'ok' || !Array.isArray(j.values)) { console.log(`SAR: ${j.message || r.status}`); return; }
    const bars = j.values.map(v => [Date.parse(v.datetime.replace(' ', 'T') + 'Z'), +v.open, +v.high, +v.low, +v.close]).filter(b => b[0] + H4 <= now);
    writeFileSync(FILE, JSON.stringify({fetched: now, bars}));
  } catch (e) { console.log(`SAR: грешка ${e.message}`); }
}

// SAR (0,02 / 0,02 / 0,2). S[i] = точката во текот на свеќата i, S[n] = точката за следната (уште неотворена) свеќа. up[i] = насока по затворањето на i.
function sar(k, step = 0.02, max = 0.2) {
  const n = k.length, S = new Array(n + 1).fill(null), up = new Array(n).fill(0);
  let dir = k[1].c >= k[0].c ? 1 : -1, ep = dir === 1 ? k[0].h : k[0].l, af = step, s = dir === 1 ? k[0].l : k[0].h;
  for (let i = 1; i <= n; i++) {
    s = s + af * (ep - s);
    if (dir === 1) s = Math.min(s, k[i - 1].l, i > 1 ? k[i - 2].l : k[i - 1].l); else s = Math.max(s, k[i - 1].h, i > 1 ? k[i - 2].h : k[i - 1].h);
    S[i] = s; if (i === n) break;
    if (dir === 1 && k[i].l <= s) { dir = -1; s = ep; ep = k[i].l; af = step; }
    else if (dir === -1 && k[i].h >= s) { dir = 1; s = ep; ep = k[i].h; af = step; }
    else if (dir === 1 && k[i].h > ep) { ep = k[i].h; af = Math.min(max, af + step); }
    else if (dir === -1 && k[i].l < ep) { ep = k[i].l; af = Math.min(max, af + step); }
    up[i] = dir;
  }
  return {S, up};
}

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length;
  return `📊 Злато SAR досега: ${w} во плус, ${h.length - w} во минус · ${sign(h.reduce((s, x) => s + x.rNet, 0))}R со провизии`; };

await refresh();
const f = readF();
if (!f || f.bars.length < 150) { console.log('SAR: нема доволно податоци'); process.exit(0); }
const k = f.bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]})), n = k.length, {S: P, up} = sar(k);
let sent = 0;

// 1) отворени: стопот ги следи точките
for (const o of [...S.open]) {
  let exit = null, how = '', at = o.last;
  for (let j = 0; j < n; j++) { const b = k[j]; if (b.t <= o.last) continue; at = b.t; o.stop = P[j];
    if (o.dir === 1 ? b.l <= P[j] : b.h >= P[j]) { exit = o.dir === 1 ? Math.min(P[j], b.o) : Math.max(P[j], b.o); how = 'sar'; break; }
    if (o.dir === 1 ? b.h >= o.tgt : b.l <= o.tgt) { exit = o.tgt; how = 'tgt'; break; } }
  o.last = at;
  if (exit === null) { o.stop = P[n]; continue; }                                    // уште отворен: нов стоп за следната свеќа
  const r = o.dir * (exit - o.entry) / o.risk, rNet = r - FEE * o.entry / o.risk, pct = o.dir * (exit / o.entry - 1) * 100, res = rNet > 0 ? 'win' : 'loss';
  S.open = S.open.filter(x => x !== o);
  S.history.push({coin: SYM, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, how, openedAt: o.at, closedAt: Math.min(at + H4, Date.now())});
  S.history = S.history.slice(-400);
  const head = `${SYM} · 4 ч · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
  const line = how === 'tgt' ? `🎯 ${head}\nСтигна целта (3R): ${fmt(exit)} (${sign(pct)}%)`
    : `${rNet > 0 ? '✅' : '🛑'} ${head}\nЗатворен на точките (SAR): ${fmt(exit)} (${sign(pct)}%) · ${rNet > 0 ? 'во плус' : 'во минус'}`;
  await send(`${TAG}\n${line}\n${sign(r)}R · со провизии ${sign(rNet)}R\nВлез беше: ${fmt(o.entry)} · сигнал од ${when(o.t + H4)}\n\n${totals()}`); sent++;
}

// 2) нов сигнал: пресврт на точките на последната затворена свеќа
for (const i of [n - 2, n - 1]) {
  const b = k[i], id = String(b.t);
  if (S.seen[id] || i < 100 || Date.now() - (b.t + H4) > 2 * H4) continue;
  S.seen[id] = 1;
  if (!up[i] || up[i] === up[i - 1]) continue;
  const d = up[i], stop = i === n - 1 ? P[n] : P[i + 1], entry = b.c, risk = d * (entry - stop);
  if (!(risk > 0)) continue;
  if (S.open.length) { console.log('SAR: веќе има отворен'); continue; }
  const tgt = entry + d * 3 * risk, feeR = FEE * entry / risk, long = d === 1;
  await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${SYM} · 4 ч`,
    `Влез: околу ${fmt(entry)} (затворање на 4 ч свеќата) · вовлези на отворање на следната`, `📨 Испратено: ${when(Date.now())}`,
    `Стоп: ${fmt(stop)} (${chg(entry, stop)}) · точките на SAR, се поместува секои 4 ч`, sizeLine(entry, stop), `Цел: ${fmt(tgt)} (${chg(entry, tgt)}) · 3× ризикот`,
    `Ризик 1% од сметката · провизијата (spread) изнесува ${feeR.toFixed(2).replace('.', ',')}R`, '',
    `Зошто: цената пробие ${long ? 'над' : 'под'} точките на Parabolic SAR. Повеќето трејдови ги затвораат точките пред целта, ботот ќе прати порака кога ќе се затвори.`, '',
    '⚠️ Експеримент: во тестот на злато 4 ч (2,7 години, со провизии) +62R на 386 трејдови, 42% во плус, скриени 30%: +16R, најголем пад −10,6R. На дневни свеќи за 19 години +68R. Но добивката е речиси сè од LONG (злато силно растеше), а на 12 валутни пара истото правило е силно во минус. Има серии до 17 загуби.',
    SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
  S.open.push({coin: SYM, dir: d, entry, stop, tgt, risk, rr: 3, t: b.t, at: Date.now(), last: b.t}); sent++;
}
const cut = Date.now() - 10 * DAY; for (const id of Object.keys(S.seen)) if (+id < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`SAR злато: ${n} свеќи, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
