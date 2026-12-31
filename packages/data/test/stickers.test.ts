import { describe, expect, it } from 'vitest';
import { flagById, guildData, heroOrder, itemOrder, profileData, stickerById, stickerData, stickerFallback, validateProfile, validateStickers } from '../src';

const items = new Set(itemOrder);
const heroes = new Set(heroOrder);

describe('sticker và đồ hồ sơ Tiệm Meme', () => {
  it('30 sticker, mỗi sticker một tướng, dữ liệu hợp lệ', () => {
    expect(validateStickers(stickerData, items, heroes, guildData.stickers)).toEqual([]);
    expect(new Set(stickerData.stickers.map(s => s.heroId)).size).toBe(30);
    expect(stickerById('mat_ma')?.item).toBe('stk_mat_ma');
    expect(stickerFallback('mat_ma')).toBe('[Sticker] Mất Mã Rồi');
  });
  it('bắt lỗi trùng id, thiếu vật phẩm, tướng lạ, thiếu tên', () => {
    const bad = { stickers: [{ id: 'cuoi_lan', heroId: 'ai_do', item: 'khong_co' }] };
    expect(validateStickers(bad, items, heroes, guildData.stickers)).toHaveLength(4);
  });
  it('cờ và câu chào: bắt vật phẩm lạ, câu dài', () => {
    expect(flagById('tra_sua')?.name).toBe('Cờ Trà Sữa');
    const g = profileData.greetings[0]!;
    const bad = { ...profileData, greetings: [{ ...g, text: 'x'.repeat(61) }], flags: [{ ...profileData.flags[0]!, item: 'khong_co' }] };
    const base = validateProfile(profileData, itemOrder, []).length;
    expect(validateProfile(bad, itemOrder, []).length).toBe(base + 2);
  });
});
