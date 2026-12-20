import { readFileSync } from 'node:fs';
import { sessions, signalIn, outcome, FEE } from '../bot/orb-logic.mjs';
const D = new URL('../data/stocks/', import.meta.url).pathname;
let all = [];
for (const s of ['AAPL','NVDA','TSLA','MSFT','SPY']) { const k = JSON.parse(readFileSync(`${D}${s}_15m.json`, 'utf8')).bars.map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
  for (const [d, bars] of sessions(k)) { const g = signalIn(bars); if (!g) continue; const o = outcome(bars, g); if (!o) continue;
    const fee = FEE * g.entry / Math.abs(g.entry - g.stop); all.push({ s, d, dir: g.dir, r: o.r, net: o.r - fee }); } }
const f = X => X.reduce((a, x) => a + x.net, 0);
console.log(`дена: ${new Set(all.map(x => x.d)).size}, сигнали ${all.length}, погодок ${Math.round(all.filter(x => x.net > 0).length / all.length * 100)}%, нето ${f(all).toFixed(1)}R (без пров. ${all.reduce((a, x) => a + x.r, 0).toFixed(1)}R)`);
console.log(`LONG ${f(all.filter(x => x.dir === 1)).toFixed(1)}R (${all.filter(x => x.dir === 1).length}) · SHORT ${f(all.filter(x => x.dir === -1)).toFixed(1)}R (${all.filter(x => x.dir === -1).length})`);
for (const s of ['AAPL','NVDA','TSLA','MSFT','SPY']) console.log(s, f(all.filter(x => x.s === s)).toFixed(1) + 'R', all.filter(x => x.s === s).length);
