// API giả trong trình duyệt cho ?mock=1 (chụp màn, thử giao diện khi route admin chưa xong). Dữ liệu sống trong bộ nhớ, tải lại trang
// là mất. Hợp đồng theo @nxt/core net-admin.ts; nạp động nên bản thật không kéo @nxt/core vào gói chính.
import { apply, applyLiveEvents, defaultContent, freshState, makeCtx, upcomingLive, validateLiveDefs, validateLivePatch, type GameContent, type LivePatchBody, type LiveReleaseBody, type LiveReviewBody, type LiveDefsBody, type LiveWeeklyBody, type AdminAuditRow, type Command, type AdminGiftcode, type AdminGiftcodeBody, type AdminGrantBody, type AdminMailBody, type AdminMailJob, type AdminPlayerDetail, type AdminPlayerRow, type LiveConfig, type LiveEvents, type LiveFlag, type MetricsResponse, type PlayerState, type AdminVirtualActionBody, type AdminVirtualActionResponse, type AdminVirtualCreateBody, type AdminVirtualCreateResponse, type AdminVirtualDeleteResponse, type AdminVirtualGuildRow, type AdminVirtualListResponse, type AdminVirtualRow, type VirtualConfig, type VirtualFail, type AdminChatMuteBody, type AdminChatPage, type AdminChatReport, type ChatMessage } from '@nxt/core';
import { botNames, contentSeasonAt, eventsData, type EventDef, heroOrder, RELEASE_KINDS, type ReleaseKind, seasonData, skinDef, virtualChat, virtualData, virtualLevelOf } from '@nxt/data';
import { AdminApiError } from './api';
import { sampleHolidayEvents, type LiveSeasonsBody } from './seasonsLocal';
import { fmtTime, fromLocalInput, gameDay, gameDayStart } from './format';
import { mockServerOf, mockServers } from './mockServers';
import eventArtManifest from '../../game/public/ui/events/manifest.json';

const DAY = 86_400_000;
const now0 = Date.now();
const ME = 'dev@nanoxeptran.local';

const names = ['Lão Hạc Đi Rừng', 'Tèo Gánh Team', 'Bé Na Không Nạp', 'Khách 7F3A', 'Sơn Tinh Mất Ngủ', 'Thánh Gióng 2K', 'Chị Hằng Afk', 'Khách 0B91'];
const players: Array<{ row: AdminPlayerRow; state: PlayerState; ban: AdminPlayerDetail['ban']; providers: string[] }> = names.map((name, i) => {
  const createdAt = now0 - (40 - i * 4) * DAY;
  const state = freshState(createdAt);
  state.profile.name = name;
  state.items.vang = 120_000 + i * 53_000;
  state.items.kimcuong = 300 + i * 170;
  state.campaign.cleared = 12 + i * 9;
  const guest = name.startsWith('Khách');
  return {
    row: {
      playerId: `p_${(0x4a3f19 + i * 7717).toString(16)}${i}`,
      name,
      isGuest: guest,
      createdAt,
      lastSeen: now0 - i * 3_700_000,
      stage: state.campaign.cleared,
      banned: i === 5
    },
    state,
    ban: i === 5 ? { reason: 'Dùng tool sửa sát thương, lệch sim 14 trận', at: now0 - 2 * DAY, by: ME } : null,
    providers: guest ? [] : i % 2 ? ['google'] : ['google', 'zalo']
  };
});

const audit: AdminAuditRow[] = [];
let auditId = 1;
function log(action: string, target: string, detail: unknown): void {
  audit.unshift({ id: auditId++, at: Date.now(), actor: ME, action, target, detail: JSON.stringify(detail) });
}
log('giftcode_create', 'RAMATNATRA', { count: 1, maxUses: 5000 });
log('live_flags', 'live:flags', { arena_pvp: true });
log('ban', players[5]!.row.playerId, { banned: true, reason: players[5]!.ban!.reason });
audit.forEach((r, i) => (r.at = now0 - (i + 1) * 5_400_000));

const codes: AdminGiftcode[] = [
  mkCode('RAMATNATRA', [{ item: 'kimcuong', qty: 300 }, { item: 'meme_ticket', qty: 5 }], 5000, 1873, now0 - 3 * DAY, now0 + 10 * DAY, 'Ra mắt Na Tra'),
  mkCode('XINLOIBAOTRI', [{ item: 'kimcuong', qty: 200 }], 0, 642, now0 - 6 * DAY, now0 + 1 * DAY, 'Đền bảo trì 01/11'),
  mkCode('TETSOM2027', [{ item: 'vang', qty: 50_000 }], 1000, 0, now0 + 80 * DAY, now0 + 95 * DAY, 'Tết, chưa mở'),
  { ...mkCode('THUNGHIEM01', [{ item: 'vang', qty: 1000 }], 10, 10, now0 - 20 * DAY, now0 - 5 * DAY, 'Thử nội bộ'), disabled: true }
];

function mkCode(code: string, reward: AdminGiftcode['reward'], maxUses: number, used: number, startsAt: number, expiresAt: number, note: string): AdminGiftcode {
  return { code, reward, maxUses, used, startsAt, expiresAt, disabled: false, note, createdBy: ME, createdAt: startsAt - DAY };
}

const jobs = new Map<string, AdminMailJob & { polls: number }>();

