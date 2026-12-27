// Лажен пробив на отворањето (QQQ, 5-минутни свеќи). Чиста логика, иста за ботот и за тестот (research/orbfade-qqq.mjs).
// Опсег = првите 15 мин (9:30–9:45 њујоршко време). Првата 5-мин свеќа што затвора надвор од опсегот го дава пробивот.
// Нарачка: на средината на опсегот, СПРОТИ пробивот (пробив нагоре → SHORT), важи до 10:30.
// Стоп = 1 цент зад пробиената страна, цел = 1 цент зад спротивната страна, инаку излез на крајот на денот.
export const FEE = 0.0002, TICK = 0.01, UNTIL = 630, MS5 = 3e5;
const NY = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false});
export function nyParts(t) {
  const p = Object.fromEntries(NY.formatToParts(t).map(x => [x.type, x.value]));
  return {date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute};
}
// свеќи од редовната сесија (почеток 9:30–15:55), групирани по ден; m = минута од денот
export function sessions(k) {
  const S = new Map();
  for (const b of k) { const n = nyParts(b.t); if (n.min < 570 || n.min > 955) continue; (S.get(n.date) || S.set(n.date, []).get(n.date)).push({...b, m: n.min}); }
  return S;
}
// првиот пробив во денот (само затворени свеќи) → план за нарачка, или null
export function setup(bars) {
  const or = bars.filter(b => b.m < 585); if (or.length !== 3) return null;
  const hi = Math.max(...or.map(b => b.h)), lo = Math.min(...or.map(b => b.l)); if (!(hi > lo)) return null;
  const b = bars.find(x => x.m >= 585 && (x.c > hi || x.c < lo)); if (!b || b.m + 5 >= UNTIL) return null;
  const up = b.c > hi, dir = up ? -1 : 1, mid = (hi + lo) / 2;
  return {dir, hi, lo, mid, stop: up ? hi + TICK : lo - TICK, tgt: up ? lo - TICK : hi + TICK, brk: b.t, brkM: b.m};
}
export const touched = (s, b) => s.dir === -1 ? b.l <= s.mid : b.h >= s.mid;
// дали средината е веќе допрена по пробивот, пред моментот на праќање (bars може да ја содржи и свеќата во тек)
export const already = (s, bars, now) => bars.some(b => b.t > s.brk && b.t < now && touched(s, b));
// следење на нарачка пратена во моментот at. Враќа {state:'wait'|'none'|'open'|'done', ...}
export function follow(bars, s, at, ended) {
  const i = bars.findIndex(b => b.t + MS5 > at && b.m < UNTIL && touched(s, b));
  if (i < 0) return {state: ended || (bars.length && bars.at(-1).m + 5 >= UNTIL) ? 'none' : 'wait'};
  const e = bars[i], live = e.t < at; // свеќата беше во тек кога е пратено: влезот е на средината
  const entry = live ? s.mid : s.dir === -1 ? Math.min(s.mid, e.o) : Math.max(s.mid, e.o);
  const risk = Math.abs(s.stop - entry), fin = (res, exit, b) => ({state: 'done', res, entry, exit, risk, r: s.dir * (exit - entry) / risk, filledAt: e.t, at: b.t});
  const isStop = b => s.dir === -1 ? b.h >= s.stop : b.l <= s.stop, isTgt = b => s.dir === -1 ? b.l <= s.tgt : b.h >= s.tgt;
  // во влезната свеќа врвот/дното најчесто е пред влезот, па стоп се брои само ако свеќата и затвори зад него
  if (isTgt(e)) return fin('win', s.tgt, e);
  if (s.dir === -1 ? e.c >= s.stop : e.c <= s.stop) return fin('loss', s.stop, e);
  for (let j = i + 1; j < bars.length; j++) { const b = bars[j];
    if (isStop(b)) return fin('loss', s.dir === -1 ? Math.max(s.stop, b.o) : Math.min(s.stop, b.o), b);
    if (isTgt(b)) return fin('win', s.tgt, b); }
  const last = bars.at(-1);
  if (ended || last.m === 955) return fin('expired', last.c, last);
  return {state: 'open', entry, risk, filledAt: e.t};
}
