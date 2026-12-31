// Route máy chủ và nhân vật (net/servers.ts), header X-Role và khóa lưu máy theo nhân vật (net/role.ts),
// hàng đợi đồng bộ theo nhân vật và dừng khi server từ chối nhân vật (net/sync.ts).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freshState, ROLE_HEADER, stateHash } from '@nxt/core';
import { ApiError, authHeaders, createApi } from './api';
import type { FetchFn, Session } from './api';
import {
  activateRoles, clientServerExt, currentRole, noteRoleError, onRoleRejected, parseRole, roleExempt, roleHeaders, roleScopedKey,
  setCurrentRole
} from './role';
import type { StoredRole } from './role';
import { countdownText, createServersApi, normRoles, normServers, storedRoleOf, suggestFreeName } from './servers';
import type { RoleView } from './servers';
import { QUEUE_KEY, Syncer, cmdCtx } from './sync';

const BASE = 'http://api.test';
const T0 = Date.UTC(2026, 10, 6, 3, 0, 0);
const S: Session = { token: 'tok', expiresAt: T0 + 30 * 86_400_000, playerId: 'u1' };

class MemStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

function json(x: unknown, status = 200): Response {
  return new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Call { url: string; method: string; headers: Record<string, string>; body: unknown }

function recorder(reply: (c: Call) => Response): { fetch: FetchFn; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      const c: Call = {
        url, method: init?.method ?? 'GET', headers: { ...(init?.headers as Record<string, string> | undefined) },
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      };
      calls.push(c);
      return reply(c);
    }
  };
}

const ROLE: StoredRole = { roleId: 'r_abc', serverId: 's1', serverName: 'S1 Thiên Thư', userId: 'u1' };
const LEGACY: StoredRole = { roleId: 'u1', serverId: 'alpha', serverName: 'Alpha Test', userId: 'u1', first: true };

let st: MemStorage;
beforeEach(() => {
  st = new MemStorage();
  activateRoles(true);
  setCurrentRole(null, st);
});
afterEach(() => {
  setCurrentRole(null, st);
  activateRoles(false);
});

describe('nhân vật đang chọn (role.ts)', () => {
  it('lưu và đọc lại nxt-role, bản hỏng thì null', () => {
    setCurrentRole({ ...ROLE, urOpenAt: 123 }, st);
    expect(parseRole(st.getItem('nxt-role'))).toEqual({ ...ROLE, urOpenAt: 123 });
    expect(currentRole(st)?.roleId).toBe('r_abc');
    expect(parseRole('{rác')).toBeNull();
    expect(parseRole(JSON.stringify({ serverId: 's1' }))).toBeNull();
  });

  it('khóa lưu máy thêm hậu tố roleId; không có nhân vật hay bản offline giữ khóa gốc', () => {
    expect(roleScopedKey('nxt-save', st)).toBe('nxt-save');
    setCurrentRole(ROLE, st);
    for (const k of ['nxt-save', 'nxt-net-queue', 'nxt-pay-pending', 'nxt-topup-mark', 'nxt-phongthan-day', 'nxt-summit-pred-seen']) {
      expect(roleScopedKey(k, st)).toBe(`${k}:r_abc`);
    }
    activateRoles(false);
    expect(roleScopedKey('nxt-save', st)).toBe('nxt-save');
  });

  it('nhân vật cũ (roleId = userId) dùng lại khóa không hậu tố khi chưa có khóa hậu tố', () => {
    st.setItem('nxt-save', '{"state":1}');
    setCurrentRole(LEGACY, st);
    expect(roleScopedKey('nxt-save', st)).toBe('nxt-save');
    st.setItem('nxt-save:u1', '{"state":2}');
    expect(roleScopedKey('nxt-save', st)).toBe('nxt-save:u1');
    // Nhân vật mới cùng tài khoản không bao giờ đọc save cũ.
    expect(roleScopedKey('nxt-save', st, ROLE)).toBe('nxt-save:r_abc');
  });

  it('X-Role gửi kèm mọi route vào game trừ đăng nhập, danh sách máy chủ, danh sách và tạo nhân vật', () => {
    expect(roleHeaders()).toEqual({});
    setCurrentRole(ROLE, st);
    expect(roleHeaders()).toEqual({ [ROLE_HEADER]: 'r_abc' });
    expect(roleExempt('/v1/auth/guest')).toBe(true);
    expect(roleExempt('/v1/servers')).toBe(true);
    expect(roleExempt('/v1/roles')).toBe(true);
    expect(roleExempt('/v1/roles/name?name=a')).toBe(false);
    expect(roleExempt('/v1/state')).toBe(false);
    expect(authHeaders(S, '/v1/cmd')).toEqual({ Authorization: 'Bearer tok', [ROLE_HEADER]: 'r_abc' });
    expect(authHeaders(S, '/v1/roles')).toEqual({ Authorization: 'Bearer tok' });
  });

  it('403 role_invalid hay role_blocked báo người nghe, lỗi khác thì không', () => {
    const got: string[] = [];
    const off = onRoleRejected(c => got.push(c));
    expect(noteRoleError(403, 'role_blocked')).toBe(true);
    expect(noteRoleError(403, 'role_invalid')).toBe(true);
    expect(noteRoleError(403, 'forbidden')).toBe(false);
    expect(noteRoleError(409, 'role_invalid')).toBe(false);
    off();
    expect(got).toEqual(['role_blocked', 'role_invalid']);
  });

  it('ctx phía máy có ext.server { id, urOpenAt } khi máy chủ gửi urOpenAt; không có thì không gắn', () => {
    setCurrentRole(ROLE, st);
    expect(clientServerExt()).toBeUndefined();
    expect(cmdCtx({ now: T0, seed: 1 }, false).ext).toBeUndefined();
    setCurrentRole({ ...ROLE, urOpenAt: T0 + 5 }, st);
    expect(clientServerExt()).toEqual({ server: { id: 's1', urOpenAt: T0 + 5 } });
    expect(cmdCtx({ now: T0, seed: 1 }, false).ext).toEqual({ server: { id: 's1', urOpenAt: T0 + 5 } });
    activateRoles(false);
    expect(clientServerExt()).toBeUndefined();
  });
});

