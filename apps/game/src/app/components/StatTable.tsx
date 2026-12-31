// Bảng chỉ số của tướng: Máu, Công, Thủ, Tốc, Chí mạng, Né, Hồi nộ.
// Có `next` thì mỗi dòng thêm chip "+x" (chênh lệch sau khi nâng), đầu cột ghi nextLabel (mặc định "Cấp sau").
// tone đổi màu chip: next ngọc (cấp kế), max kim nhũ (xem trước Lên max), break son (sau đột phá).
// bump đổi thì số và chip bật nhẹ (vừa lên cấp). Vẽ trên nền giấy: ô lõm paper-well, chữ mực.
// Layout "ink" viết thẳng lên nền tranh tối, hai cột, nhãn xám, số ngà Baloo 600
// 13px, phần cộng thêm chữ ngọc (xem trước Lên max kim nhũ, sau đột phá son), không khung, không viền chữ.
import type { Stats, StatKey } from '@nxt/sim';
import { STAT_NAMES } from '@nxt/data';
import { fmt } from './kit';
import './hero-upgrade.css';

const ORDER: StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];
const PCT: ReadonlySet<StatKey> = new Set(['crit', 'dodge']);
/** Số thập phân kiểu Việt: dấu phẩy. */
const dec = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');

const show = (k: StatKey, v: number) =>
  PCT.has(k) ? `${dec(v * 100, 1)}%` : k === 'rageGain' ? dec(v, 2) : k === 'spd' ? (Math.round(v * 10) / 10).toLocaleString('vi-VN') : fmt(v);

/** Chênh lệch đủ lớn để hiện (tránh +0 do làm tròn). */
const shown = (k: StatKey, d: number) => (PCT.has(k) ? d >= 0.0005 : k === 'rageGain' || k === 'spd' ? d >= 0.005 : d >= 0.5);

export function StatTable({ stats, next, nextLabel = 'Cấp sau', tone = 'next', bump = 0, className = '', layout = 'paper' }: {
  stats: Stats; next?: Stats; nextLabel?: string; tone?: 'next' | 'max' | 'break'; bump?: number; className?: string; layout?: 'paper' | 'ink';
}) {
  if (layout === 'ink') {
    return (
      <div className={`st-ink ${className}`} data-testid="hd-stats">
        {next && <div className={`st-ink-head is-${tone}`}>{nextLabel}</div>}
        {ORDER.map(k => {
          const delta = next ? next[k] - stats[k] : 0;
          return (
            <div key={k} className="st-ink-row">
              <span className="st-ink-k">{STAT_NAMES[k]}</span>
              <span className="st-ink-v num"><span key={bump} className={bump ? 'hu-pop' : undefined}>{show(k, stats[k])}</span></span>
              {next && shown(k, delta) && <span key={`${bump}-${tone}`} className={`st-ink-up num is-${tone} ${bump ? 'hu-pop' : ''}`}>+{show(k, delta)}</span>}
            </div>
          );
        })}
      </div>
    );
  }
  const chip = tone === 'next' ? 'hu-up' : `hu-up is-${tone}`;
  return (
    <div className={`paper-well px-2.5 py-1.5 text-[13px] ${className}`} data-testid="hd-stats">
      {next && (
        <div className="flex items-baseline gap-2 border-b-2 border-inkmuted/40 pb-0.5 text-[10px] font-extrabold uppercase tracking-widest text-inkmuted">
          <span className="flex-1">Chỉ số</span>
          <span className={`min-w-[78px] text-right ${tone === 'max' ? 'text-gold-deep' : tone === 'break' ? 'text-son-deep' : 'text-ngoc-deep'}`}>{nextLabel}</span>
        </div>
      )}
      {ORDER.map(k => {
        const delta = next ? next[k] - stats[k] : 0;
        return (
          <div key={k} className="flex items-center gap-2 border-b border-inkmuted/25 py-[3px] last:border-b-0">
            <span className="w-[72px] shrink-0 font-bold text-inkmuted">{STAT_NAMES[k]}</span>
            <span className="num flex-1 text-right font-extrabold">
              <span key={bump} className={bump ? 'hu-pop' : undefined}>{show(k, stats[k])}</span>
            </span>
            {next && (
              <span className="flex min-w-[78px] shrink-0 justify-end">
                {shown(k, delta) && <span key={`${bump}-${tone}`} className={`num ${chip} ${bump ? 'hu-pop' : ''}`}>+{show(k, delta)}</span>}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
