// Icon chiêu: ảnh public/ui/skills/<heroId>_<slot>.webp khi khóa đó có trong public/ui/skills/manifest.json.
// Chưa có ảnh thì hiện chữ viết tắt tên chiêu trên nền màu chiêu (nội tại dùng màu phe) làm chỗ giữ tạm.
// Đọc manifest trước để tướng chưa có art không sinh 404 trong console.
// Khung theo loại (lớp skill-icon-<slot>): tuyệt kỹ viền màu chiêu sáng và có quầng, nội tại tối và trầm hơn.
// Ảnh ở public/ui/skills.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { content } from '@nxt/data';
import { factionColor, initials } from './Portrait';
import { inkTint } from './EquipCard';
import { assetUrl } from '../../assets/url';

export type SkillSlot = 'basic' | 'ultimate' | 'passive';

let manifest: Promise<Set<string>> | null = null;
let known: Set<string> | null = null;

function loadManifest() {
  manifest ??= fetch(assetUrl('/ui/skills/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((keys: string[]) => (known = new Set(keys)))
    .catch(() => (known = new Set<string>()));
  return manifest;
}

export const skillIconKey = (heroId: string, slot: SkillSlot) => `${heroId}_${slot}`;
export const skillIconUrl = (heroId: string, slot: SkillSlot) => assetUrl(`/ui/skills/${skillIconKey(heroId, slot)}.webp`);

function useHasIcon(key: string) {
  const [has, setHas] = useState<boolean | undefined>(() => known?.has(key));
  useEffect(() => {
    let alive = true;
    void loadManifest().then(k => { if (alive) setHas(k.has(key)); });
    return () => { alive = false; };
  }, [key]);
  return has;
}

/** Ô icon chiêu vuông, cạnh `size` px. */
export function SkillIcon({ heroId, slot, size = 52, className = '', style }: {
  heroId: string; slot: SkillSlot; size?: number; className?: string; style?: CSSProperties;
}) {
  const h = content.heroes[heroId];
  const skill = h ? (slot === 'passive' ? h.passive : h[slot]) : undefined;
  // Màu chiêu trong dữ liệu là màu sáng của VFX: pha mực qua inkTint trước khi pha vào nền icon.
  const color = inkTint((skill && 'color' in skill && skill.color) || factionColor(heroId));
  const has = useHasIcon(skillIconKey(heroId, slot));
  return (
    <div className={`skill-icon skill-icon-${slot} ${className}`} style={{ '--sc': color, width: size, height: size, ...style } as CSSProperties}
      title={skill?.name} aria-label={skill?.name}>
      {has
        ? <img src={skillIconUrl(heroId, slot)} alt="" draggable={false} />
        : has === false && <span className="skill-icon-initials">{initials(skill?.name ?? '?')}</span>}
    </div>
  );
}
