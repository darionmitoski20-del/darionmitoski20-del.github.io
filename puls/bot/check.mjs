// Пулс · Telegram бот
// Секои 15 минути (GitHub Actions) ги проверува 11-те коини и 5 акции на 4 рамки
// и праќа порака само за НОВ сигнал што го поминал тестот на скриени податоци.
import {sizeLine} from '../size.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators, verdict, IDEAS, sim, stats, judge, SPLIT, FEE} from './logic.mjs';
import {pauseStep, PAUSE_R, PAUSE_DAYS} from './pause.mjs';
import {STOCKS, refreshStocks, loadStock} from './stocks.mjs';

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'ENA'];
const TFS = [['15m', '15 мин'], ['1h', '1 ч'], ['4h', '4 ч'], ['1d', '1 ден']];
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, TWELVEDATA_KEY: TD_KEY} = process.env;
const PTAG = '📈 ПУЛС · тренд стратегија';
const pair = c => STOCKS.includes(c) ? `${c} (акција)` : `${c}/USDT`;

const fmt = p => p >= 1 ? p.toLocaleString('en-US', {minimumFractionDigits: p >= 100 ? 2 : 4, maximumFractionDigits: p >= 100 ? 2 : 4})
  : p.toLocaleString('en-US', {minimumSignificantDigits: 4, maximumSignificantDigits: 4});
const chg = (a, b) => { const x = (b / a - 1) * 100; return (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; };

async function load(sym, tf) {
  for (const h of HOSTS) {
    try {
      const r = await fetch(`${h}/api/v3/klines?symbol=${sym}USDT&interval=${tf}&limit=1000`);
      if (r.ok) {
        const j = await r.json();
        // последната свеќа уште не е затворена: ја отфрламе за сигналот да не се менува
        return j.slice(0, -1).map(x => ({t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5]}));
      }
      console.log(`${h} → ${r.status}`);
    } catch (e) { console.log(`${h} → ${e.message}`); }
  }
  return null;
}

async function send(text) {
  // до 3 обиди: мрежата на GitHub понекогаш не стигнува до Telegram од прв пат
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: CHAT, text, disable_web_page_preview: true}),
        signal: AbortSignal.timeout(15000),
      });
      if (r.ok) return;
      const err = r.status + ' ' + await r.text();
      if (r.status < 500) throw Object.assign(new Error('Telegram: ' + err), {fatal: true});
      throw new Error('Telegram: ' + err);
    } catch (e) {
      if (e.fatal || i === 3) throw e;
      console.log(`Telegram обид ${i} не успеа (${e.cause?.code || e.message}), пробувам пак…`);
      await new Promise(r => setTimeout(r, 3000 * i));
    }
  }
}

function message(coin, tfName, v, so, hs, at) {
  const long = v.dir === 1, {entry, stop, t1} = v.lv;
  const why = [
    v.t > 0 ? 'тренд нагоре' : 'тренд надолу',
    `RSI ${v.r.toFixed(0)}`,
    v.mh > 0 ? 'MACD расте' : v.mh < 0 ? 'MACD паѓа' : 'MACD мешан',
    `волумен ${v.vr.toFixed(1)}× од просекот`,
  ].join(', ');
  return [
    PTAG,
    `${long ? '🟢 LONG' : '🔴 SHORT'} · ${pair(coin)} · ${tfName}`,
    `Влез: $${fmt(entry)} · 🕒 ${when(at, false)}`,
    `📨 Испратено: ${when(Date.now())}`,
    `Влезот важи до: $${fmt(entry + (t1 - entry) / 6)} (ако цената веќе отишла подалеку, прескокни го)`,
    `Стоп: $${fmt(stop)} (${chg(entry, stop)})`,
    sizeLine(entry, stop),
    `Цел: $${fmt(t1)} (${chg(entry, t1)}) · ризик / добивка 1 : 3`,
    `Во минатото: погодок ${Math.round(hs.wr)}%, вкупно ${hs.sum >= 0 ? '+' : ''}${hs.sum.toFixed(1)}R (${hs.n} сигнали на ${coin} ${tfName}, со провизии)`,
    '',
    `Зошто: ${why}.`,
    `Не важи ако затвори ${long ? 'под' : 'над'} $${fmt(v.e50)} (EMA 50).`,
    '',
    `Скриен тест: помина ✅ (${so.n} трејдови, ${so.sum >= 0 ? '+' : ''}${so.sum.toFixed(1)}R)`,
    SITE,
    'Едукативна анализа, не финансиски совет.',
  ].join('\n');
}

