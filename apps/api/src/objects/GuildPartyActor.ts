// Durable Object phòng Liên Hoan Bang, một instance mỗi bang, tên `gp:<guildId>` (names.ts guildPartyName).
// Luật ở @nxt/core party/room.ts; lớp này giữ kết nối, giờ, câu đố kèm đáp án và hàng chờ thư thưởng.
//   - WebSocket ngủ đông như guild-chat.ts, header X-Party-Player, X-Party-Guild do routes/guild-party.ts gắn sau khi kiểm vé.
//   - Không ai kết nối thì phòng không đặt alarm. Có người chờ thì alarm theo giờ mở cửa và theo giai đoạn.
//   - Chia thưởng: kết quả và thư ghi cùng một transaction, mailId `party:<tuần>` cho cả người dự lẫn người vắng. Core bỏ thư trùng
//     mailId nên gửi lại, phòng khởi động lại hay đổi bang trong tuần đều chỉ nhận một lần.
import { DurableObject } from 'cloudflare:workers';
import { advanceParty, answerParty, idlePartyView, isVirtualId, openParty, partyGift, partyNextAt, partyOver, partyView, removeGuest, seatGuest } from '@nxt/core';
import type { PartyRun, PartyServerMsg } from '@nxt/core';
import { guildPartyData, guildPartyText, partyTimes } from '@nxt/data';
import { pickQuiz } from '@nxt/data/party-quiz';
import type { Env } from '../env';
import { guildName } from '../names';
import type { PartyRosterEntry } from './GuildActor';
import { probeObject, wipeObject } from './ops/do-ops';
import type { ObjectProbe } from './ops/do-ops';
import { sendSystemMail } from './worldboss-mail';
import type { SystemMailCmd } from './worldboss-mail';

