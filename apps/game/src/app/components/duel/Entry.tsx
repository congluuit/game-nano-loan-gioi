// Lối vào Giải Cân Não ở màn Đấu trường, cùng kiểu dải với Giải Đỉnh Cao.
import { defaultContent, duelView, unlockStage } from '@nxt/core';
import { t } from '../../../i18n';
import { gameNow, selState, useGame } from '../../store';
import { smt } from '../summit/text';
import { JadeButton } from '../ui';
import { DuelCoin } from './art';
import '../../screens/summit.css';

export function DuelEntry({ onOpen }: { onOpen: () => void }) {
  const state = useGame(selState);
  const c = defaultContent();
  const v = duelView(state, { now: gameNow(), content: c });
  return (
    <div className={`sm-entry ${v.unlocked ? '' : 'is-locked'}`} data-testid="duel-entry">
      <DuelCoin size={42} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="font-brush text-[17px] text-cream">{t('duel.name')}</div>
        <div className="text-[11px] font-bold text-muted">
          {!v.unlocked ? smt('entry_locked', { stage: unlockStage('duel', c) })
            : v.run ? t('duel.home_lead', { wins: v.run.wins, losses: v.run.losses }) : <>{t('duel.entry')}. {t('duel.tickets', { have: v.tickets, cap: v.cap })}</>}
        </div>
      </div>
      <JadeButton size="sm" disabled={!v.unlocked} onClick={onOpen} data-testid="duel-entry-go">{smt('entry')}</JadeButton>
    </div>
  );
}
