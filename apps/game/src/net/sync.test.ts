// Hàng đợi đồng bộ (net/sync.ts) với server giả: server chạy apply thật của @nxt/core bằng giờ và seed riêng, trả patch khi
// baseHash khớp, state đầy đủ khi lệch, chống lặp theo cmdId. fetch giả có thể tắt mạng, trả 401, làm hỏng patch.
import { describe, expect, it } from 'vitest';
import { apply, CONTENT_STALE, CONTENT_STALE_TEXT, dayKey, defaultContent, diffState, freshState, loginStatus, makeCtx, stateHash } from '@nxt/core';
import type { CmdRequest, CmdResponse, Command, PlayerState } from '@nxt/core';
import { ApiError, createApi, guestLogin } from './api';
import type { FetchFn, Session } from './api';
import { CONTENT_KEY, LINKED_EXPIRED, LINKED_KEY, NEED_NET, NET_FAIL, QUEUE_KEY, SESSION_KEY, SUBMIT_KEY, Syncer, cmdCtx } from './sync';
import type { NetStatus, PendingSubmit } from './sync';
import type { ApplyResult } from '@nxt/core';
import { fromB64url, guestBody, guestMessage, resetDeviceCache, toB64url } from './device';

const T0 = Date.UTC(2026, 10, 4, 3, 0, 0);
const BASE = 'http://api.test';

class MemStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

interface FakeServer {
  state: PlayerState;
  now: number;
  online: boolean;
  trustDev: boolean;
  /** Làm hỏng patch lần gửi tới (để client phải lấy state đầy đủ). */
  badPatch: boolean;
  /** Token đang còn hiệu lực; khác thì 401. */
  token: string;
  contentVersion: string;
  /** Version nội dung PlayerActor đang dùng; lệnh kèm version khác thì trả content_stale. Rỗng là không so. */
  contentActive: string;
  calls: string[];
  cmds: CmdRequest[];
  fulls: number;
  fetch: FetchFn;
}

function json(x: unknown, status = 200): Response {
  return new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
}

function fakeServer(start: PlayerState = freshState(T0)): FakeServer {
  const done = new Map<string, CmdResponse>();
  let logins = 0;
  const srv: FakeServer = {
    state: start, now: T0 + 5 * 60000, online: true, trustDev: true, badPatch: false, token: 'tok1', contentVersion: '', contentActive: '',
    calls: [], cmds: [], fulls: 0,
    fetch: async (url, init) => {
      if (!srv.online) throw new TypeError('Failed to fetch');
      const u = new URL(url);
      srv.calls.push(u.pathname);
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      const authed = auth === `Bearer ${srv.token}`;
      switch (u.pathname) {
        case '/v1/auth/guest': {
          logins++;
          srv.token = `tok${logins}`;
          return json({ token: srv.token, expiresAt: T0 + 30 * 86400000, playerId: 'p1' });
        }
        case '/v1/state':
          if (!authed) return json({ error: 'Chưa đăng nhập' }, 401);
          return json({ state: srv.state, hash: stateHash(srv.state), serverNow: srv.now });
        case '/v1/content':
          return json({ version: srv.contentVersion, changed: srv.contentVersion !== u.searchParams.get('have') });
        case '/v1/cmd': {
          if (!authed) return json({ error: 'Chưa đăng nhập' }, 401);
          const req = JSON.parse(String(init?.body)) as CmdRequest;
          srv.cmds.push(req);
          if (srv.contentActive && req.content !== undefined && req.content !== srv.contentActive) {
            return json({ ok: false, cmdId: req.cmdId, error: CONTENT_STALE_TEXT, hash: stateHash(srv.state), code: CONTENT_STALE, content: srv.contentActive, serverNow: srv.now });
          }
          const old = done.get(req.cmdId);
          if (old) return json({ ...old, serverNow: srv.now });
          srv.now += 1000;
          const before = srv.state;
          const r = apply(before, req.cmd, makeCtx(srv.now, srv.now ^ 0x5bd1e995, srv.trustDev));
          let res: CmdResponse;
          if (!r.ok) res = { ok: false, cmdId: req.cmdId, error: r.error, hash: stateHash(before) };
          else {
            srv.state = r.state;
            const hash = stateHash(r.state);
            if (req.baseHash === stateHash(before)) {
              const patch = diffState(before, r.state);
              if (srv.badPatch) { srv.badPatch = false; patch.push({ p: ['items', 'vang'], v: 1 }); }
              res = { ok: true, cmdId: req.cmdId, result: r.result, hash, patch };
            } else {
              srv.fulls++;
              res = { ok: true, cmdId: req.cmdId, result: r.result, hash, state: r.state };
            }
          }
          done.set(req.cmdId, res);
          return json({ ...res, serverNow: srv.now });
        }
      }
      return json({ error: 'Không có route' }, 404);
    }
  };
  return srv;
}

