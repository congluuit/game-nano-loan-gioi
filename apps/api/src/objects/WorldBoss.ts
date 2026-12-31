// Durable Object Boss thế giới (giai đoạn 2).
// Một instance mỗi ngày game của mỗi cụm: tên `<cụm>/wb:<ngày game>` (worldName(cụm, worldBossName(ngày)) của names.ts; Alpha giữ
// `wb:<ngày>`), nên 05:00 sang ngày là sang instance mới, tự đổi boss. Công thức máu đọc ngày trước của cùng cụm.
// Hợp đồng RPC:
//   status(playerId?): WorldBossResponse   máu chung, top topSize theo sát thương ngày, hạng của playerId.
//   live(): ServerExt.worldBoss             chỉ máu chung (hook prepare đưa vào ctx.ext.worldBoss).
//   hit(playerId, name, damage, at, extra?): WorldBossHit
//                                           trừ máu chung (không dưới 0), cộng sát thương ngày của người đó; lần đầu về 0 thì
//                                           killed, killedAt, justKilled và hẹn alarm gửi thư ngã boss.
//   summary(): WorldBossPrevDay | null      tóm tắt cho công thức máu của ngày sau (không tự khởi tạo, null khi chưa mở).
//   settle(at?): WorldBossSettle            chốt ngày (cron gọi qua settleWorldBoss của worldboss-ops.ts): ghi hạng cuối, hẹn
//                                           alarm gửi thư thưởng hạng; sau chốt hit bị bỏ qua. Gọi lại không làm gì thêm;
//                                           ngày chưa từng mở thì trả ok, không khởi tạo; at trước lúc hết ngày thì từ chối.
// Quy ước:
//   - Máu chung chốt lúc instance mở lần đầu: worldBossMaxHp(summary của ngày trước) của @nxt/data online/worldboss (theo tổng
//     máu riêng của những người đã đánh hôm qua, có sàn và kẹp tăng giảm; lý do ở worldboss.json).
//   - Sát thương đến từ hook publish sau submit_battle chế độ boss (đã chạy lại sim ở PlayerActor), nên không kiểm lại ở đây
//     ngoài số nguyên không âm. Lượt mở trước lúc boss ngã mà nộp sau vẫn được ghi sát thương (bảng ngày), máu không dưới 0.
//   - Xếp hạng giữ trong SQLite của DO này (bảng wb_hit: mọi người đã đánh trong ngày), không đọc SeasonLeaderboard: status cần cả
//     máu lẫn top trong một lần gọi, và danh sách người đã đánh là danh sách gửi thư. Hook vẫn gửi điểm lên bảng `boss:<ngày>` của
//     SeasonLeaderboard cho màn bảng xếp hạng chung. Ai đạt cùng điểm thì ai đạt trước đứng trên (cột at).
//   - Thư: ngã boss gửi killReward cho mọi người đã đánh trong ngày (cả người nộp sau lúc ngã), chốt ngày gửi thưởng hạng tới
//     bậc cuối của rankRewards. Gửi bằng alarm theo lô mailBatch (PlayerActor.system lệnh system_mail, mailId `wb:<ngày>`,
//     `wbr:<ngày>`); cột kill_mail, rank_mail đánh dấu đã gửi (system_mail cũng chống lặp theo mailId), lỗi mạng thì để lại và
//     hẹn lại sau mailRetryMs, core từ chối thì đánh dấu hỏng (2) và ghi log.
import { DurableObject } from 'cloudflare:workers';
import type { BoardEntry, ServerExt, WorldBossResponse } from '@nxt/core';
import { bossOfDay, onlineWorldBoss, worldBossMaxHp } from '@nxt/data';
import type { WorldBossPrevDay } from '@nxt/data';
import type { Env } from '../env';
import { parseWorldName, worldBossName, worldName } from '../names';
import { bindWorld } from '../servers/world-objects';
import { killMailCmd, rankMailCmd, sendSystemMail } from './worldboss-mail';
import { dayEndsAt, dayOfName, prevDay } from './worldboss-ops';
import { probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

export interface WorldBossHit {
  hp: number;
  killed: boolean;
  justKilled: boolean;
  /** Tổng sát thương ngày của người đánh sau lượt này (điểm bảng `boss:<ngày>`). */
  damage: number;
  /** Ngày đã chốt: lượt không được ghi. */
  closed?: boolean;
}

/** Thông tin thêm của người đánh: máu riêng (công thức máu ngày sau), lực chiến, hồ sơ để hiện trên bảng. */
export interface WorldBossHitExtra {
  ref?: number;
  power?: number;
  avatar?: string;
  frame?: string;
}

export interface WorldBossSettle {
  ok: boolean;
  /** Đã chốt từ trước. */
  already?: boolean;
  hitters: number;
  killed: boolean;
  /** Số người có thưởng hạng. */
  ranked: number;
  error?: string;
}

interface MetaRow {
  day: string;
  boss: string;
  max_hp: number;
  hp: number;
  killed_at: number | null;
  settled: number;
  [k: string]: SqlStorageValue;
}

interface HitRow {
  player_id: string;
  name: string;
  avatar: string;
  frame: string;
  power: number;
  damage: number;
  at: number;
  [k: string]: SqlStorageValue;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS wb_meta (
    id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, boss TEXT NOT NULL, max_hp INTEGER NOT NULL, hp INTEGER NOT NULL,
    killed_at INTEGER, settled INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wb_hit (
    player_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', frame TEXT NOT NULL DEFAULT '',
    power INTEGER NOT NULL DEFAULT 0, damage INTEGER NOT NULL DEFAULT 0, hits INTEGER NOT NULL DEFAULT 0, ref INTEGER NOT NULL DEFAULT 0,
    at INTEGER NOT NULL, kill_mail INTEGER NOT NULL DEFAULT 0, rank INTEGER, rank_mail INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS wb_hit_score ON wb_hit (damage DESC, at ASC)'
];

const HIT_COLS = 'player_id, name, avatar, frame, power, damage, at';

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

export class WorldBoss extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private ready: Promise<MetaRow> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    for (const s of SCHEMA) this.sql.exec(s);
    // Ghi sổ world_objects một lần (servers/world-objects.ts).
    void ctx.blockConcurrencyWhile(async () => { await bindWorld(ctx, env, 'WORLD_BOSS'); });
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

  async status(playerId?: string): Promise<WorldBossResponse> {
    const m = await this.open();
    const top = this.sql.exec<HitRow>(`SELECT ${HIT_COLS} FROM wb_hit WHERE damage > 0 ORDER BY damage DESC, at ASC, player_id ASC LIMIT ?`,
      onlineWorldBoss.topSize).toArray().map((r, i) => entry(r, i + 1));
    return {
      boss: m.boss, day: m.day, maxHp: m.max_hp, hp: m.hp, killed: m.hp <= 0,
      ...(m.killed_at !== null ? { killedAt: m.killed_at } : {}),
      endsAt: dayEndsAt(m.day), top, me: playerId ? this.entryOf(playerId) : null
    };
  }

  async live(): Promise<NonNullable<ServerExt['worldBoss']>> {
    const m = await this.open();
    return { boss: m.boss, day: m.day, maxHp: m.max_hp, hp: m.hp, killed: m.hp <= 0 };
  }

  async hit(playerId: string, name: string, damage: number, at: number, extra: WorldBossHitExtra = {}): Promise<WorldBossHit> {
    const m = await this.open();
    if (typeof playerId !== 'string' || !playerId || !isCount(damage) || typeof at !== 'number' || !Number.isFinite(at)) {
      throw new Error(`hit sai tham số: ${String(playerId)}, ${String(damage)}`);
    }
    const mine = () => this.sql.exec<{ damage: number }>('SELECT damage FROM wb_hit WHERE player_id = ?', playerId).toArray()[0]?.damage ?? 0;
    if (m.settled) return { hp: m.hp, killed: m.hp <= 0, justKilled: false, damage: mine(), closed: true };
    // Từ đây tới hết hàm không có await: đọc và ghi liền một mạch, hai lượt nộp cùng lúc không đan xen.
    const ref = isCount(extra.ref) ? extra.ref : 0;
    const power = isCount(extra.power) ? extra.power : 0;
    this.sql.exec(
      `INSERT INTO wb_hit (player_id, name, avatar, frame, power, damage, hits, ref, at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (player_id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar, frame = excluded.frame,
         power = MAX(power, excluded.power), damage = damage + excluded.damage, hits = hits + 1, ref = MAX(ref, excluded.ref),
         at = CASE WHEN excluded.damage > 0 THEN excluded.at ELSE at END`,
      playerId, String(name ?? ''), String(extra.avatar ?? ''), String(extra.frame ?? ''), power, damage, ref, at
    );
    const hp = Math.max(0, m.hp - damage);
    const justKilled = m.hp > 0 && hp === 0;
    if (justKilled) this.sql.exec('UPDATE wb_meta SET hp = 0, killed_at = ? WHERE id = 1', at);
    else if (hp !== m.hp) this.sql.exec('UPDATE wb_meta SET hp = ? WHERE id = 1', hp);
    // Boss đã ngã (lượt này hay trước đó): người này chưa có thư thì hẹn alarm gửi.
    if (hp === 0) await this.wake(0);
    return { hp, killed: hp === 0, justKilled, damage: mine() };
  }

  async summary(): Promise<WorldBossPrevDay | null> {
    const m = this.meta();
    if (!m) return null;
    const s = this.sql.exec<{ n: number; ref: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(ref), 0) AS ref FROM wb_hit WHERE damage > 0').one();
    return { maxHp: m.max_hp, hitters: s.n, refSum: s.ref };
  }

  async settle(at: number = Date.now()): Promise<WorldBossSettle> {
    // Ngày không ai mở (cron chốt bù ngày cũ): không có gì để chốt, không khởi tạo instance.
    const m = this.meta();
    if (!m) return { ok: true, hitters: 0, killed: false, ranked: 0 };
    const hitters = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM wb_hit WHERE damage > 0').one().n;
    if (m.settled) {
      const ranked = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM wb_hit WHERE rank IS NOT NULL').one().n;
      return { ok: true, already: true, hitters, killed: m.hp <= 0, ranked };
    }
    if (at < dayEndsAt(m.day)) return { ok: false, hitters, killed: m.hp <= 0, ranked: 0, error: `Ngày ${m.day} chưa hết` };
    const last = onlineWorldBoss.rankRewards.reduce((n, t) => Math.max(n, t.upTo), 0);
    const ids = this.sql.exec<{ player_id: string }>('SELECT player_id FROM wb_hit WHERE damage > 0 ORDER BY damage DESC, at ASC, player_id ASC LIMIT ?', last)
      .toArray().map(r => r.player_id);
    this.ctx.storage.transactionSync(() => {
      ids.forEach((id, i) => this.sql.exec('UPDATE wb_hit SET rank = ? WHERE player_id = ?', i + 1, id));
      this.sql.exec('UPDATE wb_meta SET settled = 1 WHERE id = 1');
    });
    if (ids.length > 0) await this.wake(0);
    return { ok: true, hitters, killed: m.hp <= 0, ranked: ids.length };
  }

  /** Gửi một lô thư còn chờ (ngã boss trước, hạng sau), còn thì hẹn nhịp sau. */
  override async alarm(): Promise<void> {
    const m = this.meta();
    if (!m) return;
    const d = onlineWorldBoss;
    const jobs: Array<{ id: string; col: 'kill_mail' | 'rank_mail'; cmd: Parameters<typeof sendSystemMail>[2] }> = [];
    if (m.hp <= 0 && m.killed_at !== null) {
      for (const r of this.sql.exec<{ player_id: string }>('SELECT player_id FROM wb_hit WHERE kill_mail = 0 AND damage > 0 LIMIT ?', d.mailBatch)) {
        jobs.push({ id: r.player_id, col: 'kill_mail', cmd: killMailCmd(m.day, m.boss, m.killed_at) });
      }
    }
    if (m.settled && jobs.length < d.mailBatch) {
      const rows = this.sql.exec<{ player_id: string; rank: number }>(
        'SELECT player_id, rank FROM wb_hit WHERE rank IS NOT NULL AND rank_mail = 0 ORDER BY rank LIMIT ?', d.mailBatch - jobs.length
      ).toArray();
      for (const r of rows) jobs.push({ id: r.player_id, col: 'rank_mail', cmd: rankMailCmd(m.day, m.boss, r.rank) });
    }
    if (jobs.length === 0) return;
    const results = await Promise.all(jobs.map(j => sendSystemMail(this.env, j.id, j.cmd)));
    let retry = false;
    results.forEach((res, i) => {
      const j = jobs[i]!;
      if (res === 'retry') { retry = true; return; }
      if (res === 'failed') console.error(`worldboss ${m.day}: ${j.col} cho ${j.id} bị từ chối`);
      this.sql.exec(`UPDATE wb_hit SET ${j.col} = ? WHERE player_id = ?`, res === 'failed' ? 2 : 1, j.id);
    });
    const left = this.pending(m);
    if (left > 0) await this.wake(retry ? d.mailRetryMs : 0);
  }

  /** Số thư còn chờ gửi. */
  private pending(m: MetaRow): number {
    const kill = m.hp <= 0 && m.killed_at !== null
      ? this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM wb_hit WHERE kill_mail = 0 AND damage > 0').one().n : 0;
    const rank = m.settled
      ? this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM wb_hit WHERE rank IS NOT NULL AND rank_mail = 0').one().n : 0;
    return kill + rank;
  }

  /** Hẹn alarm sau delay mili giây (đã có alarm sớm hơn thì giữ). */
  private async wake(delay: number): Promise<void> {
    const want = Date.now() + delay;
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > want) await this.ctx.storage.setAlarm(want);
  }

  private meta(): MetaRow | null {
    return this.sql.exec<MetaRow>('SELECT day, boss, max_hp, hp, killed_at, settled FROM wb_meta WHERE id = 1').toArray()[0] ?? null;
  }

  /** Meta của ngày; lần đầu thì chốt máu theo tóm tắt của ngày trước (một lần gọi DO hôm qua). */
  private open(): Promise<MetaRow> {
    const m = this.meta();
    if (m) return Promise.resolve(m);
    this.ready ??= this.init().catch(e => { this.ready = null; throw e; });
    return this.ready;
  }

  private async init(): Promise<MetaRow> {
    const name = this.ctx.id.name;
    const day = dayOfName(name);
    const worldId = parseWorldName(name ?? '').worldId;
    let prev: WorldBossPrevDay | null = null;
    try {
      const y = this.env.WORLD_BOSS.get(this.env.WORLD_BOSS.idFromName(worldName(worldId, worldBossName(prevDay(day)))));
      prev = await y.summary();
    } catch (e) {
      console.error(`worldboss ${day}: không đọc được ngày trước`, e);
    }
    const maxHp = worldBossMaxHp(prev);
    // INSERT OR IGNORE: hai lần init chạy chồng (sau lỗi) không ghi đè máu đã chốt.
    this.sql.exec('INSERT OR IGNORE INTO wb_meta (id, day, boss, max_hp, hp, created_at) VALUES (1, ?, ?, ?, ?, ?)',
      day, bossOfDay(day), maxHp, maxHp, Date.now());
    return this.meta()!;
  }

  /** Hạng của playerId (null khi chưa đánh hoặc chưa có sát thương). */
  private entryOf(playerId: string): BoardEntry | null {
    const r = this.sql.exec<HitRow>(`SELECT ${HIT_COLS} FROM wb_hit WHERE player_id = ? AND damage > 0`, playerId).toArray()[0];
    if (!r) return null;
    const above = this.sql.exec<{ n: number }>(
      'SELECT COUNT(*) AS n FROM wb_hit WHERE damage > ? OR (damage = ? AND at < ?) OR (damage = ? AND at = ? AND player_id < ?)',
      r.damage, r.damage, r.at, r.damage, r.at, r.player_id
    ).one().n;
    return entry(r, above + 1);
  }
}

function entry(r: HitRow, rank: number): BoardEntry {
  return {
    rank, playerId: r.player_id, name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {}),
    score: r.damage, ...(r.power > 0 ? { power: r.power } : {}), at: r.at
  };
}

export { dayOfName } from './worldboss-ops';
