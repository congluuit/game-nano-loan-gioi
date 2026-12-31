// Chia nhóm thử nghiệm ổn định, áp bản KV, kiểm thân admin, ngưỡng Nạp Đầu theo nhóm (server cấp qua ctx.ext).
import { describe, expect, it } from 'vitest';
import { onlineExperiments, productData } from '@nxt/data';
import {
  CONTROL_VARIANT, EXPERIMENT_IDS, checkExperimentVariants, checkExperimentsOverride, experimentActive, experimentBucket, experimentDefaults,
  experimentTag, experimentTags, firstTopupMinPrice, freshState, hash32, makeCtx, mergeExperiments, pickVariant, resolveVariant, topupView, tutorialSkip
} from '../src';
import type { Ctx, ExperimentDef, PlayerState } from '../src';
import { mustOk } from './helpers';

const T = Date.UTC(2026, 10, 4, 3, 0, 0);
const ids = (n: number) => Array.from({ length: n }, (_, i) => `player-${i.toString(36)}-${(i * 7919) % 1000}`);
const on = (def: ExperimentDef, weights: Record<string, number>, round = def.round): ExperimentDef => ({
  ...def, enabled: true, startAt: null, endAt: null, round, variants: def.variants.map(v => ({ ...v, weight: weights[v.id] ?? 0 }))
});

describe('data thử nghiệm', () => {
  it('đủ hai thử nghiệm, biến thể đầu là control, id hợp khuôn tag của phễu', () => {
    const d = experimentDefaults();
    for (const id of EXPERIMENT_IDS) {
      expect(d[id].variants[0]!.id).toBe(CONTROL_VARIANT);
      expect(new Set(d[id].variants.map(v => v.id)).size).toBe(d[id].variants.length);
      for (const v of d[id].variants) expect(`${id}=${v.id}`).toMatch(/^[a-z0-9_]{1,32}=[A-Za-z0-9_-]{1,32}$/);
    }
    expect(d.tutorial.variants.length).toBe(2);
    expect(d.first_topup_price.variants.length).toBe(2);
  });

  it('giá nạp đầu: biến thể không control có minPrice khác control và không thấp hơn gói rẻ nhất', () => {
    const cheapest = Math.min(...productData.products.map(p => p.price));
    for (const v of onlineExperiments.experiments.first_topup_price.variants.slice(1)) {
      expect(v.minPrice).toBeGreaterThanOrEqual(cheapest);
      expect(v.minPrice).not.toBe(productData.firstTopup.minPrice);
    }
  });
});