/** Client giả: state như store, dispatch như store.dispatch (apply cục bộ rồi enqueue). */
function client(srv: FakeServer, opts: {
  storage?: Storage; local?: PlayerState; dev?: boolean; bundled?: string; activeContent?: string;
  onSubmit?: (p: PendingSubmit, r: ApplyResult) => void; submitTtl?: number;
} = {}) {
  const storage = opts.storage ?? new MemStorage();
  const statuses: NetStatus[] = [];
  const timers: Array<{ fn: () => void; ms: number; dead: boolean }> = [];
  const content: Array<string | null> = [];
  const stale: string[] = [];
  const api = createApi(BASE, (u, i) => srv.fetch(u, i));
  const c = {
    state: opts.local ?? freshState(T0),
    now: T0 + 60000,
    /** Giờ máy (wallNow của Syncer); test đổi để giả lập chỉnh giờ máy. */
    wall: T0,
    storage,
    statuses,
    timers,
    content,
    stale,
    sy: null as unknown as Syncer,
    dispatch(cmd: Command) {
      c.now += 500;
      const ctx = { now: c.now, seed: c.now & 0xffff };
      const r = apply(c.state, cmd, cmdCtx(ctx, opts.dev ?? true));
      if (r.ok) {
        c.state = r.state;
        c.sy.enqueue(cmd, ctx, r.state);
      }
      return r;
    },
    /** Chạy hết các hẹn giờ backoff đang chờ; hẹn giờ dài (hết giờ chờ của lệnh chờ server) chỉ chạy khi all. */
    fireTimers(all = false) {
      for (const t of timers.splice(0)) {
        if (!all && t.ms >= 20000) timers.push(t);
        else if (!t.dead) t.fn();
      }
    }
  };
  c.sy = new Syncer({
    api,
    storage,
    login: async (): Promise<Session> => api.guestLogin({ deviceId: 'd', publicKey: 'k', ts: 0, sig: 's' }),
    dev: opts.dev ?? true,
    onStatus: s => statuses.push(s),
    onContent: v => content.push(v),
    ...(opts.bundled ? { bundledContent: opts.bundled } : {}),
    ...(opts.activeContent ? { activeContent: () => opts.activeContent!, onContentStale: (v: string) => stale.push(v) } : {}),
    wallNow: () => c.wall,
    random: () => 0.5,
    setTimer: (fn, ms) => { const t = { fn, ms, dead: false }; timers.push(t); return t; },
    clearTimer: t => { (t as { dead: boolean }).dead = true; },
    offline: () => !srv.online,
    ...(opts.onSubmit ? { onSubmitResult: opts.onSubmit } : {}),
    ...(opts.submitTtl !== undefined ? { submitTtl: opts.submitTtl } : {})
  });
  return c;
}

const tick = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const gold = (s: PlayerState) => s.items['vang'] ?? 0;
const hooks = (c: ReturnType<typeof client>) => ({ getState: () => c.state, replaceState: (s: PlayerState) => { c.state = s; } });

describe('net/sync: mở app', () => {
  it('đăng nhập khách, lấy state server thay save máy (sửa vàng trong save không ăn)', async () => {
    const srv = fakeServer();
    const tampered = { ...freshState(T0), items: { ...freshState(T0).items, vang: 9_999_999 } };
    const c = client(srv, { local: tampered });
    await c.sy.start(hooks(c));
    expect(gold(c.state)).toBe(gold(srv.state));
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(c.sy.status).toBe('online');
    expect(srv.calls.slice(0, 2)).toEqual(['/v1/auth/guest', '/v1/state']);
    expect(c.sy.serverOffset).toBe(srv.now - T0);
  });

  it('dùng lại phiên đã lưu, 401 thì đăng nhập lại', async () => {
    const srv = fakeServer();
    const c = client(srv);
    c.storage.setItem(SESSION_KEY, JSON.stringify({ token: 'cu', expiresAt: T0 + 20 * 86400000, playerId: 'p1' }));
    await c.sy.start(hooks(c));
    expect(srv.calls).toEqual(['/v1/state', '/v1/auth/guest', '/v1/state', '/v1/content']);
    expect(c.sy.session?.token).toBe(srv.token);
    expect(JSON.parse(c.storage.getItem(SESSION_KEY)!).token).toBe(srv.token);
  });

  it('bản nội dung: lần đầu chỉ ghi nhớ, version khác thì báo, nhận thì ghi version mới', async () => {
    const srv = fakeServer();
    srv.contentVersion = 'v1';
    const c = client(srv);
    await c.sy.start(hooks(c));
    await tick();
    expect(c.storage.getItem(CONTENT_KEY)).toBe('v1');
    expect(c.content).toEqual([]);
    srv.contentVersion = 'v2';
    await c.sy.checkContent();
    expect(c.content).toEqual(['v2']);
    c.sy.acceptContent();
    expect(c.storage.getItem(CONTENT_KEY)).toBe('v2');
    expect(c.content).toEqual(['v2', null]);
  });

  it('bản nội dung có version đóng gói: khớp máy chủ thì không báo kể cả lần đầu, khác thì báo, đã nhận thì không báo lại', async () => {
    const srv = fakeServer();
    srv.contentVersion = 'v2';
    const st = new MemStorage();
    st.setItem(CONTENT_KEY, 'v1');
    const c = client(srv, { storage: st, bundled: 'v2' });
    await c.sy.start(hooks(c));
    await tick();
    expect(c.content).toEqual([]);
    expect(st.getItem(CONTENT_KEY)).toBe('v2');

    // Bản build cũ (v2), máy chủ đã lên v3, máy chưa thấy v3 bao giờ: báo ngay cả lần đầu.
    srv.contentVersion = 'v3';
    const st2 = new MemStorage();
    const old = client(srv, { storage: st2, bundled: 'v2' });
    await old.sy.start(hooks(old));
    await tick();
    expect(old.content).toEqual(['v3']);
    old.sy.acceptContent();
    // Tải lại mà code vẫn v2 (bản native): không báo lại v3.
    const again = client(srv, { storage: st2, bundled: 'v2' });
    await again.sy.start(hooks(again));
    await tick();
    expect(again.content).toEqual([]);
  });
});

