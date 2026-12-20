// 3 EMA (9/21/55 + над/под 55): крипто 4ч, колку помага ограничувањето на отворени во иста насока.
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
const R = new URL('./data/', import.meta.url).pathname, CR = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'];
const ema = (a, n) => { const k = 2 / (n + 1), o = [a[0]]; for (let i = 1; i < a.length; i++) o.push(a[i] * k + o[i - 1] * (1 - k)); return o; };
let all = [];
for (const s of CR) { const k = JSON.parse(readFileSync(`${R}${s}_4h.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] })), A = indicators(k), c = k.map(x => x.c), f = ema(c, 9), sl = ema(c, 21), tr = ema(c, 55);
  let i = 210; while (i < k.length - 2) { const d = f[i - 1] <= sl[i - 1] && f[i] > sl[i] && c[i] > tr[i] ? 1 : f[i - 1] >= sl[i - 1] && f[i] < sl[i] && c[i] < tr[i] ? -1 : 0; if (!d) { i++; continue; }
    const e = i + 1, entry = k[e].o, Rk = 2 * A.a[i], stop = entry - d * Rk, tgt = entry + d * 3 * Rk; let j = e, r = null;
    for (; j < k.length && j < e + 60; j++) { const b = k[j]; if (d === 1 ? b.l <= stop : b.h >= stop) { r = -1; break; } if (d === 1 ? b.h >= tgt : b.l <= tgt) { r = 3; break; } }
    if (r === null) { j = Math.min(j, k.length - 1); r = d * (k[j].c - entry) / Rk; }
    all.push({ s, d, t0: k[e].t, t1: k[j].t, net: r - FEE * entry / Rk }); i = j + 1; } }
all.sort((a, b) => a.t0 - b.t0);
for (const cap of [99, 4, 3, 2]) { const op = [], tk = []; for (const x of all) { for (let q = op.length - 1; q >= 0; q--) if (op[q].t1 <= x.t0) op.splice(q, 1); if (op.filter(o => o.d === x.d).length >= cap) continue; op.push(x); tk.push(x); }
  const cut = tk[Math.floor(tk.length * 0.7)].t0, sum = X => X.reduce((a, x) => a + x.net, 0); let eq = 0, pk = 0, dd = 0; for (const x of tk) { eq += x.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  console.log(`макс. ${cap} во иста насока: ${tk.length} тр, нето ${sum(tk).toFixed(1)}R, скриени ${sum(tk.filter(x => x.t0 >= cut)).toFixed(1)}R (${tk.filter(x => x.t0 >= cut).length}), пад −${dd.toFixed(1)}R | LONG ${sum(tk.filter(x => x.d === 1)).toFixed(1)} SHORT ${sum(tk.filter(x => x.d === -1)).toFixed(1)}`); }
