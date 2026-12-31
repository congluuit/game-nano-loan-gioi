// Gọi route Giải Đỉnh Cao. Hợp đồng route và kiểu ở @nxt/core net-summit.ts.
// Mọi hàm trả SummitResult: ok kèm dữ liệu, hoặc lỗi kèm cờ net (mất mạng) để màn hiện Thử lại. Dự đoán không phải route riêng:
// predictSummit gửi lệnh summit_predict qua store.dispatchAsync (core trừ xu, server ghi vào SummitActor nhờ ctx.ext.summit).
// Offline (không có backend) thì màn báo cần mạng. Bản dev có `?mocksummit=<giai đoạn>` (nhớ trong sessionStorage, `mocksummit=0`
// tắt) dùng giải giả trong bộ nhớ của tab, không gọi mạng: locked (đã chốt 64 người, chưa đánh), groups (vòng bảng đánh dở),
// knockout (xong vòng bảng và vòng 32, vòng 16 đánh dở), final (chờ chung kết), done (đã có vô địch). Có người chơi trong giải khi
// đã qua ải mở tính năng; ở bản giả sếp may mắn thắng mọi trận của mình nên done là sếp vô địch (để thử lời nhắc đeo khung).
// Xem lại trận giả: dựng BattleInput từ đội hai bên, thử vài seed bằng simulateBattle cho tới khi ra đúng người thắng của nhánh.
import type {
  SummitBracket, SummitEntrant, SummitMatch, SummitMatchReplay, SummitPhase, SummitPrediction, SummitStatus
} from '@nxt/core';
import { cleanPetInput, defaultContent, petInputOf, summitWithPets, unlockStage } from '@nxt/core';
import {
  botNames, content, petData, petLevelCap, petPower, profileData, stageDef, summitData, summitGameInput, summitGamesOf, summitGameSides, summitGroupId,
  summitGroupMatches, summitGroups, summitKnockout, summitNextRound, summitPredictUntil, summitStandings, summitWeekOf
} from '@nxt/data';
import type { SummitGameResult, SummitMatchPlan, SummitStage } from '@nxt/data';
import { hashSeed, Rng, simulateBattle, teamPower } from '@nxt/sim';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { campaignPower, gameNow, lineupInput, useGame } from '../app/store';
import { t } from '../i18n';
import { API_URL, apiEnabled, authHeaders } from './api';
import { noteRoleFailure } from './role';
import { currentSession, NEED_NET, NET_FAIL } from './sync';

export type SummitResult<T> = { ok: true; data: T } | { ok: false; error: string; net?: boolean };

const TIMEOUT_MS = 12000;
const HOUR = 3600000;
export const MOCK_ME = 'mock-me';

export type MockSummitMode = 'locked' | 'groups' | 'knockout' | 'final' | 'done';
const MODES: MockSummitMode[] = ['locked', 'groups', 'knockout', 'final', 'done'];
export const SUMMIT_PHASES: SummitPhase[] = ['idle', 'locked', 'groups', 'knockout', 'final', 'done'];
/** Vòng loại trực tiếp theo thứ tự, mỗi vòng nửa số trận của vòng trước. */
export const KO_STAGES: SummitStage[] = ['top32', 'top16', 'quarter', 'semi', 'final'];
const STAGES: SummitStage[] = ['group', 'top32', 'top16', 'quarter', 'semi', 'final', 'champion'];
let urlSeen: string | null = null;

/** Giai đoạn của bản giả (`?mocksummit=`), rỗng là không giả. Chỉ bản dev. */
export function mockSummitMode(): MockSummitMode | '' {
  if (!import.meta.env.DEV) return '';
  try {
    // Tham số URL chỉ ghi vào sessionStorage khi URL đổi, để nút nhảy giai đoạn không bị URL cũ đè lại.
    if (location.search !== urlSeen) {
      urlSeen = location.search;
      const q = new URLSearchParams(urlSeen).get('mocksummit');
      if (q !== null) sessionStorage.setItem('nxt-mocksummit', q);
    }
    const v = sessionStorage.getItem('nxt-mocksummit') ?? '';
    if (v === '1') return 'knockout';
    return (MODES as string[]).includes(v) ? (v as MockSummitMode) : '';
  } catch { return ''; }
}

export const mockSummit = (): boolean => mockSummitMode() !== '';

