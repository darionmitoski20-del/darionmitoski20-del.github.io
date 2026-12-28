// Пулс · трет дел: 🤖 AI анализа (OpenAI)
// На секои 4 часа (по затворање на 4-часовната свеќа) AI агентот ги анализира 5-те коини (BTC, ETH, SOL, BNB, XRP):
// свеќи 4ч и 1д, индикатори, што велат Пулс и Милош, и свежи вести (пребарување на интернет).
// За секоја коина: LONG / SHORT / ЧЕКАЈ со влез, стоп, цел и објаснување на македонски.
// Неговите сигнали се следат до цел или стоп во ai-state.json, одделно од Пулс и Милош.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators, verdict} from './logic.mjs';

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];   // AI анализира само 5 најликвидни коини
const H4 = 144e5, MAX_BARS = 42, FEE = 0.002, MIN_RR = 1.5, MAX_NEW = 3;   // 42 свеќи по 4 ч = 7 дена
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./ai-state.json', import.meta.url);
const MILOS = new URL('./milos-state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/#ai';
const TAG = '🤖 AI АНАЛИЗА';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, OPENAI_API_KEY: KEY} = process.env;
const MODEL = process.env.OPENAI_MODEL || 'gpt-6.3-astra';
if (TEST === 'true') process.exit(0);
if (!KEY) { console.log('AI: нема OPENAI_API_KEY во GitHub Secrets, се прескокнува.'); process.exit(0); }
if (!TOKEN || !CHAT) { console.log('AI: нема Telegram податоци.'); process.exit(0); }

const fmt = p => p >= 1 ? p.toLocaleString('en-US', {minimumFractionDigits: p >= 100 ? 2 : 4, maximumFractionDigits: p >= 100 ? 2 : 4})
  : p.toLocaleString('en-US', {minimumSignificantDigits: 4, maximumSignificantDigits: 4});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
const r4 = x => +(+x).toPrecision(5);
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
async function send(text) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text: text.slice(0, 4000), disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
      if (r.ok) return;
      if (r.status < 500) throw Object.assign(new Error('Telegram: ' + r.status), {fatal: true});
      throw new Error('Telegram: ' + r.status);
    } catch (e) { if (e.fatal || i === 3) throw e; await new Promise(r => setTimeout(r, 3000 * i)); }
  }
}

let S = {};
try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= []; S.latest ||= {};
let milos = {open: []};
try { milos = JSON.parse(readFileSync(MILOS, 'utf8')); } catch {}
const totals = () => { const h = S.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  return `📊 AI досега: ${w} погодоци, ${l} стопови · ${h.length ? Math.round(w / h.length * 100) : 0}% · ${sign(h.reduce((s, x) => s + x.rNet, 0))}R со провизии`; };

// ---- 1) податоци и следење на отворените AI сигнали (секое пуштање) ----
const data = {};
let sent = 0;
for (const coin of COINS) {
  const k = await load(coin, '4h'); if (!k || k.length < 250) { console.log(`AI ${coin}: нема 4ч`); continue; }
  data[coin] = {k};
  for (const o of S.open.filter(x => x.coin === coin)) {
    let res = null, exit = null, at = o.last;
    for (const b of k) { if (b.t <= o.last) continue; o.bars++; at = b.t;
      if (o.dir === 1 ? b.l <= o.stop : b.h >= o.stop) { res = 'loss'; exit = o.stop; break; }
      if (o.dir === 1 ? b.h >= o.tgt : b.l <= o.tgt) { res = 'win'; exit = o.tgt; break; }
      if (o.bars >= MAX_BARS) { res = 'expired'; exit = b.c; break; } }
    o.last = at; if (!res) continue;
    const risk = Math.abs(o.entry - o.stop) / o.entry, r = o.dir * (exit - o.entry) / Math.abs(o.entry - o.stop);
    const rNet = r - FEE / risk, pct = o.dir * (exit / o.entry - 1) * 100, closedAt = Math.min(at + H4, Date.now());
    S.open = S.open.filter(x => x !== o);
    S.history.push({coin, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), pct: +pct.toFixed(2), res, conf: o.conf, openedAt: o.at, closedAt});
    S.history = S.history.slice(-300);
    const head = `${coin}/USDT · 4 ч · ${o.dir === 1 ? 'LONG' : 'SHORT'}`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%)` : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%)`
      : `⏰ ${head}\nИстече по 7 дена. Затворен на $${fmt(exit)} (${sign(pct)}%)`;
    await send(`${TAG}\n${line} · ${sign(rNet)}R со провизии\nВлез: $${fmt(o.entry)} · ${when(o.at, false)}\nЗатворен: ${when(closedAt, false)} (траеше ${dur(closedAt - o.at)})\n\n${totals()}`);
    sent++;
  }
}

// ---- 2) нова анализа: еднаш по секоја нова 4-часовна свеќа ----
const bar = Math.max(...Object.values(data).map(d => d.k.at(-1).t));
if (!isFinite(bar) || S.lastBar === bar) { save(); process.exit(0); }