export const CLOSE_EVICTED = 4001;
const MAX_SOCKETS_PER_PLAYER = 3;
const MAX_FRAME = 512;
const SEEN_KEEP = 80;
const MAIL_BATCH = 40;
const MAIL_DROP_MS = 3 * 86_400_000;
const DEV_SHOW_MS = 10 * 60_000;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS party_run (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS party_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS party_seen (seq INTEGER PRIMARY KEY AUTOINCREMENT, qid TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS party_mail (player_id TEXT NOT NULL, mail_id TEXT NOT NULL, cmd TEXT NOT NULL, at INTEGER NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL, PRIMARY KEY (player_id, mail_id))`
];

export interface PartyDevOpts {
  /** Chạy nhanh gấp chừng này lần (1 đến 100). */
  speed?: number;
  /** Số người tối thiểu. */
  min?: number;
  /** Dùng mailId của tuần thật (thử chống nhận hai lần). */
  once?: boolean;
  /** Ghế người ảo thử thêm cho đủ bàn (không nhận thư). */
  extras?: number;
}

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

function parseFrame(raw: string | ArrayBuffer): { t?: unknown; n?: unknown; pick?: unknown } {
  try {
    const v = typeof raw === 'string' && raw.length <= MAX_FRAME ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export class GuildPartyActor extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private run: PartyRun | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.setup();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // Kết nối

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Cần WebSocket', { status: 426 });
    const id = req.headers.get('X-Party-Player') ?? '';
    const guildId = req.headers.get('X-Party-Guild') ?? '';
    if (!id || !guildId) return new Response('Thiếu người chơi', { status: 400 });
    return this.serial(async () => {
      const roster = await this.guild(guildId).partyRoster();
      const me = roster.members.find(m => m.playerId === id);
      if (!me) return new Response('Bạn không còn ở bang này', { status: 403 });
      this.setKv('guild', guildId);

      const mine = this.ctx.getWebSockets(id);
      for (const ws of mine.slice(0, Math.max(0, mine.length - MAX_SOCKETS_PER_PLAYER + 1))) this.close(ws, 1000, 'Mở ở nơi khác');
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1], [id]);
      pair[1].serializeAttachment(id);

      const now = this.now();
      this.openIfDue(now);
      const run = this.run;
      if (run && this.showing(now) && !partyOver(run)) {
        const first = !run.host;
        seatGuest(run, id, me.name, me.avatar);
        if (first) {
          run.host = roster.leader || me.name;
          this.seatVirtual(run, roster.members, now);
          this.post(fill(this.chatText('open'), { name: me.name }));
        }
      }
      const moved = await this.step(now);
      if (!moved) this.greet(pair[1], id, now);
      return new Response(null, { status: 101, webSocket: pair[0] });
    });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const id = this.idOf(ws);
    if (!id) { this.close(ws, 1011, 'Mất thông tin phiên'); return; }
    const m = parseFrame(raw);
    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); return; }
    if (m.t !== 'answer' || typeof m.n !== 'number' || typeof m.pick !== 'number') {
      this.send(ws, { t: 'error', error: 'Khung không hợp lệ' });
      return;
    }
    // Giờ nhận tính trước khi xếp hàng, để việc khác đang chạy không làm người chơi trễ giờ.
    const now = this.now();
    const { n, pick } = m as { n: number; pick: number };
    await this.serial(async () => {
      const run = this.run;
      const res = run ? answerParty(run, id, n, pick, now) : 'closed';
      if (res !== 'ok') {
        const ui = guildPartyText.ui;
        this.send(ws, { t: 'error', error: (res === 'done' ? ui['err_done'] : res === 'out' ? ui['err_out'] : ui['err_closed']) ?? '' });
        return;
      }
      this.save();
      this.send(ws, { t: 'ack', n, pick });
      this.count(now);
    });
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    this.close(ws, code === 1005 || code === 1006 ? 1000 : code, 'Đóng');
    await this.serial(async () => {
      const now = this.now();
      if (this.run?.phase === 'lobby') this.pushAll(now);
      else this.count(now);
    });
  }

  override async alarm(): Promise<void> {
    await this.serial(async () => {
      await this.step(this.now());
      await this.flushMail();
      await this.arm();
    });
  }

  // RPC

  /** Mở một buổi thử ngay (routes/guild-party.ts chỉ cho dev, staging). */
  async devStart(o: PartyDevOpts = {}): Promise<{ id: string }> {
    return this.serial(async () => {
      const now = this.now();
      const speed = Math.min(100, Math.max(1, Number(o.speed) || 1));
      const id = o.once ? partyTimes(now).week : `dev:${crypto.randomUUID().slice(0, 8)}`;
      const wait = Math.round(12_000 / speed);
      this.open(id, { startAt: now + wait, lastStart: now + wait + 9 * 60_000, endAt: now + 9 * 60_000 + DEV_SHOW_MS }, now, {
        dev: true, speed, min: Math.min(30, Math.max(1, Number(o.min) || guildPartyData.minPlayers))
      });
      const run = this.run!;
      const guildId = this.kv('guild');
      if (guildId && this.online().size) {
        const roster = await this.guild(guildId).partyRoster();
        run.host = roster.leader;
        for (const m of roster.members) if (this.online().has(m.playerId)) seatGuest(run, m.playerId, m.name, m.avatar);
        this.seatVirtual(run, roster.members, now);
      }
      for (let i = 0; i < Math.min(12, Number(o.extras) || 0); i++) seatGuest(run, `extra:${i}`, `Khách thử ${i + 1}`, '', now + i * Math.round(1000 / speed));
      this.save();
      await this.step(now, true);
      return { id };
    });
  }

  /** Người rời hoặc bị đuổi khỏi bang (GuildActor gọi): đóng kết nối, bỏ khỏi bàn. Thư đã chốt vẫn gửi. */
  async evict(playerId: string): Promise<void> {
    await this.serial(async () => {
      for (const ws of this.ctx.getWebSockets(playerId)) {
        this.send(ws, { t: 'error', error: guildPartyText.ui['err_out'] ?? '' });
        this.close(ws, CLOSE_EVICTED, 'Rời bang');
      }
      if (this.run && removeGuest(this.run, playerId)) {
        this.save();
        this.pushAll(this.now());
      }
    });
  }

  /** Bang giải tán: bỏ buổi tiệc, gửi nốt thư đã chốt rồi xóa sạch. */
  async disband(): Promise<void> {
    await this.serial(async () => {
      for (const ws of this.ctx.getWebSockets()) this.close(ws, CLOSE_EVICTED, 'Bang giải tán');
      this.run = null;
      this.sql.exec('DELETE FROM party_run');
      this.sql.exec('DELETE FROM party_seen');
      this.setKv('closing', '1');
      await this.flushMail();
      await this.arm();
    });
  }

  /** Người chơi bị xóa: như evict, thêm bỏ thư đang chờ để không dựng lại dữ liệu của họ. */
  async opsForget(ids: string[]): Promise<number> {
    for (const id of ids) await this.evict(id);
    return this.serial(async () => ids.reduce((n, id) => n + this.sql.exec('DELETE FROM party_mail WHERE player_id = ?', id).rowsWritten, 0));
  }

  async opsWipe(): Promise<void> {
    await this.serial(() => this.wipe());
  }

  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  // Nội bộ

  protected now(): number {
    const off = this.env.ENV_NAME === 'dev' ? Number(this.env.DEV_NOW_OFFSET_MS ?? 0) : 0;
    return Date.now() + (Number.isFinite(off) ? off : 0);
  }

  private setup(): void {
    for (const s of SCHEMA) this.sql.exec(s);
    const row = this.sql.exec<{ json: string }>('SELECT json FROM party_run WHERE id = 1').toArray()[0];
    this.run = row ? (JSON.parse(row.json) as PartyRun) : null;
  }

  private async wipe(): Promise<void> {
    await wipeObject(this.ctx);
    this.setup();
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(fn, fn);
    this.chain = p.catch(() => undefined);
    return p;
  }

  private guild(guildId: string) {
    return this.env.GUILD.get(this.env.GUILD.idFromName(guildName(guildId)));
  }

  private kv(k: string): string {
    return this.sql.exec<{ v: string }>('SELECT v FROM party_kv WHERE k = ?', k).toArray()[0]?.v ?? '';
  }

  private setKv(k: string, v: string): void {
    this.sql.exec('INSERT INTO party_kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, v);
  }

  private save(): void {
    if (this.run) this.sql.exec('INSERT INTO party_run (id, json) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json', JSON.stringify(this.run));
  }

  private showing(now: number): boolean {
    return !!this.run && (!partyOver(this.run) || now < this.run.until);
  }

  private openIfDue(now: number): void {
    const t = partyTimes(now);
    if (now < t.openAt || this.run?.id === t.week) return;
    if (this.run && !partyOver(this.run)) return;
    this.open(t.week, t, now, {});
  }

  private open(id: string, times: { startAt: number; lastStart: number; endAt: number }, now: number, o: { dev?: boolean; speed?: number; min?: number }): void {
    const seen = new Set(this.sql.exec<{ qid: string }>('SELECT qid FROM party_seen').toArray().map(r => r.qid));
    const questions = pickQuiz(guildPartyData, seen, Math.random);
    this.run = openParty({ id, times, questions, now, ...o }, Math.random);
    this.ctx.storage.transactionSync(() => {
      this.save();
      for (const q of questions) this.sql.exec('INSERT INTO party_seen (qid) VALUES (?)', q.id);
      this.sql.exec('DELETE FROM party_seen WHERE seq <= (SELECT MAX(seq) FROM party_seen) - ?', SEEN_KEEP);
    });
  }

  /** Người chơi ảo của bang tự tới dự. Production không chạy người ảo (virtual/gate.ts). */
  private seatVirtual(run: PartyRun, members: PartyRosterEntry[], now: number): void {
    if (this.env.ENV_NAME === 'production') return;
    members.filter(m => isVirtualId(m.playerId)).slice(0, guildPartyData.virtual.max).forEach((m, i) => {
      seatGuest(run, m.playerId, m.name, m.avatar, now + Math.round(((i + 1) * 1500 + Math.random() * 1000) / run.speed));
    });
  }

  /** Đưa phòng tới giờ now, ghi, chốt thưởng, báo cho mọi người. Trả true khi đã gửi trạng thái cho mọi kết nối. */
  private async step(now: number, force = false): Promise<boolean> {
    if (this.online().size) this.openIfDue(now);
    const run = this.run;
    let moved = force;
    if (run && !partyOver(run)) {
      const before = JSON.stringify(run);
      const lobby = run.phase === 'lobby';
      const phases = advanceParty(run, now, this.online(), Math.random);
      this.ctx.storage.transactionSync(() => {
        if (JSON.stringify(run) !== before || force) this.save();
        if (phases.includes('lixi')) this.queueGifts(run, now);
      });
      moved ||= phases.length > 0 || lobby;
      if (phases.includes('lixi')) {
        const top = run.result?.top;
        if (top) this.post(fill(this.chatText('done'), { score: run.score, name: top.name }));
      }
      if (!moved) this.count(now);
    }
    if (this.kv('absent')) await this.queueAbsent(now);
    if (moved) this.pushAll(now);
    await this.arm();
    return moved;
  }

  private mailId(run: PartyRun): string {
    return `party:${run.id}`;
  }

  /** Gọi trong transaction cùng lúc ghi giai đoạn lì xì. */
  private queueGifts(run: PartyRun, now: number): void {
    const t = guildPartyText.mail;
    const res = run.result!;
    for (const id of Object.keys(res.lixi)) {
      if (id.startsWith('extra:')) continue;
      this.queueMail(id, now, {
        kind: 'system_mail', mailId: this.mailId(run), source: 'guild', title: t.title,
        body: fill(t.body, { score: res.score, tier: res.tier, lixi: res.lixi[id]! }), reward: partyGift(run, id)!, expireDays: guildPartyData.mailDays
      });
    }
    this.setKv('absent', JSON.stringify({ mailId: this.mailId(run), startAt: run.startAt, present: Object.keys(res.lixi), at: now }));
  }

  /** Phần cho người vắng có đóng góp trong tuần. Hỏi danh sách bang lỗi thì giữ lại, alarm hỏi tiếp trong một giờ. */
  private async queueAbsent(now: number): Promise<void> {
    const job = JSON.parse(this.kv('absent')) as { mailId: string; startAt: number; present: string[]; at: number };
    const done = () => this.sql.exec("DELETE FROM party_kv WHERE k = 'absent'");
    let members: PartyRosterEntry[];
    try {
      members = (await this.guild(this.kv('guild')).partyRoster(job.startAt)).members;
    } catch (e) {
      console.error('party: đọc danh sách bang lỗi', e);
      if (now - job.at > 3_600_000) done();
      return;
    }
    const t = guildPartyText.mail;
    const present = new Set(job.present);
    this.ctx.storage.transactionSync(() => {
      for (const m of members) {
        if (present.has(m.playerId) || m.contribWeek <= 0 || m.joinedAt >= job.startAt) continue;
        this.queueMail(m.playerId, now, {
          kind: 'system_mail', mailId: job.mailId, source: 'guild', title: t.absent_title, body: t.absent_body,
          reward: guildPartyData.absent, expireDays: guildPartyData.mailDays
        });
      }
      done();
    });
  }

  private queueMail(playerId: string, now: number, cmd: SystemMailCmd): void {
    this.sql.exec('INSERT OR IGNORE INTO party_mail (player_id, mail_id, cmd, at, next_at) VALUES (?, ?, ?, ?, ?)', playerId, cmd.mailId, JSON.stringify(cmd), now, now);
  }

  private async flushMail(): Promise<void> {
    const now = this.now();
    const rows = this.sql.exec<{ player_id: string; mail_id: string; cmd: string; at: number; tries: number }>(
      'SELECT player_id, mail_id, cmd, at, tries FROM party_mail WHERE next_at <= ? LIMIT ?', now, MAIL_BATCH).toArray();
    const res = await Promise.all(rows.map(r => sendSystemMail(this.env, r.player_id, JSON.parse(r.cmd) as SystemMailCmd)));
    rows.forEach((r, i) => {
      if (res[i] === 'retry' && now - r.at < MAIL_DROP_MS) {
        this.sql.exec('UPDATE party_mail SET tries = tries + 1, next_at = ? WHERE player_id = ? AND mail_id = ?',
          now + Math.min(3_600_000, 5000 * 2 ** r.tries), r.player_id, r.mail_id);
      } else this.sql.exec('DELETE FROM party_mail WHERE player_id = ? AND mail_id = ?', r.player_id, r.mail_id);
    });
  }

  private async arm(): Promise<void> {
    const now = this.now();
    const mail = this.sql.exec<{ t: number | null }>('SELECT MIN(next_at) AS t FROM party_mail').one().t;
    if (this.kv('closing') && mail === null) { await this.wipe(); return; }
    const at: number[] = [];
    if (mail !== null) at.push(mail);
    if (this.kv('absent')) at.push(now + 10_000);
    const next = this.run ? partyNextAt(this.run, now) : null;
    if (next !== null) at.push(next);
    else if (this.online().size) {
      const t = partyTimes(now);
      const done = this.run?.id === t.week;
      at.push(this.run && now < this.run.until ? this.run.until : done ? t.endAt : t.openAt);
    }
    if (!at.length) { await this.ctx.storage.deleteAlarm(); return; }
    // Date.now() vì alarm chạy theo giờ thật, còn now có thể đã cộng DEV_NOW_OFFSET_MS.
    await this.ctx.storage.setAlarm(Date.now() + Math.max(0, Math.min(...at) - now));
  }

  private chatText(k: 'open' | 'done'): string {
    return (guildPartyText['chat'] as Record<string, string>)[k] ?? '';
  }

  private post(text: string): void {
    const guildId = this.kv('guild');
    if (!guildId) return;
    this.ctx.waitUntil(this.guild(guildId).postSystem(text).then(() => undefined, e => console.error('party chat', e)));
  }

  private idOf(ws: WebSocket): string {
    try {
      const id = ws.deserializeAttachment() as unknown;
      return typeof id === 'string' ? id : '';
    } catch {
      return '';
    }
  }

  private sockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === WebSocket.OPEN);
  }

  private online(): Set<string> {
    return new Set(this.sockets().map(ws => this.idOf(ws)).filter(Boolean));
  }

  private send(ws: WebSocket, msg: PartyServerMsg): void {
    try { ws.send(JSON.stringify(msg)); } catch { /* đang đóng */ }
  }

  private close(ws: WebSocket, code: number, reason: string): void {
    try { ws.close(code, reason); } catch { /* đã đóng */ }
  }

  private greet(ws: WebSocket, id: string, now: number, online = this.online()): void {
    const view = this.run && this.showing(now) ? partyView(this.run, id, now, online) : idlePartyView(this.run, partyTimes(now), now);
    this.send(ws, { t: 'state', view });
  }

  private pushAll(now: number): void {
    const online = this.online();
    for (const ws of this.sockets()) this.greet(ws, this.idOf(ws), now, online);
  }

  private count(now: number): void {
    const run = this.run;
    if (!run || partyOver(run)) return;
    const v = partyView(run, '', now, this.online());
    for (const ws of this.sockets()) this.send(ws, { t: 'count', here: v.here, answered: v.answered, n: v.n });
  }
}
