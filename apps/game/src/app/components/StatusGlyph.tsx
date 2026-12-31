// Một hình trong sheet icon trạng thái (battle/statusSheet.ts) làm ảnh nền CSS: cùng hình với icon trên đầu tướng trong trận.
// arrow: mũi tên nhỏ ở góc dưới phải (tăng, giảm chỉ số), như icon chỉ số trên đầu tướng.
import type { CSSProperties } from 'react';
import { assetUrl } from '../../assets/url';
import { sheetCell, STATUS_SHEET, STATUS_SHEET_COLS, SHEET_IDS } from '../../battle/statusSheet';
import type { SheetId } from '../../battle/statusSheet';
import type { Glyph } from './battleStatsMetrics';

const ROWS = Math.ceil(SHEET_IDS.length / STATUS_SHEET_COLS);

function cellStyle(id: SheetId, size: number): CSSProperties {
  const { col, row } = sheetCell(id);
  return {
    width: size,
    height: size,
    backgroundImage: `url(${assetUrl(`/${STATUS_SHEET}`)})`,
    backgroundSize: `${STATUS_SHEET_COLS * 100}% ${ROWS * 100}%`,
    backgroundPosition: `${(col / (STATUS_SHEET_COLS - 1)) * 100}% ${(row / (ROWS - 1)) * 100}%`
  };
}

export function StatusGlyph({ id, size = 16, arrow, className = '', title }: {
  id: SheetId; size?: number; arrow?: 'up' | 'down'; className?: string; title?: string;
}) {
  const label = title ? { title, 'aria-label': title, role: 'img' } : {};
  if (!arrow) return <i className={`st-glyph ${className}`} style={cellStyle(id, size)} {...label} />;
  const a = Math.round(size * 0.55);
  return (
    <i className={`st-glyph is-pair ${className}`} style={{ width: size, height: size }} {...label}>
      <i className="st-glyph" style={cellStyle(id, Math.round(size * 0.86))} />
      <i className="st-glyph st-glyph-arrow" style={cellStyle(arrow === 'up' ? 'arrow_up' : 'arrow_down', a)} />
    </i>
  );
}

/** Icon của một số liệu bảng chỉ số trận: hình sheet (kèm mũi tên) hoặc chấm màu. */
export function GlyphIcon({ g, size = 16 }: { g: Glyph; size?: number }) {
  if ('dot' in g) return <i className={`bst-dot ${g.dot}`} />;
  return <StatusGlyph id={g.id} arrow={g.arrow} size={size} />;
}
