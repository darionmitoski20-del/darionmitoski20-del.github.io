// Тест: Милош HundredX "liquidity sweep" наспроти Пулс главна стратегија.
import { readFileSync, existsSync } from 'node:fs';
import { indicators, verdict, sim, stats, FEE } from '../bot/logic.mjs';

const D = new URL('./data/', import.meta.url).pathname;
const COINS = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'];
const MS = { '15m': 9e5, '1h': 36e5, '4h': 144e5 };
const load = (c, tf) => { const f = `${D}${c}_${tf}.json`; if (!existsSync(f)) return null;
  return JSON.parse(readFileSync(f, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] })); };
const atrOf = k => { const o = Array(k.length).fill(0); let a = 0;
  for (let i = 1; i < k.length; i++) { const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i-1].c), Math.abs(k[i].l - k[i-1].c));
    a = i <= 14 ? (a * (i - 1) + tr) / i : (a * 13 + tr) / 14; o[i] = a; } return o; };

// Ликвидност = свинг дна/врвови (L свеќи лево и десно), познати дури по L свеќи.
function pivots(k, L, ms) { const P = [];
  for (let j = L; j < k.length - L; j++) { let lo = true, hi = true;
    for (let d = 1; d <= L; d++) { if (k[j-d].l <= k[j].l || k[j+d].l <= k[j].l) lo = false; if (k[j-d].h >= k[j].h || k[j+d].h >= k[j].h) hi = false; }
    if (lo) P.push({ side: -1, lvl: k[j].l, known: k[j + L].t + ms, j });
    if (hi) P.push({ side: 1, lvl: k[j].h, known: k[j + L].t + ms, j }); }
  return P; }

// Сигнали: на свеќа i (рамка за реакција) цената фитилува под незадрено дно и затвора над него -> LONG (огледално SHORT).
// Стоп: зад фитилот (+0.1 ATR). Цел: најблиската незадрена ликвидност на спротивната страна.
function sweepTrades(k, P, tfMs, opt, trend) {
  const a = atrOf(k), out = []; let pi = 0; const act = []; let busyTo = -1;
  for (let i = 20; i < k.length - 1; i++) {
    const b = k[i], tEnd = b.t + tfMs;
    while (pi < P.length && P[pi].known <= b.t) act.push({ ...P[pi++], taken: false });   // позната пред отворањето на свеќата
    let best = null;
    for (const p of act) { if (p.taken) continue;
      if (p.side === -1 && b.l < p.lvl) { p.taken = true; if (b.c > p.lvl && (!best || p.lvl < best.lvl)) best = { dir: 1, lvl: p.lvl }; }
      else if (p.side === 1 && b.h > p.lvl) { p.taken = true; if (b.c < p.lvl && (!best || p.lvl > best.lvl)) best = { dir: -1, lvl: p.lvl }; } }
    if (!best || i <= busyTo) continue;
    if (trend && trend(b.t + tfMs) !== best.dir) continue;
    const dir = best.dir, body = Math.abs(b.c - b.o), rng = b.h - b.l || 1e-12;
    if (opt.strong && !(dir === 1 ? b.c > b.o && (b.c - b.l) / rng > 0.6 : b.c < b.o && (b.h - b.c) / rng > 0.6)) continue;
    const entry = b.c, stop = dir === 1 ? b.l - (opt.buf ?? 0.1) * a[i] : b.h + (opt.buf ?? 0.1) * a[i], risk = Math.abs(entry - stop);
    let tgt = null;
    for (const p of act) { if (p.taken || p.side !== dir) continue;
      if (dir === 1 && p.lvl > entry && (tgt === null || p.lvl < tgt)) tgt = p.lvl;
      if (dir === -1 && p.lvl < entry && (tgt === null || p.lvl > tgt)) tgt = p.lvl; }
    if (tgt === null || Math.abs(tgt - entry) / risk < opt.minRR) continue;
    const t = run(k, i, dir, entry, stop, tgt, opt.hold); out.push(t); busyTo = t.j;
  }
  return out;
}
function run(k, i, dir, entry, stop, tgt, hold) {
  let j = i + 1, exit = null; const end = Math.min(k.length, i + 1 + hold);
  for (; j < end; j++) { const b = k[j];
    if (dir === 1 ? b.l <= stop : b.h >= stop) { exit = stop; break; }
    if (dir === 1 ? b.h >= tgt : b.l <= tgt) { exit = tgt; break; } }
  if (exit === null) { j = end - 1; exit = k[j].c; }
  const gross = dir * (exit - entry) / entry, risk = Math.abs(entry - stop) / entry;
  return { i, j, t: k[i].t, dir, gross, risk, rr: Math.abs(tgt - entry) / Math.abs(entry - stop) };
}
// Резултат во R со провизии; последните 30% со двојни провизии (скриен тест)
function score(T, k) { const cut = k[Math.floor(k.length * 0.7)].t;
  const f = (x, m) => (x.gross - FEE * m) / x.risk;
  const A = T.filter(x => x.t < cut), B = T.filter(x => x.t >= cut);
  const s = (X, m) => ({ n: X.length, w: X.filter(x => x.gross - FEE * m > 0).length, sum: X.reduce((q, x) => q + f(x, m), 0), g: X.reduce((q, x) => q + x.gross / x.risk, 0) });
  return { is: s(A, 1), oos: s(B, 2), all: s(T, 1), fee: T.length ? T.reduce((q, x) => q + FEE / x.risk, 0) / T.length : 0, rr: T.length ? T.reduce((q, x) => q + x.rr, 0) / T.length : 0 }; }