if (!TOKEN || !CHAT) { console.log('Недостасуваат TELEGRAM_TOKEN или TELEGRAM_CHAT_ID во GitHub Secrets.'); process.exit(1); }

if (TEST === 'true') {
  try {
    await send('✅ Пулс ботот е поврзан. Ќе добиваш порака кога ќе се појави нов сигнал што го поминал тестот на скриени податоци.');
    console.log('Пробната порака е испратена.');
    process.exit(0);
  } catch (e) {
    if (!/chat not found/.test(e.message)) throw e;
    // Погрешен TELEGRAM_CHAT_ID: го бараме точниот кај тие што му пишале на ботот
    const tg = m => fetch(`https://api.telegram.org/bot${TOKEN}/${m}`).then(r => r.json());
    const me = await tg('getMe');
    console.log(`TELEGRAM_CHAT_ID не е точен за ботот @${me.result?.username}.`);
    const ups = (await tg('getUpdates')).result || [];
    const chats = [...new Map(ups.map(u => u.message?.chat).filter(Boolean).map(c => [c.id, c])).values()];
    if (!chats.length) {
      console.log(`Никој не му пишал на @${me.result?.username} во последните 24 часа. Отвори го ботот во Telegram, притисни Start и пушти ја пробата пак.`);
      process.exit(1);
    }
    for (const c of chats) {
      await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: c.id, text: `👋 Пулс ботот те најде!\nТвојот точен TELEGRAM_CHAT_ID е:\n\n${c.id}\n\nСтави го овој број во GitHub → Settings → Secrets → TELEGRAM_CHAT_ID и пушти ја пробата пак.`}),
      });
    }
    console.log(`Точното ID е испратено во Telegram на ${chats.length} разговор(и). Провери го Telegram.`);
    process.exit(1);
  }
}

