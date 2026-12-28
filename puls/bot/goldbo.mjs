// Пулс · петнаесетти дел: „Злато пробив 15 мин“ (XAU/USD). Експеримент со умерен доказ.
// Сигнал (затворена 15 мин свеќа): цената затвора над највисокото (LONG) или под најниското (SHORT) од претходните 96 свеќи (24 часа работно време).
// Следењето (статистиката) влегува на отворање на следната свеќа, а корисникот влегува веднаш по пораката. Стоп 2×ATR(14), цел 4× ризикот, најмногу 96 свеќи. Една позиција одеднаш. Состојба: goldbo-state.json.
// Податоците на давателот (Twelve Data) имаат лажни викенд-свеќи: овде се користат само свеќи од понеделник до петок (петок до 21:00 UTC), исто како во тестот.
// Тест: research/gold-donchian-*.mjs (резултати во research/gold-donchian-*-results.txt).
import {sizeLine, partRisk} from '../size.mjs';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';

const SYM = 'XAU/USD', MS = 9e5, DAY = 864e5, N = 96, HOLD = 96, SK = 2, TG = 4, FEE_USD = 0.35, FRESH = 15 * 6e4;
const STATE = new URL('./goldbo-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#goldbo';
const TAG = '🥇 ЗЛАТО · пробив 24 ч (15 мин)';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: KEY} = process.env;
if (TEST === 'true') process.exit(0);
if (!TOKEN || !CHAT) { console.log('Злато пробив: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(2).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
const money = x => '$' + x.toFixed(2).replace('.', ',');
function when(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
async function send(text) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return; if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true}); throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); } } }

// Пазарот е затворен: сабота, недела, петок од 21:00 UTC. Тогаш не повикуваме API (штедиме кредити) и немаме што да проверуваме.
const closedAt = t => { const d = new Date(t), w = d.getUTCDay(); return w === 6 || w === 0 || (w === 5 && d.getUTCHours() >= 21); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function load() {
  if (!KEY) { console.log('Злато пробив: нема TWELVEDATA_KEY.'); return null; }
  for (let a = 1; a <= 3; a++) {
    try {
      const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(SYM)}&interval=15min&outputsize=500&timezone=UTC&order=asc&apikey=${KEY}`, {signal: AbortSignal.timeout(20000)});
      const j = await r.json();
      if (j.status === 'ok' && Array.isArray(j.values)) {
        const now = Date.now();
        const all = j.values.map(v => ({t: Date.parse(v.datetime.replace(' ', 'T') + 'Z'), o: +v.open, h: +v.high, l: +v.low, c: +v.close})).sort((x, y) => x.t - y.t);
        // само затворени свеќи од работни часови (без лажните викенд-свеќи); последната свеќа во тек ја дава тековната цена
        const bars = all.filter(b => b.t + MS <= now && !closedAt(b.t)), cur = all.find(b => b.t <= now && now < b.t + MS);
        bars.live = cur ? cur.c : null;
        return bars;
      }
      console.log(`Злато пробив: ${j.message || r.status}`.slice(0, 160));
      if (!/minute/i.test(j.message || '')) return null; // дневен лимит или друга грешка: не повторувај
      if (a < 3) await sleep(20000);
    } catch (e) { console.log(`Злато пробив: грешка ${e.message}`); if (a < 3) await sleep(4000); }
  }
  return null;
}
function atr(k, p = 14) { const a = Array(k.length).fill(null); let s = 0;
  for (let i = 1; i < k.length; i++) { const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c));
    if (i <= p) { s += tr; if (i === p) a[i] = s / p; } else a[i] = (a[i - 1] * (p - 1) + tr) / p; }
  return a; }

let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.seen ||= {}; S.busyT ||= 0;
let dirty = !existsSync(STATE);
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 Злато пробив досега: ${w} цел, ${l} стоп, ${h.length - w - l} истечени · ${sign(h.reduce((s, x) => s + (x.rNet ?? x.r), 0))}R со провизии`; };

if (closedAt(Date.now())) { if (dirty) writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); console.log('Злато пробив: пазарот е затворен.'); process.exit(0); }
const sinceClose = Date.now() % MS; // 15-мин граници се на :00, :15, :30, :45 UTC
if (sinceClose < 25000) await sleep(25000 - sinceClose); // дај му на давателот време да ја заврши затворената свеќа
const k = await load();
if (!k || k.length < N + 20) { console.log('Злато пробив: нема доволно податоци.'); if (dirty) writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); process.exit(0); }
const n = k.length, A = atr(k);
let sent = 0;

