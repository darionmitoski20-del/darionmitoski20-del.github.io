// Пробив на отворениот опсег (opening range breakout) на акции, 15-минутни свеќи.
// Опсег = првите 30 мин (9:30–10:00 њујоршко време). Сигнал = 15-мин свеќа затвора над врвот (LONG) или под дното (SHORT)
// на опсегот, до 15:00. Стоп = спротивната страна на опсегот, цел = RR × ризикот, излез на крај на денот (15:45 свеќа).
export const FEE = 0.002, RR = 2, MINR = 0.002, MAXR = 0.03;
export function nyParts(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(t).map(x => [x.type, x.value]));
  return {date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute};
}
// групира свеќи по ден; само редовна сесија 9:30–15:45 (свеќа што почнува)
export function sessions(k) {
  const S = new Map();
  for (const b of k) { const n = nyParts(b.t); if (n.min < 570 || n.min > 945) continue; (S.get(n.date) || S.set(n.date, []).get(n.date)).push({...b, m: n.min}); }
  return S;
}
// првиот сигнал во сесијата (или null). bars = свеќи од денот по ред.
export function signalIn(bars) {
  const or = bars.filter(b => b.m < 600); if (or.length < 2) return null;
  const hi = Math.max(...or.map(b => b.h)), lo = Math.min(...or.map(b => b.l)), w = (hi - lo) / or.at(-1).c;
  if (w < MINR || w > MAXR) return null;
  for (let i = 0; i < bars.length; i++) { const b = bars[i]; if (b.m < 600 || b.m > 885) continue;
    const dir = b.c > hi ? 1 : b.c < lo ? -1 : 0; if (!dir) continue;
    return {i, dir, entry: b.c, stop: dir === 1 ? lo : hi, hi, lo, tgt: b.c + dir * RR * Math.abs(b.c - (dir === 1 ? lo : hi)), at: b.t}; }
  return null; }
// исход по сигналот, до крајот на сесијата
export function outcome(bars, s) {
  const risk = Math.abs(s.entry - s.stop);
  for (let j = s.i + 1; j < bars.length; j++) { const b = bars[j];
    if (s.dir === 1 ? b.l <= s.stop : b.h >= s.stop) return {res: 'loss', exit: s.stop, r: -1, at: b.t};
    if (s.dir === 1 ? b.h >= s.tgt : b.l <= s.tgt) return {res: 'win', exit: s.tgt, r: RR, at: b.t}; }
  const last = bars.at(-1); if (last.m < 945) return null;  // сесијата не е завршена
  return {res: 'expired', exit: last.c, r: s.dir * (last.c - s.entry) / risk, at: last.t};
}