// се праќа само на 4 ч и 1 ден: на 15 мин и 1 ч стратегијата губи на подолги податоци (тест 15.12.2026)
const SEND_TFS = ['4h', '1d'], MAX_SAME = 2;
const VERSION = 'v3 · 20.12.2026 (4ч/1д, макс. 2 во иста насока, пауза по −6R)';   // се запишува на секој сигнал, за статистиката да се дели по верзии
const MAX_BARS = 48;           // сигнал без исход по 48 свеќи се затвора по тековна цена
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
const TFNAME = Object.fromEntries(TFS);
const TFMS = {'15m': 9e5, '1h': 36e5, '4h': 144e5, '1d': 864e5};
// датум и час по њујоршко време (Њу Џерси): 12.12.2026 12:15:19
function when(t, sec = true) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'America/New_York', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}${sec ? ':' + p.second : ''}`;
}
// кога се затворила свеќата = цената за влез (кај акции дневно: затворање на берзата 16:00)
function closeTime(coin, tf, t) {
  if (STOCKS.includes(coin) && tf === '1d') {
    let x = t + 21 * 36e5;                                    // 16:00 зимско време
    if (when(x, false).endsWith('17:00')) x -= 36e5;          // летно време
    return x;
  }
  return Math.min(t + TFMS[tf], Date.now());
}
function dur(ms) { const m = Math.round(ms / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
  return d ? `${d} д ${h} ч` : h ? `${h} ч ${m % 60} мин` : `${m} мин`; }

// ---- состојба: последни сигнали, отворени сигнали, историја ----
let state = {};
try { state = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
if (!state.signals) state = {signals: state, open: [], history: [], migrate: true};
state.open ||= []; state.history ||= [];

function totals() {
  const h = state.history, w = h.filter(x => x.res === 'win').length, l = h.filter(x => x.res === 'loss').length;
  const sumR = h.reduce((s, x) => s + x.r, 0);
  return {n: h.length, w, l, e: h.length - w - l, sumR, wr: h.length ? Math.round(w / h.length * 100) : 0};
}
const totalsLine = () => { const t = totals(); return `📊 Досега: ${t.w} погодоци, ${t.l} стопови${t.e ? `, ${t.e} истечени` : ''} · ${t.wr}% · ${sign(t.sumR)}R`; };

function openSignal(coin, tf, v, t) {
  state.open.push({key: `${coin}|${tf}`, coin, tf, dir: v.dir, entry: v.lv.entry, stop: v.lv.stop, t1: v.lv.t1, t2: v.lv.t2, t, at: closeTime(coin, tf, t), sent: Date.now(), last: t, bars: 0, ver: VERSION});
}

// проверува отворени сигнали со новите затворени свеќи
async function track(coin, tf, k) {
  const key = `${coin}|${tf}`;
  for (const o of state.open.filter(x => x.key === key)) {
    let res = null, exit = null, at = o.last;
    for (const b of k) {
      if (b.t <= o.last) continue;
      o.bars++; at = b.t;
      const hitS = o.dir === 1 ? b.l <= o.stop : b.h >= o.stop;
      const hitT = o.dir === 1 ? b.h >= o.t1 : b.l <= o.t1;
      if (hitS) { res = 'loss'; exit = o.stop; break; }      // ако и двете во иста свеќа: сметаме стоп
      if (hitT) { res = 'win'; exit = o.t1; break; }
      if (o.bars >= MAX_BARS) { res = 'expired'; exit = b.c; break; }
    }
    o.last = at;
    if (!res) continue;
    const r = o.dir * (exit - o.entry) / Math.abs(o.entry - o.stop), pct = o.dir * (exit / o.entry - 1) * 100;
    state.open = state.open.filter(x => x !== o);
    const openedAt = o.at || closeTime(coin, tf, o.t), closedAt = closeTime(coin, tf, at);
    const rNet = r - FEE / (Math.abs(o.entry - o.stop) / o.entry);
    state.history.push({key, coin, tf, dir: o.dir, entry: o.entry, exit, r: +r.toFixed(2), rNet: +rNet.toFixed(2), ver: o.ver, pct: +pct.toFixed(2), res, opened: o.t, closed: at, openedAt, closedAt});
    state.history = state.history.slice(-300);
    const side = o.dir === 1 ? 'LONG' : 'SHORT', head = `${pair(coin)} · ${TFNAME[tf]} · ${side}`;
    const line = res === 'win' ? `🎯 ${head}\nСтигна целта: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
      : res === 'loss' ? `🛑 ${head}\nГо фати стопот: $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`
      : `⏰ ${head}\nИстече по ${MAX_BARS} свеќи без цел или стоп. Затворен на $${fmt(exit)} (${sign(pct)}%) · ${sign(r)}R`;
    await send(`${PTAG}\n${line}\nВлез: $${fmt(o.entry)} · ${when(openedAt, false)}\nЗатворен: ${when(closedAt, false)} (траеше ${dur(closedAt - openedAt)})\n\n${totalsLine()}`);
    sent++;
  }
}

let ok = 0, sent = 0;

if (TD_KEY) await refreshStocks(TD_KEY); else console.log('Нема TWELVEDATA_KEY: акциите се прескокнуваат.');
const JOBS = [...COINS.map(c => [c, 'crypto']), ...(TD_KEY ? STOCKS.map(c => [c, 'stock']) : [])];