describe('chia nhóm', () => {
  it('băm ổn định qua các lần chạy (đổi hàm băm là xáo người đã chia ở round mới)', () => {
    expect(hash32('')).toBe(hash32(''));
    expect(hash32('abc')).toBe(482950588);
    expect(experimentBucket('p1', 'tutorial', 1)).toBe(experimentBucket('p1', 'tutorial', 1));
    expect(experimentBucket('p1', 'tutorial', 1)).not.toBe(experimentBucket('p1', 'tutorial', 2));
  });

  it('tỷ lệ theo trọng số, hai thử nghiệm độc lập', () => {
    const t = on(experimentDefaults().tutorial, { control: 30, ngan: 70 });
    const players = ids(20_000);
    const ngan = players.filter(p => pickVariant(t, experimentBucket(p, 'tutorial', 1)) === 'ngan').length / players.length;
    expect(ngan).toBeGreaterThan(0.68);
    expect(ngan).toBeLessThan(0.72);
    // Cùng người ở thử nghiệm khác không dính nhóm: tỷ lệ "ngan và cao" gần tích hai tỷ lệ.
    const f = on(experimentDefaults().first_topup_price, { control: 50, cao: 50 });
    const both = players.filter(p => pickVariant(t, experimentBucket(p, 'tutorial', 1)) === 'ngan' && pickVariant(f, experimentBucket(p, 'first_topup_price', 1)) === 'cao').length / players.length;
    expect(Math.abs(both - ngan * 0.5)).toBeLessThan(0.02);
  });

  it('trọng số 0 không ai vào, tổng 0 là control', () => {
    const t = on(experimentDefaults().tutorial, { control: 0, ngan: 5 });
    expect(ids(500).every(p => pickVariant(t, experimentBucket(p, 'tutorial', 1)) === 'ngan')).toBe(true);
    expect(pickVariant(on(t, {}), 123)).toBe(CONTROL_VARIANT);
  });

  it('người đã chia giữ nhóm khi đổi trọng số; người mới theo trọng số mới; tăng round thì chia lại', () => {
    const before = on(experimentDefaults().tutorial, { control: 100, ngan: 0 });
    const after = on(before, { control: 0, ngan: 100 });
    const old = 'nguoi-cu';
    const first = resolveVariant('tutorial', before, old, undefined, T);
    expect(first).toEqual({ variant: 'control', write: true });
    const stored = { variant: first.variant!, round: before.round };
    expect(resolveVariant('tutorial', after, old, stored, T)).toEqual({ variant: 'control', write: false });
    expect(resolveVariant('tutorial', after, 'nguoi-moi', undefined, T)).toEqual({ variant: 'ngan', write: true });
    const bumped = { ...after, round: before.round + 1 };
    expect(resolveVariant('tutorial', bumped, old, stored, T)).toEqual({ variant: 'ngan', write: true });
    // Biến thể đã ghi không còn trong data: chia lại.
    expect(resolveVariant('tutorial', after, old, { variant: 'da_bo', round: before.round }, T)).toEqual({ variant: 'ngan', write: true });
  });

  it('tắt, chưa tới ngày, quá ngày: không chia, không ghi', () => {
    const t = on(experimentDefaults().tutorial, { control: 1, ngan: 1 });
    expect(resolveVariant('tutorial', { ...t, enabled: false }, 'p', undefined, T)).toEqual({ variant: null, write: false });
    expect(experimentActive({ ...t, startAt: T + 1 }, T)).toBe(false);
    expect(experimentActive({ ...t, endAt: T }, T)).toBe(false);
    expect(experimentActive({ ...t, startAt: T, endAt: T + 1 }, T)).toBe(true);
    expect(resolveVariant('tutorial', { ...t, endAt: T }, 'p', { variant: 'ngan', round: t.round }, T).variant).toBeNull();
  });
});

describe('bản KV của admin', () => {
  it('mergeExperiments chỉ thay trường admin sửa, giữ tham số biến thể của data', () => {
    const base = experimentDefaults();
    const m = mergeExperiments(base, { first_topup_price: { enabled: true, startAt: 5, endAt: null, round: 3, weights: { cao: 90 } } });
    expect(m.first_topup_price).toMatchObject({ enabled: true, startAt: 5, endAt: null, round: 3 });
    expect(m.first_topup_price.variants.map(v => v.weight)).toEqual([base.first_topup_price.variants[0]!.weight, 90]);
    expect(m.first_topup_price.variants[1]!.minPrice).toBe(base.first_topup_price.variants[1]!.minPrice);
    expect(m.tutorial).toEqual(base.tutorial);
    expect(mergeExperiments(base, null)).toEqual(base);
  });

  it('checkExperimentsOverride từ chối thân hỏng', () => {
    const good = { enabled: true, startAt: null, endAt: null, round: 1, weights: { control: 1, ngan: 1 } };
    expect(checkExperimentsOverride({ tutorial: good }).ok).toBe(true);
    expect(checkExperimentsOverride({}).ok).toBe(true);
    const bad = (raw: unknown) => {
      const r = checkExperimentsOverride(raw);
      return r.ok ? '' : r.error;
    };
    expect(bad([])).not.toBe('');
    expect(bad({ khong_co: good })).toContain('khong_co');
    expect(bad({ tutorial: { ...good, enabled: 'yes' } })).toContain('enabled');
    expect(bad({ tutorial: { ...good, round: 0 } })).toContain('round');
    expect(bad({ tutorial: { ...good, startAt: 10, endAt: 5 } })).toContain('kết thúc');
    expect(bad({ tutorial: { ...good, weights: { la: 1 } } })).toContain('la');
    expect(bad({ tutorial: { ...good, weights: { control: -1 } } })).toContain('trọng số');
    expect(bad({ tutorial: { ...good, weights: { control: 0, ngan: 0 } } })).toContain('tổng trọng số');
    expect(bad({ tutorial: { ...good, enabled: false, weights: { control: 0, ngan: 0 } } })).toBe('');
  });

  it('checkExperimentVariants bỏ thử nghiệm và biến thể lạ', () => {
    expect(checkExperimentVariants({ tutorial: 'ngan', first_topup_price: 'la', khac: 'x' })).toEqual({ tutorial: 'ngan' });
    expect(checkExperimentVariants(null)).toEqual({});
  });
});

