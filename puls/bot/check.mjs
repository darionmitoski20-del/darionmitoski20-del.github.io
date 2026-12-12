// Пулс · Telegram бот
// Секои 15 минути (GitHub Actions) ги проверува 5-те коини на 4 рамки
// и праќа порака само за НОВ сигнал што го поминал тестот на скриени податоци.
import {readFileSync, writeFileSync} from 'node:fs';
import {indicators, verdict, IDEAS, sim, stats, judge, SPLIT} from './logic.mjs';

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];
const TFS = [['15m', '15 мин'], ['1h', '1 ч'], ['4h', '4 ч'], ['1d', '1 ден']];
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us'];
const STATE = new URL('./state.json', import.meta.url);
const SITE = 'https://darionmitoski20-del.github.io/puls/';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST} = process.env;

const fmt = p => p.toLocaleString('en-US', {minimumFractionDigits: p >= 100 ? 2 : 4, maximumFractionDigits: p >= 100 ? 2 : 4});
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

function message(coin, tfName, v, so) {
  const long = v.dir === 1, {entry, stop, t1, t2} = v.lv;
  const why = [
    v.t > 0 ? 'тренд нагоре' : 'тренд надолу',
    `RSI ${v.r.toFixed(0)}`,
    v.mh > 0 ? 'MACD расте' : v.mh < 0 ? 'MACD паѓа' : 'MACD мешан',
    `волумен ${v.vr.toFixed(1)}× од просекот`,
  ].join(', ');
  return [
    `${long ? '🟢 LONG' : '🔴 SHORT'} · ${coin}/USDT · ${tfName}`,
    `Цена: $${fmt(v.c)}`,
    `Влез: $${fmt(entry)}`,
    `Стоп: $${fmt(stop)} (${chg(entry, stop)})`,
    `Цел 1: $${fmt(t1)} (${chg(entry, t1)})`,
    `Цел 2: $${fmt(t2)} (${chg(entry, t2)})`,
    `Сигурност: ${v.conf}%`,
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

let state = {};
try { state = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
let ok = 0, sent = 0;

for (const coin of COINS) for (const [tf, tfName] of TFS) {
  const k = await load(coin, tf);
  if (!k || k.length < 300) { console.log(`${coin} ${tf}: нема податоци`); continue; }
  ok++;
  const A = indicators(k), n = A.c.length, cut = Math.floor(n * SPLIT);
  const v = verdict(A, n - 1);
  const si = stats(sim(A, IDEAS[0].sig, 0, cut, 1)), so = stats(sim(A, IDEAS[0].sig, cut, n, 2));
  const passed = judge(si, so)[1] === 'ok';
  const key = `${coin}|${tf}`, prev = state[key]?.dir ?? 0;
  console.log(`${coin} ${tf}: одлука ${v.dir}, тест ${passed ? 'помина' : 'не помина'}, претходно ${prev}`);
  if (v.dir && passed && v.dir !== prev) {
    await send(message(coin, tfName, v, so));
    sent++;
  }
  state[key] = {dir: v.dir, t: k[n - 1].t};
}

writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
console.log(`Проверени ${ok}/20, испратени ${sent} пораки.`);
if (!ok) process.exit(1);