// BTC / SPY филтер: алткоин не оди LONG кога BTC е во тренд надолу (и обратно); акциите исто со SPY
const LEADER = {crypto: 'BTC', stock: 'SPY'}, KC = new Map(), LEADS = new Map();
const getK = async (coin, kind, tf) => { const id = `${coin}|${tf}`;
  if (!KC.has(id)) KC.set(id, kind === 'stock' ? loadStock(coin, tf) : await load(coin, tf)); return KC.get(id); };
const trendAt = (A, i) => { const c = A.c[i]; return c > A.e50[i] && A.e20[i] > A.e50[i] ? 1 : c < A.e50[i] && A.e20[i] < A.e50[i] ? -1 : 0; };
async function leadFor(kind, tf) { const id = `${kind}|${tf}`;
  if (!LEADS.has(id)) { const k = await getK(LEADER[kind], kind, tf);
    LEADS.set(id, k && k.length > 60 ? (A => ({A, map: new Map(A.k.map((b, i) => [b.t, i]))}))(indicators(k)) : null); }
  return LEADS.get(id); }
const UP = {'15m': '1h', '1h': '4h', '4h': '1d', '1d': null};
function hmapOf(A, H, tf, htf) { const m = new Int32Array(A.k.length).fill(-1); let j = -1;
  for (let i = 0; i < A.k.length; i++) { const cl = A.k[i].t + TFMS[tf]; while (j + 1 < H.k.length && H.k[j + 1].t + TFMS[htf] <= cl) j++; m[i] = j; } return m; }
// филтри: поголемата рамка мора да е во ист тренд, и не се оди против BTC/SPY
const filtered = (lead, isLeader, H, hm) => (A, i) => { const d = verdict(A, i).dir; if (!d) return 0;
  if (H) { const h = hm[i]; if (h >= 60 && trendAt(H, h) !== d) return 0; }
  if (!lead || isLeader) return d;
  const j = lead.map.get(A.k[i].t); if (j == null || j < 60) return d; const lt = trendAt(lead.A, j);
  return (d === 1 && lt === -1) || (d === -1 && lt === 1) ? 0 : d; };

// пауза по пад (тест на правилото: текстовите за торговски план 19.12.2026; праг и траење запишани во pause.mjs)
async function paused() {
  const st = pauseStep(state, Date.now());
  if (st.action === 'pause') {
    state.pauseUntil = st.until; sent++;
    await send(`${PTAG}\n⏸ Пауза на нови сигнали\nЗатворените сигнали во последните 7 дена се на ${sign(st.sum)}R (граница ${PAUSE_R}R).\nНови сигнали нема ${PAUSE_DAYS} дена, до ${when(st.until, false)}.\nОтворените сигнали продолжуваат да се следат до цел или стоп.\n\nЗошто: по лоша серија, пазарот често е во фаза во која стратегијата не работи. Паузата ја штити сметката.`);
    return true;
  }
  if (st.action === 'resume') {
    delete state.pauseUntil; state.resumedAt = Date.now(); sent++;
    await send(`${PTAG}\n▶️ Паузата заврши. Ботот пак праќа нови сигнали.\nБројачот на 7 дена почнува одново од сега.`);
    return false;
  }
  return st.action === 'paused';
}

