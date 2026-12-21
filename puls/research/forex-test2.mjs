// Тест на нашите стратегии на форекс (EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD) и злато (XAU/USD): 4 ч и 1 д.
// Провизија (spread): форекс 0,02% круг, злато 0,04% (скриени податоци: 2× тоа).
import { readFileSync } from 'node:fs';
import { indicators } from '../bot/logic.mjs';
import { swings, detect, WAIT, HOLD } from '../bot/smc-logic.mjs';
const D = new URL('./data/forex/', import.meta.url).pathname, SY = (process.env.SY||'EURUSD,GBPUSD,USDJPY,AUDUSD,USDCAD,XAUUSD').split(',');
const feeOf = s => s === 'XAUUSD' ? 0.0004 : ['EURJPY','GBPJPY','AUDJPY','EURCHF','EURGBP','EURAUD','GBPCHF','CADJPY'].includes(s) ? 0.0003 : 0.0002;
const load = (s, tf) => JSON.parse(readFileSync(`${D}${s}_${tf}.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };
const hiN = (k, i, n) => { let m = -1e18; for (let j = i - n; j < i; j++) m = Math.max(m, k[j].h); return m; }, loN = (k, i, n) => { let m = 1e18; for (let j = i - n; j < i; j++) m = Math.min(m, k[j].l); return m; };
const SIG = {
  'Пробив 20 (над/под EMA200, ADX≥20)': (k, A) => k.map((_, i) => i < 210 ? 0 : k[i].c > hiN(k, i, 20) && k[i].c > A.e200[i] && A.adx[i] >= 20 ? 1 : k[i].c < loN(k, i, 20) && k[i].c < A.e200[i] && A.adx[i] >= 20 ? -1 : 0),
  'Пробив 10 (над/под EMA200, ADX≥20)': (k, A) => k.map((_, i) => i < 210 ? 0 : k[i].c > hiN(k, i, 10) && k[i].c > A.e200[i] && A.adx[i] >= 20 ? 1 : k[i].c < loN(k, i, 10) && k[i].c < A.e200[i] && A.adx[i] >= 20 ? -1 : 0),
  '3 EMA (9/21/55)': (k, A) => { const c = k.map(x => x.c), f = ema(c, 9), s = ema(c, 21), t = ema(c, 55); return k.map((_, i) => i > 210 && f[i - 1] <= s[i - 1] && f[i] > s[i] && c[i] > t[i] ? 1 : i > 210 && f[i - 1] >= s[i - 1] && f[i] < s[i] && c[i] < t[i] ? -1 : 0); },
  'Пулс-тренд (EMA200 + MACD + ADX≥20, RSI)': (k, A) => k.map((_, i) => i < 210 ? 0 : A.adx[i] >= 20 && k[i].c > A.e200[i] && A.e20[i] > A.e50[i] && A.hist[i] > 0 && A.hist[i - 1] <= 0 && A.r[i] > 50 ? 1 : A.adx[i] >= 20 && k[i].c < A.e200[i] && A.e20[i] < A.e50[i] && A.hist[i] < 0 && A.hist[i - 1] >= 0 && A.r[i] < 50 ? -1 : 0),
};
function simple(k, A, sig, fee, tgtR, mb) { const out = []; let i = 210; while (i < k.length - 2) { const d = sig[i]; if (!d) { i++; continue; }
  const e = i + 1, entry = k[e].o, R = 2 * A.a[i], stop = entry - d * R, tgt = entry + d * tgtR * R; let j = e, r = null;
  for (; j < k.length && j < e + mb; j++) { const b = k[j]; if (d === 1 ? b.l <= stop : b.h >= stop) { r = -1; break; } if (d === 1 ? b.h >= tgt : b.l <= tgt) { r = tgtR; break; } }
  if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / R; }
  const f = fee * entry / R; out.push({ t: k[e].t, d, g: r, net: r - f, net2: r - 2 * f }); i = j + 1; } return out; }
function smc(k, A, fee) { const out = [], sw = swings(k);
  for (const dir of [1, -1]) { let busy = 0; for (let s = 220; s < k.length - 80; s++) { if (s < busy) continue; const g = detect(k, A, sw, dir, s); if (!g) continue;
    let f = -1; for (let j = g.b + 1; j <= g.b + WAIT && j < k.length; j++) { if (dir === 1 ? k[j].c < g.stop : k[j].c > g.stop) break; if (dir === 1 ? k[j].l <= g.entry : k[j].h >= g.entry) { f = j; break; } } if (f < 0) continue;
    let r = null, j = f; for (; j < k.length && j < f + HOLD; j++) { const x = k[j]; if (dir === 1 ? x.l <= g.stop : x.h >= g.stop) { r = -1; break; } if (dir === 1 ? x.h >= g.tgt : x.l <= g.tgt) { r = 2; break; } }
    if (r === null) { j = Math.min(j, k.length - 1); r = dir * (k[j].c - g.entry) / g.risk; } const fe = fee * g.entry / g.risk;
    out.push({ t: k[f].t, d: dir, g: r, net: r - fe, net2: r - 2 * fe }); busy = j + 1; } } return out; }
function report(label, all, per) { if (!all.length) return console.log(`${label}: нема сигнали`); all.sort((a, b) => a.t - b.t); const cut = all[Math.floor(all.length * 0.7)].t, f = (X, q) => X.reduce((a, x) => a + x[q], 0), B = all.filter(x => x.t >= cut);
  let eq = 0, pk = 0, dd = 0; for (const x of all) { eq += x.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  console.log(`${label}: ${all.length} тр, ${Math.round(all.filter(x => x.net > 0).length / all.length * 100)}% погодок, нето ${f(all, 'net').toFixed(1)}R (без пров. ${f(all, 'g').toFixed(1)}) | скриени 1× ${f(B, 'net').toFixed(1)}R 2× ${f(B, 'net2').toFixed(1)}R (${B.length}) | пад −${dd.toFixed(1)}R | LONG ${f(all.filter(x => x.d === 1), 'net').toFixed(1)} SHORT ${f(all.filter(x => x.d === -1), 'net').toFixed(1)}${per ? '\n    ' + per : ''}`); }
for (const tf of (process.env.TF||'4h,1d').split(',')) {
  for (const [name, fn] of Object.entries(SIG)) { let all = [], per = []; for (const s of SY) { const k = load(s, tf), A = indicators(k), T = simple(k, A, fn(k, A), feeOf(s), 3, tf === '1d' ? 30 : tf === '4h' ? 60 : 96); all = all.concat(T); per.push(`${s} ${T.reduce((a, x) => a + x.net, 0).toFixed(0)}`); } report(`${tf} ${name}`, all, per.join(' · ')); }
  let all = [], per = []; for (const s of SY) { const k = load(s, tf), A = indicators(k), T = smc(k, A, feeOf(s)); all = all.concat(T); per.push(`${s} ${T.reduce((a, x) => a + x.net, 0).toFixed(0)}`); } report(`${tf} 4 парчиња (sweep+BOS+FVG+Фиб 0,618)`, all, per.join(' · ')); }
