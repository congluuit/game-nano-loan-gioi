// Số của servers.json Để cạnh servers.json vì vùng
// của task là packages/data/src/online/**; vitest của @nxt/data nhận mọi file *.test.ts.
import { describe, expect, it } from 'vitest';
import { items } from '../items';
import { onlineServers, serverUrOpenAt } from './servers';

describe('servers.json', () => {
  it('ngưỡng màu, sức chứa, đệm', () => {
    expect(onlineServers.busyRatio).toBe(0.6);
    expect(onlineServers.defaultCapacity).toBe(5000);
    expect(onlineServers.newDays).toBeGreaterThan(0);
    expect(onlineServers.registryCacheMs).toBeGreaterThan(0);
    expect(onlineServers.roleCacheMs).toBeGreaterThan(0);
    expect(Number.isInteger(onlineServers.urOpenWeeks) && onlineServers.urOpenWeeks >= 0).toBe(true);
  });

  it('Alpha Test: id alpha, cụm rỗng, sức chứa 1.000, Beta, không khóa UR', () => {
    const a = onlineServers.alpha;
    expect(a.id).toBe('alpha');
    expect(a.name).toBe('Alpha Test');
    expect(a.worldId).toBe('');
    expect(a.capacity).toBe(1000);
    expect(a.urOpenWeeks).toBe(0);
    expect(a.perks.beta).toBe(true);
    expect(serverUrOpenAt({ id: a.id, openAt: 0, createdAt: 123, perks: a.perks })).toBe(123);
  });

  it('quà Alpha đủ bốn món đúng id vật phẩm: 10.000 Kim Cương, 1.000.000 Vàng, 100 Phù Thiên Thư, 100 Phù Chiêu Mộ Thường', () => {
    const w = onlineServers.alpha.perks.welcome!;
    expect(w).toEqual([
      { item: 'kimcuong', qty: 10000 },
      { item: 'vang', qty: 1000000 },
      { item: 'phu_thienthu', qty: 100 },
      { item: 'phu_thuong', qty: 100 }
    ]);
    for (const r of w) expect(items[r.item], r.item).toBeDefined();
  });

  it('chữ ghi chú không có gạch dài', () => {
    expect(JSON.stringify(onlineServers)).not.toMatch(/[–—]/);
  });
});
