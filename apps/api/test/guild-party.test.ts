// Liên Hoan Bang chạy thật trong workerd: phòng tiệc, WebSocket, thư thưởng. Một buổi trọn vẹn gồm một tài khoản thật và năm
// người ảo, chạy nhanh bằng đường dev. Mỗi ca một bang riêng.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { CmdResponse, Command, GuildMeResponse, PartyServerMsg, PartyTicket, PartyView, PlayerState, StateResponse } from '@nxt/core';
import { guildData, guildPartyData, guildPartyText, partyTimes } from '@nxt/data';
import { partyQuiz, quizQuestion } from '@nxt/data/party-quiz';
import { chatSecret, PARTY_TICKET_PREFIX, signTicket } from '../src/objects/guild-chat-ticket';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const answers = new Map(partyQuiz.map(quizQuestion).map(q => [`${q.text}|${q.art ?? ''}`, q.answer]));
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-guild-party-test',
        main: './test/guild-party-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'GUILD_PARTY', class_name: 'GuildPartyActor' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildActor', 'WorldBoss', 'SeasonLeaderboard', 'GuildPartyActor'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-guild-party-test', database_id: 'nxt-guild-party-test', migrations_dir: 'migrations' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function post<T>(path: string, body: unknown = {}, player = ''): Promise<{ status: number; body: T }> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'X-Player': player } });
  return { status: res.status, body: (await res.json()) as T };
}
const state = async (name: string): Promise<PlayerState> => ((await (await server.fetch(`/state?name=${name}`)).json()) as StateResponse).state;
let seq = 0;
async function ok(name: string, c: Command): Promise<void> {
  const r = (await post<CmdResponse>(`/cmd?name=${name}`, { cmdId: `p-${++seq}`, cmd: c, baseHash: stateHash(await state(name)) })).body;
  if (!r.ok) throw new Error(`${c.kind} của ${name}: ${r.error}`);
}
const guildCall = async <T>(id: string, m: string, ...args: unknown[]) => (await post<T>(`/call?id=${id}&m=${m}`, { args })).body;
const party = async <T>(id: string, m: string, ...args: unknown[]) => (await post<T>(`/party?id=${id}&m=${m}`, { args })).body;

async function until(check: () => Promise<boolean> | boolean, what: string, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise(r => setTimeout(r, 40));
  }
  throw new Error(`quá giờ chờ: ${what}`);
}

async function player(name: string) {
  await ok(name, { kind: 'dev_set_cleared', stage: Math.max(guildData.createMinStage, 40) });
  await ok(name, { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: 3000 }, { item: 'vang', qty: 200_000 }] });
}
async function makeGuild(leader: string, name: string): Promise<string> {
  await player(leader);
  const r = await post<GuildMeResponse & { error?: string }>('/v1/guild/create', { name, badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 }, leader);
  expect(r.status, r.body.error).toBe(200);
  return r.body.guild!.id;
}
const profile = (name: string) => ({ name, avatar: 'lu_bo', frame: '', power: 1000, bossPower: 1000, stage: 40 });
async function join1(id: string, playerId: string, name = playerId) {
  const r = await guildCall<{ ok: boolean; error?: string }>(id, 'join', playerId, profile(name));
  if (!r.ok) throw new Error(`${playerId} vào bang: ${r.error}`);
}

/** Khách thật: nhận khung nhìn, giữ mọi khung thô để soát lộ đáp án. */
class Client {
  raw: string[] = [];
  view: PartyView | null = null;
  errors: string[] = [];
  acks: number[] = [];
  closed = 0;
  onView: (v: PartyView) => void = () => undefined;
  private constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', e => {
      const text = String((e as MessageEvent).data);
      this.raw.push(text);
      const m = JSON.parse(text) as PartyServerMsg;
      if (m.t === 'state') { this.view = m.view; this.onView(m.view); }
      if (m.t === 'error') this.errors.push(m.error);
      if (m.t === 'ack') this.acks.push(m.n);
    });
    ws.addEventListener('close', e => { this.closed = (e as CloseEvent).code; });
  }
  static async open(p: string): Promise<Client> {
    const t = await post<PartyTicket>('/v1/guild/party/ticket', {}, p);
    expect(t.status).toBe(200);
    const c = new Client(new WebSocket(t.body.url));
    await until(() => !!c.view || c.closed > 0, `${p} vào phòng`);
    return c;
  }
  answer(n: number, pick: number) { this.ws.send(JSON.stringify({ t: 'answer', n, pick })); }
  close() { this.ws.close(); }
}

