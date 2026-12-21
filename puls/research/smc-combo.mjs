// Тест: „4 парчиња“ од рилсот: (1) sweep на ликвидност, (2) пробив на структура (BOS), (3) празнина (FVG), (4) враќање во Фибоначи 0,618.
// Влез: лимит на 0,618 од импулсот (од дното на sweep до врвот по BOS). Стоп: под фитилот на sweep (−0,1×ATR). Цел: 2R или врв на импулсот.
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const CD = new URL('./data/', import.meta.url).pathname, SD = new URL('../data/stocks/', import.meta.url).pathname;
const CR = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'], ST = ['AAPL','NVDA','TSLA','MSFT','SPY'];
const loadC = (c, tf) => JSON.parse(readFileSync(`${CD}${c}_${tf}.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
const loadS = (c, tf) => JSON.parse(readFileSync(`${SD}${c}_${tf}.json`, 'utf8')).bars.map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] }));
const P = 5; // свинг пивот: 5 свеќи од секоја страна (познат дури 5 свеќи подоцна)
function setups(k, A, { needFvg, fibLevel, tgtMode }) { const N = k.length, out = [];
  const swH = [], swL = []; // [индекс на пивот, цена], „познат“ на i+P
  for (let i = P; i < N - P; i++) { let hi = true, lo = true; for (let j = 1; j <= P; j++) { if (k[i - j].h >= k[i].h || k[i + j].h > k[i].h) hi = false; if (k[i - j].l <= k[i].l || k[i + j].l < k[i].l) lo = false; } if (hi) swH.push([i, k[i].h]); if (lo) swL.push([i, k[i].l]); }
  const last = (arr, upTo, from) => { let r = null; for (const x of arr) { if (x[0] + P > upTo) break; if (x[0] >= from) r = x; } return r; };
  let busy = 0;
  for (const dir of [1, -1]) for (let s = (busy = 0, 220); s < N - 80; s++) { if (s < busy) continue;
    const sw = last(dir === 1 ? swL : swH, s - 1, s - 60); if (!sw) continue; const lvl = sw[1];
    const swept = dir === 1 ? k[s].l < lvl && k[s].c > lvl : k[s].h > lvl && k[s].c < lvl; if (!swept) continue;
    const opp = last(dir === 1 ? swH : swL, s - 1, sw[0] - 20); if (!opp) continue; // „претходниот врв/дно“ за BOS
    let b = -1; for (let j = s + 1; j <= s + 10 && j < N; j++) { if (dir === 1 ? k[j].c > opp[1] : k[j].c < opp[1]) { b = j; break; } } if (b < 0) continue;
    let ext = dir === 1 ? -1e18 : 1e18, base = dir === 1 ? 1e18 : -1e18; for (let j = s; j <= b; j++) { if (dir === 1) { ext = Math.max(ext, k[j].h); base = Math.min(base, k[j].l); } else { ext = Math.min(ext, k[j].l); base = Math.max(base, k[j].h); } }
    let fvg = false; for (let j = s + 1; j <= b; j++) if (j >= 2 && (dir === 1 ? k[j].l > k[j - 2].h : k[j].h < k[j - 2].l)) fvg = true; if (needFvg && !fvg) continue;
    const range = Math.abs(ext - base), entry = dir === 1 ? ext - fibLevel * range : ext + fibLevel * range, stop = dir === 1 ? base - 0.1 * A.a[s] : base + 0.1 * A.a[s], risk = Math.abs(entry - stop);
    if (risk < 0.3 * A.a[s] || risk > 4 * A.a[s]) continue;
    const tgt = tgtMode === 'H' ? ext : entry + dir * 2 * risk, rr = Math.abs(tgt - entry) / risk; if (rr < 1) continue;
    let f = -1; for (let j = b + 1; j <= b + 20 && j < N; j++) { if (dir === 1 ? k[j].c < stop : k[j].c > stop) break; if (dir === 1 ? k[j].l <= entry : k[j].h >= entry) { f = j; break; } } if (f < 0) continue;
    let r = null, j = f; for (; j < N && j < f + 48; j++) { const x = k[j]; const hitS = dir === 1 ? x.l <= stop : x.h >= stop, hitT = dir === 1 ? x.h >= tgt : x.l <= tgt;
      if (hitS) { r = -1; break; } if (hitT) { r = rr; break; } }
    if (r === null) { j = Math.min(j, N - 1); r = dir * (k[j].c - entry) / risk; }
    const fee = FEE * entry / risk; out.push({ t: k[f].t, dir, g: r, net: r - fee, net2: r - 2 * fee }); busy = j + 1; }
  return out; }
function run(label, syms, load, tf, opt) { let all = []; for (const s of syms) { const k = load(s, tf), A = indicators(k); all = all.concat(setups(k, A, opt)); }
  if (!all.length) return console.log(`${label}: нема сигнали`); all.sort((a, b) => a.t - b.t); const cut = all[Math.floor(all.length * 0.7)].t, f = (X, q) => X.reduce((a, x) => a + x[q], 0), B = all.filter(x => x.t >= cut);
  let eq = 0, pk = 0, dd = 0; for (const x of all) { eq += x.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  const L = all.filter(x => x.dir === 1), S = all.filter(x => x.dir === -1);
  console.log(`${label}: ${all.length} тр, ${Math.round(all.filter(x => x.net > 0).length / all.length * 100)}% погодок, нето ${f(all, 'net').toFixed(1)}R (${(f(all, 'net') / all.length).toFixed(2)}/тр; без пров. ${f(all, 'g').toFixed(1)}) | скриени 1× ${f(B, 'net').toFixed(1)}R 2× ${f(B, 'net2').toFixed(1)}R (${B.length}) | пад −${dd.toFixed(1)}R | LONG ${f(L, 'net').toFixed(1)} (${L.length}) SHORT ${f(S, 'net').toFixed(1)} (${S.length})`); }
const V = [['сите 4 парчиња, цел 2R', { needFvg: true, fibLevel: 0.618, tgtMode: '2R' }], ['сите 4 парчиња, цел врв на импулс', { needFvg: true, fibLevel: 0.618, tgtMode: 'H' }], ['без FVG, цел 2R', { needFvg: false, fibLevel: 0.618, tgtMode: '2R' }], ['сите 4, влез 0,5, цел 2R', { needFvg: true, fibLevel: 0.5, tgtMode: '2R' }]];
for (const tf of ['4h', '1h']) { for (const [n, o] of V) run(`КРИПТО ${tf} ${n}`, CR, loadC, tf, o); for (const [n, o] of V.slice(0, 2)) run(`АКЦИИ ${tf} ${n}`, ST, loadS, tf, o); }
