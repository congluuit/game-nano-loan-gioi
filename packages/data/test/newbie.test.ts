// Luồng người mới: dữ liệu newbie.json, firstPull của banners.json, bảng opening của chapters.json.
import { describe, expect, it } from 'vitest';
import { campaign, economy, gacha, guestsAt, heroOrder, heroes, newbie, stageDef, unlockData, validateNewbie } from '../src';

const unlockAt = (id: string) => unlockData.features.find(f => f.id === id)!.stage;

describe('newbie.json', () => {
  it('hợp lệ: đội đầu là hai tướng R hoặc SR của economy.starter, khách là tướng gacha khác', () => {
    expect(validateNewbie(newbie, heroOrder, economy.starter.heroes)).toEqual([]);
    expect(economy.starter.heroes).toHaveLength(2);
    for (const id of economy.starter.heroes) expect(['R', 'SR']).toContain(heroes[id]!.rarity);
  });

  // Từ Chiêu Mộ mở ở ải 4 nhưng Lưu Bị vẫn theo tới ải 5, nên khách không còn chặn theo ải mở
  // Chiêu Mộ mà theo boss nhỏ đầu tiên: khách chỉ ở tới đó, trước đó có ít nhất 3 ải hai tướng đầu tự gánh (ải 6 đến 9).
  it('khách chỉ ở tới boss nhỏ đầu tiên, có ít nhất ba ải không khách để hai tướng đầu tự gánh', () => {
    const boss = campaign.bossEvery;
    for (const g of newbie.guests) expect(g.to).toBeLessThanOrEqual(boss);
    const alone = Array.from({ length: boss }, (_, i) => i + 1).filter(n => guestsAt(n).length === 0);
    expect(alone.length).toBeGreaterThanOrEqual(3);
  });
});

describe('lượt Chiêu Mộ đầu', () => {
  it('firstPull ở banner Thiên Thư, pool toàn SSR, không có Lữ Bố (quà Nạp Đầu)', () => {
    const fp = gacha.firstPull!;
    expect(fp.banner).toBe('thienthu');
    for (const id of fp.pool) expect(heroes[id]!.rarity).toBe('SSR');
    expect(fp.pool).not.toContain('lu_bo');
  });

  it('Chiêu Mộ mở trước boss nhỏ đầu tiên (ải 4), Cửa hàng (Quầy Phù) mở sau đó', () => {
    expect(unlockAt('summon')).toBeLessThan(campaign.bossEvery);
    expect(stageDef(unlockAt('summon')).boss).toBe(false);
    expect(unlockAt('shop')).toBeGreaterThan(unlockAt('summon'));
  });
});
