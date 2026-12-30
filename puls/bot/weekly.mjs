// Пулс · неделен преглед (секоја недела, околу 8 наутро Њу Џерси): резултат по стратегија за 7 дена.
import {readFileSync, writeFileSync} from 'node:fs';
import {grade, bar} from '../psr.mjs';
const PARTS = 18; // колку делови се следат (за строгата граница)
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, FORCE} = process.env;
if (TEST === 'true' || !TOKEN || !CHAT) process.exit(0);
const now = new Date(), today = now.toISOString().slice(0, 10);
const WK = new URL('./weekly-state.json', import.meta.url);
let W = {}; try { W = JSON.parse(readFileSync(WK, 'utf8')); } catch {}
if (!FORCE && (now.getUTCDay() !== 0 || now.getUTCHours() !== 13 || W.last === today)) process.exit(0);
const read = f => { try { return JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')); } catch { return {open: [], history: []}; } };
const sign = x => (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',');
const from = now.getTime() - 7 * 864e5;
function block(name, S, note = '') {
  const H = (S.history || []).filter(h => h.closedAt > from).sort((a, b) => a.closedAt - b.closedAt);
  const R = h => h.rNet ?? h.r;
  const all = (S.history || []).map(h => h.rNet ?? h.r ?? 0); // оценката е од сите затворени сигнали, не само од неделата
  if (all.length) note = `\n• 🎯 ${grade(all, PARTS).text}` + note;
  const w = H.filter(h => h.res === 'win'), l = H.filter(h => h.res === 'loss'), e = H.length - w.length - l.length;
  let eq = 0, pk = 0, dd = 0; for (const h of H) { eq += R(h); pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  const avg = a => a.length ? a.reduce((s, h) => s + R(h), 0) / a.length : 0;
  if (!H.length) return `${name}\n• нема затворени сигнали, отворени: ${(S.open || []).length}${note}`;
  const be = (avg(w) > 0 && avg(l) < 0) ? Math.round(-avg(l) / (avg(w) - avg(l)) * 100) : null;
  const beLine = be === null ? '' : `\n• за нула им треба ${be}% погодок, имаат ${Math.round(w.length / H.length * 100)}%${H.length < 10 ? ' (премалку трговии за заклучок)' : ''}`;
  return `${name}\n• затворени ${H.length}: ${w.length} цел, ${l.length} стоп${e ? `, ${e} истечени` : ''} (${Math.round(w.length / H.length * 100)}% погодок)\n• вкупно ${sign(H.reduce((s, h) => s + R(h), 0))}R · просечна добивка ${sign(avg(w))}R, просечен губиток ${sign(avg(l))}R\n• најголем пад во неделата: −${dd.toFixed(1).replace('.', ',')}R · отворени сега: ${(S.open || []).length}${beLine}${note}`;
}
const P = read('./state.json'), M = read('./milos-state.json'), A = read('./ai-state.json'), B = read('./breakout-state.json'), O = read('./orb-state.json'), E = read('./ema3-state.json'), Q = read('./smc-state.json'), F = read('./forex-state.json'), G = read('./sar-state.json'), X = read('./rsi2-state.json'), Y = read('./goldtrend-state.json'), Z = read('./linkbb-state.json'), V = read('./eurusdrsi-state.json'), RC = read('./roc200-state.json'), GB = read('./goldbo-state.json'), OF = read('./orbfade-state.json'), EV = read('./emavwap-state.json'), SK = read('./skener-state.json');
const pauseNote = P.pauseUntil && P.pauseUntil > now.getTime() ? '\n• ⏸ пауза на нови сигнали до ' + new Date(P.pauseUntil).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
const text = [`📅 Пулс · неделен преглед (последни 7 дена, R со провизии каде што се води)`, '',
  block('📈 ПУЛС (тренд)', P, pauseNote), '', block('🔵 МИЛОШ (експеримент)', M), '', block('🟣 ПРОБИВ · акции (експеримент)', B), '', block('🟠 ОПСЕГ · акции 15 мин (експеримент)', O), '', block('🟤 3 EMA · крипто 4 ч (експеримент)', E), '', block('🧩 4 ПАРЧИЊА · крипто 4 ч (експеримент)', Q), '', block('💱 ФОРЕКС · 3 EMA дневен (експеримент)', F), '', block('⚪ RSI2 · акции дневен (експеримент)', X), '', block('🟠 ЗЛАТО · Пулс-тренд 4 ч (експеримент)', Y), '', block('🔗 LINK · Боленџер 4 ч (експеримент)', Z), '', block('💶 EUR/USD · RSI враќање 4 ч (експеримент)', V), '', block('🧭 Моментум над EMA200 · 4 ч (експеримент)', RC), '', block('🥇 ЗЛАТО · пробив 24 ч, 15 мин (експеримент)', GB), '', block('🪤 ЛАЖЕН ПРОБИВ · QQQ 5 мин (негативен тест, само следење)', OF), '', block('〰️ 9 EMA × VWAP · QQQ 3 мин (негативен тест, само следење)', EV), '', block('🔎 СКЕНЕР · S&P 500 (само следење)', SK), '', block('🟡 ЗЛАТО · Parabolic SAR 4 ч (експеримент)', G), '', block('🤖 AI анализа (експеримент)', A), '',
  `🎯 Сигурност (PSR): колку е веројатно дека добивката не е само среќа, од сите досегашни трејдови. Строга граница: ${(bar(PARTS) * 100).toFixed(1).replace('.', ',')}%.`,
  '🧭 Правило: не менуваме правила додека не поминат 3–4 недели. Секоја промена се запишува во дневникот на верзии.',
  'https://darionmitoski20-del.github.io/puls/#versions', 'Едукативна анализа, не финансиски совет.'].join('\n');
// Telegram прима најмногу 4096 знаци, па подолг преглед се дели меѓу блоковите.
const MAX = 3900, msgs = [''];
for (const b of text.split('\n\n')) {
  const cur = msgs[msgs.length - 1];
  if (cur && cur.length + b.length + 2 > MAX) msgs.push(b); else msgs[msgs.length - 1] = cur ? cur + '\n\n' + b : b;
}
for (const [i, m] of msgs.entries()) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({chat_id: CHAT, text: m, disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
  if (!r.ok) { console.log('Неделен преглед: Telegram ' + r.status); if (i === 0) process.exit(0); break; }
}
W.last = today; writeFileSync(WK, JSON.stringify(W) + '\n'); console.log('Неделен преглед е испратен.');
