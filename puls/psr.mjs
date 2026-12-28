// Пулс · PSR (Probabilistic Sharpe Ratio, Bailey и López de Prado, 2012):
// колку е сигурно дека просекот по трејд е навистина над нула, според бројот на трејдови и распоредот на добивките.
export const MIN_TRADES = 30; // под ова процентот не се покажува

// Нормална распределба (Abramowitz-Stegun 26.2.17, грешка < 1e-7)
export function cdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const q = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - q : q;
}

// R: нето резултати по трејд. Враќа 0..1, или null ако не може да се пресмета.
export function psr(R) {
  const n = R.length;
  if (n < 2 || !R.every(Number.isFinite)) return null;
  const m = R.reduce((a, x) => a + x, 0) / n, mom = p => R.reduce((a, x) => a + (x - m) ** p, 0) / n;
  const v = mom(2);
  if (v < 1e-9) return null;
  const sr = m / Math.sqrt(v * n / (n - 1)), skew = mom(3) / v ** 1.5, kurt = mom(4) / v ** 2;
  const d = 1 - skew * sr + (kurt - 1) / 4 * sr * sr;
  return d > 0 ? cdf(sr * Math.sqrt(n - 1) / Math.sqrt(d)) : null;
}

// Повеќе делови = поголема шанса некој да помине случајно, па границата е построга (Šidák).
export const bar = parts => 0.95 ** (1 / Math.max(1, parts));

export function grade(R, parts) {
  const n = R.length;
  if (n < MIN_TRADES) return {level: 'early', p: null, text: `рано за оценка (${n} од ${MIN_TRADES} трејдови)`};
  const p = psr(R);
  if (p === null) return {level: 'early', p, text: 'не може да се оцени'};
  const pct = p > 0.999 ? 'над 99,9%' : p < 0.01 ? 'под 1%' : (Math.floor(p * 1000) / 10).toFixed(1).replace('.', ',') + '%';
  const [level, w] = p >= bar(parts) ? ['ok', 'ја минува строгата граница'] : p >= 0.95 ? ['maybe', 'ветува, но може да е среќа'] : p >= 0.5 ? ['weak', 'недоволно'] : ['bad', 'нема знак за предност'];
  return {level, p, text: `сигурност ${pct}, ${w}`};
}
