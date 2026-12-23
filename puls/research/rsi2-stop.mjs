// RSI2 со заштитен стоп (22.12.2026): дали стоп под влезот го крати големиот губиток
import fs from 'fs';
const FEE = 0.2;
const ld = s => JSON.parse(fs.readFileSync(`data/stocks/${s}_1d.json`)).bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]}));
const sma = (a, n, i) => { let s = 0; for (let k = i - n + 1; k <= i; k++) s += a[k]; return s / n; };
const rsi = (c, n, i) => { let g = 0, l = 0; for (let k = i - n + 1; k <= i; k++) { const d = c[k] - c[k - 1]; if (d > 0) g += d; else l -= d; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
const atr = (d, i, n = 14) => { let s = 0; for (let k = i - n + 1; k <= i; k++) s += Math.max(d[k].h - d[k].l, Math.abs(d[k].h - d[k - 1].c), Math.abs(d[k].l - d[k - 1].c)); return s / n; };
for (const M of [0, 2, 3, 4]) {
  const tr = [];
  for (const s of ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'SPY']) { const d = ld(s), c = d.map(x => x.c); let i = 200;
    while (i < d.length - 2) {
      if (c[i] > sma(c, 200, i) && rsi(c, 2, i) < 10) {
        const e = d[i + 1].o, stop = M ? e - M * atr(d, i) : -Infinity; let j = i + 1, x = null;
        for (; j < Math.min(d.length - 1, i + 11); j++) { if (d[j].l <= stop) { x = Math.min(stop, d[j].o); break; } if (c[j] > sma(c, 5, j)) break; }
        if (x === null) x = c[j];
        tr.push({t: d[j].t, p: (x / e - 1) * 100 - FEE}); i = j + 1;
      } else i++;
    } }
  tr.sort((a, b) => a.t - b.t);
  const S = a => a.reduce((s, x) => s + x.p, 0), cut = Math.floor(tr.length * 0.7), h = tr.slice(cut), w = tr.filter(x => x.p > 0).length;
  const yr = {}; for (const x of tr) { const y = new Date(x.t).getUTCFullYear(); yr[y] = (yr[y] || 0) + x.p; }
  console.log(`стоп ${M ? M + '×ATR' : 'нема'}: ${tr.length} тр, ${Math.round(w / tr.length * 100)}% погодок, нето ${S(tr).toFixed(1)}%, најлоша ${Math.min(...tr.map(x => x.p)).toFixed(1)}% | скриени ${S(h).toFixed(1)}% (2×: ${(S(h) - h.length * FEE).toFixed(1)}%) | по година ${Object.entries(yr).map(([a, b]) => a + ':' + b.toFixed(0)).join(' ')}`);
}