const rightOf = (v: PartyView) => v.question!.options.indexOf(answers.get(`${v.question!.text}|${v.question!.art ?? ''}`)!);
const TITLES: string[] = [guildPartyText.mail.title, guildPartyText.mail.absent_title];
const partyMails = (s: PlayerState) => s.mail.inbox.filter(m => TITLES.includes(m.title));
const qty = (r: { item: string; qty: number }[], item: string) => r.filter(x => x.item === item).reduce((n, x) => n + x.qty, 0);

describe('Liên Hoan Bang', () => {
  it('trọn một buổi: một tài khoản thật, năm người ảo; không lộ đáp án; thưởng đúng một lần', async () => {
    const gid = await makeGuild('an', 'Bang Mâm Cỗ');
    const bots = [1, 2, 3, 4, 5].map(i => `v_party${i}`);
    for (const [i, b] of bots.entries()) {
      expect((await post<{ ok: boolean }>(`/virtual?name=${b}&label=${encodeURIComponent(`Khách ${i + 1}`)}`)).body).toMatchObject({ ok: true });
      await join1(gid, b, `Khách ${i + 1}`);
    }
    await join1(gid, 'vangcogop');
    await join1(gid, 'vangkhonggop');
    await guildCall(gid, 'contribute', 'op1', 'vangcogop', 30, Date.now());

    const an = await Client.open('an');
    const answered = new Set<number>();
    const seen: PartyView[] = [];
    an.onView = v => {
      seen.push(v);
      if (v.phase === 'question' && !answered.has(v.n)) {
        answered.add(v.n);
        expect(v.reveal).toBeUndefined();
        an.answer(v.n, rightOf(v));
        an.answer(v.n, (rightOf(v) + 1) % 4);
      }
    };
    // Nhanh hơn nữa thì máy tải nặng dễ trễ quá giờ chốt câu hoặc gộp mất khung mở đáp án.
    await party(gid, 'devStart', { speed: 6, once: true });
    await until(() => an.view?.phase === 'done', 'tiệc tan', 100_000);

    expect(answered.size).toBe(guildPartyData.questions);
    expect(an.acks).toEqual([...answered]);
    expect(an.errors).toHaveLength(guildPartyData.questions);
    // Trước khung reveal của từng câu không khung nào chứa right, reveal hay kết quả.
    let open = false;
    for (const raw of an.raw) {
      const m = JSON.parse(raw) as PartyServerMsg;
      if (m.t === 'state') open = m.view.phase === 'question';
      if (open) {
        expect(raw).not.toMatch(/"(reveal|fast|lixi|gift|plans|picks|answer|questions)":/);
        if (m.t === 'state') expect(Object.keys(m.view.question!).sort()).toEqual(m.view.question!.art ? ['art', 'kind', 'options', 'seconds', 'text'] : ['kind', 'options', 'seconds', 'text']);
      }
    }
    const reveals = seen.filter(v => v.phase === 'reveal');
    // Khung tới trễ hơn một giây khi suite khác chạy cùng thì mất một lượt mở đáp án; đủ 10 câu được chấm thì end.me kiểm bên dưới.
    expect(reveals.length).toBeGreaterThanOrEqual(8);
    expect(reveals.every(v => v.reveal!.right === v.pick)).toBe(true);

    const end = an.view!;
    expect(end.me).toEqual({ answered: 10, right: 10 });
    expect(end.fast![0]!.me).toBe(true);
    expect(end.lixi).toMatchObject({ heads: 6, fund: 6 * guildPartyData.fund.perHead });
    const week = partyTimes(Date.now()).week;
    await until(async () => partyMails(await state('an')).length > 0 && partyMails(await state('vangcogop')).length > 0, 'thư thưởng');
    const mail = partyMails(await state('an'));
    expect(mail).toHaveLength(1);
    expect((await state('an')).mail.delivered).toContain(`srv:party:${week}`);
    expect(mail[0]!.reward).toEqual(end.gift);

    // Tổng lì xì của sáu người đúng bằng quỹ: lấy Kim Cương trong thư trừ phần mâm cỗ và phần nhanh tay.
    const tierKc = guildPartyData.tiers.slice(0, end.tier).reduce((n, t) => n + qty(t.reward, 'kimcuong'), 0);
    const fastKc = guildPartyData.fast.slice(0, end.fast!.length).reduce((n, r) => n + qty(r, 'kimcuong'), 0);
    await until(async () => (await Promise.all(bots.map(state))).every(s => partyMails(s).length === 1), 'thư người ảo');
    let total = qty(mail[0]!.reward, 'kimcuong');
    for (const b of bots) total += qty(partyMails(await state(b))[0]!.reward, 'kimcuong');
    expect(total - 6 * tierKc - fastKc).toBe(end.lixi!.fund);

    expect(partyMails(await state('vangcogop'))[0]!.reward).toEqual(guildPartyData.absent);
    expect(partyMails(await state('vangkhonggop'))).toEqual([]);

    // Chạy lại cùng tuần (gửi trùng), kể cả người vắng nay có mặt: không ai nhận thêm.
    const late = await Client.open('vangcogop');
    late.onView = v => { if (v.phase === 'question') late.answer(v.n, 0); };
    answered.clear();
    await party(gid, 'devStart', { speed: 60, once: true });
    await until(() => an.view?.phase === 'done', 'tiệc lần hai', 40_000);
    await until(async () => (await party<unknown[]>(gid, 'testRows', 'SELECT * FROM party_mail')).length === 0, 'hết thư chờ');
    expect(partyMails(await state('an'))).toHaveLength(1);
    expect(partyMails(await state('vangcogop'))).toHaveLength(1);
    an.close();
    late.close();
  }, 240_000);

  it('phòng khởi động lại giữa câu, vào lại thấy đúng câu và lựa chọn cũ, thưởng vẫn một lần', async () => {
    const gid = await makeGuild('binh', 'Bang Khởi Động');
    let c = await Client.open('binh');
    await party(gid, 'devStart', { speed: 8, min: 1, extras: 2 });
    await until(() => c.view?.phase === 'question', 'câu đầu');
    const n = c.view!.n;
    c.answer(n, rightOf(c.view!));
    await until(() => c.acks.includes(n), 'nhận câu trả lời');
    await party(gid, 'testAbort').catch(() => undefined);
    await until(() => c.closed > 0, 'kết nối cũ đóng');
    c = await Client.open('binh');
    expect(c.view).toMatchObject({ n, pick: rightOf(c.view!) });
    expect(c.view!.me.answered).toBe(1);
    c.answer(n, 0);
    await until(() => c.errors.length > 0 || c.view!.phase === 'done', 'từ chối câu thứ hai');
    expect(c.acks).toEqual([]);
    // Giết phòng lần nữa ngay khi vừa chia lì xì: alarm chạy tiếp, thư không mất và không gấp đôi.
    await until(() => c.view?.phase === 'lixi', 'chia lì xì', 60_000);
    await party(gid, 'testAbort').catch(() => undefined);
    await until(async () => partyMails(await state('binh')).length > 0, 'thư sau khi khởi động lại');
    await until(async () => (await party<unknown[]>(gid, 'testRows', 'SELECT * FROM party_mail')).length === 0, 'hết thư chờ');
    expect(partyMails(await state('binh'))).toHaveLength(1);
  }, 120_000);

  it('đổi bang trong tuần: tuần đó đã nhận thư thì bang sau không gửi được lần hai', async () => {
    const a = await makeGuild('chi', 'Bang Trước');
    const b = await makeGuild('dung', 'Bang Sau');
    await join1(a, 'doibang');
    await join1(b, 'doibang2');
    await guildCall(a, 'contribute', 'op-a', 'doibang', 30, Date.now());
    const c = await Client.open('chi');
    c.onView = v => { if (v.phase === 'question') c.answer(v.n, 0); };
    await party(a, 'devStart', { speed: 80, min: 1, once: true });
    await until(async () => partyMails(await state('doibang')).length === 1, 'phần vắng ở bang trước', 40_000);
    // Rời bang trước, vào bang sau trong cùng tuần (gọi thẳng DO, bỏ qua giờ chờ 12 tiếng).
    expect(await guildCall(a, 'leave', 'doibang')).toMatchObject({ ok: true });
    await until(async () => !(await state('doibang')).guild?.id, 'rời bang');
    await guildCall(b, 'testRun', `INSERT INTO guild_member (player_id, name, role, joined_at, last_seen) VALUES ('doibang', 'Đổi Bang', 'member', 1, 1)`);
    await guildCall(b, 'contribute', 'op-b', 'doibang', 30, Date.now());
    await guildCall(b, 'contribute', 'op-c', 'doibang2', 30, Date.now());
    const d = await Client.open('dung');
    d.onView = v => { if (v.phase === 'question') d.answer(v.n, 0); };
    await party(b, 'devStart', { speed: 80, min: 1, once: true });
    await until(async () => partyMails(await state('doibang2')).length === 1, 'phần vắng ở bang sau', 40_000);
    await until(async () => (await party<unknown[]>(b, 'testRows', 'SELECT * FROM party_mail')).length === 0, 'hết thư chờ');
    expect(partyMails(await state('doibang'))).toHaveLength(1);
    c.close();
    d.close();
  }, 120_000);

  it('rời bang bị mời khỏi bàn; xóa tài khoản và giải tán bang dọn sạch dữ liệu tiệc', async () => {
    const gid = await makeGuild('giang', 'Bang Dọn Bàn');
    await join1(gid, 'hai', 'Hải Đăng');
    await join1(gid, 'khanh', 'Khánh Ly');
    const cs = [await Client.open('giang'), await Client.open('hai'), await Client.open('khanh')];
    await party(gid, 'devStart', { speed: 1, min: 9 });
    await until(() => cs[0]!.view!.here === 3, 'ba người');
    const dump = async () => JSON.stringify(await party(gid, 'testRows', 'SELECT json FROM party_run'));
    expect(await dump()).toContain('hai');
    expect((await post<GuildMeResponse>('/v1/guild/leave', {}, 'hai')).status).toBe(200);
    await until(() => cs[1]!.closed === 4001, 'đóng kết nối người rời');
    expect(await dump()).not.toContain('"hai"');
    expect((await post('/v1/guild/party/ticket', {}, 'hai')).status).toBe(403);
    await post('/delete?name=khanh');
    await until(() => cs[2]!.closed === 4001, 'đóng kết nối người bị xóa');
    expect(await dump()).not.toContain('"khanh"');
    expect((await post<GuildMeResponse>('/v1/guild/leave', {}, 'giang')).status).toBe(200);
    await until(async () => {
      const p = await party<{ rows: number; alarm: boolean; wipedAt: number }>(gid, 'opsProbe');
      return p.rows === 0 && !p.alarm && p.wipedAt > 0;
    }, 'phòng tiệc xóa sạch');
  }, 60_000);

  it('vé: không có bang 403, vé sai 401, vé chat không mở được phòng tiệc, người đã rời thì bị từ chối', async () => {
    expect((await post('/v1/guild/party/ticket', {}, 'khongbang')).status).toBe(403);
    const up = (t: string) => server.fetch(`/v1/guildparty?ticket=${encodeURIComponent(t)}`, { headers: { Upgrade: 'websocket' } }).then(r => r.status);
    const body = { p: 'la', g: 'khongco', n: '', a: '', e: Date.now() + 60_000 };
    const secret = chatSecret({ ENV_NAME: 'dev' } as never);
    expect(await up('sai')).toBe(401);
    expect(await up(await signTicket(secret, body))).toBe(401);
    expect(await up(await signTicket(secret, { ...body, e: 1 }, PARTY_TICKET_PREFIX))).toBe(401);
    expect(await up(await signTicket(secret, body, PARTY_TICKET_PREFIX))).toBe(403);
    expect((await server.fetch('/v1/guildparty?ticket=x')).status).toBe(426);
  });
});

