// Gọi route Bang chiến. Hợp đồng route và kiểu ở @nxt/core net-guildwar.ts.
// Mọi hàm trả WarResult: ok kèm dữ liệu, hoặc lỗi kèm cờ net (mất mạng) để màn hiện Thử lại. Trận không ở đây: đánh ô là
// start_battle { mode: 'guild_war', war, cell } qua components/guildwar/battle.ts.
// Offline (không có backend) thì màn báo cần mạng. Bản dev có `?mockwar=<giai đoạn>` (nhớ trong sessionStorage, `mockwar=0` tắt)
// dùng chiến trường giả trong bộ nhớ của tab, không gọi mạng: register (bấm ghi danh được), registered (đã ghi danh, chờ ghép),
// matching (đã qua giờ ghi danh, máy chủ đang ghép cặp: status.matching),
// battle (1 cũng là battle: bản đồ hai thành có sẵn sao, đánh giả cập nhật sao, lượt, nhật ký), result (thắng), lose (thua),
// rest (nghỉ, kết quả tuần vừa rồi). Kèm `mockrole=member` của bang giả thì ghi danh bị khóa kèm lý do.
import type { GuildWarCell, GuildWarLogEntry, GuildWarMap, GuildWarRankRow, GuildWarSide, GuildWarStatus } from '@nxt/core';
import { cleanExtra, cleanPetInput, defaultContent } from '@nxt/core';
import { botNames, content, guildWarAt, guildWarData, guildWarStars, petData, petLevelCap, stageDef } from '@nxt/data';
import type { GuildWarPhase } from '@nxt/data';
import { hashSeed, Rng, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { campaignPower, gameNow, useGame } from '../app/store';
import { t, tRaw } from '../i18n';
import { API_URL, apiEnabled, authHeaders } from './api';
import { noteRoleFailure } from './role';
import { currentSession, NEED_NET, NET_FAIL } from './sync';

export type WarResult<T> = { ok: true; data: T } | { ok: false; error: string; net?: boolean };

const TIMEOUT_MS = 12000;
export const MOCK_ME = 'mock-me';

export type MockWarMode = 'register' | 'registered' | 'matching' | 'battle' | 'result' | 'lose' | 'rest';
const MODES: MockWarMode[] = ['register', 'registered', 'matching', 'battle', 'result', 'lose', 'rest'];
let urlSeen: string | null = null;

/** Giai đoạn của bản giả (`?mockwar=`), rỗng là không giả. Chỉ bản dev. */
export function mockWarMode(): MockWarMode | '' {
  if (!import.meta.env.DEV) return '';
  try {
    // Tham số URL chỉ ghi vào sessionStorage khi URL đổi, để nút nhảy giai đoạn (devWarPhase) không bị URL cũ đè lại.
    if (location.search !== urlSeen) {
      urlSeen = location.search;
      const q = new URLSearchParams(urlSeen).get('mockwar');
      if (q !== null) sessionStorage.setItem('nxt-mockwar', q);
    }
    const v = sessionStorage.getItem('nxt-mockwar') ?? '';
    if (v === '1') return 'battle';
    return (MODES as string[]).includes(v) ? (v as MockWarMode) : '';
  } catch { return ''; }
}

export function mockWar(): boolean {
  return mockWarMode() !== '';
}

/** Có dùng được Bang chiến không: có backend hoặc đang chạy bản giả. */
export function warOnline(): boolean {
  return mockWar() || apiEnabled();
}

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<WarResult<T>> {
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
    if (res.status === 501 || res.status === 404) return { ok: false, error: err || 'Máy chủ chưa mở Bang chiến, thử lại sau nhé.' };
    if (res.status >= 500 || res.status === 429 || res.status === 408) return { ok: false, error: err || NET_FAIL, net: true };
    return { ok: false, error: err || `Lỗi ${res.status}` };
  }
  if (data === null) return { ok: false, error: NET_FAIL, net: true };
  return { ok: true, data: data as T };
}

const done = <T>(data: T): Promise<WarResult<T>> => Promise.resolve({ ok: true, data });
const fail = <T>(error: string): Promise<WarResult<T>> => Promise.resolve({ ok: false, error });

// Hình dạng trả lời: trường hỏng thì về mặc định, dòng hỏng bị bỏ

const PHASES: GuildWarPhase[] = ['register', 'battle', 'result', 'rest'];
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