const pulsState = (() => { try { return JSON.parse(readFileSync(new URL('./state.json', import.meta.url), 'utf8')); } catch { return {open: []}; } })();
const lines = [];
for (const [coin, d] of Object.entries(data)) {
  const A = indicators(d.k), n = d.k.length - 1, v = verdict(A, n);
  const daily = [];  // дневни свеќи од 4ч (последни 30 дена)
  for (let i = d.k.length - 180; i < d.k.length; i += 6) { const s = d.k.slice(i, i + 6); if (s.length < 6) break;
    daily.push([r4(s[0].o), r4(Math.max(...s.map(x => x.h))), r4(Math.min(...s.map(x => x.l))), r4(s[5].c)]); }
  const last = d.k.slice(-42).map(b => [r4(b.o), r4(b.h), r4(b.l), r4(b.c), Math.round(b.v)]);
  lines.push({coin, price: r4(A.c[n]), ema20: r4(A.e20[n]), ema50: r4(A.e50[n]), ema200: r4(A.e200[n]), rsi: +A.r[n].toFixed(1),
    macdHist: r4(A.hist[n]), atr: r4(A.a[n]), adx: +A.adx[n].toFixed(1),
    pulse_verdict: v.dir === 1 ? 'LONG' : v.dir === -1 ? 'SHORT' : 'WAIT',
    pulse_open: pulsState.open.filter(o => o.coin === coin).map(o => `${o.tf} ${o.dir === 1 ? 'LONG' : 'SHORT'} @${r4(o.entry)}`),
    milos_open: (milos.open || []).filter(o => o.coin === coin).map(o => `${o.tf} ${o.dir === 1 ? 'LONG' : 'SHORT'} @${r4(o.entry)}`),
    candles_4h_last7d_OHLCV: last, candles_1d_last30d_OHLC: daily});
}

const schema = {type: 'object', additionalProperties: false, required: ['market', 'news', 'coins'], properties: {
  market: {type: 'string', description: 'Општа слика на крипто пазарот, 2-3 реченици на македонски (кирилица).'},
  news: {type: 'string', description: 'Најважните вести и настани (макро, Фед, CPI, регулатива, хакови) од последните 48 ч и наредните 7 дена, на македонски, кратко.'},
  coins: {type: 'array', items: {type: 'object', additionalProperties: false,
    required: ['coin', 'action', 'entry', 'stop', 'target', 'confidence', 'reason', 'invalid_if'],
    properties: {
      coin: {type: 'string', enum: COINS},
      action: {type: 'string', enum: ['LONG', 'SHORT', 'WAIT']},
      entry: {type: 'number', description: 'Тековната цена (влез по затворање на свеќата). За WAIT: тековната цена.'},
      stop: {type: 'number', description: 'Стоп-лос. За WAIT: 0.'},
      target: {type: 'number', description: 'Цел. За WAIT: 0.'},
      confidence: {type: 'integer', minimum: 0, maximum: 100},
      reason: {type: 'string', description: 'Зошто, 1-2 реченици на македонски (кирилица), со конкретни нивоа.'},
      invalid_if: {type: 'string', description: 'Кога идејата не важи, кратко на македонски.'}}}}}};

const system = `Ти си внимателен крипто аналитичар за свинг трејдинг на 4-часовна рамка (траење до 7 дена).
Имаш свеќи, индикатори и што велат две механички стратегии (Пулс = тренд, Милош = лажни пробиви на ликвидност).
Пребарај на интернет свежи вести за крипто пазарот и макро настани (Фед, инфлација, регулатива, хакови, ETF текови) пред да одлучиш.
Правила:
- Давај LONG или SHORT само кога имаш јасна предност; инаку WAIT. WAIT е сосема во ред и е најчест одговор.
- Стопот мора да е на логично место (зад структура), не потесен од 1×ATR. Целта мора да е најмалку 1.5 пати подалеку од стопот.
- Провизиите се 0.2% по трејд, па избегнувај многу тесни стопови.
- Коините се движат заедно со BTC: не давај ист сигнал на многу коини само затоа што BTC се движи.
- Ако наскоро има голем настан (Фед, CPI), биди повнимателен.
- Пишувај на македонски јазик, кирилица, едноставно и кратко.`;
const user = `Време сега (UTC): ${new Date().toISOString()}\nПодатоци (JSON):\n${JSON.stringify(lines)}`;