/** Có dùng được Giải Đỉnh Cao không: có backend hoặc đang chạy bản giả. */
export const summitOnline = (): boolean => mockSummit() || apiEnabled();

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<SummitResult<T>> {
  const s = await currentSession();
  if (!s) return { ok: false, error: NEED_NET, net: true };
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  let res: Response;
  try {
    const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders(s, path) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl?.signal });
  } catch {
    return { ok: false, error: NET_FAIL, net: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* thân rỗng */ }
  if (!res.ok) {
    noteRoleFailure(res.status, data);
    const err = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
    if (res.status === 501 || res.status === 404) return { ok: false, error: err || 'Máy chủ chưa mở Giải Đỉnh Cao, thử lại sau nhé.' };
    if (res.status >= 500 || res.status === 429 || res.status === 408) return { ok: false, error: err || NET_FAIL, net: true };
    return { ok: false, error: err || `Lỗi ${res.status}` };
  }
  if (data === null) return { ok: false, error: NET_FAIL, net: true };
  return { ok: true, data: data as T };
}

const done = <T>(data: T): Promise<SummitResult<T>> => Promise.resolve({ ok: true, data });
const fail = <T>(error: string): Promise<SummitResult<T>> => Promise.resolve({ ok: false, error });

// Hình dạng trả lời: trường hỏng thì về mặc định, dòng hỏng bị bỏ

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const stageOf = (x: unknown): SummitStage | null => (typeof x === 'string' && (STAGES as string[]).includes(x) ? (x as SummitStage) : null);

const validTeam = (x: unknown): UnitInput[] =>
  Array.isArray(x) ? (x as UnitInput[]).filter(u => u && typeof u.heroId === 'string' && !!content.heroes[u.heroId] && typeof u.cell === 'number') : [];

export function parseStatus(x: unknown): SummitStatus {
  const o = obj(x);
  const phase = str(o['phase']) as SummitPhase;
  const c = o['champion'] ? obj(o['champion']) : null;
  const reached = stageOf(o['reached']);
  return {
    week: str(o['week']), phase: SUMMIT_PHASES.includes(phase) ? phase : 'idle', nextAt: num(o['nextAt']),
    entrant: o['entrant'] === true, coins: Math.max(0, num(o['coins'])),
    ...(reached ? { reached } : {}),
    ...(c && typeof c['name'] === 'string' ? {
      champion: {
        name: c['name'], power: num(c['power']),
        ...(typeof c['playerId'] === 'string' ? { playerId: c['playerId'] } : {}),
        ...(typeof c['avatar'] === 'string' ? { avatar: c['avatar'] } : {})
      }
    } : {})
  };
}

function parseEntrant(x: unknown, i: number): SummitEntrant {
  const o = obj(x);
  const pet = cleanPetInput(o['pet'], defaultContent());
  return {
    seed: num(o['seed'], i), name: str(o['name'], '?'), power: num(o['power']), arenaRank: num(o['arenaRank']), team: validTeam(o['team']),
    ...(typeof o['playerId'] === 'string' ? { playerId: o['playerId'] } : {}),
    ...(o['bot'] === true ? { bot: true } : {}),
    ...(typeof o['avatar'] === 'string' ? { avatar: o['avatar'] } : {}),
    ...(typeof o['frame'] === 'string' ? { frame: o['frame'] } : {}),
    ...(pet ? { pet } : {})
  };
}

export function parseMatch(x: unknown): SummitMatch | null {
  const o = obj(x);
  const stage = stageOf(o['stage']);
  if (typeof o['id'] !== 'string' || !stage) return null;
  const w = o['wins'];
  const wins = Array.isArray(w) && w.length === 2 ? [num(w[0]), num(w[1])] as [number, number] : undefined;
  return {
    id: o['id'], stage, a: num(o['a'], -1), b: num(o['b'], -1), at: num(o['at']),
    winner: typeof o['winner'] === 'number' ? o['winner'] : null, predictUntil: num(o['predictUntil']),
    ...(wins ? { wins } : {})
  };
}

