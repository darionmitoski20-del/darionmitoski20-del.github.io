import fs from 'fs';
const ld = s => JSON.parse(fs.readFileSync(`data/stocks/${s}_1d.json`)).bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]}));
const sma = (a, n, i) => { let s = 0; for (let k = i - n + 1; k <= i; k++) s += a[k]; return s / n; };
const rsi = (c, n, i) => { let g = 0, l = 0; for (let k = i - n + 1; k <= i; k++) { const d = c[k] - c[k - 1]; if (d > 0) g += d; else l -= d; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
for (const FEEP of [0.2, 0.1, 0.05]) {
  const byY = {}, all = []; 
  for (const s of ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'SPY']) { const d = ld(s), c = d.map(x => x.c); let i = 200;
    while (i < d.length - 2) {
      if (c[i] > sma(c, 200, i) && rsi(c, 2, i) < 10) { const e = d[i + 1].o; let j = i + 1;
        for (; j < Math.min(d.length - 1, i + 11); j++) if (c[j] > sma(c, 5, j)) break;
        const p = (c[j] / e - 1) * 100 - FEEP, y = new Date(d[j].t).getUTCFullYear(); (byY[y] = byY[y] || []).push(p); all.push(p); i = j + 1; } else i++; } }
  console.log(`провизија ${FEEP}%: вкупно ${all.reduce((a, b) => a + b, 0).toFixed(1)}% на ${all.length} тр, просек ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(2)}%; по година:`, Object.entries(byY).map(([y, a]) => `${y}: ${a.length} тр ${a.reduce((s, x) => s + x, 0).toFixed(1)}%`).join(' | '));
}
// најлоша трговија и проценти на загуби >5%