let out;
try {
  const r = await fetch('https://api.openai.com/v1/responses', {method: 'POST', signal: AbortSignal.timeout(240000),
    headers: {'Authorization': `Bearer ${KEY}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({model: MODEL, tools: [{type: 'web_search', search_context_size: 'low'}],
      input: [{role: 'system', content: system}, {role: 'user', content: user}],
      text: {format: {type: 'json_schema', name: 'puls_ai_analysis', strict: true, schema}}})});
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${j.error?.message || ''}`);
  const txt = (j.output || []).filter(x => x.type === 'message').flatMap(x => x.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  out = JSON.parse(txt);
  console.log(`AI: модел ${MODEL}, токени ${j.usage?.total_tokens ?? '?'}`);
} catch (e) {
  console.log('AI: грешка од OpenAI:', e.message);
  if (/401|invalid_api_key|Incorrect API key/.test(e.message)) await send(`${TAG}\n⚠️ OpenAI клучот не е точен. Провери го OPENAI_API_KEY во GitHub Secrets.`);
  if (/429|quota|billing/i.test(e.message)) await send(`${TAG}\n⚠️ OpenAI одби: нема доволно кредит или е преминат лимитот. Провери Billing на platform.openai.com.`);
  save(); process.exit(0);
}
S.lastBar = bar;

// ---- 3) провери ги предлозите и прати ----
const at = bar + H4, ideas = [];
for (const c of out.coins) {
  const d = data[c.coin]; if (!d) continue;
  const price = d.k.at(-1).c, atr = indicators(d.k).a.at(-1);
  S.latest[c.coin] = {action: c.action, conf: c.confidence, reason: c.reason, at};
  if (c.action === 'WAIT') continue;
  const dir = c.action === 'LONG' ? 1 : -1, entry = price, stop = +c.stop, tgt = +c.target;
  const risk = Math.abs(entry - stop), rr = Math.abs(tgt - entry) / risk;
  let why = '';
  if (dir === 1 ? !(stop < entry && tgt > entry) : !(stop > entry && tgt < entry)) why = 'стоп/цел на погрешна страна';
  else if (risk < 0.8 * atr) why = 'стопот е потесен од ATR';
  else if (rr < MIN_RR) why = `ризик/добивка ${rr.toFixed(1)} < ${MIN_RR}`;
  else if (S.open.some(o => o.coin === c.coin)) why = 'веќе има отворен AI сигнал';
  if (why) { console.log(`AI ${c.coin} ${c.action} отфрлен: ${why}`); S.latest[c.coin].note = 'отфрлен: ' + why; continue; }
  ideas.push({...c, dir, entry, stop, tgt, rr});
}
ideas.sort((a, b) => b.confidence - a.confidence);
const picked = [];
for (const x of ideas) {   // коините се движат заедно: најмногу 2 отворени во иста насока, најмногу 3 нови
  const same = S.open.filter(o => o.dir === x.dir).length + picked.filter(p => p.dir === x.dir).length;
  if (same >= 2 || picked.length >= MAX_NEW) { S.latest[x.coin].note = 'прескокнат: веќе има доволно сигнали во иста насока'; continue; }
  picked.push(x);
}
for (const x of picked) {
  const long = x.dir === 1, feeR = FEE / (Math.abs(x.entry - x.stop) / x.entry);
  await send([
    TAG,
    `${long ? '🟢 LONG' : '🔴 SHORT'} · ${x.coin}/USDT · 4 ч · сигурност ${x.confidence}% (проценка на AI)`,
    `Влез: $${fmt(x.entry)} · 🕒 ${when(at, false)}`,
    `📨 Испратено: ${when(Date.now())}`,
    `Стоп: $${fmt(x.stop)} (${chg(x.entry, x.stop)})`,
    sizeLine(x.entry, x.stop),
    `Цел: $${fmt(x.tgt)} (${chg(x.entry, x.tgt)}) · ризик / добивка 1 : ${x.rr.toFixed(1).replace('.', ',')}`,
    '',
    `Зошто: ${x.reason}`,
    `Не важи ако: ${x.invalid_if}`,
    '',
    `Пазар: ${out.market}`,
    '',
    '⚠️ Експеримент: AI нема докажана предност. Неговата статистика се води одделно.',
    SITE,
    'Едукативна анализа, не финансиски совет.',
  ].join('\n'));
  S.open.push({coin: x.coin, dir: x.dir, entry: x.entry, stop: x.stop, tgt: x.tgt, rr: +x.rr.toFixed(2), conf: x.confidence, t: bar, at, last: bar, bars: 0});
  sent++;
}
S.market = out.market; S.news = out.news; S.analyzedAt = Date.now();
// преглед еднаш дневно (по свеќата што се затвора во 12:00 UTC = 7 наутро во Њу Џерси)
if (new Date(at).getUTCHours() === 12) {
  const rows = out.coins.map(c => `${c.action === 'LONG' ? '🟢' : c.action === 'SHORT' ? '🔴' : '⚪'} ${c.coin}: ${c.action === 'WAIT' ? 'чекај' : c.action}${S.latest[c.coin]?.note ? ' (' + S.latest[c.coin].note + ')' : ''} · ${c.reason}`).join('\n');
  await send(`${TAG} · дневен преглед\n\nПазар: ${out.market}\n\nВести: ${out.news}\n\n${rows}\n\n${S.history.length ? totals() : '📊 Уште нема затворени AI сигнали.'}\n${SITE}\nЕдукативна анализа, не финансиски совет.`);
  sent++;
}
save();
console.log(`AI: испратени ${sent}, отворени ${S.open.length}, затворени ${S.history.length}.`);

function save() { S.updated = new Date().toISOString(); writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); }