export function parseBracket(x: unknown): SummitBracket {
  const o = obj(x);
  const entrants = Array.isArray(o['entrants']) ? o['entrants'].map(parseEntrant) : [];
  const groups = Array.isArray(o['groups']) ? o['groups'].map(obj).map((g, i) => ({
    id: str(g['id'], String(i + 1)),
    members: Array.isArray(g['members']) ? g['members'].filter((m): m is number => typeof m === 'number') : [],
    standings: Array.isArray(g['standings']) ? g['standings'].map(obj).filter(s => typeof s['seed'] === 'number').map(s => ({
      seed: s['seed'] as number, wins: num(s['wins']), losses: num(s['losses'])
    })) : []
  })) : [];
  const matches = Array.isArray(o['matches']) ? o['matches'].map(parseMatch).filter((m): m is SummitMatch => !!m) : [];
  return { week: str(o['week']), entrants, groups, matches, champion: typeof o['champion'] === 'number' ? o['champion'] : null };
}

export function parseReplay(x: unknown): SummitMatchReplay | null {
  const o = obj(x);
  const match = parseMatch(o['match']);
  if (!match) return null;
  const games = Array.isArray(o['games']) ? o['games'].map(obj).filter(g => {
    const i = obj(g['input']);
    return typeof i['seed'] === 'number' && i['left'] && i['right'];
  }).map(g => ({ input: g['input'] as BattleInput, winner: num(g['winner']) })) : [];
  return { match, games };
}

export function parsePredictions(x: unknown): SummitPrediction[] {
  if (!Array.isArray(x)) return [];
  return x.map(obj).filter(p => typeof p['matchId'] === 'string').map(p => ({
    matchId: p['matchId'] as string, pick: num(p['pick']), amount: num(p['amount']), at: num(p['at']),
    correct: typeof p['correct'] === 'boolean' ? p['correct'] : null, payout: num(p['payout'])
  }));
}

// Route

export function loadSummitStatus(): Promise<SummitResult<SummitStatus>> {
  if (mockSummit()) return done(mockStatus());
  return call<unknown>('/v1/summit').then(r => (r.ok ? { ok: true, data: parseStatus(r.data) } : r));
}

/** Nhánh đấu tuần week (bỏ trống là tuần hiện tại). */
export function loadSummitBracket(week?: string): Promise<SummitResult<SummitBracket>> {
  if (mockSummit()) {
    const m = ensureMock();
    if (week && week !== m.bracket.week) return week === m.last.week ? done(structuredClone(m.last)) : fail(t('summit.bracket.empty'));
    return done(structuredClone(m.bracket));
  }
  const q = week ? `?week=${encodeURIComponent(week)}` : '';
  return call<unknown>(`/v1/summit/bracket${q}`).then(r => (r.ok ? { ok: true, data: parseBracket(r.data) } : r));
}

export function loadSummitMatch(id: string, week?: string): Promise<SummitResult<SummitMatchReplay>> {
  if (mockSummit()) {
    const r = mockReplay(id);
    return r ? done(r) : fail(t('summit.replay.load_fail'));
  }
  // Ghép: route nhận ?week= (id trận chỉ duy nhất trong một tuần), nên xem lại được trận tuần trước.
  const q = week ? `?week=${encodeURIComponent(week)}` : '';
  return call<unknown>(`/v1/summit/match/${encodeURIComponent(id)}${q}`).then(r => {
    if (!r.ok) return r;
    const p = parseReplay(r.data);
    return p && p.games.length ? { ok: true, data: p } : { ok: false, error: t('summit.replay.load_fail') };
  });
}

export function loadSummitPredictions(): Promise<SummitResult<SummitPrediction[]>> {
  if (mockSummit()) return done(structuredClone(ensureMock().predictions));
  return call<unknown>('/v1/summit/predictions').then(r => (r.ok ? { ok: true, data: parsePredictions(r.data) } : r));
}

/** Đặt amount xu vào bên pick (0 là a, 1 là b) của trận matchId: lệnh summit_predict (server quyết), bản giả thì ghi vào bộ nhớ. */
export async function predictSummit(matchId: string, pick: 0 | 1, amount: number): Promise<SummitResult<null>> {
  if (mockSummit()) return mockPredict(matchId, pick, amount);
  if (!apiEnabled()) return { ok: false, error: NEED_NET, net: true };
  const r = await useGame.getState().dispatchAsync({ kind: 'summit_predict', matchId, pick, amount });
  if (!r.ok) return { ok: false, error: r.error, net: r.error === NEED_NET || r.error === NET_FAIL };
  return { ok: true, data: null };
}