for (const [coin, kind] of JOBS) for (const [tf, tfName] of TFS) {
  const k = await getK(coin, kind, tf);
  if (!k || k.length < 300) { console.log(`${coin} ${tf}: нема податоци`); continue; }
  ok++;
  const A = indicators(k), n = A.c.length, cut = Math.floor(n * SPLIT), key = `${coin}|${tf}`;
  const kh = UP[tf] ? await getK(coin, kind, UP[tf]) : null, H = kh && kh.length > 60 ? indicators(kh) : null;
  const sig = filtered(await leadFor(kind, tf), coin === LEADER[kind], H, H && hmapOf(A, H, tf, UP[tf]));
  const passedAt = i => { const c = Math.floor((i + 1) * SPLIT);
    return judge(stats(sim(A, sig, 0, c, 1)), stats(sim(A, sig, c, i + 1, 2)))[1] === 'ok'; };

  // еднаш: сигналите пратени пред статистиката ги додаваме во отворени
  const old = state.signals[key];
  if (state.migrate && old?.dir) {
    const i = k.findIndex(b => b.t === old.t);
    if (i > 250) { const v0 = verdict(A, i);
      if (v0.dir === old.dir && passedAt(i) && !state.open.some(o => o.key === key)) { openSignal(coin, tf, v0, old.t); console.log(`${key}: додаден постар сигнал`); } }
  }

  await track(coin, tf, k);

  const v = verdict(A, n - 1);
  if (v.dir && !sig(A, n - 1)) { console.log(`${coin} ${tf}: ${v.dir === 1 ? 'LONG' : 'SHORT'} блокиран од ${LEADER[kind]} филтерот`); v.dir = 0; }
  const so = stats(sim(A, sig, cut, n, 2));
  const passed = passedAt(n - 1), prev = state.signals[key]?.dir ?? 0;
  const hs = stats(sim(A, sig, 0, n, 1));
  console.log(`${coin} ${tf}: одлука ${v.dir}, тест ${passed ? 'помина' : 'не помина'}, погодок ${Math.round(hs.wr)}%, претходно ${prev}`);
  // праќаме само: не на 15 мин (губи поради провизии), поминат скриен тест и вкупно во плус во минатото
  // не праќаме нов сигнал ако веќе има отворен во иста насока на истата коина и рамка
  const already = state.open.some(o => o.key === key && o.dir === v.dir);
  // коините се движат заедно: најмногу 2 отворени сигнали во иста насока на иста рамка и пазар
  // (тест: на 4 ч најлошиот пад падна од 176R на 32R)
  const same = state.open.filter(o => o.tf === tf && o.dir === v.dir && STOCKS.includes(o.coin) === (kind === 'stock')).length;
  const isPaused = v.dir && SEND_TFS.includes(tf) && passed && hs.sum > 0 && v.dir !== prev && !already && same < MAX_SAME ? await paused() : false;
  if (isPaused) console.log(`${coin} ${tf}: сигнал задржан поради пауза до ${when(state.pauseUntil, false)}`);
  if (v.dir && SEND_TFS.includes(tf) && same >= MAX_SAME) console.log(`${coin} ${tf}: прескокнат, веќе има ${same} отворени во иста насока`);
  if (v.dir && SEND_TFS.includes(tf) && passed && hs.sum > 0 && v.dir !== prev && !already && same < MAX_SAME && !isPaused) {
    await send(message(coin, tfName, v, so, hs, closeTime(coin, tf, k[n - 1].t)));
    openSignal(coin, tf, v, k[n - 1].t);
    sent++;
  }
  state.signals[key] = {dir: v.dir, t: k[n - 1].t};
}
delete state.migrate;

// дневен преглед: еднаш дневно околу 8 наутро (Њу Џерси = 13:00 UTC)
const now = new Date(), today = now.toISOString().slice(0, 10);
if (now.getUTCHours() === 13 && state.lastSummary !== today) {
  const op = state.open.map(o => `• ${o.coin} ${TFNAME[o.tf]} ${o.dir === 1 ? 'LONG' : 'SHORT'} од $${fmt(o.entry)}`).join('\n') || '• нема';
  await send(`☀️ Пулс · дневен преглед\n\nОтворени сигнали:\n${op}\n\n${state.history.length ? totalsLine() : '📊 Уште нема затворени сигнали.'}\n${SITE}`);
  state.lastSummary = today; sent++;
}

state.updated = now.toISOString();
writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
console.log(`Проверени ${ok}/${JOBS.length * TFS.length}, испратени ${sent} пораки, отворени ${state.open.length}, затворени ${state.history.length}.`);
if (!ok) process.exit(1);
