// Нови идеи (22.12.2026): RSI2 и IBS (акции, дневен) + крипто моментум ротација (лонг најдобри / шорт најлоши)
import fs from 'fs';
const FEE = 0.002;
const ld = s => JSON.parse(fs.readFileSync(`data/stocks/${s}_1d.json`)).bars.map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]}));
const sma = (a, n, i) => { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) s += a[k]; return s / n; };
const rsi = (c, n, i) => { if (i < n) return NaN; let g = 0, l = 0; for (let k = i - n + 1; k <= i; k++) { const d = c[k] - c[k - 1]; if (d > 0) g += d; else l -= d; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
function stat(name, tr) { // tr: [{t, p}] p = нето % по трговија (при 1× провизија), t = време на излез
  tr.sort((a, b) => a.t - b.t);
  const cut = Math.floor(tr.length * 0.7), hid = tr.slice(cut);
  const S = a => a.reduce((s, x) => s + x.p, 0), w = tr.filter(x => x.p > 0).length;
  const fee2 = x => x.p - FEE * 100; // уште една провизија (2×)
  const dd = (() => { let e = 0, pk = 0, d = 0; for (const x of tr) { e += x.p; pk = Math.max(pk, e); d = Math.max(d, pk - e); } return d; })();
  console.log(`${name}: ${tr.length} тр, ${tr.length ? Math.round(w / tr.length * 100) : 0}% погодок, нето ${S(tr).toFixed(1)}%, просек ${(S(tr) / (tr.length || 1)).toFixed(2)}%/тр | скриени ${hid.length} тр: ${S(hid).toFixed(1)}% (2×: ${hid.reduce((s, x) => s + fee2(x), 0).toFixed(1)}%) | пад −${dd.toFixed(1)}%`);
}
const SYM = ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'SPY'];
// 1) Connors RSI2: close>SMA200, RSI2<10 → лонг на следно отворање; излез close>SMA5 (или 10 дена)
for (const [lo, label] of [[10, 'RSI2<10'], [5, 'RSI2<5']]) {
  const tr = [];
  for (const s of SYM) { const d = ld(s), c = d.map(x => x.c); let i = 200;
    while (i < d.length - 2) {
      if (c[i] > sma(c, 200, i) && rsi(c, 2, i) < lo) {
        const e = d[i + 1].o; let j = i + 1;
        for (; j < Math.min(d.length - 1, i + 11); j++) if (c[j] > sma(c, 5, j)) break;
        const x = c[j]; tr.push({t: d[j].t, p: (x / e - 1) * 100 - FEE * 100, s}); i = j + 1;
      } else i++;
    } }
  stat('Акции 1д ' + label + ' (SMA200, излез SMA5)', tr);
  if (lo === 10) { const m = {}; for (const x of tr) m[x.s] = (m[x.s] || 0) + x.p; console.log('   по акција:', Object.entries(m).map(([k, v]) => k + ' ' + v.toFixed(1) + '%').join(' · ')); }
}
// 2) IBS: (close-low)/(high-low) < 0.2 и close>SMA200 → лонг; излез IBS>0.8 или 5 дена
{ const tr = [];
  for (const s of SYM) { const d = ld(s), c = d.map(x => x.c); let i = 200;
    while (i < d.length - 2) {
      const r = d[i].h - d[i].l, ibs = r > 0 ? (d[i].c - d[i].l) / r : 0.5;
      if (c[i] > sma(c, 200, i) && ibs < 0.2) {
        const e = d[i + 1].o; let j = i + 1;
        for (; j < Math.min(d.length - 1, i + 6); j++) { const rr = d[j].h - d[j].l; if (rr > 0 && (d[j].c - d[j].l) / rr > 0.8) break; }
        tr.push({t: d[j].t, p: (d[j].c / e - 1) * 100 - FEE * 100}); i = j + 1;
      } else i++;
    } }
  stat('Акции 1д IBS<0,2 (SMA200, излез IBS>0,8)', tr); }
// 3) Крипто моментум ротација: од 4ч → дневни, неделно ребалансирање, лонг топ-3 / шорт дно-3 по принос од LB дена
const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'AVAX', 'LINK', 'LTC'];
const daily = {};
for (const c of COINS) { const b = JSON.parse(fs.readFileSync(`research/data/${c}_4h.json`)); const m = new Map();
  for (const x of b) { const d = Math.floor(x[0] / 864e5); m.set(d, x[4]); } daily[c] = m; }
const days = [...daily.BTC.keys()].sort((a, b) => a - b);
for (const LB of [7, 14, 30]) for (const [NT, dirs] of [[3, 'both'], [3, 'long'], [3, 'short']]) {
  const tr = [];
  for (let k = LB; k + 7 < days.length; k += 7) {
    const d0 = days[k], dB = days[k - LB], d1 = days[k + 7];
    const rk = COINS.map(c => ({c, r: daily[c].get(d0) / daily[c].get(dB) - 1})).filter(x => isFinite(x.r)).sort((a, b) => b.r - a.r);
    const L = rk.slice(0, NT), Sh = rk.slice(-NT);
    let p = 0, n = 0;
    if (dirs !== 'short') for (const x of L) { p += (daily[x.c].get(d1) / daily[x.c].get(d0) - 1) * 100 - FEE * 100; n++; }
    if (dirs !== 'long') for (const x of Sh) { p += -(daily[x.c].get(d1) / daily[x.c].get(d0) - 1) * 100 - FEE * 100; n++; }
    tr.push({t: d1, p: p / n});
  }
  stat(`Крипто ротација LB=${LB}д ${dirs} (недела)`, tr);
}
// обратна ротација (mean reversion): лонг најлоши, шорт најдобри
for (const LB of [7, 14]) { const tr = [];
  for (let k = LB; k + 7 < days.length; k += 7) {
    const d0 = days[k], dB = days[k - LB], d1 = days[k + 7];
    const rk = COINS.map(c => ({c, r: daily[c].get(d0) / daily[c].get(dB) - 1})).filter(x => isFinite(x.r)).sort((a, b) => b.r - a.r);
    let p = 0; for (const x of rk.slice(-3)) p += (daily[x.c].get(d1) / daily[x.c].get(d0) - 1) * 100 - FEE * 100;
    for (const x of rk.slice(0, 3)) p += -(daily[x.c].get(d1) / daily[x.c].get(d0) - 1) * 100 - FEE * 100;
    tr.push({t: d1, p: p / 6}); }
  stat(`Крипто ОБРАТНА ротација LB=${LB}д (недела)`, tr); }
console.log('дена крипто:', days.length);
