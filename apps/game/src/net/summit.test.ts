// Giải Đỉnh Cao phía game: đọc trả lời server (trường hỏng về mặc định, dòng hỏng bị bỏ), offline thì báo cần
// mạng, bản giả đủ giai đoạn (nhánh 64 người, 16 bảng, cây loại trực tiếp đúng số trận), dự đoán giả trừ xu và chặn sai luật, xem
// lại trận giả ra đúng người thắng. Luồng thật qua server ở apps/api.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { summitData } from '@nxt/data';

let api = false;
const NOW = Date.parse('2026-11-13T08:00:00Z');
vi.mock('./sync', () => ({ currentSession: async () => null, NEED_NET: 'need', NET_FAIL: 'fail' }));
vi.mock('./api', async orig => ({ ...(await orig<typeof import('./api')>()), apiEnabled: () => api }));
vi.mock('../app/store', () => ({
  useGame: { getState: () => ({ state: { campaign: { cleared: 90 }, profile: { name: 'Sếp', avatar: '', frame: '' }, items: {}, lineups: { campaign: [] }, heroes: {} } }) },
  campaignPower: () => 900_000,
  lineupInput: () => [{ heroId: 'lu_bo', cell: 4, level: 60, stars: 5 }],
  gameNow: () => NOW
}));

vi.mock('../i18n', async () => {
  const json = (await import('../../../../packages/data/src/text/summit.vi.json')).default as Record<string, unknown>;
  const raw = (key: string) => key.split('.').slice(1).reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), json);
  return { tRaw: raw, t: (key: string) => (typeof raw(key) === 'string' ? (raw(key) as string) : key) };
});

const sm = await import('./summit');

function setMock(v: string | null) {
  const url = v === null ? 'http://x/' : `http://x/?mocksummit=${v}`;
  const store = new Map<string, string>();
  vi.stubGlobal('location', new URL(url));
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, x: string) => void store.set(k, x), removeItem: (k: string) => void store.delete(k)
  });
  sm.resetMockSummit();
}

afterEach(() => {
  api = false;
  vi.unstubAllGlobals();
  sm.resetMockSummit();
});

describe('parse', () => {
  it('trạng thái hỏng về mặc định an toàn', () => {
    const s = sm.parseStatus({ phase: 'lạ', coins: -5, reached: 'xyz', champion: { power: 3 } });
    expect(s.phase).toBe('idle');
    expect(s.coins).toBe(0);
    expect(s.reached).toBeUndefined();
    expect(s.champion).toBeUndefined();
    expect(s.entrant).toBe(false);
  });

  it('nhánh đấu bỏ trận hỏng và đội có tướng lạ', () => {
    const b = sm.parseBracket({
      week: '2026-11-09',
      entrants: [{ seed: 0, name: 'A', power: 10, arenaRank: 1, team: [{ heroId: 'khong_co', cell: 1 }, { heroId: 'lu_bo', cell: 2 }] }],
      groups: [{ id: 'A', members: [0, 'x'], standings: [{ seed: 0, wins: 1 }, { wins: 2 }] }],
      matches: [{ id: 'A1-1', stage: 'group', a: 0, b: 1, at: 5, winner: 0, predictUntil: 1 }, { id: 'x', stage: 'lạ' }, { stage: 'final' }],
      champion: 'x'
    });
    expect(b.entrants[0]!.team.map(u => u.heroId)).toEqual(['lu_bo']);
    expect(b.groups[0]!.members).toEqual([0]);
    expect(b.groups[0]!.standings).toHaveLength(1);
    expect(b.matches.map(m => m.id)).toEqual(['A1-1']);
    expect(b.champion).toBeNull();
  });

  it('dự đoán và băng hình hỏng', () => {
    expect(sm.parsePredictions([{ matchId: 'A1-1', pick: 1, amount: 20, correct: 'x' }, { pick: 0 }])).toEqual([
      { matchId: 'A1-1', pick: 1, amount: 20, at: 0, correct: null, payout: 0 }
    ]);
    expect(sm.parseReplay({ match: { id: 'final-1', stage: 'final', a: 0, b: 1, winner: 0 }, games: [{ input: { seed: 1 } }] })?.games).toEqual([]);
    expect(sm.parseReplay({})).toBeNull();
  });
});

describe('offline', () => {
  it('không backend, không giả thì báo cần mạng', async () => {
    setMock(null);
    expect(sm.summitOnline()).toBe(false);
    const r = await sm.loadSummitStatus();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.net).toBe(true);
    const p = await sm.predictSummit('A1-1', 0, 20);
    expect(p.ok).toBe(false);
  });
});

