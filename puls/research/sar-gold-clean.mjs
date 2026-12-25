// Проверка: SAR (4 ч) со и без викенд-свеќи. CLEAN=1 ги тргa свеќите од сабота/недела и петок по 21 UTC.
// Тест: „Gold Parabolic SAR“ од рилс (zerotrade_ai), 4 ч.
// Правила: цената пробие над точките (SAR се префрла под цената) → BUY; под точките → SELL.
// Влез на отворање на следната свеќа. Стоп = точките (се движат со цената). Цел 3× почетниот ризик.
// SAR: стандардно 0,02 / 0,02 / 0,2. Провизија: злато 0,04% круг, форекс 0,02–0,03% (скриени 30% и 2× провизии).
import { readFileSync } from 'node:fs';
const D = '/home/claude/darionmitoski20-del.github.io/puls/research/data/forex/';
const SY = (process.env.SY || 'XAUUSD').split(','), TF = process.env.TF || '4h';
const feeOf = s => s === 'XAUUSD' ? 0.0004 : ['EURJPY','GBPJPY','AUDJPY','EURCHF','EURGBP','EURAUD','GBPCHF','CADJPY'].includes(s) ? 0.0003 : 0.0002;
const load = s => JSON.parse(readFileSync(`${D}${s}_${TF}.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] })).filter(b => { if (process.env.CLEAN !== '1') return true; const d = new Date(b.t), w = d.getUTCDay(), h = d.getUTCHours(); return (w >= 1 && w <= 4) || (w === 5 && h < 21); });

// SAR за свеќа i (важи во текот на свеќата i), и насока по затворањето на i.
export function sar(k, step = 0.02, max = 0.2) {
  const n = k.length, S = new Array(n).fill(null), up = new Array(n).fill(0);
  let dir = k[1].c >= k[0].c ? 1 : -1, ep = dir === 1 ? k[0].h : k[0].l, af = step, s = dir === 1 ? k[0].l : k[0].h;
  for (let i = 1; i < n; i++) {
    s = s + af * (ep - s);
    if (dir === 1) s = Math.min(s, k[i - 1].l, i > 1 ? k[i - 2].l : k[i - 1].l); else s = Math.max(s, k[i - 1].h, i > 1 ? k[i - 2].h : k[i - 1].h);
    S[i] = s;
    if (dir === 1 && k[i].l <= s) { dir = -1; s = ep; ep = k[i].l; af = step; }
    else if (dir === -1 && k[i].h >= s) { dir = 1; s = ep; ep = k[i].h; af = step; }
    else if (dir === 1 && k[i].h > ep) { ep = k[i].h; af = Math.min(max, af + step); }
    else if (dir === -1 && k[i].l < ep) { ep = k[i].l; af = Math.min(max, af + step); }
    up[i] = dir;
  }
  return { S, up };
}

function run(sym) {
  const k = load(sym), { S, up } = sar(k), fee = feeOf(sym), out = [];
  for (let i = 3; i < k.length - 2; i++) {
    if (!up[i] || up[i] === up[i - 1]) continue;          // нема пресврт
    const d = up[i], e = i + 1, entry = k[e].o, stop0 = S[e];
    const R = d * (entry - stop0); if (!(R > 0)) continue;  // точките се веќе од другата страна
    const tgt = entry + d * 3 * R; let exit = null, j = e, how = '';
    for (; j < k.length; j++) {
      const st = S[j], b = k[j];
      if (d === 1 ? b.l <= st : b.h >= st) { exit = d === 1 ? Math.min(st, b.o) : Math.max(st, b.o); how = 'sar'; break; }
      if (d === 1 ? b.h >= tgt : b.l <= tgt) { exit = tgt; how = 'tgt'; break; }
    }
    if (exit === null) { j = k.length - 1; exit = k[j].c; how = 'open'; }
    const g = d * (exit - entry) / R, f = fee * entry / R;
    out.push({ s: sym, t: k[e].t, d, g, net: g - f, net2: g - 2 * f, how });
  }
  return out;
}

let all = [], per = [];
for (const s of SY) { const T = run(s); all = all.concat(T); per.push(`${s} ${T.reduce((a, x) => a + x.net, 0).toFixed(1)}R (${T.length})`); }
all.sort((a, b) => a.t - b.t);
const sum = (X, q) => X.reduce((a, x) => a + x[q], 0), cut = all[Math.floor(all.length * 0.7)].t, B = all.filter(x => x.t >= cut);
let eq = 0, pk = 0, dd = 0, ls = 0, mls = 0; for (const x of all) { eq += x.net; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); ls = x.net < 0 ? ls + 1 : 0; mls = Math.max(mls, ls); }
const W = all.filter(x => x.net > 0), L = all.filter(x => x.net <= 0);
const d0 = new Date(all[0].t).toISOString().slice(0, 10), d1 = new Date(all.at(-1).t).toISOString().slice(0, 10);
console.log(`SAR ${TF} ${SY.join(',')} · ${d0} → ${d1}`);
console.log(`${all.length} тр, ${Math.round(W.length / all.length * 100)}% добитни, до цел ${all.filter(x => x.how === 'tgt').length}, нето ${sum(all, 'net').toFixed(1)}R (без пров. ${sum(all, 'g').toFixed(1)}R, 2× пров. ${sum(all, 'net2').toFixed(1)}R)`);
console.log(`просечна добивка ${(sum(W, 'net') / W.length).toFixed(2)}R, просечна загуба ${(sum(L, 'net') / L.length).toFixed(2)}R, пад −${dd.toFixed(1)}R, најдолга серија загуби ${mls}`);
console.log(`скриени 30% (${B.length} тр): ${sum(B, 'net').toFixed(1)}R, 2× пров. ${sum(B, 'net2').toFixed(1)}R | LONG ${sum(all.filter(x => x.d === 1), 'net').toFixed(1)}R SHORT ${sum(all.filter(x => x.d === -1), 'net').toFixed(1)}R`);
if (SY.length > 1) console.log('  ' + per.join(' · '));
const Y = {}; for (const x of all) { const y = new Date(x.t).getUTCFullYear(); Y[y] = (Y[y] || 0) + x.net; }
console.log('  по години: ' + Object.entries(Y).map(([y, v]) => `${y} ${v >= 0 ? '+' : ''}${v.toFixed(1)}`).join(' · '));
