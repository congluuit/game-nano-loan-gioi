// Quà đăng nhập: claim_login qua lịch 7 ngày, lịch tháng 28 ngày lặp lại, ô tặng tướng, ô chọn SSR; loginStatus.
import { describe, expect, it } from 'vitest';
import { defaultContent, loginStatus, makeCtx } from '../src';
import type { HeroId, PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { expectNoNegative, mustFail, mustOk, NOW, setup } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const content = defaultContent();
const { week, month } = content.login;
const dupe = content.gacha.dupeShards;

/** Ctx của ngày thứ i (0 là NOW, 10:00 giờ Việt Nam). */
const dayCtx = (i: number) => makeCtx(NOW + i * DAY, 1);
const status = (s: PlayerState, i: number) => loginStatus(s, { now: NOW + i * DAY, content });

/** Nhận liên tiếp n ngày bắt đầu từ ngày from; ô có pick thì chọn pick. */
function claimDays(state: PlayerState, from: number, n: number, pick?: HeroId) {
  let s = state;
  for (let i = 0; i < n; i++) s = mustOk(s, { kind: 'claim_login', ...(pick ? { pick } : {}) }, dayCtx(from + i)).state;
  return s;
}

describe('claim_login: lịch 7 ngày', () => {
  it('ngày 1 nhận phù Thiên Thư x3, phát login_claimed', () => {
    const { state } = setup();
    const r = mustOk(state, { kind: 'claim_login' }, dayCtx(0));
    expect(r.result.reward).toEqual([{ item: 'phu_thienthu', qty: 3 }]);
    expect(r.state.items['phu_thienthu']).toBe((state.items['phu_thienthu'] ?? 0) + 3);
    expect(r.state.login).toEqual({ day: 1, lastLoginDate: '2026-11-01', monthDay: 0, cycles: 0 });
    expect(r.result.events).toContainEqual({ type: 'login_claimed', n: 1, tags: { phase: 'week', day: 1 } });
    expect(r.result.meta).toEqual({ phase: 'week', day: 1 });
    expect(r.result.gacha).toBeUndefined();
  });

  it('nhận hai lần một ngày bị từ chối, không cần đăng nhập liên tục', () => {
    const { state } = setup();
    const s = mustOk(state, { kind: 'claim_login' }, dayCtx(0)).state;
    expect(mustFail(s, { kind: 'claim_login' }, makeCtx(NOW + 60 * 60 * 1000, 1))).toContain('điểm danh rồi');
    const later = mustOk(s, { kind: 'claim_login' }, dayCtx(5));
    expect(later.state.login.day).toBe(2);
    expect(later.result.meta?.['day']).toBe(2);
  });

  it('qua 05:00 giờ Việt Nam là ngày mới, trước đó vẫn là hôm qua', () => {
    const { state } = setup();
    const s = mustOk(state, { kind: 'claim_login' }, dayCtx(0)).state;
    const at0459 = Date.parse('2026-11-02T04:59:00+07:00');
    expect(mustFail(s, { kind: 'claim_login' }, makeCtx(at0459, 1))).toContain('điểm danh rồi');
    expect(loginStatus(s, { now: at0459, content }).canClaim).toBe(false);
    const at0501 = Date.parse('2026-11-02T05:01:00+07:00');
    expect(loginStatus(s, { now: at0501, content }).canClaim).toBe(true);
    expect(mustOk(s, { kind: 'claim_login' }, makeCtx(at0501, 1)).state.login.lastLoginDate).toBe('2026-11-02');
  });

  it('7 ngày liền: ngày 3 tặng Trương Phi, ngày 7 tặng Trương Liêu như gacha (trước là Quan Vũ)', () => {
    const { state } = setup();
    expect(state.heroes['truong_phi']).toBeUndefined();
    expect(state.heroes['truong_lieu']).toBeUndefined();
    let s = claimDays(state, 0, 2);
    const d3 = mustOk(s, { kind: 'claim_login' }, dayCtx(2));
    expect(d3.state.heroes['truong_phi']).toEqual({ ...freshHero('truong_phi'), star: content.progression.starStart.SR });
    expect(d3.result.gacha).toEqual([{ heroId: 'truong_phi', rarity: 'SR', isNew: true, shards: 0, featured: false }]);
    expect(d3.result.meta).toMatchObject({ phase: 'week', day: 3, hero: 'truong_phi', isNew: true, shards: 0 });
    expect(d3.result.events).toContainEqual({ type: 'hero_obtained', n: 1 });
    s = claimDays(d3.state, 3, 3);
    const d7 = mustOk(s, { kind: 'claim_login' }, dayCtx(6));
    expect(d7.state.heroes['truong_lieu']?.star).toBe(content.progression.starStart.SSR);
    expect(d7.state.login).toMatchObject({ day: 7, monthDay: 0, cycles: 0 });
    // Tổng quà 7 ngày đúng bằng tổng reward trong login.json.
    for (const def of week) for (const r of def.reward) expect(d7.state.items[r.item] ?? 0).toBeGreaterThanOrEqual(r.qty);
    expectNoNegative(d7.state);
  });

  it('tướng của ô đã có thì ra mảnh riêng theo dupeShards', () => {
    const { state } = setup();
    const owned = { ...state, heroes: { ...state.heroes, truong_phi: freshHero('truong_phi') } };
    const s = claimDays(owned, 0, 2);
    expect(status(s, 2).days[2]).toMatchObject({ hero: 'truong_phi', owned: true, today: true });
    const r = mustOk(s, { kind: 'claim_login' }, dayCtx(2));
    expect(r.result.reward).toEqual([{ item: 'manh_truong_phi', qty: dupe.SR }]);
    expect(r.state.items['manh_truong_phi']).toBe((s.items['manh_truong_phi'] ?? 0) + dupe.SR);
    expect(r.state.heroes['truong_phi']).toEqual(s.heroes['truong_phi']);
    expect(r.result.gacha).toEqual([{ heroId: 'truong_phi', rarity: 'SR', isNew: false, shards: dupe.SR, featured: false }]);
    expect(r.result.events?.some(e => e.type === 'hero_obtained')).toBe(false);
  });
});

describe('claim_login: lịch tháng', () => {
  it('xong 7 ngày sang lịch tháng, ô 28 cần pick trong danh sách, xong vòng thì lặp lại', () => {
    const { state } = setup();
    let s = claimDays(state, 0, 7);
    const m1 = mustOk(s, { kind: 'claim_login', pick: 'tu_ma_y' }, dayCtx(7));
    expect(m1.result.reward).toEqual(month[0]!.reward);
    expect(m1.result.events).toContainEqual({ type: 'login_claimed', n: 1, tags: { phase: 'month', day: 1 } });
    expect(m1.state.login).toMatchObject({ day: 7, monthDay: 1, cycles: 0 });
    s = claimDays(m1.state, 8, 26);
    expect(s.login.monthDay).toBe(27);

    const d28 = 34;
    expect(mustFail(s, { kind: 'claim_login' }, dayCtx(d28))).toContain('chọn 1 tướng');
    expect(mustFail(s, { kind: 'claim_login', pick: 'quan_vu' }, dayCtx(d28))).toContain('không nằm trong danh sách');
    const got = mustOk(s, { kind: 'claim_login', pick: 'na_tra' }, dayCtx(d28));
    expect(got.state.heroes['na_tra']?.star).toBe(content.progression.starStart.SSR);
    expect(got.result.gacha?.[0]).toMatchObject({ heroId: 'na_tra', rarity: 'SSR', isNew: true });
    expect(got.state.login).toMatchObject({ monthDay: 0, cycles: 1 });

    // Vòng mới bắt đầu lại ô 1; ô 28 vòng hai chọn lại tướng đã có thì ra mảnh.
    s = claimDays(got.state, d28 + 1, 27);
    expect(s.login).toMatchObject({ monthDay: 27, cycles: 1 });
    const again = mustOk(s, { kind: 'claim_login', pick: 'na_tra' }, dayCtx(d28 + 28));
    expect(again.result.reward).toEqual([{ item: 'manh_na_tra', qty: dupe.SSR }]);
    expect(again.state.login).toMatchObject({ monthDay: 0, cycles: 2 });
    expectNoNegative(again.state);
  });
});

describe('loginStatus', () => {
  it('chưa nhận lần nào: lịch 7 ngày, ô 1 hôm nay', () => {
    const { state } = setup();
    const st = status(state, 0);
    expect(st).toMatchObject({ phase: 'week', canClaim: true, next: 1, cycles: 0 });
    expect(st.days).toHaveLength(7);
    expect(st.days.filter(d => d.today).map(d => d.day)).toEqual([1]);
    expect(st.days.some(d => d.claimed)).toBe(false);
    expect(st.days[2]).toMatchObject({ hero: 'truong_phi', owned: false });
  });

  it('vừa nhận ô 3: ô 3 là hôm nay đã nhận, mai là ô 4', () => {
    const s = claimDays(setup().state, 0, 3);
    const st = status(s, 2);
    expect(st).toMatchObject({ phase: 'week', canClaim: false, next: 4 });
    expect(st.days.filter(d => d.today).map(d => d.day)).toEqual([3]);
    expect(st.days.filter(d => d.claimed).map(d => d.day)).toEqual([1, 2, 3]);
    expect(status(s, 3).days.filter(d => d.today).map(d => d.day)).toEqual([4]);
  });

  it('vừa nhận ô 7: vẫn hiện lịch 7 ngày tới hết ngày, mai sang lịch tháng', () => {
    const s = claimDays(setup().state, 0, 7);
    const st = status(s, 6);
    expect(st).toMatchObject({ phase: 'week', canClaim: false, next: 7 });
    expect(st.days.every(d => d.claimed)).toBe(true);
    expect(st.days.filter(d => d.today).map(d => d.day)).toEqual([7]);
    const tomorrow = status(s, 7);
    expect(tomorrow).toMatchObject({ phase: 'month', canClaim: true, next: 1 });
    expect(tomorrow.days).toHaveLength(28);
    expect(tomorrow.days.filter(d => d.today).map(d => d.day)).toEqual([1]);
  });

  it('vừa nhận ô 28: vẫn hiện đủ 28 ô đã nhận, mai sang vòng mới', () => {
    const s = claimDays(setup().state, 0, 35, 'thach_sanh');
    expect(s.login).toMatchObject({ monthDay: 0, cycles: 1 });
    const st = status(s, 34);
    expect(st).toMatchObject({ phase: 'month', canClaim: false, next: 28, cycles: 1 });
    expect(st.days.every(d => d.claimed)).toBe(true);
    expect(st.days.filter(d => d.today).map(d => d.day)).toEqual([28]);
    const tomorrow = status(s, 35);
    expect(tomorrow).toMatchObject({ phase: 'month', canClaim: true, next: 1, cycles: 1 });
    expect(tomorrow.days.some(d => d.claimed)).toBe(false);
    expect(tomorrow.days.filter(d => d.today).map(d => d.day)).toEqual([1]);
  });
});
