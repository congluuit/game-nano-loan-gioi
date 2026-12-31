// Dữ liệu trang phục hợp lệ, giá trong khoảng, validateSkins bắt lỗi, passSkinOf.
// Skin mùa 2 Chu Du Pháo Hoa Giao Thừa (gói 99.000) và Nhị Lang Thần Múa Lân (Pass mùa 2).
import { describe, expect, it } from 'vitest';
import { heroOrder, iapStoreId, items, onlineIap, passData, passSkinOf, productData, releaseAt, releaseData, skinData, skinDef, skinOfItem, skinsOfHero, skinTextOf, validateSkins } from '../src';
import type { SkinData } from '../src';

const check = (d: SkinData = skinData, p = productData) => validateSkins(p, passData, items, heroOrder, d);
const withSkin = (patch: Record<string, unknown>, i = 0): SkinData => ({
  ...skinData, skins: skinData.skins.map((s, k) => (k === i ? { ...s, ...patch } as typeof s : s))
});
const idx = (id: string) => skinData.skins.findIndex(s => s.id === id);

describe('trang phục', () => {
  it('validateSkins sạch', () => {
    expect(check()).toEqual([]);
  });

  it('giá gói skin trong khoảng 49.000 tới 199.000, mua một lần', () => {
    expect(skinData.price).toEqual({ min: 49000, max: 199000 });
    const shop = skinData.skins.filter(s => s.kind === 'shop');
    expect(shop.length).toBeGreaterThanOrEqual(2);
    for (const s of shop) {
      const p = productData.products.find(x => x.id === s.product)!;
      expect(p.kind).toBe('skin');
      expect(p.price).toBeGreaterThanOrEqual(49000);
      expect(p.price).toBeLessThanOrEqual(199000);
      expect(p.limit).toEqual({ n: 1, per: 'life' });
      expect(p.grants).toEqual([{ item: s.item, qty: 1 }]);
    }
  });

  it('tra cứu: theo id, theo tướng, theo vật phẩm, chữ', () => {
    expect(skinDef('lu_bo_chu_re')?.heroId).toBe('lu_bo');
    expect(skinDef('khong_co')).toBeUndefined();
    expect(skinsOfHero('na_tra').map(s => s.id)).toEqual(['na_tra_ruoc_den']);
    expect(skinOfItem('skin_gia_cat_luong_ong_do')?.id).toBe('gia_cat_luong_ong_do');
    expect(skinTextOf('khong_co').name).toBe('khong_co');
  });

  it('passSkinOf: mùa 1 là Na Tra Rước Đèn, mùa 2 là Nhị Lang Thần Múa Lân, mùa khác không có', () => {
    expect(passSkinOf(1)?.id).toBe('na_tra_ruoc_den');
    expect(passSkinOf(1)?.passFallback?.length).toBeGreaterThan(0);
    expect(passSkinOf(2)?.id).toBe('nhi_lang_than_mua_lan');
    expect(passSkinOf(2)?.passFallback).toEqual([{ item: 'kimcuong', qty: 500 }]);
    expect(passSkinOf(3)).toBeUndefined();
    expect(passSkinOf(0)).toBeUndefined();
  });

  it('Skin mùa 2 có gói, mã cửa hàng native, chữ, ngày bán theo release.json', () => {
    const cd = skinDef('chu_du_phao_hoa')!;
    expect(cd).toMatchObject({ heroId: 'chu_du', kind: 'shop', item: 'skin_chu_du_phao_hoa', product: 'skin_chu_du_phao_hoa' });
    const p = productData.products.find(x => x.id === cd.product)!;
    expect(p).toMatchObject({ kind: 'skin', price: 99000, limit: { n: 1, per: 'life' } });
    expect(onlineIap.products[cd.product!]?.kind).toBe('non_consumable');
    expect(iapStoreId(cd.product!, 'android')).toMatch(/^nxt_skin_/);
    expect(skinDef('nhi_lang_than_mua_lan')).toMatchObject({ heroId: 'nhi_lang_than', kind: 'pass', item: 'skin_nhi_lang_than_mua_lan', season: 2 });
    for (const id of ['chu_du_phao_hoa', 'nhi_lang_than_mua_lan']) {
      const t = skinTextOf(id);
      expect(t.name, id).not.toBe(id);
      expect(t.title && t.desc && t.quote, id).toBeTruthy();
      expect(releaseAt(releaseData, 'skin', id), id).toBe(Date.parse('2026-12-28T05:00:00+07:00'));
    }
    expect(releaseAt(releaseData, 'product', cd.product!)).toBe(Date.parse('2026-12-28T05:00:00+07:00'));
  });

  it('bắt lỗi tướng, vật phẩm, gói, mùa, màu', () => {
    const lb = idx('lu_bo_chu_re');
    const nt = idx('na_tra_ruoc_den');
    const tg = idx('thanh_giong_thuc_tinh');
    expect(check(withSkin({ heroId: 'khong_co' }, lb)).join()).toContain('không có tướng');
    expect(check(withSkin({ item: 'kimcuong' }, lb)).join()).toContain('cosmetic');
    expect(check(withSkin({ item: 'khong_co' }, lb)).join()).toContain('không có vật phẩm');
    expect(check(withSkin({ product: 'kc_60' }, lb)).join()).toContain('kind skin');
    expect(check(withSkin({ season: 0 }, nt)).join()).toContain('season hỏng');
    expect(check(withSkin({ passFallback: [] }, nt)).join()).toContain('passFallback');
    expect(check(withSkin({ item: 'skin_lu_bo' }, tg)).join()).toContain('awaken');
    expect(check(withSkin({ tint: 'red' }, lb)).join()).toContain('tint');
    expect(check(withSkin({ ultRamp: ['#000000', '#111111', '#222222', 'xanh'] }, lb)).join()).toContain('ultRamp');
    expect(check(withSkin({ ultRamp: ['#000000'] }, lb)).join()).toContain('ultRamp');
    const dup: SkinData = { ...skinData, skins: [...skinData.skins, skinData.skins[lb]!] };
    expect(check(dup).join()).toContain('trùng id');
  });

  it('bắt lỗi gói: giá ngoài khoảng, grants sai, thiếu limit life 1', () => {
    const pid = skinDef('gia_cat_luong_ong_do')!.product!;
    const patch = (q: Record<string, unknown>) => ({
      ...productData, products: productData.products.map(p => (p.id === pid ? { ...p, ...q } : p))
    });
    expect(check(skinData, patch({ price: 20000 })).join()).toContain('ngoài khoảng');
    expect(check(skinData, patch({ price: 299000 })).join()).toContain('ngoài khoảng');
    expect(check(skinData, patch({ grants: [{ item: 'kimcuong', qty: 1 }] })).join()).toContain('grants');
    expect(check(skinData, patch({ limit: { n: 2, per: 'life' } })).join()).toContain('limit life 1');
    expect(check(skinData, patch({ limit: undefined })).join()).toContain('limit life 1');
  });
});
