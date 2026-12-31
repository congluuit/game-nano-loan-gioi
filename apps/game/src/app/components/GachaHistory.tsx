// Lịch sử chiêu mộ: tối đa 100 lượt gần nhất từ state.gacha.history, mới nhất trên cùng, lọc theo
// banner, màu theo bậc, đánh dấu MỚI và số mảnh trùng.
import { useMemo, useState } from 'react';
import type { GachaRecord } from '@nxt/core';
import { bannerById, content, gacha } from '@nxt/data';
import { Button, Modal, Panel, uiSfx } from './kit';
import { Portrait } from './Portrait';
import './summon.css';
import { FitText } from './FitText';

const time = (at: number) => {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function GachaHistory({ records, onClose }: { records: GachaRecord[]; onClose: () => void }) {
  const [filter, setFilter] = useState<string>('all');
  const rows = useMemo(() => records.slice(-gacha.historyMax).reverse(), [records]);
  const shown = filter === 'all' ? rows : rows.filter(r => r.banner === filter);
  const ids = useMemo(() => gacha.banners.map(b => b.id).filter(id => rows.some(r => r.banner === id)), [rows]);

  return (
    <Modal onClose={onClose} testId="gacha-history">
      <Panel title="Lịch sử chiêu mộ" className="px-0 pb-3">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-2">
          {['all', ...ids].map(id => {
            const on = id === filter;
            return (
              <button key={id} data-sfx="none" data-testid={`gh-filter-${id}`} onClick={() => { uiSfx(); setFilter(id); }}
                className={`shrink-0 rounded-full border-2 px-2.5 py-0.5 text-[12px] font-extrabold ${on ? 'border-gold bg-gold text-inkbrown' : 'border-line bg-ink/60 text-cream'}`}>
                {id === 'all' ? 'Tất cả' : (bannerById[id]?.name ?? id).replace(/^Chiêu Mộ /, '')}
              </button>
            );
          })}
        </div>
        <div className="no-scrollbar max-h-[56vh] overflow-y-auto border-y-2 border-line" data-testid="gh-list">
          {shown.length === 0 && (
            <div className="px-3 py-6 text-center text-[13px] font-bold text-muted">Chưa quay lượt nào. Thiên Thư còn nguyên tem.</div>
          )}
          {shown.map((r, i) => {
            const h = content.heroes[r.heroId];
            return (
              <div key={`${r.at}-${i}`} className={`gh-row is-${r.rarity}`} data-testid="gh-row">
                <Portrait heroId={r.heroId} className="w-9 shrink-0 rounded-lg border-2" />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center gap-1.5">
                    <b className={`font-display text-[13px] rar-${r.rarity}`}>{r.rarity}</b>
                    <FitText className="text-[13px] font-extrabold">{h?.name ?? r.heroId}</FitText>
                    {r.isNew && <span className="gh-new">MỚI</span>}
                  </div>
                  <FitText as="div" className="text-[10px] text-muted">{bannerById[r.banner]?.name ?? r.banner}</FitText>
                </div>
                <div className="shrink-0 text-right leading-tight">
                  {r.shards > 0 && <div className="num text-[11px] font-extrabold text-win">+{r.shards} mảnh</div>}
                  <div className="num text-[10px] text-muted">{time(r.at)}</div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between px-3 pt-2">
          <span className="text-[11px] text-muted">{gacha.historyMax} lượt gần nhất, mới nhất trên cùng</span>
          <Button tone="dark" size="sm" sfx="back" onClick={onClose}>Đóng</Button>
        </div>
      </Panel>
    </Modal>
  );
}
