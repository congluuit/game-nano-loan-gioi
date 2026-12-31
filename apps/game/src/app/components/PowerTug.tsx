// Thanh kéo co lực chiến (j): thay dòng "Lực chiến ta X đấu Y" ở Xếp trận và lúc vào ải.
// Một dải mực, hai số ở hai đầu (ta ngọc bên trái, địch son bên phải), nút thắt dây ở giữa dời theo tỉ lệ ta/(ta+địch).
// Ta hơn thì phần ngọc lấn sang; kém hơn 10% trở lên thì phần son lấn sang và có câu nhắc. Đặt tướng lên sân thì thanh chạy
// ngay (transition transform). Không có địch (Giữ Cổng, đội phòng thủ) thì chỉ hiện số ta.
// data-power-tug: PowerToast thấy thanh này thì không hiện dải cho lệnh xếp đội.
import type { CSSProperties } from 'react';
import { powerText } from '@nxt/data';
import { PowerNumber } from './PowerNumber';
import './power.css';

/** Kém hơn từ chừng này trở lên thì nhắc. */
const BEHIND = 0.9;

export function PowerTug({ ours, theirs, note, className = '', testId = 'power-tug' }: {
  ours: number; theirs: number; note?: string; className?: string; testId?: string;
}) {
  if (theirs <= 0) {
    return (
      <div className={`pw-tug is-solo ${className}`} data-power-tug="" data-testid={testId}>
        <span className="pw-tug-side">Ta</span>
        <PowerNumber value={ours} size="md" testId={`${testId}-ours`} />
        {note && <span className="pw-tug-solo-note">{note}</span>}
      </div>
    );
  }
  const share = ours + theirs > 0 ? ours / (ours + theirs) : 0.5;
  // Nút thắt đi trong 8% tới 92% cho hai đầu luôn còn chỗ.
  const at = 0.08 + Math.max(0, Math.min(1, share)) * 0.84;
  const behind = ours < theirs * BEHIND;
  const ahead = ours >= theirs;
  const lines = behind ? powerText.tugBehind : ahead ? powerText.tugAhead : null;
  const say = lines ? lines[Math.floor(theirs) % lines.length] : powerText.tugEven;
  return (
    <div className={`pw-tug ${behind ? 'is-behind' : ahead ? 'is-ahead' : 'is-even'} ${className}`} data-power-tug="" data-testid={testId}
      style={{ '--tug': at } as CSSProperties}>
      <div className="pw-tug-ends">
        <span className="pw-tug-end">
          <span className="pw-tug-side">Ta</span>
          <PowerNumber value={ours} size="md" testId={`${testId}-ours`} />
        </span>
        <span className="pw-tug-end is-foe">
          <PowerNumber value={theirs} size="md" glyph="sword" target={false} className="is-foe" testId={`${testId}-theirs`} />
          <span className="pw-tug-side">Địch</span>
        </span>
      </div>
      <div className="pw-tug-rope" role="img" aria-label={`Ta ${Math.round(share * 100)} phần trăm`}>
        <span className="pw-tug-ours" />
        <span className="pw-tug-knot" />
      </div>
      {(behind || note) && <div className="pw-tug-note" data-testid={`${testId}-note`}>{note ?? say}</div>}
    </div>
  );
}
