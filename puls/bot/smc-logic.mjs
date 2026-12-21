// „4 парчиња“ (лов на ликвидност + пробив на структура + празнина FVG + Фибоначи 0,618). Тестирано во research/smc-combo.mjs.
export const P = 5, FIB = 0.618, WAIT = 20, HOLD = 48;
export function swings(k) {
  const swH = [], swL = [];
  for (let i = P; i < k.length - P; i++) { let hi = true, lo = true;
    for (let j = 1; j <= P; j++) { if (k[i - j].h >= k[i].h || k[i + j].h > k[i].h) hi = false; if (k[i - j].l <= k[i].l || k[i + j].l < k[i].l) lo = false; }
    if (hi) swH.push([i, k[i].h]); if (lo) swL.push([i, k[i].l]); }
  return {swH, swL};
}
const last = (arr, upTo, from) => { let r = null; for (const x of arr) { if (x[0] + P > upTo) break; if (x[0] >= from) r = x; } return r; };
// Дали свеќата s е „sweep“ со потврден BOS и FVG? Враќа лимит налог (влез/стоп/цел) или null.
export function detect(k, A, sw, dir, s) {
  const N = k.length; if (s < 220 || s >= N) return null;
  const pv = last(dir === 1 ? sw.swL : sw.swH, s - 1, s - 60); if (!pv) return null; const lvl = pv[1];
  if (!(dir === 1 ? k[s].l < lvl && k[s].c > lvl : k[s].h > lvl && k[s].c < lvl)) return null;
  const opp = last(dir === 1 ? sw.swH : sw.swL, s - 1, pv[0] - 20); if (!opp) return null;
  let b = -1; for (let j = s + 1; j <= s + 10 && j < N; j++) if (dir === 1 ? k[j].c > opp[1] : k[j].c < opp[1]) { b = j; break; }
  if (b < 0) return null;
  let ext = dir === 1 ? -1e18 : 1e18, base = dir === 1 ? 1e18 : -1e18;
  for (let j = s; j <= b; j++) { if (dir === 1) { ext = Math.max(ext, k[j].h); base = Math.min(base, k[j].l); } else { ext = Math.min(ext, k[j].l); base = Math.max(base, k[j].h); } }
  let fvg = false; for (let j = s + 1; j <= b; j++) if (j >= 2 && (dir === 1 ? k[j].l > k[j - 2].h : k[j].h < k[j - 2].l)) fvg = true;
  if (!fvg) return null;
  const range = Math.abs(ext - base), entry = dir === 1 ? ext - FIB * range : ext + FIB * range;
  const stop = dir === 1 ? base - 0.1 * A.a[s] : base + 0.1 * A.a[s], risk = Math.abs(entry - stop);
  if (risk < 0.3 * A.a[s] || risk > 4 * A.a[s]) return null;
  const tgt = entry + dir * 2 * risk;
  return {dir, s, b, entry, stop, tgt, risk, lvl, opp: opp[1], ext, base};
}