describe('net/sync: nội dung lệch máy chủ', () => {
  it('lệnh kèm version nội dung; server trả content_stale thì giữ lệnh, dừng gửi, báo app; tải lại với bản mới gửi lại cùng cmdId', async () => {
    const srv = fakeServer();
    srv.contentActive = 'v2';
    const storage = new MemStorage();
    const c = client(srv, { storage, activeContent: 'v1' });
    await c.sy.start(hooks(c));
    const before = stateHash(srv.state);
    c.dispatch({ kind: 'set_speed', speed: 2 });
    await tick();
    expect(srv.cmds).toHaveLength(1);
    expect(srv.cmds[0]!.content).toBe('v1');
    expect(stateHash(srv.state)).toBe(before);
    expect(c.stale).toEqual(['v2']);
    expect(c.sy.staleContent).toBe('v2');
    expect(c.sy.status).toBe('error');
    expect(c.sy.queue).toHaveLength(1);
    expect(JSON.parse(storage.getItem(QUEUE_KEY)!)).toHaveLength(1);
    // Đã lệch thì không gửi thêm; lệnh chờ server báo câu tải lại ngay.
    c.dispatch({ kind: 'set_speed', speed: 1 });
    await tick();
    expect(srv.cmds).toHaveLength(1);
    expect(await c.sy.request({ kind: 'claim_idle' })).toEqual({ ok: false, error: CONTENT_STALE_TEXT });

    // Tải lại game: nội dung mới, hàng đợi đọc lại từ máy, gửi lại đúng cmdId cũ.
    const again = client(srv, { storage, activeContent: 'v2' });
    await again.sy.start(hooks(again));
    await tick();
    expect(srv.cmds.slice(1).map(r => r.cmdId)).toEqual([srv.cmds[0]!.cmdId, expect.any(String)]);
    expect(srv.cmds.slice(1).every(r => r.content === 'v2')).toBe(true);
    expect(again.sy.queue).toHaveLength(0);
    expect(again.stale).toEqual([]);
    expect(stateHash(again.state)).toBe(stateHash(srv.state));
  });

  it('có version nội dung đang dùng: so version máy chủ với bản đang dùng thay bản build', async () => {
    const srv = fakeServer();
    srv.contentVersion = 'v5';
    const c = client(srv, { activeContent: 'v5', bundled: 'v1' });
    await c.sy.start(hooks(c));
    await tick();
    expect(c.content).toEqual([]);
    srv.contentVersion = 'v6';
    await c.sy.checkContent();
    expect(c.content).toEqual(['v6']);
  });
});

