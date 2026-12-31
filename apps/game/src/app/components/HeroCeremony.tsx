// Màn lễ nâng tướng: Đột Phá, Lên sao, Thức tỉnh, Siêu Việt chạy chung khuôn Ceremony.
// Khối nội dung theo thứ tự hiện: sao trước và sau (hoặc giới hạn cấp, bậc Siêu Việt), "Tăng thuộc tính" với bảng chỉ số
// trước sau có "+x" chữ thư pháp ngọc ở giữa, "Kỹ năng tăng" với icon chiêu cũ và mới. Mọi dữ liệu nhận qua props, không đọc store:
// màn Chi tiết tướng chụp chỉ số trước khi gửi lệnh (heroStatus), gửi lệnh, rồi dựng màn này với chỉ số sau.
// Chỉ dòng chỉ số có đổi mới hiện (Máu, Công, Thủ luôn hiện). Không tự phát tiếng: onStamp để màn gọi phát đúng lúc chữ dập.
import type { ReactNode } from 'react';
import type { Stats, StatKey } from '@nxt/sim';
import { STAT_NAMES, content } from '@nxt/data';
import { Ceremony, CeremonyBigNum, CeremonyItem, CeremonyLabel, CeremonyStats, CeremonySwap } from './Ceremony';
import type { CeremonyStatRow } from './Ceremony';
import { SkillIcon } from './SkillIcon';
import type { SkillSlot } from './SkillIcon';
import { StarRow } from './StarRow';
import { fmt } from './kit';

export type HeroCeremonyKind = 'break' | 'star' | 'awaken' | 'transcend';

export interface HeroCeremonySkill {
  slot: SkillSlot;
  /** Cấp chiêu trước và sau; thiếu from là chiêu mới mở. */
  fromLv?: number;
  toLv?: number;
  /** Dòng ngắn dưới icon (ví dụ "Mở chiêu Siêu Việt"); thiếu thì ghi tên chiêu và cấp. */
  note?: string;
}

export interface HeroCeremonyProps {
  kind: HeroCeremonyKind;
  heroId: string;
  /** Chỉ số trước và sau khi nâng. */
  before: Stats;
  after: Stats;
  /** Sao trước và sau (lên sao, thức tỉnh). max là số sao tối đa của hàng sao. */
  star?: { from: number; to: number; max: number; awakened?: boolean };
  /** Giới hạn cấp trước và sau (đột phá, lên sao nâng trần). */
  cap?: { from: number; to: number };
  /** Bậc Siêu Việt trước và sau. */
  tier?: { from: number; to: number };
  /** Chiêu được nâng hoặc mở. */
  skills?: HeroCeremonySkill[];
  /** Dòng hào quang khi bậc sáng toàn thân tăng ("Mở hào quang", "Hào quang rõ hơn"). */
  glow?: string;
  onDone: () => void;
  onStamp?: () => void;
  autoClose?: number;
  /** Đổi chữ tiêu đề mặc định. */
  title?: ReactNode;
  /** Mặc định "screen" (dựng vào body, cột giữa màn) để đặt ở đâu trong màn Chi tiết tướng cũng phủ kín. */
  mount?: 'inline' | 'screen';
}

const TITLE: Record<HeroCeremonyKind, string> = { break: 'Đột Phá', star: 'Lên Sao', awaken: 'Thức Tỉnh', transcend: 'Siêu Việt' };
/** Màu nhấn theo loại: kim nhũ cho sao, son cho đột phá và thức tỉnh, tím sương cho Siêu Việt. */
const ACCENT: Record<HeroCeremonyKind, string> = { break: 'var(--color-son)', star: 'var(--color-gold)', awaken: 'var(--color-son)', transcend: 'var(--color-man)' };

const ORDER: StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];
const ALWAYS: ReadonlySet<StatKey> = new Set(['hp', 'atk', 'def']);
const PCT: ReadonlySet<StatKey> = new Set(['crit', 'dodge']);
const dec = (v: number, digits: number) => v.toFixed(digits).replace('.', ',');
const show = (k: StatKey, v: number) =>
  PCT.has(k) ? `${dec(v * 100, 1)}%` : k === 'rageGain' ? dec(v, 2) : k === 'spd' ? (Math.round(v * 10) / 10).toLocaleString('vi-VN') : fmt(v);
const changed = (k: StatKey, d: number) => (PCT.has(k) ? Math.abs(d) >= 0.0005 : k === 'rageGain' || k === 'spd' ? Math.abs(d) >= 0.005 : Math.abs(d) >= 0.5);

