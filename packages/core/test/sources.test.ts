import { describe, expect, it } from 'vitest';
import { itemSources } from '../src';
import type { PlayerState } from '../src';
import { setup } from './helpers';

const at = (state: PlayerState, cleared: number): PlayerState => ({ ...state, campaign: { ...state.campaign, cleared } });

describe('itemSources (nút Đi lấy)', () => {
  const { state, ctx } = setup();
  const c = ctx.content;
  const dungeonOf = (item: string) => c.dungeons.dungeons.find(d => d.tiers.some(t => t.reward.some(r => r.item === item)))!;

  it('kinh nghiệm: phó bản có thưởng kinh nghiệm đứng đầu khi đã mở, chưa mở thì nguồn đã mở lên trước', () => {
    const d = dungeonOf('kinhnghiem');
    const late = itemSources('kinhnghiem', at(state, c.maxStage), c);
    expect(late[0]).toMatchObject({ kind: 'dungeon', id: d.id, unlocked: true });
    const early = itemSources('kinhnghiem', at(state, 0), c);
    expect(early[0]!.unlocked).toBe(true);
    expect(early.find(s => s.kind === 'dungeon')!.unlocked).toBe(false);
    expect(early.some(s => s.kind === 'idle')).toBe(true);
  });

  it('mọi vật phẩm thưởng của phó bản và hàng cố định của cửa hàng đều có nguồn trỏ đúng', () => {
    for (const d of c.dungeons.dungeons) {
      for (const t of d.tiers) for (const r of [...t.reward, ...(t.drops ?? [])]) {
        expect(itemSources(r.item, state, c).some(s => s.kind === 'dungeon' && s.id === d.id), `${d.id} ${r.item}`).toBe(true);
      }
    }
    for (const s of c.shops.shops) {
      for (const g of s.pool) if (g.item) expect(itemSources(g.item, state, c).some(x => x.kind === 'shop' && x.id === s.id), `${s.id} ${g.item}`).toBe(true);
    }
  });

  it('mảnh tướng: chiêu mộ trước, cửa hàng bán mảnh cùng bậc sau; tướng chỉ ở banner giới hạn không có cửa hàng', () => {
    const hero = c.heroOrder.find(id => !c.gacha.limitedOnly.includes(id) && c.sim.heroes[id]!.rarity === 'SSR')!;
    const all = itemSources(`manh_${hero}`, at(state, c.maxStage), c);
    expect(all[0]!.kind).toBe('summon');
    expect(all.some(s => s.kind === 'shop')).toBe(true);
    const limited = c.gacha.limitedOnly[0];
    if (limited) expect(itemSources(`manh_${limited}`, state, c).some(s => s.kind === 'shop')).toBe(false);
  });

  it('Huy Chương Bang Chiến trỏ tới Bang chiến, mở theo ải mở tính năng; kim cương không có nguồn Bang chiến', () => {
    const cur = 'huy_bangchien';
    const open = itemSources(cur, at(state, c.maxStage), c);
    expect(open[0]).toEqual({ kind: 'guild_war', id: 'guild_war', feature: 'guild_war', unlocked: true });
    expect(itemSources(cur, at(state, 0), c).find(s => s.kind === 'guild_war')!.unlocked).toBe(false);
    expect(itemSources('kimcuong', at(state, c.maxStage), c).some(s => s.kind === 'guild_war')).toBe(false);
  });

  it('Trợ Cấp Thôi Việc trỏ tới Phòng Nhân Sự, vật phẩm khác thì không', () => {
    expect(itemSources('tro_cap', at(state, c.maxStage), c)).toEqual([{ kind: 'retire', id: 'retire', feature: 'shop', unlocked: true }]);
    expect(itemSources('vang', state, c).some(s => s.kind === 'retire')).toBe(false);
  });

  it('kim cương trỏ tới nhiệm vụ; vật phẩm không có nguồn trả rỗng', () => {
    expect(itemSources('kimcuong', state, c)[0]!.kind).toBe('quests');
    expect(itemSources('vip_exp', state, c)).toEqual([]);
  });
});