describe('net/sync: gửi lệnh', () => {
  it('lệnh khớp: server trả patch, client không phải lấy state đầy đủ', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    c.dispatch({ kind: 'set_speed', speed: 2 });
    await tick();
    expect(srv.cmds).toHaveLength(1);
    expect(srv.cmds[0]!.baseHash).toBe(stateHash(freshState(T0)));
    expect(srv.state.settings.speed).toBe(2);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(c.sy.confirmedHash).toBe(stateHash(srv.state));
    expect(srv.calls.filter(p => p === '/v1/state')).toHaveLength(1);
    expect(c.sy.queue).toHaveLength(0);
    expect(c.storage.getItem(QUEUE_KEY)).toBeNull();
    expect(c.sy.status).toBe('online');
  });

  it('lệnh theo giờ: kết quả server khác bản lạc quan thì client nhận bản server', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    c.dispatch({ kind: 'claim_idle' });
    const optimistic = c.state;
    await tick();
    expect(c.state.idle.lastClaimAt).toBe(srv.state.idle.lastClaimAt);
    expect(c.state.idle.lastClaimAt).not.toBe(optimistic.idle.lastClaimAt);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
  });

  it('chuỗi lệnh lệch giữa chừng: lệnh sau gửi baseHash theo state server mới, không cần state đầy đủ', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    srv.online = false;
    c.dispatch({ kind: 'claim_idle' });
    c.dispatch({ kind: 'set_speed', speed: 3 });
    c.dispatch({ kind: 'set_auto', auto: !c.state.settings.auto });
    c.dispatch({ kind: 'dev_grant', reward: [{ item: 'vang', qty: 500 }] });
    await tick();
    expect(c.sy.status).toBe('pending');
    expect(JSON.parse(c.storage.getItem(QUEUE_KEY)!)).toHaveLength(4);
    srv.online = true;
    c.sy.wake();
    await tick();
    expect(srv.cmds.map(r => r.cmd.kind)).toEqual(['claim_idle', 'set_speed', 'set_auto', 'dev_grant']);
    expect(srv.fulls).toBe(0);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(c.sy.queue).toHaveLength(0);
    expect(c.sy.status).toBe('online');
  });

  it('mất mạng: giữ hàng đợi, thử lại theo backoff tăng dần, có mạng thì gửi tiếp', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    srv.online = false;
    c.dispatch({ kind: 'set_speed', speed: 2 });
    await tick();
    expect(c.timers.map(t => t.ms)).toEqual([1000]);
    c.fireTimers();
    await tick();
    expect(c.timers.map(t => t.ms)).toEqual([2000]);
    c.fireTimers();
    await tick();
    expect(c.timers.map(t => t.ms)).toEqual([4000]);
    expect(c.state.settings.speed).toBe(2);
    srv.online = true;
    c.fireTimers();
    await tick();
    expect(srv.state.settings.speed).toBe(2);
    expect(c.sy.queue).toHaveLength(0);
    expect(c.timers).toHaveLength(0);
  });

  it('lệnh server từ chối: bỏ lệnh, nhận state server, báo lỗi', async () => {
    const srv = fakeServer();
    srv.trustDev = false;
    const c = client(srv);
    await c.sy.start(hooks(c));
    const g = gold(c.state);
    c.dispatch({ kind: 'dev_grant', reward: [{ item: 'vang', qty: 1000 }] });
    expect(gold(c.state)).toBe(g + 1000);
    c.dispatch({ kind: 'set_speed', speed: 2 });
    await tick();
    expect(gold(c.state)).toBe(g);
    expect(c.state.settings.speed).toBe(2);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(c.statuses).toContain('error');
    expect(c.sy.queue).toHaveLength(0);
  });

  it('patch vá ra hash lệch: lấy state đầy đủ', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    srv.badPatch = true;
    c.dispatch({ kind: 'set_speed', speed: 2 });
    await tick();
    expect(srv.calls.filter(p => p === '/v1/state')).toHaveLength(2);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
  });

  it('mất mạng sau khi server đã chạy lệnh: gửi lại cùng cmdId, server không chạy hai lần', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    const real = srv.fetch;
    let drop = true;
    srv.fetch = async (u, i) => {
      const r = await real(u, i);
      if (drop && u.endsWith('/v1/cmd')) { drop = false; throw new TypeError('mất kết nối giữa chừng'); }
      return r;
    };
    const c2 = client(srv, { storage: c.storage });
    await c2.sy.start(hooks(c2));
    const g = gold(c2.state);
    c2.dispatch({ kind: 'dev_grant', reward: [{ item: 'vang', qty: 70 }] });
    await tick();
    c2.fireTimers();
    await tick();
    expect(srv.cmds).toHaveLength(2);
    expect(srv.cmds[0]!.cmdId).toBe(srv.cmds[1]!.cmdId);
    expect(gold(srv.state)).toBe(g + 70);
    expect(stateHash(c2.state)).toBe(stateHash(srv.state));
  });

  it('hàng đợi lưu qua lần tải trang: mở lại thì chạy lại lên state server rồi gửi', async () => {
    const srv = fakeServer();
    const storage = new MemStorage();
    const a = client(srv, { storage });
    srv.online = false;
    void a.sy.start(hooks(a));
    await tick();
    a.dispatch({ kind: 'set_speed', speed: 3 });
    a.dispatch({ kind: 'dev_grant', reward: [{ item: 'vang', qty: 40 }] });
    expect(JSON.parse(storage.getItem(QUEUE_KEY)!)).toHaveLength(2);
    expect(srv.cmds).toHaveLength(0);

    srv.online = true;
    const g = gold(srv.state);
    const b = client(srv, { storage, local: a.state });
    await b.sy.start(hooks(b));
    await tick();
    expect(srv.cmds.map(r => r.cmd.kind)).toEqual(['set_speed', 'dev_grant']);
    expect(gold(srv.state)).toBe(g + 40);
    expect(srv.state.settings.speed).toBe(3);
    expect(stateHash(b.state)).toBe(stateHash(srv.state));
    expect(storage.getItem(QUEUE_KEY)).toBeNull();
  });

  it('bản không phải dev: lệnh dev_* không gửi lên', async () => {
    const srv = fakeServer();
    const c = client(srv, { dev: false });
    await c.sy.start(hooks(c));
    c.sy.enqueue({ kind: 'dev_grant', reward: [{ item: 'vang', qty: 1 }] }, { now: T0, seed: 1 }, c.state);
    await tick();
    expect(srv.cmds).toHaveLength(0);
    expect(c.sy.queue).toHaveLength(0);
  });
});

