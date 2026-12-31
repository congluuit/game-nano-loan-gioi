// Càn quét theo VIP: sweep.json hợp lệ, mặc định VIP 2 cho mọi loại, bảng Việc hôm nay ở cấp cao hơn.
import { describe, expect, it } from 'vitest';
import { guildData, SWEEP_KINDS, sweepData, sweepVip, validateSweep, vipData } from '../src';

const maxVip = vipData.levels.length;
const contributeIds = guildData.contribute.map(c => c.id);

describe('sweep.json', () => {
  it('hợp lệ', () => {
    expect(validateSweep(sweepData, maxVip, contributeIds)).toEqual([]);
  });

  it('mọi loại càn quét mở ở VIP 2 (yêu cầu chủ game)', () => {
    for (const k of SWEEP_KINDS) expect(sweepVip(k)).toBe(2);
  });

  it('Việc hôm nay mở sau càn quét', () => {
    expect(sweepData.dailyVip).toBeGreaterThan(Math.max(...SWEEP_KINDS.map(k => sweepVip(k))));
  });

  it('Việc hôm nay đóng góp bang bằng Đồng Xu Vàng, không tốn kim cương', () => {
    const tier = guildData.contribute.find(c => c.id === sweepData.dailyContribute)!;
    expect(tier.cost.every(c => c.item !== 'kimcuong')).toBe(true);
  });

  it('bắt lỗi: cấp quá bảng VIP, loại lạ, mức đóng góp lạ', () => {
    expect(validateSweep({ ...sweepData, vip: { ...sweepData.vip, boss: maxVip + 1 } }, maxVip, contributeIds).length).toBeGreaterThan(0);
    expect(validateSweep({ ...sweepData, vip: { ...sweepData.vip, la: 1 } as typeof sweepData.vip }, maxVip, contributeIds).length).toBeGreaterThan(0);
    expect(validateSweep({ ...sweepData, dailyContribute: 'khong_co' }, maxVip, contributeIds).length).toBeGreaterThan(0);
  });
});