describe('route máy chủ (servers.ts)', () => {
  it('GET /v1/servers công khai: không Bearer, không X-Role; bỏ mục hỏng', async () => {
    setCurrentRole(ROLE, st);
    const r = recorder(() => json({
      servers: [{ id: 'alpha', name: 'Alpha Test', status: 'open', crowd: 'busy', openAt: 0, isNew: false, recommended: true, beta: true }, { name: 'thiếu id' }, 5],
      recommended: 'alpha', serverNow: T0
    }));
    const res = await createServersApi(BASE, r.fetch).listServers();
    expect(r.calls[0]!.url).toBe(`${BASE}/v1/servers`);
    expect(r.calls[0]!.headers.Authorization).toBeUndefined();
    expect(r.calls[0]!.headers[ROLE_HEADER]).toBeUndefined();
    expect(res.servers.map(s => s.id)).toEqual(['alpha']);
    expect(res.servers[0]!.beta).toBe(true);
    expect(res.recommended).toBe('alpha');
  });

  it('GET /v1/roles và POST /v1/roles gửi Bearer, không X-Role', async () => {
    setCurrentRole(ROLE, st);
    const role = { roleId: 'r_new', serverId: 's2', serverName: 'S2', name: '', stage: 0, power: 0, lastSeenAt: T0, createdAt: T0 };
    const r = recorder(c => (c.method === 'POST' ? json({ role, skipTutorial: true }) : json({ roles: [role, { bad: 1 }], legalVersion: 2 })));
    const api = createServersApi(BASE, r.fetch);
    const roles = await api.listRoles(S);
    expect(roles).toEqual({ roles: [role], legalVersion: 2 });
    const made = await api.createRole(S, 's2');
    expect(made.skipTutorial).toBe(true);
    expect(made.role.roleId).toBe('r_new');
    expect(r.calls[1]!.method).toBe('POST');
    expect(r.calls[1]!.body).toEqual({ serverId: 's2' });
    for (const c of r.calls) {
      expect(c.headers.Authorization).toBe('Bearer tok');
      expect(c.headers[ROLE_HEADER]).toBeUndefined();
    }
  });

  it('tạo nhân vật lỗi: 409 server_full thành ApiError có code', async () => {
    const r = recorder(() => json({ error: 'Máy chủ đầy', code: 'server_full' }, 409));
    const e = await createServersApi(BASE, r.fetch).createRole(S, 's1').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(409);
    expect((e as ApiError).code).toBe('server_full');
  });

  it('GET /v1/roles/name gửi X-Role và mã hóa tên', async () => {
    setCurrentRole(ROLE, st);
    const r = recorder(() => json({ name: 'Lữ Bố', available: false }));
    const res = await createServersApi(BASE, r.fetch).checkName(S, 'Lữ Bố');
    expect(res).toEqual({ name: 'Lữ Bố', available: false });
    expect(r.calls[0]!.url).toBe(`${BASE}/v1/roles/name?name=${encodeURIComponent('Lữ Bố')}`);
    expect(r.calls[0]!.headers[ROLE_HEADER]).toBe('r_abc');
  });

  it('urOpenAt đi kèm máy chủ, nhân vật khi server gửi', () => {
    expect(normServers({ servers: [{ id: 's1', crowd: 'free', urOpenAt: 77 }] }).servers[0]!.urOpenAt).toBe(77);
    expect(normServers({ servers: [{ id: 's1', crowd: 'lạ' }] }).servers[0]!.crowd).toBe('free');
    expect(normRoles({ roles: [{ roleId: 'r', serverId: 's1', urOpenAt: 9 }] }).roles[0]!.urOpenAt).toBe(9);
  });

  it('nhân vật đầu tiên (tạo sớm nhất, hay nhân vật cũ) mới được chuyển save máy', () => {
    const a: RoleView = { roleId: 'u1', serverId: 'alpha', serverName: 'Alpha', name: 'A', stage: 5, power: 1, lastSeenAt: 0, createdAt: 100 };
    const b: RoleView = { roleId: 'r_b', serverId: 's1', serverName: 'S1', name: 'B', stage: 1, power: 1, lastSeenAt: 0, createdAt: 200, urOpenAt: 5 };
    expect(storedRoleOf(a, [a, b], 'u1').first).toBe(true);
    expect(storedRoleOf(b, [a, b], 'u1').first).toBeUndefined();
    expect(storedRoleOf(b, [a, b], 'u1').urOpenAt).toBe(5);
    // Tài khoản chưa có nhân vật: nhân vật vừa tạo là đầu tiên.
    expect(storedRoleOf(b, [], 'u9').first).toBe(true);
  });

  it('gợi ý tên bỏ tên đã có, mất mạng thì trả tên đang thử', async () => {
    const names = ['Lữ Bố Đi Chợ', 'lữ bố đi chợ', 'Tào Tháo Ngủ Gật', 'Quan Vũ Học Bài'];
    let i = 0;
    const taken = new Set(['lữ bố đi chợ', 'tào tháo ngủ gật']);
    const asked: string[] = [];
    const n = await suggestFreeName(() => names[i++ % names.length]!, async x => { asked.push(x); return !taken.has(x.toLowerCase()); });
    expect(n).toBe('Quan Vũ Học Bài');
    expect(asked).toEqual(['Lữ Bố Đi Chợ', 'Tào Tháo Ngủ Gật', 'Quan Vũ Học Bài']);
    expect(await suggestFreeName(() => 'A B', async () => { throw new Error('mạng'); })).toBe('A B');
    expect(await suggestFreeName(() => 'A B', async () => false, 3)).toBeNull();
  });

  it('đếm ngược Sắp mở', () => {
    expect(countdownText(2 * 3_600_000 + 14 * 60_000)).toBe('2 giờ 14 phút');
    expect(countdownText(3 * 86_400_000 + 5 * 3_600_000)).toBe('3 ngày 5 giờ');
    expect(countdownText(45_000)).toBe('45 giây');
  });
});

