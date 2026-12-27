// Тест на делот „Лажен пробив QQQ“ со ИСТАТА логика како ботот (bot/orbfade-logic.mjs).
// Користење: node orbfade-qqq.mjs <qqq_5m.json>  · [[t,o,h,l,c],…] 5-мин свеќи од редовната сесија.
import {readFileSync} from 'node:fs';
import {sessions, setup, already, follow, nyParts, FEE} from '../bot/orbfade-logic.mjs';
const k = JSON.parse(readFileSync(process.argv[2])).map(b => ({t: b[0], o: b[1], h: b[2], l: b[3], c: b[4]}));
const D = sessions(k), f = x => (x >= 0 ? '+' : '') + x.toFixed(2);
function run(alerts, name) { // alerts: минути од денот кога ботот праќа; null = веднаш по пробивот
  const T = []; let days = 0, set = 0;
  for (const [date, bars] of D) { if (bars.length < 40) continue; days++;
    const s = setup(bars); if (!s) continue; set++;
    let at = s.brk + 3e5;
    if (alerts) { const m = alerts.find(a => a >= s.brkM + 5 && a < 625); if (!m) continue; at = s.brk + (m - s.brkM) * 6e4; if (already(s, bars.filter(b => b.t < at), at)) continue; }
    const r = follow(bars, s, at, true); if (r.state !== 'done') { T.push(null); continue; }
    T.push({y: date.slice(0, 4), dir: s.dir, res: r.res, r: r.r, net: r.r - FEE / (r.risk / r.entry), fee: FEE / (r.risk / r.entry)}); }
  const X = T.filter(Boolean), sum = (a, g = x => x.net) => a.reduce((p, x) => p + g(x), 0), n = X.length, mean = sum(X) / n;
  const sd = Math.sqrt(sum(X, x => (x.net - mean) ** 2) / (n - 1)), ci = 1.96 * sd / Math.sqrt(n);
  let e = 0, p = 0, dd = 0, st = 0, ms = 0; for (const x of X) { e += x.net; p = Math.max(p, e); dd = Math.max(dd, p - e); st = x.net < 0 ? st + 1 : 0; ms = Math.max(ms, st); }
  console.log(`\n== ${name}\nденови ${days}, пробиви ${set}, нарачки ${T.length}, влезени ${n} · цел ${(X.filter(x => x.res === 'win').length / n * 100).toFixed(1)}%, стоп ${(X.filter(x => x.res === 'loss').length / n * 100).toFixed(1)}%`);
  console.log(`просек ${f(mean)}R (${f(mean - ci)}…${f(mean + ci)}) со трошоци ${FEE * 100}% · без трошоци ${f(sum(X, x => x.r) / n)}R · вкупно ${f(sum(X))}R · пад −${dd.toFixed(1)}R · серија загуби ${ms} · просечен трошок ${(sum(X, x => x.fee) / n).toFixed(2)}R`);
  for (const [d, l] of [[-1, 'SHORT'], [1, 'LONG']]) { const a = X.filter(x => x.dir === d); console.log(`${l}: ${a.length}, просек ${f(sum(a) / a.length)}R`); }
  console.log([...new Set(X.map(x => x.y))].map(y => { const a = X.filter(x => x.y === y); return `${y}: ${a.length} тр. ${f(sum(a))}R`; }).join(' | '));
}
console.log(`QQQ 5 мин · ${nyParts(k[0].t).date} – ${nyParts(k.at(-1).t).date}`);
run(null, 'Идеално: нарачка веднаш по пробивот');
run([600, 615], 'Како ботот: порака околу 10:00 или 10:15');
