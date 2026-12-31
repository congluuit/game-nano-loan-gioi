// Chat Thế Giới và chat riêng chạy thật trong workerd (createTestHarness) với WebSocket thật từ Node:
// vé và tính năng (ải 30), hello, phát tin, từ cấm che sao, gửi nhanh kèm retryAt, lặp, quá dài, cấm chat (hello muteUntil, socket
// đang mở nhận cấm), xóa tin (mọi socket nhận deleted), tách phòng khi quá roomCap, tin Hệ Thống qua hook (ra UR) tới mọi phòng và
// giới hạn mỗi phút, báo cáo, đính kèm thẻ tướng (số từ state), tin tuyển bang khi không có bang, người ảo nói thay, chat riêng chỉ
// bạn bè, chặn, chưa đọc. Số liệu nhỏ đặt ở test/chat-worker.ts.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { freshState } from '@nxt/core';
import type { AdminChatPage, AdminChatReport, ChatMessage, ChatServerMsg, ChatTicket, Command, DmThread, PlayerState, StageTeamsResponse } from '@nxt/core';

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-chat-test',
        main: './test/chat-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1', STRICT_BATTLE: '1' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' },
            { name: 'WORLD_CHAT', class_name: 'WorldChat' },
            { name: 'DIRECT_CHAT', class_name: 'DirectChat' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildActor', 'WorldBoss', 'SeasonLeaderboard', 'ArenaLadder', 'WorldChat', 'DirectChat'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-chat-test', database_id: 'nxt-chat-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-chat-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => {
  for (const c of clients) c.close();
  await server?.close();
});