// Пулс главна (како ботот): одлука + BTC филтер + поголема рамка, стоп 1.5 ATR, цел 3R
const UP = { '15m': '1h', '1h': '4h', '4h': null };
const trendAt0 = (A, i) => { const c = A.c[i]; return c > A.e50[i] && A.e20[i] > A.e50[i] ? 1 : c < A.e50[i] && A.e20[i] < A.e50[i] ? -1 : 0; };
function pulsTrades(coin, tf, k) {
  const A = indicators(k), hk = UP[tf] && load(coin, UP[tf]), H = hk && indicators(hk);
  const lead = coin !== 'BTC' && indicators(load('BTC', tf)), lmap = lead && new Map(lead.k.map((b, i) => [b.t, i]));
  const hm = new Int32Array(k.length).fill(-1);
  if (H) { let j = -1; for (let i = 0; i < k.length; i++) { const cl = k[i].t + MS[tf]; while (j + 1 < hk.length && hk[j+1].t + MS[UP[tf]] <= cl) j++; hm[i] = j; } }
  const sig = (A, i) => { const d = verdict(A, i).dir; if (!d) return 0;
    if (H) { const h = hm[i]; if (h < 60 || trendAt(H, h) !== d) return 0; }
    if (lead) { const j = lmap.get(A.k[i].t); if (j != null && j >= 60) { const lt = trendAt(lead, j); if ((d === 1 && lt === -1) || (d === -1 && lt === 1)) return 0; } }
    return d; };
  return sim(A, sig, 0, k.length, 1).map(x => ({ i: x.i, j: x.j, t: x.t, dir: x.dir, gross: x.gross, risk: x.risk, rr: 3 }));
}

