// Nhóm hình di vật. Không vẽ 40 ảnh: 9 hình trắng xám nền trong ở public/ui/maze/relic_<nhóm>.webp,
// tô màu theo bậc bằng CSS (RelicArt nhân multiply).
// Thứ tự chọn nhóm cho một di vật (relicGroupOf):
//   1. def.icon nếu data-maze ghi trường này (tên nhóm trong RELIC_GROUPS),
//   2. đoán từ hiệu ứng: modifiers, heal, rage, bonus đầu tiên (xem GUESS dưới),
//   3. không đoán được thì 'mirror'.
import type { MazeRelicDef } from '@nxt/data';

export const RELIC_GROUPS = ['weapon', 'armor', 'talisman', 'book', 'potion', 'seal', 'drum', 'fan', 'mirror'] as const;
export type RelicGroup = (typeof RELIC_GROUPS)[number];

export const relicGroupArt = (g: RelicGroup) => `/ui/maze/relic_${g}.webp`;

/** Màu tô theo bậc di vật 1.3, cùng bảng với MazeTeam (ngọc, tím sương, kim nhũ). Giá trị dự phòng là màu */
export const RELIC_TINT: Readonly<Record<1 | 2 | 3, string>> = {
  1: 'var(--color-ngoc, #4fb394)',
  2: 'var(--color-man, #8f8bc0)',
  3: 'var(--color-gold, #d8bb72)'
};

export const rarityOf = (r: number): 1 | 2 | 3 => (r >= 3 ? 3 : r === 2 ? 2 : 1);

const STAT_GROUP: Record<string, RelicGroup> = {
  atk: 'weapon', crit: 'weapon', hp: 'armor', def: 'armor', spd: 'fan', dodge: 'fan', rageGain: 'drum'
};

const MOD_GROUP: Record<string, RelicGroup> = {
  ultPower: 'book', ultLock: 'seal', ragePulse: 'drum', thorns: 'armor', escalate: 'drum', hazard: 'talisman',
  slowZone: 'talisman', rowSlow: 'talisman', noHeal: 'seal', stat: 'weapon'
};

function isGroup(x: unknown): x is RelicGroup {
  return typeof x === 'string' && (RELIC_GROUPS as readonly string[]).includes(x);
}

/** Nhóm hình của một di vật (xem đầu file). */
export function relicGroupOf(def: MazeRelicDef | undefined): RelicGroup {
  if (!def) return 'mirror';
  const icon = (def as MazeRelicDef & { icon?: string }).icon;
  if (isGroup(icon)) return icon;
  const mod = def.modifiers?.[0];
  if (mod) {
    if (mod.kind === 'stat') return STAT_GROUP[mod.stat] ?? 'weapon';
    const g = MOD_GROUP[mod.kind];
    if (g) return g;
  }
  if (def.heal) return 'potion';
  if (def.rage) return 'drum';
  const b = def.bonus?.[0];
  if (b) return STAT_GROUP[b.stat] ?? 'mirror';
  return 'mirror';
}
