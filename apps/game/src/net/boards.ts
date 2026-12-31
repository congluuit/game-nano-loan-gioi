// Đọc bảng xếp hạng và boss thế giới từ server.
// Offline (không có VITE_API_URL) hoặc lỗi mạng thì trả null, màn hình tự hiện bản offline (bot, số trong save).
// Bản dev có `?mockboards=1` trên URL thì trả dữ liệu giả dựng tất định (không gọi mạng), để chụp ảnh khi server còn rỗng.
import type { BoardEntry, BoardResponse, BoardTeamResponse, WorldBossResponse } from '@nxt/core';
import type { BoardId } from '@nxt/data';
import { bossOfDay, content, duelBoardScore, petData, petLevelCap, petPower } from '@nxt/data';
import { hashSeed, powerOf, Rng, teamPower, unitStats } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { api } from './api';
import { currentSession } from './sync';
import { shownHeroes } from './releasedHeroes';

export async function loadBoard(board: BoardId): Promise<BoardResponse | null> {
  if (mockBoards()) return mockBoard(board);
  const s = await currentSession();
  if (!s) return null;
  try { return await api.fetchBoard(s, board); } catch { return null; }
}

export async function loadBoardTeam(board: BoardId, playerId: string): Promise<BoardTeamResponse | null> {
  if (mockBoards()) return mockTeam(board, playerId);
  const s = await currentSession();
  if (!s) return null;
  try { return await api.fetchBoardTeam(s, board, playerId); } catch { return null; }
}

export async function loadWorldBoss(): Promise<WorldBossResponse | null> {
  if (mockBoards()) return mockWorldBoss();
  const s = await currentSession();
  if (!s) return null;
  try { return await api.fetchWorldBoss(s); } catch { return null; }
}

// Dữ liệu giả (chỉ bản dev)

/** Bật khi chạy bản dev và URL có mockboards=1. */
export function mockBoards(): boolean {
  if (!import.meta.env.DEV) return false;
  try { return new URLSearchParams(location.search).get('mockboards') === '1'; } catch { return false; }
}

const MOCK_NAMES = [
  'MuaNayHoiXui', 'ThayGiaoBaRot', 'ChuTichXomTro', 'BanhMiPhaLau', 'TraDaVoHan', 'CoBaBanXoi', 'AnhBaGacMang', 'TuongQuanLuoi',
  'DaiCaHemSau', 'MeoMapChienThan', 'ChoiCaDem', 'NguoiYeuCuDauTruong', 'XeOmCongNghe', 'BunDauMamTom', 'ThanhNienNghiem',
  'LuongSonSoTay', 'TamQuocGiaoTuan', 'SuPhuBanVe', 'GiangHoMang', 'KhoaiLangNuong'
];
const HOUR = 3600000;

const mockHeroes = () => shownHeroes().filter(id => !content.heroes[id]?.monster);

/** Đội giả 5 tướng theo hạt giống: cấp, sao giảm dần theo hạng. */
function mockUnits(seed: number, rank: number): UnitInput[] {
  const rng = new Rng(seed);
  const pool = [...mockHeroes()];
  const out: UnitInput[] = [];
  const cells = [1, 4, 7, 3, 5];
  for (let i = 0; i < 5 && pool.length; i++) {
    const heroId = pool.splice(rng.int(pool.length), 1)[0]!;
    out.push({ heroId, cell: cells[i]!, level: Math.max(10, 140 - rank * 2 - rng.int(12)), star: Math.max(1, 6 - Math.floor(rank / 12) - rng.int(2)) });
  }
  return out;
}

/** Kịch bản từng bảng: số dòng top, hạng của tôi (0 là chưa có điểm), điểm hạng 1, bước giảm. */
const MOCK_PLAN: Record<BoardId, { top: number; me: number; first: number; step: number }> = {
  arena: { top: 50, me: 87, first: 3280, step: 21 },
  tower: { top: 50, me: 3, first: 412, step: 5 },
  gate: { top: 7, me: 0, first: 18640, step: 290 },
  boss: { top: 50, me: 14, first: 9_840_000, step: 162_000 },
  // Điểm Vượt Ải gộp ải và thời gian (campaignBoardScore): ải 268, 41,2 giây; mỗi hạng lùi một ít ải hay chậm hơn.
  campaign: { top: 50, me: 23, first: 268_587, step: 1_250 },
  // Lực chiến (trọn đời) là lực chiến cao nhất từng đạt của đội chiến dịch; tôi ngoài top để thấy dải Quanh bạn.
  power: { top: 50, me: 64, first: 2_480_000, step: 31_000 },
  // Điểm gộp tầng và thời gian như Vượt Ải.
  endless: { top: 50, me: 12, first: 58_612, step: 1_020 },
  duel: { top: 50, me: 9, first: 6_994, step: 118 }
};

