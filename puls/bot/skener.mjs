// Пулс · Скенер на акции (осумнаесетти дел): S&P 500, еднаш дневно пред отворање (8:15–9:28 Њу Јорк).
// Скен → поени → нивоа → филтер за ризик → едно резиме. Само за истражување, ништо не купува.
// Извори: Alpaca (цени, вести), SEC EDGAR (Form 4, биланси), Nasdaq (календар на заработка). Без AI клуч.
import {readFileSync, writeFileSync} from 'node:fs';
import {priceScore, insiderScore, beatScore, newsScore, riskGate, levels, label, track, parseForm4, csvRows} from './skener-logic.mjs';

const STATE = new URL('./skener-state.json', import.meta.url), DAY = 864e5, T0 = Date.now(), BUDGET = 4 * 6e4;
const SITE = 'https://darionmitoski20-del.github.io/puls/#skener', TAG = '🔎 СКЕНЕР · S&P 500';
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, TEST, FORCE, DRY, ALPACA_KEY: AK, ALPACA_SECRET: AS} = process.env;
if (TEST === 'true') process.exit(0);
if (!DRY && (!TOKEN || !CHAT)) { console.log('Скенер: нема Telegram податоци.'); process.exit(0); }
const ny = (t = Date.now()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'short', year: 'numeric',
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(t).map(x => [x.type, x.value]));
  return {wd: p.weekday, date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute}; };
const N = ny();
let S = {}; try { S = JSON.parse(readFileSync(STATE, 'utf8')); } catch {}
S.open ||= []; S.history ||= [];
if (!FORCE && (['Sat', 'Sun'].includes(N.wd) || N.min < 495 || N.min > 568 || S.last === N.date)) process.exit(0);

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const SEC = 'Puls-Skener (https://darionmitoski20-del.github.io) puls-bot@users.noreply.github.com';
const sleep = ms => new Promise(r => setTimeout(r, ms)), late = () => Date.now() - T0 > BUDGET;
async function get(url, {ua = UA, json = true, tries = 2, head = {}} = {}) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(url, {headers: {'User-Agent': ua, Accept: 'application/json,text/plain,*/*', ...head}, signal: AbortSignal.timeout(15000)});
      if (!r.ok) throw new Error(new URL(url).hostname + ' ' + r.status);
      return json ? await r.json() : await r.text();
    } catch (e) { if (i >= tries || late()) throw e; await sleep(1500 * i); }
  }
}
// SEC дозволува најмногу 10 барања во секунда; одиме со 6
let secNext = 0; const sec = async (u, json = true) => { const w = Math.max(0, secNext - Date.now()); secNext = Math.max(Date.now(), secNext) + 160; if (w) await sleep(w); return get(u, {ua: SEC, json}); };
async function pool(list, n, fn) { const q = [...list.entries()], out = []; await Promise.all(Array.from({length: n}, async () => { for (let x; (x = q.shift());) { if (late()) return; out[x[0]] = await fn(x[1]); } })); return out; }
const errs = {}; const note = (k, e) => { (errs[k] ||= {n: 0, m: e.message}).n++; };

