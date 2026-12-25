// Пулс · ETF Pullback D1 (ETF-PB-v1): правилото ETF_pullback од SignalLab, пренесено во JavaScript.
// Сигнал на дневно затворање; влез и излез на следното редовно отворање; стоп = влез − 2×ATR(14).
// Дневна симулација за хартиена евиденција. Нема налози, нема врска со брокер.

export const RULE_KEY = 'ETF-PB-v1';
export const TAG = '[PAPER • ETF-PB D1]';
export const ETFS = ['SPY', 'QQQ', 'DIA', 'IWM', 'EFA', 'EEM', 'XLK', 'XLE', 'XLI', 'XLF',
  'XLV', 'XLP', 'XLY', 'XLU', 'XLB', 'SMH', 'VNQ', 'TLT', 'GLD', 'SLV'];
export const INITIAL = 10000;
export const RULE = Object.freeze({slots: 8, costBps: 5, stopAtr: 2, maxHold: 10, cap: 1});
const WARMUP = 200;

// Бар: {d: 'YYYY-MM-DD', open, high, low, close, factor} — цените се приспособени, factor = AdjClose/Close.

export function addDays(d, k) {
  return new Date(Date.parse(d + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10);
}

function searchLeft(dates, x) {
  let lo = 0, hi = dates.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] < x) lo = m + 1; else hi = m; }
  return lo;
}

function searchRight(dates, x) {
  let lo = 0, hi = dates.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] <= x) lo = m + 1; else hi = m; }
  return lo;
}

// Строги проверки: ниту празнини, ниту дупликати, ниту непоклопување на датумите. Никогаш forward fill.
export function validate(book, expected = ETFS) {
  const syms = Object.keys(book);
  if (expected && (syms.length !== expected.length || expected.some(s => !book[s]))) {
    throw new Error('Incomplete or unexpected universe');
  }
  const ref = book[syms[0]].map(b => b.d);
  for (const s of syms) {
    const bars = book[s];
    if (bars.length < 201) throw new Error(`${s}: insufficient data`);
    for (let i = 1; i < bars.length; i++) {
      if (!(bars[i].d > bars[i - 1].d)) throw new Error(`${s}: duplicates or disorder`);
    }
    if (bars.length !== ref.length || bars.some((b, i) => b.d !== ref[i])) {
      throw new Error(`${s}: calendars differ; stop, do not forward fill`);
    }
    for (const b of bars) {
      const v = [b.open, b.high, b.low, b.close];
      if (!v.every(x => Number.isFinite(x) && x > 0) || !(Number.isFinite(b.factor) && b.factor > 0)) {
        throw new Error(`${s}: invalid prices`);
      }
      if (b.high < Math.max(...v) || b.low > Math.min(...v)) throw new Error(`${s}: invalid prices`);
    }
  }
}

function mean(arr, w) {
  const out = new Array(arr.length).fill(NaN);
  for (let i = w - 1; i < arr.length; i++) {
    let s = 0;
    for (let k = i - w + 1; k <= i; k++) s += arr[k];
    out[i] = s / w;
  }
  return out;
}

// Индикатори само од минатите бари: нема гледање во иднина. NaN значи дека нема доволно историја.
export function indicators(bars) {
  const c = bars.map(b => b.close);
  const tr = bars.map((b, i) => (i === 0
    ? b.high - b.low
    : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1]), Math.abs(b.low - c[i - 1]))));
  const atr = mean(tr, 14), sma20 = mean(c, 20), sma200 = mean(c, 200);
  const n = bars.length;
  const go = new Array(n).fill(false), leave = new Array(n).fill(false), rank = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const mom = i >= 63 ? c[i] / c[i - 63] - 1 : NaN;
    const prev = i >= 1 ? c[i - 1] : NaN;
    go[i] = c[i] > sma200[i] && c[i] > sma20[i] && mom > 0 && c[i] < prev && atr[i] > 0;
    leave[i] = c[i] < sma20[i];
    rank[i] = -mom;
  }
  return {atr, go, leave, rank};
}

