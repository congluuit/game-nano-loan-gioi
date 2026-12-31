// Nối Giải Cân Não vào màn trận chung (featureBattle.ts) và nhớ trận vừa đánh để màn tổng kết mở lại trong Rạp, lưu clip.
import { battleInputFor, defaultContent, duelFightKey } from '@nxt/core';
import type { BattleSession, DuelRun } from '@nxt/core';
import { duelText } from '@nxt/data';
import { t } from '../../../i18n';
import { registerFeatureBattle, startFeatureBattle, startLocalBattle } from '../featureBattle';
import { useGame } from '../../store';
import { DUEL_STAGE } from './art';

const REPLAY = 'xem-lai';
let foeName = '';
let last: { session: BattleSession; foe: string } | null = null;

const lineOf = (list: readonly string[], seed: number) => list[seed % list.length]!;

registerFeatureBattle('duel', {
  title: t('duel.name'),
  back: 'duel',
  backLabel: t('duel.back_run'),
  bg: DUEL_STAGE,
  foeName: () => foeName || t('duel.foe'),
  autoOnly: true,
  loaned: true,
  canSkip: true,
  quote: (win, m) => (m['replay'] === true || !win ? undefined : lineOf(duelText.win, last?.session.seed ?? 0)),
  loseQuote: duelText.lose[0],
  local: s => ('key' in s.spec && s.spec.key === REPLAY ? { replay: true } : undefined),
  onSettled: s => { last = { session: s, foe: foeName }; }
});

export function startDuelFight(run: DuelRun): void {
  foeName = run.foe?.name ?? '';
  startFeatureBattle({ mode: 'duel', key: duelFightKey(run) });
}

export const canReplayLast = () => last !== null;

/** Chiếu lại trận cuối ở máy: không mở phiên, không tính kết quả. */
export function replayLastFight(): void {
  if (!last) return;
  foeName = last.foe;
  startLocalBattle({ mode: 'duel', key: REPLAY }, battleInputFor(useGame.getState().state, last.session, defaultContent()), last.session.snap);
}
