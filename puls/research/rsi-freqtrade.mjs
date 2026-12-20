// Тест: примерната RSI стратегија од Freqtrade (SampleStrategy, само LONG) наспроти Пулс 4ч.
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const D = new URL('./data/', import.meta.url).pathname;
const COINS = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'];
const TFM = { '15m': 15, '1h': 60, '4h': 240 };
const load = (c, tf) => JSON.parse(readFileSync(`${D}${c}_${tf}.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] }));
const emaS = (x, n) => { const o = []; const a = 2 / (n + 1); let p = x[0]; for (let i = 0; i < x.length; i++) { p = i ? x[i] * a + p * (1 - a) : x[0]; o.push(p); } return o; };
const tema = x => { const e1 = emaS(x, 9), e2 = emaS(e1, 9), e3 = emaS(e2, 9); return x.map((_, i) => 3 * e1[i] - 3 * e2[i] + e3[i]); };
function sig(k) { const A = indicators(k), c = k.map(b => b.c), T = tema(c), n = k.length, mid = [];
  for (let i = 0; i < n; i++) { if (i < 19) { mid.push(NaN); continue; } let s = 0; for (let j = i - 19; j <= i; j++) s += c[j]; mid.push(s / 20); }
  const enter = Array(n).fill(false), exit = Array(n).fill(false);
  for (let i = 30; i < n; i++) { const r = A.r[i], p = A.r[i - 1];
    enter[i] = p < 30 && r >= 30 && T[i] <= mid[i] && T[i] > T[i - 1];
    exit[i] = p < 70 && r >= 70 && T[i] > mid[i] && T[i] < T[i - 1]; }
  return { enter, exit }; }
// режими: 'default' = Freqtrade стандард (ROI табела 4%/2%/1%, стоп −10%); 'signal' = само RSI излез + стоп −10%
function trades(k, tf, mode) { const { enter, exit } = sig(k), out = [], m = TFM[tf]; let i = 30;
  while (i < k.length - 2) {
    if (!enter[i]) { i++; continue; }
    const e = i + 1, entry = k[e].o; let j = e, px = null;
    for (; j < k.length; j++) { const b = k[j], el = (j - e) * m;
      if (b.l <= entry * 0.9) { px = entry * 0.9; break; }
      if (mode === 'default') { const need = el < 30 ? 0.04 : el < 60 ? 0.02 : 0.01; if (b.h >= entry * (1 + need)) { px = entry * (1 + need); break; } }
      if (exit[j] && j + 1 < k.length) { px = k[j + 1].o; j = j + 1; break; } }
    if (px === null) { j = k.length - 1; px = k[j].c; }
    out.push({ t: k[e].t, ret: px / entry - 1, bars: j - e }); i = j + 1; }
  return out; }
const rep = (T, cut) => { const f = (X, m) => X.reduce((s, x) => s + (x.ret - FEE * m) * 100, 0);
  const A = T.filter(x => x.t < cut), B = T.filter(x => x.t >= cut);
  return { n: T.length, w: T.filter(x => x.ret - FEE > 0).length, all: f(T, 1), is: f(A, 1), oos: f(B, 2), gross: T.reduce((s, x) => s + x.ret * 100, 0), bars: T.length ? T.reduce((s, x) => s + x.bars, 0) / T.length : 0 }; };
const fmt = s => `${s.n} тр, ${s.n ? Math.round(s.w / s.n * 100) : 0}% погодок, вкупно ${s.all >= 0 ? '+' : ''}${s.all.toFixed(0)}% (без пров. ${s.gross >= 0 ? '+' : ''}${s.gross.toFixed(0)}%) | стари ${s.is >= 0 ? '+' : ''}${s.is.toFixed(0)}% | скриени (2× пров.) ${s.oos >= 0 ? '+' : ''}${s.oos.toFixed(0)}% | просек ${s.bars.toFixed(0)} свеќи`;
for (const tf of ['15m', '1h', '4h']) for (const mode of ['default', 'signal']) {
  let agg = { n: 0, w: 0, all: 0, is: 0, oos: 0, gross: 0, bars: 0 }, per = [], bh = 0;
  for (const c of COINS) { const k = load(c, tf), cut = k[Math.floor(k.length * 0.7)].t, r = rep(trades(k, tf, mode), cut); per.push(`${c} ${r.all >= 0 ? '+' : ''}${r.all.toFixed(0)}`);
    for (const x of ['n', 'w', 'all', 'is', 'oos', 'gross']) agg[x] += r[x]; agg.bars += r.bars * r.n; bh += (k.at(-1).c / k[0].c - 1) * 100; }
  agg.bars = agg.n ? agg.bars / agg.n : 0;
  console.log(`\nRSI Freqtrade ${tf} · ${mode === 'default' ? 'стандардни ROI + стоп −10%' : 'само RSI излез + стоп −10%'}\n  ${fmt(agg)}\n  по коина (%): ${per.join(' · ')}\n  (купи и држи, просек на 11 коини за истиот период: ${(bh / COINS.length).toFixed(0)}%)`); }
