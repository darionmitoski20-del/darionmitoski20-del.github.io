// EUR/USD: пребарување на правила (23.12.2026). Параметри на првите 70%, проверка на скриените 30%, потоа проверка на други парови.
import fs from 'fs';
import {indicators} from '../bot/logic.mjs';
const PAIRS = (process.env.PAIRS || 'EURUSD').split(','), TFS = (process.env.TF || '15m,1h,4h,1d').split(',');
const feeOf = s => s === 'XAUUSD' ? 0.0004 : 0.0002;
const MB = {'15m': 96, '1h': 72, '4h': 60, '1d': 30};
const load = (s, tf) => JSON.parse(fs.readFileSync(`data/forex/${s}_${tf}.json`)).map(r => ({t: r[0], o: r[1], h: r[2], l: r[3], c: r[4]}));
const sma = (c, n) => c.map((_, i) => { if (i < n - 1) return NaN; let s = 0; for (let k = i - n + 1; k <= i; k++) s += c[k]; return s / n; });
const hiN = (k, i, n) => { let m = -1e18; for (let j = i - n; j < i; j++) m = Math.max(m, k[j].h); return m; }, loN = (k, i, n) => { let m = 1e18; for (let j = i - n; j < i; j++) m = Math.min(m, k[j].l); return m; };
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };
const hr = t => new Date(t).getUTCHours();
const RULES = {
  'RSI25/75 + ADX<20 (рамен пазар)': (k, A) => k.map((_, i) => i < 210 || A.adx[i] >= 20 ? 0 : A.r[i] < 25 ? 1 : A.r[i] > 75 ? -1 : 0),
  'RSI25/75 + ADX<25': (k, A) => k.map((_, i) => i < 210 || A.adx[i] >= 25 ? 0 : A.r[i] < 25 ? 1 : A.r[i] > 75 ? -1 : 0),
  'RSI25/75 + сесија 07–17 UTC': (k, A) => k.map((_, i) => i < 210 || hr(k[i].t) < 7 || hr(k[i].t) >= 17 ? 0 : A.r[i] < 25 ? 1 : A.r[i] > 75 ? -1 : 0),
  'RSI25/75 + во насока на EMA200': (k, A) => k.map((_, i) => i < 210 ? 0 : A.r[i] < 25 && k[i].c > A.e200[i] ? 1 : A.r[i] > 75 && k[i].c < A.e200[i] ? -1 : 0),
  'RSI30/70 + ADX<20 + сесија': (k, A) => k.map((_, i) => i < 210 || A.adx[i] >= 20 || hr(k[i].t) < 7 || hr(k[i].t) >= 17 ? 0 : A.r[i] < 30 ? 1 : A.r[i] > 70 ? -1 : 0),
  'RSI25/75 (без филтер)': (k, A) => k.map((_, i) => i < 210 ? 0 : A.r[i] < 25 ? 1 : A.r[i] > 75 ? -1 : 0),

  'RSI25/75 враќање': (k, A) => k.map((_, i) => i < 210 ? 0 : A.r[i] < 25 ? 1 : A.r[i] > 75 ? -1 : 0),
  'RSI30/70 враќање': (k, A) => k.map((_, i) => i < 210 ? 0 : A.r[i] < 30 ? 1 : A.r[i] > 70 ? -1 : 0),
  'Боленџер 2σ враќање': (k, A) => { const c = k.map(x => x.c), m = sma(c, 20), s = c.map((_, i) => { if (i < 19) return NaN; let q = 0; for (let j = i - 19; j <= i; j++) q += (c[j] - m[i]) ** 2; return Math.sqrt(q / 20); }); return k.map((_, i) => i < 210 ? 0 : c[i] < m[i] - 2 * s[i] ? 1 : c[i] > m[i] + 2 * s[i] ? -1 : 0); },
  'Пулс-тренд': (k, A) => k.map((_, i) => i < 210 ? 0 : A.adx[i] >= 20 && k[i].c > A.e200[i] && A.e20[i] > A.e50[i] && A.hist[i] > 0 && A.hist[i - 1] <= 0 && A.r[i] > 50 ? 1 : A.adx[i] >= 20 && k[i].c < A.e200[i] && A.e20[i] < A.e50[i] && A.hist[i] < 0 && A.hist[i - 1] >= 0 && A.r[i] < 50 ? -1 : 0),
  'Пробив 20': (k, A) => k.map((_, i) => i < 210 ? 0 : k[i].c > hiN(k, i, 20) && k[i].c > A.e200[i] && A.adx[i] >= 20 ? 1 : k[i].c < loN(k, i, 20) && k[i].c < A.e200[i] && A.adx[i] >= 20 ? -1 : 0),
  '3 EMA': (k, A) => { const c = k.map(x => x.c), f = ema(c, 9), s = ema(c, 21), t = ema(c, 55); return k.map((_, i) => i > 210 && f[i - 1] <= s[i - 1] && f[i] > s[i] && c[i] > t[i] ? 1 : i > 210 && f[i - 1] >= s[i - 1] && f[i] < s[i] && c[i] < t[i] ? -1 : 0); },
  'Враќање во тренд (RSI40/60)': (k, A) => k.map((_, i) => i < 210 ? 0 : A.e50[i] > A.e200[i] && A.r[i] < 40 && A.r[i - 1] >= 40 ? 1 : A.e50[i] < A.e200[i] && A.r[i] > 60 && A.r[i - 1] <= 60 ? -1 : 0),
};
// Лондонски пробив (само 15м/1ч): азиска рамка 00–07 UTC, пробив 07–12 UTC → сигнал
function london(k, tfMs) { const sig = new Array(k.length).fill(0); let day = -1, hi = 0, lo = 0, done = false;
  for (let i = 0; i < k.length; i++) { const d = new Date(k[i].t), h = d.getUTCHours() + d.getUTCMinutes() / 60, dk = Math.floor(k[i].t / 864e5);
    if (dk !== day) { day = dk; hi = -1e18; lo = 1e18; done = false; }
    if (h < 7) { hi = Math.max(hi, k[i].h); lo = Math.min(lo, k[i].l); }
    else if (h < 12 && !done && hi > 0 && lo < 1e17) { if (k[i].c > hi) { sig[i] = 1; done = true; } else if (k[i].c < lo) { sig[i] = -1; done = true; } } }
  return sig; }