const HOUR = 3600 * 1000;
const PULL: Command = { kind: 'gacha_pull', banner: 'thienthu', count: 10, pay: 'ticket' };
const tickets = (s: PlayerState) => s.items['phu_thienthu'] ?? 0;
/** State đầu có vé chiêu mộ (cả server và máy). */
// Chiêu Mộ mở ở ải 10 (luồng người mới) nên state quay gacha đặt sẵn đã qua ải 10.
const withTickets = (n: number): PlayerState => {
  const s = freshState(T0);
  return { ...s, campaign: { ...s.campaign, cleared: 10 }, items: { ...s.items, phu_thienthu: n } };
};

/** Như store.dispatch: chạy lạc quan với giờ đã chỉnh theo server (gameNow). */
function dispatchSynced(c: ReturnType<typeof client>, cmd: Command) {
  const ctx = { now: c.sy.syncedNow(), seed: 99 };
  const r = apply(c.state, cmd, cmdCtx(ctx, true));
  if (r.ok) { c.state = r.state; c.sy.enqueue(cmd, ctx, r.state); }
  return r;
}

describe('net/sync: lệnh chờ server (SERVER_RESOLVED)', () => {
  it('gacha: không chạy trước ở máy, kết quả và state là của server', async () => {
    const srv = fakeServer(withTickets(30));
    const c = client(srv, { local: withTickets(30) });
    await c.sy.start(hooks(c));
    const p = c.sy.request(PULL);
    expect(tickets(c.state)).toBe(30); // chưa trừ vé ở máy trong lúc chờ
    const r = await p;
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.gacha).toHaveLength(10);
    expect(tickets(c.state)).toBe(20);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(stableHeroes(r.state)).toEqual(stableHeroes(srv.state));
    expect(c.storage.getItem(QUEUE_KEY)).toBeNull(); // lệnh chờ không lưu
    expect(c.statuses).not.toContain('error');
  });

  it('giữ thứ tự với lệnh lạc quan: gửi sau lệnh đang chờ, lệnh bấm sau chạy lại lên state server', async () => {
    const srv = fakeServer(withTickets(30));
    const c = client(srv, { local: withTickets(30) });
    await c.sy.start(hooks(c));
    c.dispatch({ kind: 'set_speed', speed: 2 });
    const p = c.sy.request(PULL);
    c.dispatch({ kind: 'set_speed', speed: 3 });
    const r = await p;
    await tick();
    expect(r.ok).toBe(true);
    expect(srv.cmds.map(x => x.cmd.kind)).toEqual(['set_speed', 'gacha_pull', 'set_speed']);
    expect(c.state.settings.speed).toBe(3);
    expect(tickets(c.state)).toBe(20);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(srv.fulls).toBe(0);
  });

  it('server từ chối: trả lỗi của server, state không đổi', async () => {
    const srv = fakeServer(withTickets(5));
    const c = client(srv, { local: withTickets(5) });
    await c.sy.start(hooks(c));
    const r = await c.sy.request(PULL);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/Không đủ|vé|phu_thienthu/);
    expect(tickets(c.state)).toBe(5);
    expect(c.sy.queue).toHaveLength(0);
  });

  it('mất mạng sẵn: báo cần mạng ngay, không gửi gì', async () => {
    const srv = fakeServer(withTickets(30));
    const c = client(srv, { local: withTickets(30) });
    await c.sy.start(hooks(c));
    srv.online = false;
    const r = await c.sy.request(PULL);
    expect(r).toEqual({ ok: false, error: NEED_NET });
    expect(srv.cmds).toHaveLength(0);
    expect(c.sy.queue).toHaveLength(0);
  });

  it('lỗi mạng giữa chừng: thử lại vài lần rồi báo lỗi; gọi lại cùng lệnh dùng lại cmdId, server không quay lần hai', async () => {
    const srv = fakeServer(withTickets(30));
    const c = client(srv, { local: withTickets(30) });
    await c.sy.start(hooks(c));
    const real = srv.fetch;
    let drops = 3;
    srv.fetch = async (u, i) => {
      const r = await real(u, i); // server đã chạy lệnh, phản hồi mất trên đường về
      if (drops > 0 && u.endsWith('/v1/cmd')) { drops--; throw new TypeError('mất kết nối giữa chừng'); }
      return r;
    };
    const p = c.sy.request(PULL);
    for (let i = 0; i < 3; i++) { await tick(); c.fireTimers(); }
    const r = await p;
    expect(r).toEqual({ ok: false, error: NET_FAIL });
    expect(srv.cmds).toHaveLength(3);
    expect(new Set(srv.cmds.map(x => x.cmdId)).size).toBe(1);
    expect(tickets(srv.state)).toBe(20);
    expect(tickets(c.state)).toBe(30); // chưa biết kết quả

    c.fireTimers();
    await tick();
    const again = await c.sy.request(PULL);
    expect(again.ok).toBe(true);
    expect(srv.cmds.at(-1)!.cmdId).toBe(srv.cmds[0]!.cmdId);
    expect(tickets(srv.state)).toBe(20); // chỉ quay một lần
    expect(stateHash(c.state)).toBe(stateHash(srv.state));

    // Lần trước đã xong: gọi tiếp cùng lệnh là một lượt quay mới.
    const third = await c.sy.request(PULL);
    expect(third.ok).toBe(true);
    expect(srv.cmds.at(-1)!.cmdId).not.toBe(srv.cmds[0]!.cmdId);
    expect(tickets(srv.state)).toBe(10);
  });

  it('server treo quá lâu: hết giờ chờ báo lỗi, phản hồi tới muộn vẫn thay state', async () => {
    const srv = fakeServer(withTickets(30));
    const c = client(srv, { local: withTickets(30) });
    await c.sy.start(hooks(c));
    const real = srv.fetch;
    let release: () => void = () => {};
    const gate = new Promise<void>(r => { release = r; });
    srv.fetch = async (u, i) => {
      if (u.endsWith('/v1/cmd')) await gate;
      return real(u, i);
    };
    const p = c.sy.request(PULL);
    await tick();
    c.fireTimers(true);
    expect(await p).toEqual({ ok: false, error: NET_FAIL });
    release();
    await tick();
    expect(tickets(c.state)).toBe(20);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    // Bấm lại cùng lệnh: nhận kết quả của lần đã chạy, không trừ thêm vé.
    const again = await c.sy.request(PULL);
    expect(again.ok).toBe(true);
    expect(tickets(srv.state)).toBe(20);
  });
});

