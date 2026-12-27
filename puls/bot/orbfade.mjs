// Пулс · шеснаесетти дел: „Лажен пробив QQQ“ (првите 15 мин). Експеримент со НЕГАТИВЕН тест, само за следење.
// Логика: orbfade-logic.mjs. Тест: research/orbfade-qqq.mjs. Состојба: orbfade-state.json.
// S.order = пратена нарачка што чека влез (до 10:30), S.open = влезена позиција, S.history = затворени.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {sessions, setup, already, follow, nyParts, FEE, MS5, UNTIL} from './orbfade-logic.mjs';

const SYM = 'QQQ', STATE = new URL('./orbfade-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#orbfade';
const TAG = '🪤 ЛАЖЕН ПРОБИВ · QQQ (5 мин)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: KEY} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Лажен пробив: нема Telegram податоци.'); process.exit(0); }
if (!KEY) { console.log('Лажен пробив: нема TWELVEDATA_KEY.'); process.exit(0); }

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
      const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${SYM}&interval=5min&outputsize=400&timezone=UTC&order=asc&apikey=${KEY}`, {signal: AbortSignal.timeout(20000)});
      const j = await r.json();
      if (j.status === 'ok' && Array.isArray(j.values)) return j.values.map(v => ({t: Date.parse(v.datetime.replace(' ', 'T') + 'Z'), o: +v.open, h: +v.high, l: +v.low, c: +v.close})).sort((x, y) => x.t - y.t);
      console.log(`Лажен пробив: ${j.message || r.status}`.slice(0, 160));
      if (!/minute/i.test(j.message || '')) return null; // дневен лимит или друга грешка: не повторувај
      if (a < 3) await sleep(20000);
    } catch (e) { console.log(`Лажен пробив: грешка ${e.message}`); if (a < 3) await sleep(4000); }
  }
  return null;
}

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {}; S.order ||= null;
let dirty = !existsSync(STATE), sent = 0;
const save = () => { S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); };
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Лажен пробив досега: ${w} цел, ${l} стоп, ${h.length - w - l} крај на ден · ${sign(h.reduce((s, x) => s + x.rNet, 0))}R со трошоци`; };

const start = nyParts(Date.now()), wd = new Date(start.date + 'T12:00:00Z').getUTCDay();
const fresh = wd > 0 && wd < 6 && start.min >= 590 && start.min < UNTIL - 5 && !S.seen[start.date];
if (!fresh && !S.order && !S.open.length) { if (dirty) save(); console.log('Лажен пробив: нема што да се проверува сега.'); process.exit(0); }
const all = await load(); if (!all) { if (dirty) save(); process.exit(0); }
const now = Date.now(), n = nyParts(now), closed = sessions(all.filter(b => b.t + MS5 <= now)), live = sessions(all.filter(b => b.t <= now));

// 1) следење на нарачката / отворената позиција
const cur = S.open[0] || S.order;
if (cur) {
  const bars = closed.get(cur.date), ended = n.date > cur.date || n.min >= 965, long = cur.dir === 1, head = `${SYM} · ${long ? 'LONG' : 'SHORT'}`;
  if (!bars) { if (now - cur.at > 4 * 864e5) { S.open = []; S.order = null; dirty = true; } }
  else {
    const f = follow(bars, cur, cur.at, ended);
    if (f.state === 'none') { S.order = null; dirty = true; console.log('Лажен пробив: нарачката истече без влез.'); }
    else if (f.state === 'open' && S.order) {
      S.order = null; S.open = [{...cur, coin: SYM, entry: f.entry, filledAt: f.filledAt}]; dirty = true; save();
      await send(`${TAG}\n▶️ ${head}\nНарачката влезе: $${fmt(f.entry)} · ${when(f.filledAt)}\nСтоп: $${fmt(cur.stop)} · Цел: $${fmt(cur.tgt)}`); sent++;
    } else if (f.state === 'done') {
      const rNet = f.r - FEE / (f.risk / f.entry), pct = cur.dir * (f.exit / f.entry - 1) * 100;
      S.order = null; S.open = []; dirty = true;
      S.history.push({coin: SYM, dir: cur.dir, entry: f.entry, exit: f.exit, r: +f.r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res: f.res, openedAt: f.filledAt, closedAt: f.at + MS5});
      S.history = S.history.slice(-400); save();
      const line = f.res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(f.exit)} (${sign(pct, 2)}%)` : f.res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(f.exit)} (${sign(pct, 2)}%)`
        : `⏰ ${head}\nЗатворен на крај на берзанскиот ден: $${fmt(f.exit)} (${sign(pct, 2)}%)`;
      await send(`${TAG}\n${line}\n${sign(f.r)}R · со трошоци ${sign(rNet)}R\nВлез беше: $${fmt(f.entry)} · ${when(f.filledAt)}\n\n${totals()}`); sent++;
    }
  }
}

// 2) нова нарачка: најмногу една дневно, само додека средината уште не е допрена
if (fresh && n.date === start.date && n.min < UNTIL - 5 && !S.order && !S.open.length) {
  const bars = closed.get(n.date), s = bars && setup(bars);
  if (bars && now - (bars.at(-1).t + MS5) > 12 * 6e4) console.log('Лажен пробив: податоците доцнат, прескокнувам.');
  else if (s) {
    S.seen[n.date] = 1; dirty = true;
    if (already(s, live.get(n.date), now)) console.log('Лажен пробив: средината веќе е допрена, нема порака.');
    else {
      const long = s.dir === 1, risk = Math.abs(s.stop - s.mid), px = live.get(n.date).at(-1).c;
      S.order = {date: n.date, ...s, at: now}; save(); // прво запамти, за да не се прати двапати
      await send([TAG, `⏳ НАРАЧКА ШТО ЧЕКА · ${long ? '🟢 LONG' : '🔴 SHORT'} · ${SYM}`,
        `Влез: само ако цената ${long ? 'се качи до' : 'падне до'} $${fmt(s.mid)} (${long ? 'buy stop' : 'sell stop'}) · сега е околу $${fmt(px)}`,
        `Важи до 10:30 њујоршко време. Ако не влезе дотогаш, откажи ја.`, `📨 Испратено: ${when(now)}`,
        `Стоп: $${fmt(s.stop)} (${chg(s.mid, s.stop)}) · Цел: $${fmt(s.tgt)} (${chg(s.mid, s.tgt)}) · 1:1`,
        `Инаку излез на крајот на денот (16:00) · трошокот е ~${(FEE / (risk / s.mid)).toFixed(2).replace('.', ',')}R`, '',
        `Зошто: првите 15 минути опсегот беше $${fmt(s.lo)} – $${fmt(s.hi)}, а цената проби ${long ? 'надолу' : 'нагоре'}. Ако брзо се врати на средината, пробивот можеби е лажен.`, '',
        '⚠️ НЕГАТИВЕН ТЕСТ, само за следење: 2016–2026, 581 трејд, 52% погодоци, просек −0,07R со трошоци (вкупно −43R). Немој да тргуваш со вистински пари врз ова.',
        SITE, 'Едукативна анализа, не финансиски совет.'].join('\n')); sent++;
    }
  }
}
for (const d of Object.keys(S.seen)) if (Date.parse(d) < now - 5 * 864e5) { delete S.seen[d]; dirty = true; }
if (dirty) save();
console.log(`Лажен пробив: испратени ${sent}, нарачка ${S.order ? 1 : 0}, отворени ${S.open.length}, затворени ${S.history.length}.`);
