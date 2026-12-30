// Тест на делот што може да се тестира: цена + волумен, стоп 2×ATR, цел 2R, 20 дена, провизија 0,2%.
import {readFileSync} from 'node:fs';
import {priceScore, riskGate, track} from '../bot/skener-logic.mjs';
const all = []; let base = [];
for (const s of ['AAPL', 'NVDA', 'TSLA', 'MSFT']) {
  const k = JSON.parse(readFileSync(new URL(`../data/stocks/${s}_1d.json`, import.meta.url))).bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5]}));
  const run = (cond, out) => { for (let i = 200; i < k.length - 1;) { const p = priceScore(k, i); if (p && cond(p)) { const r = track(k, i, p.atr); if (r?.res) { out.push({s, y: new Date(k[i].t).getUTCFullYear(), r: r.rNet}); i = r.j; continue; } } i++; } };
  const ok = p => !riskGate({p, earnIn: null, earnKnown: true, fin: {eq: 1}, sector: ''}).bad.length;
  run(p => p.score >= 40 && ok(p), all); run(ok, base);
}
const show = (n, a) => { const m = a.reduce((x, y) => x + y.r, 0) / a.length, sd = Math.sqrt(a.reduce((x, y) => x + (y.r - m) ** 2, 0) / (a.length - 1)), e = 1.96 * sd / Math.sqrt(a.length);
  console.log(n, `трејдови ${a.length}, во плус ${Math.round(a.filter(x => x.r > 0).length / a.length * 100)}%, просек ${m.toFixed(2)}R [${(m - e).toFixed(2)}, ${(m + e).toFixed(2)}], вкупно ${(m * a.length).toFixed(1)}R`); };
show('Скенер (≥40 поени):', all); show('Споредба (само над SMA200):', base);
for (const y of [2023, 2024, 2025, 2026]) { const a = all.filter(x => x.y === y); if (a.length > 1) show(' ' + y, a); }
