// Ghép: migrate phải giữ cờ Thăng UR (HeroState.ascended). Trước đây cleanHero bỏ trường này nên tướng đã
// thăng mất cờ mỗi lần nạp save (client) hay đọc state (server).
// Quan Vũ, Tôn Ngộ Không lên UR gacha và ra khỏi ascend.json (Lục Tốn, Lục Nhĩ Mi Hầu thay). Tướng đã thăng
// mà không còn trong ascend.json thì bỏ cờ và hoàn đủ chi phí Thăng UR một lần; cấp, sao, mảnh, đồ, Binh Khí giữ nguyên.
import { describe, expect, it } from 'vitest';
import { ascendData, heroes, mergeReward, progression } from '@nxt/data';
import { freshState, migrate } from '../src';
import { freshHero } from '../src/migrate';
import type { PlayerState } from '../src';

const NOW = 1_700_000_000_000;
const ASC = ascendData.heroes[0]!.heroId;
const cost = (item: string) => mergeReward(ascendData.cost).find(c => c.item === item)?.qty ?? 0;

/** Save có tướng id đã thăng (6 sao, thức tỉnh, đồ, Binh Khí) và vài món trong kho. */
function withAscended(id: string): PlayerState {
  const s = freshState(NOW);
  s.heroes[id] = {
    ...freshHero(id), level: 120, star: 7, awakened: true, transcend: 1, ascended: true,
    equip: [null, null, null, null, null], artifactLv: 3, weapon: 4
  };
  s.items = { ...s.items, an_thienmenh: 5, vang: 100, [`manh_${id}`]: 17 };
  return JSON.parse(JSON.stringify(s)) as PlayerState;
}

describe('migrate giữ cờ Thăng UR', () => {
  it('tướng có ascended true và còn trong ascend.json giữ nguyên, tướng không có thì không thêm', () => {
    const s = freshState(NOW);
    s.heroes[ASC] = { ...freshHero(ASC), ascended: true };
    const other = Object.keys(s.heroes).find(id => id !== ASC)!;
    const m = migrate(JSON.parse(JSON.stringify(s)), NOW);
    expect(m.heroes[ASC]!.ascended).toBe(true);
    expect('ascended' in m.heroes[other]!).toBe(false);
  });

  it('giá trị lạ không thành true', () => {
    const s = freshState(NOW);
    const a = Object.keys(s.heroes)[0]!;
    const raw = JSON.parse(JSON.stringify(s));
    raw.heroes[a].ascended = 'yes';
    expect(migrate(raw, NOW).heroes[a]!.ascended).toBeUndefined();
  });
});

describe('Tướng đã thăng không còn trong ascend.json', () => {
  it('Quan Vũ, Tôn Ngộ Không nay là UR và không còn trong ascend.json; Lục Tốn, Lục Nhĩ Mi Hầu là SSR thăng được', () => {
    expect(heroes['quan_vu']!.rarity).toBe('UR');
    expect(heroes['ton_ngo_khong']!.rarity).toBe('UR');
    const ids = ascendData.heroes.map(h => h.heroId);
    expect(ids).not.toContain('quan_vu');
    expect(ids).not.toContain('ton_ngo_khong');
    for (const id of ['luc_ton', 'luc_nhi_mi_hau']) {
      expect(ids).toContain(id);
      expect(heroes[id]!.rarity).toBe('SSR');
    }
  });

  for (const id of ['quan_vu', 'ton_ngo_khong']) {
    it(`${id}: bỏ cờ, hoàn đủ chi phí Thăng UR một lần, giữ cấp, sao, Siêu Việt, mảnh, Bảo Vật, Binh Khí`, () => {
      const m = migrate(withAscended(id), NOW);
      const h = m.heroes[id]!;
      expect(h.ascended).toBeUndefined();
      expect(h.level).toBe(120);
      expect(h.star).toBe(7);
      expect(h.awakened).toBe(true);
      expect(h.transcend).toBe(1);
      expect(h.artifactLv).toBe(3);
      expect(h.weapon).toBe(4);
      expect(m.items['an_thienmenh']).toBe(5 + cost('an_thienmenh'));
      expect(m.items['vang']).toBe(100 + cost('vang'));
      expect(m.items[`manh_${id}`]).toBe(17);
      // Nạp lại lần nữa: không hoàn thêm.
      const again = migrate(JSON.parse(JSON.stringify(m)), NOW);
      expect(again.items['an_thienmenh']).toBe(m.items['an_thienmenh']);
      expect(again.items['vang']).toBe(m.items['vang']);
    });
  }

  it('hai tướng cùng bị bỏ thì hoàn hai lần chi phí', () => {
    const s = withAscended('quan_vu');
    s.heroes['ton_ngo_khong'] = { ...s.heroes['quan_vu']!, ascended: true };
    const m = migrate(s, NOW);
    expect(m.items['an_thienmenh']).toBe(5 + 2 * cost('an_thienmenh'));
  });

  it('tướng đã thăng còn trong ascend.json không được hoàn', () => {
    const m = migrate(withAscended(ASC), NOW);
    expect(m.heroes[ASC]!.ascended).toBe(true);
    expect(m.items['an_thienmenh']).toBe(5);
    expect(m.items['vang']).toBe(100);
  });

  it('sao kẹp theo bảng sao của bậc mới (UR, SSR đều 3 tới 10)', () => {
    for (const id of ['quan_vu', 'tao_thao', 'luc_ton', 'doi_tong']) {
      const r = heroes[id]!.rarity;
      const s = withAscended(id);
      s.heroes[id] = { ...s.heroes[id]!, star: 99, ascended: undefined };
      expect(migrate(JSON.parse(JSON.stringify(s)), NOW).heroes[id]!.star).toBe(progression.starMax[r]);
      s.heroes[id] = { ...s.heroes[id]!, star: 0 };
      expect(migrate(JSON.parse(JSON.stringify(s)), NOW).heroes[id]!.star).toBe(progression.starStart[r]);
    }
  });
});
