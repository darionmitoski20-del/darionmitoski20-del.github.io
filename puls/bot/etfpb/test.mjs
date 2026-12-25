// Офлајн тестови за ETF-PB-v1. Без мрежа и без Telegram: сите испраќања се лажни.
// Пуштање: node --test puls/bot/etfpb/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ETFS, RULE_KEY, TAG, addDays, makeDigest, simulate, validate} from './strategy.mjs';
import {DeliveryFailure, isEligible, loadState, runOnce, saveState, telegramPostOnce} from './run.mjs';

const LAST = '2026-12-23';   // среда
const N = 260;

function weekdaysEnding(end, n) {
  const out = [];
  let d = end;
  while (out.length < n) {
    const wd = new Date(d + 'T00:00:00Z').getUTCDay();
    if (wd !== 0 && wd !== 6) out.unshift(d);
    d = addDays(d, -1);
  }
  return out;
}

// Синтетика: тренд нагоре 0,5 по сесија, со еден пад на индексот dipAt. patch заменува цели бари.
function makeBook({dipAt = -1, patch = {}} = {}) {
  const dates = weekdaysEnding(LAST, N);
  const closes = dates.map((_, i) => 100 + 0.5 * i - (i === dipAt ? 0.7 : 0));
  const base = dates.map((d, i) => {
    const open = i === 0 ? closes[0] : closes[i - 1];
    const close = closes[i];
    return {d, open, high: Math.max(open, close) + 0.25, low: Math.min(open, close) - 0.25, close, factor: 1};
  });
  for (const [i, bar] of Object.entries(patch)) base[Number(i)] = {d: base[Number(i)].d, factor: 1, ...bar};
  const book = {};
  for (const s of ETFS) book[s] = base.map(b => ({...b}));
  return {book, dates};
}

function atrAt(bars, i) {
  let s = 0;
  for (let k = i - 13; k <= i; k++) {
    const b = bars[k];
    s += k === 0 ? b.high - b.low
      : Math.max(b.high - b.low, Math.abs(b.high - bars[k - 1].close), Math.abs(b.low - bars[k - 1].close));
  }
  return s / 14;
}

const fresh = () => ({rule: RULE_KEY, destinations: {}, updated: null});
const noPost = () => { throw new Error('не смее да се повикува'); };
const ET = '2026-12-23T22:20:00Z';   // 17:20 во Њујорк

test('сигнал на затворање, влез на следното отворање, стоп од 2×ATR, ред по симбол', () => {
  const {book, dates} = makeBook({dipAt: N - 2});
  const r = simulate(book, dates[210], LAST);
  const sorted = [...r.live.keys()];
  assert.deepEqual(sorted, ['DIA', 'EEM', 'EFA', 'GLD', 'IWM', 'QQQ', 'SLV', 'SMH']);
  const fills = r.events.filter(e => e.kind === 'FILL');
  assert.ok(fills.every(e => e.time === LAST));
  const close = book.SPY[N - 2].close;
  assert.ok(Math.abs(r.live.get('DIA').price - close) < 1e-9);
  assert.ok(Math.abs(r.live.get('DIA').stop - (close - 2 * atrAt(book.SPY, N - 2))) < 1e-9);
});

test('стоп во текот на денот: излез на стопот', () => {
  const {book, dates} = makeBook({dipAt: N - 3});
  const stop = simulate(book, dates[210], LAST).live.get('DIA').stop;
  const day = book.SPY[N - 1];
  const patch = {[N - 1]: {d: day.d, open: stop + 0.5, high: stop + 0.75, low: stop - 0.5, close: stop + 0.5, factor: 1}};
  const r = simulate(makeBook({dipAt: N - 3, patch}).book, dates[210], LAST);
  const stopped = r.trades.filter(t => t.reason === 'STOP');
  assert.equal(stopped.length, 8);
  assert.ok(stopped.every(t => Math.abs(t.exit_ref - t.stop_ref) < 1e-9));
});

