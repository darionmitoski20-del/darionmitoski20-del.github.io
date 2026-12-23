// Проверка: дали „Боленџер 2σ враќање 4 ч“ (стоп 2×ATR, цел 1,5×ATR) важи и на другите коини, не само LINK
import fs from 'fs';
import {indicators} from '../bot/logic.mjs';
const FEE = 0.002;
const load = (c, tf) => JSON.parse(fs.readFileSync(`data/${c}_${tf}.json`)).map(r => ({t: r[0], o: r[1], h: r[2], l: r[3], c: r[4]}));
const sma = (c, n) => c.map((_, i) => { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) s += c[k]; return s / n; });
for (const [sm, tm] of [[2, 1.5], [2, 2], [3, 1.5]]) {
  console.log(`--- стоп ${sm}×ATR цел ${tm}×ATR, 4 ч, Боленџер 2σ`);
  let tot = 0, totWin = 0, totN = 0;
  for (const c of ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'LINK', 'BNB', 'ADA', 'AVAX', 'LTC', 'ENA']) {
    let k; try { k = load(c, '4h'); } catch { continue; } const A = indicators(k), cl = k.map(x => x.c), m = sma(cl, 20);
    const sd = cl.map((_, i) => { if (i < 19) return NaN; let s = 0; for (let j = i - 19; j <= i; j++) s += (cl[j] - m[i]) ** 2; return Math.sqrt(s / 20); });
    const T = []; let i = 210;
    while (i < k.length - 2) { const d = cl[i] < m[i] - 2 * sd[i] ? 1 : cl[i] > m[i] + 2 * sd[i] ? -1 : 0; if (!d) { i++; continue; }
      const e = i + 1, entry = k[e].o, risk = sm * A.a[i], stop = entry - d * risk, tgt = entry + d * tm * A.a[i]; let j = e, r = null;
      for (; j < k.length && j < e + 30; j++) { const b = k[j]; if (d === 1 ? b.l <= stop : b.h >= stop) { r = -1; break; } if (d === 1 ? b.h >= tgt : b.l <= tgt) { r = tm / sm; break; } }
      if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / risk; }
      T.push({t: k[e].t, d, net: r - FEE / (risk / entry)}); i = j + 1; }
    const S = a => a.reduce((s, x) => s + x.net, 0), cut = Math.floor(T.length * 0.7), te = T.slice(cut), w = T.filter(x => x.net > 0).length;
    tot += S(T); totWin += w; totN += T.length;
    console.log(`${c}: ${T.length} тр, ${Math.round(w / T.length * 100)}% погодок, нето ${S(T).toFixed(1)}R | скриени ${te.length} тр ${S(te).toFixed(1)}R | LONG ${S(T.filter(x => x.d === 1)).toFixed(1)} SHORT ${S(T.filter(x => x.d === -1)).toFixed(1)}`);
  }
  console.log(`ВКУПНО сите коини: ${totN} тр, ${Math.round(totWin / totN * 100)}% погодок, ${tot.toFixed(1)}R`);
}
