// Пулс · ETF Pullback D1: состојба, распоред (17:15 Њујорк), еднаш по сесија, без автоматско повторно испраќање.
import {readFileSync, writeFileSync, renameSync} from 'node:fs';
import {RULE_KEY, ETFS, addDays, makeDigest, validate} from './strategy.mjs';

export class DeliveryFailure extends Error {}

const NY_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function nyParts(now) {
  const p = Object.fromEntries(NY_FMT.formatToParts(now).map(x => [x.type, x.value]));
  return {wd: p.weekday, date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute)};
}

// Работни денови, по 17:15 во Њујорк (летно и зимско време се земаат предвид преку часовната зона).
export function isEligible(now) {
  const n = nyParts(now);
  return !['Sat', 'Sun'].includes(n.wd) && n.min >= 17 * 60 + 15;
}

export function loadState(path) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return {rule: RULE_KEY, destinations: {}, updated: null};
    throw e;
  }
  const s = JSON.parse(raw);
  if (s.rule !== RULE_KEY || !s.destinations || typeof s.destinations !== 'object') {
    throw new Error('Невалидна состојба на ETF-PB: не се менува автоматски.');
  }
  return s;
}

export function saveState(path, state) {
  state.updated = new Date().toISOString();
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 1) + '\n');
  renameSync(tmp, path);
}

// Едно испраќање, без повтор. Тајмаут или непотврден одговор = REVIEW, а не нов обид.
export async function telegramPostOnce(text, token, chat, {fetchImpl = fetch} = {}) {
  let res;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chat_id: chat, text, disable_web_page_preview: true}),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new DeliveryFailure('Испраќањето не е потврдено (мрежа или тајмаут). Провери го каналот пред рачно повторување.');
  }
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  if (!res.ok || json?.ok !== true || json.result?.message_id == null) {
    throw new DeliveryFailure(`Telegram не го потврди испраќањето (HTTP ${res.status}). Провери ги дозволите на каналот.`);
  }
  return json.result.message_id;
}

// dest: 'preview' или 'tg-<хеш на каналот>'. Клучот е ETF-PB-v1|dest|датум, со одвоени простори.
export async function runOnce({now, state, dest, live, load, post, save, log = () => {}}) {
  if (!isEligible(now)) return {outcome: 'waiting'};
  const day = nyParts(now).date;
  const ns = state.destinations[dest] ?? {start: null, days: {}};

  for (const [d, rec] of Object.entries(ns.days)) {
    if (rec.status === 'SENDING' || rec.status === 'REVIEW') {
      throw new DeliveryFailure(`Непотврдено испраќање за ${d}. Провери го Telegram и состојбата пред рачна акција. Нема автоматско повторување.`);
    }
  }
  if (ns.days[day]) return {outcome: 'done', status: ns.days[day].status};

  const prev = Object.keys(ns.days).sort().at(-1) ?? null;
  if (prev && prev > day) throw new Error('Локалниот датум е назад.');
  const first = ns.start ?? day;
  const book = await load(addDays(first, -420), day);
  if (!book) return {outcome: 'nodata'};
  validate(book, ETFS);
  const ix = book.SPY.map(b => b.d);
  for (let i = 1; i < ix.length; i++) {
    if ((Date.parse(ix[i]) - Date.parse(ix[i - 1])) / 864e5 > 5) throw new Error('Неочекувана празнина во календарот.');
  }

  const key = `${RULE_KEY}|${dest}|${day}`;
  const put = rec => {
    state.destinations[dest] = ns;
    ns.start ??= first;
    ns.days[day] = {key, ...rec};
    save();
  };

  const body = makeDigest(book, first, day, prev);
  if (!body) {
    put({status: 'QUIET'});
    return {outcome: 'quiet'};
  }
  if (!live) {
    put({status: 'PREVIEW', body});
    log(body);
    return {outcome: 'preview', body};
  }

  // Резервација пред мрежата: ако испраќањето успее, а одговорот не стигне, останува REVIEW.
  const rec = {status: 'SENDING', body, reservedAt: now.toISOString()};
  put(rec);
  let ref;
  try {
    ref = String(await post(body));
  } catch {
    put({...rec, status: 'REVIEW', error: 'unconfirmed'});
    throw new DeliveryFailure('Испраќањето не е потврдено. Состојбата е REVIEW. Провери го каналот; нема автоматско повторување.');
  }
  put({...rec, status: 'SENT', ref, sentAt: new Date().toISOString()});
  return {outcome: 'sent', ref};
}