describe('net/sync: giờ server', () => {
  it('máy nhảy giờ tới 10 giờ: claim_idle lạc quan ra nhiều nhưng state server thay lại, giờ chỉnh theo server', async () => {
    const start: PlayerState = { ...freshState(T0), idle: { ...freshState(T0).idle, lastClaimAt: T0 - HOUR } };
    const srv = fakeServer(start);
    const c = client(srv, { local: start });
    await c.sy.start(hooks(c));
    expect(Math.abs(c.sy.syncedNow() - srv.now)).toBeLessThan(2000);

    c.wall = T0 + 10 * HOUR; // người chơi chỉnh giờ máy
    const r = dispatchSynced(c, { kind: 'claim_idle' });
    expect(r.ok).toBe(true);
    const localGold = gold(c.state);
    await tick();
    expect(gold(c.state)).toBeLessThan(localGold);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    expect(c.state.idle.lastClaimAt).toBe(srv.state.idle.lastClaimAt);
    // Phản hồi mang serverNow: giờ đã chỉnh về giờ server dù máy vẫn lệch.
    expect(Math.abs(c.sy.syncedNow() - srv.now)).toBeLessThan(2000);
    expect(c.sy.serverOffset).toBeLessThan(-9 * HOUR);
  });

  it('reset ngày theo giờ server: máy nhảy sang ngày mai không nhận được lịch đăng nhập ngày mai', async () => {
    const srv = fakeServer();
    const c = client(srv);
    await c.sy.start(hooks(c));
    expect(dispatchSynced(c, { kind: 'claim_login' }).ok).toBe(true);
    await tick();
    const day = srv.state.login.lastLoginDate;

    c.wall = T0 + 24 * HOUR;
    expect(dispatchSynced(c, { kind: 'claim_login' }).ok).toBe(true); // máy tưởng đã sang ngày
    await tick();
    expect(c.state.login.lastLoginDate).toBe(day);
    expect(c.state.login.day).toBe(1);
    expect(stateHash(c.state)).toBe(stateHash(srv.state));
    // Giờ đã chỉnh: ngày game là ngày của server, lệnh lạc quan kế tiếp bị chặn ngay ở máy.
    const ctx = { now: c.sy.syncedNow(), content: defaultContent() };
    expect(dayKey(ctx.now, ctx.content.economy.daily)).toBe(day);
    expect(loginStatus(c.state, ctx).canClaim).toBe(false);
    expect(dispatchSynced(c, { kind: 'claim_login' }).ok).toBe(false);
  });
});

function stableHeroes(s: PlayerState): string[] {
  return Object.keys(s.heroes).sort();
}

describe('net/device: ký đăng nhập khách', () => {
  it('đúng đặc tả auth: deviceId là băm của publicKey, chữ ký kiểm được, khóa giữ qua lần nạp, ts tăng ngặt', async () => {
    resetDeviceCache();
    const storage = new MemStorage();
    const a = await guestBody(storage, 123);
    resetDeviceCache();
    const b = await guestBody(storage, 100);
    expect(b.deviceId).toBe(a.deviceId);
    expect(b.publicKey).toBe(a.publicKey);
    expect(b.ts).toBe(124);
    expect(a.deviceId).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect(b.sig).toMatch(/^[A-Za-z0-9_-]{86}$/);
    const raw = fromB64url(a.publicKey);
    expect(toB64url(await crypto.subtle.digest('SHA-256', raw))).toBe(a.deviceId);
    const pub = await crypto.subtle.importKey('raw', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const msg = new TextEncoder().encode(`nxt-guest-v1\n${b.deviceId}\n${b.ts}`);
    expect(guestMessage(b.deviceId, b.ts)).toBe(`nxt-guest-v1\n${b.deviceId}\n${b.ts}`);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64url(b.sig), msg)).toBe(true);
  });

  it('server báo lệch giờ: ký lại theo serverNow, thử một lần', async () => {
    resetDeviceCache();
    const serverNow = Date.now() + 3_600_000;
    const seen: number[] = [];
    const fake = createApi(BASE, async (_u, init) => {
      const body = JSON.parse(String(init?.body)) as { ts: number };
      seen.push(body.ts);
      if (Math.abs(body.ts - serverNow) > 300000) return json({ error: 'Giờ máy lệch quá nhiều', code: 'clock_skew', serverNow }, 401);
      return json({ token: 't', expiresAt: serverNow + 1, playerId: 'p' });
    });
    const s = await guestLogin(fake, new MemStorage());
    expect(s.token).toBe('t');
    expect(seen).toHaveLength(2);
    expect(Math.abs(seen[1]! - serverNow)).toBeLessThan(5000);
    resetDeviceCache();
    const bad = createApi(BASE, async () => json({ error: 'Sai chữ ký', code: 'bad_signature' }, 401));
    await expect(guestLogin(bad, new MemStorage())).rejects.toBeInstanceOf(ApiError);
  });
});

