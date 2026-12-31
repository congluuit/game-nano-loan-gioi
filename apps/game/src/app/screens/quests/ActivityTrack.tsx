// Thanh Hoạt Động với rương ở đúng mốc (màn Nhiệm vụ, tab Ngày và Tuần). Rương sẵn sàng nảy nhẹ và tỏa sáng, bấm là nhận;
// rương chưa đủ điểm hay đã nhận thì bấm để xem thưởng. Đã nhận thì nắp mở và mờ đi.
import type { MilestoneView } from '@nxt/core';
import { Bar, fmt, uiSfx } from '../../components/ui';
import { assetUrl } from '../../../assets/url';

export const CHEST_CLOSED = assetUrl('/ui/quests/chest_closed.webp');
export const CHEST_OPEN = assetUrl('/ui/quests/chest_open.webp');

export function ActivityTrack({ points, max, milestones, weekly, onClaim, onPeek, testId }: {
  points: number;
  max: number;
  milestones: MilestoneView[];
  weekly?: boolean;
  onClaim: (index: number) => void;
  onPeek: (index: number) => void;
  testId?: string;
}) {
  return (
    <div className={`qst-track ${weekly ? 'is-weekly' : ''}`} data-testid={testId}>
      <div className="qst-track-bar">
        <Bar value={points / max} kind={weekly ? 'rage' : 'gold'} className="h-3.5" />
      </div>
      {milestones.map(m => {
        const state = m.claimed ? 'is-claimed' : m.ready ? 'is-ready' : 'is-locked';
        return (
          <button
            key={m.index}
            data-sfx="none"
            data-testid={`${testId}-chest-${m.index}`}
            className={`qst-chest ${state}`}
            style={{ left: `${(m.at / max) * 100}%` }}
            onClick={() => {
              if (m.ready) onClaim(m.index);
              else { uiSfx(); onPeek(m.index); }
            }}
          >
            <span className="qst-chest-glow" />
            <img src={m.claimed ? CHEST_OPEN : CHEST_CLOSED} alt="" draggable={false} className="qst-chest-img" />
            <span className="qst-chest-at num">{fmt(m.at)}</span>
          </button>
        );
      })}
    </div>
  );
}