describe('tag số liệu và tham số biến thể', () => {
  it('tag dạng exp:<id>=<biến thể>, theo thứ tự EXPERIMENT_IDS', () => {
    expect(experimentTag('tutorial', 'ngan')).toBe('exp:tutorial=ngan');
    expect(experimentTags({ first_topup_price: 'cao', tutorial: 'control' })).toEqual(['exp:tutorial=control', 'exp:first_topup_price=cao']);
    expect(experimentTags(undefined)).toEqual([]);
  });

  it('tutorialSkip: control chỉ bỏ ba bước quảng cáo, ngan bỏ thêm bước theo data', () => {
    const ads = ['ad_open', 'pin_demo', 'pin_play'];
    expect(tutorialSkip(undefined)).toEqual(ads);
    expect(tutorialSkip('control')).toEqual(ads);
    expect(tutorialSkip('ngan')).toEqual([...ads, 'formation_lit']);
  });
});

describe('Nạp Đầu theo nhóm giá (server quyết qua ctx.ext)', () => {
  const content = makeCtx(T).content;
  const high = onlineExperiments.experiments.first_topup_price.variants.find(v => v.id === 'cao')!.minPrice!;
  const paidCtx = (experiments?: Record<string, string>): Ctx => ({ ...makeCtx(T, 1, false, undefined, () => true), ...(experiments ? { ext: { experiments } } : {}) });
  const fresh = (): PlayerState => ({ ...freshState(T), campaign: { ...freshState(T).campaign, cleared: 20 } });

  it('firstTopupMinPrice: thiếu nhóm hay control theo products.json', () => {
    expect(firstTopupMinPrice(content, undefined)).toBe(productData.firstTopup.minPrice);
    expect(firstTopupMinPrice(content, { first_topup_price: 'control' })).toBe(productData.firstTopup.minPrice);
    expect(firstTopupMinPrice(content, { first_topup_price: 'cao' })).toBe(high);
    expect(firstTopupMinPrice(content, { first_topup_price: 'la' })).toBe(productData.firstTopup.minPrice);
  });

  it('nhóm cao: gói 25.000 chưa mở, đủ ngưỡng mới mở; control mở ngay', () => {
    const one = mustOk(fresh(), { kind: 'grant_product', product: 'kc_60' }, paidCtx({ first_topup_price: 'cao' }));
    expect(one.state.entitlements.paid).toBe(25_000);
    expect(one.state.entitlements.firstTopup).toBe(0);
    let s = one.state;
    let n = 1;
    while (s.entitlements.paid < high) {
      s = mustOk(s, { kind: 'grant_product', product: 'kc_60' }, paidCtx({ first_topup_price: 'cao' })).state;
      n++;
    }
    expect(n).toBeGreaterThan(1);
    expect(s.entitlements.firstTopup).toBe(1);
    expect(mustOk(fresh(), { kind: 'grant_product', product: 'kc_60' }, paidCtx({ first_topup_price: 'control' })).state.entitlements.firstTopup).toBe(1);
    expect(mustOk(fresh(), { kind: 'grant_product', product: 'kc_60' }, paidCtx()).state.entitlements.firstTopup).toBe(1);
  });

  it('topupView hiện đúng ngưỡng theo nhóm', () => {
    expect(topupView(fresh(), { now: T, content }).firstTopup.minPrice).toBe(productData.firstTopup.minPrice);
    expect(topupView(fresh(), { now: T, content, ext: { experiments: { first_topup_price: 'cao' } } }).firstTopup.minPrice).toBe(high);
  });
});