function parseSide(x: unknown): GuildWarSide {
  const o = obj(x);
  return {
    guildId: str(o['guildId']), name: str(o['name'], '?'), stars: num(o['stars']), time: num(o['time']),
    ...(typeof o['badge'] === 'string' ? { badge: o['badge'] } : {}),
    ...(o['virtual'] === true ? { virtual: true } : {})
  };
}

export function parseStatus(x: unknown): GuildWarStatus {
  const o = obj(x);
  const m = o['match'] ? obj(o['match']) : null;
  const r = o['result'] ? obj(o['result']) : null;
  const phase = str(o['phase']) as GuildWarPhase;
  return {
    week: str(o['week']), season: Math.max(1, num(o['season'], 1)), phase: PHASES.includes(phase) ? phase : 'rest',
    nextAt: num(o['nextAt']), registered: o['registered'] === true, matching: o['matching'] === true,
    canRegister: o['canRegister'] === true, registerLock: str(o['registerLock']),
    match: m && typeof m['warId'] === 'string' ? { warId: m['warId'], us: parseSide(m['us']), them: parseSide(m['them']) } : null,
    attacksLeft: Math.max(0, num(o['attacksLeft'])),
    ...(r ? { result: { win: r['win'] === true, myStars: num(r['myStars']), myAttacks: num(r['myAttacks']) } } : {})
  };
}

function parseCell(x: unknown): GuildWarCell | null {
  const o = obj(x);
  if (typeof o['id'] !== 'string' || typeof o['playerId'] !== 'string') return null;
  const team = Array.isArray(o['team'])
    ? (o['team'] as UnitInput[]).filter(u => u && typeof u.heroId === 'string' && !!content.heroes[u.heroId] && typeof u.cell === 'number')
    : undefined;
  return {
    id: o['id'], gate: num(o['gate'], Number(o['id'].split('-')[0]) || 0), playerId: o['playerId'], name: str(o['name'], '?'),
    power: num(o['power']), stars: Math.max(0, Math.min(3, num(o['stars']))),
    ...(typeof o['avatar'] === 'string' ? { avatar: o['avatar'] } : {}),
    ...(team ? { team } : {}),
    ...(() => { const extra = team ? cleanExtra(o['extra'], team) : undefined; return extra ? { extra } : {}; })(),
    // Linh Thú của ô bang địch (kiểm và kẹp như server; hỏng thì bỏ).
    ...(() => { const pet = cleanPetInput(o['pet'], defaultContent()); return pet ? { pet } : {}; })()
  };
}

const cellsOf = (x: unknown) => (Array.isArray(x) ? x.map(parseCell).filter((c): c is GuildWarCell => !!c) : []);

export function parseMap(x: unknown): GuildWarMap {
  const o = obj(x);
  const us = obj(o['us']);
  const them = obj(o['them']);
  return { warId: str(o['warId']), ...(o['multi'] === true ? { multi: true } : {}), us: { ...parseSide(us), cells: cellsOf(us['cells']) }, them: { ...parseSide(them), cells: cellsOf(them['cells']) } };
}

function parseLog(x: unknown): GuildWarLogEntry[] {
  if (!Array.isArray(x)) return [];
  return x.map(obj).filter(o => typeof o['cell'] === 'string').map(o => ({
    at: num(o['at']), attackerId: str(o['attackerId']), attacker: str(o['attacker'], '?'), attackerGuild: str(o['attackerGuild']),
    cell: str(o['cell']), defender: str(o['defender'], '?'), stars: num(o['stars']), gained: num(o['gained'])
  }));
}

function parseRanking(x: unknown): GuildWarRankRow[] {
  if (!Array.isArray(x)) return [];
  return x.map(obj).filter(o => typeof o['guildId'] === 'string').map((o, i) => ({
    rank: num(o['rank'], i + 1), guildId: str(o['guildId']), name: str(o['name'], '?'), points: num(o['points']),
    wins: num(o['wins']), losses: num(o['losses']), ...(typeof o['badge'] === 'string' ? { badge: o['badge'] } : {})
  }));
}

// Route

export function loadWarStatus(): Promise<WarResult<GuildWarStatus>> {
  if (mockWar()) return done(mockStatus());
  return call<unknown>('/v1/guildwar').then(r => (r.ok ? { ok: true, data: parseStatus(r.data) } : r));
}

export function registerWar(): Promise<WarResult<GuildWarStatus>> {
  if (mockWar()) {
    const m = ensureMock();
    if (!m.status.canRegister) return fail(m.status.registerLock || t('guildwar.register.locked'));
    m.status = { ...m.status, registered: true, canRegister: false, registerLock: t('guildwar.register.done') };
    return done(mockStatus());
  }
  return call<unknown>('/v1/guildwar/register', 'POST', {}).then(r => (r.ok ? { ok: true, data: parseStatus(r.data) } : r));
}

