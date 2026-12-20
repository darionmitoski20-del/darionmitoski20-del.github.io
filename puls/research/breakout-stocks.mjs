// Тест: акции, само LONG, дневен пробив на 20-дневен врв (над EMA200, ADX≥20), стоп 2×ATR, цел 3R, макс. 30 дена.
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const D = new URL('../data/stocks/', import.meta.url).pathname;
for (const [name, syms] of [['сите 5', ['AAPL','NVDA','TSLA','MSFT','SPY']], ['без SPY', ['AAPL','NVDA','TSLA','MSFT']]]) {
  let all = [];
  for (const s of syms) { const k = JSON.parse(readFileSync(`${D}${s}_1d.json`, 'utf8')).bars.map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] })), A = indicators(k);
    let i = 210; while (i < k.length - 2) { let mx = -1e18; for (let j = i - 20; j < i; j++) mx = Math.max(mx, k[j].h);
      if (!(k[i].c > mx && k[i].c > A.e200[i] && A.adx[i] >= 20)) { i++; continue; }
      const e = i + 1, entry = k[e].o, R = 2 * A.a[i], stop = entry - R, tgt = entry + 3 * R; let j = e, r = null;
      for (; j < k.length && j < e + 30; j++) { if (k[j].l <= stop) { r = -1; break; } if (k[j].h >= tgt) { r = 3; break; } }
      if (r === null) { j = Math.min(j, k.length - 1); r = (k[j].c - entry) / R; }
      const fee = FEE * entry / R; all.push({ t: k[e].t, net: r - fee, net2: r - 2 * fee, g: r }); i = j + 1; } }
  all.sort((a, b) => a.t - b.t); const cut = all[Math.floor(all.length * 0.7)].t; // време на 70% од сигналите
  const f = (X, k) => X.reduce((s, x) => s + x[k], 0), A = all.filter(x => x.t < cut), B = all.filter(x => x.t >= cut);
  let eq = 0, pk = 0, dd = 0; for (const x of all) { eq += x.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  console.log(`${name}: ${all.length} тр, ${Math.round(all.filter(x => x.net > 0).length / all.length * 100)}% погодок, нето ${f(all, 'net').toFixed(1)}R (без пров. ${f(all, 'g').toFixed(1)}R) | стари ${f(A, 'net').toFixed(1)}R (${A.length}) | скриени 1× ${f(B, 'net').toFixed(1)}R, 2× ${f(B, 'net2').toFixed(1)}R (${B.length}) | пад −${dd.toFixed(1)}R`); }
