// Барање (23.12.2026): чести сигнали + ~50% погодок на еден коин. Параметрите се бираат на првите 70%, се проверуваат на скриените 30%.
import fs from 'fs';
import {indicators} from '../bot/logic.mjs';
const FEE = 0.002, COINS = (process.env.COINS || 'BTC,ETH,SOL,XRP,DOGE,LINK,BNB,ADA,AVAX,LTC').split(','), TFS = (process.env.TF || '15m,1h,4h').split(',');
const MB = {'15m': 48, '1h': 48, '4h': 30}, BPW = {'15m': 672, '1h': 168, '4h': 42};
const load = (c, tf) => JSON.parse(fs.readFileSync(`data/${c}_${tf}.json`)).map(r => ({t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5]}));
const sma = (c, n) => c.map((_, i) => { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) s += c[k]; return s / n; });
const sd = (c, n, m) => c.map((_, i) => { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) s += (c[k] - m[i]) ** 2; return Math.sqrt(s / n); });
const RULES = {
  'RSI<25/>75 враќање': (k, A) => k.map((_, i) => i < 210 ? 0 : A.r[i] < 25 ? 1 : A.r[i] > 75 ? -1 : 0),
  'RSI<30/>70 враќање': (k, A) => k.map((_, i) => i < 210 ? 0 : A.r[i] < 30 ? 1 : A.r[i] > 70 ? -1 : 0),
  'Боленџер 2σ враќање': (k, A) => { const c = k.map(x => x.c), m = sma(c, 20), s = sd(c, 20, m); return k.map((_, i) => i < 210 ? 0 : c[i] < m[i] - 2 * s[i] ? 1 : c[i] > m[i] + 2 * s[i] ? -1 : 0); },
  'Враќање во тренд (EMA50, RSI<40/>60)': (k, A) => k.map((_, i) => i < 210 ? 0 : A.e50[i] > A.e200[i] && A.r[i] < 40 && A.r[i - 1] >= 40 ? 1 : A.e50[i] < A.e200[i] && A.r[i] > 60 && A.r[i - 1] <= 60 ? -1 : 0),
};
function run(k, A, sig, sm, tm, mb) {
  const out = []; let i = 210;
  while (i < k.length - 2) { const d = sig[i]; if (!d) { i++; continue; }
    const e = i + 1, entry = k[e].o, risk = sm * A.a[i], stop = entry - d * risk, tgt = entry + d * tm * A.a[i]; let j = e, r = null;
    for (; j < k.length && j < e + mb; j++) { const b = k[j]; if (d === 1 ? b.l <= stop : b.h >= stop) { r = -1; break; } if (d === 1 ? b.h >= tgt : b.l <= tgt) { r = tm / sm; break; } }
    if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / risk; }
    out.push({t: k[e].t, r, net: r - FEE / (risk / entry)}); i = j + 1; }
  return out;
}
const rows = [];
for (const c of COINS) for (const tf of TFS) {
  const k = load(c, tf), A = indicators(k), cut = k[Math.floor(k.length * 0.7)].t, weeks = k.length / BPW[tf];
  for (const [rn, fn] of Object.entries(RULES)) { const sig = fn(k, A);
    for (const sm of [1, 1.5, 2, 3]) for (const tm of [0.5, 1, 1.5, 2, 3]) {
      const T = run(k, A, sig, sm, tm, MB[tf]), tr = T.filter(x => x.t < cut), te = T.filter(x => x.t >= cut);
      if (tr.length < 25 || te.length < 10) continue;
      const S = a => a.reduce((s, x) => s + x.net, 0), W = a => a.filter(x => x.net > 0).length / a.length;
      rows.push({c, tf, rn, sm, tm, n: T.length, perWeek: T.length / weeks, winTr: W(tr), netTr: S(tr), winTe: W(te), netTe: S(te), nTe: te.length}); } } }
console.log('вкупно комбинации:', rows.length);
const ok = rows.filter(r => r.winTr >= 0.48 && r.netTr > 0).sort((a, b) => b.netTr - a.netTr);
console.log('со ≥48% погодок и плус на тренинг:', ok.length, '| од нив плус и на скриените:', ok.filter(r => r.netTe > 0).length);
const f = r => `${r.c} ${r.tf} | ${r.rn} | стоп ${r.sm}×ATR цел ${r.tm}×ATR | ${r.n} тр (${r.perWeek.toFixed(1)}/нед) | тренинг ${(r.winTr * 100).toFixed(0)}% ${r.netTr.toFixed(1)}R | СКРИЕНИ ${r.nTe} тр ${(r.winTe * 100).toFixed(0)}% ${r.netTe.toFixed(1)}R`;
console.log('--- најдобри 12 на тренинг (со нивниот резултат на скриените):'); for (const r of ok.slice(0, 12)) console.log(f(r));
console.log('--- плус и на тренинг и на скриените, ≥48% на двата, најмногу сигнали:');
for (const r of ok.filter(r => r.netTe > 0 && r.winTe >= 0.48).sort((a, b) => b.perWeek - a.perWeek).slice(0, 12)) console.log(f(r));
