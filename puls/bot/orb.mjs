// Пулс · четврти дел: пробив на отворениот опсег на акции (15 мин). Експеримент.
// Логика: orb-logic.mjs. Посебна состојба: orb-state.json.
import {readFileSync, writeFileSync} from 'node:fs';
import {STOCKS, loadStock} from './stocks.mjs';
import {sessions, signalIn, outcome, nyParts, FEE, RR} from './orb-logic.mjs';

const STATE = new URL('./orb-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#orb';
const TAG = '🟠 ОПСЕГ · акции (15 мин)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Опсег: нема Telegram податоци.'); process.exit(0); }
const fmt = p => p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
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
let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {};
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Опсег досега: ${w} погодоци, ${l} стопови, ${h.length - w - l} затворени на крај на ден · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

let ok = 0, sent = 0;
for (const sym of STOCKS) {
  const k = loadStock(sym, '15m'); if (!k || k.length < 100) { console.log(`Опсег ${sym}: нема 15м податоци`); continue; } ok++;
  const days = sessions(k), dates = [...days.keys()].slice(-2);
  for (const date of dates) {
    const bars = days.get(date), id = `${sym}|${date}`, g = signalIn(bars);
    const o = S.open.find(x => x.id === id);
    if (o) { // следење
      const gg = {...g, i: g.i}; const res = g ? outcome(bars, {...g, entry: o.entry, stop: o.stop, tgt: o.tgt, dir: o.dir}) : null;
      if (res) {
        const risk = Math.abs(o.entry - o.stop), r = res.r, rNet = r - FEE / (risk / o.entry), pct = o.dir * (res.exit / o.entry - 1) * 100, closedAt = res.at + 9e5;
        S.open = S.open.filter(x => x !== o);
        S.history.push({id, coin: sym, dir: o.dir, entry: o.entry, exit: res.exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res: res.res, openedAt: o.at, closedAt});
        S.history = S.history.slice(-400);
        const head = `${sym} (акција) · 15 мин · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
        const line = res.res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(res.exit)} (${sign(pct)}%) · ${sign(r)}R`
          : res.res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(res.exit)} (${sign(pct)}%) · ${sign(r)}R`
          : `⏰ ${head}\nЗатворен на крај на берзанскиот ден: $${fmt(res.exit)} (${sign(pct)}%) · ${sign(r)}R`;
        await send(`${TAG}\n${line}\nСо провизии: ${sign(rNet)}R\nВлез: $${fmt(o.entry)} · ${when(o.at)}\nЗатворен: ${when(closedAt)}\n\n${totals()}`); sent++;
      }
      continue;
    }
    if (NEW_OFF) continue; // исклучено 22.12.2026: нема нови сигнали, отворените се следат до затворање
    if (!g || S.seen[id]) continue;
    S.seen[id] = 1;
    const at = g.at + 9e5;
    if (Date.now() - at > 35 * 6e4) { console.log(`Опсег ${sym}: сигналот е стар (${when(at)})`); continue; }
    const long = g.dir === 1, risk = Math.abs(g.entry - g.stop), feeR = FEE / (risk / g.entry);
    await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${sym} (акција) · 15 мин`,
      `Влез: околу $${fmt(g.entry)} · 🕒 ${when(at)} (њујоршко време)`, `📨 Испратено: ${when(Date.now())}`,
      `Стоп: $${fmt(g.stop)} (${chg(g.entry, g.stop)}) · ${long ? 'дното' : 'врвот'} на опсегот`,
      `Цел: $${fmt(g.tgt)} (${chg(g.entry, g.tgt)}) · ${RR}× ризикот`,
      `Провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R · ако не стигне цел или стоп, излез на крајот на денот (15:45)`, '',
      `Зошто: првите 30 минути (9:30–10:00) опсегот беше $${fmt(g.lo)} – $${fmt(g.hi)}, а 15-мин свеќата затвори ${long ? 'над врвот' : 'под дното'}.`,
      `Не важи ако цената ${long ? 'падне под' : 'се качи над'} $${fmt(g.stop)}.`, '',
      '⚠️ Недоказан експеримент: тестот има само 37 берзански дена (137 сигнали) и е околу нула со провизии (−2,9R). Само LONG −12,6R, само SHORT +9,7R. Немој да тргуваш со вистински пари врз ова.',
      SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
    S.open.push({id, coin: sym, dir: g.dir, entry: g.entry, stop: g.stop, tgt: g.tgt, at}); sent++;
  }
}
const cut = Date.now() - 5 * 864e5;
for (const id of Object.keys(S.seen)) if (Date.parse(id.split('|')[1]) < cut) delete S.seen[id];
S.updated = new Date().toISOString();
writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Опсег: проверени ${ok}/${STOCKS.length}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