function scheduleEvents(now: number): LiveEvents {
  const week = mondayOf(now);
  const k = Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${eventsData.weekly.epoch}T00:00:00Z`)) / (7 * DAY));
  const rot = eventsData.weekly.rotation;
  const out: LiveEvents['events'] = [];
  if (k >= 0 && rot.length) {
    const id = rot[k % rot.length]!;
    const startAt = gameDayStart(week);
    out.push({ id, run: `${id}@${week}`, startAt, endAt: startAt + 7 * DAY });
  }
  for (const e of eventsData.events) {
    if (!e.start || !e.end) continue;
    const s = Date.parse(e.start);
    const en = Date.parse(e.end);
    if (s <= now && now < en) out.push({ id: e.id, run: `${e.id}@${gameDay(s)}`, startAt: s, endAt: en });
  }
  return { week, events: out, at: now - 3 * 3_600_000 };
}

function mondayOf(ms: number): string {
  const day = gameDay(ms);
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return gameDay(gameDayStart(day) - back * DAY);
}

/** Bản lễ của dữ liệu (eventsData có holiday); dữ liệu chưa có lễ thì bản mẫu như trang Lịch mùa dùng. */
function mockHolidays() {
  const h = eventsData.events.filter(e => e.holiday && e.start && e.end);
  return h.length ? h.sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!)) : sampleHolidayEvents();
}

/** Mẫu: một sự kiện admin đang chạy, một sắp chạy (ảnh thiếu bản _tall), để trang Sự kiện admin và Lịch 8 tuần có đủ trạng thái. */
function mockDefs(): EventDef[] {
  const ruong = eventsData.events.find(e => e.id === 'tuan_ruong');
  const iso = (ms: number) => new Date(ms).toISOString();
  const today = gameDayStart(gameDay(now0));
  const out: EventDef[] = [
    {
      id: 'x2_ruong_cuoi_tuan',
      kind: 'double',
      art: 'tuan_ruong',
      start: iso(today - DAY),
      end: iso(today + 2 * DAY),
      boosts: [
        { kind: 'drop', target: 'chest', mult: 2 },
        { kind: 'currency_mult', item: 'xu_dautruong', mult: 2 }
      ]
    },
    {
      id: 'dua_pho_ban_thang_12',
      kind: 'points',
      art: 'tet',
      start: iso(today + 21 * DAY),
      end: iso(today + 26 * DAY),
      points: ruong?.points ? JSON.parse(JSON.stringify(ruong.points)) : { rules: [{ event: 'dungeon_cleared', points: 20 }], milestones: [{ at: 100, reward: [{ item: 'vang', qty: 30000 }] }] }
    }
  ];
  return out;
}

const ART_KEYS_MOCK = new Set(Object.keys(eventArtManifest as Record<string, string>));

/** Như route thật PUT /v1/admin/live/defs: kiểm phía mock (id, ngày) cộng validateLiveDefs của core; lỗi trả 400 nhiều dòng. */
function checkDefsMock(defs: EventDef[]): string[] {
  const errs: string[] = [];
  const known = new Set(eventsData.events.map(e => e.id));
  const seen = new Set<string>();
  for (const d of defs) {
    if (!/^[a-z][a-z0-9_]{2,47}$/.test(d.id)) errs.push(`${d.id}: id sai dạng`);
    if (known.has(d.id)) errs.push(`${d.id}: id đã có trong dữ liệu`);
    if (seen.has(d.id)) errs.push(`${d.id}: id trùng`);
    seen.add(d.id);
    const s = Date.parse(d.start ?? '');
    const e = Date.parse(d.end ?? '');
    if (!Number.isFinite(s) || !Number.isFinite(e) || !(s < e)) errs.push(`${d.id}: start, end sai`);
    if (d.art && !ART_KEYS_MOCK.has(d.art)) errs.push(`${d.id}: không có ảnh ${d.art}`);
    // Mock giả một lỗi chỉ server biết để thử phần hiện lỗi theo dòng.
    if (d.id.includes('loi')) errs.push(`${d.id}: lỗi giả của mock (id có chữ loi)`);
  }
  return [...errs, ...validateLiveDefs(defs, defaultContent(), ART_KEYS_MOCK)];
}

const live: LiveConfig = {
  flags: { arena_pvp: true, guild: false, world_boss: true, gacha_rate_up: 2, maintenance_note: '' },
  // Mẫu: một tuần đè Banner Tuần, một tuần tắt Tích Nạp, để trang Lịch tuần có đủ trạng thái.
  // Mẫu: mùa thứ ba tính từ mùa hiện tại đè chủ đề Đất Việt, tắt một bản lễ, để trang Lịch mùa có đủ trạng thái.
  events: {
    ...scheduleEvents(now0),
    banners: { '2026-11-30': { ur: 'au_co', ssr: 'na_tra' } },
    off: { '2026-11-23': ['tich_nap'] },
    seasons: { [String(Math.max(1, contentSeasonAt(now0)) + 2)]: 'dat_viet' },
    holidaysOff: mockHolidays()
      // Tắt bản lễ cách hơn 60 ngày để danh sách tự chạy quanh Thứ Sáu Đen, Noel (?now=) vẫn thấy lễ.
      .filter(e => Date.parse(e.start ?? '') > now0 + 60 * DAY)
      .slice(0, 1)
      .map(e => e.id),
    defs: mockDefs()
  },
  content: 'c-20261104-1',
  at: now0
};

const contentVersions = [
  { version: 'c-20261104-1', at: now0 - 2 * 3_600_000, size: 612_331 },
  { version: 'c-20261103-2', at: now0 - 26 * 3_600_000, size: 604_870 },
  { version: 'c-20261103-1', at: now0 - 31 * 3_600_000, size: 604_112 },
  { version: 'c-20261101-1', at: now0 - 3 * DAY, size: 598_040 }
];

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function detail(p: (typeof players)[number]): AdminPlayerDetail {
  return clone({ row: p.row, state: p.state, ban: p.ban, providers: p.providers });
}

function findPlayer(id: string) {
  const p = players.find(x => x.row.playerId === id);
  if (!p) throw new AdminApiError(404, 'Không có người chơi này', `/v1/admin/players/${id}`);
  return p;
}

function randomCode(prefix: string): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return prefix.toUpperCase() + s;
}

// Người chơi ảo (@nxt/core net-virtual.ts)
// ?mockvirtual=off giả server chưa bật VIRTUAL_PLAYERS (GET trả allowed false, route ghi trả 403).

type VGuild = { id: string; name: string; real: number; owned: boolean };

const vOff = new URLSearchParams(location.search).get('mockvirtual') === 'off';
const vRows: AdminVirtualRow[] = [];
const vGuilds: VGuild[] = [
  { id: 'g_7f3a21', name: 'Thiên Hạ Đệ Nhất Bang', real: 14, owned: false },
  { id: 'g_0b91c4', name: 'Hội Ăn Hành', real: 6, owned: false }
];
let vConfig: VirtualConfig = { ...virtualData.defaults };
let vLeftovers = ['KV guild:chat:g_v_old1: 3 tin của người ảo đã xóa (mẫu)'];
let vSeq = 1;

function vRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const vRng = vRand(36);

function vPower(day: number): number {
  return Math.round(3_000 + day * 2_600 + vRng() * day * 400);
}

function vStage(day: number, stage?: number): number {
  return stage ?? virtualLevelOf(day).stage;
}

function vName(): string {
  const n = botNames.names[Math.floor(vRng() * botNames.names.length)]!;
  return n.suffix ? `${n.name}_${1000 + Math.floor(vRng() * 9000)}` : n.name;
}

function vGuildName(g: string): string {
  return vGuilds.find(x => x.id === g)?.name ?? '';
}

function vMakeGuild(name: string): VGuild {
  const g: VGuild = { id: `g_v${(vSeq++).toString(36)}${Math.floor(vRng() * 1e4).toString(36)}`, name, real: 0, owned: true };
  vGuilds.push(g);
  return g;
}

function vCreate(b: AdminVirtualCreateBody, now: number): AdminVirtualCreateResponse {
  const batch = b.batch ?? Math.floor(vRng() * 36 ** 6).toString(36).padStart(6, '0');
  const room = Math.max(0, virtualData.maxTotal - vRows.length);
  const made = Math.min(b.count, room);
  const failed = b.count > made ? [{ error: `Vượt trần ${virtualData.maxTotal} người ảo, bỏ ${b.count - made} người` }] : [];
  const newGuilds: string[] = [];
  for (let i = 0; i < (b.guilds ?? 0); i++) {
    const base = virtualChat.guildNames[(vGuilds.length + i) % virtualChat.guildNames.length]!;
    newGuilds.push(vMakeGuild(`${base} ${vGuilds.filter(g => g.owned).length + 1}`).id);
  }
  const pool = newGuilds.length ? newGuilds : (b.guildIds ?? []);
  const created: string[] = [];
  const start = vRows.filter(r => r.batch === batch).length;
  for (let i = 0; i < made; i++) {
    const day = b.days?.length ? b.days[Math.floor(vRng() * b.days.length)]! : (b.day ?? 7);
    const guildId = pool.length ? pool[i % pool.length]! : '';
    const id = `v_${batch}_${start + i + 1}`;
    vRows.push({
      playerId: id,
      name: vName(),
      avatar: heroOrder[Math.floor(vRng() * heroOrder.length)]!,
      batch,
      day,
      stage: vStage(day, b.stage),
      power: vPower(day),
      guildId,
      guildName: vGuildName(guildId),
      createdAt: now,
      lastActAt: 0
    });
    created.push(id);
  }
  return { batch, created, failed, guilds: newGuilds };
}

function vTargets(t: AdminVirtualActionBody['target']): AdminVirtualRow[] {
  if (t.all) return [...vRows];
  if (t.batch) return vRows.filter(r => r.batch === t.batch);
  const ids = new Set(t.ids ?? []);
  return vRows.filter(r => ids.has(r.playerId));
}

function vJoin(r: AdminVirtualRow, g: string): void {
  r.guildId = g;
  r.guildName = vGuildName(g);
}

function vAction(b: AdminVirtualActionBody, now: number, path: string): AdminVirtualActionResponse {
  const list = vTargets(b.target);
  const failed: VirtualFail[] = [];
  const notes: string[] = [];
  let done = 0;
  const ok = (r: AdminVirtualRow) => {
    done++;
    r.lastActAt = now;
  };
  if (b.target.ids) for (const id of b.target.ids) if (!vRows.some(r => r.playerId === id)) failed.push({ id, error: 'Không có người ảo này' });
  switch (b.action) {
    case 'guild_join': {
      const g = vGuilds.find(x => x.id === b.guildId);
      if (!g) throw new AdminApiError(400, 'Không có bang này', path);
      for (const r of list) {
        const members = g.real + vRows.filter(x => x.guildId === g.id).length;
        if (r.guildId === g.id) failed.push({ id: r.playerId, error: 'Đã ở bang này' });
        else if (members >= 30) failed.push({ id: r.playerId, error: 'Bang đã đủ 30 người' });
        else {
          vJoin(r, g.id);
          ok(r);
        }
      }
      break;
    }
    case 'guild_create':
      list.forEach((r, i) => {
        const base = b.guildName ?? virtualChat.guildNames[i % virtualChat.guildNames.length]!;
        vJoin(r, vMakeGuild(list.length > 1 ? `${base} ${i + 1}` : base).id);
        ok(r);
      });
      notes.push(`Lập ${done} bang ảo.`);
      break;
    case 'guild_leave':
      for (const r of list) {
        if (!r.guildId) failed.push({ id: r.playerId, error: 'Chưa vào bang' });
        else {
          vJoin(r, '');
          ok(r);
        }
      }
      break;
    case 'chat': {
      const topics = Object.keys(virtualChat.topics);
      for (const r of list) {
        if (!r.guildId) {
          failed.push({ id: r.playerId, error: 'Chưa vào bang, không có kênh chat' });
          continue;
        }
        ok(r);
      }
      if (done) {
        const topic = b.topic ?? topics[Math.floor(vRng() * topics.length)]!;
        const lines = virtualChat.topics[topic] ?? [];
        const sample = b.text ?? lines[Math.floor(vRng() * lines.length)] ?? '';
        notes.push(b.text ? `Nói thay: "${b.text}"` : `Chủ đề ${topic}, ví dụ: "${sample}"`);
      }
      break;
    }
    case 'set_defense':
      list.forEach(ok);
      notes.push('Đội phòng thủ là đội mạnh nhất của từng người.');
      break;
    case 'arena_fight': {
      const n = b.count ?? 1;
      let win = 0;
      for (const r of list) {
        ok(r);
        for (let i = 0; i < n; i++) if (vRng() < 0.55) win++;
      }
      notes.push(`${done} người, mỗi người ${n} trận, thắng ${win} trên ${done * n}.`);
      break;
    }
    case 'friend_invite':
      notes.push('Bản mock không gửi lời mời kết bạn thật.');
      break;
    case 'guild_war_signup':
      notes.push('Bản giả: bang ảo đã ghi danh Bang chiến (máy chủ thật xét giai đoạn và số người).');
      break;
    case 'event_boss_fight': {
      const n = b.count ?? 1;
      list.forEach(ok);
      notes.push(`Bản giả: ${done} người, mỗi người ${n} lượt Boss Sự Kiện${b.event ? ` (${b.event})` : ''}.`);
      break;
    }
    case 'event_points':
      list.forEach(ok);
      notes.push(`Bản giả: ${done} người cộng ${b.points ?? 0} điểm vào ${b.event ?? '?'}.`);
      break;
  }
  return { action: b.action, done, failed, notes };
}

function vDelete(q: { batch?: string; id?: string }): AdminVirtualDeleteResponse {
  const gone = vRows.filter(r => (q.id ? r.playerId === q.id : q.batch ? r.batch === q.batch : true));
  const failed: VirtualFail[] = q.id && gone.length === 0 ? [{ id: q.id, error: 'Không có người ảo này' }] : [];
  for (const r of gone) vRows.splice(vRows.indexOf(r), 1);
  let guildsDissolved = 0;
  let guildsHandedOver = 0;
  for (const g of [...vGuilds]) {
    if (!g.owned || vRows.some(r => r.guildId === g.id)) continue;
    if (g.real > 0) {
      g.owned = false;
      guildsHandedOver++;
    } else {
      vGuilds.splice(vGuilds.indexOf(g), 1);
      guildsDissolved++;
    }
  }
  if (!q.id && !q.batch) vLeftovers = [];
  return { deleted: gone.length, guildsDissolved, guildsHandedOver, failed };
}

function vList(q: URLSearchParams): AdminVirtualListResponse {
  const batch = q.get('batch') ?? '';
  const term = (q.get('q') ?? '').trim().toLowerCase();
  const rows = vRows
    .filter(r => (!batch || r.batch === batch) && (!term || r.name.toLowerCase().includes(term) || r.playerId.includes(term)))
    .slice(0, 500);
  const batches = new Map<string, { batch: string; count: number; createdAt: number }>();
  for (const r of vRows) {
    const b = batches.get(r.batch) ?? { batch: r.batch, count: 0, createdAt: r.createdAt };
    b.count++;
    batches.set(r.batch, b);
  }
  const guilds: AdminVirtualGuildRow[] = vGuilds.map(g => {
    const v = vRows.filter(r => r.guildId === g.id).length;
    return { id: g.id, name: g.name, members: g.real + v, virtualMembers: v, virtualOwned: g.owned };
  });
  return { allowed: true, config: vConfig, total: vRows.length, rows, batches: [...batches.values()], guilds };
}

// Hai lô mẫu: "demo" 24 người ngày 7 chia 2 bang ảo, "d30" 12 người trộn ngày 14 và 30 vào bang có sẵn.
{
  const t = now0 - 2 * DAY;
  vCreate({ count: 24, day: 7, guilds: 2, batch: 'demo' }, t);
  vCreate({ count: 12, days: [14, 30], guildIds: ['g_7f3a21'], batch: 'd30' }, t + 5 * 3_600_000);
  vRows.forEach((r, i) => (r.lastActAt = i % 3 === 0 ? 0 : now0 - (i * 7 + 3) * 60_000));
}

function mockVirtual<T>(method: string, seg: string[], q: URLSearchParams, body: unknown, path: string): T {
  const r = (v: unknown) => clone(v) as T;
  const reason = 'VIRTUAL_PLAYERS chưa bật trên máy chủ này (mock ?mockvirtual=off). Đặt VIRTUAL_PLAYERS = "1" ở dev hoặc staging.';
  if (seg.length === 1 && method === 'GET') {
    return vOff ? r({ allowed: false, reason, config: vConfig, total: 0, rows: [], batches: [], guilds: [] }) : r(vList(q));
  }
  if (vOff) throw new AdminApiError(403, reason, path);
  const now = Date.now();
  if (seg[1] === 'check' && method === 'GET') return r({ leftovers: vLeftovers, at: now });
  if (seg.length === 1 && method === 'POST') {
    const b = body as AdminVirtualCreateBody;
    if (!Number.isInteger(b.count) || b.count < 1 || b.count > virtualData.maxBatch) throw new AdminApiError(400, `count phải từ 1 tới ${virtualData.maxBatch}`, path);
    if (b.batch && !/^[a-z0-9]{1,12}$/.test(b.batch)) throw new AdminApiError(400, 'batch chỉ gồm chữ thường, số, 1 đến 12 ký tự', path);
    const res = vCreate(b, now);
    log('virtual_create', res.batch, { body: b, created: res.created.length, failed: res.failed.length });
    return r(res);
  }
  if (seg[1] === 'action' && method === 'POST') {
    const b = body as AdminVirtualActionBody;
    if (!b.target?.ids?.length && !b.target?.batch && !b.target?.all) throw new AdminApiError(400, 'target cần ids, batch hoặc all', path);
    const res = vAction(b, now, path);
    log('virtual_action', b.action, { body: b, done: res.done, failed: res.failed.length });
    return r(res);
  }
  if (seg[1] === 'config' && method === 'PUT') {
    vConfig = { ...(body as VirtualConfig) };
    log('virtual_config', 'virtual', vConfig);
    return r(vConfig);
  }
  if (seg.length === 1 && method === 'DELETE') {
    const query = { batch: q.get('batch') ?? undefined, id: q.get('id') ?? undefined };
    const res = vDelete(query);
    log('virtual_delete', query.id ?? query.batch ?? 'all', { deleted: res.deleted });
    return r(res);
  }
  throw new AdminApiError(404, 'Không có route này (mock)', path);
}

// Chat thế giới (@nxt/core net-chat.ts)
// Phòng Thế Giới 1 đủ dài để thử "Tải tin cũ hơn"; mỗi lần GET tin mới nhất có thể có thêm một tin để thấy tự tải lại.

type ChatRoomKey = `${'world' | 'recruit'}:${number}`;
const CHAT_PAGE = 30;
const chatRooms: Record<'world' | 'recruit', Array<{ room: number; online: number }>> = {
  world: [
    { room: 1, online: 487 },
    { room: 2, online: 131 }
  ],
  recruit: [{ room: 1, online: 618 }]
};
const chatLog = new Map<ChatRoomKey, ChatMessage[]>();
const chatMutes = new Map<string, number>();
let chatSeq = 1;

const chatPeople = [
  { playerId: 'p_4a3f190', name: 'Lão Hạc Đi Rừng', avatar: 'na_tra', code: 'NX4A3F' },
  { playerId: 'p_4a5d0f1', name: 'Tèo Gánh Team', avatar: 'son_tinh', code: 'NX7Q2M' },
  { playerId: 'p_4a7a882', name: 'Bé Na Không Nạp', avatar: 'au_co', code: 'NXB8KD' },
  { playerId: 'p_v_31', name: 'Mõ Làng Online', avatar: 'thanh_giong', code: 'NXM0LA' },
  { playerId: 'p_v_57', name: 'Thím Ba Gacha', code: 'NXT3BG' },
  { playerId: 'p_4ad3d05', name: 'Thánh Gióng 2K', avatar: 'thanh_giong', code: 'NXG2KK' }
];
const chatLines = [
  'ai cho xin đội qua ải 47 với, kẹt 3 ngày rồi',
  'vừa quay 80 phát ra toàn R, nhà phát hành thương tôi quá',
  'Na Tra đánh sướng tay thật',
  'boss thế giới hôm nay ai lên top chưa',
  'ủa sao ải 52 có con trâu biết né',
  'đội này ổn không mọi người',
  'chiều nay Mê Cung tầng 3 khó thật',
  'gm ơi tặng code đi',
  'ai vào bang mình không, bang chill không ép',
  'đi ngủ đây, treo máy mai lấy vàng'
];
const chatSystemLines = [
  'Bé Na Không Nạp vừa triệu hồi được Âu Cơ (UR). Không nạp mà vẫn đỏ, ai tin nổi.',
  'Tèo Gánh Team vừa lọt top 10 Đấu Trường. Cả server run rẩy.',
  'Thánh Gióng 2K vô địch Giải Đỉnh Cao tuần này.'
];

function chatMsg(channel: ChatMessage['channel'], at: number, i: number): ChatMessage {
  const p = chatPeople[i % chatPeople.length]!;
  return { id: `m_${(chatSeq++).toString(36)}`, at, channel, kind: 'text', ...p, text: chatLines[i % chatLines.length] };
}

{
  const world1: ChatMessage[] = [];
  for (let i = 0; i < 72; i++) world1.push(chatMsg('world', now0 - (72 - i) * 95_000, i * 7));
  world1[60] = { ...world1[60]!, text: 'đồ *** này chơi bẩn quá, *** thật', masked: true };
  world1[44] = {
    ...world1[44]!,
    text: 'đội tôi đây, chê đi',
    attach: {
      kind: 'team',
      power: 182_400,
      formation: 'phong_thu',
      units: [
        { heroId: 'na_tra', cell: 1, star: 5, level: 80 },
        { heroId: 'son_tinh', cell: 4, star: 4, level: 78 }
      ]
    }
  };
  world1[52] = { ...world1[52]!, text: 'khoe hàng mới', attach: { kind: 'hero', heroId: 'au_co', star: 5, level: 90, power: 64_200, awakened: true } };
  world1[66] = { ...world1[66]!, text: 'xem pha lật kèo này', attach: { kind: 'clip', clipId: 'clip_8f21', caption: 'Còn 1 máu vẫn thắng' } };
  world1[69] = { ...world1[69]!, kind: 'sticker', text: undefined, sticker: 'cuoi_ra_nuoc_mat' };
  chatSystemLines.forEach((text, k) => {
    const at = world1[20 + k * 22]!.at - 1;
    world1.splice(20 + k * 22, 0, { id: `m_${(chatSeq++).toString(36)}`, at, channel: 'system', kind: 'system', text });
  });
  chatLog.set('world:1', world1);
  chatLog.set(
    'world:2',
    Array.from({ length: 14 }, (_, i) => chatMsg('world', now0 - (14 - i) * 240_000, i * 3 + 1))
  );
  chatLog.set(
    'recruit:1',
    Array.from({ length: 8 }, (_, i) => ({
      ...chatMsg('recruit', now0 - (8 - i) * 900_000, i),
      text: i % 2 ? 'bang tuyển người hoạt động, có quà vào bang' : 'cần 3 bạn đánh bang chiến, ải 40 trở lên',
      attach: {
        kind: 'guild' as const,
        guildId: `g_${(0x7f3a21 + i).toString(16)}`,
        name: ['Hội Ăn Ngủ', 'Lạc Long Quân Đoàn', 'Phố Cổ Gaming'][i % 3]!,
        members: 12 + i * 3,
        minStage: 30 + i * 5
      }
    }))
  );
}

const chatReports: AdminChatReport[] = (() => {
  const w = chatLog.get('world:1')!;
  const pick = (k: number) => clone(w[k]!);
  const masked = w.find(m => m.masked)!;
  return [
    { id: 'r_1', at: now0 - 9 * 60_000, reporterId: 'p_4a7a882', reason: 'abuse', message: clone(masked), handled: false },
    { id: 'r_2', at: now0 - 31 * 60_000, reporterId: 'p_4a3f190', reason: 'spam', message: pick(40), handled: false },
    { id: 'r_3', at: now0 - 2 * 3_600_000, reporterId: 'p_4ad3d05', reason: 'scam', message: { ...pick(30), text: 'nạp hộ kim cương giá rẻ, nhắn zalo 09xx' }, handled: false },
    { id: 'r_4', at: now0 - DAY, reporterId: 'p_4a5d0f1', reason: 'other', message: pick(12), handled: true }
  ];
})();

function chatKey(channel: string, room: number): ChatRoomKey {
  return `${channel === 'recruit' ? 'recruit' : 'world'}:${room}` as ChatRoomKey;
}

function mockChat<T>(method: string, seg: string[], q: URLSearchParams, body: unknown, path: string): T {
  const r = (v: unknown) => clone(v) as T;
  if (seg.length === 1 && method === 'GET') {
    const channel = q.get('channel') === 'recruit' ? 'recruit' : 'world';
    const room = Number(q.get('room') ?? 1) || 1;
    const before = Number(q.get('before') ?? 0);
    const list = chatLog.get(chatKey(channel, room)) ?? [];
    // Thỉnh thoảng có người nói thêm, như phòng thật đang chạy.
    if (!before && Math.random() < 0.45) list.push(chatMsg(channel, Date.now(), Math.floor(Math.random() * 60)));
    const older = before ? list.filter(m => m.at < before) : list;
    const rooms = chatRooms[channel].map(x => ({ ...x, online: Math.max(0, x.online + Math.round((Math.random() - 0.5) * 12)) }));
    const res: AdminChatPage = { messages: older.slice(-CHAT_PAGE), rooms };
    return r(res);
  }
  if (seg[1] === 'reports' && method === 'GET') return r(chatReports);
  if (seg[1] === 'mute' && method === 'POST') {
    const b = body as AdminChatMuteBody;
    if (!b.playerId) throw new AdminApiError(400, 'Thiếu playerId', path);
    if (!Number.isInteger(b.minutes) || b.minutes < 0) throw new AdminApiError(400, 'minutes phải là số nguyên không âm', path);
    const until = b.minutes ? Date.now() + b.minutes * 60_000 : 0;
    if (until) chatMutes.set(b.playerId, until);
    else chatMutes.delete(b.playerId);
    if (until) for (const rep of chatReports) if (rep.message.playerId === b.playerId) rep.handled = true;
    log(until ? 'chat_mute' : 'chat_unmute', b.playerId, { minutes: b.minutes, reason: b.reason ?? '', until });
    return r({ ok: true, until });
  }
  if (seg[1] === 'system' && method === 'POST') {
    const text = String((body as { text?: string } | undefined)?.text ?? '').trim();
    if (!text) throw new AdminApiError(400, 'Thiếu nội dung', path);
    if (text.length > 200) throw new AdminApiError(400, 'Tin Hệ Thống tối đa 200 ký tự', path);
    const at = Date.now();
    for (const x of chatRooms.world) chatLog.get(chatKey('world', x.room))?.push({ id: `m_${(chatSeq++).toString(36)}`, at, channel: 'system', kind: 'system', text });
    log('chat_system', 'world', { text });
    return r({ ok: true });
  }
  if (seg.length === 3 && method === 'DELETE') {
    const id = seg[2]!;
    let found = false;
    for (const list of chatLog.values()) {
      const i = list.findIndex(m => m.id === id);
      if (i >= 0) {
        list.splice(i, 1);
        found = true;
      }
    }
    const reported = chatReports.filter(rep => rep.message.id === id);
    reported.forEach(rep => (rep.handled = true));
    if (!found && !reported.length) throw new AdminApiError(404, 'Không có tin này', path);
    log('chat_delete', `${seg[1]}/${id}`, { room: q.get('room') ?? '' });
    return r({ ok: true });
  }
  throw new AdminApiError(404, 'Không có route này (mock)', path);
}

export async function mockRequest<T>(method: string, fullPath: string, body?: unknown): Promise<T> {
  await delay(120);
  const [path, qs = ''] = fullPath.split('?');
  const q = new URLSearchParams(qs);
  const seg = path!.replace(/^\/v1\/admin\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const r = (v: unknown) => clone(v) as T;

  if (seg[0] === 'me') return r({ email: ME });

  if (seg[0] === 'virtual') return mockVirtual<T>(method, seg, q, body, fullPath);

  if (seg[0] === 'chat') return mockChat<T>(method, seg, q, body, fullPath);

  if (seg[0] === 'servers') return mockServers<T>(method, seg, body, fullPath, log, audit);

  if (seg[0] === 'players') {
    if (seg.length === 1) {
      const term = (q.get('q') ?? '').trim().toLowerCase();
      const server = q.get('server') ?? '';
      const rows = players
        .map(p => (server ? { ...p.row, serverId: mockServerOf(p.row.playerId) } : p.row))
        .filter(row => !server || row.serverId === server)
        .filter(row => !term || row.playerId.toLowerCase().includes(term) || row.name.toLowerCase().includes(term));
      return r({ players: rows });
    }
    const p = findPlayer(seg[1]!);
    if (seg.length === 2) return r(detail(p));
    if (seg[2] === 'grant' && method === 'POST') {
      const b = body as AdminGrantBody;
      log('grant', p.row.playerId, { reward: b.reward, title: b.title });
      return r({ ok: true });
    }
    if (seg[2] === 'dev' && method === 'POST') {
      // Như route thật: chạy apply với ctx.dev, chỉ nhận lệnh dev_*.
      const cmd = (body as { cmd: Command }).cmd;
      if (!cmd || !String(cmd.kind).startsWith('dev_')) throw new AdminApiError(400, 'Chỉ nhận lệnh dev_*', fullPath);
      const res = apply(p.state, cmd, makeCtx(Date.now(), Date.now(), true));
      if (!res.ok) throw new AdminApiError(400, res.error, fullPath);
      p.state = res.state;
      p.row.stage = res.state.campaign.cleared;
      log('dev_cmd', p.row.playerId, { cmd });
      return r(detail(p));
    }
    if (seg[2] === 'delete' && method === 'POST') {
      const b = body as { confirm: string; reason?: string };
      if (b.confirm !== p.row.playerId) throw new AdminApiError(400, 'confirm phải đúng id người chơi', fullPath);
      players.splice(players.indexOf(p), 1);
      log('delete_player', p.row.playerId, { reason: b.reason ?? '' });
      const linked = p.providers.filter(x => x !== 'guest');
      return r({ ok: true, hadUser: true, wasGuest: linked.length === 0, providers: linked, guild: '', guildError: '' });
    }
    if (seg[2] === 'ban' && method === 'POST') {
      const b = body as { banned: boolean; reason: string };
      p.row.banned = b.banned;
      p.ban = b.banned ? { reason: b.reason, at: Date.now(), by: ME } : null;
      log(b.banned ? 'ban' : 'unban', p.row.playerId, b);
      return r(detail(p));
    }
  }

  if (seg[0] === 'mail') {
    if (seg.length === 1 && method === 'POST') {
      const b = body as AdminMailBody;
      const total = b.target === 'all' ? 12_840 : b.target.playerIds.length;
      const jobId = `job_${Date.now().toString(36)}`;
      jobs.set(jobId, { jobId, total, sent: 0, failed: 0, done: total === 0, at: Date.now(), polls: 0 });
      log('mail', b.target === 'all' ? 'all' : `${total} người`, { title: b.title, reward: b.reward });
      return r({ jobId, count: total });
    }
    const j = jobs.get(seg[1] ?? '');
    if (!j) throw new AdminApiError(404, 'Không có job này', fullPath);
    j.polls++;
    j.sent = Math.min(j.total, Math.round((j.total * j.polls) / 5));
    j.failed = j.total > 100 ? Math.min(3, j.polls - 1) : 0;
    j.sent = Math.max(0, j.sent - j.failed);
    j.done = j.sent + j.failed >= j.total;
    const { polls: _p, ...out } = j;
    return r(out);
  }

  if (seg[0] === 'giftcodes') {
    if (seg.length === 1 && method === 'GET') return r({ codes });
    if (seg.length === 1 && method === 'POST') {
      const b = body as AdminGiftcodeBody;
      const list = b.code ? [b.code.toUpperCase()] : Array.from({ length: Math.max(1, b.count ?? 1) }, () => randomCode(b.prefix ?? ''));
      for (const c of list) if (codes.some(x => x.code === c)) throw new AdminApiError(409, `Mã ${c} đã có`, fullPath);
      const made = list.map(c => ({ ...mkCode(c, b.reward, b.maxUses, 0, b.startsAt ?? Date.now(), b.expiresAt, b.note ?? ''), createdAt: Date.now() }));
      codes.unshift(...made);
      log('giftcode_create', made.length === 1 ? made[0]!.code : `${made.length} mã`, { prefix: b.prefix, maxUses: b.maxUses });
      return r({ codes: made });
    }
    if (seg[2] === 'disable') {
      const c = codes.find(x => x.code === seg[1]);
      if (!c) throw new AdminApiError(404, 'Không có mã này', fullPath);
      c.disabled = true;
      log('giftcode_disable', c.code, {});
      return r(c);
    }
  }

  if (seg[0] === 'live') {
    if (seg.length === 1) return r(live);
    const reviewed = mockLiveReview<T>(method, seg, q, body, fullPath);
    if (reviewed !== undefined) return reviewed;
    if (seg[1] === 'events' && method === 'PUT') {
      // Như route thật: giữ các trường admin khác (banners, off, seasons, holidaysOff, defs), until theo thân.
      const { banners, off, seasons, holidaysOff, defs } = live.events ?? ({} as Partial<LiveEvents>);
      const b = body as LiveEvents;
      live.events = { ...{ banners, off, seasons, holidaysOff, defs }, ...b, manual: true, at: Date.now() };
      if (!b.until) delete live.events.until;
      live.at = Date.now();
      log('live_events', 'live:events', live.events);
      return r(live);
    }
    if (seg[1] === 'events' && seg[2] === 'reset' && method === 'POST') {
      const defs = live.events?.defs;
      live.events = { ...scheduleEvents(Date.now()), ...(defs ? { defs } : {}) };
      live.at = Date.now();
      log('live_events_reset', 'live:events', {});
      return r(live);
    }
    if (seg[1] === 'defs' && method === 'PUT') {
      const b = (body ?? {}) as LiveDefsBody;
      if (!Array.isArray(b.defs)) throw new AdminApiError(400, 'defs phải là mảng', fullPath);
      const errs = checkDefsMock(b.defs);
      if (errs.length) throw new AdminApiError(400, errs.join('\n'), fullPath);
      const cur: LiveEvents = live.events ?? { ...scheduleEvents(Date.now()), at: Date.now() };
      live.events = { ...cur, defs: b.defs };
      live.at = Date.now();
      log('live_defs', 'live:events', { ids: b.defs.map(d => d.id) });
      return r(live);
    }
    if (seg[1] === 'weekly' && method === 'PUT') {
      // Như route thật: kiểm tướng đúng bậc, sự kiện có thật, ghi banners, off vào live:events (manual giữ nguyên).
      const b = (body ?? {}) as LiveWeeklyBody;
      const heroes = defaultContent().sim.heroes;
      const known = new Set(eventsData.events.map(e => e.id));
      const cur: LiveEvents = live.events ?? { ...scheduleEvents(Date.now()), at: Date.now() };
      const banners = { ...(cur.banners ?? {}) };
      const off = { ...(cur.off ?? {}) };
      for (const [w, slot] of Object.entries(b.banners ?? {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(w)) throw new AdminApiError(400, `Tuần ${w} sai dạng`, fullPath);
        if (slot === null) {
          delete banners[w];
          continue;
        }
        if (heroes[slot.ur]?.rarity !== 'UR') throw new AdminApiError(400, `${slot.ur} không phải tướng UR`, fullPath);
        if (heroes[slot.ssr]?.rarity !== 'SSR') throw new AdminApiError(400, `${slot.ssr} không phải tướng SSR`, fullPath);
        banners[w] = { ur: slot.ur, ssr: slot.ssr };
      }
      for (const [w, ids] of Object.entries(b.off ?? {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(w)) throw new AdminApiError(400, `Tuần ${w} sai dạng`, fullPath);
        const bad = ids.find(id => !known.has(id));
        if (bad) throw new AdminApiError(400, `Không có sự kiện ${bad}`, fullPath);
        if (ids.length) off[w] = [...ids];
        else delete off[w];
      }
      live.events = { ...cur, banners, off };
      live.at = Date.now();
      log('live_weekly', 'live:events', b);
      return r(live);
    }
    if (seg[1] === 'seasons' && method === 'PUT') {
      // Như route thật (api-mua): số mùa là số nguyên dương, chủ đề có thật, bản lễ có thật; ghi seasons, holidaysOff vào live:events.
      const b = (body ?? {}) as LiveSeasonsBody;
      const themes = new Set(seasonData.themes.map(t => t.id));
      const known = new Set(mockHolidays().map(e => e.id));
      const cur: LiveEvents = live.events ?? { ...scheduleEvents(Date.now()), at: Date.now() };
      const seasons = { ...(cur.seasons ?? {}) };
      for (const [n, t] of Object.entries(b.seasons ?? {})) {
        if (!/^[1-9]\d*$/.test(n)) throw new AdminApiError(400, `Mùa ${n} sai dạng`, fullPath);
        if (t === null) {
          delete seasons[n];
          continue;
        }
        if (!themes.has(t)) throw new AdminApiError(400, `Không có chủ đề ${t}`, fullPath);
        seasons[n] = t;
      }
      const off = new Set(cur.holidaysOff ?? []);
      for (const id of [...(b.holidaysOff?.add ?? []), ...(b.holidaysOff?.remove ?? [])]) {
        if (!known.has(id)) throw new AdminApiError(400, `Không có bản lễ ${id}`, fullPath);
      }
      for (const id of b.holidaysOff?.add ?? []) off.add(id);
      for (const id of b.holidaysOff?.remove ?? []) off.delete(id);
      live.events = { ...cur, seasons, holidaysOff: [...off].sort() };
      live.at = Date.now();
      log('live_seasons', 'live:events', b);
      return r(live);
    }
    if (seg[1] === 'flags' && method === 'PUT') {
      live.flags = body as Record<string, LiveFlag>;
      live.at = Date.now();
      log('live_flags', 'live:flags', live.flags);
      return r(live);
    }
  }

  if (seg[0] === 'content') {
    if (seg.length === 1) return r({ active: live.content, versions: contentVersions });
    if (seg[1] === 'activate') {
      const v = (body as { version: string }).version;
      if (!contentVersions.some(x => x.version === v)) throw new AdminApiError(404, 'Không có version này', fullPath);
      live.content = v;
      log('content_activate', v, {});
      return r({ active: v });
    }
  }

  if (seg[0] === 'audit') {
    if (method === 'DELETE') {
      const deleted = audit.length;
      audit.length = 0;
      log('audit_clear', '', { deleted });
      return r({ deleted });
    }
    const limit = Number(q.get('limit') ?? 100);
    const action = q.get('action');
    const server = q.get('server');
    return r({ rows: audit.filter(a => (!action || a.action === action) && (!server || a.serverId === server)).slice(0, limit) });
  }

  if (seg[0] === 'metrics') {
    const days = Number(q.get('days') ?? 14);
    const pts = (base: number, amp: number) =>
      Array.from({ length: days }, (_, i) => ({ day: gameDay(now0 - (days - 1 - i) * DAY), value: Math.round(base + amp * Math.sin(i / 2) + i * base * 0.02) }));
    const res: MetricsResponse = { query: seg[1] ?? '', days, series: [{ name: 'DAU', points: pts(1200, 180) }, { name: 'Phiên', points: pts(3400, 400) }] };
    return r(res);
  }

  throw new AdminApiError(404, 'Không có route này (mock)', fullPath);
}

// Soát sự kiện tự chạy, sửa thưởng lượt sắp chạy, đè ngày ra mắt

const MOCK_NOW_KEY = 'nxt-admin-mock-now';
const loadedAt = Date.now();
{
  // ?now=2026-11-26T10:00 (giờ Việt Nam) đặt đồng hồ của API giả để xem trước danh sách tự chạy quanh một ngày (Thứ Sáu Đen, Noel);
  // ?now= rỗng là về giờ thật. Lưu sessionStorage nên đổi hash không mất.
  const p = new URLSearchParams(location.search).get('now');
  try {
    if (p !== null) {
      if (p) sessionStorage.setItem(MOCK_NOW_KEY, p);
      else sessionStorage.removeItem(MOCK_NOW_KEY);
    }
  } catch {
    /* trình duyệt chặn lưu trữ thì dùng giờ thật */
  }
}

/** Giờ của API giả: mốc ?now= cộng thời gian đã trôi từ lúc nạp trang; không đặt thì giờ thật. */
function mockNow(): number {
  let v = '';
  try {
    v = sessionStorage.getItem(MOCK_NOW_KEY) ?? '';
  } catch {
    v = '';
  }
  const t = v ? fromLocalInput(v) : NaN;
  return Number.isFinite(t) ? t + (Date.now() - loadedAt) : Date.now();
}

const ISO_TZ_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const RUN_RE = /^[a-z0-9_]{1,64}(@\d{4}-\d{2}-\d{2})?$/;

/** Nội dung có thật theo loại (như releaseTargetExists của route thật). */
function releaseExists(kind: ReleaseKind, id: string): boolean {
  const c = defaultContent();
  if (Object.prototype.hasOwnProperty.call(c.release[kind], id)) return true;
  if (kind === 'hero') return !!c.sim.heroes[id] && c.heroOrder.includes(id);
  if (kind === 'chapter') return /^\d{1,3}$/.test(id) && Number(id) >= 1 && Number(id) <= c.stageChapter(c.maxStage);
  if (kind === 'skin') return !!skinDef(id);
  return c.products.products.some(p => p.id === id);
}

/** Content đã áp live:events bỏ patches (thưởng gốc), như route thật. */
function mockLiveContent(): GameContent {
  const base = defaultContent();
  if (!live.events) return base;
  const { patches: _p, ...rest } = live.events;
  try {
    return applyLiveEvents(base, rest);
  } catch {
    return base;
  }
}

function mockLiveReview<T>(method: string, seg: string[], q: URLSearchParams, body: unknown, path: string): T | undefined {
  const r = (v: unknown) => clone(v) as T;
  const now = mockNow();
  const cur = (): LiveEvents => live.events ?? { ...scheduleEvents(now), at: now };
  if (seg[1] === 'upcoming' && method === 'GET') {
    const raw = q.get('days');
    const days = raw === null || raw === '' ? 7 : Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > 31) throw new AdminApiError(400, 'days phải là số nguyên từ 1 tới 31', path);
    let applied = defaultContent();
    try {
      if (live.events) applied = applyLiveEvents(applied, live.events);
    } catch {
      /* lịch hỏng thì tính trên dữ liệu gốc */
    }
    return r({ now, days, items: upcomingLive(applied, live.events, now, days) });
  }
  if (seg[1] === 'release' && method === 'PUT') {
    const map = (body as LiveReleaseBody | null)?.release;
    if (!map || typeof map !== 'object') throw new AdminApiError(400, 'release phải là object <loại>:<id> -> ngày ISO hoặc null', path);
    const release = { ...(cur().release ?? {}) };
    for (const [key, v] of Object.entries(map)) {
      const i = key.indexOf(':');
      const kind = key.slice(0, i) as ReleaseKind;
      const id = key.slice(i + 1);
      if (i <= 0 || !RELEASE_KINDS.includes(kind)) throw new AdminApiError(400, `Khóa ${key} phải có dạng <loại>:<id>`, path);
      if (!releaseExists(kind, id)) throw new AdminApiError(400, `Không có ${kind} ${id}`, path);
      if (v === null) delete release[key];
      else if (typeof v !== 'string' || !ISO_TZ_RE.test(v) || !Number.isFinite(Date.parse(v))) throw new AdminApiError(400, `${key}: ngày phải là ISO có múi giờ`, path);
      else release[key] = v;
    }
    live.events = { ...cur(), release };
    if (Object.keys(release).length === 0) delete live.events.release;
    live.at = Date.now();
    log('live_release', Object.keys(map).join(', '), body);
    return r(live);
  }
  if (seg[1] === 'patches' && method === 'PUT') {
    const b = (body ?? {}) as LivePatchBody;
    if (typeof b.run !== 'string' || !RUN_RE.test(b.run)) throw new AdminApiError(400, 'run phải là id lượt: <id> hoặc <id>@<thứ Hai YYYY-MM-DD>', path);
    const content = mockLiveContent();
    const at = b.run.indexOf('@');
    const id = at < 0 ? b.run : b.run.slice(0, at);
    const def = content.events.events.find(e => e.id === id);
    if (!def) throw new AdminApiError(400, `Không có sự kiện ${id}`, path);
    if (def.schedule) throw new AdminApiError(400, `${id} chạy theo từng nhân vật (Tân Thủ), không sửa thưởng theo lượt được`, path);
    const weekly = def.repeat === 'weekly' || content.events.weekly.rotation.includes(id);
    if (weekly !== at >= 0) throw new AdminApiError(400, weekly ? `${id} là sự kiện tuần, ghi lượt dạng ${id}@<thứ Hai>` : `${id} là sự kiện cố định, ghi lượt là ${id}`, path);
    const startAt = weekly ? gameDayStart(b.run.slice(at + 1)) : Date.parse(def.start ?? '');
    if (!Number.isFinite(startAt)) throw new AdminApiError(400, `Không tìm được ngày bắt đầu của lượt ${b.run}`, path);
    if (now >= startAt) throw new AdminApiError(400, `Lượt ${b.run} đã bắt đầu lúc ${fmtTime(startAt)} (giờ Việt Nam), không sửa thưởng được nữa`, path);
    const patches = { ...(cur().patches ?? {}) };
    if (b.patch === null) {
      delete patches[b.run];
    } else {
      const errs = validateLivePatch(b.run, b.patch, content);
      if (errs.length) throw new AdminApiError(400, `Sửa thưởng có ${errs.length} lỗi: ${errs.slice(0, 3).join('; ')}`, path);
      patches[b.run] = b.patch;
    }
    live.events = { ...cur(), patches };
    if (Object.keys(patches).length === 0) delete live.events.patches;
    live.at = Date.now();
    log('live_patch', b.run, { patch: b.patch, startAt });
    return r(live);
  }
  if (seg[1] === 'review' && method === 'POST') {
    const key = (body as LiveReviewBody | null)?.key;
    if (typeof key !== 'string' || !/^[A-Za-z0-9_:@-]{1,120}$/.test(key)) throw new AdminApiError(400, 'key phải là khóa lượt, <loại>:<id> hoặc banner:<thứ Hai>', path);
    live.events = { ...cur(), reviews: { ...(cur().reviews ?? {}), [key]: { by: ME, at: now } } };
    live.at = Date.now();
    log('live_review', key, {});
    return r(live);
  }
  return undefined;
}
