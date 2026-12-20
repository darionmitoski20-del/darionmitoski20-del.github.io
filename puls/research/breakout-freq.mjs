// Тест: колку почесто можат да доаѓаат сигнали на акции (пократок пробив, без ADX, 4ч) и по која цена.
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const D = new URL('../data/stocks/', import.meta.url).pathname, SY = ['AAPL','NVDA','TSLA','MSFT','SPY'];
const MS = { '1d': 864e5, '4h': 144e5 };
function run(tf, look, adxMin, tgtR, maxBars, trendEma) { let all = [], span = 0;
  for (const s of SY) { const k = JSON.parse(readFileSync(`${D}${s}_${tf}.json`, 'utf8')).bars.map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] })), A = indicators(k);
    span = Math.max(span, (k.at(-1).t - k[210].t) / 864e5);
    let i = 210; while (i < k.length - 2) { let mx = -1e18; for (let j = i - look; j < i; j++) mx = Math.max(mx, k[j].h);
      if (!(k[i].c > mx && k[i].c > A[trendEma][i] && A.adx[i] >= adxMin)) { i++; continue; }
      const e = i + 1, entry = k[e].o, R = 2 * A.a[i], stop = entry - R, tgt = entry + tgtR * R; let j = e, r = null;
      for (; j < k.length && j < e + maxBars; j++) { if (k[j].l <= stop) { r = -1; break; } if (k[j].h >= tgt) { r = tgtR; break; } }
      if (r === null) { j = Math.min(j, k.length - 1); r = (k[j].c - entry) / R; }
      const fee = FEE * entry / R; all.push({ t: k[e].t, net: r - fee, net2: r - 2 * fee }); i = j + 1; } }
  all.sort((a, b) => a.t - b.t); const cut = all[Math.floor(all.length * 0.7)].t;
  const f = (X, k) => X.reduce((s, x) => s + x[k], 0), B = all.filter(x => x.t >= cut);
  return `${all.length} сигнали (≈${(all.length / (span / 30)).toFixed(1)}/месец), ${Math.round(all.filter(x => x.net > 0).length / all.length * 100)}% погодок, нето ${f(all, 'net').toFixed(1)}R, на ${(f(all, 'net') / all.length).toFixed(2)}R/сигнал | скриени 1× ${f(B, 'net').toFixed(1)}R, 2× ${f(B, 'net2').toFixed(1)}R (${B.length})`; }
for (const [tf, look, adx, tgt, mb, ema] of [
  ['1d', 20, 20, 3, 30, 'e200'], ['1d', 10, 20, 3, 30, 'e200'], ['1d', 10, 0, 3, 30, 'e200'], ['1d', 10, 0, 2, 20, 'e200'], ['1d', 20, 0, 3, 30, 'e200'], ['1d', 10, 0, 3, 30, 'e50'], ['1d', 5, 0, 2, 15, 'e200'],
  ['4h', 20, 20, 3, 60, 'e200'], ['4h', 20, 0, 3, 60, 'e200'], ['4h', 10, 0, 2, 40, 'e200'], ['4h', 10, 0, 3, 40, 'e200']])
  console.log(`${tf} врв ${look}, ADX≥${adx}, цел ${tgt}R, над ${ema}: ${run(tf, look, adx, tgt, mb, ema)}`);