describe('net/sync: phiên tài khoản đã liên kết hết hạn', () => {
  it('dừng hẳn, không đăng nhập khách, không thử lại; đăng nhập lại thì resume gửi tiếp hàng đợi', async () => {
    const srv = fakeServer();
    const c = client(srv);
    c.storage.setItem(LINKED_KEY, '1');
    await c.sy.start(hooks(c));
    expect(c.sy.status).toBe('expired');
    expect(c.statuses.at(-1)).toBe('expired');
    expect(srv.calls).not.toContain('/v1/auth/guest');
    expect(c.timers.filter(t => !t.dead)).toHaveLength(0);
    expect(await c.sy.request({ kind: 'claim_idle' })).toEqual({ ok: false, error: LINKED_EXPIRED });
    c.dispatch({ kind: 'set_speed', speed: 2 });
    await tick();
    expect(srv.cmds).toHaveLength(0);
    // Có mạng lại mà chưa đăng nhập: vẫn dừng.
    c.sy.wake();
    await tick();
    expect(c.sy.status).toBe('expired');

    // Đăng nhập lại (net/account.ts ghi phiên mới) rồi resume: kết nối, gửi lệnh đang chờ.
    c.storage.setItem(SESSION_KEY, JSON.stringify({ token: srv.token, expiresAt: T0 + 20 * 86400000, playerId: 'p1' }));
    c.sy.resume();
    await tick();
    expect(c.sy.status).toBe('online');
    expect(srv.cmds.map(r => r.cmd.kind)).toEqual(['set_speed']);
  });
});