/** Chỉ dev, staging: nhảy giai đoạn giải tuần này. Bản giả thì dựng lại giải giả ở giai đoạn đó. */
export function devSummitPhase(phase: SummitPhase): Promise<SummitResult<SummitStatus>> {
  if (mockSummit()) {
    const mode: MockSummitMode = phase === 'idle' ? 'locked' : phase;
    try { sessionStorage.setItem('nxt-mocksummit', mode); } catch { /* bộ nhớ bị chặn */ }
    M = buildMock(mode);
    return done(mockStatus());
  }
  return call<unknown>('/v1/summit/dev/phase', 'POST', { phase }).then(r => (r.ok ? { ok: true, data: parseStatus(r.data) } : r));
}

/** Xu dự đoán đang có: bản giả lấy ở giải giả, thật thì state.items (status.coins chỉ để hiện nhanh). */
export function summitCoins(status: SummitStatus | null): number {
  if (mockSummit()) return ensureMock().coins;
  const have = useGame.getState().state.items[summitData.predict.currency];
  return typeof have === 'number' ? have : status?.coins ?? 0;
}

// Tiện ích nhánh đấu (dùng chung màn và bản giả)

/** Vòng xa nhất seed đã tới theo các trận (đã đánh hay đang chờ), vô địch là 'champion'. */
export function reachedOf(b: SummitBracket, seed: number): SummitStage | null {
  if (b.champion === seed) return 'champion';
  let best = -1;
  for (const m of b.matches) if (m.a === seed || m.b === seed) best = Math.max(best, STAGES.indexOf(m.stage));
  return best >= 0 ? STAGES[best]! : null;
}

/** Trận còn nhận dự đoán lúc now. */
export const openForPredict = (m: SummitMatch, now: number) => m.winner === null && m.predictUntil > now && m.a >= 0 && m.b >= 0;

// Bản giả

interface MockDb {
  mode: MockSummitMode;
  bracket: SummitBracket;
  last: SummitBracket;
  phase: SummitPhase;
  nextAt: number;
  coins: number;
  predictions: SummitPrediction[];
  /** Hạt giống của sếp trong giải giả, -1 là không có. */
  me: number;
}

let M: MockDb | null = null;

function ensureMock(): MockDb {
  const mode = mockSummitMode() || 'knockout';
  if (!M || M.mode !== mode) M = buildMock(mode);
  return M;
}

/** Xóa bản giả (test). */
export function resetMockSummit(): void { M = null; urlSeen = null; }

function mockStatus(): SummitStatus {
  const m = ensureMock();
  const b = m.bracket;
  const champ = b.champion !== null ? b.entrants[b.champion] : undefined;
  const reached = m.me >= 0 ? reachedOf(b, m.me) : null;
  return {
    week: b.week, phase: m.phase, nextAt: m.nextAt, entrant: m.me >= 0, coins: m.coins,
    ...(reached ? { reached } : {}),
    ...(champ ? { champion: { name: champ.name, power: champ.power, ...(champ.playerId ? { playerId: champ.playerId } : {}), ...(champ.avatar ? { avatar: champ.avatar } : {}) } } : {})
  };
}

const ri = (rng: Rng, a: number, b: number) => a + Math.floor(rng.next() * (b - a + 1));

/** Đội phòng thủ giả: đội địch của ải quanh tiến độ người chơi (đã cân theo ải), bỏ tên và cờ boss. */
function mockTeam(stage: number): UnitInput[] {
  return stageDef(Math.max(1, stage)).team.units.map(u => {
    const { boss: _b, name: _n, maxHp: _m, hp: _h, ...rest } = u;
    return rest;
  });
}

function mockName(rng: Rng, used: Set<string>): string {
  const list = botNames.names;
  for (let k = 0; k < 8; k++) {
    const n = list[ri(rng, 0, list.length - 1)]!;
    const name = n.suffix ? `${n.name}_${ri(rng, 100, 999)}` : n.name;
    if (!used.has(name)) { used.add(name); return name; }
  }
  const name = `${list[0]!.name}_${ri(rng, 1000, 9999)}`;
  used.add(name);
  return name;
}

const weekShift = (week: string, days: number): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(week);
  if (!m) return week;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return d.toISOString().slice(0, 10);
};