export function loadWarMap(): Promise<WarResult<GuildWarMap>> {
  if (mockWar()) {
    const m = ensureMock();
    return m.map ? done(structuredClone(m.map)) : fail('Chưa có bản đồ');
  }
  return call<unknown>('/v1/guildwar/map').then(r => (r.ok ? { ok: true, data: parseMap(r.data) } : r));
}

export function loadWarLog(before?: number): Promise<WarResult<GuildWarLogEntry[]>> {
  if (mockWar()) {
    const all = ensureMock().log;
    return done(all.filter(l => before === undefined || l.at < before).slice(0, 30));
  }
  const q = before !== undefined ? `?before=${encodeURIComponent(String(before))}` : '';
  return call<unknown>(`/v1/guildwar/log${q}`).then(r => (r.ok ? { ok: true, data: parseLog(r.data) } : r));
}

export function loadWarRanking(): Promise<WarResult<GuildWarRankRow[]>> {
  if (mockWar()) return done(mockRanking());
  return call<unknown>('/v1/guildwar/ranking').then(r => (r.ok ? { ok: true, data: parseRanking(r.data) } : r));
}

/** Chỉ dev, staging: nhảy giai đoạn tuần hiện tại cho bang của mình. Bản giả thì dựng lại chiến trường giả ở giai đoạn đó. */
export function devWarPhase(phase: GuildWarPhase): Promise<WarResult<GuildWarStatus>> {
  if (mockWar()) {
    const mode: MockWarMode = phase === 'register' ? 'register' : phase;
    try { sessionStorage.setItem('nxt-mockwar', mode); } catch { /* bộ nhớ bị chặn */ }
    M = buildMock(mode);
    return done(mockStatus());
  }
  return call<unknown>('/v1/guildwar/dev/phase', 'POST', { phase }).then(r => (r.ok ? { ok: true, data: parseStatus(r.data) } : r));
}

// Bản giả

interface MockDb {
  mode: MockWarMode;
  status: GuildWarStatus;
  map: GuildWarMap | null;
  log: GuildWarLogEntry[];
  seq: number;
}

let M: MockDb | null = null;

function ensureMock(): MockDb {
  const mode = mockWarMode() || 'battle';
  if (!M || M.mode !== mode) M = buildMock(mode);
  return M;
}

/** Xóa bản giả (test). */
export function resetMockWar(): void { M = null; urlSeen = null; }

function mockStatus(): GuildWarStatus {
  const m = ensureMock();
  const s = structuredClone(m.status);
  if (s.match && m.map) {
    s.match.us.stars = m.map.us.stars;
    s.match.them.stars = m.map.them.stars;
    s.match.us.time = m.map.us.time;
    s.match.them.time = m.map.them.time;
  }
  return s;
}

const ri = (rng: Rng, a: number, b: number) => a + Math.floor(rng.next() * (b - a + 1));

/** Đội phòng thủ giả: đội địch của ải quanh tiến độ người chơi (đã cân theo ải), bỏ tên và cờ boss. */
function mockTeam(stage: number): UnitInput[] {
  return stageDef(Math.max(1, stage)).team.units.map(u => {
    const { boss: _b, name: _n, maxHp: _m, hp: _h, ...rest } = u;
    return rest;
  });
}

function mockName(rng: Rng): string {
  const list = botNames.names;
  const n = list[ri(rng, 0, list.length - 1)]!;
  return n.suffix ? `${n.name}_${ri(rng, 100, 999)}` : n.name;
}

/** `?mockmulti=1`: vòng cuối mùa giả, mỗi ô ba đội. */
function mockMulti(): boolean {
  try { return new URLSearchParams(location.search).get('mockmulti') === '1'; } catch { return false; }
}

function mockExtra(first: UnitInput[], stage: number): UnitInput[][] {
  const used = new Set(first.map(u => u.heroId));
  const out: UnitInput[][] = [];
  for (let s = stage; s > 0 && out.length < 2; s--) {
    const team = mockTeam(s).filter(u => !used.has(u.heroId));
    if (team.length < 3) continue;
    for (const u of team) used.add(u.heroId);
    out.push(team);
  }
  return out;
}