// 1) отворена позиција: провери стоп/цел/истекување на сите затворени свеќи по сигналната
for (const o of [...S.open]) {
  const i = k.findIndex(b => b.t === o.t);
  if (i < 0) { if (Date.now() - o.at > 4 * DAY) { S.open = S.open.filter(x => x !== o); dirty = true; console.log('Злато пробив: старата позиција е тргната (нема свеќи).'); } continue; }
  if (i + 1 >= n) continue;
  const entry = k[i + 1].o, risk = SK * o.atr, stop = entry - o.dir * risk, tgt = entry + o.dir * TG * risk;
  let res = null, exit = null, j = i + 1;
  for (; j < n; j++) { const b = k[j];
    if (o.dir === 1 ? b.l <= stop : b.h >= stop) { res = 'loss'; exit = stop; break; }
    if (o.dir === 1 ? b.h >= tgt : b.l <= tgt) { res = 'win'; exit = tgt; break; }
    if (j >= i + 1 + HOLD) { res = 'expired'; exit = b.c; break; } }
  if (o.entry !== entry || o.stop !== stop || o.tgt !== tgt) { o.entry = entry; o.stop = stop; o.tgt = tgt; dirty = true; }
  if (!res) continue;
  const r = o.dir * (exit - entry) / risk, rNet = r - FEE_USD / risk, pct = o.dir * (exit / entry - 1) * 100;
  S.open = S.open.filter(x => x !== o); S.busyT = k[j].t; dirty = true;
  S.history.push({coin: SYM, dir: o.dir, entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, openedAt: o.at, closedAt: Math.min(k[j].t + MS, Date.now())});
  S.history = S.history.slice(-400);
  const head = `${SYM} · 15 мин · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
  const line = res === 'win' ? `🎯 ${head}\nСтигна целта (4R): ${fmt(exit)} (${sign(pct)}%)` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: ${fmt(exit)} (${sign(pct)}%)`
    : `⏰ ${head}\nИстече по ${HOLD} свеќи (24 ч работно време). Затворен на ${fmt(exit)} (${sign(pct)}%)`;
  await send(`${TAG}\n${line}\n${sign(r)}R · со провизија ${sign(rNet)}R\nВлез беше: ${fmt(entry)} · сигнал од ${when(o.t + MS)}\n\n${totals()}`); sent++;
}

// 2) нов сигнал: само на последната затворена свеќа и само ако е свеж (најмногу 15 мин по затворањето: со влез 15 мин доцна тестот е уште +, со 30 мин доцна предноста речиси ја нема)
for (const i of [n - 1]) {
  const b = k[i], id = String(b.t);
  if (S.seen[id] || i < N + 1 || A[i] == null || b.t <= S.busyT || Date.now() - (b.t + MS) > FRESH) continue;
  let hi = -Infinity, lo = Infinity; for (let j = i - N; j < i; j++) { hi = Math.max(hi, k[j].h); lo = Math.min(lo, k[j].l); }
  const d = b.c > hi ? 1 : b.c < lo ? -1 : 0;
  if (!d) continue;
  if (S.open.length) { console.log('Злато пробив: веќе има отворена позиција'); continue; }
  S.seen[id] = 1; dirty = true;
  const R = SK * A[i], entry = b.c, stop = entry - d * R, tgt = entry + d * TG * R, feeR = FEE_USD / R, long = d === 1;
  const late = Math.max(0, Math.round((Date.now() - (b.t + MS)) / 6e4)), live = k.live;
  const nowLine = live && isFinite(live) ? `Сега на пазарот: околу ${fmt(live)} (${live >= entry ? '+' : '−'}${money(Math.abs(live - entry))} од референтната) · закаснување ~${late} мин` : `Закаснување од затворањето на свеќата: ~${late} мин`;
  await send([TAG, `${long ? '🟢 LONG' : '🔴 SHORT'} · ${SYM} · 15 мин`,
    `Влез: околу ${fmt(entry)} · вовлези веднаш на пазарна цена (свеќата се затвори ${when(b.t + MS)} њујоршко време)`, `📨 Испратено: ${when(Date.now())}`, nowLine,
    `Стоп: ${fmt(stop)} (${chg(entry, stop)}, ${money(R)}) · 2×ATR`, sizeLine(entry, stop, partRisk('goldbo')), `Цел: ${fmt(tgt)} (${chg(entry, tgt)}, ${money(TG * R)}) · 4× ризикот`,
    `⏱ Брзината е важна: влези што побрзо, најдоцна 15 мин од затворањето на свеќата. Ако цената веќе го минала стопот или целта, прескокни го сигналот.`, `Ризик 0,25% од сметката · провизијата изнесува ${feeR.toFixed(2).replace('.', ',')}R · најмногу 96 свеќи (24 часа работно време, викендот не се брои).`, '',
    `Зошто: цената затвори ${long ? 'над највисокото' : 'под најниското'} од последните 24 часа (${fmt(long ? hi : lo)}), односно пробив во насока на моментумот.`, '',
    '⚠️ Експеримент: тест на 1,5 година 15-мин податоци за злато, само работни свеќи, со провизии: ~28% погодоци, просек +0,20R по трговија (интервал +0,02…+0,39), ~6 сигнали неделно. Скриени 30% +32R, со 2× провизии +90R, со 4× +62R, со влез 15 мин доцна +75R, но со 30 мин доцна само +23R, 6 од 7 квартали во плус. Најголем пад −23R, серија до 14 загуби по ред, 72% од трговиите губат. Само злато (EUR/USD и GBP/USD немаат предност), а периодот имал огромни трендови: во мирен пазар ќе е послабо.',
    SITE, 'Едукативна анализа, не финансиски совет.'].join('\n'));
  S.open.push({coin: SYM, dir: d, atr: A[i], t: b.t, at: Date.now()}); sent++;
}
const cut = Date.now() - 4 * DAY; for (const id of Object.keys(S.seen)) if (+id < cut) { delete S.seen[id]; dirty = true; }
if (dirty) { S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); }
console.log(`Злато пробив: свеќи ${n}, испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);