describe('net/sync: nộp trận bền', () => {
  /** Server giả nhận submit_battle (thưởng 100 vàng, không đổi state) và chống lặp theo cmdId; ghi lại bản lưu máy lúc nhận. */
  function submitServer(storage: Storage) {
    const srv = fakeServer();
    const inner = srv.fetch;
    const runs = new Map<string, number>();
    const seen: Array<string | null> = [];
    srv.fetch = async (url, init) => {
      const u = new URL(url);
      if (u.pathname === '/v1/cmd' && srv.online) {
        const req = JSON.parse(String(init?.body)) as CmdRequest;
        if (req.cmd.kind === 'submit_battle' && req.cmd.battleId.startsWith('ok')) {
          srv.calls.push(u.pathname);
          srv.cmds.push(req);
          seen.push(storage.getItem(SUBMIT_KEY));
          runs.set(req.cmdId, (runs.get(req.cmdId) ?? 0) + 1);
          return json({ ok: true, cmdId: req.cmdId, result: { reward: [{ item: 'vang', qty: 100 }], cost: [], meta: { win: true } }, hash: stateHash(srv.state), patch: [], serverNow: srv.now });
        }
      }
      return inner(url, init);
    };
    return { srv, runs, seen };
  }
  const cmd = (battleId: string): Command => ({ kind: 'submit_battle', battleId, inputs: [], summary: { winner: 0, duration: 10, lost: 0, damage: 1 } });
  const stored = (st: Storage): PendingSubmit[] => JSON.parse(st.getItem(SUBMIT_KEY) ?? '[]') as PendingSubmit[];

  it('ghi lệnh trước lần gửi đầu, server nhận thì xóa bản ghi', async () => {
    const storage = new MemStorage();
    const { srv, seen } = submitServer(storage);
    const c = client(srv, { storage });
    await c.sy.start(hooks(c));
    const r = await c.sy.submit(cmd('ok-1'));
    expect(r.ok).toBe(true);
    expect(seen).toHaveLength(1);
    const before = JSON.parse(seen[0]!) as PendingSubmit[];
    expect(before).toHaveLength(1);
    expect(before[0]!.cmdId).toBe(srv.cmds[0]!.cmdId);
    expect(before[0]!.battleId).toBe('ok-1');
    expect(before[0]!.cmd).toEqual(cmd('ok-1'));
    expect(before[0]!.createdAt).toBe(T0);
    expect(storage.getItem(SUBMIT_KEY)).toBeNull();
  });

  it('server từ chối là câu trả lời dứt khoát: xóa bản ghi', async () => {
    const storage = new MemStorage();
    const { srv } = submitServer(storage);
    const c = client(srv, { storage });
    await c.sy.start(hooks(c));
    // Phiên trận không có ở server giả: core từ chối.
    const r = await c.sy.submit(cmd('khong-co'));
    expect(r.ok).toBe(false);
    expect(srv.cmds.map(x => x.cmd.kind)).toEqual(['submit_battle']);
    expect(storage.getItem(SUBMIT_KEY)).toBeNull();
  });

  it('lỗi mạng thì giữ bản ghi; bấm Gửi lại dùng lại cmdId; mở lại app gửi lại cùng cmdId, báo kết quả rồi xóa', async () => {
    const storage = new MemStorage();
    const { srv, runs } = submitServer(storage);
    const c = client(srv, { storage });
    await c.sy.start(hooks(c));
    srv.online = false;
    expect(await c.sy.submit(cmd('ok-2'))).toEqual({ ok: false, error: NEED_NET });
    expect(await c.sy.submit(cmd('ok-2'))).toEqual({ ok: false, error: NEED_NET });
    const kept = stored(storage);
    expect(kept).toHaveLength(1);
    const id = kept[0]!.cmdId;

    // Tắt app, mở lại sau 2 phút: kết nối xong thì gửi lại lệnh đã ghi, đúng cmdId cũ.
    srv.online = true;
    const late: Array<{ p: PendingSubmit; r: ApplyResult }> = [];
    const again = client(srv, { storage, onSubmit: (p, r) => late.push({ p, r }) });
    again.wall = T0 + 2 * 60000;
    await again.sy.start(hooks(again));
    await tick();
    expect(srv.cmds.map(x => x.cmdId)).toEqual([id]);
    expect(late).toHaveLength(1);
    expect(late[0]!.p.cmdId).toBe(id);
    expect(late[0]!.r.ok && late[0]!.r.result.reward).toEqual([{ item: 'vang', qty: 100 }]);
    expect(storage.getItem(SUBMIT_KEY)).toBeNull();

    // Gửi lại cùng cmdId lần nữa (bản ghi còn do lỗi giữa chừng): server trả kết quả cũ, chỉ chạy một lần.
    storage.setItem(SUBMIT_KEY, JSON.stringify(kept));
    const third = client(srv, { storage, onSubmit: (p, r) => late.push({ p, r }) });
    third.wall = T0 + 3 * 60000;
    await third.sy.start(hooks(third));
    await tick();
    expect(srv.cmds.map(x => x.cmdId)).toEqual([id, id]);
    expect(late).toHaveLength(2);
    expect(storage.getItem(SUBMIT_KEY)).toBeNull();
    expect(runs.get(id)).toBe(2);
  });

  it('lỗi mạng giữa chừng (server không trả lời): giữ bản ghi, có mạng lại thì gửi lại cùng cmdId', async () => {
    const storage = new MemStorage();
    const { srv } = submitServer(storage);
    const late: PendingSubmit[] = [];
    const c = client(srv, { storage, onSubmit: p => late.push(p) });
    await c.sy.start(hooks(c));
    const inner = srv.fetch;
    let drop = true;
    srv.fetch = async (url, init) => {
      if (drop && new URL(url).pathname === '/v1/cmd') throw new TypeError('Failed to fetch');
      return inner(url, init);
    };
    const p = c.sy.submit(cmd('ok-3'));
    for (let i = 0; i < 4; i++) { await tick(); c.fireTimers(); }
    const r = await p;
    expect(r).toEqual({ ok: false, error: NET_FAIL });
    const kept = stored(storage);
    expect(kept).toHaveLength(1);
    drop = false;
    c.sy.wake();
    for (let i = 0; i < 3; i++) { await tick(); c.fireTimers(); }
    expect(srv.cmds.map(x => x.cmdId)).toEqual([kept[0]!.cmdId]);
    expect(late.map(x => x.cmdId)).toEqual([kept[0]!.cmdId]);
    expect(storage.getItem(SUBMIT_KEY)).toBeNull();
  });

  it('bản ghi quá thời hạn phiên trận thì bỏ, không gửi lại', async () => {
    const storage = new MemStorage();
    const { srv } = submitServer(storage);
    const old: PendingSubmit = { cmdId: 'cu', cmd: cmd('ok-cu'), battleId: 'ok-cu', createdAt: T0 - 11 * 60000 };
    const fresh: PendingSubmit = { cmdId: 'moi', cmd: cmd('ok-moi'), battleId: 'ok-moi', createdAt: T0 - 60000 };
    storage.setItem(SUBMIT_KEY, JSON.stringify([old, fresh]));
    const c = client(srv, { storage, submitTtl: 10 * 60000 });
    await c.sy.start(hooks(c));
    await tick();
    expect(srv.cmds.map(x => x.cmdId)).toEqual(['moi']);
    expect(storage.getItem(SUBMIT_KEY)).toBeNull();
  });
});