/** Tướng lực chiến cao nhất của đội giả (như board-core phía server tính hero). */
function strongestMock(team: UnitInput[]): string | undefined {
  let best: string | undefined, top = -1;
  for (const u of team) { const p = powerOf(unitStats(u, team, content)); if (p > top) { top = p; best = u.heroId; } }
  return best;
}

function mockEntry(board: BoardId, rank: number, now: number): BoardEntry {
  const p = MOCK_PLAN[board];
  const seed = hashSeed(`${board}:${rank}`);
  const heroes = mockHeroes();
  return {
    rank,
    playerId: `mock-${board}-${rank}`,
    name: MOCK_NAMES[(rank * 7 + board.length) % MOCK_NAMES.length]! + (rank > MOCK_NAMES.length ? `_${rank}` : ''),
    avatar: heroes[seed % heroes.length],
    score: board === 'duel' ? duelBoardScore(Math.max(1, 14 - Math.floor(rank / 3)), rank % 3) : Math.max(1, Math.round(p.first - p.step * (rank - 1) - (seed % Math.max(1, Math.floor(p.step / 2))))),
    power: teamPower(mockUnits(seed, rank), content),
    hero: strongestMock(mockUnits(seed, rank)),
    at: now - rank * 60000
  };
}

function periodEnd(board: BoardId, now: number): number | undefined {
  if (board === 'tower' || board === 'campaign' || board === 'power') return undefined;
  const span = board === 'arena' ? 9 * 24 * HOUR : board === 'gate' || board === 'duel' ? 3 * 24 * HOUR : board === 'endless' ? 12 * 24 * HOUR : 0;
  return now + span + 7 * HOUR + 23 * 60000;
}

function mockBoard(board: BoardId): BoardResponse {
  const now = Date.now();
  const p = MOCK_PLAN[board];
  const top = Array.from({ length: p.top }, (_, i) => mockEntry(board, i + 1, now));
  let me: BoardEntry | null = null;
  if (p.me > 0) {
    me = { ...mockEntry(board, p.me, now), playerId: 'mock-me', name: 'Bạn Mới Vào' };
    if (p.me <= p.top) top[p.me - 1] = me;
  }
  const around = me && me.rank > p.top
    ? [-2, -1, 0, 1, 2].map(d => (d === 0 ? me! : mockEntry(board, me!.rank + d, now)))
    : undefined;
  return {
    board,
    period: board === 'arena' ? '4' : board === 'tower' || board === 'power' ? 'forever' : board === 'gate' || board === 'duel' ? '2026-W45' : '2026-11-04',
    top, me, around, updatedAt: now - 2 * 60000, endsAt: periodEnd(board, now)
  };
}

function mockTeam(board: BoardId, playerId: string): BoardTeamResponse {
  // Cùng hạt giống với mockEntry để lực chiến đội khớp lực chiến trên dòng.
  const rank = playerId === 'mock-me' ? MOCK_PLAN[board].me : Number(playerId.split('-').pop()) || 1;
  const team = mockUnits(hashSeed(`${board}:${rank}`), rank);
  const e = mockEntry(board, rank, Date.now());
  // Hai phần ba người giả mang Linh Thú (tất định theo hạng), lực chiến đội cộng Linh Thú như server.
  const star = Math.max(1, Math.min(petData.maxStar, 5 - Math.floor(rank / 8)));
  const pet = rank % 3 === 0 ? undefined : { petId: petData.order[rank % petData.order.length]!, star, level: petLevelCap(star) - (rank % 7) };
  return {
    playerId, name: playerId === 'mock-me' ? 'Bạn Mới Vào' : e.name,
    power: teamPower(team, content) + (pet ? petPower(pet.petId, pet.level, pet.star) : 0), team, ...(pet ? { pet } : {})
  };
}

function mockWorldBoss(): WorldBossResponse {
  const now = Date.now();
  const board = mockBoard('boss');
  const maxHp = 480_000_000;
  return {
    boss: bossOfDay('2026-11-04'), day: '2026-11-04', maxHp, hp: Math.round(maxHp * 0.37), killed: false,
    endsAt: now + 7 * HOUR + 23 * 60000, top: board.top.slice(0, 10), me: board.me
  };
}
