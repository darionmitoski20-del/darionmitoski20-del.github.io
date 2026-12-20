// Тест на нови кандидат-стратегии за АКЦИИ (со провизии, R единици, скриени 30% со 2× провизии).
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const D = new URL('../data/stocks/', import.meta.url).pathname;
const COINS = ['AAPL','NVDA','TSLA','MSFT','SPY'];
const load = (c, tf) => JSON.parse(readFileSync(`${D}${c}_${tf}.json`, 'utf8')).bars.map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] }));
const hi = (k, i, n) => { let m = -1e18; for (let j = i - n; j < i; j++) m = Math.max(m, k[j].h); return m; };
const lo = (k, i, n) => { let m = 1e18; for (let j = i - n; j < i; j++) m = Math.min(m, k[j].l); return m; };
// Кандидати: враќаат насока (1/-1/0) на затворање на свеќа i
const STR = {
  // A: пробив на 20-свеќен врв/дно во насока на EMA200 + ADX
  donchian: (A, k, i) => { if (i < 210) return 0; const c = k[i].c;
    if (c > hi(k, i, 20) && c > A.e200[i] && A.adx[i] >= 20) return 1;
    if (c < lo(k, i, 20) && c < A.e200[i] && A.adx[i] >= 20) return -1; return 0; },
  // B: враќање кон просекот: RSI<30 над EMA200 (long), RSI>70 под EMA200 (short)
  meanrev: (A, k, i) => { if (i < 210) return 0; const c = k[i].c;
    if (A.r[i] < 30 && A.r[i - 1] >= 30 && c > A.e200[i]) return 1;
    if (A.r[i] > 70 && A.r[i - 1] <= 70 && c < A.e200[i]) return -1; return 0; },
  // C: враќање до EMA20 во силен тренд (ADX>25, EMA20>EMA50>EMA200)
  pullback: (A, k, i) => { if (i < 210) return 0; const c = k[i].c, p = k[i - 1].c;
    const up = A.e20[i] > A.e50[i] && A.e50[i] > A.e200[i], dn = A.e20[i] < A.e50[i] && A.e50[i] < A.e200[i];
    if (A.adx[i] >= 25 && up && k[i].l <= A.e20[i] && c > A.e20[i] && c > p) return 1;
    if (A.adx[i] >= 25 && dn && k[i].h >= A.e20[i] && c < A.e20[i] && c < p) return -1; return 0; },
  // D: пробив по стисок (волатилност ниска): ширина на 20-свеќен опсег најмала во 100 свеќи + пробив
  squeeze: (A, k, i) => { if (i < 210) return 0; const w = j => (hi(k, j, 20) - lo(k, j, 20)) / k[j].c; let mn = 1e9; for (let j = i - 100; j < i; j++) mn = Math.min(mn, w(j));
    const c = k[i].c; if (w(i - 1) > mn * 1.3) return 0;
    if (c > hi(k, i, 20)) return 1; if (c < lo(k, i, 20)) return -1; return 0; },
};
function run(k, A, name, { stopX, tgtR, maxBars }) { const out = []; let i = 210;
  while (i < k.length - 2) { const d = STR[name](A, k, i); if (!d) { i++; continue; }
    const e = i + 1, entry = k[e].o, R = stopX * A.a[i], stop = entry - d * R, tgt = entry + d * R * tgtR; let j = e, r = null;
    for (; j < k.length && j < e + maxBars; j++) { const b = k[j];
      const hitS = d === 1 ? b.l <= stop : b.h >= stop, hitT = d === 1 ? b.h >= tgt : b.l <= tgt;
      if (hitS) { r = -1; break; } if (hitT) { r = tgtR; break; } }
    if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / R; }
    const fee = FEE * entry / R; out.push({ t: k[e].t, g: r, net: r - fee, net2: r - 2 * fee, d }); i = j + 1; }
  return out; }
for (const tf of ['1d', '4h', '1h']) for (const name of Object.keys(STR)) for (const [stopX, tgtR] of [[2, 2], [2, 3]]) {
  let n = 0, w = 0, g = 0, net = 0, is = 0, oos = 0, eq = 0, pk = 0, dd = 0, per = []; const all = [];
  for (const c of COINS) { const k = load(c, tf), A = indicators(k), cut = k[Math.floor(k.length * 0.7)].t, T = run(k, A, name, { stopX, tgtR, maxBars: tf === '1d' ? 30 : tf === '4h' ? 60 : 96 });
    let cs = 0; for (const x of T) { n++; w += x.net > 0; g += x.g; net += x.net; cs += x.net; if (x.t < cut) is += x.net; else oos += x.net2; all.push(x); } per.push(`${c} ${cs >= 0 ? '+' : ''}${cs.toFixed(0)}`); }
  all.sort((a, b) => a.t - b.t); for (const x of all) { eq += x.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  const L = all.filter(x => x.d === 1).reduce((s, x) => s + x.net, 0), S = all.filter(x => x.d === -1).reduce((s, x) => s + x.net, 0);
  console.log(`${tf} ${name} стоп ${stopX}×ATR цел ${tgtR}R: ${n} тр, ${Math.round(w / n * 100)}% погодок, нето ${net >= 0 ? '+' : ''}${net.toFixed(0)}R (без пров. ${g.toFixed(0)}R) | стари ${is.toFixed(0)}R | скриени(2×) ${oos.toFixed(0)}R | пад −${dd.toFixed(0)}R | LONG ${L.toFixed(0)} SHORT ${S.toFixed(0)}\n   ${per.join(' · ')}`); }
