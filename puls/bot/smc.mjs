// Пулс · шести дел: „4 парчиња“ (sweep + BOS + FVG + Фибоначи 0,618), крипто на 4 ч. Експеримент.
// Логика: smc-logic.mjs (тестирана во research/smc-combo.mjs). Лимит налог на 0,618 од импулсот; стоп под фитилот; цел 2×.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators} from './logic.mjs';
import {swings, detect, WAIT, HOLD} from './smc-logic.mjs';

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'ENA'];
const FEE = 0.002, MS = 144e5;
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./smc-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#smc';
const TAG = '🧩 4 ПАРЧИЊА · крипто (4 ч)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('4 парчиња: нема Telegram податоци.'); process.exit(0); }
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

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.pending ||= []; S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 4 парчиња досега: ${w} погодоци, ${l} стопови, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };
const dn = d => d === 1 ? 'LONG' : 'SHORT';

async function track(o, k, coin) { // следи отворена трговија од o.last (вклучително свеќата на исполнување)
  let res = null, exit = null, at = o.last;
  for (const b of k) { if (b.t <= o.last) continue; o.bars++; at = b.t;
    if (o.dir === 1 ? b.l <= o.stop : b.h >= o.stop) { res = 'loss'; exit = o.stop; break; }
    if (o.dir === 1 ? b.h >= o.tgt : b.l <= o.tgt) { res = 'win'; exit = o.tgt; break; }
    if (o.bars >= HOLD) { res = 'expired'; exit = b.c; break; } }
  o.last = at; if (!res) return;
  const risk = Math.abs(o.entry - o.stop), r = o.dir * (exit - o.entry) / risk, rNet = r - FEE / (risk / o.entry), pct = o.dir * (exit / o.entry - 1) * 100, closedAt = Math.min(at + MS, Date.now());
  S.open = S.open.filter(x => x !== o);
  S.history.push({coin, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.filledAt, closedAt}); S.history = S.history.slice(-400);
  const head = `${coin}/USDT · 4 ч · ${dn(o.dir)}`;
  const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
    : `⏰ ${head}\nИстече по ${HOLD} свеќи. Затворен на $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`;
  await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nВлез: $${fmt(o.entry)} · ${when(o.filledAt)}\nЗатворен: ${when(closedAt)}\n\n${totals()}`); sent++;
}

let ok = 0, sent = 0;
for (const coin of COINS) {
  const k = await load(coin); if (!k || k.length < 300) { console.log(`4 парчиња ${coin}: нема податоци`); continue; } ok++;
  const A = indicators(k), sw = swings(k), N = k.length;

  // 1) налози на чекање
  for (const p of S.pending.filter(x => x.coin === coin)) {
    let state = 'wait', fillBar = null; const bars = k.filter(b => b.t > p.bt).slice(0, WAIT);
    for (const b of bars) { if (p.dir === 1 ? b.c < p.stop : b.c > p.stop) { state = 'cancel'; break; }
      if (p.dir === 1 ? b.l <= p.entry : b.h >= p.entry) { state = 'fill'; fillBar = b; break; } }
    if (state === 'wait' && bars.length >= WAIT) state = 'expire';
    if (state === 'wait') continue;
    S.pending = S.pending.filter(x => x !== p);
    if (state !== 'fill') { await send(`${TAG}\n⚪ ${coin}/USDT · ${dn(p.dir)}: налогот на $${fmt(p.entry)} е откажан (${state === 'cancel' ? 'цената затвори зад стопот пред да влезе' : 'не се исполни за ' + WAIT + ' свеќи'}). Нема трговија.`); sent++; continue; }
    const o = {coin, dir: p.dir, entry: p.entry, stop: p.stop, tgt: p.tgt, rr: 2, t: p.bt, filledAt: fillBar.t, last: fillBar.t - 1, bars: 0};
    S.open.push(o);
    await send(`${TAG}\n✅ ${coin}/USDT · ${dn(p.dir)}: налогот е исполнет на $${fmt(p.entry)} (свеќа од ${when(fillBar.t)}). Трговијата е отворена. Стоп $${fmt(p.stop)}, цел $${fmt(p.tgt)}.`); sent++;
  }
  // 2) отворени
  for (const o of S.open.filter(x => x.coin === coin)) await track(o, k, coin);

  // 3) нови сигнали: sweep во последните ~10 свеќи, BOS во последните 2
  if (S.pending.some(x => x.coin === coin) || S.open.some(x => x.coin === coin)) continue;
  let found = null;
  for (const dir of [1, -1]) for (let s = N - 12; s < N && !found; s++) { const g = detect(k, A, sw, dir, s); if (g && g.b >= N - 2) found = g; }
  if (!found) continue;
  const g = found, id = `${coin}|${g.dir}|${k[g.b].t}`; if (S.seen[id]) continue; S.seen[id] = 1;
  const at = k[g.b].t + MS, long = g.dir === 1;
  if (Date.now() - at > 2 * MS + 10 * 6e4) continue;
  await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${coin}/USDT · 4 ч · ЛИМИТ НАЛОГ (чекај враќање)`,
    `Лимит влез: $${fmt(g.entry)} (Фибоначи 0,618 од импулсот) · важи ${WAIT} свеќи (≈ ${WAIT * 4 / 24 | 0} дена)`,
    `🕒 Сигнал: ${when(at)} (њујоршко време) · 📨 Испратено: ${when(Date.now())}`,
    `Стоп: $${fmt(g.stop)} (${chg(g.entry, g.stop)}) · ${long ? 'под' : 'над'} фитилот на sweep`,
    sizeLine(g.entry, g.stop),
    `Цел: $${fmt(g.tgt)} (${chg(g.entry, g.tgt)}) · 2× ризикот · најмногу ${HOLD} свеќи (8 дена) откако ќе се исполни`,
    `Провизијата изнесува ${(FEE / (g.risk / g.entry)).toFixed(2).replace('.', ',')}R`, '',
    `Зошто (сите 4 парчиња): 1) цената го собори ${long ? 'претходното дно' : 'претходниот врв'} $${fmt(g.lvl)} со фитил и затвори назад; 2) затвори ${long ? 'над' : 'под'} претходната структура $${fmt(g.opp)}; 3) остави празнина (FVG); 4) чекаме враќање до 0,618.`,
    `Не влегувај ако цената затвори ${long ? 'под' : 'над'} $${fmt(g.stop)} пред да стигне до влезот. Ќе ти пишам кога налогот ќе се исполни или ќе се откаже.`, '',
    '⚠️ Експеримент: во тестот (11 коини, 500 дена, 4 ч, со провизии) +40R на 128 трејдови (скриени 30%: +33R), но најголемиот пад е −27R и добивката е поголема на SHORT (+32R) од LONG (+8R). Тестот претпоставува дека лимит налогот секогаш се исполнува кога цената ќе го допре.',
    SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
  S.pending.push({coin, dir: g.dir, entry: g.entry, stop: g.stop, tgt: g.tgt, bt: k[g.b].t, at: Date.now()}); sent++;
}
const cut = Date.now() - 5 * 864e5; for (const id of Object.keys(S.seen)) if (+id.split('|')[2] < cut) delete S.seen[id];
S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`4 парчиња: проверени ${ok}/${COINS.length}, испратени ${sent}, чекаат ${S.pending.length}, отворени ${S.open.length}, затворени ${S.history.length}.`);
