// Sổ máy chủ (servers/registry.ts): đường đọc không ghi bản chụp KV, trừ khi KV chưa có bản chụp nào (sửa sau duyệt).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { forgetRegistry, listServers, SERVERS_KV_KEY } from '../src/servers/registry';

const row = {
  id: 'alpha', name: 'Alpha', world_id: '', status: 'open', capacity: 100, role_count: 1, open_at: 0, recommended: 1, perks_json: '{}',
  merged_into: '', created_at: 0, updated_at: 0
};

afterEach(() => vi.restoreAllMocks());

describe('registry: bản chụp KV', () => {
  it('cũ thì chỉ đọc D1, không ghi; thiếu thì ghi; còn mới thì không đọc D1', async () => {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let snap: unknown = null;
    const puts: string[] = [];
    let d1Reads = 0;
    const env = {
      DB: { prepare: () => ({ all: async () => { d1Reads++; return { results: [row] }; } }) },
      CONTENT: { get: async () => snap, put: async (k: string) => { puts.push(k); } }
    } as unknown as Env;

    forgetRegistry();
    await listServers(env); // vừa forget: bỏ qua KV, đọc D1, không ghi
    expect(puts).toEqual([]);

    now += 31_000;
    snap = { at: now - 60_000, servers: [{ id: 'alpha' }] };
    await listServers(env);
    expect(d1Reads).toBe(2);
    expect(puts).toEqual([]);

    now += 31_000;
    snap = null;
    await listServers(env);
    expect(puts).toEqual([SERVERS_KV_KEY]);

    now += 31_000;
    snap = { at: now, servers: [{ ...row, id: 'alpha', worldId: '', status: 'open' }] };
    await listServers(env);
    expect(d1Reads).toBe(3);
    expect(puts).toHaveLength(1);
  });
});