// Цени и вести од Alpaca (бесплатен план: 200 барања/мин, цела берза освен последните 15 мин)
const alp = u => get('https://data.alpaca.markets' + u, {head: {'APCA-API-KEY-ID': AK, 'APCA-API-SECRET-KEY': AS}});
async function bars(syms) { // враќа {симбол: свеќи}, само затворени денови
  const out = {}, start = new Date(Date.parse(N.date) - 430 * DAY).toISOString().slice(0, 10), end = new Date(Date.parse(N.date) - DAY).toISOString().slice(0, 10);
  for (let a = 0; a < syms.length; a += 100) {
    const q = syms.slice(a, a + 100).map(s => s.replace('-', '.')).join(',');
    try { for (let tok = ''; ;) {
        const j = await alp(`/v2/stocks/bars?symbols=${encodeURIComponent(q)}&timeframe=1Day&start=${start}&end=${end}&limit=10000&adjustment=split&feed=sip${tok && '&page_token=' + encodeURIComponent(tok)}`);
        for (const [s, L] of Object.entries(j.bars || {})) (out[s.replace('.', '-')] ||= []).push(...L.map(b => ({t: Date.parse(b.t), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v})));
        if (!(tok = j.next_page_token || '')) break;
      }
    } catch (e) { note('Alpaca цени', e); }
  }
  for (const s in out) out[s] = out[s].filter(b => ny(b.t).date < N.date);
  return out;
}
// Скенот не успеал: се пишува на страницата, а на Telegram само еднаш, при крајот на периодот
async function fail(why) {
  console.log('Скенер:', why, JSON.stringify(errs));
  S.problem = {why, at: Date.now()};
  if (!DRY && N.min >= 550 && S.failSent !== N.date) {
    await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'}, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({chat_id: CHAT, text: `${TAG}\n⚠️ Денес нема резиме: ${why}.\n${SITE}`, disable_web_page_preview: true})}).catch(() => {});
    S.failSent = N.date;
  }
  writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); process.exit(0);
}
const day = (n, from = Date.parse(N.date + 'T12:00:00Z')) => new Date(from + n * DAY), iso = d => d.toISOString().slice(0, 10), wk = d => d.getUTCDay() % 6 !== 0;
const num = s => { const m = String(s ?? '').replace(/[$,%\s]/g, ''); if (!m || /N\/A/i.test(m)) return null; const x = /^\(.*\)$/.test(m) ? -m.slice(1, -1) : +m; return Number.isFinite(x) ? x : null; };
const calRows = async d => { const j = await get('https://api.nasdaq.com/api/calendar/earnings?date=' + iso(d)); if (!j?.data) throw new Error('nasdaq празен'); return j.data.rows || []; };
const norm = s => s.trim().replace(/[./]/g, '-');

