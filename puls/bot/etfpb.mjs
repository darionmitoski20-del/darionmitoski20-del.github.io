// Пулс · ETF Pullback D1 (ETF-PB-v1): дневна хартиена симулација.
// Исклучено по основно: GitHub променлива ETF_PB_ENABLED мора да е true.
// Без ETF_PB_SEND=true работи само во преглед (нема испраќање во Telegram). Не праќа налози.
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {fetchEtfBook} from './etfpb/data.mjs';
import {DeliveryFailure, loadState, runOnce, saveState, telegramPostOnce} from './etfpb/run.mjs';

const STATE = fileURLToPath(new URL('./etfpb-state.json', import.meta.url));
const {TELEGRAM_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, ETF_PB_SEND: SEND, TEST} = process.env;

if (TEST === 'true') {
  console.log('ETF-PB: пробна акција, нема обработка.');
  process.exit(0);
}

try {
  const live = SEND === 'true';
  if (live && (!TOKEN || !CHAT)) throw new Error('Недостасуваат TELEGRAM_TOKEN или TELEGRAM_CHAT_ID.');
  const state = loadState(STATE);
  const dest = live ? 'tg-' + createHash('sha256').update(CHAT).digest('hex').slice(0, 16) : 'preview';
  const out = await runOnce({
    now: new Date(), state, dest, live,
    load: fetchEtfBook,
    post: text => telegramPostOnce(text, TOKEN, CHAT),
    save: () => saveState(STATE, state),
    log: m => console.log(m),
  });
  console.log(`ETF-PB: ${out.outcome}${out.ref ? ` (потврдена порака ${out.ref})` : ''}`);
} catch (err) {
  console.error(err instanceof DeliveryFailure ? err.message : `ETF-PB: прекин (${err.name}): ${err.message}`);
  process.exitCode = 1;
}