// Симулација од start до end. Сигналот е на затворање, извршувањето на следното отворање.
// Стоп се проверува и на денот на влезот. Без принудно затворање на крајот.
export function simulate(book, start, end, {features} = {}) {
  const syms = Object.keys(book).sort();
  const ix = book[syms[0]].map(b => b.d);
  const first = searchLeft(ix, start);
  const last = searchRight(ix, end) - 1;
  if (first < WARMUP || last < first || end > addDays(ix[ix.length - 1], 5)) {
    throw new Error('Insufficient warm-up or missing test window');
  }
  const feats = syms.map(s => (features ? features[s] : indicators(book[s])));
  const bars = syms.map(s => book[s]);
  const cost = RULE.costBps / 10000;
  const budgetFrac = Math.min(RULE.cap, 1 / RULE.slots);
  const positions = new Map();
  const trades = [], events = [], curve = [];
  let cash = INITIAL, equity = INITIAL;
  let sells = new Map(), buys = [];
  let finalPlan = {date: null, buy: [], sell: {}};

  const sell = (j, price, why, i, t) => {
    const p = positions.get(j);
    positions.delete(j);
    const proceeds = p.units * price * (1 - cost);
    const pnl = proceeds - p.allocated;
    cash += proceeds;
    trades.push({
      symbol: syms[j], signal: p.signal, entry: p.entry, exit: t,
      bars: i - p.entryI + (why === 'STOP' || why === 'END' ? 1 : 0),
      entry_ref: p.price, stop_ref: p.stop, exit_ref: price, reason: why,
      allocated: p.allocated, net_pnl: pnl, net_pct: (100 * pnl) / p.allocated,
    });
    events.push({time: t, kind: why, symbol: syms[j], price, pnl});
  };

  for (let i = first; i <= last; i++) {
    const t = ix[i];
    for (const [j, why] of sells) sell(j, bars[j][i].open, why, i, t);

    const budget = equity * budgetFrac;
    for (const j of buys) {
      const price = bars[j][i].open;
      const allocation = Math.min(cash, budget);
      if (allocation <= 1e-7) continue;
      const units = allocation / (price * (1 + cost));
      const stop = Math.max(0, price - RULE.stopAtr * feats[j].atr[i - 1]);
      positions.set(j, {signal: ix[i - 1], entry: t, entryI: i, price, allocated: allocation, units, stop});
      cash -= allocation;
      events.push({time: t, kind: 'FILL', symbol: syms[j], price, stop});
    }

    const stopped = new Set();
    for (const [j, p] of [...positions]) {
      if (bars[j][i].low <= p.stop) {
        sell(j, Math.min(bars[j][i].open, p.stop), 'STOP', i, t);
        stopped.add(j);
      }
    }

    let gross = 0;
    for (const [j, p] of positions) gross += p.units * bars[j][i].close;
    equity = cash + gross;
    if (cash < -1e-6 || positions.size > RULE.slots || equity <= 0) throw new Error('Portfolio accounting');
    curve.push({date: t, equity, cash, exposure: gross / equity, positions: positions.size});

    sells = new Map();
    buys = [];
    for (const [j, p] of positions) {
      if (feats[j].leave[i]) sells.set(j, 'SMA20');
      else if (i - p.entryI + 1 >= RULE.maxHold) sells.set(j, 'TIME');
    }
    const space = RULE.slots - positions.size + sells.size;
    const candidates = [];
    for (let j = 0; j < syms.length; j++) {
      if (feats[j].go[i] && !positions.has(j) && !stopped.has(j)) candidates.push(j);
    }
    candidates.sort((a, b) => feats[a].rank[i] - feats[b].rank[i]
      || (syms[a] < syms[b] ? -1 : syms[a] > syms[b] ? 1 : 0));
    buys = candidates.slice(0, Math.max(0, space));
    finalPlan = {
      date: t,
      buy: buys.map(j => ({
        symbol: syms[j], score: feats[j].rank[i],
        distance: RULE.stopAtr * feats[j].atr[i], close: bars[j][i].close,
      })),
      sell: Object.fromEntries([...sells].map(([j, why]) => [syms[j], why])),
    };
  }
  return {
    curve, trades, events, finalPlan, ix,
    live: new Map([...positions].map(([j, p]) => [syms[j], p])),
  };
}

// Македонски текст за една групирана дневна порака. Празна низа = нема настан, нема порака.
export function makeDigest(book, first, day, previous = null) {
  validate(book, ETFS);
  const ix = book.SPY.map(b => b.d);
  if (ix[ix.length - 1] !== day || !ix.includes(first)) throw new Error('Missing requested session');
  const r = simulate(book, first, day);
  const plan = r.finalPlan;
  const events = r.events.filter(e => e.time === day);
  const dollars = (s, v) => v / book[s][book[s].length - 1].factor;
  const f2 = x => x.toFixed(2);
  const sgn2 = x => (x >= 0 ? '+' : '') + x.toFixed(2);
  const missed = previous ? ix.filter(d => d > previous && d < day).length : 0;
  const sells = Object.entries(plan.sell);

  const lines = [`${TAG} ${day} • NY`];
  if (missed) {
    lines.push(`Пропуштени сесии: ${missed}. Портфолиото е пресметано повторно. Старите сигнали се прескокнати.`);
  }
  if (sells.length) {
    lines.push('ИЗЛЕЗ на следно отворање');
    for (const [s, why] of sells) lines.push(`${s} • ${why === 'SMA20' ? 'под SMA20' : '10 сесии'}`);
  }
  if (plan.buy.length) {
    lines.push('ВЛЕЗ на следно отворање • LONG');
    for (const x of plan.buy) {
      lines.push(`${x.symbol} • затв. $${f2(dollars(x.symbol, x.close))} • стоп = влез − $${dollars(x.symbol, x.distance).toFixed(3)}`);
    }
    lines.push('До 12,5% по позиција. Излез на следното отворање ако цената затвори под SMA20 или поминат 10 сесии.');
  }
  if (events.length) {
    lines.push('Денес во симулацијата');
    for (const e of events) {
      if (e.kind === 'FILL') {
        lines.push(`${e.symbol} • влез $${f2(dollars(e.symbol, e.price))} • стоп $${f2(dollars(e.symbol, e.stop))}`);
      } else {
        const why = {SMA20: 'SMA20', TIME: '10 сесии', STOP: 'стоп'}[e.kind];
        lines.push(`${e.symbol} • излез (${why}) $${f2(dollars(e.symbol, e.price))} • нето ${sgn2(e.pnl)} USD`);
      }
    }
  }
  if (!events.length && !plan.buy.length && !sells.length && !missed) return '';

  if (r.live.size) {
    const pos = [...r.live.keys()].sort().map(s => `${s} $${f2(dollars(s, r.live.get(s).stop))}`);
    lines.push('Отворени позиции и стопови • ' + pos.join(', '));
  } else {
    lines.push('Нема отворени позиции.');
  }
  lines.push('Дневна симулација • стоповите се проверуваат по затворање. Нема реални налози.');
  return lines.join('\n');
}
