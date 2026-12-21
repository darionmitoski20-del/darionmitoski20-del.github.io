// Проверка: логиката од ботот (smc-logic.mjs) дава ист резултат како тестот (128 трејдови, +40,4R на 4ч крипто).
import { readFileSync } from 'node:fs';
import { indicators, FEE } from '../bot/logic.mjs';
import { swings, detect, WAIT, HOLD } from '../bot/smc-logic.mjs';
const CD = new URL('./data/', import.meta.url).pathname, CR = ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA','AVAX','LINK','LTC','ENA'];
let n = 0, net = 0;
for (const c of CR) { const k = JSON.parse(readFileSync(`${CD}${c}_4h.json`, 'utf8')).map(r => ({ t: r[0], o: r[1], h: r[2], l: r[3], c: r[4] })), A = indicators(k), sw = swings(k);
  for (const dir of [1, -1]) { let busy = 0;
    for (let s = 220; s < k.length - 80; s++) { if (s < busy) continue; const g = detect(k, A, sw, dir, s); if (!g) continue;
      let f = -1; for (let j = g.b + 1; j <= g.b + WAIT && j < k.length; j++) { if (dir === 1 ? k[j].c < g.stop : k[j].c > g.stop) break; if (dir === 1 ? k[j].l <= g.entry : k[j].h >= g.entry) { f = j; break; } } if (f < 0) continue;
      let r = null, j = f; for (; j < k.length && j < f + HOLD; j++) { const x = k[j]; if (dir === 1 ? x.l <= g.stop : x.h >= g.stop) { r = -1; break; } if (dir === 1 ? x.h >= g.tgt : x.l <= g.tgt) { r = 2; break; } }
      if (r === null) { j = Math.min(j, k.length - 1); r = dir * (k[j].c - g.entry) / g.risk; }
      n++; net += r - FEE * g.entry / g.risk; busy = j + 1; } } }
console.log(`${n} трејдови, нето ${net.toFixed(1)}R`);
