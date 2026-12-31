// Durable Object Giải Đỉnh Cao. Một instance mỗi tuần của mỗi cụm:
// env.SUMMIT.idFromName(worldName(cụm, actorName(tuần))), Alpha giữ `summit:<tuần>`; cụm lưu storage cho alarm, tuần
// là ngày thứ Hai (summit/schedule.ts). Luật và bảng SQLite ở summit/core.ts; lớp này lo việc cần await và alarm.
// Vòng tuần (advance, chạy nối tiếp qua this.serial, ở alarm và route dev):
//   - Tới giờ chốt (đầu ngày game thứ lock) mà chưa chốt: chọn người từ ArenaLadder (summit/entrants.ts), chụp đội phòng thủ, chia
//     bảng, dựng trận vòng bảng. Tuần đã hết mà chưa chốt thì bỏ (không chốt bù). Đọc ladder lỗi thì thử lại sau LOCK_RETRY_MS.
//   - Trận tới giờ thì chạy sim trên server (summit/plan.ts playMatch, seed tất định), ghi kết quả, đầu vào trận để xem lại, chốt
//     dự đoán của trận (xếp thư cho người đoán đúng, mailId `summit:p:<id trận>`). Vòng xong thì dựng vòng kế. Mỗi lần chạy tối
//     đa SMALL.matches trận, còn thì alarm chạy tiếp sau ALARM_SOON_MS.
//   - Có nhà vô địch: xếp thư thưởng vòng xa nhất cho người thật (mailId `summit:<tuần>`, thế hệ > 0 thì `~<gen>`), tin Hệ Thống
//     summit_champion ở chat Thế Giới (objects/hooks/chat.ts postSystemEvent), đánh thức instance tuần sau (đặt alarm chốt).
//   - Thư gửi theo lô MAIL_BATCH qua mail.ts sendSystemMail (core chống lặp theo mailId nên gửi lại an toàn).
// Đọc (view, bracket, replay, predictions) không chạy trận; giờ trận đã qua mà alarm chưa kịp chạy thì trận vẫn đóng dự đoán theo giờ.
// Bản dev (devPhase, route chỉ mở ở dev và staging): idle quay tuần về trước chốt (thế hệ mới), locked chốt ngay, groups chạy hết vòng
// bảng, knockout chạy tới hết tứ kết, final (hay done) chạy bán kết và chung kết; bước trước chưa chạy thì chạy luôn.
import { DurableObject } from 'cloudflare:workers';
import { defaultContent } from '@nxt/core';
import type { SummitBracket, SummitMatch, SummitMatchReplay, SummitPhase, SummitPrediction } from '@nxt/core';
import { summitAt, summitData } from '@nxt/data';
import type { SummitStage } from '@nxt/data';
import type { Env } from '../env';
import { sendSystemMail } from '../mail';
import type { SystemMail } from '../mail';
import { SummitCore, toMatch } from '../summit/core';
import type { PredictCheck, PredictOp } from '../summit/core';
import { pickEntrants } from '../summit/entrants';
import { playMatch } from '../summit/plan';
import { actorName, addDays, isPhase, phaseIndex } from '../summit/schedule';
import { worldName } from '../names';
import { bindWorld } from '../servers/world-objects';
import { postSystemEvent } from './hooks/chat';
import { probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';

export interface SummitView {
  week: string;
  phase: SummitPhase;
  nextAt: number;
  entrant: boolean;
  reached?: SummitStage;
  champion?: { name: string; playerId?: string; avatar?: string; power: number };
}

export interface SummitInfo {
  week: string;
  gen: number;
  phase: SummitPhase;
  entrants: number;
  bots: number;
  matches: number;
  played: number;
  predictions: number;
  mails: number;
  champion: number | null;
  announced: boolean;
}

export type SummitOp = { ok: true } | { ok: false; status: 400 | 409 | 503; error: string };

interface Budget { matches: number }

const SMALL: Budget = { matches: 16 };
const DEV: Budget = { matches: 1000 };
const ALARM_SOON_MS = 1_000;
const LOCK_RETRY_MS = 30_000;
const MAIL_BATCH = 25;
const MAIL_RETRY_MS = 60_000;
const MAIL_MAX_TRIES = 12;
const ANNOUNCE_MAX_TRIES = 5;

/** Vòng mỗi bước dev chạy tới (gồm các vòng trước). */
const DEV_ROUNDS: Record<'groups' | 'knockout' | 'final', readonly SummitStage[]> = {
  groups: ['group'],
  knockout: ['group', 'top32', 'top16', 'quarter'],
  final: ['group', 'top32', 'top16', 'quarter', 'semi', 'final']
};

export class SummitActor extends DurableObject<Env> {
  protected readonly core: SummitCore;
  private chain: Promise<unknown> = Promise.resolve();
  /** Còn việc (trận tới giờ, chốt lỗi, báo chat) sau lần chạy gần nhất: hẹn alarm sớm. */
  private pendingAt = 0;
  private alarmAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new SummitCore(ctx.storage.sql);
    void ctx.blockConcurrencyWhile(async () => { this.worldId = await bindWorld(ctx, env, 'SUMMIT'); });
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

  /** Cụm của giải (Alpha là ''). */
  protected worldId = '';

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

  // RPC

  /** Gắn tuần và đặt alarm (route trạng thái của tuần hiện tại, tuần trước đánh thức tuần sau). */
  async touch(week: string): Promise<SummitPhase> {
    this.core.bind(week);
    await this.arm();
    return this.phaseAt(this.now());
  }

  async view(week: string, playerId: string): Promise<SummitView> {
    this.core.use(week);
    const now = this.now();
    const seed = this.core.seedOf(playerId);
    const out: SummitView = { week, phase: this.phaseAt(now), nextAt: this.nextAt(now), entrant: seed !== null };
    if (seed !== null) {
      const r = this.core.reached(seed);
      if (r) out.reached = r;
    }
    const champ = this.championInfo();
    if (champ) out.champion = champ;
    return out;
  }

  /** Nhà vô địch của tuần (null là chưa có). */
  async champion(week: string): Promise<SummitView['champion'] | null> {
    this.core.use(week);
    return this.championInfo() ?? null;
  }

  async bracket(week: string): Promise<SummitBracket> {
    this.core.use(week);
    return this.core.bracket();
  }

  async replay(week: string, matchId: string): Promise<SummitMatchReplay | null> {
    this.core.use(week);
    return this.core.replay(matchId);
  }

  async predictions(week: string, playerId: string): Promise<SummitPrediction[]> {
    this.core.use(week);
    return this.core.predictions(playerId);
  }

  /** Hook prepare của summit_predict: trận khớp, còn nhận, đã đặt chưa (null là không có trận). */
  async checkPredict(week: string, playerId: string, matchId: string): Promise<PredictCheck | null> {
    this.core.use(week);
    return this.core.checkPredict(playerId, matchId, this.now());
  }

  /** Hook publish: ghi dự đoán core đã nhận (at là giờ lúc prepare). */
  async predict(week: string, p: { playerId: string; matchId: string; pick: number; amount: number; at: number }): Promise<PredictOp> {
    return this.serial(async () => {
      this.core.bind(week);
      const res = this.core.predict(p.playerId, p.matchId, p.pick, p.amount, Number(p.at), this.now());
      if (res.ok && res.prediction.correct !== null) await this.pumpMail(MAIL_BATCH);
      await this.arm();
      return res;
    });
  }

  /** Trận còn nhận dự đoán (lịch người ảo). */
  async openMatches(week: string): Promise<SummitMatch[]> {
    this.core.use(week);
    return this.core.openMatches(this.now()).map(toMatch);
  }

  /** Bản dev: nhảy giai đoạn (xem đầu file). */
  async devPhase(week: string, phase: SummitPhase): Promise<SummitOp> {
    if (!isPhase(phase)) return { ok: false, status: 400, error: 'Giai đoạn không hợp lệ' };
    return this.serial(async () => {
      this.core.bind(week);
      if (phase === 'idle') {
        this.core.reset();
        this.pendingAt = 0;
        await this.arm();
        return { ok: true };
      }
      const cur = phaseIndex(this.core.progress());
      const want = phaseIndex(phase === 'done' ? 'final' : phase);
      if (cur > want && !(phase === 'final' && cur === phaseIndex('done'))) {
        return { ok: false, status: 409, error: 'Tuần đã qua giai đoạn này; nhảy về idle trước' };
      }
      if (!this.core.locked && !(await this.lockNow(true))) return { ok: false, status: 503, error: 'Chưa đọc được bậc thang Đấu trường, thử lại' };
      if (phase !== 'locked') {
        const key = phase === 'done' ? 'final' : phase;
        await this.run({ ...DEV }, new Set(DEV_ROUNDS[key as keyof typeof DEV_ROUNDS]));
      }
      await this.afterRun();
      await this.pumpMail(DEV.matches);
      await this.arm();
      return { ok: true };
    });
  }

  async info(week: string): Promise<SummitInfo> {
    this.core.use(week);
    const ms = this.core.matches();
    const es = this.core.entrants();
    return {
      week, gen: this.core.gen, phase: this.phaseAt(this.now()), entrants: es.length, bots: es.filter(e => e.bot).length, matches: ms.length,
      played: ms.filter(m => m.winner !== null).length, predictions: this.core.predCount(), mails: this.core.mailCount(),
      champion: this.core.champion, announced: this.core.meta('announced') === '1'
    };
  }

  override async alarm(): Promise<void> {
    this.alarmAt = 0;
    if (!this.core.bound) return;
    await this.serial(async () => {
      await this.advance(SMALL);
      await this.pumpMail(MAIL_BATCH);
      await this.arm();
    });
  }

  // Vòng tuần

  private championInfo(): SummitView['champion'] | undefined {
    const c = this.core.champion;
    if (c === null) return undefined;
    const e = this.core.entrant(c);
    if (!e) return undefined;
    return { name: e.name, power: e.power, ...(e.playerId ? { playerId: e.playerId } : {}), ...(e.avatar ? { avatar: e.avatar } : {}) };
  }

  /**
   * Giai đoạn hiện ra: chưa chốt là idle; đã chốt thì giai đoạn xa hơn giữa đồng hồ (summitAt của data) và tiến độ trận đã đánh
   * (bản dev nhảy trước giờ); đồng hồ đã qua giờ chung kết mà chưa có nhà vô địch (alarm chưa kịp chạy) thì final.
   */
  private phaseAt(now: number): SummitPhase {
    const prog = this.core.progress();
    if (!this.core.locked || prog === 'done') return prog;
    const at = summitAt(now);
    let clock: SummitPhase = at.week === this.core.week ? at.phase : now >= this.core.schedule().endAt ? 'done' : 'idle';
    if (clock === 'done') clock = 'final';
    return phaseIndex(clock) > phaseIndex(prog) ? clock : prog;
  }

  /**
   * Mốc đồng hồ đếm ngược: giai đoạn kế theo lịch của data; tuần đã qua thì mốc kế của tuần sau. Bản dev đã chạy trước lịch (tiến
   * độ vượt đồng hồ) thì giờ trận kế chưa đánh, giải xong thì hết tuần.
   */
  private nextAt(now: number): number {
    const sc = this.core.schedule();
    const at = summitAt(now);
    if (at.week !== this.core.week) return now < sc.startAt ? sc.startAt : summitAt(sc.endAt).nextAt;
    const prog = this.core.progress();
    if (this.core.locked && phaseIndex(prog) > phaseIndex(at.phase)) return prog === 'done' ? sc.endAt : (this.core.nextMatchAt() ?? sc.endAt);
    return at.nextAt;
  }

  /** Chốt theo giờ, chạy trận tới giờ, việc sau khi có nhà vô địch. */
  private async advance(budget: Budget): Promise<void> {
    const now = this.now();
    const t = this.core.schedule();
    this.pendingAt = 0;
    if (!this.core.locked) {
      if (now < t.lockAt || now >= t.endAt) return;
      if (!(await this.lockNow(false))) return;
    }
    await this.run(budget);
    await this.afterRun();
  }

  /** Chốt người (force: bản dev, không xét giờ). false là đọc ladder lỗi hay thiếu người. */
  private async lockNow(force: boolean): Promise<boolean> {
    if (this.core.locked) return true;
    const size = summitData.size;
    try {
      const es = await pickEntrants(this.env, this.worldId, size);
      if (es.length < size) throw new Error(`chỉ có ${es.length} trên ${size} người có đội`);
      this.core.lock(es, this.makeSalt(), this.now());
      console.log(`summit: chốt tuần ${this.core.week} thế hệ ${this.core.gen}: ${es.filter(e => !e.bot).length} người, ${es.filter(e => e.bot).length} bot${force ? ' (dev)' : ''}`);
      return true;
    } catch (e) {
      console.error(`summit: chốt tuần ${this.core.week} lỗi, thử lại sau: ${e instanceof Error ? e.message : String(e)}`);
      this.pendingAt = this.now() + LOCK_RETRY_MS;
      return false;
    }
  }

  /** Bí mật seed trận của tuần (summitSeed của data). Test ghi đè để chạy lại tất định. */
  protected makeSalt(): string {
    const b = new Uint8Array(12);
    crypto.getRandomValues(b);
    return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  }

  /** Chạy trận tới giờ (rounds: bản dev chạy mọi trận các vòng này bất kể giờ), dựng vòng kế khi vòng trước xong. */
  private async run(budget: Budget, rounds?: ReadonlySet<SummitStage>): Promise<void> {
    const sim = defaultContent().sim;
    const week = this.core.week;
    const salt = this.core.salt;
    for (;;) {
      const now = this.now();
      if (budget.matches <= 0) {
        if (this.core.due(now, 1, rounds).length) this.pendingAt = now + ALARM_SOON_MS;
        return;
      }
      const due = this.core.due(now, budget.matches, rounds);
      if (!due.length) {
        if (this.core.buildNext()) continue;
        return;
      }
      for (const m of due) {
        const a = this.core.entrant(m.a);
        const b = this.core.entrant(m.b);
        if (!a || !b) {
          console.error(`summit: trận ${m.id} thiếu người (${m.a}, ${m.b})`);
          continue;
        }
        const teams = new Map([[a.seed, a.team], [b.seed, b.team]]);
        // Linh Thú đã chụp của entrant (playMatch kiểm lại bằng cleanPetInput; entrant cũ thiếu pet thì như trước).
        const pets = new Map([[a.seed, a.pet], [b.seed, b.pet]]);
        const res = playMatch(sim, week, salt, m, seed => teams.get(seed) ?? [], seed => pets.get(seed));
        this.core.record(m, res, this.now());
        budget.matches--;
      }
      this.core.buildNext();
    }
  }

  /** Có nhà vô địch: thư thưởng vòng, tin Hệ Thống, đánh thức tuần sau. */
  private async afterRun(): Promise<void> {
    if (this.core.champion === null) return;
    const now = this.now();
    const n = this.core.settle(now);
    if (n) console.log(`summit: tuần ${this.core.week} xếp ${n} thư thưởng vòng`);
    if (this.core.meta('announced') !== '1') {
      const e = this.core.entrant(this.core.champion);
      const tries = Number(this.core.meta('announce_tries') ?? 0);
      if (e && tries < ANNOUNCE_MAX_TRIES) {
        try {
          await postSystemEvent(this.env, { kind: 'summit_champion', playerId: e.playerId ?? '', name: e.name }, this.worldId);
          this.core.setMeta('announced', 1);
        } catch (err) {
          this.core.setMeta('announce_tries', tries + 1);
          this.pendingAt = now + MAIL_RETRY_MS;
          console.warn(`summit: tin Hệ Thống nhà vô địch lỗi`, err);
        }
      } else this.core.setMeta('announced', 1);
    }
    if (this.core.meta('chained') !== '1') {
      const next = addDays(this.core.week, 7);
      try {
        const ns = (this.env as { SUMMIT?: Env['SUMMIT'] }).SUMMIT;
        if (ns) await ns.get(ns.idFromName(worldName(this.worldId, actorName(next)))).touch(next);
        this.core.setMeta('chained', 1);
      } catch (err) {
        console.warn(`summit: đánh thức tuần ${next} lỗi`, err);
      }
    }
  }

  private async pumpMail(limit: number): Promise<number> {
    const now = this.now();
    let sent = 0;
    for (;;) {
      const due = this.core.mailDue(now, Math.min(limit - sent, MAIL_BATCH));
      if (!due.length) break;
      let progressed = false;
      await Promise.all(due.map(async r => {
        const res = await sendSystemMail(this.env, r.player_id, JSON.parse(r.mail) as SystemMail);
        if (res === 'sent' || res === 'dup') {
          this.core.mailDone(r.player_id, r.mail_id);
          sent++;
          progressed = true;
        } else {
          console.warn(`summit: thư ${r.mail_id} cho ${r.player_id} lỗi: ${res.error}`);
          this.core.mailRetry(r, now + MAIL_RETRY_MS * 2 ** r.tries, MAIL_MAX_TRIES);
        }
      }));
      if (!progressed || sent >= limit) break;
    }
    return sent;
  }

  /** Alarm kế: giờ chốt, trận kế, thư chờ, việc dở. Không còn gì thì xóa alarm. */
  private async arm(): Promise<void> {
    if (!this.core.bound) return;
    const now = this.now();
    const offset = now - Date.now();
    const t = this.core.schedule();
    const cands: number[] = [];
    if (!this.core.locked && now < t.endAt) cands.push(Math.max(t.lockAt, now + ALARM_SOON_MS));
    const m = this.core.nextMatchAt();
    if (this.core.locked && m !== null) cands.push(Math.max(m, now + ALARM_SOON_MS));
    const mail = this.core.nextMailAt();
    if (mail !== null) cands.push(Math.max(mail, now + ALARM_SOON_MS));
    if (this.pendingAt) cands.push(Math.max(this.pendingAt, now + ALARM_SOON_MS));
    if (this.core.champion !== null && (this.core.meta('announced') !== '1' || this.core.meta('settled') !== '1')) cands.push(now + ALARM_SOON_MS);
    if (!cands.length) {
      if (this.alarmAt) await this.ctx.storage.deleteAlarm();
      this.alarmAt = 0;
      return;
    }
    // Alarm chạy theo giờ thật; giờ dev dời thì trừ phần dời.
    const real = Math.max(Date.now() + 100, Math.min(...cands) - offset);
    if (this.alarmAt && Math.abs(this.alarmAt - real) < 500 && this.alarmAt > Date.now()) return;
    await this.ctx.storage.setAlarm(real);
    this.alarmAt = real;
  }
}