const trendAt = trendAt0;
const VARIANTS = [
  // [име, рамка за ликвидност, L, рамка за реакција, опции]
  ['Еднa рамка 15м', '15m', 3, '15m', {}],
  ['Една рамка 1ч', '1h', 3, '1h', {}],
  ['Една рамка 4ч', '4h', 3, '4h', {}],
  ['Милош: ликвидност 4ч → реакција 15м', '4h', 3, '15m', {}],
  ['Милош: ликвидност 4ч → реакција 1ч', '4h', 3, '1h', {}],
  ['Милош 4ч→15м + силна свеќа', '4h', 3, '15m', { strong: true }],
  ['Милош 4ч→15м, само „важна“ ликвидност (L=10)', '4h', 10, '15m', {}],
  ['Милош 4ч→1ч, само „важна“ ликвидност (L=10)', '4h', 10, '1h', {}],
  ['Милош 4ч→15м, цел најмалку 3R', '4h', 3, '15m', { minRR: 3 }],
  ['Милош 4ч→1ч, цел најмалку 3R', '4h', 3, '1h', { minRR: 3 }],
  ['Милош 4ч→15м, само во насока на 4ч трендот', '4h', 3, '15m', { trend: true }],
  ['Милош 4ч→1ч, само во насока на 4ч трендот', '4h', 3, '1h', { trend: true }],
  ['Една рамка 4ч, само со трендот', '4h', 3, '4h', { trend: true }],
  ['Милош 4ч→1ч, тренд + поширок стоп (0.5 ATR)', '4h', 3, '1h', { trend: true, buf: 0.5 }],
  ['Една рамка 4ч, тренд + поширок стоп (0.5 ATR)', '4h', 3, '4h', { trend: true, buf: 0.5 }],
];
const fmt = s => `${s.n} тр, ${s.n ? Math.round(s.w / s.n * 100) : 0}% погодок, ${s.sum >= 0 ? '+' : ''}${s.sum.toFixed(1)}R`;
const res = {};
for (const [name, ltf, L, rtf, o] of VARIANTS) {
  const opt = { minRR: 1, hold: rtf === '15m' ? 96 : 48, ...o }; let T = { is: [], oos: [], all: [] }, agg = null, per = [];
  for (const c of COINS) { const k = load(c, rtf), lk = load(c, ltf); if (!k || !lk) continue;
    const P = pivots(lk, L, MS[ltf]).sort((a, b) => a.known - b.known);
    let trend = null;
    if (opt.trend) { const H = indicators(load(c, '4h')); trend = tEnd => { let lo = 0, hi = H.k.length - 1, j = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (H.k[m].t + MS['4h'] <= tEnd) { j = m; lo = m + 1; } else hi = m - 1; }
      return j < 60 ? 0 : trendAt(H, j); }; }
    const tr = sweepTrades(k, P, MS[rtf], opt, trend), s = score(tr, k); per.push([c, s]);
    agg = agg ? merge(agg, s) : s; }
  res[name] = { agg, per };
  console.log(`\n${name}\n  сите: ${fmt(agg.all)} | стари 70%: ${fmt(agg.is)} | скриени 30% (2× пров.): ${fmt(agg.oos)} | без пров.: ${agg.all.g >= 0 ? '+' : ''}${agg.all.g.toFixed(1)}R | просечен R:R ${agg.rr.toFixed(1)} | провизија по трејд ${agg.fee.toFixed(2)}R`);
  console.log('  ' + per.map(([c, s]) => `${c} ${s.all.sum >= 0 ? '+' : ''}${s.all.sum.toFixed(0)}`).join(' · '));
}
for (const tf of ['15m', '1h', '4h']) { let agg = null; const per = [];
  for (const c of COINS) { const k = load(c, tf); if (!k) continue; const s = score(pulsTrades(c, tf, k), k); per.push([c, s]); agg = agg ? merge(agg, s) : s; }
  res['Пулс ' + tf] = { agg, per };
  console.log(`\nПУЛС главна ${tf}\n  сите: ${fmt(agg.all)} | стари 70%: ${fmt(agg.is)} | скриени 30% (2× пров.): ${fmt(agg.oos)} | без пров.: ${agg.all.g >= 0 ? '+' : ''}${agg.all.g.toFixed(1)}R | провизија по трејд ${agg.fee.toFixed(2)}R`);
  console.log('  ' + per.map(([c, s]) => `${c} ${s.all.sum >= 0 ? '+' : ''}${s.all.sum.toFixed(0)}`).join(' · ')); }
function merge(a, b) { const m = (x, y) => ({ n: x.n + y.n, w: x.w + y.w, sum: x.sum + y.sum, g: x.g + y.g });
  const n = a.all.n + b.all.n;
  return { is: m(a.is, b.is), oos: m(a.oos, b.oos), all: m(a.all, b.all), fee: n ? (a.fee * a.all.n + b.fee * b.all.n) / n : 0, rr: n ? (a.rr * a.all.n + b.rr * b.all.n) / n : 0 }; }
import { writeFileSync } from 'node:fs'; writeFileSync(new URL('./sweep-results.json', import.meta.url), JSON.stringify(res));
