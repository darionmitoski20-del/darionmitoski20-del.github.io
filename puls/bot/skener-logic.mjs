// Пулс · Скенер: чиста логика (без интернет), иста за ботот и за тестот.
export const MAXBARS = 20, STOPM = 2, TGT = 2, FEE = 0.002;
export const sma = (k, i, n) => { let s = 0; for (let j = i - n + 1; j <= i; j++) s += k[j].c; return s / n; };
export function atr(k, i, n = 14) { // просек на вистинскиот опсег
  let s = 0; for (let j = i - n + 1; j <= i; j++) s += Math.max(k[j].h - k[j].l, Math.abs(k[j].h - k[j - 1].c), Math.abs(k[j].l - k[j - 1].c));
  return s / n;
}
const hh = (k, i, n) => { let m = -Infinity; for (let j = i - n; j < i; j++) m = Math.max(m, k[j].h); return m; };

// Поени од цена и волумен (најмногу 50). null = акцијата не е кандидат.
export function priceScore(k, i = k.length - 1) {
  if (i < 200) return null;
  const c = k[i].c, a = atr(k, i), h55 = hh(k, i, 55), h20 = hh(k, i, 20);
  if (!(a > 0) || !(c > sma(k, i, 200))) return null;
  let v20 = 0; for (let j = i - 20; j < i; j++) v20 += k[j].v / 20;
  let dv = 0; for (let j = i - 19; j <= i; j++) dv += k[j].v * k[j].c / 20;
  const vr = v20 > 0 ? k[i].v / v20 : 0;
  const breakout = c > h55 ? 30 : c > h20 ? 20 : c > h55 * 0.98 ? 10 : 0;
  const volume = vr >= 2 ? 20 : vr >= 1.5 ? 14 : vr >= 1.2 ? 7 : 0;
  return {c, atr: a, atrPct: a / c * 100, h55, h20, vr, dv, ext: (c - sma(k, i, 20)) / a, breakout, volume, score: breakout + volume,
    level: c > h55 ? h55 : c > h20 ? h20 : null};
}
// купувања на отворен пазар од директори, последни 30 дена
export const insiderScore = b => !b || !b.n ? 0 : b.people >= 2 && b.usd >= 1e5 ? 20 : b.usd >= 1e5 ? 12 : 0;
export const beatScore = b => !b || !(b.pct > 0) ? 0 : b.pct >= 5 ? 20 : 12;
export const newsScore = n => !n ? 0 : n.length >= 3 ? 10 : n.length ? 5 : 0;

// Филтер за ризик. bad = исфрли, warn = само предупредување. Непознат податок никогаш не се брои како поминат.
export function riskGate({p, earnIn, earnKnown, fin, sector}) {
  const bad = [], warn = [];
  if (!earnKnown) warn.push('датумот на заработка не е проверен');
  else if (earnIn !== null && earnIn <= 7) bad.push(earnIn <= 0 ? 'заработка денес' : `заработка за ${earnIn} ${earnIn === 1 ? 'ден' : 'дена'}`);
  if (p.atrPct > 5) bad.push(`премногу скока (${p.atrPct.toFixed(1).replace('.', ',')}% дневно)`);
  if (p.dv < 5e7) bad.push('мала ликвидност');
  if (p.ext > 4) bad.push('веќе прерастегната нагоре');
  if (sector !== 'Financials') {
    if (!fin || fin.eq == null) warn.push('долгот не е проверен');
    else if (fin.eq < 0.05 && fin.cr != null && fin.cr < 1) bad.push('голем долг и малку пари');
    else if (fin.eq < 0.15) warn.push('висок долг');
  }
  return {bad, warn};
}
export function levels(p) {
  const entry = p.c, stop = entry - STOPM * p.atr;
  return {entry, stop, tgt: entry + TGT * (entry - stop), inval: p.level};
}
export const label = s => s >= 60 ? 'deep' : s >= 40 ? 'watch' : 'skip';

// Следење: влез на отворање следниот ден, стоп има предност кога двете се во ист ден.
export function track(k, i, a) {
  if (i + 1 >= k.length) return null;
  const entry = k[i + 1].o, risk = STOPM * a, stop = entry - risk, tgt = entry + TGT * risk;
  const done = (res, exit, j) => ({entry, stop, tgt, res, exit, j, r: (exit - entry) / risk, rNet: (exit - entry) / risk - FEE / (risk / entry), pct: (exit / entry - 1) * 100});
  for (let j = i + 1; j < k.length; j++) {
    if (k[j].l <= stop) return done('loss', Math.min(stop, k[j].o), j);
    if (k[j].h >= tgt) return done('win', j === i + 1 ? tgt : Math.max(tgt, k[j].o), j);
    if (j - i >= MAXBARS) return done('expired', k[j].c, j);
  }
  return {entry, stop, tgt, res: null};
}
// SEC Form 4: само код P (купување на отворен пазар) на обични акции
export function parseForm4(xml) {
  const val = (s, t) => (s.match(new RegExp(`<${t}>\\s*(?:<value>)?\\s*([^<]*)`)) || [])[1]?.trim();
  const who = val(xml, 'rptOwnerName') || '?'; let usd = 0;
  for (const m of xml.matchAll(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g)) {
    if (val(m[0], 'transactionCode') !== 'P' || val(m[0], 'transactionAcquiredDisposedCode') !== 'A') continue;
    const x = +val(m[0], 'transactionShares') * +val(m[0], 'transactionPricePerShare'); if (x > 0) usd += x;
  }
  return {who, usd};
}
export function csvRows(t) { // мал CSV читач со наводници
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); out.push(row); row = []; f = ''; } else f += c; }
  if (f || row.length) { row.push(f); out.push(row); }
  return out;
}
