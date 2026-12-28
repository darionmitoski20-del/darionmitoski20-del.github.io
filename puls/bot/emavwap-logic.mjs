// 9 EMA × VWAP (QQQ, 3-минутни свеќи). Чиста логика, иста за ботот и за тестот (research/emavwap-qqq.mjs).
// Сигнал: 9 EMA ја сече дневната VWAP и свеќа затвора од истата страна (под двете → SHORT, над двете → LONG).
// Излез: 3-мин свеќа затвора од другата страна на 9 EMA, заштитен стоп 0,3% (наш додаток), или крај на денот.
// Ботот проверува на 15 мин, па влезот и излезот се по цената во моментот на пораката, не на самата свеќа.
import {nyParts, FEE} from './orbfade-logic.mjs';
export {nyParts, FEE};
export const MS1 = 6e4, STOP = 0.003, MAX_AGE = 15 * MS1, LAST_ENTRY = 930; // нови сигнали до 15:30
// 1-мин свеќи од редовната сесија (9:30–15:59) со датум и минута
export const session = k => { const R = []; for (const b of k) { const n = nyParts(b.t); if (n.min >= 570 && n.min < 960) R.push({...b, m: n.min, date: n.date}); } return R; };
// 3-мин свеќи (само завршени до now) со e = 9 EMA (продолжува од претходниот ден) и w = VWAP (почнува секој ден)
export function bars3(s1, now) {
  const B = []; let c = null;
  for (const b of s1) { const g = Math.floor((b.m - 570) / 3);
    if (c && c.date === b.date && c.g === g) { c.h = Math.max(c.h, b.h); c.l = Math.min(c.l, b.l); c.c = b.c; c.v += b.v; }
    else B.push(c = {date: b.date, g, end: b.t + (3 - (b.m - 570) % 3) * MS1, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v}); }
  while (B.length && B.at(-1).end > now) B.pop();
  let e = null, d = null, pv = 0, vv = 0;
  for (const x of B) { if (x.date !== d) { d = x.date; pv = vv = 0; }
    e = e === null ? x.c : e + (x.c - e) * 0.2; pv += (x.h + x.l + x.c) / 3 * x.v; vv += x.v; x.e = e; x.w = vv ? pv / vv : x.c; }
  return B;
}
// правилото за еден ден: последниот сигнал што уште важи (не е излезен), или null
export function active(B, date) {
  const D = B.filter(x => x.date === date); let arm = 0, pos = null;
  for (let i = 1; i < D.length; i++) { const x = D[i], a = Math.sign(D[i - 1].e - D[i - 1].w), b = Math.sign(x.e - x.w);
    if (b && b !== a) arm = b;
    if (pos && pos.dir * (x.c - x.e) < 0) pos = null;
    if (!pos && arm && arm * (x.c - x.w) > 0 && arm * (x.c - x.e) > 0) { pos = {dir: arm, at: x.end, c: x.c, e: x.e, w: x.w}; arm = 0; } }
  return pos;
}
// нов сигнал за праќање сега: уште важи и не е постар од 15 мин
export function signal(s1, date, min, now) {
  if (min >= LAST_ENTRY) return null;
  const p = active(bars3(s1, now), date); return p && now - p.at <= MAX_AGE ? p : null;
}
// следење на пратена позиција {date, dir, entry, stop, at}; px = цена сега. null = уште е отворена
export function follow(s1, p, px, now, ended) {
  const D = s1.filter(b => b.date === p.date && b.t >= p.at && b.t + MS1 <= now);
  for (const b of D) if (p.dir === 1 ? b.l <= p.stop : b.h >= p.stop) return {res: 'loss', exit: p.dir === 1 ? Math.min(p.stop, b.o) : Math.max(p.stop, b.o), at: b.t + MS1};
  if (ended) { const l = s1.filter(b => b.date === p.date).at(-1); return l ? {res: 'expired', exit: l.c, at: l.t + MS1} : null; }
  const x = bars3(s1, now).find(x => x.date === p.date && x.end > p.at && p.dir * (x.c - x.e) < 0);
  return x ? {res: p.dir * (px - p.entry) > 0 ? 'win' : 'loss', ema: true, exit: px, at: now} : null;
}