// 1) листа + цени
if (!AK || !AS) { console.log('Скенер: нема Alpaca клуч.'); S.problem = {why: 'чека бесплатен Alpaca клуч', at: Date.now()}; writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n'); process.exit(0); }
let U;
try { const r = csvRows(await get('https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv', {json: false})), h = r[0];
  const at = n => h.indexOf(n), a = at('Symbol'), b = at('Security'), c = at('GICS Sector'), d = at('CIK');
  if ([a, b, c, d].includes(-1)) throw new Error('сменети колони');
  U = r.slice(1).filter(x => x[a]).map(x => ({sym: norm(x[a]), name: x[b], sector: x[c], cik: String(x[d]).padStart(10, '0')}));
  if (U.length < 450) throw new Error('листата е нецелосна');
} catch (e) { await fail('нема S&P 500 листа (' + e.message + ')'); }
const K = await bars(U.map(u => u.sym));
const got = U.filter(u => K[u.sym]?.length > 201);
if (got.length < U.length * 0.7) await fail(`стигнаа цени само за ${got.length} од ${U.length} акции${errs['Alpaca цени'] ? ' (' + errs['Alpaca цени'].m + ')' : ''}`);
// сите мора да имаат ист последен ден, инаку споредбата не е фер
const cnt = {}; for (const u of got) { const d = ny(K[u.sym].at(-1).t).date; cnt[d] = (cnt[d] || 0) + 1; }
const asOf = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
if (Date.parse(N.date) - Date.parse(asOf) > 5 * DAY) await fail('цените се стари, од ' + asOf);

// 2) следење на претходните
let closed = [];
for (const o of [...S.open]) {
  const k = K[o.coin] ||= (await bars([o.coin]))[o.coin]; if (!k) continue;
  const i = k.findIndex(b => ny(b.t).date === o.day); if (i < 0) continue;
  const f = k[i].c / o.close, a = o.atr * f; // f: корекција ако во меѓувреме имало поделба на акции
  const r = track(k, i, a); if (!r) continue;
  if (!r.res) { o.entry = r.entry; o.stop = r.stop; o.tgt = r.tgt; continue; }
  S.open = S.open.filter(x => x !== o);
  const h = {coin: o.coin, dir: 1, entry: r.entry, exit: r.exit, r: +r.r.toFixed(2), rNet: +r.rNet.toFixed(2), pct: +r.pct.toFixed(2), res: r.res, score: o.score, openedAt: o.at, closedAt: k[r.j].t + 6.5 * 36e5};
  S.history.push(h); closed.push(h);
}
S.history = S.history.slice(-300);

// 3) кандидати
const C = got.filter(u => ny(K[u.sym].at(-1).t).date === asOf).map(u => ({...u, p: priceScore(K[u.sym])})).filter(u => u.p?.breakout)
  .sort((a, b) => b.p.score - a.p.score || b.p.vr - a.p.vr).slice(0, 40);

// 4) заработка: следни 7 дена и последни 10 работни
const next = {}, beat = {}; let earnKnown = true;
for (let n = 0; n <= 7; n++) { const d = day(n); if (!wk(d)) continue; try { for (const r of await calRows(d)) next[norm(r.symbol)] ??= n; } catch (e) { earnKnown = false; note('Nasdaq календар', e); } }
for (let n = 1; n <= 14; n++) { const d = day(-n); if (!wk(d)) continue; try { for (const r of await calRows(d)) { const e = num(r.eps), f = num(r.epsForecast); if (e != null && f) beat[norm(r.symbol)] ??= {pct: +((e - f) / Math.abs(f) * 100).toFixed(1), eps: e, est: f, date: iso(d)}; } } catch (e) { note('Nasdaq резултати', e); } }

// 5) биланси од SEC (една табела за сите фирми); се зема последниот квартал што фирмата го има
const fin = {}; { const y = +N.date.slice(0, 4), q = Math.floor((+N.date.slice(5, 7) - 1) / 3), Q = [1, 2, 3].map(b => { const z = y * 4 + q - b; return `CY${Math.floor(z / 4)}Q${z % 4 + 1}I`; });
  for (const per of Q) { const m = {}; try { for (const c of ['StockholdersEquity', 'Assets', 'AssetsCurrent', 'LiabilitiesCurrent'])
      for (const r of (await sec(`https://data.sec.gov/api/xbrl/frames/us-gaap/${c}/USD/${per}.json`)).data) (m[String(r.cik).padStart(10, '0')] ||= {})[c] = r.val;
    } catch (e) { note('SEC биланси', e); }
    for (const [c, r] of Object.entries(m)) if (!fin[c] && r.Assets && r.StockholdersEquity != null) fin[c] = {per, eq: r.StockholdersEquity / r.Assets, cr: r.LiabilitiesCurrent ? r.AssetsCurrent / r.LiabilitiesCurrent : null}; } }

// 6) директори (Form 4) и вести
await pool(C, 4, async u => {
  try { const f = (await sec(`https://data.sec.gov/submissions/CIK${u.cik}.json`)).filings.recent, L = [];
    for (let i = 0; i < f.form.length; i++) if (f.form[i] === '4' && Date.now() - Date.parse(f.filingDate[i]) < 30 * DAY) L.push(i);
    const by = {}; let link = null;
    for (const i of L.slice(0, 15)) { const base = `https://www.sec.gov/Archives/edgar/data/${+u.cik}/${f.accessionNumber[i].replace(/-/g, '')}/`, doc = f.primaryDocument[i].replace(/^xsl[^/]*\//, '');
      const r = parseForm4(await sec(base + doc, false)); if (r.usd > 0) { by[r.who] = (by[r.who] || 0) + r.usd; link ||= base + f.primaryDocument[i]; } }
    u.ins = {n: Object.keys(by).length, people: Object.keys(by).length, usd: Math.round(Object.values(by).reduce((a, b) => a + b, 0)), link};
  } catch (e) { note('SEC Form 4', e); }
  try { const A = u.sym.replace('-', '.'), j = await alp(`/v1beta1/news?symbols=${encodeURIComponent(A)}&start=${new Date(Date.now() - 2 * DAY).toISOString().slice(0, 19)}Z&limit=20`);
    // само вести за оваа фирма, не прегледи со многу акции
    u.news = (j.news || []).filter(n => (n.symbols || []).length <= 3 && n.url).map(n => ({t: String(n.headline).slice(0, 140), u: String(n.url)}));
  } catch (e) { note('Alpaca вести', e); }
});

// 7) бодување + филтер
for (const u of C) {
  u.beat = beat[u.sym]; u.parts = {breakout: u.p.breakout, volume: u.p.volume, insider: insiderScore(u.ins), beat: beatScore(u.beat), news: newsScore(u.news)};
  u.score = Object.values(u.parts).reduce((a, b) => a + b, 0); u.lab = label(u.score);
  u.gate = riskGate({p: u.p, earnIn: next[u.sym] ?? null, earnKnown, fin: fin[u.cik], sector: u.sector}); u.lv = levels(u.p);
}
C.sort((a, b) => b.score - a.score || b.p.vr - a.p.vr);
const top = C.filter(u => !u.gate.bad.length && u.lab !== 'skip').slice(0, 5), out = C.filter(u => u.gate.bad.length && u.lab !== 'skip').slice(0, 8);

const f2 = x => '$' + x.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}), n1 = x => x.toFixed(1).replace('.', ','), sg = x => (x >= 0 ? '+' : '−') + n1(Math.abs(x));
const why = u => [u.parts.breakout === 30 ? 'пробив на 55-дневен врв' : u.parts.breakout === 20 ? 'пробив на 20-дневен врв' : 'блиску до 55-дневен врв',
  u.parts.volume && `волумен ${n1(u.p.vr)}× од просекот`, u.parts.insider && `директори купиле за $${u.ins.usd.toLocaleString('en-US')} (${u.ins.people})`,
  u.parts.beat && `заработка над очекуваната: $${u.beat.eps} наспроти $${u.beat.est}`, u.parts.news && `свежи вести: ${u.news.length}`].filter(Boolean);
