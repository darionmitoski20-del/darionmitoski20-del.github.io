// Пулс · големина на позиција: колкав дел од сметката да се вложи, за стопот да однесе точно избраниот ризик.
// Ист код за страницата и за Telegram пораките. Без leverage позицијата е најмногу 100% од сметката.
export const RISK = 1;                                   // % од сметката по сигнал
export const PART_RISK = {roc200: 0.25, goldbo: 0.25};   // делови со многу сигнали истовремено: помал ризик
export const partRisk = (part, risk = RISK) => Math.min(risk, PART_RISK[part] ?? risk);

// Враќа {pos, risk, full} во % од сметката, или null. full = позицијата е скратена на max, па ризикот е помал од избраниот.
export function size(entry, stop, risk = RISK, max = 100) {
  const dist = Math.abs(entry - stop) / entry * 100;
  if (!(entry > 0) || !(stop > 0) || !(dist > 1e-6) || !(risk > 0) || !(max > 0)) return null;
  const want = risk / dist * 100, full = want > max, pos = full ? max : want;
  return {pos, risk: pos * dist / 100, full};
}
const n = (x, d) => x.toFixed(d).replace('.', ',');
export const pc = x => n(x, x < 1 ? 2 : x < 10 ? 1 : 0) + '%';

// Ред за Telegram. Само проценти: сметката на корисникот не се чува никаде.
export function sizeLine(entry, stop, risk = RISK) {
  const s = size(entry, stop, risk);
  if (!s) return '📐 Позиција: не може да се пресмета';
  return `📐 Позиција: ${pc(s.pos)} од сметката (на $1.000: $${Math.round(s.pos * 10)}) · стопот носи −${pc(s.risk)}${s.full ? ', без leverage' : ''}`;
}
