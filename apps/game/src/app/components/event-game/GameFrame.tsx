// Khung chung của ba trò chơi sự kiện: tiêu đề, dòng lượt và mua lượt, bảng thưởng, nút chính ở đáy.
import { useState } from 'react';
import type { ReactNode, Ref } from 'react';
import type { EventTurnsView } from '@nxt/core';
import { itemDef } from '@nxt/data';
import type { EventDef, Reward } from '@nxt/data';
import { t } from '../../../i18n';
import { useGame } from '../../store';
import { eventText, ruleLabel, useEventArt } from '../EventCard';
import { RewardIcons } from '../event-extra/shared';
import { CloseButton, KnobButton, StoneButton } from '../GameButtons';
import { ItemIcon } from '../ItemIcon';
import { ScreenShell } from '../ScreenShell';
import { Modal, Toast } from '../ui';
import type { ToastHandle } from '../ui';
import { gameArt } from './art';
import './event-game.css';

export interface PrizeRow { label: string; reward: Reward; done?: boolean }

export function GameFrame({ def, turns, prizes, action, toast, children }: {
  def: EventDef; turns: EventTurnsView; prizes: PrizeRow[]; action: ReactNode; toast: Ref<ToastHandle>; children: ReactNode;
}) {
  const [info, setInfo] = useState(false);
  const { dispatch, openEvents, go } = useGame.getState();
  const [err, setErr] = useState('');
  const { buy } = turns;
  const tall = useEventArt(`${def.art ?? def.holiday}_tall`);
  const bg = gameArt.bg(def.kind) ?? tall;
  const buyTurn = () => {
    const r = dispatch({ kind: 'event_turn_buy', event: def.id });
    setErr(r.ok ? '' : r.error);
  };
  const rules = [...new Set(def.game!.turns.rules.map(r => ruleLabel(r.event, r.filter)))].join(', ');
  return (
    <ScreenShell className="eg-screen" bodyClassName="eg-body px-2 pb-2" title={eventText(def).name} show={buy ? ['vang', 'kimcuong', buy.item] : undefined} testId={`event-game-${def.kind}`}
      onBack={() => openEvents(def.id)} backTestId="event-game-back" action={action}
      right={<KnobButton icon="info" size="sm" className="eg-info" aria-label={t('event_games.ui.rewards')} onClick={() => setInfo(true)} data-testid="event-game-info" />}>
      <div className={`eg-bg is-${def.kind}`} aria-hidden style={bg ? { backgroundImage: `linear-gradient(rgb(14 20 19 / 0.45), rgb(14 20 19 / 0.45)), url("${bg}")` } : undefined} />
      {children}
      {!turns.over && (
        <div className="eg-turns" data-testid="event-game-turns" data-left={turns.left}>
          <span className="eg-turns-text">
            {turns.earned >= turns.daily ? t('event_games.ui.earnFull') : t('event_games.ui.earn', { n: turns.earned, max: turns.daily })}
            {(err || (buy && buy.left > 0)) && <small role="status">{err || t('event_games.ui.buyLeft', { n: buy!.left })}</small>}
          </span>
          {buy && (
            <button type="button" className="eg-buy" disabled={buy.left <= 0} onClick={buyTurn} data-testid="event-game-buy"
              aria-label={`${t('event_games.ui.buy')}: ${buy.qty} ${itemDef(buy.item).name}`}>
              {buy.left > 0 ? <>{t('event_games.ui.buy')}<span className={buy.have < buy.qty ? 'is-short' : ''}><ItemIcon item={buy.item} size={22} detail={false} />{buy.qty}</span></> : t('event_games.ui.buyOut')}
            </button>
          )}
        </div>
      )}
      <Toast ref={toast} />
      {info && (
        <Modal onClose={() => setInfo(false)} testId="event-game-prizes">
          <div className="paper eg-prizes">
            <CloseButton corner onClick={() => setInfo(false)} />
            <h2 className="font-brush">{t('event_games.ui.rewards')}</h2>
            <ul>
              {prizes.map(p => (
                <li key={p.label} className={p.done ? 'is-done' : ''}><span>{p.label}</span><RewardIcons reward={p.reward} size={26} /></li>
              ))}
            </ul>
            <p>{t('event_games.ui.how', { list: rules, n: turns.daily })}</p>
            <StoneButton size="sm" onClick={() => go('quests')}>{t('event_games.ui.goTasks')}</StoneButton>
          </div>
        </Modal>
      )}
    </ScreenShell>
  );
}
