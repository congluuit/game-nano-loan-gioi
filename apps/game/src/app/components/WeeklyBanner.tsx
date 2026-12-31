// Phần riêng của Banner Tuần ở màn Chiêu Mộ. Màn Summon lo dữ liệu (gachaStatus).
// WeeklyCaption: chữ trên ảnh banner (UR nổi bật, phe, SSR tăng tỷ lệ). WeeklyNext: ô "Tuần sau" (và các tuần công bố trước
// trong GachaStatus.weekly.next) để người chơi chọn tích phù chờ hay xả ngay; pity UR nhóm tuan giữ qua tuần.
// Lớp riêng ở weekly-banner.css (tiền tố wkb-). data-testid: weekly-caption, weekly-next, weekly-next-<week>.
// Tướng chưa ra mắt lúc now (isReleased của @nxt/core) không lộ tên hay chân dung: ô Tuần sau ghi "Tướng mới"
// kèm ngày ra mắt, chân dung là ô trống; chữ trên ảnh banner bỏ dòng SSR tăng tỷ lệ. data-testid thêm: weekly-next-soon-<week>.
import { content, weeklyTextOf } from '@nxt/data';
import type { WeeklyBannerWeek } from '@nxt/core';
import { Portrait } from './Portrait';
import { pendingRelease, vnDay } from '../screens/releaseUi';
import { FitText } from './ui';
import './weekly-banner.css';

const DAY_MS = 86_400_000;

/** Còn bao lâu tới mốc at: "3 ngày 4 giờ", dưới 1 ngày "5 giờ 12 phút". */
export function weeklyLeft(at: number, now: number): string {
  const ms = Math.max(0, at - now);
  const d = Math.floor(ms / DAY_MS), h = Math.floor((ms % DAY_MS) / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
}

/** Ngày bắt đầu tuần theo giờ Việt Nam: "23/11". */
function dayLabel(at: number): string {
  const d = new Date(at + 7 * 3_600_000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;
const factionOf = (id: string) => {
  const f = content.heroes[id]?.faction;
  return f ? { id: f, name: content.factions[f]?.name ?? f } : null;
};

/** Chữ trên ảnh Banner Tuần: UR nổi bật kèm phe, SSR tăng tỷ lệ và phần của nó trong số SSR ra. */
export function WeeklyCaption({ ur, ssr: ssr0, ssrShare, now }: { ur: string; ssr: string | undefined; ssrShare: number; now: number }) {
  const f = factionOf(ur);
  const ssr = ssr0 && pendingRelease('hero', ssr0, now) === null ? ssr0 : undefined;
  return (
    <div className="wkb-cap" data-testid="weekly-caption">
      <div className="wkb-cap-ur">
        <span className="wkb-tag">UR</span>
        <b className="rar-UR">{heroName(ur)}</b>
        {f && <span className="wkb-faction" style={{ color: `var(--color-${f.id})` }}>{f.name}</span>}
      </div>
      {ssr && (
        <div className="wkb-cap-ssr">
          SSR tăng tỷ lệ: <b className="rar-SSR">{heroName(ssr)}</b>, chiếm {Math.round(ssrShare * 100)}% số SSR
        </div>
      )}
      {weeklyTextOf(ur) && <div className="wkb-cap-ssr" data-testid="weekly-line">{weeklyTextOf(ur)}</div>}
    </div>
  );
}

/** Ô "Tuần sau": mỗi tuần công bố trước một thẻ chân dung UR, phe, SSR tăng tỷ lệ, mở sau bao lâu. */
export function WeeklyNext({ weeks, now }: { weeks: readonly WeeklyBannerWeek[]; now: number }) {
  if (weeks.length === 0) return null;
  return (
    <div className="panel wkb-next" data-testid="weekly-next">
      <div className="wkb-next-head">
        <span className="font-brush text-[17px]">Tuần sau</span>
        <span className="wkb-hint">Lượt đã quay vẫn tính sang tuần sau. Chưa ưng thì tích phù chờ.</span>
      </div>
      <div className={`wkb-next-row ${weeks.length > 1 ? 'is-multi' : ''}`}>
        {weeks.map((w, i) => {
          const urAt = pendingRelease('hero', w.ur, now), ssrAt = pendingRelease('hero', w.ssr, now);
          const f = urAt === null ? factionOf(w.ur) : null;
          return (
            <div key={w.week} className="wkb-week" data-testid={`weekly-next-${w.week}`}>
              {urAt === null ? <Portrait heroId={w.ur} className="wkb-face" /> : <span className="portrait aspect-square wkb-face" />}
              <div className="min-w-0 flex-1">
                <div className="wkb-when">
                  {i === 0 ? 'Tuần kế' : `${i + 1} tuần nữa`}, từ {dayLabel(w.startAt)}
                </div>
                <FitText as="div" min={11} className="wkb-name rar-UR">{urAt === null ? heroName(w.ur) : `Tướng mới, ra mắt ${vnDay(urAt)}`}</FitText>
                {f && <div className="wkb-faction" style={{ color: `var(--color-${f.id})` }}>{f.name}</div>}
                <div className="wkb-ssr" data-testid={ssrAt !== null ? `weekly-next-soon-${w.week}` : undefined}>
                  SSR: <b className="rar-SSR">{ssrAt === null ? heroName(w.ssr) : `Tướng mới, ra mắt ${vnDay(ssrAt)}`}</b>
                </div>
                <div className="wkb-open">Mở sau <b className="num">{weeklyLeft(w.startAt, now)}</b></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
