// Idle riêng theo tướng (hinh-con-lai Mùa 2): bảng HERO_IDLES chỉ trỏ tới animation lặp có thật, khóa đầu và cuối mỗi kênh
// trùng nhau để vòng lặp liền; tướng không khai vẫn dùng idle chung.
import { describe, expect, it } from 'vitest';
import { ANIMS, HERO_IDLES, idleOf } from './anims';

describe('idle riêng theo tướng', () => {
  it('Thiên Binh Tăng Ca có idle riêng, tướng cũ giữ idle chung', () => {
    expect(idleOf('thien_binh_tang_ca')).toBe('thien_binh_tang_ca_idle');
    for (const id of ['lu_bo', 'tru_bat_gioi', 'ong_tao', 'ban_cap_nhat_2', 'khong_co_tuong_nay']) expect(idleOf(id)).toBe('idle');
  });

  it('mọi idle riêng là animation lặp, không có mốc chạm, khóa đầu cuối trùng nhau', () => {
    for (const [hero, name] of Object.entries(HERO_IDLES)) {
      const a = ANIMS[name];
      expect(a, hero).toBeDefined();
      expect(a.loop, hero).toBe(true);
      expect(a.hit, hero).toBeUndefined();
      for (const [bone, ch] of Object.entries(a.bones)) {
        for (const [chan, keys] of Object.entries(ch ?? {})) {
          if (!Array.isArray(keys) || keys.length < 2) continue;
          const first = keys[0]!, last = keys[keys.length - 1]!;
          expect(first.t, `${hero} ${bone}.${chan}`).toBe(0);
          expect(last.t, `${hero} ${bone}.${chan}`).toBeCloseTo(a.duration, 6);
          expect(last.v, `${hero} ${bone}.${chan}`).toBeCloseTo(first.v, 6);
        }
      }
    }
  });
});
