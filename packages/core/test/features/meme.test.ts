import { greetingById, guildData, profileData, shopById, stickerData } from '@nxt/data';
import { describe, expect, it } from 'vitest';
import {
  activeFlag, activeGreeting, canUseSticker, defaultContent, grantCosmetic, migrate, ownedStickers, shopView, type PlayerState
} from '../../src';
import { mustFail, mustOk, setup, withItems } from '../helpers';

const content = defaultContent();
const shop = shopById['tiem_meme']!;
const slotOf = (id: string) => shop.pool.findIndex(g => g.id === id);
const buy = (id: string, count?: number) => ({ kind: 'shop_buy' as const, shop: 'tiem_meme', slot: slotOf(id), ...(count ? { count } : {}) });
const at = (stage: number, tickets: number, s = setup()) => ({
  ...s, state: { ...withItems(s.state, { meme_ticket: tickets }), campaign: { ...s.state.campaign, cleared: stage } } as PlayerState
});

describe('Tiệm Meme', () => {
  it('mở ở ải 30, bày đủ 30 sticker, 6 câu chào, 6 cờ, 6 khung', () => {
    const early = at(29, 5);
    mustFail(early.state, buy('mat_ma'), early.ctx);
    const { state, ctx } = at(30, 5);
    expect(shopView(state, 'tiem_meme', { now: ctx.now, content })!.offers).toHaveLength(48);
  });

  it('mua trừ vé, cấp đồ, mua lại hay mua hai cái bị từ chối, sang tuần vẫn vậy', () => {
    const { state, ctx } = at(30, 5);
    mustFail(state, buy('mat_ma', 2), ctx);
    const r = mustOk(state, buy('mat_ma'), ctx);
    expect(r.state.items).toMatchObject({ meme_ticket: 4, stk_mat_ma: 1 });
    expect(mustFail(r.state, buy('mat_ma'), ctx)).toContain('đã có');
    const later = setup({ now: ctx.now + 30 * 86_400_000 }).ctx;
    expect(mustFail(r.state, buy('mat_ma'), later)).toContain('đã có');
  });

  it('thiếu vé thì không mua được; đồ nhận từ nguồn khác cũng không bán lại', () => {
    const { state, ctx } = at(30, 3);
    mustFail(state, buy('co_tra_sua'), ctx);
    const given = grantCosmetic(state, 'stk_duyet', ctx);
    if (!given.ok) throw new Error(given.error);
    expect(given.reward).toEqual([{ item: 'stk_duyet', qty: 1 }]);
    expect(mustFail(given.state, buy('duyet'), ctx)).toContain('đã có');
    const again = grantCosmetic(given.state, 'stk_duyet', ctx);
    expect(again).toMatchObject({ ok: true, reward: [] });
    expect(grantCosmetic(state, 'vang', ctx).ok).toBe(false);
  });

  // Nguồn vé: 15 chương mỗi chương 1 (một lần), rồi khoảng 1 vé mỗi tuần từ Xin Xăm và 3 vé từ các chế độ khác.
  it('giá: vé chương đầu mua được sticker ngay, gom hết tiệm mất 4 đến 6 tháng', () => {
    const cost = shop.pool.reduce((n, g) => n + g.price.qty, 0);
    expect(cost).toBe(30 * 1 + 6 * 2 + 6 * 4 + 6 * 6);
    expect(shop.pool.every(g => g.price.item === 'meme_ticket')).toBe(true);
    const weeks = (cost - 15 * content.economy.story.chapterEndTickets) / 4;
    expect(weeks).toBeGreaterThan(16);
    expect(weeks).toBeLessThan(26);
  });
});

describe('cờ, câu chào, sticker, khung', () => {
  it('đeo khi sở hữu, gỡ bằng id rỗng, món chưa có hay không tồn tại bị từ chối', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'set_profile_flag', id: 'tra_sua' }, ctx);
    const own = withItems(state, { co_tra_sua: 1, chao_moi_tra: 1 });
    mustFail(own, { kind: 'set_profile_flag', id: 'khong_co' }, ctx);
    let s = mustOk(own, { kind: 'set_profile_flag', id: 'tra_sua' }, ctx).state;
    s = mustOk(s, { kind: 'set_profile_greeting', id: 'moi_tra' }, ctx).state;
    expect([activeFlag(s), activeGreeting(s)]).toEqual(['tra_sua', 'moi_tra']);
    expect(greetingById('moi_tra')!.text).toBeTruthy();
    expect(activeFlag({ ...s, items: {} })).toBeUndefined();
    s = mustOk(s, { kind: 'set_profile_flag', id: '' }, ctx).state;
    expect(s.meme).toEqual({ greeting: 'moi_tra' });
  });

  it('khung Tiệm Meme đeo được sau khi có vật phẩm', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'set_profile', frame: 'tre_dan' }, ctx);
    expect(mustOk(withItems(state, { khung_tre_dan: 1 }), { kind: 'set_profile', frame: 'tre_dan' }, ctx).state.profile.frame).toBe('tre_dan');
  });

  it('sticker bang ai cũng gửi được, sticker tiệm phải có', () => {
    const { state } = setup();
    expect(canUseSticker(state, guildData.stickers[0]!)).toBe(true);
    expect(canUseSticker(state, 'mat_ma')).toBe(false);
    const own = withItems(state, { stk_mat_ma: 1 });
    expect(canUseSticker(own, 'mat_ma')).toBe(true);
    expect(ownedStickers(own).map(s => s.id)).toEqual(['mat_ma']);
    expect(canUseSticker(own, 'khong_co')).toBe(false);
  });

  it('save hỏng: bỏ nhánh lạ, giữ phần đúng', () => {
    const { state, ctx } = setup();
    const load = (meme: unknown) => migrate(JSON.parse(JSON.stringify({ ...state, meme })), ctx.now).meme;
    expect(load({ flag: 'tra_sua', greeting: 5 })).toEqual({ flag: 'tra_sua' });
    for (const bad of ['x', 3, [], null, { flag: 'la' }]) expect(load(bad)).toBeUndefined();
  });

  it('mỗi món trang trí của hồ sơ và sticker có đúng một chỗ bán', () => {
    const want = [
      ...stickerData.stickers.map(s => s.item), ...profileData.flags.map(f => f.item), ...profileData.greetings.map(g => g.item)
    ];
    for (const item of want) expect([...shop.pool, ...shopById['can_nao']!.pool].filter(g => g.item === item), item).toHaveLength(1);
  });
});