test('ноќен меур под стопот: излез на отворањето, не на стопот', () => {
  const {book, dates} = makeBook({dipAt: N - 3});
  const stop = simulate(book, dates[210], LAST).live.get('DIA').stop;
  const open = stop - 1;
  const patch = {[N - 1]: {d: LAST, open, high: open + 0.25, low: open - 0.25, close: open, factor: 1}};
  const r = simulate(makeBook({dipAt: N - 3, patch}).book, dates[210], LAST);
  const dia = r.trades.find(t => t.symbol === 'DIA');
  assert.equal(dia.reason, 'STOP');
  assert.ok(Math.abs(dia.exit_ref - open) < 1e-9);
  assert.ok(dia.exit_ref < dia.stop_ref);
});

test('време: излез по 10 сесии, на отворањето на следната', () => {
  const {book, dates} = makeBook({dipAt: N - 30});
  const r = simulate(book, dates[210], LAST);
  const dia = r.trades.find(t => t.symbol === 'DIA');
  assert.equal(dia.reason, 'TIME');
  assert.equal(dia.bars, 10);
  assert.equal(dia.exit, dates[N - 30 + 1 + 10]);
});

test('нема иднина: промена по последниот ден не менува претходната пресметка', () => {
  const {book, dates} = makeBook({dipAt: N - 2});
  const end = dates[N - 3];
  const a = simulate(book, dates[210], end);
  const shifted = makeBook({dipAt: N - 2, patch: {[N - 1]: {open: 50, high: 50.25, low: 49.75, close: 50}}}).book;
  const b = simulate(shifted, dates[210], end);
  assert.deepEqual(a.finalPlan, b.finalPlan);
  assert.deepEqual(a.events, b.events);
  assert.deepEqual(a.curve, b.curve);
});

test('без сигнал: нема порака', () => {
  const {book, dates} = makeBook();
  assert.equal(makeDigest(book, dates[210], LAST, null), '');
});

test('дигест: префикс, македонски текст, отворени позиции и исклучување на реални налози', () => {
  const {book, dates} = makeBook({dipAt: N - 2});
  const body = makeDigest(book, dates[210], LAST, dates[N - 2]);
  assert.ok(body.startsWith(`${TAG} ${LAST} • NY`));
  assert.match(body, /Денес во симулацијата/);
  assert.match(body, /Отворени позиции и стопови • /);
  assert.match(body, /Нема реални налози\.$/);
});

test('валидација: недостасува инструмент, дупликат, несовпаѓање календар, лоша цена', () => {
  const {book} = makeBook();
  const missing = {...book}; delete missing.DIA;
  assert.throws(() => validate(missing), /unexpected universe/);
  const dup = makeBook().book; dup.QQQ = [...dup.QQQ.slice(0, 100), dup.QQQ[99], ...dup.QQQ.slice(100)];
  assert.throws(() => validate(dup), /duplicates or disorder/);
  const gap = makeBook().book; gap.IWM = gap.IWM.filter((_, i) => i !== 120);
  assert.throws(() => validate(gap), /calendars differ/);
  const bad = makeBook({patch: {50: {open: 10, high: 9, low: 9, close: 10}}}).book;
  assert.throws(() => validate(bad), /invalid prices/);
  assert.throws(() => validate(makeBook().book.SPY ? {...makeBook().book, SPY: makeBook().book.SPY.slice(0, 100)} : {}), /insufficient|calendars/);
});

test('распоред: пред 17:15, викенд и пред почеток не се обработува', () => {
  assert.equal(isEligible(new Date('2026-12-23T21:50:00Z')), false);   // 16:50
  assert.equal(isEligible(new Date(ET)), true);                        // 17:20
  assert.equal(isEligible(new Date('2026-12-26T23:00:00Z')), false);   // сабота
});

