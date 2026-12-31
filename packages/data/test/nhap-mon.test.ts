// Số của mẫu ra mắt UR (ra_mat_ur) trong events.json. Chuỗi Nhập Môn 7 bước, thưởng nhỏ (phù, vàng, xu
// tuần ít, mảnh UR nổi bật cả chuỗi không quá 10) để không kéo UR sớm hơn đích người không nạp tuần 5 đến 6 (
// Đo lại bằng bot). Loại GameEvent của bước do test core nhap-mon soát.
import { describe, expect, it } from 'vitest';
import { eventById, gacha, items, QUEST_GOTOS } from '../src';
import type { Reward } from '../src';

/** Giá quy đổi như events-balance.test.ts; xu tuần tính theo giá vàng khi dư (50 vàng mỗi xu). */
const GEM: Record<string, number> = { kimcuong: 1, vang: 1 / 375, phu_thienthu: 300, phu_phe: 360, phu_thuong: 80, xu_tuan: 50 / 375 };
const value = (r: Reward) => r.reduce((s, x) => s + x.qty * (GEM[x.item] ?? NaN), 0);

describe('ra_mat_ur (core-nhap-mon)', () => {
  const e = eventById('ra_mat_ur')!;
  const steps = e.chain!.steps;

  it('mẫu lớp cố định ra mắt: repeat weekly, weeklyBanner, launch, đi Banner Tuần, mở cùng Chiêu Mộ', () => {
    expect(e).toBeDefined();
    expect(e.repeat).toBe('weekly');
    expect(e.from).toBe('2026-11-16');
    expect(e.from).toBe(gacha.weekly!.epoch);
    expect(e.weeklyBanner).toBe(true);
    expect(e.launch).toBe(true);
    expect(e.banner).toBe(gacha.weekly!.banner);
    expect(e.feature).toBe('weekly_banner'); // Mở cùng Banner Tuần (ải 240)
    expect(e.start).toBeUndefined();
  });

  it('7 bước, target nguyên dương, thưởng là vật phẩm có thật, Đi tới là đích nhiệm vụ có thật', () => {
    expect(steps).toHaveLength(7);
    for (const [i, s] of steps.entries()) {
      expect(Number.isInteger(s.target) && s.target > 0, `bước ${i}`).toBe(true);
      expect(s.reward.length > 0 || (s.featuredShards ?? 0) > 0, `bước ${i}`).toBe(true);
      for (const r of s.reward) {
        expect(items[r.item], `bước ${i} ${r.item}`).toBeDefined();
        expect(Number.isInteger(r.qty) && r.qty > 0).toBe(true);
      }
      if (s.featuredShards !== undefined) expect(Number.isInteger(s.featuredShards) && s.featuredShards > 0).toBe(true);
      if (s.goto !== undefined) expect(QUEST_GOTOS as readonly string[]).toContain(s.goto);
    }
  });

  it('làm được khi chưa có tướng: chỉ bước xem Thiên Thư Lục lọc theo tướng (UR của lượt, xem được khi chưa có); bước đầu là quay Banner Tuần', () => {
    // codex_viewed lọc heroId '{featured}', trang tướng ở Thiên Thư Lục mở được cả khi chưa sở hữu.
    for (const s of steps) {
      if (s.event === 'codex_viewed') expect(s.filter).toEqual({ heroId: '{featured}' });
      else expect(Object.keys(s.filter ?? {})).not.toContain('heroId');
    }
    expect(steps[0]!.event).toBe('gacha_pulled');
    expect(steps[0]!.filter).toEqual({ banner: gacha.weekly!.banner });
  });

  it('quay Banner Tuần cả chuỗi không quá 20 lượt (mức người không nạp chơi đều một tuần)', () => {
    const pulls = steps.filter(s => s.event === 'gacha_pulled').reduce((t, s) => t + s.target, 0);
    expect(pulls).toBeLessThanOrEqual(20);
  });

  it('thưởng nhỏ: mảnh UR cả chuỗi không quá 10, phù Thiên Thư không quá 1, quy đổi 400 đến 900 kim cương', () => {
    const shards = steps.reduce((t, s) => t + (s.featuredShards ?? 0), 0);
    expect(shards).toBeGreaterThan(0);
    expect(shards).toBeLessThanOrEqual(10);
    const all = steps.flatMap(s => s.reward);
    expect(all.filter(r => r.item === 'phu_thienthu').reduce((t, r) => t + r.qty, 0)).toBeLessThanOrEqual(1);
    const v = value(all);
    expect(v).toBeGreaterThanOrEqual(400);
    expect(v).toBeLessThanOrEqual(900);
    // Mảnh UR dồn về cuối chuỗi: bước cuối có nhiều mảnh nhất.
    expect(steps.at(-1)!.featuredShards).toBe(Math.max(...steps.map(s => s.featuredShards ?? 0)));
  });
});