describe('bản giả', () => {
  it('locked: 64 người, 16 bảng, 96 trận vòng bảng chưa đánh, còn nhận dự đoán', async () => {
    setMock('locked');
    const s = await sm.loadSummitStatus();
    const b = await sm.loadSummitBracket();
    if (!s.ok || !b.ok) throw new Error('lỗi');
    expect(s.data.phase).toBe('locked');
    expect(s.data.entrant).toBe(true);
    expect(b.data.entrants).toHaveLength(summitData.size);
    expect(b.data.groups).toHaveLength(16);
    expect(b.data.matches.filter(m => m.stage === 'group')).toHaveLength(96);
    expect(b.data.matches.every(m => m.winner === null)).toBe(true);
    expect(b.data.matches.some(m => sm.openForPredict(m, NOW))).toBe(true);
  });

  it('knockout: xong vòng bảng và vòng 32, vòng 16 đánh dở, tứ kết có trận khi đủ hai trận nuôi', async () => {
    setMock('knockout');
    const b = await sm.loadSummitBracket();
    if (!b.ok) throw new Error('lỗi');
    const of = (st: string) => b.data.matches.filter(m => m.stage === st);
    expect(of('group').every(m => m.winner !== null)).toBe(true);
    expect(of('top32')).toHaveLength(16);
    expect(of('top32').every(m => m.winner !== null)).toBe(true);
    expect(of('top16')).toHaveLength(8);
    expect(of('top16').filter(m => m.winner !== null)).toHaveLength(4);
    expect(of('quarter')).toHaveLength(2);
    expect(b.data.groups.every(g => g.standings.length === 4)).toBe(true);
  });

  it('done: có vô địch là sếp, chung kết có tỉ số ván, tuần trước cũng có vô địch', async () => {
    setMock('done');
    const s = await sm.loadSummitStatus();
    const b = await sm.loadSummitBracket();
    if (!s.ok || !b.ok) throw new Error('lỗi');
    expect(s.data.phase).toBe('done');
    expect(s.data.reached).toBe('champion');
    const f = b.data.matches.find(m => m.stage === 'final')!;
    expect(f.wins?.[f.winner === f.a ? 0 : 1]).toBe(Math.ceil(summitData.finalBestOf / 2));
    expect(b.data.entrants[b.data.champion!]!.playerId).toBe(sm.MOCK_ME);
    const prev = new Date(Date.parse(`${b.data.week}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
    const last = await sm.loadSummitBracket(prev);
    expect(last.ok && last.data.champion !== null).toBe(true);
  });

  it('dự đoán giả: trừ xu, không đặt hai lần, không đoán trận của mình, số xu ngoài khoảng bị chặn', async () => {
    setMock('groups');
    const b = await sm.loadSummitBracket();
    const before = await sm.loadSummitPredictions();
    if (!b.ok || !before.ok) throw new Error('lỗi');
    const placed = new Set(before.data.map(p => p.matchId));
    const isMine = (m: { a: number; b: number }) => [m.a, m.b].some(x => b.data.entrants[x]!.playerId === sm.MOCK_ME);
    const open = b.data.matches.find(m => sm.openForPredict(m, NOW) && !placed.has(m.id) && !isMine(m))!;
    const mine = b.data.matches.find(m => sm.openForPredict(m, NOW) && isMine(m));
    const coins = sm.summitCoins(null);
    expect((await sm.predictSummit(open.id, 1, summitData.predict.max + 1)).ok).toBe(false);
    expect((await sm.predictSummit(open.id, 1, 20)).ok).toBe(true);
    expect(sm.summitCoins(null)).toBe(coins - 20);
    expect((await sm.predictSummit(open.id, 0, 20)).ok).toBe(false);
    if (mine) expect((await sm.predictSummit(mine.id, 0, 20)).ok).toBe(false);
    const after = await sm.loadSummitPredictions();
    expect(after.ok && after.data[0]!.matchId).toBe(open.id);
  });

  it('xem lại trận giả: đủ ván, mỗi ván có đầu vào sim', async () => {
    setMock('final');
    const b = await sm.loadSummitBracket();
    if (!b.ok) throw new Error('lỗi');
    const semi = b.data.matches.find(m => m.stage === 'semi' && m.winner !== null)!;
    const r = await sm.loadSummitMatch(semi.id);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.games).toHaveLength(1);
      expect(r.data.games[0]!.input.mode).toBe('arena');
      expect([semi.a, semi.b]).toContain(r.data.games[0]!.winner);
    }
    const pending = b.data.matches.find(m => m.stage === 'final')!;
    expect((await sm.loadSummitMatch(pending.id)).ok).toBe(false);
  }, 20000);
});