function mockEntrants(salt: number, withMe: boolean): { entrants: SummitEntrant[]; me: number } {
  const st = useGame.getState().state;
  const stage = Math.max(summitStage(), st.campaign.cleared);
  const frames = profileData.frames.map(f => f.id).filter(id => id !== 'vo_dich');
  const used = new Set<string>();
  const raw = Array.from({ length: summitData.size }, (_, i) => {
    const rng = new Rng(hashSeed(salt, i + 1));
    const s = Math.max(1, Math.min(300, stage + 24 - Math.floor(i * 0.55) + ri(rng, -6, 6)));
    const team = mockTeam(s);
    const bot = i >= summitData.size - 6;
    return {
      name: mockName(rng, used), avatar: team[0]?.heroId, team, power: Math.round(teamPower(team, content)), bot,
      frame: rng.next() < 0.6 ? frames[ri(rng, 0, frames.length - 1)] : undefined
    };
  });
  raw.sort((a, b) => b.power - a.power);
  let me = -1;
  if (withMe) {
    me = 6;
    const team = lineupInput(st);
    raw[me] = {
      name: st.profile?.name || t('summit.match.me'), avatar: st.profile?.avatar || team[0]?.heroId, team,
      power: campaignPower(st), bot: false, frame: st.profile?.frame || undefined
    };
  }
  // Ô của mình mang Linh Thú đang mang như entrant thật (người giả khác không có).
  const myPet = withMe ? petInputOf(st, defaultContent()) : undefined;
  const entrants: SummitEntrant[] = raw.map((r, i) => {
    // Người giả có Linh Thú thì lực chiến cộng như entrant thật; ô của mình đã tính trong campaignPower.
    const p = i === me ? (myPet ? { pet: myPet } : {}) : r.bot ? {} : mockPet(i);
    const extra = i !== me && p.pet ? petPower(p.pet.petId, p.pet.level, p.pet.star) : 0;
    return {
      seed: i, name: r.name, power: r.power + extra, team: r.team, arenaRank: i + 1 + (r.bot ? 40 : 0),
      ...(r.bot ? { bot: true } : { playerId: i === me ? MOCK_ME : `mock-p${salt}-${i}` }),
      ...(r.avatar ? { avatar: r.avatar } : {}),
      ...(r.frame ? { frame: r.frame } : {}),
      ...p
    };
  });
  return { entrants, me };
}

/** Linh Thú giả cho người giả (không phải ghế bù), tất định theo hạt giống: ba phần tư số người có. */
function mockPet(seed: number): { pet?: SummitEntrant['pet'] } {
  if (seed % 4 === 3) return {};
  const star = Math.max(1, petData.maxStar - Math.floor(seed / 6));
  return { pet: { petId: petData.order[seed % petData.order.length]!, star, level: petLevelCap(star) } };
}

const summitStage = (): number => unlockStage('summit', defaultContent());

interface MockPlan {
  /** Tới đâu thì dừng: số lượt vòng bảng đã đánh (0 tới 3), số vòng loại đã đánh, số trận đã đánh của vòng đang dở. */
  groupRounds: number;
  koDone: number;
  koPartial: number;
}

const PLANS: Record<MockSummitMode, MockPlan> = {
  locked: { groupRounds: 0, koDone: 0, koPartial: 0 },
  groups: { groupRounds: 2, koDone: 0, koPartial: 0 },
  knockout: { groupRounds: 3, koDone: 1, koPartial: 4 },
  final: { groupRounds: 3, koDone: 4, koPartial: 0 },
  done: { groupRounds: 3, koDone: 5, koPartial: 0 }
};

/** Lượt vòng bảng của id trận A2-1 (1 tới 3). */
const groupRound = (id: string) => Number(/^[A-Z]+(\d+)-/.exec(id)?.[1] ?? 1);

/**
 * Dựng một nhánh đấu giả tới mốc plan bằng đúng các hàm nhánh đấu của @nxt/data (summitGroups, summitGroupMatches,
 * summitStandings, summitKnockout, summitNextRound); thắng thua theo lực chiến cộng may rủi, sếp (me) thắng mọi trận của mình.
 * Giờ trận dời quanh now: trận đã đánh ở quá khứ, trận chờ ở tương lai để còn nhận dự đoán.
 */
