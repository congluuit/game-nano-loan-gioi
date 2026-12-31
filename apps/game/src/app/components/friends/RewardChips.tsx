import type { CSSProperties } from 'react';
import { profileData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { selState, useGame } from '../../store';
import { ItemIcon } from '../ItemIcon';
import { short } from '../kit';
import { Portrait } from '../Portrait';
import '../../screens/profile.css';

/** Hàng thưởng gọn: icon kèm số lượng; vật phẩm là khung chân dung thì vẽ luôn khung đó quanh ảnh người chơi. */
export function RewardChips({ reward, size = 26, className = '' }: { reward: Reward; size?: number; className?: string }) {
  const face = useGame(selState).profile.avatar || 'tao_thao';
  return (
    <span className={`rw-chips ${className}`}>
      {reward.map(r => {
        const frame = profileData.frames.find(f => f.unlock.item === r.item);
        return (
          <span key={r.item} className="rw-chip">
            {frame ? (
              <span className={`pf-frame pf-frame-${frame.id}`} role="img" aria-label={frame.name}
                style={{ display: 'block', width: size + 8, height: size + 8, margin: 5, '--pf-pad': `${Math.round(size * 0.1)}px` } as CSSProperties}>
                <Portrait heroId={face} className="pf-frame-face w-full" />
              </span>
            ) : <ItemIcon item={r.item} qty={r.qty} size={size} />}
            {r.qty > 1 && <b className="num">{short(r.qty)}</b>}
          </span>
        );
      })}
    </span>
  );
}
