// Bảng chi tiết hiệu ứng của một tướng (chạm vào hàng trong bảng chỉ số trận): ba phần Cho đồng đội, Lên đối thủ, Nhận vào, mỗi
// dòng một icon, tên hiệu ứng và số đầy đủ (lần, tổng phần trăm, mạnh nhất, giây). Chỉ dòng có số. Chạm nền hay nút Đóng để đóng.
// data-testid: stats-detail, stats-detail-close, stats-detail-line (data-label).
import type { CSSProperties } from 'react';
import type { UnitStat } from '../../battle/stats';
import { detailOf } from './battleStatsMetrics';
import { GlyphIcon } from './StatusGlyph';
import { Button } from './kit';
import { Portrait } from './Portrait';

export function BattleStatsDetail({ r, rc, onClose }: { r: UnitStat; rc: string; onClose: () => void }) {
  const parts = detailOf(r);
  return (
    <div className="bst-detail-bg" onClick={e => { e.stopPropagation(); onClose(); }}>
      <div className="bst-detail" data-testid="stats-detail" onClick={e => e.stopPropagation()}>
        <header className="bst-detail-head">
          <div className="bst-face" style={{ '--rc': rc } as CSSProperties}>
            <Portrait heroId={r.heroId} flip={r.side === 1} className="bst-face-img" />
            <span className="bst-face-lv sticker-sm num">{r.level}</span>
          </div>
          <div className="bst-detail-name">
            {r.name}
            {r.count > 1 && <span className="bst-tag">x{r.count}</span>}
            {r.dead && <span className="bst-tag is-dead">Đã gục</span>}
          </div>
        </header>
        <div className="bst-detail-body no-scrollbar">
          {parts.map(p => (
            <section key={p.title} className="bst-detail-part">
              <h3 className="bst-detail-title">{p.title}</h3>
              {p.lines.length === 0 && <div className="bst-detail-none">Không có</div>}
              {p.lines.map(l => (
                <div key={l.label} className="bst-detail-line" data-testid="stats-detail-line" data-label={l.label}>
                  <span className="bst-detail-ic">{l.glyph && <GlyphIcon g={l.glyph} size={18} />}</span>
                  <span className="bst-detail-label">{l.label}</span>
                  <span className="bst-detail-value num">{l.value}</span>
                </div>
              ))}
            </section>
          ))}
        </div>
        <Button tone="ngoc" onClick={onClose} data-testid="stats-detail-close">Đóng</Button>
      </div>
    </div>
  );
}