function mockBracket(week: string, salt: number, plan: MockPlan, withMe: boolean, now: number): { bracket: SummitBracket; me: number } {
  const { entrants, me } = mockEntrants(salt, withMe);
  const groupsIdx = summitGroups(entrants.length);
  const results: SummitGameResult[] = [];
  const matches: SummitMatch[] = [];
  // Trận đã đánh rải đều trong 20 giờ trước now (tối đa 9 phút một trận), trận chờ cách nhau 25 phút từ 40 phút sau now.
  const playedCount = plan.groupRounds * 2 * groupsIdx.length + [16, 8, 4, 2, 1].slice(0, plan.koDone).reduce((x, y) => x + y, 0) + plan.koPartial;
  const step = Math.min(9 * 60000, Math.floor((20 * HOUR) / Math.max(1, playedCount)));
  let pastAt = now - 21 * HOUR;
  let futureAt = now + 40 * 60000;
  const play = (m: SummitMatchPlan, played: boolean): SummitMatch => {
    const at = played ? (pastAt += step) : (futureAt += 25 * 60000);
    const out: SummitMatch = { ...m, at, predictUntil: summitPredictUntil(at) };
    if (played) {
      const rng = new Rng(hashSeed(salt, out.id));
      const pa = entrants[m.a]!.power / Math.max(1, entrants[m.a]!.power + entrants[m.b]!.power);
      const w = m.a === me ? m.a : m.b === me ? m.b : rng.next() < 0.25 + pa * 0.5 ? m.a : m.b;
      out.winner = w;
      const loserAlive = ri(rng, 0, 1);
      results.push({ a: m.a, b: m.b, winner: w, aliveA: w === m.a ? ri(rng, 1, 5) : loserAlive, aliveB: w === m.b ? ri(rng, 1, 5) : loserAlive, time: ri(rng, 25, 88) });
      const { bestOf, need } = summitGamesOf(m.stage);
      if (bestOf > 1) out.wins = w === m.a ? [need, ri(rng, 0, need - 1)] : [ri(rng, 0, need - 1), need];
    }
    matches.push(out);
    return out;
  };
  for (const m of summitGroupMatches(week, groupsIdx)) play(m, groupRound(m.id) <= plan.groupRounds);
  const groups = groupsIdx.map((members, gi) => ({
    id: summitGroupId(gi), members,
    standings: summitStandings(members, results).map(s => ({ seed: s.seed, wins: s.wins, losses: s.losses }))
  }));
  let champion: number | null = null;
  if (plan.groupRounds >= 3) {
    let round: SummitMatchPlan[] = summitKnockout(groups.map(g => g.standings.map(s => s.seed)), week);
    for (let k = 0; round.length; k++) {
      const played = k < plan.koDone;
      const partial = k === plan.koDone ? plan.koPartial : 0;
      const ms = round.map((m, i) => play(m, played || i < partial));
      if (!played) {
        // Vòng kế chỉ có trận khi hai trận nuôi đều xong.
        for (let i = 0; i + 1 < ms.length; i += 2) {
          const x = ms[i]!, y = ms[i + 1]!;
          if (x.winner === null || y.winner === null) continue;
          const nx = summitNextRound([x, y], week)[0];
          if (nx) play({ ...nx, id: nx.id.replace(/-\d+$/, `-${i / 2 + 1}`) }, false);
        }
        break;
      }
      if (ms[0]!.stage === 'final') { champion = ms[0]!.winner; break; }
      round = summitNextRound(ms, week);
    }
  }
  return { bracket: { week, entrants, groups, matches, champion }, me };
}

