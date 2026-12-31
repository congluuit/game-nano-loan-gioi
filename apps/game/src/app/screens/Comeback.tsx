// Màn Đi Làm Lại, mở từ thẻ ở màn Sự kiện và banner màn Nhà. Từ trên xuống: tranh kèm số ngày vắng; lương nghỉ phép
// (treo máy bù, nhận một lần) và dòng nhân đôi rương treo máy; chuỗi bảy ngày với ba việc hôm nay. Dữ liệu: comebackView của core.
// Lệnh: comeback_claim { part }. data-testid: comeback, cb-idle, cb-boost, cb-day-<n>, cb-task-<id>, cb-claim-day, cb-claim-final, cb-over.
import { useEffect, useRef, useState } from 'react';
import { comebackView, defaultContent } from '@nxt/core';
import { assetUrl } from '../../assets/url';
import { t } from '../../i18n';
import { COMEBACK_ART } from '../components/ComebackCard';
import { useEventArt } from '../components/EventCard';
import { RewardChips } from '../components/friends/RewardChips';
import { ScreenShell } from '../components/ScreenShell';
import { Button, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { countdown } from '../home/SideRail';
import { gameNow, selState, useGame } from '../store';
import { goQuest } from './Quests';
import '../components/friends/referral.css';
import './comeback.css';

const ct = (key: string, vars?: Record<string, string | number>) => t(`comeback.${key}`, vars);

export function Comeback() {
  const state = useGame(selState);
  const { dispatch, showReward } = useGame.getState();
  const art = useEventArt(COMEBACK_ART);
  const toast = useRef<ToastHandle>(null);
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const id = setInterval(() => setNow(gameNow()), 1000); return () => clearInterval(id); }, []);
  const v = comebackView(state, { now, content: defaultContent() });
  const claim = (part: 'idle' | 'day' | 'final') => {
    const r = dispatch({ kind: 'comeback_claim', part });
    if (r.ok) showReward(r.result.reward); else toast.current?.show(r.error);
  };

  return (
    <ScreenShell className="cb-screen" title={ct('title')} testId="comeback" backTo="events" bodyClassName="px-3 pb-4">
      {!v ? <p className="cb-over" data-testid="cb-over">{ct('ended')}</p> : <>
        <div className="cb-hero">
          {art && <img src={art} alt="" draggable={false} />}
          <span className="cb-away font-brush">{ct('away', { n: v.away })}</span>
          <span className="cb-ends">{ct('ends', { time: countdown(v.endsAt - now) })}</span>
        </div>

        <section className="panel cb-pay">
          <div className="cb-leave">
            <img src={assetUrl('/ui/icons/icon_nghi_phep.webp')} alt="" width={56} height={56} draggable={false} />
            <div className="min-w-0 flex-1">
              <h2 className="cb-h">{ct('idle_title')}</h2>
              <p className="cb-p">{v.idle.claimed ? ct('idle_done') : ct('idle_desc', { n: v.idle.hours })}</p>
            </div>
          </div>
          {!v.idle.claimed && (
            <div className="cb-row">
              <RewardChips reward={v.idle.reward} size={30} className="min-w-0 flex-1" />
              <Button tone="gold" size="sm" onClick={() => claim('idle')} data-testid="cb-idle">{ct('idle_claim')}</Button>
            </div>
          )}
          {v.boostUntil !== null && (
            <p className="cb-boost" data-testid="cb-boost"><b>{ct('boost_on', { time: countdown(v.boostUntil - now) })}</b> {ct('boost_note')}</p>
          )}
        </section>

        <section className="paper cb-chain">
          <h2 className="cb-h">{ct('chain_title')}</h2>
          <p className="cb-p">{v.done >= v.days ? ct('chain_done') : ct('chain_desc')}</p>
          <ol className="cb-days">
            {Array.from({ length: v.days }, (_, i) => (
              <li key={i} className={i < v.done ? 'is-done' : i === v.done && !v.todayDone ? 'is-now' : ''} aria-label={ct('day', { n: i + 1 })} data-testid={`cb-day-${i + 1}`}>
                <span className="num">{i + 1}</span>
              </li>
            ))}
          </ol>

          {v.done < v.days && !v.todayDone && (
            <>
              <h3 className="cb-h3">{ct('today')}</h3>
              <ul className="cb-tasks">
                {v.tasks.map(x => (
                  <li key={x.id} className={x.done ? 'is-done' : ''} data-testid={`cb-task-${x.id}`}>
                    <span className="min-w-0 flex-1">{ct(`task.${x.id}`)}</span>
                    <b className="num">{x.have}/{x.target}</b>
                    {!x.done && <Button size="sm" onClick={() => goQuest(x.goto, s => toast.current?.show(s))}>{ct('go')}</Button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {v.done < v.days && v.todayDone && v.dayReady === 0 && <p className="cb-p cb-rest">{ct('today_done')}</p>}

          {(v.done < v.days || v.dayReady > 0) && (
            <div className="cb-prize">
              <span className="cb-prize-name">{ct('daily')}</span>
              <RewardChips reward={v.daily} size={30} className="min-w-0 flex-1" />
              {v.dayReady > 0 && <Button tone="gold" size="sm" onClick={() => claim('day')} data-testid="cb-claim-day">{ct('claim')}</Button>}
            </div>
          )}
          <div className="cb-prize">
            <span className="cb-prize-name">{ct('final')}</span>
            <RewardChips reward={v.final.reward} size={30} className={`min-w-0 flex-1 ${v.final.status === 'claimed' ? 'opacity-50' : ''}`} />
            {v.final.status === 'ready' && <Button tone="gold" size="sm" onClick={() => claim('final')} data-testid="cb-claim-final">{ct('claim')}</Button>}
          </div>
        </section>
      </>}
      <Toast ref={toast} />
    </ScreenShell>
  );
}
