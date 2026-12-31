// Bảng chỉ số trận (màn kết quả, nút Chi tiết): phủ kín màn, hai dải đội (phe ta trên, phe địch dưới) có chân dung đại diện, cấp,
// tên, lực chiến và chữ Thắng, Bại bút lông to; dưới mỗi dải là một hàng mỗi tướng: chân dung viền bậc, tên, ba cột số kèm thanh
// tương đối theo giá trị lớn nhất cả trận. MVP mỗi đội có dấu son, tướng đã gục mờ. Quái theo sóng gộp một hàng có số lượng.
// Nhấn chỗ trống để đóng. Số liệu tính ở battle/stats.ts, cột và chip ở battleStatsMetrics.ts.
// Trong trận khó thấy buff, khống chế; muốn biết ai buff máu, khiên bao nhiêu, debuff bao nhiêu:
//   - Ba tab: Sát thương (gây ra, nhận, hồi máu; chip bạo kích, né, thiêu, độc), Hỗ trợ (hồi máu, khiên, tăng cường; chip tăng
//     từng chỉ số theo tổng phần trăm, trạng thái tốt theo số lần), Khống chế (giây khống chế, suy yếu, bị khống chế; chip giây
//     từng loại khống chế, giảm từng chỉ số, chậm, ghi tên).
//   - Chạm tên cột hoặc một mục ở dòng "Xếp theo" (chỉ có mục xuất hiện trong trận) để xếp tướng theo số đó, cao nhất lên đầu và số
//     của người đứng đầu tô kim nhũ; chip đang xếp được làm nổi trên mọi hàng.
//   - Chạm một hàng mở bảng chi tiết của tướng đó (BattleStatsDetail.tsx).
// data-testid: battle-stats, stats-team-<0|1>, stats-row-<uid> (data-dealt, data-taken, data-healed, data-mvp, data-dead, data-cc,
// data-cc-taken, data-shielded), stats-tab-<dmg|sup|cc>, stats-sort-<id> (data-on), stats-chip-<id>, stats-close, stats-replay.
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { content } from '@nxt/data';
import type { BattleStats as Stats, UnitStat } from '../../battle/stats';
import { heroTier, rarityVar } from '../rarity';
import { useGame } from '../store';
import { TAB_ORDER, TABS } from './battleStatsMetrics';
import type { Metric, Tab } from './battleStatsMetrics';
import { BattleStatsDetail } from './BattleStatsDetail';
import { Button, Segmented } from './kit';
import { Portrait } from './Portrait';
import { PowerNumber } from './PowerNumber';
import { GlyphIcon } from './StatusGlyph';
import './battle-stats.css';

/** Dải đầu một đội: tên (người chơi, tên ải, boss, đối thủ), chân dung đại diện, cấp, lực chiến. */
export interface TeamBanner {
  name: string;
  /** Tướng làm chân dung đại diện; không có thì lấy boss hoặc MVP của đội. */
  heroId?: string;
  /** Không có thì lấy cấp cao nhất trong đội. */
  level?: number;
  power?: number;
}

/** Kết cục ghi trên dải: thắng, bại, hoặc chữ riêng (Săn Boss hết giờ). */
export type Verdict = 'win' | 'lose' | { text: string };

export interface BattleStatsProps {
  stats: Stats;
  ally: TeamBanner;
  foe: TeamBanner;
  verdict: [Verdict, Verdict];
  replay?: boolean;
  onClose: () => void;
  onReplay?: () => void;
}

