// Luồng người mới: hai tướng khởi đầu, tướng khách cốt truyện theo ải, Chiêu Mộ mở ở ải 10 với lượt Thiên Thư
// đầu chắc SSR (test ở gacha.test.ts), Quầy Phù bán phù lẻ và gói 10 có giới hạn mỗi ngày.
import { describe, expect, it } from 'vitest';
import { economy, guestsAt, newbie } from '@nxt/data';
import { MAX_ON_FIELD } from '@nxt/sim';
import { battleInputFor, campaignGuests, campaignTeam, defaultContent, freshState, isUnlocked, makeCtx, shopView } from '../src';
import type { PlayerState } from '../src';
import { mustFail, mustOk, NOW, withItems } from './helpers';

const content = defaultContent();
const at = (s: PlayerState, cleared: number): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });

describe('save mới', () => {
  it('chỉ có hai tướng khởi đầu, đứng sẵn ô theo newbie.json, Chiêu Mộ và Cửa hàng chưa mở', () => {
    const s = freshState(NOW);
    expect(Object.keys(s.heroes).sort()).toEqual([...economy.starter.heroes].sort());
    expect(s.lineups.campaign).toEqual(newbie.lineup.map(u => ({ heroId: u.heroId, cell: u.cell })));
    expect(isUnlocked('summon', s, content)).toBe(false);
    expect(isUnlocked('summon', at(s, 10), content)).toBe(true);
    expect(isUnlocked('shop', at(s, 19), content)).toBe(false);
  });
});

describe('tướng khách cốt truyện', () => {
  it('ải 1, 2 có ba khách, ải 3 đến 5 còn Lưu Bị, ải 6 đến 9 không có ai, ải 10 Lưu Bị quay lại, từ ải 11 hết', () => {
    const s = freshState(NOW);
    const ids = (n: number) => campaignGuests(s, n, content).map(u => u.heroId).sort();
    expect(ids(1)).toEqual(['gia_cat_luong', 'lu_bo', 'luu_bi']);
    expect(ids(2)).toEqual(['gia_cat_luong', 'lu_bo', 'luu_bi']);
    for (const n of [3, 4, 5]) expect(ids(n)).toEqual(['luu_bi']);
    for (const n of [6, 7, 8, 9, 11, 30]) expect(ids(n)).toEqual([]);
    expect(ids(10)).toEqual(['luu_bi']);
  });

  it('khách cấp cố định, sao khởi điểm theo bậc, không trùng ô với đội người chơi, đội không quá MAX_ON_FIELD', () => {
    const s = freshState(NOW);
    for (const n of [1, 2, 5, 10]) {
      const team = campaignTeam(s, n, content);
      expect(new Set(team.map(u => u.cell)).size, `ải ${n}`).toBe(team.length);
      expect(new Set(team.map(u => u.heroId)).size, `ải ${n}`).toBe(team.length);
      expect(team.length).toBeLessThanOrEqual(MAX_ON_FIELD);
      for (const g of campaignGuests(s, n, content)) {
        const def = guestsAt(n).find(x => x.heroId === g.heroId)!;
        expect(g.level).toBe(def.level);
        expect(g.star).toBe(content.progression.starStart[content.sim.heroes[g.heroId]!.rarity]);
      }
    }
  });

  it('ô của khách có người thì lấy ô trống theo fallback; người chơi đã có tướng đó trong đội thì khách không vào', () => {
    const s = freshState(NOW);
    const lb = guestsAt(1).find(g => g.heroId === 'luu_bi')!;
    const taken: PlayerState = { ...s, lineups: { ...s.lineups, campaign: [...s.lineups.campaign.filter(x => x.cell !== lb.cell), { heroId: 'vo_tong', cell: lb.cell }] } };
    const cells = new Set(taken.lineups.campaign.map(x => x.cell));
    const g = campaignGuests(taken, 3, content).find(u => u.heroId === 'luu_bi')!;
    expect(g.cell).toBe(newbie.fallback.find(c => !cells.has(c)));
    const owned: PlayerState = {
      ...s, heroes: { ...s.heroes, luu_bi: { ...s.heroes['vo_tong']!, star: 2 } },
      lineups: { ...s.lineups, campaign: [...s.lineups.campaign, { heroId: 'luu_bi', cell: 4 }] }
    };
    expect(campaignGuests(owned, 3, content)).toEqual([]);
  });

  it('đội đủ 5 thì không còn khách', () => {
    const s = freshState(NOW);
    const full: PlayerState = {
      ...s, heroes: { ...s.heroes, hua_chu: s.heroes['vo_tong']!, hoang_cai: s.heroes['vo_tong']!, tieu_kieu: s.heroes['vo_tong']! },
      lineups: { ...s.lineups, campaign: [...s.lineups.campaign, { heroId: 'hua_chu', cell: 3 }, { heroId: 'hoang_cai', cell: 4 }, { heroId: 'tieu_kieu', cell: 5 }] }
    };
    expect(campaignGuests(full, 1, content)).toEqual([]);
  });

  it('trận chiến dịch do server dựng (battleInputFor) có khách; Tinh Anh, phó bản không có', () => {
    const s = freshState(NOW);
    const input = battleInputFor(s, { id: 'b1', spec: { mode: 'campaign', stage: 1 }, seed: 1, at: NOW, expiresAt: NOW + 1 }, content);
    expect(input.left.units.map(u => u.heroId)).toEqual(expect.arrayContaining(['lu_bo', 'gia_cat_luong', 'luu_bi', ...economy.starter.heroes]));
    const later = battleInputFor(s, { id: 'b2', spec: { mode: 'campaign', stage: 7 }, seed: 1, at: NOW, expiresAt: NOW + 1 }, content);
    expect(later.left.units.map(u => u.heroId).sort()).toEqual([...economy.starter.heroes].sort());
  });
});