test('преглед: пораката се прави, но не се испраќа', async () => {
  const {book} = makeBook({dipAt: N - 1});
  const state = fresh();
  const out = await runOnce({now: new Date(ET), state, dest: 'preview', live: false,
    load: async () => book, post: noPost, save: () => {}});
  assert.equal(out.outcome, 'preview');
  assert.match(out.body, /ВЛЕЗ на следно отворање/);
  assert.equal(state.destinations.preview.days[LAST].status, 'PREVIEW');
});

test('испраќање: еднаш, по рестарт не се повторува', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'etfpb-'));
  const path = join(dir, 'state.json');
  try {
    const {book} = makeBook({dipAt: N - 1});
    let calls = 0;
    const post = async () => { calls++; return 555; };
    const s1 = fresh();
    const first = await runOnce({now: new Date(ET), state: s1, dest: 'tg-x', live: true,
      load: async () => book, post, save: () => saveState(path, s1)});
    assert.equal(first.outcome, 'sent');
    assert.equal(first.ref, '555');
    const s2 = loadState(path);
    const second = await runOnce({now: new Date(ET), state: s2, dest: 'tg-x', live: true,
      load: async () => book, post, save: () => saveState(path, s2)});
    assert.equal(second.outcome, 'done');
    assert.equal(calls, 1);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('непотврдено испраќање: REVIEW, без автоматско повторување', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'etfpb-'));
  const path = join(dir, 'state.json');
  try {
    const {book} = makeBook({dipAt: N - 1});
    let calls = 0;
    const failing = async () => { calls++; throw new Error('timeout'); };
    const s1 = fresh();
    await assert.rejects(runOnce({now: new Date(ET), state: s1, dest: 'tg-x', live: true,
      load: async () => book, post: failing, save: () => saveState(path, s1)}), DeliveryFailure);
    assert.equal(loadState(path).destinations['tg-x'].days[LAST].status, 'REVIEW');
    const s2 = loadState(path);
    await assert.rejects(runOnce({now: new Date(ET), state: s2, dest: 'tg-x', live: true,
      load: async () => book, post: failing, save: () => saveState(path, s2)}), DeliveryFailure);
    assert.equal(calls, 1);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('застарени податоци: нема состојба и нема порака', async () => {
  const state = fresh();
  const out = await runOnce({now: new Date(ET), state, dest: 'preview', live: false,
    load: async () => null, post: noPost, save: () => { throw new Error('не смее да се зачувува'); }});
  assert.equal(out.outcome, 'nodata');
  assert.deepEqual(state.destinations, {});
});

test('нема сигнал: QUIET, без порака', async () => {
  const {book} = makeBook();
  const state = fresh();
  const out = await runOnce({now: new Date(ET), state, dest: 'preview', live: false,
    load: async () => book, post: noPost, save: () => {}});
  assert.equal(out.outcome, 'quiet');
  assert.equal(state.destinations.preview.days[LAST].status, 'QUIET');
});

test('пропуштени сесии: се наведуваат, но не се испраќаат стари сигнали', async () => {
  const {book} = makeBook();
  const state = fresh();
  state.destinations.preview = {start: '2026-12-18', days: {'2026-12-18': {status: 'QUIET', key: 'k'}}};
  const out = await runOnce({now: new Date(ET), state, dest: 'preview', live: false,
    load: async () => book, post: noPost, save: () => {}});
  assert.equal(out.outcome, 'preview');
  assert.match(out.body, /Пропуштени сесии: 2\./);
});

test('Telegram: еден обид, без тајни во грешка', async () => {
  let calls = 0;
  const failing = async () => { calls++; throw new TypeError('socket hang up'); };
  await assert.rejects(telegramPostOnce('порака', 'T:K', '@kanal', {fetchImpl: failing}),
    err => err instanceof DeliveryFailure && !/T:K/.test(err.message));
  assert.equal(calls, 1);
  const ok = async () => ({ok: true, status: 200, json: async () => ({ok: true, result: {message_id: 17}})});
  assert.equal(await telegramPostOnce('порака', 'T:K', '@kanal', {fetchImpl: ok}), 17);
});
