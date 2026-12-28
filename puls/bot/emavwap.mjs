// Пулс · седумнаесетти дел: „9 EMA × VWAP“ (QQQ, 3 мин). Експеримент со НЕГАТИВЕН тест, само за следење.
// Логика: emavwap-logic.mjs. Тест: research/emavwap-qqq.mjs. Состојба: emavwap-state.json.
// Влезот и излезот се бележат по цената во моментот на пораката. Стопот е нарачка, па се бележи по својата цена.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {session, signal, follow, nyParts, FEE, MS1, STOP, LAST_ENTRY} from './emavwap-logic.mjs';

const SYM = 'QQQ', STATE = new URL('./emavwap-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#emavwap';
const TAG = '〰️ 9 EMA × VWAP · QQQ (3 мин)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: KEY} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('9 EMA × VWAP: нема Telegram податоци.'); process.exit(0); }
if (!KEY) { console.log('9 EMA × VWAP: нема TWELVEDATA_KEY.'); process.exit(0); }

const fmt = p => p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + '%'; };
const sign = (x, d = 1) => (x >= 0 ? '+' : '') + x.toFixed(d).replace('.', ',');
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function send(text) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return; if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true}); throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await sleep(3000 * i); } } }
async function load() {
  for (let a = 1; a <= 3; a++) {
    try {
      const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${SYM}&interval=1min&outputsize=1000&timezone=UTC&order=asc&apikey=${KEY}`, {signal: AbortSignal.timeout(20000)});
      const j = await r.json();
      if (j.status === 'ok' && Array.isArray(j.values)) return j.values.map(v => ({t: Date.parse(v.datetime.replace(' ', 'T') + 'Z'), o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: +(v.volume || 0)})).sort((x, y) => x.t - y.t);
      console.log(`9 EMA × VWAP: ${j.message || r.status}`.slice(0, 160));
      if (!/minute/i.test(j.message || '')) return null; // дневен лимит или друга грешка: не повторувај
      if (a < 3) await sleep(20000);
    } catch (e) { console.log(`9 EMA × VWAP: грешка ${e.message}`); if (a < 3) await sleep(4000); }
  }
  return null;
}

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.last ||= 0;
let dirty = !existsSync(STATE), sent = 0;
const save = () => { S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); };
const totals = () => { const h = S.history, w = h.filter(x => x.rNet > 0).length;
  return `📊 9 EMA × VWAP досега: ${w} во плус, ${h.length - w} во минус · ${sign(h.reduce((s, x) => s + x.rNet, 0))}R со трошоци`; };

const n0 = nyParts(Date.now()), wd = new Date(n0.date + 'T12:00:00Z').getUTCDay();
const fresh = wd > 0 && wd < 6 && n0.min >= 576 && n0.min < LAST_ENTRY;
if (!fresh && !S.open.length) { if (dirty) save(); console.log('9 EMA × VWAP: нема што да се проверува сега.'); process.exit(0); }
const all = await load(); if (!all) { if (dirty) save(); process.exit(0); }
const now = Date.now(), n = nyParts(now), seen = session(all.filter(b => b.t <= now)), s1 = seen.filter(b => b.t + MS1 <= now), px = seen.at(-1)?.c;
const late = !s1.length || s1.at(-1).date !== n.date || now - (s1.at(-1).t + MS1) > 6 * MS1; // без свежа цена нема влез ни излез по пазар

// 1) следење на отворената позиција
const cur = S.open[0];
if (cur) {
  const ended = n.date > cur.date || n.min >= 960, has = s1.some(b => b.date === cur.date);
  const f = has && (ended || !late) ? follow(s1, cur, px, now, ended) : null;
  if (f) {
    const long = cur.dir === 1, head = `${SYM} · ${long ? 'LONG' : 'SHORT'}`, r = cur.dir * (f.exit / cur.entry - 1) / STOP, rNet = r - FEE / STOP, pct = cur.dir * (f.exit / cur.entry - 1) * 100;
    S.open = []; dirty = true;
    S.history.push({coin: SYM, dir: cur.dir, entry: cur.entry, exit: f.exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res: f.res, openedAt: cur.at, closedAt: f.at});
    S.history = S.history.slice(-400); save();
    const line = f.ema ? `🚪 ИЗЛЕЗ · ${head}\nСвеќа затвори ${long ? 'под' : 'над'} 9 EMA. Цена сега: $${fmt(f.exit)} (${sign(pct, 2)}%)`
      : f.res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(f.exit)} (${sign(pct, 2)}%)` : `⏰ ${head}\nЗатворен на крај на берзанскиот ден: $${fmt(f.exit)} (${sign(pct, 2)}%)`;
    await send(`${TAG}\n${line}\n${sign(r)}R · со трошоци ${sign(rNet)}R\nВлез беше: $${fmt(cur.entry)} · ${when(cur.at)}\n\n${totals()}`); sent++;
  } else if (!has && now - cur.at > 4 * 864e5) { S.open = []; dirty = true; }
}

// 2) нов сигнал: една позиција одеднаш, секој сигнал се праќа еднаш
if (fresh && !S.open.length) {
  const vol = s1.some(b => b.date === n.date && b.v > 0);
  if (late || !vol) console.log('9 EMA × VWAP: податоците доцнат или нема волумен, прескокнувам.');
  else { const s = signal(s1, n.date, n.min, now);
    if (s && s.at > S.last) {
      const long = s.dir === 1, stop = +(px * (1 - s.dir * STOP)).toFixed(2);
      S.last = s.at; S.open = [{coin: SYM, date: n.date, dir: s.dir, entry: px, stop, at: now}]; dirty = true; save(); // прво запамти, за да не се прати двапати
      await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${SYM}`, `Влез: околу $${fmt(px)} · 📨 ${when(now)}`,
        `Стоп: $${fmt(stop)} (${chg(px, stop)}) · цел нема`, `Излез: кога 3-мин свеќа ќе затвори ${long ? 'под' : 'над'} 9 EMA, или во 16:00. Ботот проверува на 15 мин, па пораката за излез може да доцни.`, '',
        `Зошто: 9 EMA ($${fmt(s.e)}) е ${long ? 'над' : 'под'} VWAP ($${fmt(s.w)}), а свеќата затвори ${long ? 'над' : 'под'} двете ($${fmt(s.c)}, ${when(s.at)}).`, '',
        '⚠️ НЕГАТИВЕН ТЕСТ, само за следење: QQQ 2024–2026, 1.017 трејдови, 37% во плус, просек −0,09R со трошоци (вкупно −87R). Немој да тргуваш со вистински пари врз ова.',
        SITE, 'Едукативна анализа, не финансиски совет.'].join('\n')); sent++;
    } }
}
if (dirty) save();
console.log(`9 EMA × VWAP: испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
