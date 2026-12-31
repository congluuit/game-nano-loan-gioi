// Icon loại vũ khí dùng chung (art-weapon, public/ui/weapon/type_<loại>.webp, trắng xám) tô màu theo phe bằng mask CSS theo
// lớp màu phe cắt theo hình bằng mask, ảnh nhân multiply lên trên để giữ viền mực và bóng.
// Đặt trong khung món SSR hay UR (frame_ssr, frame_ur). Loại lạ rơi về type_kiem. Mức +20 viền kim nhũ, +30 đậm hơn.
import type { CSSProperties } from 'react';
import { WEAPON_TYPES } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { weaponTypeName } from './text';

/** Loại có ảnh: mọi loại trong WEAPON_TYPES của @nxt/data; loại lạ rơi về kiếm. */
const ICON_TYPES: ReadonlySet<string> = new Set(WEAPON_TYPES.map(t => t.id));

export const weaponIconUrl = (type: string) => assetUrl(`/ui/weapon/type_${ICON_TYPES.has(type) ? type : 'kiem'}.webp`);

export function WeaponIcon({ type, faction, rarity = 'SSR', size = 76, level = 0, locked, className = '' }: {
  type: string; faction: string; rarity?: string; size?: number; level?: number; locked?: boolean; className?: string;
}) {
  const glow = level >= 30 ? 'is-deep' : level >= 20 ? 'is-glow' : '';
  const frame = assetUrl(`/ui/weapon/frame_${rarity === 'UR' ? 'ur' : 'ssr'}.webp`);
  return (
    <div className={`wp-frame ${rarity === 'UR' ? 'is-ur' : ''} ${glow} ${locked ? 'is-locked' : ''} ${className}`}
      style={{ '--fc': `var(--color-${faction})`, '--wp-img': `url("${weaponIconUrl(type)}")`, '--wp-frame': `url("${frame}")`, width: size, height: size } as CSSProperties}
      role="img" aria-label={weaponTypeName(type)} title={weaponTypeName(type)} data-type={type}>
      <span className="wp-icon" aria-hidden />
    </div>
  );
}
