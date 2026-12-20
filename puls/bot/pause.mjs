// Пулс · пауза по пад: ако затворените сигнали во последните 7 дена се на −6R или полошо,
// нема нови сигнали 3 дена. Отворените сигнали продолжуваат да се следат.
export const PAUSE_R = -6, PAUSE_DAYS = 3, WINDOW_DAYS = 7;
const net = h => (h.rNet ?? h.r);
// збир на R за затворените во последните 7 дена (по можност само по последното враќање од пауза)
export function weekSum(history, now, since = 0) {
  const from = Math.max(now - WINDOW_DAYS * 864e5, since);
  return history.filter(h => h.closedAt > from).reduce((s, h) => s + net(h), 0);
}
// враќа {action: 'none'|'pause'|'resume', until?, sum}
export function pauseStep(state, now) {
  if (state.pauseUntil) {
    if (now >= state.pauseUntil) return {action: 'resume', sum: weekSum(state.history, now, now)};
    return {action: 'paused', until: state.pauseUntil, sum: weekSum(state.history, now, state.resumedAt || 0)};
  }
  const sum = weekSum(state.history, now, state.resumedAt || 0);
  return sum <= PAUSE_R ? {action: 'pause', until: now + PAUSE_DAYS * 864e5, sum} : {action: 'none', sum};
}