const src = u => `https://finance.yahoo.com/quote/${u.sym}`, dm = asOf.split('-').reverse().join('.');
const H = S.history, tot = H.length ? `📊 Досега: ${H.filter(h => h.rNet > 0).length} во плус, ${H.filter(h => h.rNet <= 0).length} во минус · ${sg(H.reduce((a, h) => a + h.rNet, 0))}R со провизии` : '';
const RES = {win: '✅ цел', loss: '🛑 стоп', expired: '⏰ истече'};
const msg = [TAG, `Утринско резиме · цени од затворањето на ${dm}`, `Проверени ${got.length} акции, ${C.length} кандидати, ${top.length} поминаа.`, '',
  ...(top.length ? top.flatMap((u, i) => [`${i + 1}. ${u.lab === 'deep' ? '🔬 ИСТРАЖИ' : '👀 СЛЕДИ'} · ${u.sym} (${u.name}) · ${u.score}/100`, `Зошто: ${why(u).join('; ')}`,
    `Цена ${f2(u.lv.entry)} · стоп ${f2(u.lv.stop)} · цел ${f2(u.lv.tgt)} (2R)${u.lv.inval ? ` · не важи под ${f2(u.lv.inval)}` : ''}`,
    ...(u.gate.warn.length ? ['⚠️ ' + u.gate.warn.join('; ')] : []), ...(u.parts.insider ? ['SEC: ' + u.ins.link] : []), '']) : ['Денес ниту една акција не помина. И тоа е добар одговор.', '']),
  ...(out.length ? ['⛔ Исфрлени: ' + out.map(u => `${u.sym} (${u.gate.bad[0]})`).join(', '), ''] : []),
  ...(closed.length ? ['Затворени: ' + closed.map(h => `${h.coin} ${RES[h.res]} ${sg(h.rNet)}R`).join(', ')] : []), ...(tot ? [tot] : []),
  ...(Object.keys(errs).length ? ['ℹ️ Нецелосни податоци: ' + Object.keys(errs).join(', ')] : []),
  'Само за истражување, не е сигнал за купување. Скенерот нема докажана предност.', SITE].join('\n');
if (DRY) console.log(msg); else {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({chat_id: CHAT, text: msg.slice(0, 4000), disable_web_page_preview: true}), signal: AbortSignal.timeout(15000)});
  if (!r.ok) { console.log('Скенер: Telegram ' + r.status); process.exit(1); }
}
for (const u of top) if (!S.open.some(o => o.coin === u.sym)) S.open.push({coin: u.sym, dir: 1, entry: null, atr: u.p.atr, close: u.p.c, day: asOf, score: u.score, at: Date.now()});
S.last = N.date; delete S.problem;
S.scan = {asOf, at: Date.now(), checked: got.length, cand: C.length, errs: Object.keys(errs),
  top: top.map(u => ({sym: u.sym, name: u.name, score: u.score, lab: u.lab, parts: u.parts, why: why(u), ...u.lv, warn: u.gate.warn, link: src(u), sec: u.parts.insider ? u.ins.link : null, news: (u.news || []).slice(0, 2)})),
  out: out.map(u => ({sym: u.sym, score: u.score, why: u.gate.bad}))};
S.updated = new Date().toISOString();
writeFileSync(STATE, JSON.stringify(S, null, 1) + '\n');
console.log(`Скенер: ${got.length} акции, ${top.length} избрани, ${out.length} исфрлени, ${Math.round((Date.now() - T0) / 1000)} с.`, JSON.stringify(errs));
