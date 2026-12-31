// Thẻ một món trang bị: ảnh món, viền màu phẩm, bậc (T1 đến T8), +cường hóa, chấm màu bộ, chân dung nhỏ tướng đang mặc.
// Dùng ở Kho, hàng trang bị màn Tướng chi tiết, RewardPopup.
// Ảnh: public/ui/equip/<def>.webp khi khóa def có trong public/ui/equip/manifest.json (mảng khóa, như SkillIcon);
// chưa có ảnh thì chữ viết tắt tên món trên nền màu bộ. Viền phẩm vẽ bằng CSS (equip.css), không nằm trong ảnh.
// File này còn giữ vài tiện ích hiển thị dùng chung cho màn Kho và hàng trang bị (chữ chỉ số, mũi tên so sánh).
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { EquipState } from '@nxt/core';
import { equipment, equipRarityById, equipSetById, STAT_NAMES } from '@nxt/data';
import type { EquipSlot } from '@nxt/data';
import type { Bonus } from '@nxt/sim';
import { initials, Portrait } from './Portrait';
import './equip.css';
import { assetUrl } from '../../assets/url';

// Ảnh món

let manifest: Promise<Set<string>> | null = null;
let known: Set<string> | null = null;

function loadManifest() {
  manifest ??= fetch(assetUrl('/ui/equip/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((keys: string[]) => (known = new Set(keys)))
    .catch(() => (known = new Set<string>()));
  return manifest;
}

export const equipIconUrl = (def: string) => assetUrl(`/ui/equip/${def}.webp`);

function useHasIcon(def: string) {
  const [has, setHas] = useState<boolean | undefined>(() => known?.has(def));
  useEffect(() => {
    let alive = true;
    void loadManifest().then(k => { if (alive) setHas(k.has(def)); });
    return () => { alive = false; };
  }, [def]);
  return has;
}

// Tiện ích hiển thị

export const slotName = (slot: EquipSlot) => equipment.slots.find(s => s.id === slot)?.name ?? slot;
export const equipName = (eq: Pick<EquipState, 'def'>) => equipment.defs[eq.def]?.name ?? eq.def;
/**
 * Màu hiển thị của phẩm và bộ (đổi sang Sơn Thủy): bản trầm hợp nền đá mực và giấy sương. Màu trong dữ liệu
 * (equipRarityById, equipSetById) là màu neon, giữ cho VFX và không sửa; giao diện đọc màu qua hai bảng này.
 */
export const EQUIP_RARITY_UI: Record<string, string> = {
  common: 'var(--color-paper-3)',
  uncommon: 'var(--color-win)',
  rare: 'var(--color-giangho)',
  epic: 'var(--color-sr)',
  legendary: 'var(--color-ssr)'
};
export const EQUIP_SET_UI: Record<string, string> = {
  vanphong: 'var(--color-giangho)',
  phongbat: 'var(--color-gold)',
  treomay: 'var(--color-luongson)',
  chuyenviec: 'color-mix(in srgb, var(--color-son) 50%, var(--color-gold))',
  danghi: 'var(--color-man)',
  ganhteam: 'var(--color-son)',
  napdau: 'var(--color-datviet)'
};
/** Màu chữ trên nền giấy: pha màu với nâu mực cho đủ tương phản (vàng, xanh nhạt đứng một mình trên giấy khó đọc). */
export const inkTint = (c: string) => `color-mix(in srgb, ${c} 62%, var(--color-inkbrown))`;
export const equipRarityColor =(rarity: string) => EQUIP_RARITY_UI[rarity] ?? EQUIP_RARITY_UI.common!;
export const rarityColor = (eq: Pick<EquipState, 'rarity'>) => equipRarityColor(eq.rarity);
export const rarityName = (eq: Pick<EquipState, 'rarity'>) => equipRarityById[eq.rarity]?.name ?? eq.rarity;
export const setColor = (set: string) => EQUIP_SET_UI[set] ?? (equipSetById[set] ? 'var(--color-man)' : 'var(--color-line)');

/** Mọi chỉ số trang bị là phần trăm (hp, atk, def, spd nhân, crit, dodge, rageGain cộng thẳng): 0,0475 thành "4,8%". */
export function pct(v: number): string {
  const x = Math.abs(v) * 100;
  const s = x >= 10 ? x.toFixed(1) : x.toFixed(x >= 1 ? 1 : 2);
  return `${s.replace(/\.?0+$/, '').replace('.', ',')}%`;
}
export const statName = (stat: string) => STAT_NAMES[stat] ?? stat;
export const bonusText = (b: Bonus) => `${statName(b.stat)} +${pct(b.value)}`;

/** Mũi tên so sánh vẽ bằng CSS: lên xanh, xuống đỏ, bằng thì gạch ngang xám. */
export function DeltaArrow({ dir, className = '' }: { dir: 'up' | 'down' | 'same'; className?: string }) {
  return <span className={`eq-arrow eq-arrow-${dir} ${className}`} aria-label={dir === 'up' ? 'tốt hơn' : dir === 'down' ? 'kém hơn' : 'như nhau'} />;
}

// Thẻ

export interface EquipCardProps {
  eq: EquipState;
  /** Cạnh ô vuông, px. */
  size?: number;
  selected?: boolean;
  /** Mờ đi (không chọn được trong chế độ hiện tại). */
  dim?: boolean;
  /** Ẩn chân dung tướng đang mặc (ví dụ hàng trang bị của chính tướng đó). */
  hideOwner?: boolean;
  /** So với món đang mặc cùng ô: mũi tên lên hoặc xuống ở mép phải. */
  delta?: 'up' | 'down';
  /** Nhãn nhỏ góc trên giữa (thứ tự chọn khi hợp nhất). */
  badge?: ReactNode;
  onClick?: () => void;
  className?: string;
  testId?: string;
  children?: ReactNode;
}

export function EquipCard({ eq, size = 64, selected, dim, hideOwner, delta, badge, onClick, className = '', testId, children }: EquipCardProps) {
  const has = useHasIcon(eq.def);
  const name = equipName(eq);
  const style = { width: size, height: size, '--eq-size': `${size}px`, '--rarity': rarityColor(eq), '--set': setColor(eq.set) } as CSSProperties;
  const cls = `equip-card eq-r-${eq.rarity} ${size < 52 ? 'is-small' : ''} ${selected ? 'is-selected' : ''} ${dim ? 'is-dim' : ''} ${onClick ? 'is-button' : ''} ${className}`;
  const body = (
    <>
      <span className="eq-art">
        {has
          ? <img src={equipIconUrl(eq.def)} alt="" draggable={false} />
          : has === false && <span className="eq-initials">{initials(name)}</span>}
      </span>
      <span className="eq-tier num">T{eq.tier}</span>
      {eq.plus > 0 && <span className="eq-plus num">+{eq.plus}</span>}
      <span className="eq-set-dot" />
      {eq.owner && !hideOwner && <Portrait heroId={eq.owner} className="eq-owner" />}
      {delta && <DeltaArrow dir={delta} className="eq-card-arrow" />}
      {badge !== undefined && <span className="eq-badge num">{badge}</span>}
      {children}
    </>
  );
  if (!onClick) return <div className={cls} style={style} data-testid={testId} title={name}>{body}</div>;
  return (
    <button type="button" className={cls} style={style} data-testid={testId} data-sfx="none" title={name} onClick={onClick}>
      {body}
    </button>
  );
}