describe('khai báo và tài nguyên', () => {
  it('wrangler.toml: GUILD_PARTY ở cả dev, staging, production và có migration', () => {
    const toml = readFileSync(join(ROOT, 'wrangler.toml'), 'utf8').replace(/\r/g, '');
    for (const env of ['', 'env.staging.', 'env.production.']) {
      expect(toml).toContain(`[[${env}durable_objects.bindings]]\nname = "GUILD_PARTY"\nclass_name = "GuildPartyActor"`);
    }
    expect(toml.match(/new_sqlite_classes = \["GuildPartyActor"\]/g)).toHaveLength(1);
  });

  it('ảnh câu bóng và câu chiêu đúng là ảnh tướng đang có', () => {
    const ui = join(ROOT, '../game/public/ui');
    for (const q of partyQuiz) {
      if (q.kind !== 'shadow' && q.kind !== 'skill') continue;
      const out = join(ui, 'party/q', `${q.art}.webp`);
      expect(existsSync(out), `${q.id}: chạy python art/guild_party/quiz.py`).toBe(true);
      expect(readFileSync(out).equals(readFileSync(join(ui, q.kind === 'shadow' ? `avatars/${q.hero}.webp` : `skills/${q.hero}_ultimate.webp`))), `${q.id}: ảnh cũ`).toBe(true);
    }
  });

  it('client không nhập ngân hàng câu đố, trừ bản thử chỉ chạy ở dev', () => {
    const src = join(ROOT, '../game/src');
    const hits = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f))
      .filter(f => /party-quiz|party_quiz/.test(readFileSync(join(src, f), 'utf8'))).map(f => f.replace(/\\/g, '/'));
    expect(hits).toEqual(['net/guildparty-mock.ts']);
  });
});
