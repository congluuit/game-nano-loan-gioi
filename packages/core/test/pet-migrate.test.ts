// Migrate giữ nhánh Linh Thú (trước đây bỏ mất pets nên tải lại trang là mất Linh Thú).
import { describe, expect, it } from 'vitest';
import { freshState, migrate } from '../src';

const NOW = Date.UTC(2026, 10, 6, 3);

describe('migrate nhánh pets', () => {
  it('giữ con sở hữu, con đang mang, lượt ấp, mốc ổ', () => {
    const s = freshState(NOW);
    s.pets = { owned: { ho_bao: { level: 12, star: 2 }, kim_quy: { level: 1, star: 1 } }, active: 'ho_bao', starter: true, hatchDay: '2026-11-06', hatchFree: 1, nestAt: NOW - 3600_000 };
    const m = migrate(JSON.parse(JSON.stringify(s)), NOW);
    expect(m.pets).toEqual(s.pets);
  });

  it('thiếu pets thì vẫn thiếu; hỏng thì bỏ; con lạ, cấp sao vượt trần thì lọc', () => {
    const s = freshState(NOW);
    expect(migrate(JSON.parse(JSON.stringify(s)), NOW).pets).toBeUndefined();
    expect(migrate({ ...JSON.parse(JSON.stringify(s)), pets: 'hỏng' }, NOW).pets).toBeUndefined();
    const raw = { ...JSON.parse(JSON.stringify(s)), pets: { owned: { ho_bao: { level: 9999, star: 9 }, con_la: { level: 3, star: 1 } }, active: 'con_la', hatchFree: -2 } };
    const p = migrate(raw, NOW).pets!;
    expect(Object.keys(p.owned)).toEqual(['ho_bao']);
    expect(p.owned['ho_bao']!.star).toBe(5);
    expect(p.owned['ho_bao']!.level).toBeLessThanOrEqual(120);
    expect(p.active).toBeUndefined();
    expect(p.hatchFree).toBeUndefined();
  });
});