function mockCells(side: 'us' | 'them', count: number, stage: number, salt: number): GuildWarCell[] {
  const st = useGame.getState().state;
  const gates = guildWarData.gates;
  const perGate = Math.ceil(count / gates);
  return Array.from({ length: count }, (_, i) => {
    const rng = new Rng(hashSeed(salt, i + 1));
    const gate = Math.floor(i / perGate);
    const order = (i % perGate) + 1;
    const me = side === 'us' && i === perGate + 1;
    const s = Math.max(1, Math.min(300, stage + ri(rng, -14, 10)));
    const team = mockTeam(s);
    return {
      id: `${gate}-${order}`, gate, playerId: me ? MOCK_ME : `mock-${side}-${i + 1}`,
      name: me ? st.profile?.name || t('guildwar.map.me') : mockName(rng),
      avatar: team[0]?.heroId, power: me ? campaignPower(st) : Math.round(teamPower(team, content)), stars: 0,
      ...(side === 'them' ? { team, ...(mockMulti() ? { extra: mockExtra(team, s) } : {}), ...mockPet(i, s) } : {})
    };
  });
}

/** Linh Thú giả cho ô bang địch: hai phần ba số ô có, con, sao, cấp tất định theo chỉ số và ải. */
function mockPet(i: number, stage: number): { pet?: GuildWarCell['pet'] } {
  if (stage < 55 || i % 3 === 2) return {};
  const star = Math.max(1, Math.min(petData.maxStar, 1 + Math.floor(stage / 60) - (i % 2)));
  return { pet: { petId: petData.order[i % petData.order.length]!, star, level: Math.min(petLevelCap(star), Math.max(1, Math.round(stage / 2.5))) } };
}

/** Rải sao sẵn cho bản đồ giả: lấy nhiều ô theo tỉ lệ, sao tất định. */
function seedStars(cells: GuildWarCell[], salt: number, share: number): void {
  cells.forEach((c, i) => {
    const rng = new Rng(hashSeed(salt, 50 + i));
    if (rng.next() < share) c.stars = ri(rng, 1, 3);
  });
}

function buildMock(mode: MockWarMode): MockDb {
  const g = useGame.getState().state;
  const now = gameNow();
  const at = guildWarAt(now);
  const { week, season } = at;
  const phase: GuildWarPhase = mode === 'register' || mode === 'registered' ? 'register' : mode === 'lose' ? 'result' : mode === 'matching' ? 'battle' : mode;
  // Mốc giai đoạn kế: lịch thật khi giai đoạn giả trùng hôm nay, không thì số giờ mẫu.
  const hours = { register: 9.3, battle: 5.2, result: 13.7, rest: 20.5 }[phase];
  const stage = Math.max(10, g.campaign.cleared);
  const member = (() => { try { return new URLSearchParams(location.search).get('mockrole') === 'member'; } catch { return false; } })();
  const status: GuildWarStatus = {
    week, season, phase, nextAt: at.phase === phase ? at.nextAt : now + Math.round(hours * 3600000),
    registered: mode !== 'register', matching: mode === 'matching', canRegister: mode === 'register' && !member,
    registerLock: mode === 'register' && member ? 'Chỉ bang trưởng hay phó bang được ghi danh.' : mode === 'register' ? '' : t('guildwar.register.done'),
    match: null, attacksLeft: phase === 'battle' && mode !== 'matching' ? guildWarData.attacksPerDay : 0
  };
  const db: MockDb = { mode, status, map: null, log: [], seq: 0 };
  if (phase === 'register' || mode === 'registered' || mode === 'matching') return db;

  const names = tRaw<Record<string, string>>('guildwar.mock_names') ?? {};
  const us = mockCells('us', 15, stage, 4101);
  const them = mockCells('them', 16, stage, 4102);
  const final = phase !== 'battle';
  seedStars(them, 7, final ? (mode === 'lose' ? 0.5 : 0.85) : 0.4);
  seedStars(us, 8, final ? (mode === 'lose' ? 0.8 : 0.55) : 0.35);
  const sum = (cs: GuildWarCell[]) => cs.reduce((a, c) => a + c.stars, 0);
  const usSide: GuildWarSide = { guildId: 'mock-guild', name: names['us'] ?? 'Bang ta', badge: 'trong_dong', stars: sum(them), time: sum(them) * 41 };
  const themSide: GuildWarSide = { guildId: 'mock-foe', name: names['them'] ?? 'Bang địch', badge: 'den_long', stars: sum(us), time: sum(us) * 47 };
  db.map = { warId: 'mock-war', us: { ...usSide, cells: us }, them: { ...themSide, cells: them }, ...(mockMulti() ? { multi: true } : {}) };
  status.match = { warId: 'mock-war', us: { ...usSide }, them: { ...themSide } };
  if (final) {
    const win = mode !== 'lose';
    status.result = { win, myStars: win ? 7 : 3, myAttacks: 8 };
  }
  // Nhật ký giả từ sao đã rải: mỗi ô có sao là một lượt của bang kia.
  const log: GuildWarLogEntry[] = [];
  const add = (cells: GuildWarCell[], attackers: GuildWarCell[], guild: string, salt: number) => cells.forEach((c, i) => {
    if (!c.stars) return;
    const rng = new Rng(hashSeed(salt, i));
    const a = attackers[ri(rng, 0, attackers.length - 1)]!;
    log.push({ at: now - ri(rng, 5, 60 * 30) * 60000, attackerId: a.playerId, attacker: a.name, attackerGuild: guild, cell: c.id, defender: c.name, stars: c.stars, gained: c.stars });
  });
  add(them, us, usSide.name, 31);
  add(us, them, themSide.name, 32);
  db.log = log.sort((a, b) => b.at - a.at);
  return db;
}