function run(k, A, sig, sm, tm, mb, fee) {
  const out = []; let i = 210;
  while (i < k.length - 2) { const d = sig[i]; if (!d) { i++; continue; }
    const e = i + 1, entry = k[e].o, risk = sm * A.a[i], stop = entry - d * risk, tgt = entry + d * tm * A.a[i]; let j = e, r = null;
    for (; j < k.length && j < e + mb; j++) { const b = k[j]; if (d === 1 ? b.l <= stop : b.h >= stop) { r = -1; break; } if (d === 1 ? b.h >= tgt : b.l <= tgt) { r = tm / sm; break; } }
    if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / risk; }
    out.push({t: k[e].t, d, net: r - fee * entry / risk}); i = j + 1; }
  return out;
}
const rows = [];
for (const p of PAIRS) for (const tf of TFS) {
  let k; try { k = load(p, tf); } catch { continue; } const A = indicators(k), cut = k[Math.floor(k.length * 0.7)].t, wk = (k.at(-1).t - k[0].t) / 6048e5;
  const rules = {...RULES}; if (tf === '15m' || tf === '1h') rules['Лондонски пробив'] = (kk) => london(kk);
  for (const [rn, fn] of Object.entries(rules)) { const sig = fn(k, A);
    for (const sm of [1, 1.5, 2, 3]) for (const tm of [1, 1.5, 2, 3, 4]) {
      const T = run(k, A, sig, sm, tm, MB[tf], feeOf(p)), tr = T.filter(x => x.t < cut), te = T.filter(x => x.t >= cut);
      if (tr.length < 25 || te.length < 10) continue;
      const S = a => a.reduce((s, x) => s + x.net, 0), W = a => a.filter(x => x.net > 0).length / a.length;
      rows.push({p, tf, rn, sm, tm, n: T.length, pw: T.length / wk, winTr: W(tr), netTr: S(tr), winTe: W(te), netTe: S(te), nTe: te.length, L: S(T.filter(x => x.d === 1)), Sh: S(T.filter(x => x.d === -1))}); } } }
console.log('комбинации:', rows.length);
const both = rows.filter(r => r.netTr > 0 && r.netTe > 0);
console.log('плус и на тренинг и на скриени:', both.length);
const f = r => `${r.p} ${r.tf} | ${r.rn} | стоп ${r.sm}× цел ${r.tm}× | ${r.n} тр (${r.pw.toFixed(1)}/нед) | тренинг ${(r.winTr * 100).toFixed(0)}% ${r.netTr.toFixed(1)}R | скриени ${r.nTe} тр ${(r.winTe * 100).toFixed(0)}% ${r.netTe.toFixed(1)}R | L ${r.L.toFixed(0)} S ${r.Sh.toFixed(0)}`;
const cl = {}; for (const r of both) { const key = r.p + '|' + r.tf + '|' + r.rn; (cl[key] = cl[key] || []).push(r); }
const tot = {}; for (const r of rows) { const key = r.p + '|' + r.tf + '|' + r.rn; tot[key] = (tot[key] || 0) + 1; }
console.log('--- (филтри) правила со најмногу параметри што се плус на двата дела (кластер = поцврсто):');
for (const [key, a] of Object.entries(cl).sort((x, y) => y[1].length / tot[y[0]] - x[1].length / tot[x[0]]).slice(0, 10)) { const best = a.sort((x, y) => (y.netTr + y.netTe) - (x.netTr + x.netTe))[0]; console.log(`${key}: ${a.length}/${tot[key]} комбинации во плус | најдобра: ${f(best)}`); }
if (process.env.DETAIL) { const [dp, dtf, drn] = process.env.DETAIL.split('|'); console.log(`--- ДЕТАЛИ ${process.env.DETAIL}`);
  for (const r of rows.filter(r => r.p === dp && r.tf === dtf && r.rn === drn)) console.log(`стоп ${r.sm}× цел ${r.tm}× | ${r.n} тр | тренинг ${(r.winTr * 100).toFixed(0)}% ${r.netTr.toFixed(1)}R | скриени ${(r.winTe * 100).toFixed(0)}% ${r.netTe.toFixed(1)}R`); }