/** Dòng bảng chỉ số trước sau: dòng không đổi bị bỏ (trừ Máu, Công, Thủ). */
export function heroStatRows(before: Stats, after: Stats): CeremonyStatRow[] {
  return ORDER.filter(k => ALWAYS.has(k) || changed(k, after[k] - before[k])).map(k => {
    const d = after[k] - before[k];
    return { label: STAT_NAMES[k] ?? k, from: show(k, before[k]), to: show(k, after[k]), delta: changed(k, d) ? `${d > 0 ? '+' : ''}${show(k, d)}` : undefined };
  });
}

function skillName(heroId: string, slot: SkillSlot) {
  const h = content.heroes[heroId];
  const s = h ? (slot === 'passive' ? h.passive : h[slot]) : undefined;
  return s?.name ?? '';
}

export function HeroCeremony({ kind, heroId, before, after, star, cap, tier, skills = [], glow, onDone, onStamp, autoClose, title, mount = 'screen' }: HeroCeremonyProps) {
  const name = content.heroes[heroId]?.name ?? heroId;
  let i = 0;
  const items: ReactNode[] = [];
  if (star) {
    // Hàng sao dài (trên 5 ô, tướng 10 sao trở lên) mà đặt hai hàng cạnh nhau thì tràn ngang màn dọc, khung căn giữa cắt mất các
    // sao sáng ở đầu hàng "trước" (trông như tắt hết). Khi đó xếp chồng: hàng trước, mũi tên xuống, hàng sau.
    const stack = star.max > 5;
    items.push(
      <CeremonyItem key="star" i={i++}>
        <CeremonyLabel>{kind === 'awaken' ? 'Thức tỉnh sao' : 'Tăng sao'}</CeremonyLabel>
        <div className={`hcer-stars ${stack ? 'is-stack' : ''}`} data-testid="hcer-stars">
          <StarRow star={star.from} max={star.max} size={stack ? 18 : 20} awakened={kind === 'awaken' ? false : star.awakened} />
          <svg className="cer-arrow" viewBox="0 0 40 20" aria-hidden="true"><path d="M2,10 C14,8 24,9 32,10 M26,4 L36,10 L26,16" /></svg>
          <StarRow star={star.to} max={star.max} size={stack ? 22 : 24} awakened={kind === 'awaken' || star.awakened} pop />
        </div>
      </CeremonyItem>
    );
  }
  if (cap) {
    items.push(
      <CeremonyItem key="cap" i={i++}>
        <CeremonyLabel>Giới hạn cấp</CeremonyLabel>
        <CeremonyBigNum from={cap.from} to={cap.to} />
      </CeremonyItem>
    );
  }
  if (tier) {
    items.push(
      <CeremonyItem key="tier" i={i++}>
        <CeremonyLabel>Bậc Siêu Việt</CeremonyLabel>
        <CeremonyBigNum from={tier.from} to={tier.to} />
        {glow && <div className="mt-1 text-center text-[14px] font-extrabold text-gold-deep" data-testid="hcer-glow">{glow}</div>}
      </CeremonyItem>
    );
  }
  items.push(
    <CeremonyItem key="stats" i={i++}>
      <CeremonyLabel>Tăng thuộc tính</CeremonyLabel>
      <CeremonyStats rows={heroStatRows(before, after)} />
    </CeremonyItem>
  );
  if (skills.length) {
    items.push(
      <CeremonyItem key="skills" i={i++}>
        <CeremonyLabel>Kỹ năng tăng</CeremonyLabel>
        <div className="hcer-skills">
          {skills.map((s, j) => (
            <CeremonySwap key={j}
              from={s.fromLv !== undefined ? <SkillIcon heroId={heroId} slot={s.slot} size={44} /> : undefined}
              to={<SkillIcon heroId={heroId} slot={s.slot} size={52} />}
              caption={s.note ?? `${skillName(heroId, s.slot)}${s.toLv !== undefined ? ` cấp ${s.fromLv !== undefined ? `${s.fromLv} lên ` : ''}${s.toLv}` : ''}`} />
          ))}
        </div>
      </CeremonyItem>
    );
  }
  return (
    <Ceremony title={title ?? TITLE[kind]} kicker={name} accent={ACCENT[kind]} onDone={onDone} onStamp={onStamp} autoClose={autoClose} mount={mount}
      ariaLabel={`${TITLE[kind]} ${name}`} testId="hero-ceremony" data={{ kind }}
      content={<div className="hcer">{items}</div>} />
  );
}
