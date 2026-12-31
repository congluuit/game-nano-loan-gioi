// Tiếng màn Kho trang bị. EquipSlotRow, Equipment.tsx gọi các hàm này; EnhanceFx không tự kêu,
// màn Kho gọi enhance() cùng lúc gắn EnhanceFx. Âm sinh bằng code như mọi âm khác (recipes.ts, nhóm eq_*).
import { audio } from './engine';
import type { SoundId } from './sounds';

/** Cao độ cường hóa theo cấp: ngũ cung Rê đi lên tới quãng tám cộng 2 nửa cung, mỗi nốt giữ hai, ba cấp. */
const ENHANCE_STEPS = [0, 2, 4, 7, 9, 12, 14];
/** Mốc: +5 gốc, +10 lên một cung, +15 lên quãng bốn. */
const BIG_STEPS: Record<number, number> = { 5: 0, 10: 2, 15: 5 };
const MAX_PLUS = 15;

const semis = (n: number) => Math.pow(2, n / 12);

/** Nửa cung lệch của tiếng cường hóa ở cấp level (1 đến 15). Xuất ra cho test và trang thử. */
export function enhanceStep(level: number) {
  const l = Math.max(1, Math.min(MAX_PLUS, Math.floor(level)));
  return ENHANCE_STEPS[Math.round(((l - 1) * (ENHANCE_STEPS.length - 1)) / (MAX_PLUS - 1))]!;
}

/** Âm rèn theo phẩm: thường, tốt, hiếm dùng chung tiếng búa (hiếm cao hơn), sử thi và truyền thuyết có tiếng riêng. */
export function forgeSound(rarity: string): { id: SoundId; rate: number } {
  switch (rarity) {
    case 'legendary': return { id: 'eq_forge_legend', rate: 1 };
    case 'epic': return { id: 'eq_forge_high', rate: 1 };
    case 'rare': return { id: 'eq_forge', rate: semis(4) };
    case 'uncommon': return { id: 'eq_forge', rate: semis(2) };
    default: return { id: 'eq_forge', rate: 1 };
  }
}

export const equipSfx = {
  /** Mặc một món hoặc Mặc tốt nhất. */
  equip() {
    audio.play('eq_equip');
  },
  /** Tháo món, Tháo hết. */
  unequip() {
    audio.play('eq_unequip');
  },
  /**
   * Cường hóa thành công một cấp; big ở mốc (+5, +10, +15). level là cấp mới để lệch cao độ khi giữ nút.
   * Giữ nút 6 đến 8 lần mỗi giây vẫn rõ từng tiếng (âm ngắn, chống dồn 40 ms, tối đa 3 bản cùng lúc).
   */
  enhance(level: number, big = false) {
    if (big) {
      const step = BIG_STEPS[Math.floor(level)] ?? 0;
      audio.play('eq_enhance_big', { rate: semis(step) });
      if (level >= MAX_PLUS) audio.duckMusic(-6, 1.0);
      return;
    }
    audio.play('eq_enhance', { rate: semis(enhanceStep(level)) });
  },
  /** Hợp nhất 3 món ra 1 món. */
  merge() {
    audio.play('eq_merge');
  },
  /** Phân rã (n món). Nhiều món thì tiếng trầm hơn một chút cho nặng tay. */
  dismantle(n: number) {
    audio.play('eq_dismantle', { rate: n >= 10 ? semis(-3) : n >= 3 ? semis(-1.5) : 1 });
  },
  /** Rèn ra món mới; rarity là phẩm của món (id trong tiers.json: common, uncommon, rare, epic, legendary). */
  forge(rarity: string) {
    const { id, rate } = forgeSound(rarity);
    audio.play(id, { rate });
    if (id === 'eq_forge_legend') audio.duckMusic(-8, 1.4);
  }
};
