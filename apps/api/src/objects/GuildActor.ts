// Durable Object của một bang. Tên instance `g:<guildId>` (names.ts guildName).
// Hai task cùng ở lớp này, mỗi task một nửa:
//   ts (trừ guild-chat*.ts), routes/guild.ts, hooks/guild.ts, migrations/0004_guild.sql:
//     thành viên, chức vụ, đơn xin vào, đóng góp và cấp bang, yêu cầu xin mảnh, Boss Bang (máu chung theo ngày, cách làm như
//     WorldBoss: worldboss-ops.ts, WorldBoss.ts), nhật ký, danh bạ bang trong D1 (tìm, gợi ý, tên duy nhất).
//     Bảng SQLite của phần này đặt tên `guild_*`.
//   api-guild-chat giữ objects/guild-chat*.ts, routes/guild-chat.ts: WebSocket Hibernation (fetch, webSocketMessage,
//     webSocketClose ở dưới chỉ chuyển sang guild-chat.ts), 200 tin gần nhất, sticker, lọc từ cấm. Bảng SQLite đặt tên `chat_*`.
// Gọi chéo: api-guild gọi chatSystem (câu hệ thống: vào bang, bị đuổi, boss ngã) và chatEvict (đóng socket người vừa rời) qua
// hai RPC postSystem, evict; chat hỏi tư cách thành viên bằng memberOf.
// Phần api-guild, quy ước:
//   - Tư cách thành viên đúng theo DO này. Mỗi người tối đa một bang nhờ bảng D1 guild_players (khóa chính player_id): nhận người
//     thì giữ chỗ trong SQLite trước (không await giữa lúc đếm và lúc ghi), rồi ghi khóa D1; khóa đã thuộc bang khác thì trả chỗ.
//   - Mọi thay đổi tư cách báo PlayerActor bằng lệnh hệ thống guild_sync qua hàng chờ guild_sync_out (một dòng mỗi người, dòng
//     mới thay dòng cũ). Gửi ngay; lỗi mạng thì giữ lại và alarm gửi lại; core từ chối thì bù: tạo bang thì giải tán (phí chưa
//     trừ vì guild_sync trừ phí cùng lúc với đặt bang), vào bang thì trả chỗ. Thao tác đổi tư cách chạy nối tiếp (this.serial).
//   - Lệnh của người chơi (đóng góp, xin mảnh, cho mảnh, đánh Boss Bang) tới qua hook publish của PlayerActor kèm opId; bảng
//     guild_ops nhớ opId đã làm nên hook gửi lại sau lỗi không cộng hai lần.
//   - Mảnh cho và trả lại, thưởng Boss Bang ngã gửi bằng thư hệ thống qua hàng chờ guild_mail_out (alarm, theo lô).
//   - Theo ngày game (05:00): điểm hôm nay, tuần (thứ hai), yêu cầu xin mảnh, Boss Bang tự sang ngày khi đọc, không cần cron.
//   -: bang giữ tên `g:<id>`, thuộc cụm theo D1 guilds.world_id (route tạo bang ghi). Dòng guild_players,
//     guild_applications chép world_id của bang (câu con trên guilds) để lọc và xóa theo cụm.
//   - (gộp máy chủ, api-merge): mergeRename(mergeId, name) đặt tên có hậu tố và bật cờ đổi tên miễn phí (bảng guild_kv,
//     khóa rename_free); rename(actorId, name) cho bang trưởng dùng cờ đó một lần (route POST /v1/guild/rename). info() trả thêm
//     renameFree: true khi còn cờ.
import { DurableObject } from 'cloudflare:workers';
import type {
  GuildApplicant, GuildBossView, GuildChatMessage, GuildCreateBody, GuildInfo, GuildJoinMode, GuildLogEntry, GuildMember,
  GuildPublicResponse, GuildRole, GuildSettingsBody, GuildShardRequest, GuildSummary, ServerExt
} from '@nxt/core';
import { isVirtualId } from '@nxt/core';
import { guildBossMaxHp, guildBossOfDay, guildData, guildExpNext, guildLevelOf as guildLevel, guildMaxMembers, heroes } from '@nxt/data';
import type { Env } from '../env';
import { chatClose, chatEvict, chatFetch, chatMessage, chatPostAs, chatSystem } from './guild-chat';
import { guildDay, guildNameKey, guildSystemLine, guildWeek, prevGuildDay, roleLabel } from './guild-util';
import type { GuildProfile } from './guild-util';
import { bossKillMail, donateMail, refundMail, syncCmd } from './guild-mail';
import type { GuildSyncReason } from './guild-mail';
import { sendSystemMail } from './worldboss-mail';
import type { SystemMailCmd } from './worldboss-mail';
import { partyStub } from '../guild-party';
import { probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

/** Thành viên cho Liên Hoan Bang. */
export interface PartyRosterEntry { playerId: string; name: string; avatar: string; contribWeek: number; joinedAt: number }

/** Kết quả thao tác của bang; status là mã HTTP cho route khi lỗi. */
export type GuildOp = { ok: true; applied?: boolean; pending?: boolean } | { ok: false; status: 400 | 403 | 404 | 409 | 503; error: string };

export interface GuildCreateInput extends GuildCreateBody {
  guildId: string;
  leaderId: string;
  leader: GuildProfile;
}

export interface GuildBossHit {
  hp: number;
  killed: boolean;
  justKilled: boolean;
  /** Tổng sát thương hôm đó của người đánh. */
  damage: number;
  /** Không ghi (không phải thành viên, ngày đã qua, opId đã làm). */
  skipped?: boolean;
}

interface MetaRow {
  guild_id: string;
  name: string;
  badge: string;
  intro: string;
  notice: string;
  join_mode: string;
  min_stage: number;
  exp: number;
  created_at: number;
  status: string;
  dir_at: number;
  [k: string]: SqlStorageValue;
}

interface MemberRow {
  player_id: string;
  name: string;
  avatar: string;
  frame: string;
  role: string;
  power: number;
  boss_power: number;
  stage: number;
  joined_at: number;
  last_seen: number;
  c_day: string;
  c_today: number;
  c_week_key: string;
  c_week: number;
  c_total: number;
  [k: string]: SqlStorageValue;
}

interface ReqRow {
  id: string;
  day: string;
  player_id: string;
  name: string;
  hero_id: string;
  need: number;
  got: number;
  at: number;
  [k: string]: SqlStorageValue;
}

interface BossRow {
  day: string;
  boss: string;
  max_hp: number;
  hp: number;
  killed_at: number | null;
  [k: string]: SqlStorageValue;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS guild_meta (
    id INTEGER PRIMARY KEY CHECK (id = 1), guild_id TEXT NOT NULL, name TEXT NOT NULL, badge TEXT NOT NULL, intro TEXT NOT NULL DEFAULT '',
    notice TEXT NOT NULL DEFAULT '', join_mode TEXT NOT NULL DEFAULT 'open', min_stage INTEGER NOT NULL DEFAULT 0,
    exp INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, status TEXT NOT NULL, dir_at INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS guild_member (
    player_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', frame TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL, power INTEGER NOT NULL DEFAULT 0, boss_power INTEGER NOT NULL DEFAULT 0, stage INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL, c_day TEXT NOT NULL DEFAULT '', c_today INTEGER NOT NULL DEFAULT 0, c_week_key TEXT NOT NULL DEFAULT '',
    c_week INTEGER NOT NULL DEFAULT 0, c_total INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS guild_req (
    id TEXT PRIMARY KEY, day TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', hero_id TEXT NOT NULL,
    need INTEGER NOT NULL, got INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS guild_req_day ON guild_req (day, player_id)',
  `CREATE TABLE IF NOT EXISTS guild_donor (
    req_id TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (req_id, player_id))`,
  `CREATE TABLE IF NOT EXISTS guild_boss (
    day TEXT PRIMARY KEY, boss TEXT NOT NULL, max_hp INTEGER NOT NULL, hp INTEGER NOT NULL, killed_at INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS guild_boss_hit (
    day TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', damage INTEGER NOT NULL DEFAULT 0,
    hits INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (day, player_id))`,
  `CREATE TABLE IF NOT EXISTS guild_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS guild_sync_out (
    player_id TEXT PRIMARY KEY, cmd TEXT NOT NULL, reason TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS guild_mail_out (
    player_id TEXT NOT NULL, mail_id TEXT NOT NULL, cmd TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL,
    PRIMARY KEY (player_id, mail_id))`,
  `CREATE TABLE IF NOT EXISTS guild_ops (op_id TEXT PRIMARY KEY, at INTEGER NOT NULL, res INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS guild_seq (name TEXT PRIMARY KEY, n INTEGER NOT NULL)`,
  // Gộp máy chủ: cờ nhỏ, `rename_free` (1 là bang trưởng còn một lần đổi tên miễn phí), `merge:<mergeId>` (đã đổi tên).
  `CREATE TABLE IF NOT EXISTS guild_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`
];

const MEMBER_COLS = 'player_id, name, avatar, frame, role, power, boss_power, stage, joined_at, last_seen, c_day, c_today, c_week_key, c_week, c_total';
const LOG_KEEP = 50;
const LOG_SHOW = 30;
const BOSS_TOP = 10;
const BOSS_KEEP_DAYS = 3;
const OPS_KEEP_MS = 3 * 86_400_000;
const DIR_EVERY_MS = 10 * 60_000;
/** Lô thư và guild_sync gửi mỗi nhịp alarm; chờ gửi lại sau lỗi mạng (tăng dần theo số lần, tối đa 30 phút). */
const OUT_BATCH = 25;
const RETRY_MS = 30_000;
const RETRY_MAX_MS = 30 * 60_000;
/** Đơn chờ duyệt tối đa mỗi bang, mỗi người. */
const APPLY_MAX_GUILD = 30;
const APPLY_MAX_PLAYER = 5;

const ROLES: readonly GuildRole[] = ['leader', 'officer', 'member'];
const isRole = (r: unknown): r is GuildRole => typeof r === 'string' && (ROLES as readonly string[]).includes(r);
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
const fail = (status: 400 | 403 | 404 | 409 | 503, error: string): GuildOp => ({ ok: false, status, error });

export class GuildActor extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    for (const s of SCHEMA) this.sql.exec(s);
  }

  // Vận hành máy chủ (objects/ops/do-ops.ts)

  /** Xóa sạch DO (WebSocket, alarm, KV, SQLite) rồi ghi bia mộ; lần dựng sau không tạo lại dữ liệu mặc định. */
  async opsWipe(): Promise<void> {
    await wipeObject(this.ctx);
  }

  /** Đếm dữ liệu còn lại cho Dò rác (không ghi gì). */
  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  // Đọc

  /** Thông tin bang cho thành viên playerId (applicants chỉ khi là bang trưởng, phó bang); null khi bang không tồn tại hoặc không phải thành viên. */
  async info(playerId: string, profile?: GuildProfile): Promise<GuildInfo | null> {
    const m = this.meta();
    if (!m || m.status !== 'active') return null;
    const me = this.member(playerId);
    if (!me) return null;
    const now = Date.now();
    this.touch(playerId, profile, now);
    const day = guildDay(now);
    const members = this.members().map(r => memberView(r, day));
    const role = me.role as GuildRole;
    const applicants = role === 'leader' || role === 'officer' ? await this.applicants(m.guild_id) : undefined;
    const logs = this.sql.exec<{ at: number; kind: string; text: string }>('SELECT at, kind, text FROM guild_log ORDER BY seq DESC LIMIT ?', LOG_SHOW)
      .toArray().map((r): GuildLogEntry => ({ at: r.at, kind: r.kind, text: r.text }));
    const level = guildLevel(m.exp);
    if (m.dir_at < now - DIR_EVERY_MS) await this.dirSync();
    // renameFree (bang bị thêm hậu tố khi gộp máy chủ, bang trưởng còn một lần đổi tên miễn phí).
    const out: GuildInfo = {
      ...this.summary(m, members),
      notice: m.notice, exp: m.exp, expNext: guildExpNext(level), createdAt: m.created_at,
      members, ...(applicants ? { applicants } : {}), requests: this.requests(day), boss: this.bossView(day, now), logs,
      ...(this.renameFree() ? { renameFree: true } : {})
    };
    return out;
  }

  /** Thông tin công khai (xem trước khi xin vào); null khi bang không còn. */
  async publicInfo(): Promise<GuildPublicResponse['guild'] | null> {
    const m = this.meta();
    if (!m || m.status !== 'active') return null;
    const day = guildDay(Date.now());
    const members = this.members().map(r => memberView(r, day));
    return {
      ...this.summary(m, members), notice: m.notice,
      members: members.map(x => ({
        playerId: x.playerId, name: x.name, role: x.role, power: x.power, stage: x.stage,
        ...(x.avatar ? { avatar: x.avatar } : {}), ...(x.frame ? { frame: x.frame } : {})
      }))
    };
  }

  /** Tư cách thành viên của playerId (null là không ở bang này). Chat và hook dùng. */
  async memberOf(playerId: string): Promise<{ name: string; role: GuildRole } | null> {
    const m = this.meta();
    if (!m || m.status !== 'active') return null;
    const r = this.member(playerId);
    return r ? { name: r.name, role: r.role as GuildRole } : null;
  }

  /** Danh sách cho phòng Liên Hoan Bang; contribWeek tính theo tuần của mốc at. Bang đã giải tán thì rỗng. */
  async partyRoster(at = Date.now()): Promise<{ leader: string; members: PartyRosterEntry[] }> {
    const m = this.meta();
    if (!m || m.status !== 'active') return { leader: '', members: [] };
    const rows = this.members();
    const day = guildDay(at);
    return {
      leader: rows.find(r => r.role === 'leader')?.name ?? '',
      members: rows.map(r => {
        const v = memberView(r, day);
        return { playerId: v.playerId, name: v.name, avatar: v.avatar ?? '', contribWeek: v.contribWeek, joinedAt: v.joinedAt };
      })
    };
  }

  /** Bang của người chơi theo DO (id, tên, chức), cho route khi state người chơi chưa kịp đồng bộ. */
  async link(playerId: string): Promise<{ id: string; name: string; role: GuildRole } | null> {
    const m = this.meta();
    const r = m && m.status === 'active' ? this.member(playerId) : null;
    return m && r ? { id: m.guild_id, name: m.name, role: r.role as GuildRole } : null;
  }

  /**
   * ctx.ext.guild cho lệnh bang của playerId (hook prepare). requestId: yêu cầu xin mảnh mà guild_donate nhắm tới (hôm nay, không
   * phải của chính mình). bossDay: ngày của Boss Bang cần máu chung (mở lượt hoặc nộp lượt). null khi không là thành viên.
   */
  async ext(playerId: string, opts: { requestId?: string; bossDay?: string } = {}): Promise<NonNullable<ServerExt['guild']> | null> {
    const m = this.meta();
    if (!m || m.status !== 'active' || !this.member(playerId)) return null;
    const now = Date.now();
    this.sql.exec('UPDATE guild_member SET last_seen = ? WHERE player_id = ?', now, playerId);
    const out: NonNullable<ServerExt['guild']> = { id: m.guild_id, level: guildLevel(m.exp) };
    if (opts.bossDay) {
      const b = this.boss(opts.bossDay, now);
      if (b) out.boss = { boss: b.boss, day: b.day, maxHp: b.max_hp, hp: b.hp, killed: b.hp <= 0 };
    }
    if (opts.requestId) {
      const r = this.sql.exec<ReqRow>('SELECT * FROM guild_req WHERE id = ?', opts.requestId).toArray()[0];
      if (r && r.day === guildDay(now) && r.player_id !== playerId && this.member(r.player_id)) {
        const mine = this.sql.exec<{ qty: number }>('SELECT qty FROM guild_donor WHERE req_id = ? AND player_id = ?', r.id, playerId).toArray()[0]?.qty ?? 0;
        out.request = { id: r.id, playerId: r.player_id, heroId: r.hero_id, need: r.need, got: r.got, mine };
      }
    }
    return out;
  }

  // Tư cách thành viên

  /** Tạo bang: leader giữ chỗ, khóa D1, gửi guild_sync kèm phí (thiếu phí thì giải tán). Gọi lại với cùng guildId không tạo hai lần. */
  async create(input: GuildCreateInput): Promise<GuildOp> {
    return this.serial(async () => {
      const cur = this.meta();
      if (cur) {
        if (cur.status === 'active' && this.member(input.leaderId)?.role === 'leader') return { ok: true };
        if (cur.status === 'pending') return fail(503, 'Bang đang được tạo, thử lại sau ít phút');
        return fail(409, 'Bang này đã có');
      }
      const now = Date.now();
      this.ctx.storage.transactionSync(() => {
        this.sql.exec(`INSERT INTO guild_meta (id, guild_id, name, badge, intro, notice, join_mode, min_stage, exp, created_at, status)
          VALUES (1, ?, ?, ?, ?, '', ?, ?, 0, ?, 'pending')`,
          input.guildId, input.name, input.badge, input.intro, input.joinMode, input.minStage, now);
        this.insertMember(input.leaderId, input.leader, 'leader', now);
      });
      const lock = await this.lockPlayer(input.leaderId, now);
      if (!lock) {
        await this.dissolve();
        return fail(409, 'Bạn đang ở bang khác');
      }
      const res = await this.queueSync(input.leaderId, syncCmd({ id: input.guildId, name: input.name, role: 'leader' }, 'create', guildData.createCost), 'create');
      if (res === 'sent') return { ok: true };
      if (res === 'retry') return fail(503, 'Mạng chậm, bang sẽ được tạo khi máy chủ xác nhận phí');
      return fail(400, res.error);
    });
  }

  /** Vào bang (open) hoặc gửi đơn (approval). */
  async join(playerId: string, profile: GuildProfile): Promise<GuildOp> {
    return this.serial(async () => {
      const m = this.meta();
      if (!m || m.status !== 'active') return fail(404, 'Bang không còn');
      if (this.member(playerId)) return { ok: true };
      if (profile.stage < m.min_stage) return fail(403, `Cần qua ải ${m.min_stage} mới vào được bang này`);
      if (m.join_mode === 'approval') return this.apply(m, playerId, profile);
      return this.admit(m, playerId, profile);
    });
  }

  /** Rời bang. Bang trưởng rời thì chức chuyển cho người đóng góp nhiều nhất; hết người thì giải tán. */
  async leave(playerId: string): Promise<GuildOp> {
    return this.serial(async () => {
      const m = this.meta();
      const me = m && m.status === 'active' ? this.member(playerId) : null;
      if (!m || !me) return fail(404, 'Bạn không ở bang này');
      const now = Date.now();
      this.sql.exec('DELETE FROM guild_member WHERE player_id = ?', playerId);
      await this.unlockPlayer(playerId);
      await this.queueSync(playerId, syncCmd(null, 'leave'), 'leave');
      await this.chatEvictSafe(playerId);
      const rest = this.members();
      if (rest.length === 0) {
        await this.disband();
        return { ok: true };
      }
      this.log('leave', { name: me.name }, now, true);
      if (me.role === 'leader') {
        const next = [...rest].sort((a, b) => b.c_total - a.c_total || a.joined_at - b.joined_at || (a.player_id < b.player_id ? -1 : 1))[0]!;
        this.sql.exec("UPDATE guild_member SET role = 'leader' WHERE player_id = ?", next.player_id);
        await this.queueSync(next.player_id, syncCmd({ id: m.guild_id, name: m.name, role: 'leader' }, 'role'), 'role');
        this.log('leader_change', { name: next.name, role: roleLabel('leader') }, now, true);
      }
      await this.dirSync();
      return { ok: true };
    });
  }

  /** Đuổi: bang trưởng đuổi được mọi người, phó bang chỉ đuổi thành viên thường. */
  async kick(actorId: string, targetId: string): Promise<GuildOp> {
    return this.serial(async () => {
      const m = this.meta();
      const actor = m && m.status === 'active' ? this.member(actorId) : null;
      if (!m || !actor) return fail(404, 'Bạn không ở bang này');
      if (actorId === targetId) return fail(400, 'Không tự đuổi mình được, hãy rời bang');
      const target = this.member(targetId);
      if (!target) return fail(404, 'Người này không ở bang');
      const can = actor.role === 'leader' || (actor.role === 'officer' && target.role === 'member');
      if (!can) return fail(403, 'Không đủ quyền đuổi người này');
      const now = Date.now();
      this.sql.exec('DELETE FROM guild_member WHERE player_id = ?', targetId);
      await this.unlockPlayer(targetId);
      await this.queueSync(targetId, syncCmd(null, 'kick'), 'kick');
      await this.chatEvictSafe(targetId);
      this.log('kick', { name: target.name }, now, true);
      await this.dirSync();
      return { ok: true };
    });
  }

  /** Đổi chức (chỉ bang trưởng): officer, member; leader là nhường chức (bang trưởng cũ thành phó bang nếu còn ghế). */
  async setRole(actorId: string, targetId: string, role: GuildRole): Promise<GuildOp> {
    return this.serial(async () => {
      const m = this.meta();
      const actor = m && m.status === 'active' ? this.member(actorId) : null;
      if (!m || !actor) return fail(404, 'Bạn không ở bang này');
      if (actor.role !== 'leader') return fail(403, 'Chỉ bang trưởng đổi chức');
      if (!isRole(role)) return fail(400, 'Chức không hợp lệ');
      if (actorId === targetId) return fail(400, 'Không tự đổi chức mình được');
      const target = this.member(targetId);
      if (!target) return fail(404, 'Người này không ở bang');
      if (target.role === role) return { ok: true };
      const now = Date.now();
      const officers = () => this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM guild_member WHERE role = 'officer'").one().n;
      const link = (r: GuildRole) => ({ id: m.guild_id, name: m.name, role: r });
      if (role === 'officer' && officers() >= guildData.officers) return fail(409, `Bang chỉ có ${guildData.officers} ghế phó bang`);
      if (role === 'leader') {
        this.sql.exec("UPDATE guild_member SET role = 'leader' WHERE player_id = ?", targetId);
        const mine: GuildRole = officers() < guildData.officers ? 'officer' : 'member';
        this.sql.exec('UPDATE guild_member SET role = ? WHERE player_id = ?', mine, actorId);
        await this.queueSync(targetId, syncCmd(link('leader'), 'role'), 'role');
        await this.queueSync(actorId, syncCmd(link(mine), 'role'), 'role');
        this.log('leader_change', { name: target.name, role: roleLabel('leader') }, now, true);
        await this.dirSync();
        return { ok: true };
      }
      this.sql.exec('UPDATE guild_member SET role = ? WHERE player_id = ?', role, targetId);
      await this.queueSync(targetId, syncCmd(link(role), 'role'), 'role');
      this.log('role', { name: target.name, role: roleLabel(role) }, now, true);
      return { ok: true };
    });
  }

  /** Duyệt đơn (bang trưởng, phó bang). */
  async approve(actorId: string, targetId: string, accept: boolean): Promise<GuildOp> {
    return this.serial(async () => {
      const m = this.meta();
      const actor = m && m.status === 'active' ? this.member(actorId) : null;
      if (!m || !actor) return fail(404, 'Bạn không ở bang này');
      if (actor.role !== 'leader' && actor.role !== 'officer') return fail(403, 'Chỉ bang trưởng, phó bang duyệt đơn');
      const app = await this.env.DB.prepare('SELECT player_id, name, power, stage FROM guild_applications WHERE guild_id = ?1 AND player_id = ?2')
        .bind(m.guild_id, targetId).first<{ player_id: string; name: string; power: number; stage: number }>();
      if (!app) return fail(404, 'Không có đơn này');
      if (!accept) {
        await this.env.DB.prepare('DELETE FROM guild_applications WHERE guild_id = ?1 AND player_id = ?2').bind(m.guild_id, targetId).run();
        return { ok: true };
      }
      if (this.member(targetId)) {
        await this.env.DB.prepare('DELETE FROM guild_applications WHERE player_id = ?1').bind(targetId).run();
        return { ok: true };
      }
      const res = await this.admit(m, targetId, { name: app.name, avatar: '', frame: '', power: app.power, bossPower: 0, stage: app.stage });
      // Người xin đã vào bang khác (hay phải chờ): đơn hết giá trị.
      if (!res.ok && res.status === 409) {
        await this.env.DB.prepare('DELETE FROM guild_applications WHERE guild_id = ?1 AND player_id = ?2').bind(m.guild_id, targetId).run();
      }
      return res;
    });
  }

  /** Sửa bang: bang trưởng sửa mọi thứ, phó bang chỉ sửa thông báo. Đã kiểm hợp lệ ở route. */
  async settings(actorId: string, body: GuildSettingsBody): Promise<GuildOp> {
    return this.serial(async () => {
      const m = this.meta();
      const actor = m && m.status === 'active' ? this.member(actorId) : null;
      if (!m || !actor) return fail(404, 'Bạn không ở bang này');
      const leaderOnly = body.badge !== undefined || body.intro !== undefined || body.joinMode !== undefined || body.minStage !== undefined;
      if (leaderOnly && actor.role !== 'leader') return fail(403, 'Chỉ bang trưởng sửa thông tin bang');
      if (body.notice !== undefined && actor.role === 'member') return fail(403, 'Chỉ bang trưởng, phó bang sửa thông báo');
      const set: Array<[string, SqlStorageValue]> = [];
      if (body.badge !== undefined) set.push(['badge', body.badge]);
      if (body.intro !== undefined) set.push(['intro', body.intro]);
      if (body.joinMode !== undefined) set.push(['join_mode', body.joinMode]);
      if (body.minStage !== undefined) set.push(['min_stage', body.minStage]);
      if (body.notice !== undefined) set.push(['notice', body.notice]);
      if (!set.length) return { ok: true };
      this.sql.exec(`UPDATE guild_meta SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = 1`, ...set.map(([, v]) => v));
      if (leaderOnly) {
        this.log('settings', { name: actor.name }, Date.now(), false);
        await this.dirSync();
      }
      return { ok: true };
    });
  }

  // Đổi tên khi gộp máy chủ, đổi tên miễn phí

  /**
   * Việc gộp máy chủ (servers/ops/merge.ts) đặt tên mới có hậu tố cho bang trùng tên và bật cờ đổi tên miễn phí một lần. Báo mọi
   * thành viên tên mới (guild_sync), ghi nhật ký. Không đụng D1 (việc gộp tự sửa guilds.name, name_key). Cùng mergeId gọi lại thì
   * dup. Trả bang trưởng để gửi thư.
   */
  async mergeRename(mergeId: string, name: string): Promise<{ ok: true; dup: boolean; leaderId: string; oldName: string } | { ok: false; error: string }> {
    return this.serial(async () => {
      const m = this.meta();
      if (!m || m.status !== 'active') return { ok: false, error: 'Bang không còn' };
      const leaderId = this.members().find(x => x.role === 'leader')?.player_id ?? '';
      const mark = `merge:${mergeId}`;
      if (this.kv(mark) !== null) return { ok: true, dup: true, leaderId, oldName: this.kv(mark) ?? '' };
      const clean = typeof name === 'string' ? name.trim() : '';
      if (!clean || [...clean].length > 40) return { ok: false, error: 'Tên mới không hợp lệ' };
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('UPDATE guild_meta SET name = ? WHERE id = 1', clean);
        this.setKv(mark, m.name);
        this.setKv('rename_free', '1');
      });
      this.note('rename', `Gộp máy chủ: bang đổi tên từ ${m.name} thành ${clean}. Bang trưởng được đổi tên miễn phí một lần.`, Date.now());
      await this.syncNames(m.guild_id, clean);
      return { ok: true, dup: false, leaderId, oldName: m.name };
    });
  }

  /**
   * Bang trưởng đổi tên miễn phí (một lần, sau khi bang bị thêm hậu tố lúc gộp). name đã qua cleanGuildName ở route. Giữ tên ở D1
   * guilds (UNIQUE(world_id, name_key) chặn trùng trong cụm) trước rồi mới đổi DO; trùng thì 409.
   */
  async rename(actorId: string, name: string): Promise<GuildOp & { name?: string }> {
    return this.serial(async () => {
      const m = this.meta();
      const actor = m && m.status === 'active' ? this.member(actorId) : null;
      if (!m || !actor) return fail(404, 'Bạn không ở bang này');
      if (actor.role !== 'leader') return fail(403, 'Chỉ bang trưởng đổi tên bang');
      if (!this.renameFree()) return fail(409, 'Bang không còn lượt đổi tên miễn phí');
      const key = guildNameKey(name);
      if (key === guildNameKey(m.name)) return fail(409, 'Tên mới trùng tên đang dùng');
      try {
        const res = await this.env.DB.prepare('UPDATE guilds SET name = ?2, name_key = ?3, updated_at = ?4 WHERE id = ?1').bind(m.guild_id, name, key, Date.now()).run();
        if (!Number(res.meta.changes ?? 0)) return fail(404, 'Bang không có trong danh bạ');
      } catch (e) {
        if (/UNIQUE/i.test(String(e))) return fail(409, 'Tên bang đã có người dùng');
        throw e;
      }
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('UPDATE guild_meta SET name = ? WHERE id = 1', name);
        this.sql.exec("DELETE FROM guild_kv WHERE k = 'rename_free'");
      });
      this.note('rename', `${actor.name} đổi tên bang thành ${name}.`, Date.now());
      await this.syncNames(m.guild_id, name);
      await this.dirSync();
      return { ok: true, name };
    });
  }

  /** Còn lượt đổi tên miễn phí. */
  private renameFree(): boolean {
    return this.kv('rename_free') === '1';
  }

  private kv(k: string): string | null {
    return this.sql.exec<{ v: string }>('SELECT v FROM guild_kv WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  private setKv(k: string, v: string): void {
    this.sql.exec('INSERT OR REPLACE INTO guild_kv (k, v) VALUES (?, ?)', k, v);
  }

  /** Dòng nhật ký chữ tự viết (không qua guildSystemLine) kèm câu vào chat bang. */
  private note(kind: string, text: string, at: number): void {
    this.sql.exec('INSERT INTO guild_log (at, kind, text) VALUES (?, ?, ?)', at, kind, text);
    this.sql.exec('DELETE FROM guild_log WHERE seq <= (SELECT MAX(seq) FROM guild_log) - ?', LOG_KEEP);
    void this.chat(text);
  }

  /** Báo tên bang mới cho mọi thành viên (guild_sync giữ chức, chỉ đổi tên liên kết trong state). */
  private async syncNames(guildId: string, name: string): Promise<void> {
    for (const r of this.members()) {
      await this.queueSync(r.player_id, syncCmd({ id: guildId, name, role: r.role as GuildRole }, 'role'), 'role');
    }
  }

  // Việc trong ngày (hook publish của PlayerActor gọi, kèm opId chống lặp)

  /** Cộng điểm đóng góp (hôm nay, tuần, tổng) và kinh nghiệm bang; lên cấp thì ghi nhật ký. */
  async contribute(opId: string, playerId: string, points: number, at: number, profile?: GuildProfile): Promise<{ ok: boolean; level: number }> {
    const m = this.meta();
    if (!m || m.status !== 'active' || !this.member(playerId) || !isCount(points)) return { ok: false, level: m ? guildLevel(m.exp) : 1 };
    if (!this.claimOp(opId, at)) return { ok: true, level: guildLevel(m.exp) };
    this.touch(playerId, profile, at);
    this.addPoints(playerId, points, guildDay(at));
    const before = guildLevel(m.exp);
    this.sql.exec('UPDATE guild_meta SET exp = exp + ? WHERE id = 1', points);
    const level = guildLevel(m.exp + points);
    if (level > before) {
      this.log('level_up', { level }, at, true);
      await this.dirSync();
    }
    return { ok: true, level };
  }

  /**
   * Đăng yêu cầu xin mảnh của hôm nay (một mỗi người mỗi ngày). requestId là meta.requestId của core (thiếu thì DO tự cấp).
   * Trả id yêu cầu (đã có yêu cầu hôm nay thì id cũ).
   */
  async request(opId: string, playerId: string, heroId: string, need: number, at: number, profile?: GuildProfile, requestId?: string): Promise<{ ok: boolean; id?: string }> {
    const m = this.meta();
    const me = m && m.status === 'active' ? this.member(playerId) : null;
    if (!m || !me || typeof heroId !== 'string' || !heroId || !isCount(need) || need <= 0) return { ok: false };
    const day = guildDay(at);
    const old = this.sql.exec<{ id: string }>('SELECT id FROM guild_req WHERE day = ? AND player_id = ?', day, playerId).toArray()[0];
    if (old) return { ok: true, id: old.id };
    if (!this.claimOp(opId, at)) return { ok: true };
    this.touch(playerId, profile, at);
    const id = typeof requestId === 'string' && /^[\w-]{1,48}$/.test(requestId) && !this.sql.exec('SELECT 1 FROM guild_req WHERE id = ?', requestId).toArray().length
      ? requestId : `r${this.nextSeq('req')}`;
    this.sql.exec('INSERT INTO guild_req (id, day, player_id, name, hero_id, need, got, at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
      id, day, playerId, profile?.name ?? me.name, heroId, need, at);
    this.sql.exec('DELETE FROM guild_req WHERE day < ?', prevGuildDay(day));
    this.sql.exec('DELETE FROM guild_donor WHERE req_id NOT IN (SELECT id FROM guild_req)');
    await this.chat(guildSystemLine('request', { name: profile?.name ?? me.name }));
    return { ok: true, id };
  }

  /**
   * Ghi mảnh donor đã cho yêu cầu requestId (mảnh đã trừ khỏi donor ở core). Nhận tối đa phần còn thiếu và phần donor còn được
   * cho (guild.json request.donateMax); mảnh nhận gửi thư cho người xin, phần thừa trả lại donor bằng thư. Trả số mảnh nhận.
   */
  async donate(opId: string, donorId: string, donorName: string, requestId: string, heroId: string, qty: number, at: number): Promise<{ accepted: number; refund: number }> {
    const m = this.meta();
    if (!isCount(qty) || qty <= 0) return { accepted: 0, refund: 0 };
    const done = this.sql.exec<{ res: number }>('SELECT res FROM guild_ops WHERE op_id = ?', opId).toArray()[0];
    if (done) return { accepted: done.res, refund: qty - done.res };
    const r = m && m.status === 'active'
      ? this.sql.exec<ReqRow>('SELECT * FROM guild_req WHERE id = ?', requestId).toArray()[0] : undefined;
    let accepted = 0;
    if (m && r && r.hero_id === heroId && r.player_id !== donorId && this.member(r.player_id) && r.day === guildDay(at)) {
      const mine = this.sql.exec<{ qty: number }>('SELECT qty FROM guild_donor WHERE req_id = ? AND player_id = ?', r.id, donorId).toArray()[0]?.qty ?? 0;
      accepted = Math.max(0, Math.min(qty, r.need - r.got, guildData.request.donateMax - mine));
    }
    const refund = qty - accepted;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO guild_ops (op_id, at, res) VALUES (?, ?, ?)', opId, at, accepted);
      if (accepted > 0 && r && m) {
        this.sql.exec('UPDATE guild_req SET got = got + ? WHERE id = ?', accepted, r.id);
        this.sql.exec(`INSERT INTO guild_donor (req_id, player_id, name, qty) VALUES (?, ?, ?, ?)
          ON CONFLICT (req_id, player_id) DO UPDATE SET qty = qty + excluded.qty, name = excluded.name`, r.id, donorId, donorName, accepted);
        this.queueMail(r.player_id, donateMail(opId, m.name, donorName, heroId, accepted), at);
      }
      if (refund > 0) this.queueMail(donorId, refundMail(opId, heroId, refund), at);
    });
    if (accepted > 0) await this.chat(guildSystemLine('donate', { name: donorName }));
    await this.wake(0);
    return { accepted, refund };
  }

  /** Trừ máu Boss Bang ngày day (sát thương đã chạy lại sim ở PlayerActor). Ngã lần đầu thì ghi nhật ký và gửi thư thưởng. */
  async bossHit(opId: string, playerId: string, name: string, day: string, damage: number, at: number): Promise<GuildBossHit> {
    const m = this.meta();
    const b = m && m.status === 'active' && this.member(playerId) && day === guildDay(at) ? this.boss(day, at) : null;
    const mine = () => this.sql.exec<{ damage: number }>('SELECT damage FROM guild_boss_hit WHERE day = ? AND player_id = ?', day, playerId).toArray()[0]?.damage ?? 0;
    if (!m || !b || !isCount(damage)) return { hp: b?.hp ?? 0, killed: (b?.hp ?? 1) <= 0, justKilled: false, damage: mine(), skipped: true };
    if (!this.claimOp(opId, at)) return { hp: b.hp, killed: b.hp <= 0, justKilled: false, damage: mine(), skipped: true };
    const hp = Math.max(0, b.hp - damage);
    const justKilled = b.hp > 0 && hp === 0;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`INSERT INTO guild_boss_hit (day, player_id, name, damage, hits, at) VALUES (?, ?, ?, ?, 1, ?)
        ON CONFLICT (day, player_id) DO UPDATE SET name = excluded.name, damage = damage + excluded.damage, hits = hits + 1,
          at = CASE WHEN excluded.damage > 0 THEN excluded.at ELSE at END`, day, playerId, name, damage, at);
      if (justKilled) this.sql.exec('UPDATE guild_boss SET hp = 0, killed_at = ? WHERE day = ?', at, day);
      else if (hp !== b.hp) this.sql.exec('UPDATE guild_boss SET hp = ? WHERE day = ?', hp, day);
      // Boss đã ngã (lượt này hay trước đó): người đánh chưa có thư thì xếp thư (khóa chính chặn trùng).
      if (hp === 0 && guildData.boss.killReward.length) {
        const ids = justKilled
          ? this.sql.exec<{ player_id: string }>('SELECT player_id FROM guild_boss_hit WHERE day = ?', day).toArray().map(x => x.player_id)
          : [playerId];
        for (const id of ids) this.queueMail(id, bossKillMail(m.guild_id, m.name, day, b.boss), at);
      }
    });
    if (justKilled) this.log('boss_kill', { boss: bossLabel(b.boss), name }, at, true);
    if (hp === 0) await this.wake(0);
    return { hp, killed: hp === 0, justKilled, damage: mine() };
  }

  // Hàng chờ (alarm)

  /** Gửi guild_sync và thư còn chờ tới hạn, theo lô; còn thì hẹn nhịp sau. Bang đã giải tán và hết hàng chờ thì xóa sạch. */
  override async alarm(): Promise<void> {
    const now = Date.now();
    const syncs = this.sql.exec<{ player_id: string }>('SELECT player_id FROM guild_sync_out WHERE next_at <= ? ORDER BY next_at LIMIT ?', now, OUT_BATCH)
      .toArray().map(r => r.player_id);
    for (const id of syncs) await this.serial(() => this.deliverSync(id));
    const mails = this.sql.exec<{ player_id: string; mail_id: string; cmd: string; tries: number }>(
      'SELECT player_id, mail_id, cmd, tries FROM guild_mail_out WHERE next_at <= ? ORDER BY next_at LIMIT ?', now, OUT_BATCH).toArray();
    const out = await Promise.all(mails.map(r => sendSystemMail(this.env, r.player_id, JSON.parse(r.cmd) as SystemMailCmd)));
    out.forEach((res, i) => {
      const r = mails[i]!;
      if (res === 'retry') {
        this.sql.exec('UPDATE guild_mail_out SET tries = tries + 1, next_at = ? WHERE player_id = ? AND mail_id = ?', now + backoff(r.tries), r.player_id, r.mail_id);
        return;
      }
      if (res === 'failed') console.error(`guild ${this.meta()?.guild_id}: thư ${r.mail_id} cho ${r.player_id} bị từ chối`);
      this.sql.exec('DELETE FROM guild_mail_out WHERE player_id = ? AND mail_id = ?', r.player_id, r.mail_id);
    });
    this.sql.exec('DELETE FROM guild_ops WHERE at < ?', now - OPS_KEEP_MS);
    const next = this.sql.exec<{ t: number | null }>(
      'SELECT MIN(t) AS t FROM (SELECT MIN(next_at) AS t FROM guild_sync_out UNION ALL SELECT MIN(next_at) AS t FROM guild_mail_out)').one().t;
    if (next !== null) {
      await this.wake(Math.max(0, next - now));
      return;
    }
    // Bang đã giải tán, hoặc instance chỉ mở để trả mảnh (bang không còn): hết hàng chờ thì xóa sạch.
    const st = this.meta()?.status;
    if (st === undefined || st === 'disbanded') {
      // Phòng tiệc dọn lỗi thì ném ra để alarm chạy lại, lúc này guild_meta vẫn còn id bang.
      await partyStub(this.env, this.meta()?.guild_id ?? '')?.disband();
      await this.ctx.storage.deleteAll();
      // Ghép: instance còn sống sau deleteAll vẫn có thể bị gọi (bang cũ, thư tới muộn), dựng lại bảng rỗng để không ném
      // "no such table" (constructor chỉ tạo bảng một lần mỗi lần nạp instance).
      for (const s of SCHEMA) this.sql.exec(s);
    }
  }

  // Api-guild-chat

  /** Nâng cấp WebSocket (routes/guild-chat.ts chuyển yêu cầu đã kiểm vé vào đây kèm header X-Chat-Player, X-Chat-Name). */
  override async fetch(req: Request): Promise<Response> {
    return chatFetch(this.ctx, this.env, req);
  }

  override async webSocketMessage(ws: WebSocket, msg: string | ArrayBuffer): Promise<void> {
    await chatMessage(this.ctx, this.env, ws, msg);
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): Promise<void> {
    await chatClose(this.ctx, this.env, ws, code, reason, wasClean);
  }

  /** Câu hệ thống vào chat (api-guild gọi). */
  async postSystem(text: string): Promise<GuildChatMessage | null> {
    return chatSystem(this.ctx, this.env, text);
  }

  /** Đóng socket của người vừa rời hoặc bị đuổi (api-guild gọi). */
  async evict(playerId: string): Promise<void> {
    await chatEvict(this.ctx, playerId);
  }

  // Người chơi ảo (virtual/social.ts, virtual/players.ts gọi)

  /**
   * Người ảo playerId (thành viên bang) nói text trong chat bang như gửi qua socket: cùng luật lọc từ cấm, độ dài, giới hạn tốc
   * độ, lưu vào chat_msg và phát cho mọi socket đang mở (guild-chat.ts chatPostAs). name, avatar rỗng thì lấy theo dòng thành
   * viên. Chỉ nhận id người ảo (VIRTUAL_PREFIX). Trả tin đã lưu hoặc lỗi.
   */
  async postAs(playerId: string, name: string, avatar: string, text: string): Promise<{ ok: true; message: GuildChatMessage } | { ok: false; error: string }> {
    if (!isVirtualId(playerId)) return { ok: false, error: 'Chỉ nói thay người chơi ảo' };
    const m = this.virtualMeta();
    const me = m && m.status === 'active' ? this.member(playerId) : null;
    if (!m || !me) return { ok: false, error: 'Người này không ở bang' };
    return chatPostAs(this.ctx, { playerId, name: name || me.name, avatar: avatar || me.avatar }, text);
  }

  /**
   * Gỡ người ảo khỏi bang khi xóa (virtual/players.ts gọi trước khi wipe PlayerActor): như leave, nhưng
   *   - bang chủ ảo rời mà bang còn người thật: trao bang chủ cho người thật cống hiến nhiều nhất (handedTo), bỏ dòng virtual_guilds;
   *   - bang chủ ảo rời mà còn lại toàn người ảo, hoặc không còn ai: giải tán sạch (dissolved): mọi thành viên còn lại nhận
   *     guild_sync disband (không phạt chờ), xóa D1 guilds, guild_players, guild_applications, virtual_guilds, guild_id của
   *     virtual_players; DO tự xóa sạch khi hết hàng chờ (alarm).
   * Thành viên ảo thường rời thì như leave. Gọi lại khi đã rời hay bang đã mất: ok, chỉ gỡ khóa D1 còn sót.
   */
  async virtualLeave(playerId: string): Promise<GuildOp & { dissolved?: boolean; handedTo?: string }> {
    return this.serial(async () => {
      const m = this.virtualMeta();
      const me = m && m.status === 'active' ? this.member(playerId) : null;
      if (!m || !me) {
        if (m) {
          await this.unlockPlayer(playerId);
          await this.virtualUnmark([playerId], m.guild_id);
        }
        return { ok: true, dissolved: false };
      }
      const rest = this.members().filter(r => r.player_id !== playerId);
      const real = rest.filter(r => !isVirtualId(r.player_id));
      if (rest.length === 0 || (me.role === 'leader' && real.length === 0)) {
        await this.virtualDissolve(m, playerId);
        return { ok: true, dissolved: true };
      }
      const now = Date.now();
      this.sql.exec('DELETE FROM guild_member WHERE player_id = ?', playerId);
      await this.unlockPlayer(playerId);
      await this.queueSync(playerId, syncCmd(null, 'leave'), 'leave');
      await this.chatEvictSafe(playerId);
      await this.virtualUnmark([playerId], m.guild_id);
      this.log('leave', { name: me.name }, now, true);
      let handedTo: string | undefined;
      if (me.role === 'leader') {
        const next = [...real].sort((a, b) => b.c_total - a.c_total || a.joined_at - b.joined_at || (a.player_id < b.player_id ? -1 : 1))[0]!;
        this.sql.exec("UPDATE guild_member SET role = 'leader' WHERE player_id = ?", next.player_id);
        await this.queueSync(next.player_id, syncCmd({ id: m.guild_id, name: m.name, role: 'leader' }, 'role'), 'role');
        this.log('leader_change', { name: next.name, role: roleLabel('leader') }, now, true);
        await this.env.DB.prepare('DELETE FROM virtual_guilds WHERE guild_id = ?1').bind(m.guild_id).run();
        handedTo = next.player_id;
      }
      await this.dirSync();
      return { ok: true, dissolved: false, ...(handedTo ? { handedTo } : {}) };
    });
  }

  /**
   * meta() cho phần người ảo: sau khi alarm xóa sạch bang đã giải tán (deleteAll) instance còn sống thì bảng không còn; khi đó trả
   * null, không tạo lại bảng rỗng (gọi lại virtualLeave, postAs sau giải tán không lỗi, không để rác).
   */
  private virtualMeta(): MetaRow | null {
    const has = this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'guild_meta'").toArray().length > 0;
    return has ? this.meta() : null;
  }

  /** Giải tán bang chỉ còn người ảo (virtualLeave): báo mọi thành viên, xóa danh bạ, khóa, đơn, dấu người ảo trong D1. */
  private async virtualDissolve(m: MetaRow, leaverId: string): Promise<void> {
    const ids = this.members().map(r => r.player_id);
    const now = Date.now();
    for (const id of ids) {
      const reason: GuildSyncReason = id === leaverId ? 'leave' : 'disband';
      this.sql.exec(`INSERT INTO guild_sync_out (player_id, cmd, reason, tries, next_at) VALUES (?, ?, ?, 0, ?)
        ON CONFLICT (player_id) DO UPDATE SET cmd = excluded.cmd, reason = excluded.reason, tries = 0, next_at = excluded.next_at`,
        id, JSON.stringify(syncCmd(null, reason)), reason, now);
    }
    await this.disband();
    await this.env.DB.prepare('DELETE FROM virtual_guilds WHERE guild_id = ?1').bind(m.guild_id).run();
    await this.virtualUnmark(ids, m.guild_id);
    await Promise.all(ids.map(id => this.deliverSync(id)));
    for (const id of ids) await this.chatEvictSafe(id);
  }

  /** Bỏ guild_id của người ảo trong D1 virtual_players (chỉ dòng đang trỏ tới bang này). */
  private async virtualUnmark(ids: string[], guildId: string): Promise<void> {
    const v = ids.filter(isVirtualId);
    for (let i = 0; i < v.length; i += 50) {
      const part = v.slice(i, i + 50);
      await this.env.DB.prepare(`UPDATE virtual_players SET guild_id = '' WHERE guild_id = ?1 AND id IN (${part.map((_, k) => `?${k + 2}`).join(', ')})`)
        .bind(guildId, ...part).run();
    }
  }

  // Nội bộ

  /** Chạy fn nối tiếp sau các thao tác đổi tư cách trước đó (fn có await gọi D1, PlayerActor). */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private meta(): MetaRow | null {
    return this.sql.exec<MetaRow>('SELECT * FROM guild_meta WHERE id = 1').toArray()[0] ?? null;
  }

  private member(playerId: string): MemberRow | null {
    return this.sql.exec<MemberRow>(`SELECT ${MEMBER_COLS} FROM guild_member WHERE player_id = ?`, playerId).toArray()[0] ?? null;
  }

  private members(): MemberRow[] {
    return this.sql.exec<MemberRow>(`SELECT ${MEMBER_COLS} FROM guild_member
      ORDER BY CASE role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, c_total DESC, joined_at ASC`).toArray();
  }

  private summary(m: MetaRow, members: GuildMember[]): GuildSummary {
    const level = guildLevel(m.exp);
    const leader = members.find(x => x.role === 'leader');
    return {
      id: m.guild_id, name: m.name, badge: m.badge, level, memberCount: members.length, maxMembers: guildMaxMembers(level),
      leaderName: leader?.name ?? '', intro: m.intro, joinMode: m.join_mode as GuildJoinMode, minStage: m.min_stage,
      power: members.reduce((n, x) => n + x.power, 0)
    };
  }

  private insertMember(playerId: string, p: GuildProfile, role: GuildRole, now: number): void {
    this.sql.exec(`INSERT INTO guild_member (player_id, name, avatar, frame, role, power, boss_power, stage, joined_at, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, playerId, p.name, p.avatar, p.frame, role, p.power, p.bossPower, p.stage, now, now);
  }

  /** Cập nhật hồ sơ và lần thấy gần nhất của thành viên. */
  private touch(playerId: string, p: GuildProfile | undefined, now: number): void {
    if (p) {
      this.sql.exec('UPDATE guild_member SET name = ?, avatar = ?, frame = ?, power = ?, boss_power = ?, stage = ?, last_seen = ? WHERE player_id = ?',
        p.name, p.avatar, p.frame, p.power, p.bossPower, p.stage, now, playerId);
    } else {
      this.sql.exec('UPDATE guild_member SET last_seen = ? WHERE player_id = ?', now, playerId);
    }
  }

  private addPoints(playerId: string, points: number, day: string): void {
    const week = guildWeek(day);
    this.sql.exec(`UPDATE guild_member SET
        c_today = CASE WHEN c_day = ? THEN c_today + ? ELSE ? END, c_day = ?,
        c_week = CASE WHEN c_week_key = ? THEN c_week + ? ELSE ? END, c_week_key = ?,
        c_total = c_total + ? WHERE player_id = ?`,
      day, points, points, day, week, points, points, week, points, playerId);
  }

  /** Ghi opId; đã có thì false (việc đã làm). */
  private claimOp(opId: string, at: number): boolean {
    if (typeof opId !== 'string' || !opId) return true;
    if (this.sql.exec('SELECT 1 FROM guild_ops WHERE op_id = ?', opId).toArray().length) return false;
    this.sql.exec('INSERT INTO guild_ops (op_id, at) VALUES (?, ?)', opId, at);
    return true;
  }

  private nextSeq(name: string): number {
    this.sql.exec('INSERT INTO guild_seq (name, n) VALUES (?, 1) ON CONFLICT (name) DO UPDATE SET n = n + 1', name);
    return this.sql.exec<{ n: number }>('SELECT n FROM guild_seq WHERE name = ?', name).one().n;
  }

  /** Giữ chỗ trong SQLite rồi khóa D1; khóa thuộc bang khác thì trả chỗ. */
  private async admit(m: MetaRow, playerId: string, profile: GuildProfile): Promise<GuildOp> {
    const now = Date.now();
    const count = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM guild_member').one().n;
    if (count >= guildMaxMembers(guildLevel(m.exp))) return fail(409, 'Bang đã đủ người');
    this.insertMember(playerId, profile, 'member', now);
    if (!(await this.lockPlayer(playerId, now))) {
      this.sql.exec('DELETE FROM guild_member WHERE player_id = ?', playerId);
      return fail(409, 'Người này đang ở bang khác');
    }
    await this.env.DB.prepare('DELETE FROM guild_applications WHERE player_id = ?1').bind(playerId).run();
    const res = await this.queueSync(playerId, syncCmd({ id: m.guild_id, name: m.name, role: 'member' }, 'join'), 'join');
    if (res !== 'sent' && res !== 'retry') return fail(409, res.error);
    this.log('join', { name: profile.name }, now, true);
    await this.dirSync();
    return res === 'retry' ? { ok: true, pending: true } : { ok: true };
  }

  private async apply(m: MetaRow, playerId: string, p: GuildProfile): Promise<GuildOp> {
    const db = this.env.DB;
    const lock = await db.prepare('SELECT guild_id FROM guild_players WHERE player_id = ?1').bind(playerId).first<{ guild_id: string }>();
    if (lock && lock.guild_id !== m.guild_id) return fail(409, 'Bạn đang ở bang khác');
    const [g, mine] = await db.batch<{ n: number }>([
      db.prepare('SELECT COUNT(*) AS n FROM guild_applications WHERE guild_id = ?1 AND player_id <> ?2').bind(m.guild_id, playerId),
      db.prepare('SELECT COUNT(*) AS n FROM guild_applications WHERE player_id = ?1 AND guild_id <> ?2').bind(playerId, m.guild_id)
    ]);
    if ((g?.results[0]?.n ?? 0) >= APPLY_MAX_GUILD) return fail(409, 'Bang đang có quá nhiều đơn chờ duyệt');
    if ((mine?.results[0]?.n ?? 0) >= APPLY_MAX_PLAYER) return fail(409, `Bạn chỉ chờ duyệt tối đa ${APPLY_MAX_PLAYER} bang cùng lúc`);
    await db.prepare(`INSERT INTO guild_applications (guild_id, player_id, name, power, stage, at, world_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6,
        COALESCE((SELECT world_id FROM guilds WHERE id = ?1), ''))
      ON CONFLICT (guild_id, player_id) DO UPDATE SET name = excluded.name, power = excluded.power, stage = excluded.stage, at = excluded.at`)
      .bind(m.guild_id, playerId, p.name, p.power, p.stage, Date.now()).run();
    return { ok: true, applied: true };
  }

  private async applicants(guildId: string): Promise<GuildApplicant[]> {
    const rows = await this.env.DB.prepare('SELECT player_id, name, power, stage, at FROM guild_applications WHERE guild_id = ?1 ORDER BY at LIMIT ?2')
      .bind(guildId, APPLY_MAX_GUILD).all<{ player_id: string; name: string; power: number; stage: number; at: number }>();
    return rows.results.map(r => ({ playerId: r.player_id, name: r.name, power: r.power, stage: r.stage, at: r.at }));
  }

  /** Ghi khóa D1 người chơi thuộc bang này; true khi khóa là của bang này (mới ghi hay đã có). */
  private async lockPlayer(playerId: string, now: number): Promise<boolean> {
    const m = this.meta()!;
    await this.env.DB.prepare(`INSERT INTO guild_players (player_id, guild_id, joined_at, world_id) VALUES (?1, ?2, ?3,
        COALESCE((SELECT world_id FROM guilds WHERE id = ?2), '')) ON CONFLICT (player_id) DO NOTHING`)
      .bind(playerId, m.guild_id, now).run();
    const row = await this.env.DB.prepare('SELECT guild_id FROM guild_players WHERE player_id = ?1').bind(playerId).first<{ guild_id: string }>();
    return row?.guild_id === m.guild_id;
  }

  private async unlockPlayer(playerId: string): Promise<void> {
    const m = this.meta();
    if (m) await this.env.DB.prepare('DELETE FROM guild_players WHERE player_id = ?1 AND guild_id = ?2').bind(playerId, m.guild_id).run();
  }

  /** Xếp guild_sync cho playerId (thay dòng cũ) và gửi ngay. */
  private async queueSync(playerId: string, cmd: ReturnType<typeof syncCmd>, reason: GuildSyncReason): Promise<'sent' | 'retry' | { error: string }> {
    this.sql.exec(`INSERT INTO guild_sync_out (player_id, cmd, reason, tries, next_at) VALUES (?, ?, ?, 0, ?)
      ON CONFLICT (player_id) DO UPDATE SET cmd = excluded.cmd, reason = excluded.reason, tries = 0, next_at = excluded.next_at`,
      playerId, JSON.stringify(cmd), reason, Date.now());
    return this.deliverSync(playerId);
  }

  /** Gửi một guild_sync đang chờ. Core từ chối thì bù theo lý do (tạo: giải tán; vào: trả chỗ). */
  private async deliverSync(playerId: string): Promise<'sent' | 'retry' | { error: string }> {
    const row = this.sql.exec<{ cmd: string; reason: string; tries: number }>('SELECT cmd, reason, tries FROM guild_sync_out WHERE player_id = ?', playerId).toArray()[0];
    if (!row) return 'sent';
    let res: { ok: true } | { ok: false; error: string };
    try {
      const cmd = JSON.parse(row.cmd) as ReturnType<typeof syncCmd>;
      const stub = this.env.PLAYER.get(this.env.PLAYER.idFromName(playerId));
      // Gửi lại lệnh có phí sau lỗi mạng: lần trước có thể đã chạy (đã trừ phí), xem state trước để không trừ hai lần.
      const done = row.tries > 0 && cmd.cost && cmd.guild && (await stub.peekState()).guild?.id === cmd.guild.id;
      const r = done ? { ok: true as const } : await stub.system(cmd);
      res = r.ok ? { ok: true } : { ok: false, error: r.error };
    } catch (e) {
      console.error(`guild_sync ${row.reason} cho ${playerId}: lỗi gửi`, e);
      // Dòng có thể đã bị thay bởi lệnh mới trong lúc chờ: chỉ hẹn lại dòng hiện tại.
      this.sql.exec('UPDATE guild_sync_out SET tries = tries + 1, next_at = ? WHERE player_id = ?', Date.now() + backoff(row.tries), playerId);
      await this.wake(backoff(row.tries));
      return 'retry';
    }
    const cur = this.sql.exec<{ cmd: string }>('SELECT cmd FROM guild_sync_out WHERE player_id = ?', playerId).toArray()[0];
    if (cur?.cmd === row.cmd) this.sql.exec('DELETE FROM guild_sync_out WHERE player_id = ?', playerId);
    const m = this.meta();
    if (res.ok) {
      if (row.reason === 'create' && m?.status === 'pending') {
        this.sql.exec("UPDATE guild_meta SET status = 'active' WHERE id = 1");
        this.log('create', { name: this.member(playerId)?.name ?? '' }, Date.now(), true);
        await this.dirSync();
      }
      return 'sent';
    }
    console.error(`guild_sync ${row.reason} cho ${playerId} bị từ chối: ${res.error}`);
    if (row.reason === 'create' && m?.status === 'pending') await this.dissolve();
    if (row.reason === 'join' && this.member(playerId)?.role === 'member') {
      this.sql.exec('DELETE FROM guild_member WHERE player_id = ?', playerId);
      await this.unlockPlayer(playerId);
      await this.dirSync();
    }
    return { error: res.error };
  }

  /** Tạo bang không thành: xóa dòng D1 (trả tên), khóa người, rồi xóa sạch DO. */
  private async dissolve(): Promise<void> {
    const m = this.meta();
    if (m) {
      await this.env.DB.batch([
        this.env.DB.prepare("DELETE FROM guilds WHERE id = ?1 AND status = 'pending'").bind(m.guild_id),
        this.env.DB.prepare('DELETE FROM guild_players WHERE guild_id = ?1').bind(m.guild_id)
      ]);
    }
    await this.ctx.storage.deleteAll();
    for (const s of SCHEMA) this.sql.exec(s);
  }

  /** Hết người: xóa danh bạ, đơn, khóa; giữ hàng chờ tới khi gửi xong rồi alarm xóa sạch. */
  private async disband(): Promise<void> {
    const m = this.meta();
    if (!m) return;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE guild_meta SET status = 'disbanded' WHERE id = 1");
      for (const t of ['guild_member', 'guild_req', 'guild_donor', 'guild_boss', 'guild_boss_hit', 'guild_log']) this.sql.exec(`DELETE FROM ${t}`);
    });
    await this.env.DB.batch([
      this.env.DB.prepare('DELETE FROM guilds WHERE id = ?1').bind(m.guild_id),
      this.env.DB.prepare('DELETE FROM guild_players WHERE guild_id = ?1').bind(m.guild_id),
      this.env.DB.prepare('DELETE FROM guild_applications WHERE guild_id = ?1').bind(m.guild_id)
    ]);
    await this.wake(0);
  }

  /** Ghi dòng danh bạ D1 (số người, cấp, lực chiến, bang trưởng). */
  private async dirSync(): Promise<void> {
    const m = this.meta();
    if (!m || m.status !== 'active') return;
    const now = Date.now();
    const members = this.members();
    const level = guildLevel(m.exp);
    const leader = members.find(x => x.role === 'leader');
    await this.env.DB.prepare(`UPDATE guilds SET name = ?2, badge = ?3, intro = ?4, join_mode = ?5, min_stage = ?6, level = ?7,
        member_count = ?8, max_members = ?9, power = ?10, leader_id = ?11, leader_name = ?12, status = 'active', updated_at = ?13 WHERE id = ?1`)
      .bind(m.guild_id, m.name, m.badge, m.intro, m.join_mode, m.min_stage, level, members.length, guildMaxMembers(level),
        members.reduce((n, x) => n + x.power, 0), leader?.player_id ?? '', leader?.name ?? '', now).run();
    this.sql.exec('UPDATE guild_meta SET dir_at = ? WHERE id = 1', now);
  }

  private queueMail(playerId: string, cmd: SystemMailCmd, now: number): void {
    this.sql.exec('INSERT OR IGNORE INTO guild_mail_out (player_id, mail_id, cmd, tries, next_at) VALUES (?, ?, ?, 0, ?)',
      playerId, cmd.mailId, JSON.stringify(cmd), now);
  }

  /** Nhật ký (giữ LOG_KEEP dòng), kèm câu hệ thống vào chat khi chat bật. */
  private log(kind: string, vars: Record<string, string | number>, at: number, chat: boolean): void {
    const text = guildSystemLine(kind, vars);
    this.sql.exec('INSERT INTO guild_log (at, kind, text) VALUES (?, ?, ?)', at, kind, text);
    this.sql.exec('DELETE FROM guild_log WHERE seq <= (SELECT MAX(seq) FROM guild_log) - ?', LOG_KEEP);
    if (chat) void this.chat(text);
  }

  private async chat(text: string): Promise<void> {
    try {
      await chatSystem(this.ctx, this.env, text);
    } catch (e) {
      console.error('guild chat hệ thống', e);
    }
  }

  private async chatEvictSafe(playerId: string): Promise<void> {
    try {
      await chatEvict(this.ctx, playerId);
    } catch (e) {
      console.error('guild chat evict', e);
    }
    try {
      await partyStub(this.env, this.meta()?.guild_id ?? '')?.evict(playerId);
    } catch (e) {
      console.error('guild party evict', e);
    }
  }

  /** Boss Bang của ngày day; mở lần đầu thì chốt máu theo số người và tổng sát thương hôm qua. Ngày đã xóa (quá cũ) thì null. */
  private boss(day: string, now: number): BossRow | null {
    const row = this.sql.exec<BossRow>('SELECT day, boss, max_hp, hp, killed_at FROM guild_boss WHERE day = ?', day).toArray()[0];
    if (row) return row;
    if (day !== guildDay(now)) return null;
    const members = this.sql.exec<{ boss_power: number; stage: number }>('SELECT boss_power, stage FROM guild_member').toArray()
      .map(r => ({ power: r.boss_power, stage: r.stage }));
    const maxHp = guildBossMaxHp(members);
    this.sql.exec('INSERT OR IGNORE INTO guild_boss (day, boss, max_hp, hp, created_at) VALUES (?, ?, ?, ?, ?)', day, guildBossOfDay(day), maxHp, maxHp, now);
    const keep = new Date(Date.parse(`${day}T00:00:00Z`) - (BOSS_KEEP_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
    this.sql.exec('DELETE FROM guild_boss WHERE day < ?', keep);
    this.sql.exec('DELETE FROM guild_boss_hit WHERE day < ?', keep);
    return this.sql.exec<BossRow>('SELECT day, boss, max_hp, hp, killed_at FROM guild_boss WHERE day = ?', day).one();
  }

  private bossView(day: string, now: number): GuildBossView {
    const b = this.boss(day, now)!;
    const top = this.sql.exec<{ player_id: string; name: string; damage: number }>(
      'SELECT player_id, name, damage FROM guild_boss_hit WHERE day = ? AND damage > 0 ORDER BY damage DESC, at ASC LIMIT ?', day, BOSS_TOP)
      .toArray().map(r => ({ playerId: r.player_id, name: r.name, damage: r.damage }));
    return { boss: b.boss, day, maxHp: b.max_hp, hp: b.hp, killed: b.hp <= 0, ...(b.killed_at !== null ? { killedAt: b.killed_at } : {}), top };
  }

  private requests(day: string): GuildShardRequest[] {
    const reqs = this.sql.exec<ReqRow>(`SELECT r.* FROM guild_req r JOIN guild_member m ON m.player_id = r.player_id
      WHERE r.day = ? ORDER BY (r.got >= r.need), r.at`, day).toArray();
    return reqs.map(r => ({
      id: r.id, playerId: r.player_id, name: r.name, heroId: r.hero_id, need: r.need, got: r.got, at: r.at,
      donors: this.sql.exec<{ player_id: string; name: string; qty: number }>('SELECT player_id, name, qty FROM guild_donor WHERE req_id = ? ORDER BY qty DESC', r.id)
        .toArray().map(d => ({ playerId: d.player_id, name: d.name, qty: d.qty }))
    }));
  }

  /** Hẹn alarm sau delay mili giây (đã có alarm sớm hơn thì giữ). */
  private async wake(delay: number): Promise<void> {
    const want = Date.now() + delay;
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > want) await this.ctx.storage.setAlarm(want);
  }
}

function memberView(r: MemberRow, day: string): GuildMember {
  const week = guildWeek(day);
  return {
    playerId: r.player_id, name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {}),
    role: r.role as GuildRole, power: r.power, stage: r.stage,
    contribToday: r.c_day === day ? r.c_today : 0, contribWeek: r.c_week_key === week ? r.c_week : 0, contribTotal: r.c_total,
    lastSeen: r.last_seen, joinedAt: r.joined_at
  };
}

function backoff(tries: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** Math.min(tries, 10));
}

function bossLabel(boss: string): string {
  return heroes[boss]?.name ?? boss;
}
