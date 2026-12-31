// Lệnh skin_equip, sở hữu (vật phẩm, thức tỉnh), Phòng Thay Đồ, mua gói skin, skin cuối pass, save cũ.
import { describe, expect, it } from 'vitest';
import { passSkinOf, skinDef } from '@nxt/data';
import { freshState, heroInput, makeCtx, migrate, passView, skinOf, skinOwned, skinsView, topupView } from '../src';
import type { Ctx, PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { passSkinSlot, skinOfProduct } from '../src/reducers/skin';
import { expectNoNegative, legacyRoster, mustFail, mustOk, withItems } from './helpers';

const HOUR = 3600_000;
/** 10:00 giờ Việt Nam, trong mùa pass 1. */
const T = Date.UTC(2026, 10, 3, 3, 0, 0);
const ctx = makeCtx(T);
const content = ctx.content;
const paid = (now = T): Ctx => makeCtx(now, 1, false, undefined, () => true);
const dev = (now = T): Ctx => makeCtx(now, 1, true);

/** Save cựu (12 tướng gốc) thêm Na Tra, đã qua ải 200 cho mọi tính năng mở. */
function base(): PlayerState {
  const s = legacyRoster(freshState(T));
  return { ...s, heroes: { ...s.heroes, na_tra: freshHero('na_tra') }, campaign: { ...s.campaign, cleared: 200 } };
}
const LB = 'lu_bo_chu_re';
const GCL = 'gia_cat_luong_ong_do';
const NT = 'na_tra_ruoc_den';
const TG = 'thanh_giong_thuc_tinh';
const give = (s: PlayerState, skin: string) => withItems(s, { [skinDef(skin)!.item!]: 1 });
const equip = (s: PlayerState, heroId: string, skinId: string | null) => mustOk(s, { kind: 'skin_equip', heroId, skinId }, ctx);
const equipFail = (s: PlayerState, heroId: string, skinId: string | null) => mustFail(s, { kind: 'skin_equip', heroId, skinId }, ctx);

describe('skin_equip', () => {
  it('mặc skin đã có, đổi meta, heroInput ghi skin, cởi về hình gốc', () => {
    const s = give(base(), LB);
    const r = equip(s, 'lu_bo', LB);
    expect(r.result.meta).toEqual({ skin: LB });
    expect(r.result.reward).toEqual([]);
    expect(r.result.cost).toEqual([]);
    expect(r.state.items[skinDef(LB)!.item!]).toBe(1);
    expect(skinOf(r.state, 'lu_bo')).toBe(LB);
    expect(heroInput(r.state, 'lu_bo', 0, content).skin).toBe(LB);
    expect(heroInput(s, 'lu_bo', 0, content).skin).toBeUndefined();
    const off = equip(r.state, 'lu_bo', null);
    expect(off.result.meta).toEqual({ skin: '' });
    expect(off.state.skins?.equipped).toEqual({});
    expect(skinOf(off.state, 'lu_bo')).toBeUndefined();
    expectNoNegative(off.state);
  });

  it('từ chối: chưa có tướng, skin không có, skin tướng khác, chưa có skin, đang mặc rồi, cởi khi đang hình gốc', () => {
    const s = give(give(base(), LB), NT);
    expect(equipFail(s, 'khong_co', LB)).toContain('Chưa có tướng');
    const noNaTra = { ...s, heroes: Object.fromEntries(Object.entries(s.heroes).filter(([k]) => k !== 'na_tra')) };
    expect(equipFail(noNaTra, 'na_tra', NT)).toContain('Chưa có tướng');
    expect(equipFail(s, 'lu_bo', 'khong_co')).toContain('Không có trang phục');
    expect(equipFail(s, 'lu_bo', GCL)).toContain('không thuộc tướng');
    expect(equipFail(s, 'gia_cat_luong', GCL)).toContain('Chưa có');
    expect(equipFail(s, 'thanh_giong', TG)).toContain('Thức Tỉnh');
    expect(equipFail(s, 'lu_bo', null)).toContain('hình gốc');
    const on = equip(s, 'lu_bo', LB).state;
    expect(equipFail(on, 'lu_bo', LB)).toContain('Đang mặc');
    expect(equipFail(s, 'lu_bo', 42 as unknown as string)).toContain('không hợp lệ');
  });

  it('mặc nhiều tướng giữ khóa của nhau; mất sở hữu thì skinOf bỏ qua, cởi vẫn xóa khóa cũ', () => {
    const s = give(give(base(), LB), GCL);
    const two = equip(equip(s, 'lu_bo', LB).state, 'gia_cat_luong', GCL).state;
    expect(two.skins?.equipped).toEqual({ lu_bo: LB, gia_cat_luong: GCL });
    const lost = withItems(two, { [skinDef(LB)!.item!]: 0 });
    expect(skinOf(lost, 'lu_bo')).toBeUndefined();
    expect(heroInput(lost, 'lu_bo', 0, content).skin).toBeUndefined();
    expect(equip(lost, 'lu_bo', null).state.skins?.equipped).toEqual({ gia_cat_luong: GCL });
  });
});

describe('sở hữu skin thức tỉnh', () => {
  it('Thánh Gióng thức tỉnh bằng lệnh awaken thì có skin, mặc được', () => {
    const p = content.progression.awaken;
    let s = base();
    s = { ...s, heroes: { ...s.heroes, thanh_giong: { ...s.heroes['thanh_giong']!, star: p.star } } };
    s = withItems(s, Object.fromEntries(p.cost.map(c => [c.item, c.qty])));
    expect(skinOwned(s, TG)).toBe(false);
    const row = skinsView(s, 'thanh_giong', content)[0]!;
    expect(row).toMatchObject({ owned: false, how: 'awaken', awakenStar: p.star, starReady: true, price: 0, season: 0 });
    const lowStar = { ...s, heroes: { ...s.heroes, thanh_giong: { ...s.heroes['thanh_giong']!, star: p.star - 1 } } };
    expect(skinsView(lowStar, 'thanh_giong', content)[0]!.starReady).toBe(false);
    const aw = mustOk(s, { kind: 'awaken', heroId: 'thanh_giong' }, ctx).state;
    expect(skinOwned(aw, TG)).toBe(true);
    expect(skinsView(aw, 'thanh_giong', content)[0]).toMatchObject({ owned: true, how: '' });
    expect(skinOf(equip(aw, 'thanh_giong', TG).state, 'thanh_giong')).toBe(TG);
  });
});

describe('skinsView', () => {
  it('giá theo products.json, cách có theo kind, mùa pass, cờ đang mặc', () => {
    const s = base();
    const lb = skinsView(s, 'lu_bo', content);
    expect(lb.map(r => r.def.id)).toEqual([LB]);
    const price = content.products.products.find(p => p.id === skinDef(LB)!.product)!.price;
    expect(lb[0]).toMatchObject({ owned: false, equipped: false, how: 'shop', price, heroOwned: true, season: 0, awakenStar: 0, starReady: false });
    expect(skinsView(s, 'na_tra', content)[0]).toMatchObject({ how: 'pass', season: 1, price: 0 });
    const on = equip(give(s, LB), 'lu_bo', LB).state;
    expect(skinsView(on, 'lu_bo', content)[0]).toMatchObject({ owned: true, equipped: true, how: '' });
    expect(skinsView(on, 'lu_bo')[0]!.price).toBe(price); // content mặc định
    expect(skinsView(s, 'tao_thao', content)).toEqual([]);
  });
});

describe('mua gói skin', () => {
  it('grant_product cấp vật phẩm skin, lần hai bị chặn, topupView có gói skin và cờ sở hữu', () => {
    const s = base();
    const pid = skinDef(GCL)!.product!;
    expect(skinOfProduct(pid)?.id).toBe(GCL);
    const v0 = topupView(s, { now: T, content }).products.filter(p => p.def.kind === 'skin');
    expect(v0.map(p => p.def.id).sort()).toEqual([skinDef(GCL)!.product, skinDef(LB)!.product].sort());
    expect(v0.find(p => p.def.id === pid)).toMatchObject({ available: true, skin: { id: GCL, heroId: 'gia_cat_luong', owned: false } });
    expect(mustFail(s, { kind: 'grant_product', product: pid }, ctx)).toContain('Chưa thanh toán');
    const r = mustOk(s, { kind: 'grant_product', product: pid }, paid());
    expect(r.state.items[skinDef(GCL)!.item!]).toBe(1);
    expect(skinOwned(r.state, GCL)).toBe(true);
    expect(r.state.entitlements.paid).toBe(s.entitlements.paid + 49000);
    expect(skinOf(r.state, 'gia_cat_luong')).toBeUndefined(); // không tự mặc
    expect(mustFail(r.state, { kind: 'grant_product', product: pid }, paid(T + 400 * 24 * HOUR))).toContain('Đã mua rồi');
    const v1 = topupView(r.state, { now: T, content }).products.find(p => p.def.id === pid)!;
    expect(v1).toMatchObject({ available: false, left: 0, skin: { owned: true } });
    expect(topupView(s, { now: T, content }).products.find(p => p.def.id === 'kc_60')!.skin).toBeUndefined();
  });

  it('đã có skin từ nguồn khác thì không bán nữa', () => {
    const s = give(base(), LB);
    const pid = skinDef(LB)!.product!;
    expect(mustFail(s, { kind: 'grant_product', product: pid }, paid())).toContain('Đã có trang phục');
    expect(topupView(s, { now: T, content }).products.find(p => p.def.id === pid)).toMatchObject({ available: false, block: 'Đã có trang phục này' });
  });
});

describe('skin cuối pass', () => {
  const levels = content.pass.levels;
  const maxPass = (s: PlayerState, premium: boolean) =>
    mustOk(s, { kind: 'dev_set_pass', exp: levels * content.pass.expPerLevel, premium }, dev()).state;

  it('mùa 1 cấp cuối nhánh trả phí thêm Na Tra Rước Đèn', () => {
    expect(passSkinOf(1)?.id).toBe(NT);
    const s = maxPass(base(), true);
    const v = passView(s, { now: T, content });
    expect(v.skin).toMatchObject({ level: levels, owned: false, reward: [{ item: skinDef(NT)!.item, qty: 1 }] });
    expect(v.levels[levels - 1]!.premium.some(x => x.item === skinDef(NT)!.item)).toBe(true);
    expect(v.levels[levels - 2]!.premium.some(x => x.item === skinDef(NT)!.item)).toBe(false);
    const r = mustOk(s, { kind: 'pass_claim', level: levels }, ctx);
    expect(r.result.reward).toContainEqual({ item: skinDef(NT)!.item, qty: 1 });
    expect(skinOwned(r.state, NT)).toBe(true);
    // Sau khi nhận, ô vẫn hiện vật phẩm skin chứ không hiện quà dự phòng.
    expect(passView(r.state, { now: T, content }).skin).toMatchObject({ owned: false, reward: [{ item: skinDef(NT)!.item, qty: 1 }] });
    expectNoNegative(r.state);
  });

  it('nhánh miễn phí không có skin; nhận cả loạt cũng có đúng 1 skin', () => {
    const free = mustOk(maxPass(base(), false), { kind: 'pass_claim' }, ctx);
    expect(skinOwned(free.state, NT)).toBe(false);
    const all = mustOk(maxPass(base(), true), { kind: 'pass_claim' }, ctx);
    expect(all.state.items[skinDef(NT)!.item!]).toBe(1);
  });

  it('đã có skin thì thay bằng quà dự phòng', () => {
    const s = maxPass(give(base(), NT), true);
    const fb = skinDef(NT)!.passFallback!;
    expect(passView(s, { now: T, content }).skin).toMatchObject({ owned: true, reward: fb });
    const before = s.items[fb[0]!.item] ?? 0;
    const r = mustOk(s, { kind: 'pass_claim', level: levels }, ctx);
    expect(r.state.items[skinDef(NT)!.item!]).toBe(1);
    const plain = mustOk(maxPass(base(), true), { kind: 'pass_claim', level: levels }, ctx);
    const plainGain = (plain.state.items[fb[0]!.item] ?? 0) - (base().items[fb[0]!.item] ?? 0);
    expect((r.state.items[fb[0]!.item] ?? 0) - before).toBe(plainGain + fb[0]!.qty);
  });

  it('mùa không có skin thì không thêm gì', () => {
    expect(passSkinSlot(base(), 3, levels)).toBeUndefined();
    expect(passSkinSlot(base(), 0, levels)).toBeUndefined();
  });
});

describe('save cũ', () => {
  it('thiếu nhánh skins vẫn chạy: view, heroInput, mặc, migrate không vỡ', () => {
    const s = give(base(), LB);
    const { skins: _x, ...noSkins } = s;
    void _x;
    const old = noSkins as PlayerState;
    expect(old.skins).toBeUndefined();
    expect(skinOf(old, 'lu_bo')).toBeUndefined();
    expect(skinsView(old, 'lu_bo', content)[0]!.equipped).toBe(false);
    expect(heroInput(old, 'lu_bo', 0, content).skin).toBeUndefined();
    expect(equipFail(old, 'lu_bo', null)).toContain('hình gốc');
    const on = equip(old, 'lu_bo', LB).state;
    expect(on.skins).toEqual({ equipped: { lu_bo: LB } });
    const loaded = migrate(JSON.parse(JSON.stringify(old)), T);
    expect(skinOf(loaded, 'lu_bo')).toBeUndefined();
    expect(skinOwned(loaded, LB)).toBe(true);
  });

  // Migrate giữ nhánh skins (lọc skin lạ, skin không thuộc tướng).
  it('migrate giữ skin đang mặc, bỏ khóa hỏng', () => {
    const on = equip(give(base(), LB), 'lu_bo', LB).state;
    const raw = JSON.parse(JSON.stringify(on));
    raw.skins.equipped.na_tra = LB;
    raw.skins.equipped.gia_cat_luong = 'khong_co';
    const loaded = migrate(raw, T);
    expect(skinOf(loaded, 'lu_bo')).toBe(LB);
    expect(loaded.skins?.equipped).toEqual({ lu_bo: LB });
    expect(migrate({ ...raw, skins: 'hong' }, T).skins).toBeUndefined();
    expect(skinOf(loaded, 'lu_bo')).toBe(LB);
  });
});