describe('Quầy Phù', () => {
  const opened = (cleared = 20) => withItems(at(freshState(NOW), cleared), { kimcuong: 100_000 });
  const slot = (s: PlayerState, good: string) => shopView(s, 'quay_phu', { now: NOW, content })!.offers.find(o => o.good.id === good)!.slot;

  it('mở cùng Cửa hàng, gói 10 rẻ hơn 10 phù lẻ, mua quá giới hạn ngày bị từ chối, sang ngày mới mua lại được', () => {
    const ctx = makeCtx(NOW, 1);
    expect(shopView(at(freshState(NOW), 0), 'quay_phu', { now: NOW, content })!.unlocked).toBe(false);
    let s = opened();
    const def = content.shops.shops.find(x => x.id === 'quay_phu')!;
    const one = def.pool.find(g => g.id === 'thienthu_1')!;
    const ten = def.pool.find(g => g.id === 'thienthu_10')!;
    expect(ten.price.qty).toBeLessThan(one.price.qty * 10);
    s = mustOk(s, { kind: 'shop_buy', shop: 'quay_phu', slot: slot(s, 'thienthu_10'), count: 1 }, ctx).state;
    expect(s.items['phu_thienthu']).toBe(10);
    expect(s.items['kimcuong']).toBe(100_000 - ten.price.qty);
    mustFail(s, { kind: 'shop_buy', shop: 'quay_phu', slot: slot(s, 'thienthu_10'), count: 1 }, ctx);
    s = mustOk(s, { kind: 'shop_buy', shop: 'quay_phu', slot: slot(s, 'thienthu_1'), count: one.limit }, ctx).state;
    expect(s.items['phu_thienthu']).toBe(10 + one.limit);
    mustFail(s, { kind: 'shop_buy', shop: 'quay_phu', slot: slot(s, 'thienthu_1'), count: 1 }, ctx);
    const tomorrow = makeCtx(NOW + 24 * 3_600_000, 1);
    mustOk(s, { kind: 'shop_buy', shop: 'quay_phu', slot: slot(s, 'thienthu_1'), count: 1 }, tomorrow);
  });
});
