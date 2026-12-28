// Тест на делот „9 EMA × VWAP“ со ИСТАТА логика и доцнење како ботот (bot/emavwap-logic.mjs).
// Користење: node emavwap-qqq.mjs <1m.json> <име>  · [[t,o,h,l,c,v],…] 1-мин свеќи од редовната сесија.
import {readFileSync} from 'node:fs';
import {session, signal, follow, FEE, STOP, MS1} from '../bot/emavwap-logic.mjs';
const s1 = session(JSON.parse(readFileSync(process.argv[2])).map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5]})));
const days = []; for (const b of s1) { if (days.at(-1)?.[0].date !== b.date) days.push([]); days.at(-1).push(b); }
const f = x => (x >= 0 ? '+' : '') + x.toFixed(2);
function run(step, name) { // step = на колку минути проверува ботот
  const T = []; let n = 0;
  for (let i = 1; i < days.length; i++) { const D = days[i]; if (D.length < 350) continue; n++;
    const k = [...days[i - 1], ...D], date = D[0].date; let p = null;
    const close = r => { const risk = p.entry * STOP, r0 = p.dir * (r.exit - p.entry) / risk; T.push({y: date.slice(0, 4), dir: p.dir, res: r.res, r: r0, net: r0 - FEE / STOP}); p = null; };
    for (const b of D) { if (b.m === 570 || b.m % step !== (step === 15 ? 1 : 0)) continue; // ботот тргнува околу 1 мин по :00/:15/:30/:45
      const now = b.t, px = b.o, seen = k.filter(x => x.t < now);
      if (p) { const r = follow(seen, p, px, now, false); if (r) close(r); }
      if (!p) { const s = signal(seen, date, b.m, now); if (s) p = {date, dir: s.dir, entry: px, stop: px * (1 - s.dir * STOP), at: now}; } }
    if (p) close(follow(k, p, 0, D.at(-1).t + MS1, true)); }
  const sum = (a, g = x => x.net) => a.reduce((q, x) => q + g(x), 0), N = T.length, m = sum(T) / N, sd = Math.sqrt(sum(T, x => (x.net - m) ** 2) / (N - 1)), ci = 1.96 * sd / Math.sqrt(N);
  let e = 0, pk = 0, dd = 0; for (const x of T) { e += x.net; pk = Math.max(pk, e); dd = Math.max(dd, pk - e); }
  console.log(`\n== ${name}\nденови ${n}, трејдови ${N} (${(N / n).toFixed(1)} дневно) · во плус ${(T.filter(x => x.net > 0).length / N * 100).toFixed(1)}%`);
  console.log(`просек ${f(m)}R (${f(m - ci)}…${f(m + ci)}) со трошоци ${FEE * 100}% · без трошоци ${f(sum(T, x => x.r) / N)}R · вкупно ${f(sum(T))}R · пад −${dd.toFixed(1)}R · 1R = ${STOP * 100}%`);
  for (const [d, l] of [[-1, 'SHORT'], [1, 'LONG']]) { const a = T.filter(x => x.dir === d); console.log(`${l}: ${a.length}, просек ${f(sum(a) / a.length)}R`); }
  console.log([...new Set(T.map(x => x.y))].map(y => { const a = T.filter(x => x.y === y); return `${y}: ${a.length} тр. ${f(sum(a))}R`; }).join(' | '));
}
console.log(`${process.argv[3]} · ${days[0][0].date} – ${days.at(-1)[0].date}`);
run(3, 'Идеално: проверка на секои 3 мин');
run(15, 'Како ботот: проверка на секои 15 мин');
