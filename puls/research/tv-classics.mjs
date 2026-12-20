// Тест на класични TradingView стратегии (Supertrend, MACD+RSI, Bollinger пробив, 3 EMA, Williams Vix Fix), со провизии.
// Кодот е напишан од нула според стандардните дефиниции на индикаторите (не е копиран од ниту едно складиште).
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const R = new URL('./data/', import.meta.url).pathname, SD = new URL('../data/stocks/', import.meta.url).pathname;
const CR = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'], ST = ['AAPL','NVDA','TSLA','MSFT','SPY'];
const loadC = (c, tf) => JSON.parse(readFileSync(`${R}${c}_${tf}.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
const loadS = (c, tf) => JSON.parse(readFileSync(`${SD}${c}_${tf}.json`, 'utf8')).bars.map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };
function supertrend(k, A, n = 10, m = 3) { const N = k.length, dir = Array(N).fill(1); let fu = 0, fl = 0;
  for (let i = 1; i < N; i++) { const hl2 = (k[i].h + k[i].l) / 2, u = hl2 + m * A.a[i], l = hl2 - m * A.a[i];
    fu = (u < fu || k[i - 1].c > fu) ? u : fu; fl = (l > fl || k[i - 1].c < fl) ? l : fl;
    dir[i] = dir[i - 1] === 1 ? (k[i].c < fl ? -1 : 1) : (k[i].c > fu ? 1 : -1); } return dir; }
const SIG = {
  supertrend: (k, A) => { const d = supertrend(k, A); return k.map((_, i) => i > 210 && d[i] !== d[i - 1] ? d[i] : 0); },
  supertrendRsi: (k, A) => { const d = supertrend(k, A); return k.map((_, i) => i > 210 && d[i] !== d[i - 1] && (d[i] === 1 ? A.r[i] > 50 : A.r[i] < 50) ? d[i] : 0); },
  macdRsi: (k, A) => k.map((_, i) => i > 210 && A.hist[i - 1] <= 0 && A.hist[i] > 0 && A.r[i] > 50 && k[i].c > A.e200[i] ? 1 : i > 210 && A.hist[i - 1] >= 0 && A.hist[i] < 0 && A.r[i] < 50 && k[i].c < A.e200[i] ? -1 : 0),
  bbBreak: (k, A) => { const c = k.map(x => x.c); return k.map((_, i) => { if (i < 210) return 0; let s = 0; for (let j = i - 19; j <= i; j++) s += c[j]; const m = s / 20; let v = 0; for (let j = i - 19; j <= i; j++) v += (c[j] - m) ** 2; const sd = Math.sqrt(v / 20);
    return c[i] > m + 2 * sd && c[i - 1] <= m + 2 * sd ? 1 : c[i] < m - 2 * sd && c[i - 1] >= m - 2 * sd ? -1 : 0; }); },
  ema3: (k, A) => { const c = k.map(x => x.c), f = ema(c, 9), s = ema(c, 21), t = ema(c, 55); return k.map((_, i) => i > 210 && f[i - 1] <= s[i - 1] && f[i] > s[i] && c[i] > t[i] ? 1 : i > 210 && f[i - 1] >= s[i - 1] && f[i] < s[i] && c[i] < t[i] ? -1 : 0); },
  vixfix: (k, A) => { const c = k.map(x => x.c); return k.map((_, i) => { if (i < 230) return 0; const vf = j => { let h = -1e18; for (let x = j - 21; x <= j; x++) h = Math.max(h, c[x]); return (h - k[j].l) / h * 100; };
    const w = vf(i); let s = 0; for (let j = i - 19; j <= i; j++) s += vf(j); const m = s / 20; let v = 0; for (let j = i - 19; j <= i; j++) v += (vf(j) - m) ** 2; const sd = Math.sqrt(v / 20);
    return w > m + 2 * sd && c[i] > A.e200[i] ? 1 : 0; }); },
};
function trades(k, sig, A, mb) { const out = []; let i = 210; while (i < k.length - 2) { const d = sig[i]; if (!d) { i++; continue; }
  const e = i + 1, entry = k[e].o, Rk = 2 * A.a[i], stop = entry - d * Rk, tgt = entry + d * 3 * Rk; let j = e, r = null;
  for (; j < k.length && j < e + mb; j++) { const b = k[j]; if (d === 1 ? b.l <= stop : b.h >= stop) { r = -1; break; } if (d === 1 ? b.h >= tgt : b.l <= tgt) { r = 3; break; } }
  if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / Rk; }
  const fee = FEE * entry / Rk; out.push({ t: k[e].t, d, net: r - fee, net2: r - 2 * fee, g: r }); i = j + 1; } return out; }
function test(label, syms, load, tf, mb) { for (const name of Object.keys(SIG)) { let all = [];
  for (const s of syms) { const k = load(s, tf), A = indicators(k); all = all.concat(trades(k, SIG[name](k, A), A, mb)); }
  if (!all.length) { console.log(`${label} ${name}: нема сигнали`); continue; }
  all.sort((a, b) => a.t - b.t); const cut = all[Math.floor(all.length * 0.7)].t, f = (X, q) => X.reduce((a, x) => a + x[q], 0), B = all.filter(x => x.t >= cut);
  const L = all.filter(x => x.d === 1), Sh = all.filter(x => x.d === -1);
  console.log(`${label} ${name}: ${all.length} тр, ${Math.round(all.filter(x => x.net > 0).length / all.length * 100)}% погодок, нето ${f(all, 'net').toFixed(1)}R (без пров. ${f(all, 'g').toFixed(1)}) | скриени 1× ${f(B, 'net').toFixed(1)}R 2× ${f(B, 'net2').toFixed(1)}R (${B.length}) | LONG ${f(L, 'net').toFixed(1)} (${L.length}) SHORT ${f(Sh, 'net').toFixed(1)} (${Sh.length})`); } }
test('КРИПТО 4ч', CR, loadC, '4h', 60); test('АКЦИИ 1д', ST, loadS, '1d', 30); test('АКЦИИ 4ч', ST, loadS, '4h', 60);
