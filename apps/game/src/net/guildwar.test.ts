// Bang chiến phía game: đọc trả lời server (trường hỏng về mặc định, ô hỏng bị bỏ), offline thì báo cần mạng,
// bản giả đủ giai đoạn và đánh giả cập nhật sao, lượt, nhật ký. Luồng thật qua server ở apps/api.
import { afterEach, describe, expect, it, vi } from 'vitest';

let api = false;
vi.mock('./sync', () => ({ currentSession: async () => null, NEED_NET: 'need', NET_FAIL: 'fail' }));
vi.mock('./api', async orig => ({ ...(await orig<typeof import('./api')>()), apiEnabled: () => api }));
vi.mock('../app/store', () => ({
  useGame: { getState: () => ({ state: { campaign: { cleared: 90 }, profile: { name: 'Sếp' } } }) },
  campaignPower: () => 50_000_000,
  gameNow: () => Date.parse('2026-11-17T08:00:00Z')
}));

// Chữ đọc thẳng file guildwar.vi.json (bộ đệm biến đổi của vitest có thể giữ bản glob cũ của i18n chưa có file mới).
vi.mock('../i18n', async () => {
  const json = (await import('../../../../packages/data/src/text/guildwar.vi.json')).default as Record<string, unknown>;
  const raw = (key: string) => key.split('.').slice(1).reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), json);
  return { tRaw: raw, t: (key: string) => (typeof raw(key) === 'string' ? (raw(key) as string) : key) };
});

const war = await import('./guildwar');

function setMock(v: string | null) {
  const url = v === null ? 'http://x/' : `http://x/?mockwar=${v}`;
  const store = new Map<string, string>();
  vi.stubGlobal('location', new URL(url));
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, x: string) => void store.set(k, x), removeItem: (k: string) => void store.delete(k)
  });
  war.resetMockWar();
}

afterEach(() => {
  api = false;
  vi.unstubAllGlobals();
  war.resetMockWar();
});

describe('parse', () => {
  it('trạng thái hỏng về mặc định an toàn', () => {
    const s = war.parseStatus({ phase: 'lạ', attacksLeft: -3, match: { warId: 5 } });
    expect(s.phase).toBe('rest');
    expect(s.attacksLeft).toBe(0);
    expect(s.match).toBeNull();
    expect(s.season).toBe(1);
  });

  it('bản đồ bỏ ô hỏng, kẹp sao 0 đến 3, bỏ tướng lạ trong đội', () => {
    const m = war.parseMap({
      warId: 'w', us: { name: 'A', stars: 2, cells: [{ id: '0-1', playerId: 'p', stars: 9 }, { id: 3 }] },
      them: { name: 'B', cells: [{ id: '1-2', playerId: 'q', power: 10, team: [{ heroId: 'khong_co', cell: 0, level: 1 }, { heroId: 'lu_bo', cell: 1, level: 5 }] }] }
    });
    expect(m.us.cells).toHaveLength(1);
    expect(m.us.cells[0]!.stars).toBe(3);
    expect(m.them.cells[0]!.gate).toBe(1);
    expect(m.them.cells[0]!.team?.map(u => u.heroId)).toEqual(['lu_bo']);
  });

  it('Ô giữ Linh Thú hợp lệ (cấp kẹp theo trần sao), Linh Thú lạ hay hỏng thì bỏ', () => {
    const m = war.parseMap({
      warId: 'w', us: { name: 'A', cells: [] },
      them: { name: 'B', cells: [
        { id: '1-1', playerId: 'a', pet: { petId: 'kim_quy', level: 999, star: 1 } },
        { id: '1-2', playerId: 'b', pet: { petId: 'khong_co', level: 1, star: 1 } },
        { id: '1-3', playerId: 'c', pet: 'hong' },
        { id: '1-4', playerId: 'd' }
      ] }
    });
    expect(m.them.cells[0]!.pet).toEqual({ petId: 'kim_quy', level: 40, star: 1 });
    expect(m.them.cells.slice(1).every(c => c.pet === undefined)).toBe(true);
  });
});

describe('mạng', () => {
  it('không có phiên thì báo cần mạng', async () => {
    setMock(null);
    api = true;
    expect(war.warOnline()).toBe(true);
    const r = await war.loadWarStatus();
    expect(r).toEqual({ ok: false, error: 'need', net: true });
  });
});

describe('bản giả', () => {
  it('ghi danh rồi chờ ghép', async () => {
    setMock('register');
    const s = await war.loadWarStatus();
    expect(s.ok && s.data.phase).toBe('register');
    expect(s.ok && s.data.canRegister).toBe(true);
    const r = await war.registerWar();
    expect(r.ok && r.data.registered).toBe(true);
    const again = await war.registerWar();
    expect(again.ok).toBe(false);
  });

  it('đánh giả: hết lượt thì từ chối, sao ô giữ mức cao nhất, bang chỉ thêm phần vượt', async () => {
    setMock('battle');
    const m0 = await war.loadWarMap();
    if (!m0.ok) throw new Error(m0.error);
    expect(m0.data.us.cells.length).toBeGreaterThan(9);
    expect(m0.data.them.cells.every(c => (c.team?.length ?? 0) > 0)).toBe(true);
    expect(m0.data.us.cells.some(c => c.playerId === war.MOCK_ME)).toBe(true);
    const target = m0.data.them.cells.find(c => c.stars < 3)!;
    const r = war.mockWarFight(target.id, 50_000_000);
    if (!r.ok) throw new Error(r.error);
    expect(r.data.gained).toBe(Math.max(0, r.data.stars - target.stars));
    const m1 = await war.loadWarMap();
    if (!m1.ok) throw new Error(m1.error);
    expect(m1.data.them.cells.find(c => c.id === target.id)!.stars).toBe(Math.max(target.stars, r.data.stars));
    expect(m1.data.us.stars).toBe(m0.data.us.stars + r.data.gained);
    const s = await war.loadWarStatus();
    expect(s.ok && s.data.attacksLeft).toBe(1);
    expect(s.ok && s.data.match?.us.stars).toBe(m1.data.us.stars);
    war.mockWarFight(target.id, 50_000_000);
    expect(war.mockWarFight(target.id, 50_000_000).ok).toBe(false);
    const log = await war.loadWarLog();
    expect(log.ok && log.data.some(l => l.attackerId === war.MOCK_ME)).toBe(true);
  });

  it('kết quả thắng thua và nhảy giai đoạn', async () => {
    setMock('lose');
    const s = await war.loadWarStatus();
    expect(s.ok && s.data.phase).toBe('result');
    expect(s.ok && s.data.result?.win).toBe(false);
    const j = await war.devWarPhase('battle');
    expect(j.ok && j.data.phase).toBe('battle');
    const rk = await war.loadWarRanking();
    expect(rk.ok && rk.data.some(r => r.guildId === 'mock-guild')).toBe(true);
  });
});
