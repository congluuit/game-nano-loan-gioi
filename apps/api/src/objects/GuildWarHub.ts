// Durable Object điều phối Bang chiến. Một instance mỗi cụm: `<cụm>/main` (Alpha `main`), các
// cặp do hub dựng mang cùng cụm `<cụm>/gw:<warId>`; cụm lưu ở storage cho alarm (servers/world-objects.ts bindWorld).
// Logic đồng bộ ở guildwar/hub-core.ts (bảng SQLite và luật ghi danh, chia cặp, bảng mùa); lớp này lo việc cần await và alarm.
// Vòng tuần (advance, chạy nối tiếp qua this.serial, lười ở mọi RPC và ở alarm):
//   - Tuần hiện tại theo đồng hồ (naturalPhase) được đẩy tới giai đoạn của đồng hồ, trừ khi bản dev đã nhảy tay (manual). Tuần cũ
//     chưa xong thì đẩy tới rest (ghép nếu chưa ghép, chốt nếu chưa chốt).
//   - register -> battle: ghép cặp ba bước, có ngân sách mỗi lần chạy (Budget) để không vượt giới hạn subrequest; còn việc thì
//     alarm chạy tiếp sau ALARM_SOON_MS. Bước 1 chụp từng bang đã ghi danh (guildwar/snapshot.ts), bước 2 chia cặp theo tổng lực
//     top (bang lẻ gặp bang ảo), bước 3 dựng GuildWarActor mỗi cặp (init kèm ô hai bên; bang ảo dựng bằng phantomSide).
//     Người vào bang sau bước 1 không có ô.
//   - battle -> result: finish từng cặp, ghi kết quả, điểm mùa, xếp thư thưởng (guildwar/rewards.ts), báo một câu vào chat bang.
//   - result -> rest: chỉ đổi giai đoạn. Mỗi lần đổi giai đoạn báo mọi GuildWarActor của tuần (setPhase).
//   - Trong giai đoạn đánh, mỗi ngày game một lần gọi tick của từng cặp (bang ảo đánh theo lịch).
// Thư gửi theo lô MAIL_BATCH ở alarm qua mail.ts sendSystemMail (core chống lặp theo mailId nên gửi lại an toàn).
// Bản dev (devPhase, route chỉ mở ở dev và staging): nhảy giai đoạn tuần hiện tại, chạy ngay mọi bước với ngân sách lớn.
// Gộp máy chủ, servers/ops/merge.ts: mergeStatus cho xem trước, mergeSeasonExport, mergeSeasonImport cộng điểm mùa
// của hub nguồn vào hub đích theo bang.
import { DurableObject } from 'cloudflare:workers';
import type { GuildWarRankRow } from '@nxt/core';
import { guildWarMultiWeek } from '@nxt/data';
import type { GuildWarPhase } from '@nxt/data';
import type { Env } from '../env';
import { sendSystemMail } from '../mail';
import type { SystemMail } from '../mail';
import { guildName, worldName } from '../names';
import { bindWorld } from '../servers/world-objects';
import { HubCore } from '../guildwar/hub-core';
import type { PairRow, WeekRow } from '../guildwar/hub-core';
import { weekMails } from '../guildwar/rewards';
import { gwDay, isPhase, nextDayAt, nextPhaseAt, naturalPhase, phaseIndex, warName } from '../guildwar/schedule';
import { phantomSide, snapshotGuild } from '../guildwar/snapshot';
import type { WarFinal, WarInit, WarSideInit } from '../guildwar/war-core';
import { isWiped, probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

export interface HubView {
  week: string;
  season: number;
  phase: GuildWarPhase;
  nextAt: number;
  registered: boolean;
  /** Cặp của bang (null là chưa ghép hay không có cặp). */
  warId: string | null;
  /** Đang ghép cặp (đã qua register mà chưa dựng xong). */
  matching: boolean;
  manual: boolean;
}

export type HubOp = { ok: true } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

/** Tình trạng tuần hiện tại cho xem trước gộp máy chủ. */
export interface HubMergeStatus {
  week: string;
  season: number;
  phase: GuildWarPhase;
  /** Số bang đã ghi danh tuần này. */
  registered: number;
  /** Số cặp đã ghép tuần này (thế hệ hiện tại). */
  pairs: number;
  /** Thư thưởng còn chờ gửi. */
  mails: number;
}

/** Một dòng điểm mùa (bảng gw_season). */
export interface HubSeasonRow {
  season: number;
  guild_id: string;
  name: string;
  badge: string;
  points: number;
  wins: number;
  losses: number;
}

interface Budget {
  guilds: number;
  wars: number;
}

const SMALL: Budget = { guilds: 8, wars: 40 };
const DEV: Budget = { guilds: 500, wars: 2000 };
const ALARM_SOON_MS = 1_000;
const MAIL_BATCH = 25;
const MAIL_RETRY_MS = 60_000;

export class GuildWarHub extends DurableObject<Env> {
  protected readonly core: HubCore;
  private chain: Promise<unknown> = Promise.resolve();
  /** Còn việc ghép, chốt chưa xong sau lần chạy gần nhất. */
  private pending = false;
  private alarmAt = 0;
  /** Cụm của hub. */
  protected worldId = '';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new HubCore(ctx.storage.sql);
    void ctx.blockConcurrencyWhile(async () => {
      this.worldId = await bindWorld(ctx, env, 'GUILD_WAR_HUB');
      // Hub đã xóa sạch (bia mộ) thì không đặt lại alarm.
      if (await isWiped(ctx.storage)) return;
      if ((await ctx.storage.getAlarm()) === null) await this.arm();
    });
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

  /** Gỡ nhân vật đã xóa (xóa mức nhân vật của máy chủ đã gộp) để không còn thư thưởng gửi tới họ. Trả số dòng đổi. */
  async opsForget(ids: string[]): Promise<number> {
    return this.core.forget(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
  }

  /** Id mọi cặp Bang chiến hub này từng ghép (bảng gw_pair), để xóa sạch cụm tìm đủ GuildWarActor `<cụm>/gw:<warId>`. */
  async opsWarIds(): Promise<string[]> {
    try {
      return this.ctx.storage.sql.exec<{ war_id: string }>('SELECT war_id FROM gw_pair').toArray().map(r => r.war_id);
    } catch {
      return [];
    }
  }

  // Gộp máy chủ (servers/ops/merge.ts)

  /** Tình trạng tuần hiện tại cho xem trước gộp (không đẩy giai đoạn, không ghi gì). */
  async mergeStatus(): Promise<HubMergeStatus> {
    const v = this.core.viewPhase(this.now());
    const sql = this.ctx.storage.sql;
    const one = (q: string, ...a: SqlStorageValue[]) => Number(sql.exec<{ n: number }>(q, ...a).toArray()[0]?.n ?? 0);
    return {
      week: v.week, season: v.season, phase: v.phase,
      registered: one('SELECT COUNT(*) AS n FROM gw_reg WHERE week = ?', v.week),
      pairs: one('SELECT COUNT(*) AS n FROM gw_pair WHERE week = ? AND gen = ?', v.week, v.row?.gen ?? 0),
      mails: this.core.mailCount()
    };
  }

  /** Điểm mùa Bang chiến mọi mùa (bảng gw_season) của hub nguồn. */
  async mergeSeasonExport(): Promise<HubSeasonRow[]> {
    return this.ctx.storage.sql.exec<HubSeasonRow & Record<string, SqlStorageValue>>(
      'SELECT season, guild_id, name, badge, points, wins, losses FROM gw_season ORDER BY season, guild_id'
    ).toArray().map(r => ({ season: r.season, guild_id: r.guild_id, name: r.name, badge: r.badge, points: r.points, wins: r.wins, losses: r.losses }));
  }

  /**
   * Cộng điểm mùa của hub nguồn vào hub này theo bang (cùng mùa, cùng bang thì cộng điểm, thắng, thua). renames: tên mới theo id
   * bang (bang đổi tên khi gộp). Ghi mốc merged:<mergeId> ở gw_kv cùng giao dịch nên gọi lại không cộng hai lần. Trả số dòng.
   */
  async mergeSeasonImport(mergeId: string, rows: HubSeasonRow[], renames: Record<string, string>): Promise<{ dup: boolean; rows: number }> {
    const sql = this.ctx.storage.sql;
    const mark = `merged:${mergeId}`;
    return this.ctx.storage.transactionSync(() => {
      if (sql.exec('SELECT 1 FROM gw_kv WHERE k = ?', mark).toArray().length) return { dup: true, rows: 0 };
      let n = 0;
      for (const r of Array.isArray(rows) ? rows : []) {
        if (!r || typeof r.guild_id !== 'string' || !Number.isFinite(r.season)) continue;
        const name = renames?.[r.guild_id] ?? r.name;
        sql.exec(`INSERT INTO gw_season (season, guild_id, name, badge, points, wins, losses) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (season, guild_id) DO UPDATE SET points = points + excluded.points, wins = wins + excluded.wins,
            losses = losses + excluded.losses, name = excluded.name`,
        r.season, r.guild_id, name, r.badge ?? '', Number(r.points) || 0, Number(r.wins) || 0, Number(r.losses) || 0);
        n++;
      }
      // Bang của hub này bị đổi tên khi gộp: sửa tên hiện ở bảng mùa.
      for (const [id, name] of Object.entries(renames ?? {})) sql.exec('UPDATE gw_season SET name = ? WHERE guild_id = ?', name, id);
      sql.exec('INSERT OR REPLACE INTO gw_kv (k, v) VALUES (?, ?)', mark, '1');
      return { dup: false, rows: n };
    });
  }

  /** Giờ; bản dev cộng DEV_NOW_OFFSET_MS như PlayerActor. Test ghi đè. */
  protected now(): number {
    const off = this.env.ENV_NAME === 'dev' ? Number(this.env.DEV_NOW_OFFSET_MS ?? 0) : 0;
    return Date.now() + (Number.isFinite(off) ? off : 0);
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private war(warId: string) {
    return this.env.GUILD_WAR.get(this.env.GUILD_WAR.idFromName(worldName(this.worldId, warName(warId))));
  }

  // RPC

  async view(guildId: string): Promise<HubView> {
    await this.serial(() => this.advance(SMALL));
    return this.viewOf(guildId);
  }

  private viewOf(guildId: string): HubView {
    const now = this.now();
    const v = this.core.viewPhase(now);
    const row = v.row;
    const pair = row && row.stage >= 2 ? this.core.pairOf(v.week, row.gen, guildId) : null;
    return {
      week: v.week, season: v.season, phase: v.phase, nextAt: nextPhaseAt(now),
      registered: !!guildId && this.core.registered(v.week, guildId),
      warId: pair && pair.inited ? pair.war_id : null,
      matching: !!row && phaseIndex(v.phase) >= 1 && row.stage < 3 && this.core.registered(v.week, guildId),
      manual: !!row?.manual
    };
  }

  /** Ghi danh bang guildId cho tuần hiện tại (route đã kiểm chức vụ, số người, mở tính năng). */
  async register(guildId: string, name: string, badge: string, byId: string): Promise<HubOp> {
    return this.serial(async () => {
      await this.advance(SMALL);
      const now = this.now();
      const v = this.core.viewPhase(now);
      if (v.phase !== 'register') return { ok: false, status: 409, error: 'Ngoài giờ ghi danh (thứ Hai)' };
      this.core.ensureWeek(v.week, v.season, now);
      if (!this.core.register(v.week, guildId, name, badge, byId, now)) return { ok: false, status: 409, error: 'Bang đã ghi danh tuần này' };
      return { ok: true };
    });
  }

  async ranking(season?: number): Promise<{ season: number; rows: GuildWarRankRow[] }> {
    const s = typeof season === 'number' && Number.isInteger(season) && season > 0 ? season : this.core.viewPhase(this.now()).season;
    return { season: s, rows: this.core.ranking(s) };
  }

  /** Cặp của tuần hiện tại (lịch người ảo). */
  async wars(): Promise<{ week: string; phase: GuildWarPhase; pairs: { warId: string; a: string; b: string; bVirtual: boolean }[] }> {
    await this.serial(() => this.advance(SMALL));
    const v = this.core.viewPhase(this.now());
    const pairs = v.row && v.row.stage >= 3 ? this.core.pairs(v.week, v.row.gen) : [];
    return { week: v.week, phase: v.phase, pairs: pairs.filter(p => p.inited).map(p => ({ warId: p.war_id, a: p.a_id, b: p.b_id, bVirtual: !!p.b_virtual })) };
  }

  /** Bản dev: nhảy giai đoạn tuần hiện tại (xem đầu file). */
  async devPhase(phase: GuildWarPhase): Promise<HubOp> {
    if (!isPhase(phase)) return { ok: false, status: 400, error: 'Giai đoạn không hợp lệ' };
    return this.serial(async () => {
      const now = this.now();
      const nat = naturalPhase(now);
      let row = this.core.ensureWeek(nat.week, nat.season, now);
      this.core.setManual(nat.week, true);
      const cur = phaseIndex(row.phase);
      const want = phaseIndex(phase);
      if (phase === 'register') {
        if (cur > 0 || row.stage > 0) {
          await this.notify(row, 'rest');
          this.core.rewind(nat.week, now);
        }
        return { ok: true };
      }
      if (phase === 'battle' && cur === 1) {
        const bump = this.core.bump(nat.week);
        row = this.core.week(nat.week)!;
        await this.notify(row, 'battle', bump);
        await this.dailyTick(row, true);
        return { ok: true };
      }
      if (want < cur) return { ok: false, status: 409, error: 'Tuần đã qua giai đoạn này; nhảy về register trước' };
      const done = await this.drive(nat.week, phase, { ...DEV });
      if (!done) return { ok: false, status: 409, error: 'Chưa xong việc ghép hay chốt, thử lại' };
      await this.pumpMail(DEV.wars);
      await this.arm();
      return { ok: true };
    });
  }

  /** Số liệu soát (test, admin). */
  async info(): Promise<{ week: WeekRow | null; regs: number; pairs: PairRow[]; mails: number }> {
    const v = this.core.viewPhase(this.now());
    return {
      week: v.row, regs: this.core.regs(v.week).length,
      pairs: v.row ? this.core.pairs(v.week, v.row.gen) : [], mails: this.core.mailCount()
    };
  }

  override async alarm(): Promise<void> {
    this.alarmAt = 0;
    await this.serial(async () => {
      await this.advance(SMALL);
      await this.pumpMail(MAIL_BATCH);
      await this.arm();
    });
  }

  // Vòng tuần

  /**
   * Đẩy tuần cũ và tuần hiện tại theo đồng hồ; hết ngân sách thì đặt alarm sớm. Ngân sách là bản chép của mỗi lần gọi (match trừ
   * dần vào đó; trừ thẳng vào hằng SMALL thì sau vài lần ghép isolate hết ngân sách, ghép mãi không xong).
   */
  private async advance(limit: Budget): Promise<void> {
    const budget: Budget = { ...limit };
    const now = this.now();
    const nat = naturalPhase(now);
    this.core.ensureWeek(nat.week, nat.season, now);
    let done = true;
    for (const w of this.core.staleWeeks(nat.week)) {
      if (!(await this.drive(w.week, 'rest', budget))) done = false;
    }
    const row = this.core.week(nat.week)!;
    if (!row.manual) {
      if (!(await this.drive(nat.week, nat.phase, budget))) done = false;
    } else if (row.stage === 1 || row.stage === 2) {
      if (!(await this.drive(nat.week, row.phase, budget))) done = false;
    }
    const cur = this.core.week(nat.week)!;
    if (cur.phase === 'battle') await this.dailyTick(cur, false);
    this.pending = !done;
    await this.arm();
  }

  /** Đưa tuần week tới giai đoạn target (chỉ tiến). true là xong. */
  private async drive(week: string, target: GuildWarPhase, budget: Budget): Promise<boolean> {
    for (;;) {
      const row = this.core.week(week);
      if (!row) return true;
      const cur = phaseIndex(row.phase);
      // Việc ghép còn dở (dev đã đặt battle trước khi dựng xong) thì làm tiếp dù giai đoạn đã tới.
      if (cur >= 1 && row.stage < 3 && this.core.regs(week).length) {
        if (!(await this.match(row, budget))) return false;
        continue;
      }
      if (cur >= phaseIndex(target)) return true;
      const now = this.now();
      if (row.phase === 'register') {
        this.core.setPhase(week, 'battle', now);
        const r2 = this.core.week(week)!;
        if (!this.core.regs(week).length) this.core.setStage(week, 3);
        else if (!(await this.match(r2, budget))) return false;
        await this.notify(this.core.week(week)!, 'battle');
        continue;
      }
      if (row.phase === 'battle') {
        if (!(await this.settle(row, budget))) return false;
        this.core.setPhase(week, 'result', now);
        await this.notify(this.core.week(week)!, 'result');
        continue;
      }
      if (row.phase === 'result') {
        this.core.setPhase(week, 'rest', now);
        await this.notify(this.core.week(week)!, 'rest');
        continue;
      }
      return true;
    }
  }

  /** Ghép cặp ba bước (xem đầu file). */
  private async match(row: WeekRow, budget: Budget): Promise<boolean> {
    const { week, gen } = row;
    if (row.stage < 1) this.core.setStage(week, 1);
    if (row.stage <= 1) {
      for (;;) {
        if (budget.guilds <= 0) return false;
        const todo = this.core.unsnapped(week, gen, Math.min(budget.guilds, 8));
        if (!todo.length) break;
        const snaps = await Promise.all(todo.map(r => snapshotGuild(this.env, r.guild_id, this.worldId, guildWarMultiWeek(week)).catch(e => {
          console.error(`guildwar: chụp bang ${r.guild_id} lỗi`, e);
          return undefined;
        })));
        budget.guilds -= todo.length;
        // Đọc lại thế hệ: dev có thể đã quay tuần trong lúc await (serial nên không, nhưng giữ cho chắc).
        if (this.core.week(week)?.gen !== gen) return true;
        todo.forEach((r, i) => {
          const s = snaps[i];
          if (s === undefined) return; // lỗi mạng: lần sau chụp lại
          this.core.putSnap(week, gen, s ?? { guildId: r.guild_id, name: r.name, badge: r.badge, power: 0, cells: [] });
        });
        if (snaps.some(s => s === undefined)) return false;
      }
      this.core.makePairs(week, gen);
      this.core.setStage(week, 2);
    }
    const w = this.core.week(week)!;
    for (const p of this.core.pairs(week, gen)) {
      if (p.inited) continue;
      if (budget.wars <= 0) return false;
      budget.wars--;
      const a = this.core.snapGuild(week, gen, p.a_id);
      if (!a) continue;
      const sideA: WarSideInit = { guildId: a.guildId, name: a.name, badge: a.badge, power: a.power, cells: a.cells };
      let sideB: WarSideInit;
      if (p.b_virtual) sideB = phantomSide(p.war_id, a);
      else {
        const b = this.core.snapGuild(week, gen, p.b_id);
        if (!b) continue;
        sideB = { guildId: b.guildId, name: b.name, badge: b.badge, power: b.power, cells: b.cells };
      }
      const init: WarInit = { warId: p.war_id, week, season: w.season, phase: 'battle', bump: w.bump, a: sideA, b: sideB };
      await this.war(p.war_id).init(init);
      this.core.markInited(p.war_id, p.b_virtual ? sideB.name : undefined);
    }
    this.core.setStage(week, 3);
    return true;
  }

  /** Chốt mọi cặp của tuần: kết quả, điểm mùa, thư, câu chat bang. */
  private async settle(row: WeekRow, budget: Budget): Promise<boolean> {
    const { week, gen } = row;
    if (row.settled === 2) return true;
    this.core.setSettled(week, 1);
    for (const p of this.core.pairs(week, gen)) {
      if (p.settled || !p.inited) continue;
      if (budget.wars <= 0) return false;
      budget.wars--;
      const f = await this.war(p.war_id).finish();
      if (!f) continue;
      const real = p.b_virtual ? (['a'] as const) : (['a', 'b'] as const);
      const mails = weekMails(week, f, { a: p.a_name, b: p.b_name }, real, undefined, gen);
      if (this.core.settlePair(p, row.season, f, mails, this.now())) await this.announce(p, f);
    }
    this.core.setSettled(week, 2);
    return true;
  }

  private async announce(p: PairRow, f: WarFinal): Promise<void> {
    const line = (us: 'a' | 'b') => {
      const them = us === 'a' ? 'b' : 'a';
      const name = them === 'a' ? p.a_name : p.b_name;
      const verdict = f.winner === us ? 'thắng' : f.winner === '' ? 'hòa' : 'thua';
      return `Bang chiến tuần này: bang ta ${verdict} ${name} ${f[us].stars} sao so với ${f[them].stars} sao. Thưởng tuần đã gửi qua thư.`;
    };
    const sides: ('a' | 'b')[] = p.b_virtual ? ['a'] : ['a', 'b'];
    for (const s of sides) {
      const id = s === 'a' ? p.a_id : p.b_id;
      try {
        await this.env.GUILD.get(this.env.GUILD.idFromName(guildName(id))).postSystem(line(s));
      } catch (e) {
        console.warn(`guildwar: báo chat bang ${id} lỗi`, e);
      }
    }
  }

  /** Báo mọi cặp đã dựng của tuần đổi giai đoạn. */
  private async notify(row: WeekRow, phase: GuildWarPhase, bump = row.bump): Promise<void> {
    for (const p of this.core.pairs(row.week, row.gen)) {
      if (!p.inited) continue;
      try {
        await this.war(p.war_id).setPhase(phase, bump);
      } catch (e) {
        console.error(`guildwar: báo giai đoạn cho ${p.war_id} lỗi`, e);
      }
    }
  }

  /** Mỗi ngày tính lượt một lần (hay ngay khi force): bang ảo đánh theo lịch. */
  private async dailyTick(row: WeekRow, force: boolean): Promise<void> {
    const key = `${gwDay(this.now())}#${row.bump}#${row.gen}`;
    if (!force && this.core.kvGet('tick') === key) return;
    this.core.kvSet('tick', key);
    for (const p of this.core.pairs(row.week, row.gen)) {
      if (!p.inited || !p.b_virtual) continue;
      try {
        await this.war(p.war_id).tick();
      } catch (e) {
        console.warn(`guildwar: nhịp ngày ${p.war_id} lỗi`, e);
      }
    }
  }

  private async pumpMail(limit: number): Promise<number> {
    const now = this.now();
    const due = this.core.mailDue(now, limit);
    let sent = 0;
    await Promise.all(due.map(async r => {
      const res = await sendSystemMail(this.env, r.player_id, JSON.parse(r.mail) as SystemMail);
      if (res === 'sent' || res === 'dup') {
        this.core.mailDone(r.player_id, r.mail_id);
        sent++;
      } else {
        console.warn(`guildwar: thư ${r.mail_id} cho ${r.player_id} lỗi: ${res.error}`);
        this.core.mailRetry(r.player_id, r.mail_id, r.tries, now + MAIL_RETRY_MS * 2 ** r.tries);
      }
    }));
    return sent;
  }

  /** Alarm kế: việc dở, thư chờ, đổi ngày, đổi giai đoạn. */
  private async arm(): Promise<void> {
    const now = this.now();
    const offset = now - Date.now();
    let at = Math.min(nextPhaseAt(now), nextDayAt(now));
    const mail = this.core.nextMailAt();
    if (mail !== null) at = Math.min(at, Math.max(mail, now + ALARM_SOON_MS));
    if (this.pending) at = Math.min(at, now + ALARM_SOON_MS);
    // Alarm chạy theo giờ thật; giờ dev dời thì trừ phần dời.
    const real = Math.max(Date.now() + 100, at - offset);
    if (this.alarmAt && Math.abs(this.alarmAt - real) < 500 && this.alarmAt > Date.now()) return;
    await this.ctx.storage.setAlarm(real);
    this.alarmAt = real;
  }
}