// Tiện ích

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function api<T>(who: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<{ status: number; body: T & { error?: string; code?: string } }> {
  const res = await server.fetch(`/v1${path}`, {
    method, headers: { 'X-Player': who, 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const out = (await res.json()) as T & { error?: string; code?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return { status: res.status, body: out };
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${(out as { error?: string }).error}`);
  return out;
}

const seed = (players: Array<{ id: string; name: string; cleared: number; guild?: string; items?: Record<string, number>; meme?: PlayerState['meme'] }>) => post('/seed', { players });
const db = <T>(sql: string, ...params: unknown[]) => post<T[]>('/db', { sql, params });

const clients: Client[] = [];

class Client {
  readonly got: ChatServerMsg[] = [];
  closed: { code: number } | null = null;
  constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', e => this.got.push(JSON.parse(String(e.data)) as ChatServerMsg));
    ws.addEventListener('close', e => { this.closed = { code: e.code }; });
  }

  static async open(t: ChatTicket): Promise<Client> {
    const c = new Client(new WebSocket(t.url));
    clients.push(c);
    await c.wait(m => m.t === 'hello');
    return c;
  }

  get hello(): Extract<ChatServerMsg, { t: 'hello' }> {
    return this.got.find(m => m.t === 'hello') as Extract<ChatServerMsg, { t: 'hello' }>;
  }

  msgs(): ChatMessage[] {
    return this.got.flatMap(m => (m.t === 'msg' ? [m.message] : []));
  }

  send(x: unknown): void {
    this.ws.send(JSON.stringify(x));
  }

  async wait<T extends ChatServerMsg>(pred: (m: ChatServerMsg) => boolean, ms = 5000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const hit = this.got.find(pred);
      if (hit) return hit as T;
      if (Date.now() > end) throw new Error(`hết giờ chờ, đã nhận ${JSON.stringify(this.got.slice(-5))}`);
      await sleep(20);
    }
  }

  /** Gửi kèm nonce và chờ phản hồi (msg hay error) có nonce đó. */
  async ask(x: Record<string, unknown>): Promise<ChatServerMsg> {
    const nonce = `n${Math.random().toString(36).slice(2)}`;
    this.send({ ...x, nonce });
    return this.wait(m => (m.t === 'msg' || m.t === 'error') && (m as { nonce?: string }).nonce === nonce);
  }

  close(): void {
    try {
      this.ws.close(1000);
    } catch {
      // bỏ
    }
  }
}

const ticket = (who: string, body: Record<string, unknown> = {}) => api<ChatTicket>(who, 'POST', '/chat/ticket', body);
const dmTicket = (who: string, to: string) => api<ChatTicket>(who, 'POST', '/dm/ticket', { with: to });

async function join(who: string, body: Record<string, unknown> = {}): Promise<Client> {
  const t = await ticket(who, body);
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  return Client.open(t.body);
}

/** cooldownSec của test/chat-worker.ts cộng một chút. */
const COOL = 2100;
const HERO = Object.keys(freshState(0).heroes).sort()[0]!;

// Thế Giới

describe('vé và tính năng', () => {
  it('chưa tới ải 30 thì 403 locked; tới rồi thì có vé phòng 1, mở socket nhận hello', async () => {
    await seed([{ id: 'low', name: 'Gà', cleared: 10 }, { id: 'w1', name: 'Tèo', cleared: 30 }]);
    const r = await ticket('low');
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('locked');
    const t = await ticket('w1');
    expect(t.status).toBe(200);
    expect(t.body.room).toBe(1);
    expect(t.body.url).toMatch(/^ws:\/\/.+\/v1\/chat\/ws\?ticket=/);
    const c = await Client.open(t.body);
    expect(c.hello.room).toBe(1);
    expect(c.hello.online).toBe(1);
    expect(c.hello.muteUntil).toBeUndefined();
    c.close();
  });

  it('vé sai 401', async () => {
    const res = await server.fetch('/v1/chat/ws?ticket=abc.def', { headers: { Upgrade: 'websocket' } });
    expect(res.status).toBe(401);
  });
});

describe('gửi tin ở kênh Thế Giới', () => {
  let a: Client;
  let b: Client;
  beforeAll(async () => {
    await seed([{ id: 'wa', name: 'An', cleared: 40 }, { id: 'wb', name: 'Bình', cleared: 40 }]);
    a = await join('wa');
    b = await join('wb');
  });
  afterAll(() => { a.close(); b.close(); });

  it('phát tới mọi người, có mã người chơi, từ cấm che sao', async () => {
    const r = await a.ask({ t: 'send', text: 'chào cả nhà vcl' });
    expect(r.t).toBe('msg');
    const m = (r as Extract<ChatServerMsg, { t: 'msg' }>).message;
    expect(m).toMatchObject({ channel: 'world', kind: 'text', playerId: 'wa', name: 'An', masked: true });
    expect(m.text).toBe('chào cả nhà ***');
    expect(m.code).toMatch(/^[A-Z2-9]{8}$/);
    expect(m.id).toMatch(/^1\.\d+$/);
    await b.wait(x => x.t === 'msg' && x.message.id === m.id);
  });

  it('gửi nhanh báo retryAt; quá dài; lặp trong cửa sổ', async () => {
    await sleep(COOL);
    const ok = await a.ask({ t: 'send', text: 'tin một' });
    expect(ok.t).toBe('msg');
    const fast = await a.ask({ t: 'send', text: 'tin hai' });
    expect(fast).toMatchObject({ t: 'error', error: 'Gửi nhanh quá, chờ chút rồi gửi tiếp' });
    const at = (ok as Extract<ChatServerMsg, { t: 'msg' }>).message.at;
    expect((fast as { retryAt?: number }).retryAt).toBe(at + COOL - 100);
    await sleep(COOL);
    const long = await a.ask({ t: 'send', text: 'x'.repeat(101) });
    expect(long).toMatchObject({ t: 'error', error: 'Tin dài quá 100 ký tự' });
    const dup = await a.ask({ t: 'send', text: 'TIN MỘT!' });
    expect(dup).toMatchObject({ t: 'error', error: 'Tin này vừa gửi rồi, đổi câu khác nhé' });
  });

  it('thẻ tướng: số lấy từ state, tướng không có thì lỗi', async () => {
    await sleep(COOL);
    const bad = await b.ask({ t: 'send', attach: { kind: 'hero', heroId: 'khong_co' } });
    expect(bad).toMatchObject({ t: 'error', error: 'Bạn không có tướng này' });
    const ok = await b.ask({ t: 'send', text: 'khoe tướng', attach: { kind: 'hero', heroId: HERO, star: 99, level: 999, power: 1e9 } });
    expect(ok.t).toBe('msg');
    const att = (ok as Extract<ChatServerMsg, { t: 'msg' }>).message.attach;
    expect(att?.kind).toBe('hero');
    if (att?.kind === 'hero') {
      expect(att.star).toBe(freshState(0).heroes[HERO]!.star);
      expect(att.level).toBeLessThan(999);
      expect(att.power).toBeGreaterThan(0);
      expect(att.power).toBeLessThan(1e9);
    }
  });

  it('tuyển bang khi không ở bang thì lỗi; kênh system không gửi được; sticker', async () => {
    await sleep(COOL);
    const r = await a.ask({ t: 'send', channel: 'recruit', text: 'vào bang mình đi' });
    expect(r).toMatchObject({ t: 'error', error: 'Cần ở trong bang mới đăng tin tuyển' });
    const s = await a.ask({ t: 'send', channel: 'system', text: 'giả hệ thống' });
    expect(s).toMatchObject({ t: 'error', error: 'Kênh này không gửi được' });
    const st = await a.ask({ t: 'sticker', sticker: 'cuoi_lan' });
    expect(st.t).toBe('msg');
  });

  it('báo cáo: được một lần, không tự báo mình, admin thấy; xóa tin thì mọi socket nhận deleted và báo cáo thành đã xử lý', async () => {
    await sleep(COOL);
    const r = await a.ask({ t: 'send', text: 'tin bị báo cáo' });
    const id = (r as Extract<ChatServerMsg, { t: 'msg' }>).message.id;
    await b.wait(x => x.t === 'msg' && x.message.id === id);
    expect((await api('wb', 'POST', '/chat/report', { id, channel: 'world', reason: 'spam' })).body).toEqual({ ok: true });
    expect((await api('wb', 'POST', '/chat/report', { id, channel: 'world', reason: 'spam' })).body).toEqual({ ok: true, already: true });
    expect((await api('wa', 'POST', '/chat/report', { id, channel: 'world', reason: 'spam' })).status).toBe(400);
    expect((await api('wb', 'POST', '/chat/report', { id: '1.999999', channel: 'world', reason: 'spam' })).status).toBe(404);
    expect((await api('wb', 'POST', '/chat/report', { id, channel: 'world', reason: 'xyz' })).status).toBe(400);
    let reports = (await api<AdminChatReport[]>('x', 'GET', '/admin/chat/reports')).body;
    const mine = reports.find(x => x.message.id === id)!;
    expect(mine).toMatchObject({ reporterId: 'wb', reason: 'spam', handled: false });

    const page = (await api<AdminChatPage>('x', 'GET', '/admin/chat?channel=world&room=1')).body;
    expect(page.messages.some(m => m.id === id)).toBe(true);
    expect(page.rooms.find(x => x.room === 1)?.online).toBeGreaterThanOrEqual(2);
    // Xóa không kèm room (từ báo cáo): server đọc phòng từ id.
    expect((await api('x', 'DELETE', `/admin/chat/world/${encodeURIComponent(id)}`)).body).toEqual({ ok: true });
    await a.wait(x => x.t === 'deleted' && x.id === id);
    await b.wait(x => x.t === 'deleted' && x.id === id);
    expect((await api('x', 'DELETE', `/admin/chat/world/${encodeURIComponent(id)}`)).status).toBe(404);
    const after = (await api<AdminChatPage>('x', 'GET', '/admin/chat?channel=world&room=1')).body;
    expect(after.messages.some(m => m.id === id)).toBe(false);
    reports = (await api<AdminChatReport[]>('x', 'GET', '/admin/chat/reports')).body;
    expect(reports.find(x => x.message.id === id)?.handled).toBe(true);
    const audit = await db<{ action: string; target: string }>("SELECT action, target FROM admin_audit WHERE action = 'chat_delete'");
    expect(audit.some(x => x.target === id)).toBe(true);
  });

  it('admin trang cũ hơn theo before (at)', async () => {
    const page = (await api<AdminChatPage>('x', 'GET', '/admin/chat?channel=world&room=1')).body;
    const oldest = page.messages[0]!;
    const older = (await api<AdminChatPage>('x', 'GET', `/admin/chat?channel=world&room=1&before=${oldest.at}`)).body;
    expect(older.messages.every(m => m.at < oldest.at)).toBe(true);
  });

  it('cấm chat: socket đang mở bị chặn ngay, vé mới có muteUntil, gỡ cấm thì gửi được', async () => {
    const r = await api<{ ok: true; until: number }>('x', 'POST', '/admin/chat/mute', { playerId: 'wa', minutes: 30, reason: 'chửi' });
    expect(r.body.ok).toBe(true);
    expect(r.body.until).toBeGreaterThan(Date.now());
    await a.wait(x => x.t === 'error' && x.error === 'Bạn bị cấm chat');
    await sleep(COOL);
    const blocked = await a.ask({ t: 'send', text: 'tôi bị cấm à' });
    expect(blocked).toMatchObject({ t: 'error', error: 'Bạn đang bị cấm chat', retryAt: r.body.until });
    const mutes = (await api<Array<{ playerId: string; name?: string; until: number }>>('x', 'GET', '/admin/chat/mutes')).body;
    expect(mutes.find(x => x.playerId === 'wa')).toMatchObject({ until: r.body.until, name: 'An' });
    const t = await ticket('wa');
    expect(t.status).toBe(200);
    const a2 = await Client.open(t.body);
    expect(a2.hello.muteUntil).toBe(r.body.until);
    a2.close();
    await api('x', 'POST', '/admin/chat/mute', { playerId: 'wa', minutes: 0 });
    const ok = await a.ask({ t: 'send', text: 'được nói lại rồi' });
    expect(ok.t).toBe('msg');
    const audit = await db<{ action: string }>("SELECT action FROM admin_audit WHERE target = 'wa' ORDER BY id");
    expect(audit.map(x => x.action)).toEqual(['chat_mute', 'chat_unmute']);
  });

  it('tin Hệ Thống tay, tin gần nhất cho màn Nhà', async () => {
    expect((await api<{ ok: true; rooms: number }>('x', 'POST', '/admin/chat/system', { text: 'Bảo trì lúc 2 giờ sáng' })).body.ok).toBe(true);
    await b.wait(x => x.t === 'msg' && x.message.kind === 'system' && x.message.text === 'Bảo trì lúc 2 giờ sáng');
    const recent = (await api<{ messages: ChatMessage[] }>('wb', 'GET', '/chat/recent?channel=world&limit=3')).body.messages;
    expect(recent.length).toBeLessThanOrEqual(3);
    expect(recent.every(m => m.channel === 'world')).toBe(true);
  });

  it('người ảo nói thay ở kênh Thế Giới (admin say)', async () => {
    await db("INSERT OR REPLACE INTO virtual_players (id, name, batch, day, guild_id, created_at, last_act_at) VALUES ('v_c_1', 'Ảo Một', 'c', 7, '', 0, 0)");
    const res = (await api<{ done: string[]; failed: unknown[] }>('x', 'POST', '/admin/chat/say', { ids: ['v_c_1', 'wa'], text: 'người ảo xin chào' })).body;
    expect(res.done).toEqual(['v_c_1']);
    expect(res.failed).toHaveLength(1);
    await b.wait(x => x.t === 'msg' && x.message.playerId === 'v_c_1' && x.message.text === 'người ảo xin chào');
    const again = (await api<{ done: string[] }>('x', 'POST', '/admin/chat/say', { ids: ['v_c_1'] })).body;
    expect(again.done).toEqual([]);
  });

  it('bộ chọn máy chủ: danh sách cấm chat và người ảo nói thay chỉ trong máy chủ đang chọn', async () => {
    await db("INSERT OR REPLACE INTO roles (role_id, user_id, server_id, world_id, created_at) VALUES ('mz_x', 'mz_x', 'xsrv', 'xsrv', 1), ('v_c_2', 'v_c_2', 'xsrv', 'xsrv', 1)");
    await db("INSERT OR REPLACE INTO virtual_players (id, name, batch, day, guild_id, created_at, last_act_at) VALUES ('v_c_2', 'Ảo Hai', 'c', 7, '', 0, 0)");
    for (const id of ['mz_a', 'mz_x']) expect((await api('x', 'POST', '/admin/chat/mute', { playerId: id, minutes: 30 })).status).toBe(200);
    const mutes = async (q: string) =>
      (await api<Array<{ playerId: string }>>('x', 'GET', `/admin/chat/mutes${q}`)).body.map(m => m.playerId).filter(id => id.startsWith('mz_')).sort();
    expect(await mutes('')).toEqual(['mz_a', 'mz_x']);
    expect(await mutes('?server=xsrv')).toEqual(['mz_x']);
    expect(await mutes('?server=alpha')).toEqual(['mz_a']);
    expect(await mutes('?server=nosrv')).toEqual([]);

    type Say = { done: string[]; failed: Array<{ id?: string; error: string }> };
    const one = (await api<Say>('x', 'POST', '/admin/chat/say?server=xsrv', { ids: ['v_c_1', 'v_c_2'], text: 'xin chào máy chủ x' })).body;
    expect(one.done).toEqual(['v_c_2']);
    expect(one.failed).toEqual([{ id: 'v_c_1', error: 'Không phải người ảo của máy chủ xsrv' }]);
    // Chọn ngẫu nhiên cũng chỉ trong máy chủ đó.
    const none = (await api<Say>('x', 'POST', '/admin/chat/say?server=nosrv', { count: 5, text: 'không ai' })).body;
    expect(none).toEqual({ done: [], failed: [] });
    const audit = await db<{ server_id: string }>("SELECT server_id FROM admin_audit WHERE action = 'chat_say' ORDER BY id DESC LIMIT 1");
    expect(audit).toEqual([{ server_id: 'nosrv' }]);
    for (const id of ['mz_a', 'mz_x']) await api('x', 'POST', '/admin/chat/mute', { playerId: id, minutes: 0 });
  });
});

describe('tin Hệ Thống tự động và tách phòng', () => {
  it('quá roomCap thì sang phòng 2; tin Hệ Thống (hook ra UR) tới cả hai phòng; quá systemPerMinute thì xếp hàng', async () => {
    // Đóng hết socket cũ để phòng 1 trống.
    for (const c of clients) c.close();
    await sleep(300);
    const ids = ['r1', 'r2', 'r3', 'r4'];
    await seed(ids.map(id => ({ id, name: `Phòng ${id}`, cleared: 50 })));
    const cs: Client[] = [];
    for (const id of ids) cs.push(await join(id));
    expect(cs.map(c => c.hello.room)).toEqual([1, 1, 1, 2]);
    // Nối lại xin đúng phòng cũ vẫn được dù phòng đầy.
    const again = await ticket('r2', { room: 1 });
    expect(again.body.room).toBe(1);

    const s = freshState(0);
    const named = { ...s, profile: { ...s.profile, name: 'Vua Quay' } };
    await post('/hook?name=r1', {
      cmd: { kind: 'gacha_pull', banner: 'x', count: 10 }, before: named, after: named,
      result: { reward: [], cost: [], gacha: [{ heroId: HERO, rarity: 'UR', isNew: true, shards: 0, featured: true }] }
    });
    for (const c of [cs[0]!, cs[3]!]) {
      const m = await c.wait<Extract<ChatServerMsg, { t: 'msg' }>>(x => x.t === 'msg' && x.message.channel === 'system' && !!x.message.text?.includes('Vua Quay'));
      expect(m.message.kind).toBe('system');
    }
    const rooms = (await api<AdminChatPage>('x', 'GET', '/admin/chat?channel=world&room=2')).body.rooms;
    expect(rooms.map(r => r.room)).toEqual([1, 2]);
    // systemPerMinute 2 ở worker: sự kiện thứ hai vẫn gửi, thứ ba xếp hàng.
    const ev = { kind: 'arena_top10', playerId: 'r1', name: 'Leo Hạng', rank: 5 };
    expect(await post('/sysevent', { ev })).toBe('sent');
    expect(await post('/sysevent', { ev })).toBe('queued');
    for (const c of cs) c.close();
  });
});

// Chat riêng

describe('chat riêng', () => {
  beforeAll(async () => {
    await seed([
      { id: 'da', name: 'Đào', cleared: 40 }, { id: 'db', name: 'Bé', cleared: 40 }, { id: 'dc', name: 'Cường', cleared: 40 },
      { id: 'dd', name: 'Dũng', cleared: 40 }
    ]);
    const now = Date.now();
    for (const [x, y] of [['da', 'db'], ['dc', 'dd']]) {
      await db('INSERT OR REPLACE INTO friends (player_id, friend_id, since) VALUES (?1, ?2, ?3), (?2, ?1, ?3)', x, y, now);
    }
  });

  it('không phải bạn thì 403; nhắn mình 400; with sai 404', async () => {
    const r = await dmTicket('da', 'dc');
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('denied');
    expect((await dmTicket('da', 'da')).status).toBe(400);
    expect((await dmTicket('da', 'khong_co_ai')).status).toBe(403);
    expect((await dmTicket('da', 'sai id!')).status).toBe(404);
  });

  it('bạn bè nhắn được; người nhận chưa mở thì chưa đọc tăng, mở thì về 0', async () => {
    const t = await dmTicket('da', 'db');
    expect(t.status).toBe(200);
    expect(t.body.room).toBe(0);
    const a = await Client.open(t.body);
    expect(a.hello.room).toBe(0);
    const r1 = await a.ask({ t: 'send', text: 'ê bạn ơi' });
    expect(r1.t).toBe('msg');
    const m1 = (r1 as Extract<ChatServerMsg, { t: 'msg' }>).message;
    expect(m1.channel).toBe('dm');
    expect(m1.id).toMatch(/^dm\.\d+\.da~db$/);
    await a.ask({ t: 'send', text: 'trả lời đi' });
    let threads = (await api<DmThread[]>('db', 'GET', '/dm')).body;
    expect(threads[0]).toMatchObject({ with: { playerId: 'da', name: 'Đào' }, unread: 2 });
    expect(threads[0]!.last?.text).toBe('trả lời đi');
    expect((await api<DmThread[]>('da', 'GET', '/dm')).body[0]).toMatchObject({ with: { playerId: 'db' }, unread: 0 });

    const b = await Client.open((await dmTicket('db', 'da')).body);
    expect(b.hello.messages.map(m => m.text)).toEqual(['ê bạn ơi', 'trả lời đi']);
    expect(b.hello.online).toBe(2);
    threads = (await api<DmThread[]>('db', 'GET', '/dm')).body;
    expect(threads[0]!.unread).toBe(0);
    // Người nhận đang mở: không tăng chưa đọc.
    await sleep(50);
    await a.ask({ t: 'send', text: 'thấy chưa' });
    await b.wait(x => x.t === 'msg' && x.message.text === 'thấy chưa');
    expect((await api<DmThread[]>('db', 'GET', '/dm')).body[0]!.unread).toBe(0);
    // Báo cáo tin riêng: chỉ người trong cặp.
    expect((await api('db', 'POST', '/chat/report', { id: m1.id, channel: 'dm', reason: 'abuse' })).body).toEqual({ ok: true });
    expect((await api('dc', 'POST', '/chat/report', { id: m1.id, channel: 'dm', reason: 'abuse' })).status).toBe(403);
    // Admin xóa tin riêng.
    expect((await api('x', 'DELETE', `/admin/chat/dm/${encodeURIComponent(m1.id)}`)).body).toEqual({ ok: true });
    await b.wait(x => x.t === 'deleted' && x.id === m1.id);
    a.close();
    b.close();
  });

  it('chặn nhau thì không cấp vé; socket đang mở bị báo lỗi và đóng 4001', async () => {
    const c = await Client.open((await dmTicket('dc', 'dd')).body);
    await db('INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES (?1, ?2, ?3)', 'dd', 'dc', Date.now());
    const r = await c.ask({ t: 'send', text: 'alo' });
    expect(r).toMatchObject({ t: 'error', error: 'Không nhắn được cho người này' });
    for (let i = 0; i < 100 && !c.closed; i++) await sleep(20);
    expect(c.closed?.code).toBe(4001);
    const t = await dmTicket('dc', 'dd');
    expect(t.status).toBe(403);
  });
});

// Hai cụm

describe('hai cụm không lẫn phòng chat', () => {
  /** Gọi route chat với cụm (header X-World của test/chat-worker.ts). */
  async function apiW<T>(who: string, world: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: T & { error?: string } }> {
    const res = await server.fetch(`/v1${path}`, {
      method, headers: { 'X-Player': who, 'X-World': world, 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    return { status: res.status, body: (await res.json()) as T & { error?: string } };
  }

  it('phòng 1 của cụm s1 riêng với phòng 1 Alpha: tin, Hệ Thống, báo cáo, sổ world_objects', async () => {
    for (const c of clients) c.close();
    await sleep(300);
    await seed([{ id: 'wa_alpha', name: 'Alpha Một', cleared: 50 }, { id: 'ws_s1', name: 'Sờ Một', cleared: 50 }, { id: 'ws_s1b', name: 'Sờ Hai', cleared: 50 }]);
    const tA = await apiW<ChatTicket>('wa_alpha', '', 'POST', '/chat/ticket');
    const tS = await apiW<ChatTicket>('ws_s1', 's1', 'POST', '/chat/ticket');
    const tS2 = await apiW<ChatTicket>('ws_s1b', 's1', 'POST', '/chat/ticket');
    expect([tA.body.room, tS.body.room, tS2.body.room]).toEqual([1, 1, 1]);
    const a = await Client.open(tA.body);
    const s = await Client.open(tS.body);
    const s2 = await Client.open(tS2.body);
    // Phòng 1 của s1 chỉ có người s1.
    expect(s2.hello.online).toBe(2);
    const r = await s.ask({ t: 'send', text: 'chào cụm mới' });
    expect(r.t).toBe('msg');
    const m = (r as Extract<ChatServerMsg, { t: 'msg' }>).message;
    await s2.wait(x => x.t === 'msg' && x.message.id === m.id);
    await sleep(200);
    expect(a.msgs().some(x => x.text === 'chào cụm mới')).toBe(false);
    // Tin gần nhất theo cụm.
    const recentS = await apiW<{ messages: ChatMessage[] }>('ws_s1b', 's1', 'GET', '/chat/recent?channel=world');
    expect(recentS.body.messages.some(x => x.id === m.id)).toBe(true);
    const recentA = await apiW<{ messages: ChatMessage[] }>('wa_alpha', '', 'GET', '/chat/recent?channel=world');
    expect(recentA.body.messages.some(x => x.text === 'chào cụm mới')).toBe(false);
    // Hub của s1 có giới hạn Hệ Thống riêng: Alpha đã xếp hàng ở ca trước, s1 vẫn gửi ngay và chỉ tới phòng s1.
    const ev = { kind: 'arena_top10', playerId: 'ws_s1', name: 'Cụm Mới Leo', rank: 3 };
    expect(await post('/sysevent?world=s1', { ev })).toBe('sent');
    await s.wait(x => x.t === 'msg' && x.message.channel === 'system' && !!x.message.text?.includes('Cụm Mới Leo'));
    await sleep(200);
    expect(a.msgs().some(x => !!x.text?.includes('Cụm Mới Leo'))).toBe(false);
    // Báo cáo tin của s1: tìm tin trong phòng s1, ghi world_id.
    expect((await apiW('ws_s1b', 's1', 'POST', '/chat/report', { id: m.id, channel: 'world', reason: 'spam' })).body).toEqual({ ok: true });
    const rows = await db<{ world_id: string }>('SELECT world_id FROM chat_reports WHERE reporter_id = ?1', 'ws_s1b');
    expect(rows).toEqual([{ world_id: 's1' }]);
    // Cùng id tin gửi từ Alpha tra phòng 1 Alpha: không thấy, hoặc là tin khác của Alpha và ghi cụm ''.
    const wrong = await apiW('wa_alpha', '', 'POST', '/chat/report', { id: m.id, channel: 'world', reason: 'spam' });
    const mine = await db<{ world_id: string; json: string }>('SELECT world_id, json FROM chat_reports WHERE reporter_id = ?1', 'wa_alpha');
    if (wrong.status === 404) expect(mine).toEqual([]);
    else expect(mine.map(x => [x.world_id, (JSON.parse(x.json) as ChatMessage).text === 'chào cụm mới'])).toEqual([['', false]]);
    // Sổ DO thế giới.
    const objs = await db<{ world_id: string; name: string }>("SELECT world_id, name FROM world_objects WHERE ns = 'WORLD_CHAT' ORDER BY name");
    expect(objs).toContainEqual({ world_id: 's1', name: 's1/room:1' });
    expect(objs).toContainEqual({ world_id: '', name: 'room:1' });
    // Thẻ người chơi ghi server_id theo cụm của người gọi.
    const card = await db<{ server_id: string }>('SELECT server_id FROM player_card WHERE player_id = ?1', 'ws_s1');
    expect(card).toEqual([{ server_id: 's1' }]);
    a.close();
    s.close();
    s2.close();
  });
});

// Sticker Tiệm Meme, cờ hiệu và câu chào trên thẻ, đội qua ải

describe('Sticker Tiệm Meme', () => {
  it('có mới gửi được, đi dưới dạng chữ thay thế kèm sticker, chung giới hạn tốc độ', async () => {
    await seed([{ id: 'sa', name: 'Có Sticker', cleared: 40, items: { stk_mat_ma: 1 } }, { id: 'sb', name: 'Tay Trắng', cleared: 40 }]);
    const a = await join('sa');
    const b = await join('sb');
    const ok = (await a.ask({ t: 'sticker', sticker: 'mat_ma' })) as Extract<ChatServerMsg, { t: 'msg' }>;
    expect(ok.message).toMatchObject({ kind: 'text', text: '[Sticker] Mất Mã Rồi', sticker: 'mat_ma', playerId: 'sa' });
    expect(await a.ask({ t: 'sticker', sticker: 'mat_ma' })).toMatchObject({ t: 'error', retryAt: expect.any(Number) });
    expect(await b.ask({ t: 'sticker', sticker: 'mat_ma' })).toMatchObject({ t: 'error', error: 'Chưa có sticker này, ghé Tiệm Meme nhé' });
    expect(await b.ask({ t: 'sticker', sticker: 'khong_co' })).toMatchObject({ t: 'error', error: 'Sticker không có' });
    // Tin chữ thường không gắn được sticker.
    const fake = (await b.ask({ t: 'send', text: 'chào', sticker: 'mat_ma' })) as Extract<ChatServerMsg, { t: 'msg' }>;
    expect(fake.message.sticker).toBeUndefined();
    a.close();
    b.close();
  });

  it('chat riêng: cùng luật sở hữu', async () => {
    await db("INSERT INTO friends (player_id, friend_id, since) VALUES ('sa', 'sb', 1), ('sb', 'sa', 1)");
    const a = await Client.open((await dmTicket('sa', 'sb')).body);
    const b = await Client.open((await dmTicket('sb', 'sa')).body);
    expect(await a.ask({ t: 'sticker', sticker: 'mat_ma' })).toMatchObject({ t: 'msg', message: { kind: 'text', sticker: 'mat_ma' } });
    expect(await b.ask({ t: 'sticker', sticker: 'mat_ma' })).toMatchObject({ t: 'error' });
    expect(await b.ask({ t: 'sticker', sticker: 'cuoi_lan' })).toMatchObject({ t: 'msg', message: { kind: 'sticker' } });
    a.close();
    b.close();
  });
});

const EMPTY = { reward: [], cost: [] };
const hook = (name: string, which: string, cmd: unknown, before: PlayerState, after: PlayerState, world = '') =>
  post(`/hook?name=${name}&hook=${which}&world=${world}`, { cmd, before, after, result: EMPTY });

describe('Thẻ người chơi có cờ hiệu, câu chào', () => {
  it('ghi khi đang đeo và còn sở hữu; chặn thì không xem được đội ở bạn bè lẫn bảng xếp hạng', async () => {
    const s = freshState(0);
    const on = { ...s, campaign: { ...s.campaign, cleared: 40 }, items: { ...s.items, co_tra_sua: 1 }, meme: { flag: 'tra_sua', greeting: 'moi_tra' } };
    await hook('ca', 'friends', { kind: 'daily_reset' }, s, on);
    await hook('cb', 'friends', { kind: 'daily_reset' }, s, { ...on, meme: {} });
    const seen = (await api<{ card: { flag?: string; greeting?: string } }>('cb', 'GET', '/friends/team/ca')).body;
    expect(seen.card.flag).toBe('tra_sua');
    expect(seen.card.greeting).toBeUndefined();
    expect((await api<{ card: { flag?: string } }>('ca', 'GET', '/friends/team/cb')).body.card).not.toHaveProperty('flag');
    await db("INSERT INTO friend_blocks (player_id, blocked_id, at) VALUES ('ca', 'cb', 1)");
    expect((await api('cb', 'GET', '/friends/team/ca')).status).toBe(404);
    expect((await api('cb', 'GET', '/board/power/team/ca')).status).toBe(404);
  });
});

describe('Đội qua ải nhiều nhất', () => {
  const base = freshState(0);
  const [h1, h2] = Object.keys(base.heroes) as [string, string];
  const win = (stage: number, slots: PlayerState['lineups']['campaign'], borrowed = false) => {
    const before = {
      ...base, campaign: { ...base.campaign, cleared: stage - 1 }, lineups: { ...base.lineups, campaign: slots },
      battle: { ...base.battle, session: { id: 'b1', spec: { mode: 'campaign', stage }, seed: 1, at: 1, expiresAt: 2, ...(borrowed ? { borrowed: {} } : {}) } }
    } as PlayerState;
    return [before, { ...before, campaign: { ...before.campaign, cleared: stage } }] as const;
  };
  const submit: Partial<Command> = { kind: 'submit_battle' };
  const top = async (stage: number, world = '') =>
    ((await (await server.fetch(`/v1/stages/${stage}/teams`, { headers: { 'X-Player': 'x', 'X-World': world } })).json()) as StageTeamsResponse).teams;
  const duo = [{ heroId: h1, cell: 0 }, { heroId: h2, cell: 4 }];

  it('đếm theo tập tướng trong cụm, mỗi người một dòng, nhớ tới hết ngày', async () => {
    expect(await top(20)).toEqual([]);
    await hook('p1', 'stage', submit, ...win(20, duo));
    await hook('p1', 'stage', submit, ...win(20, duo));
    await hook('p2', 'stage', submit, ...win(20, [{ heroId: h2, cell: 1 }, { heroId: h1, cell: 3 }]));
    await hook('p3', 'stage', submit, ...win(20, [{ heroId: h1, cell: 2 }]));
    await hook('p4', 'stage', submit, ...win(20, [{ heroId: h2, cell: 2 }]), 's9');
    const got = await top(20);
    expect(got.map(t => t.count)).toEqual([2, 1]);
    expect(got[0]!.code).toMatch(/^NXA/);
    expect((await top(20, 's9')).map(t => t.count)).toEqual([1]);
    await hook('p5', 'stage', submit, ...win(20, [{ heroId: h1, cell: 2 }]));
    expect(await top(20)).toEqual(got);
    await db("UPDATE stage_team_top SET day = '2020-01-01'");
    expect((await top(20)).map(t => t.count)).toEqual([2, 2]);
  });

  it('không ghi: đánh lại, mượn tướng, ải quá thấp, lệnh khác; ải lạ 404', async () => {
    const [b, a] = win(30, duo);
    await hook('q1', 'stage', submit, a, a);
    await hook('q1', 'stage', submit, ...win(30, duo, true));
    await hook('q1', 'stage', submit, ...win(5, duo));
    await hook('q1', 'stage', { kind: 'dev_set_cleared' }, b, a);
    expect(await db("SELECT * FROM stage_teams WHERE player_id = 'q1'")).toEqual([]);
    expect((await api('x', 'GET', '/stages/99999/teams')).status).toBe(404);
  });
});