function mockRanking(): GuildWarRankRow[] {
  const names = tRaw<string[]>('guildwar.mock_names.ranking') ?? [];
  const usName = tRaw<string>('guildwar.mock_names.us') ?? '';
  return names.map((name, i) => {
    const rng = new Rng(hashSeed(i + 1, 4141));
    const wins = Math.max(0, 4 - Math.floor(i / 3));
    const losses = Math.min(4 - wins, ri(rng, 0, 1) + (i % 3 === 2 ? 1 : 0));
    return {
      rank: i + 1, guildId: name === usName ? 'mock-guild' : `mock-r${i + 1}`, name, points: 160 - i * 9 - ri(rng, 0, 4),
      wins, losses, badge: ['trong_dong', 'den_long', 'quat_mo', 'but_long', 'chuong_dong', 'thuyen_rong'][i % 6]
    };
  });
}

export interface MockFight { win: boolean; alive: number; stars: number; gained: number; cell: GuildWarCell }

/**
 * Đánh giả một ô thành địch (bản giả, không vào màn trận): thắng thua theo lực chiến hai bên cộng may rủi, sao theo số tướng
 * còn sống (guildWarStars), ô giữ sao cao nhất, bang chỉ thêm phần sao vượt. Bên địch cũng đánh trả một ô của ta cho vui mắt.
 */
export function mockWarFight(cellId: string, myPower: number): WarResult<MockFight> {
  const m = ensureMock();
  if (!m.map || m.status.phase !== 'battle') return { ok: false, error: t('guildwar.cell.not_battle') };
  if (m.status.attacksLeft <= 0) return { ok: false, error: t('guildwar.cell.no_attacks') };
  const cell = m.map.them.cells.find(c => c.id === cellId);
  if (!cell) return { ok: false, error: 'Ô không có trên bản đồ' };
  const rng = new Rng(hashSeed(Date.now(), ++m.seq));
  const ratio = myPower / Math.max(1, cell.power);
  const win = rng.next() < Math.max(0.15, Math.min(0.92, 0.5 + (ratio - 1) * 1.2));
  const alive = win ? ri(rng, 1, 5) : 0;
  const stars = guildWarStars(win, alive);
  const gained = Math.max(0, stars - cell.stars);
  cell.stars = Math.max(cell.stars, stars);
  m.map.us.stars += gained;
  if (gained) m.map.us.time += ri(rng, 25, 70);
  m.status.attacksLeft -= 1;
  const me = m.map.us.cells.find(c => c.playerId === MOCK_ME);
  const now = gameNow();
  m.log.unshift({ at: now, attackerId: MOCK_ME, attacker: me?.name ?? 'Sếp', attackerGuild: m.map.us.name, cell: cell.id, defender: cell.name, stars, gained });
  const open = m.map.us.cells.filter(c => c.stars < 3);
  if (open.length && rng.next() < 0.6) {
    const c = open[ri(rng, 0, open.length - 1)]!;
    const s = ri(rng, 1, 3);
    const g = Math.max(0, s - c.stars);
    c.stars = Math.max(c.stars, s);
    m.map.them.stars += g;
    if (g) m.map.them.time += ri(rng, 25, 70);
    const a = m.map.them.cells[ri(rng, 0, m.map.them.cells.length - 1)]!;
    m.log.unshift({ at: now + 1000, attackerId: a.playerId, attacker: a.name, attackerGuild: m.map.them.name, cell: c.id, defender: c.name, stars: s, gained: g });
  }
  return { ok: true, data: { win, alive, stars, gained, cell: structuredClone(cell) } };
}
