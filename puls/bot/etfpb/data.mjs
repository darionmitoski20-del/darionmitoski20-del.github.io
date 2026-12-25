// Пулс · дневни цени на ETF за ETF-PB-v1. Извор: истиот јавен Yahoo chart endpoint што го користи SignalLab/market.py.
// Неофицијален endpoint: може да биде ограничен, променет или блокиран. Ништо не се пополнува; празна вредност = грешка.
import {ETFS, addDays} from './strategy.mjs';

const NY_DATE = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'});
const dateNY = ms => NY_DATE.format(new Date(ms));

async function getJson(url, fetchImpl) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: {'User-Agent': 'Mozilla/5.0 (compatible; Puls ETF-PB paper study)'},
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      if (attempt === 3) throw new Error('Yahoo: нема одговор по 3 обиди');
      await new Promise(r => setTimeout(r, 1500 * attempt));
    }
  }
  return null;
}

// Приспособени цени: OHLC × AdjClose/Close, како parse_etf во market.py.
export function parseEtf(doc, symbol) {
  const r = doc?.chart?.result?.[0];
  if (!r || r.meta.symbol !== symbol || r.meta.currency !== 'USD') throw new Error(`${symbol}: неочекуван одговор`);
  const q = r.indicators.quote[0], adj = r.indicators.adjclose[0].adjclose;
  return r.timestamp.map((ts, i) => {
    const vals = [q.open[i], q.high[i], q.low[i], q.close[i], adj[i]];
    if (vals.some(v => v == null)) throw new Error(`${symbol}: празни вредности`);
    const fac = adj[i] / q.close[i];
    return {
      d: dateNY(ts * 1000),
      open: q.open[i] * fac, high: q.high[i] * fac, low: q.low[i] * fac, close: q.close[i] * fac,
      factor: fac,
    };
  });
}

// Прво SPY: ако нема сесија за денес, останатите не се бараат (нема непотребни повици).
// Враќа null кога податоците за денес уште не се објавени.
export async function fetchEtfBook(from, to, {fetchImpl = fetch} = {}) {
  const t1 = Math.floor(Date.parse(from + 'T00:00:00Z') / 1000);
  const t2 = Math.floor(Date.parse(addDays(to, 1) + 'T00:00:00Z') / 1000);
  const grab = async s => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${s}?period1=${t1}&period2=${t2}&interval=1d&events=div%2Csplits`;
    const bars = parseEtf(await getJson(url, fetchImpl), s);
    return bars.filter(b => b.d >= from && b.d <= to);
  };
  const spy = await grab('SPY');
  if (!spy.length || spy[spy.length - 1].d !== to) return null;
  const book = {SPY: spy};
  for (const s of ETFS) if (s !== 'SPY') book[s] = await grab(s);
  return book;
}