describe('api và hàng đợi theo nhân vật', () => {
  it('createApi gắn X-Role cho /v1/state, /v1/cmd; 403 role_blocked báo người nghe', async () => {
    setCurrentRole(ROLE, st);
    const got: string[] = [];
    const off = onRoleRejected(c => got.push(c));
    const r = recorder(c => (c.url.endsWith('/v1/state')
      ? json({ error: 'Máy chủ bảo trì', code: 'role_blocked', status: 'maintenance' }, 403)
      : json({ version: 'v1', changed: false })));
    const api = createApi(BASE, r.fetch);
    const e = await api.fetchState(S).catch((x: unknown) => x);
    expect((e as ApiError).code).toBe('role_blocked');
    expect(r.calls[0]!.headers[ROLE_HEADER]).toBe('r_abc');
    await api.fetchContentVersion('');
    expect(r.calls[1]!.headers[ROLE_HEADER]).toBeUndefined(); // route công khai không phiên
    off();
    expect(got).toEqual(['role_blocked']);
  });

  it('hàng đợi lưu theo khóa nhân vật; đổi nhân vật trước start thì nạp hàng đợi của nhân vật mới', async () => {
    const state = freshState(T0);
    st.setItem(`${QUEUE_KEY}:r_abc`, JSON.stringify([{ cmdId: 'c1', cmd: { kind: 'daily_reset' }, now: T0, seed: 1 }]));
    let role: StoredRole | null = LEGACY;
    const cmds: string[] = [];
    const r = recorder(c => {
      if (c.url.endsWith('/v1/state')) return json({ state, hash: stateHash(state), serverNow: T0 });
      if (c.url.endsWith('/v1/cmd')) {
        const b = c.body as { cmdId: string };
        cmds.push(`${c.headers[ROLE_HEADER]}:${b.cmdId}`);
        return json({ ok: true, cmdId: b.cmdId, hash: stateHash(state), serverNow: T0 });
      }
      return json({ version: '' });
    });
    st.setItem('nxt-session', JSON.stringify(S));
    const syncer = new Syncer({
      api: createApi(BASE, r.fetch), storage: st, login: async () => S, dev: false, onStatus: () => undefined,
      wallNow: () => T0, setTimer: () => null, clearTimer: () => undefined,
      queueKey: () => roleScopedKey(QUEUE_KEY, st, role)
    });
    expect(syncer.queue).toHaveLength(0); // nhân vật cũ: khóa gốc, trống
    role = ROLE;
    setCurrentRole(ROLE, st);
    await syncer.start({ getState: () => state, replaceState: () => undefined });
    expect(cmds).toEqual(['r_abc:c1']);
    expect(st.getItem(`${QUEUE_KEY}:r_abc`)).toBeNull();
  });

  it('server từ chối nhân vật lúc gửi lệnh: dừng, giữ lệnh trong hàng đợi, không thử lại', async () => {
    setCurrentRole(ROLE, st);
    const state = freshState(T0);
    let blocked = false;
    const r = recorder(c => {
      if (c.url.endsWith('/v1/state')) return json({ state, hash: stateHash(state), serverNow: T0 });
      if (c.url.endsWith('/v1/cmd')) {
        if (blocked) return json({ error: 'bảo trì', code: 'role_blocked' }, 403);
        const b = c.body as { cmdId: string };
        return json({ ok: true, cmdId: b.cmdId, hash: stateHash(state), serverNow: T0 });
      }
      return json({ version: '' });
    });
    st.setItem('nxt-session', JSON.stringify(S));
    const timers: unknown[] = [];
    const statuses: string[] = [];
    const syncer = new Syncer({
      api: createApi(BASE, r.fetch), storage: st, login: async () => S, dev: false, onStatus: s => statuses.push(s),
      wallNow: () => T0, setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => undefined,
      queueKey: () => roleScopedKey(QUEUE_KEY, st)
    });
    await syncer.start({ getState: () => state, replaceState: () => undefined });
    blocked = true;
    syncer.enqueue({ kind: 'daily_reset' }, { now: T0, seed: 1 }, state);
    await new Promise(res => setTimeout(res, 0));
    await new Promise(res => setTimeout(res, 0));
    expect(syncer.ready).toBe(false);
    expect(syncer.queue).toHaveLength(1);
    expect(JSON.parse(st.getItem(`${QUEUE_KEY}:r_abc`)!)).toHaveLength(1);
    expect(statuses.at(-1)).toBe('error');
    // Không hẹn giờ thử lại (chỉ có thể là hẹn của checkContent hay báo lỗi khác: không có hàm thử lại connect, pump).
    const before = r.calls.length;
    for (const fn of timers) (fn as () => void)();
    await new Promise(res => setTimeout(res, 0));
    expect(r.calls.filter(c => c.url.endsWith('/v1/cmd')).length).toBe(r.calls.slice(0, before).filter(c => c.url.endsWith('/v1/cmd')).length);
  });
});
