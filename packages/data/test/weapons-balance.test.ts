// Cân bằng Binh Khí Bản Mệnh. Cách đo ở scripts/weapon-lib.ts, bảng đầy đủ:
// pnpm --filter @nxt/data weapon --sim 16. Số đo ghi ở $comment của weapons.json.
//   - Lực chiến: Binh Khí +30 không vượt 15% lực chiến tướng ở sao điển hình ngày 30 (5 sao) và ngày 60 (7 sao), cho mọi SSR, UR;
//     không hơn mốc lên một sao của chính tướng đó; vai nào cũng tăng lực chiến.
//   - Trận (sim thật, mỗi vai một mẫu và mọi SSR, UR): một tướng mang +30 trong đội không làm yếu đi, không vượt trội hẳn so với
//     tướng đó lên một sao (chênh máu không quá mốc lên một sao cộng 0,25, điểm dưới 95%). Test chạy 8 hạt giống nên ngưỡng rộng hơn bảng.
import { describe, expect, it } from 'vitest';
import { heroes, weaponData } from '../src';
import { powerRatio, starPowerRatio, WEAPON_HEROES, WEAPON_SAMPLES, weaponRow } from '../scripts/weapon-lib';

declare const console: { log(...a: unknown[]): void };

/** Mỗi vai một mẫu đo bằng trận (đội của mẫu không hòa gần hết giờ, xem TEAMS ở artifact-lib). */
const ROLE_SAMPLES: Record<string, string> = {
  tank: 'lo_tri_tham', warrior: 'quan_vu', assassin: 'tao_thao', mage: 'lao_dien_nui_sau', support: 'ngo_dung', healer: 'ni_co_nga_mi',
  control: 'tu_ma_y'
};

describe('Binh Khí: lực chiến', () => {
  it('+30 không vượt 15% lực chiến tướng ở ngày 30 và ngày 60, không hơn lên một sao, mọi SSR và UR', () => {
    for (const id of WEAPON_HEROES) {
      for (const s of WEAPON_SAMPLES) {
        const r = powerRatio(id, s);
        expect(r, `${id} ngày ${s.day}`).toBeLessThanOrEqual(1.15);
        expect(r, `${id} ngày ${s.day}`).toBeGreaterThan(1.005);
      }
      expect(powerRatio(id, WEAPON_SAMPLES[0]!), id).toBeLessThanOrEqual(starPowerRatio(id, WEAPON_SAMPLES[0]!));
    }
  });

  it('lực chiến tăng dần theo cấp, nhảy ở mốc +10', () => {
    const s = WEAPON_SAMPLES[0]!;
    for (const id of Object.values(ROLE_SAMPLES)) {
      let last = 1;
      for (let lv = 1; lv <= weaponData.maxLevel; lv++) {
        const r = powerRatio(id, s, lv);
        expect(r, `${id} +${lv}`).toBeGreaterThanOrEqual(last);
        last = r;
      }
      const step = (lv: number) => powerRatio(id, s, lv) - powerRatio(id, s, lv - 1);
      expect(step(10), id).toBeGreaterThan(step(9));
    }
  });
});

describe('Binh Khí: trận', () => {
  it('mỗi vai một mẫu: +30 không làm yếu đi, sát thương thì thắng hơn nửa', { timeout: 120_000 }, () => {
    for (const [role, id] of Object.entries(ROLE_SAMPLES)) {
      expect(heroes[id]!.role).toBe(role);
      const r = weaponRow(id, 8);
      console.log(`${role} ${id}: +30 điểm ${Math.round(r.full!.score * 100)}% chênh ${Math.round(r.full!.margin * 100)}, lên 1 sao ${Math.round(r.star!.score * 100)}% chênh ${Math.round(r.star!.margin * 100)}`);
      expect(r.full!.margin, id).toBeGreaterThan(-0.05);
      if (['warrior', 'assassin', 'mage'].includes(role)) expect(r.full!.score, id).toBeGreaterThan(0.5);
    }
  });

  it('không Binh Khí +30 nào vượt trội hẳn so với tướng mang nó lên một sao', { timeout: 300_000 }, () => {
    for (const id of WEAPON_HEROES) {
      const r = weaponRow(id, 8);
      expect(r.full!.margin, `${id}: chênh ${r.full!.margin.toFixed(3)}, lên 1 sao ${r.star!.margin.toFixed(3)}`).toBeLessThan(Math.max(0, r.star!.margin) + 0.25);
      expect(r.full!.score, id).toBeLessThan(0.95);
    }
  });
});
