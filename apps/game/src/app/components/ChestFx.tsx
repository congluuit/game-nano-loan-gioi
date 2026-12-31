// Rương dùng chung cho rương treo máy (IdleChest) và rương chương (ChapterMap)
// phase: 'idle' đứng yên đóng; 'wait' có thưởng chờ, nhún và cứ 6 giây rung một đợt tăng dần (biên độ nhân amp); 'open' vừa nhận:
// rương nén rồi bật, nắp hất lên ngả ra sau, xu bung khỏi miệng rương; 'empty' đã nhận, mở nắp nằm yên. Đổi từ 'open' về
// 'idle' hoặc 'wait' thì nắp sập lại (transition). Ảnh ba mảnh ở public/ui/chest/ (closed, body, lid;).
// Kiểu ở chest-fx.css; đứng yên khi still, html.motion-off hoặc prefers-reduced-motion. Bên gọi tự lo bay xu về viên vàng
// (reward-fly.ts) vì nó biết lượng thưởng.
import type { CSSProperties } from 'react';
import { assetUrl } from '../../assets/url';
import './chest-fx.css';

export type ChestPhase = 'idle' | 'wait' | 'open' | 'empty';

export const CHEST_ART = {
  closed: assetUrl('/ui/chest/closed.webp'),
  body: assetUrl('/ui/chest/body.webp'),
  lid: assetUrl('/ui/chest/lid.webp')
};

export interface ChestFxProps {
  phase: ChestPhase;
  /** Biên độ rung khi chờ, 0,6 đến 1,4. */
  amp?: number;
  still?: boolean;
  className?: string;
  style?: CSSProperties;
  testId?: string;
}

export function ChestFx({ phase, amp = 1, still = false, className = '', style, testId }: ChestFxProps) {
  return (
    <span className={`chest-fx is-${phase} ${still ? 'is-still' : ''} ${className}`} data-testid={testId} data-phase={phase}
      style={{ ['--amp' as string]: amp.toFixed(2), ...style }} aria-hidden>
      <span className="chest-fx-box">
        <img className="chest-fx-body" src={CHEST_ART.body} alt="" draggable={false} />
        <img className="chest-fx-closed" src={CHEST_ART.closed} alt="" draggable={false} />
        <img className="chest-fx-lid" src={CHEST_ART.lid} alt="" draggable={false} />
      </span>
      {phase === 'open' && !still && <span className="chest-fx-coins"><i /><i /><i /><i /><i /><i /></span>}
    </span>
  );
}