function buildMock(mode: MockSummitMode): MockDb {
  const now = gameNow();
  const week = summitWeekOf(now);
  const st = useGame.getState().state;
  const withMe = st.campaign.cleared >= summitStage();
  const { bracket, me } = mockBracket(week, 4201, PLANS[mode], withMe, now);
  const { bracket: last } = mockBracket(weekShift(week, -7), 4199, PLANS.done, false, now - 7 * 24 * HOUR);
  const phase: SummitPhase = mode;
  const hours = { locked: 6.5, groups: 3.2, knockout: 11.4, final: 1.6, done: 70.3 }[mode];
  // Dự đoán giả: hai trận đã đánh (một trúng một trật) và một trận còn chờ nếu có.
  const predictions: SummitPrediction[] = [];
  const playedOthers = bracket.matches.filter(m => m.winner !== null && m.a !== me && m.b !== me);
  const pick = (m: SummitMatch, right: boolean): SummitPrediction => {
    const p = right ? (m.winner === m.a ? 0 : 1) : (m.winner === m.a ? 1 : 0);
    const amount = right ? 50 : 30;
    return { matchId: m.id, pick: p, amount, at: m.at - HOUR, correct: right, payout: right ? amount * summitData.predict.payout : 0 };
  };
  const pa = playedOthers[playedOthers.length - 1];
  const pb = playedOthers[playedOthers.length - 3];
  if (pa) predictions.push(pick(pa, true));
  if (pb) predictions.push(pick(pb, false));
  const pending = bracket.matches.find(m => openForPredict(m, now) && m.a !== me && m.b !== me);
  if (pending && mode !== 'final') predictions.push({ matchId: pending.id, pick: 0, amount: 20, at: now - 600000, correct: null, payout: 0 });
  return { mode, bracket, last, phase, nextAt: now + Math.round(hours * HOUR), coins: 260, predictions: predictions.sort((a, b) => b.at - a.at), me };
}

function mockPredict(matchId: string, pick: 0 | 1, amount: number): Promise<SummitResult<null>> {
  const m = ensureMock();
  const p = summitData.predict;
  const match = m.bracket.matches.find(x => x.id === matchId);
  if (!match || !openForPredict(match, gameNow())) return fail('Trận này hết nhận dự đoán rồi sếp.');
  if (m.predictions.some(x => x.matchId === matchId)) return fail(t('summit.predict.placed'));
  if (match.a === m.me || match.b === m.me) return fail(t('summit.predict.entrant_lock'));
  const amt = Math.floor(amount);
  if (!(amt >= p.min && amt <= p.max)) return fail(`Đặt từ ${p.min} tới ${p.max} xu thôi sếp.`);
  if (m.coins < amt) return fail(t('summit.predict.no_coins'));
  m.coins -= amt;
  m.predictions.unshift({ matchId, pick, amount: amt, at: gameNow(), correct: null, payout: 0 });
  return done(null);
}

/**
 * Xem lại trận giả: đầu vào từng ván dựng bằng summitGameInput (đổi bên theo ván như server), thử vài salt giả bằng simulateBattle
 * cho tới khi ván ra đúng người cần thắng của nhánh. Chung kết: người thua chuỗi lấy trước số ván của mình, người thắng lấy ván cuối.
 */
function mockReplay(id: string): SummitMatchReplay | null {
  const m = ensureMock();
  const b = m.bracket.matches.some(x => x.id === id) ? m.bracket : m.last;
  const match = b.matches.find(x => x.id === id);
  if (!match || match.winner === null) return null;
  const teamOf = (seed: number) => b.entrants[seed]?.team ?? [];
  if (!teamOf(match.a).length || !teamOf(match.b).length) return null;
  const loser = match.winner === match.a ? match.b : match.a;
  const [wa, wb] = match.wins ?? (match.winner === match.a ? [1, 0] : [0, 1]);
  const wL = match.winner === match.a ? wb : wa;
  const wW = match.winner === match.a ? wa : wb;
  const order: number[] = [];
  let lw = wL, ww = Math.max(0, wW - 1);
  while (lw > 0 || ww > 0) {
    if (ww >= lw && ww > 0) { order.push(match.winner); ww--; } else { order.push(loser); lw--; }
  }
  order.push(match.winner);
  const games = order.map((want, g) => {
    let pick: { input: ReturnType<typeof summitGameInput>['input']; winner: number } | null = null;
    for (let k = 0; k < 10; k++) {
      const gi = summitGameInput(b.week, `mock-${k}`, match, g, teamOf);
      const input = summitWithPets(gi.input, gi.left, gi.right, seed => b.entrants[seed]?.pet);
      const w = simulateBattle(input, content).winner === 0 ? gi.left : gi.right;
      if (!pick || w === want) pick = { input, winner: w };
      if (w === want) break;
    }
    return pick!;
  });
  return { match: structuredClone(match), games };
}

/** Hai bên ván game: hạt giống đứng trái, phải (theo luật đổi bên của data). */
export const gameSides = summitGameSides;