export function BattleStats(p: BattleStatsProps) {
  const { stats } = p;
  const [tab, setTab] = useState<Tab>('dmg');
  const [sortBy, setSortBy] = useState<Record<Tab, string>>({ dmg: 'dealt', sup: 'healed', cc: 'cc' });
  const [open, setOpen] = useState<UnitStat | null>(null);
  const t = TABS[tab];
  const all = useMemo(() => [...stats.sides[0], ...stats.sides[1]], [stats]);
  // Chip chỉ hiện loại có trong trận (ai đó có số).
  const chips = useMemo(() => t.chips.filter(m => all.some(r => m.get(r) > 0)), [t, all]);
  const metrics = [...t.cols, ...chips];
  const sort = metrics.find(m => m.id === sortBy[tab]) ?? t.cols[0]!;
  const setSort = (id: string) => setSortBy(s => ({ ...s, [tab]: id }));
  return (
    <div className="bst" data-testid="battle-stats" onClick={p.onClose}>
      <div className="bst-tabs safe-top" onClick={e => e.stopPropagation()}>
        <Segmented value={tab} onChange={setTab} testId={v => `stats-tab-${v}`}
          options={TAB_ORDER.map(k => ({ value: k, label: TABS[k].label }))} />
      </div>
      <div className="bst-scroll no-scrollbar">
        <div className="bst-body">
          {chips.length > 0 && (
            <div className="bst-legend" onClick={e => e.stopPropagation()}>
              <span className="bst-legend-title">Xếp theo</span>
              {chips.map(m => (
                <button key={m.id} type="button" className={`bst-sortchip ${sort.id === m.id ? 'is-on' : ''}`}
                  data-testid={`stats-sort-${m.id}`} data-on={sort.id === m.id} onClick={() => setSort(m.id)}>
                  <GlyphIcon g={m.glyph} size={16} />{m.label}
                </button>
              ))}
            </div>
          )}
          {([0, 1] as const).map(side => (
            <TeamBlock key={side} side={side} rows={stats.sides[side]} stats={stats} all={all} cols={t.cols} chips={chips} sort={sort}
              onSort={setSort} onOpen={setOpen} banner={side === 0 ? p.ally : p.foe} verdict={p.verdict[side]} />
          ))}
          <div className="bst-hint">Chạm một tướng để xem chi tiết</div>
        </div>
      </div>
      <div className="bst-foot safe-bottom" onClick={e => e.stopPropagation()}>
        <div className="bst-hint" onClick={p.onClose}>Nhấn chỗ trống để đóng{p.replay ? '. Bản xem lại' : ''}</div>
        <div className="grid grid-cols-2 gap-2">
          <Button tone="ngoc" onClick={p.onClose} data-testid="stats-close">Đóng</Button>
          {p.onReplay ? <Button onClick={p.onReplay} data-testid="stats-replay">Xem lại</Button> : <span />}
        </div>
      </div>
      {open && <BattleStatsDetail r={open} rc={rcOf(open)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function rcOf(r: UnitStat) {
  const def = content.heroes[r.heroId];
  return rarityVar(def ? heroTier(def, null) : 'R');
}

function TeamBlock({ side, rows, stats, all, cols, chips, sort, onSort, onOpen, banner, verdict }: {
  side: 0 | 1; rows: UnitStat[]; stats: Stats; all: UnitStat[]; cols: Metric[]; chips: Metric[]; sort: Metric;
  onSort: (id: string) => void; onOpen: (r: UnitStat) => void; banner: TeamBanner; verdict: Verdict;
}) {
  const owned = useGame(s => s.state.heroes);
  const face = banner.heroId ?? rows.find(r => r.boss)?.heroId ?? rows.find(r => r.uid === stats.mvp[side])?.heroId ?? rows[0]?.heroId;
  const level = banner.level ?? Math.max(0, ...rows.map(r => r.level));
  const word = verdict === 'win' ? 'Thắng' : verdict === 'lose' ? 'Bại' : verdict.text;
  const tone = verdict === 'win' ? 'is-win' : verdict === 'lose' ? 'is-lose' : 'is-even';
  // Giá trị lớn nhất cả trận (hai phe) của từng cột để vẽ thanh; người cao nhất của số đang xếp được tô.
  const max = (m: Metric) => Math.max(1e-9, ...all.map(m.get));
  const top = Math.max(0, ...all.map(sort.get));
  const sorted = [...rows].sort((a, b) => sort.get(b) - sort.get(a) || b.dealt - a.dealt || a.cell - b.cell);
  return (
    <section className={`bst-team ${side === 0 ? 'is-ally' : 'is-foe'} ${tone}`} data-testid={`stats-team-${side}`}
      onClick={e => e.stopPropagation()}>
      <header className="bst-band">
        <div className="bst-avatar">
          {face && <Portrait heroId={face} flip={side === 1} className="bst-avatar-face" />}
          {level > 0 && <span className="bst-avatar-lv sticker-sm num">{level}</span>}
        </div>
        <div className="bst-band-text">
          <div className="bst-name">{banner.name}</div>
          {banner.power !== undefined && banner.power > 0 && (
            <div className="bst-power" title="Lực chiến">
              {side === 1
                ? <PowerNumber value={banner.power} size="sm" glyph="sword" target={false} className="is-foe" />
                : <PowerNumber value={banner.power} size="sm" target={false} />}
            </div>
          )}
        </div>
        <div className="bst-verdict title-brush brush-xl">{word}</div>
      </header>
      <div className="bst-cols">
        <span />
        {cols.map(c => (
          <button key={c.id} type="button" className={`bst-colhead ${sort.id === c.id ? 'is-on' : ''}`}
            data-testid={`stats-sort-${c.id}`} data-on={sort.id === c.id} onClick={() => onSort(c.id)}>
            <GlyphIcon g={c.glyph} />{c.label}
          </button>
        ))}
      </div>
      <div className="bst-rows">
        {rows.length === 0 && <div className="bst-empty">Không có ai ra sân</div>}
        {sorted.map((r, i) => {
          const def = content.heroes[r.heroId];
          const tier = def ? heroTier(def, side === 0 ? owned[r.heroId] : null) : 'R';
          const mvp = stats.mvp[side] === r.uid;
          const best = top > 0 && sort.get(r) === top;
          const rowChips = chips.filter(m => m.get(r) > 0);
          return (
            <div key={r.uid} role="button" tabIndex={0}
              className={`bst-row animate-rise ${r.dead ? 'is-dead' : ''} ${mvp ? 'is-mvp' : ''}`}
              style={{ animationDelay: `${80 + i * 45}ms` }} onClick={() => onOpen(r)}
              onKeyDown={e => { if (e.key === 'Enter') onOpen(r); }}
              data-testid={`stats-row-${r.uid}`} data-dealt={r.dealt} data-taken={r.taken} data-healed={r.healed} data-mvp={mvp} data-dead={r.dead}
              data-cc={r.cc} data-cc-taken={r.ccTaken} data-shielded={r.shielded}>
              <div className="bst-face" style={{ '--rc': rarityVar(tier) } as CSSProperties}>
                <Portrait heroId={r.heroId} flip={side === 1} className="bst-face-img" />
                <span className="bst-face-lv sticker-sm num">{r.level}</span>
                {r.count > 1 && <span className="bst-count num">x{r.count}</span>}
                {mvp && <span className="bst-mvp title-brush">MVP</span>}
              </div>
              <div className="bst-main">
                <div className="bst-row-name">
                  {r.name}
                  {r.boss && <span className="bst-tag">Boss</span>}
                  {r.dead && <span className="bst-tag is-dead">Đã gục</span>}
                </div>
                <div className="bst-cells">
                  {cols.map(c => {
                    const v = c.get(r);
                    return (
                      <div key={c.id} className={`bst-cell ${sort.id === c.id && best ? 'is-best' : ''}`}>
                        <span className={`bst-num num ${v === 0 ? 'is-zero' : ''}`}>{c.text(v)}</span>
                        <div className={`bar ${c.bar} bst-bar h-[7px]`}>
                          <div className="bar-fill" style={{ '--v': Math.min(1, v / max(c)) } as CSSProperties} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {rowChips.length > 0 && (
                  <div className="bst-chips">
                    {rowChips.map(m => (
                      <span key={m.id} className={`bst-chip num ${sort.id === m.id ? 'is-on' : ''} ${sort.id === m.id && best ? 'is-best' : ''}`}
                        data-testid={`stats-chip-${m.id}`} title={`${m.label} ${m.text(m.get(r))}`}>
                        <GlyphIcon g={m.glyph} size={15} />
                        {m.chip ? m.chip(r) : m.text(m.get(r))}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
