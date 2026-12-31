// Thẻ Đi Làm Lại ở màn Sự kiện: chỉ hiện khi đang có đợt, bấm mở màn Comeback. Khung thẻ dùng lại event-card.css.
// data-testid: event-comeback.
import { comebackView, defaultContent } from '@nxt/core';
import { t } from '../../i18n';
import { countdown } from '../home/SideRail';
import { selState, useGame } from '../store';
import { useEventArt } from './EventCard';
import { RedDot } from './RedDot';
import './event-card.css';

/** Khóa trong public/ui/events/manifest.json. */
export const COMEBACK_ART = 'di_lam_lai';

export function ComebackCard({ now }: { now: number }) {
  const state = useGame(selState);
  const art = useEventArt(COMEBACK_ART);
  const v = comebackView(state, { now, content: defaultContent() });
  if (!v) return null;
  return (
    <div className="panel evc evc-k-login mt-2">
      <button type="button" className="evc-head" onClick={() => useGame.getState().go('comeback')} data-testid="event-comeback">
        <span className={`evc-banner ${art ? 'has-art' : ''}`}>
          {art && <img src={art} alt="" draggable={false} className="evc-art" />}
          <span className="evc-name title-brush">{t('comeback.title')}</span>
          <span className="evc-time">{t('comeback.ends', { time: countdown(v.endsAt - now) })}</span>
          <RedDot on={v.claimable > 0} className="right-1.5 top-1.5" />
        </span>
        <span className="evc-sub">
          <span className="min-w-0 flex-1">{t('comeback.card_desc')}</span>
          <b>{t('comeback.card_go')}</b>
        </span>
      </button>
    </div>
  );
}
