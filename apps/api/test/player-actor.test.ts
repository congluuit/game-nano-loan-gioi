// PlayerActor chạy trong workerd thật qua createTestHarness của wrangler (vitest-pool-workers 0.23 chỉ hợp vitest 4, repo là vitest 5).
// Gọi RPC getState, command qua worker test (actor-worker.ts); đẩy DO ra (evictDurableObject) để chắc state nằm trong SQLite storage.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { applyPatch, stateHash } from '@nxt/core';
import type { CmdRequest, CmdResponse, Command, PlayerState, StateResponse } from '@nxt/core';

const HOUR = 3_600_000;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-actor-test',
        main: './test/actor-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
      }
    }]
  });
  await server.listen();
}, 60_000);

afterAll(async () => { await server?.close(); });

async function getState(name: string): Promise<StateResponse> {
  const res = await server.fetch(`/state?name=${name}`);
  return (await res.json()) as StateResponse;
}

async function command(name: string, req: CmdRequest, trust = false): Promise<CmdResponse> {
  const res = await server.fetch(`/cmd?name=${name}&trust=${trust ? 1 : 0}`, { method: 'POST', body: JSON.stringify(req) });
  return (await res.json()) as CmdResponse;
}

async function evict(name: string) {
  await server.getWorker().evictDurableObject('PLAYER', { name });
}

/** Ghi thẳng state vào SQLite của DO rồi đẩy DO ra để lần gọi sau nạp lại từ storage. */
async function seed(name: string, state: PlayerState) {
  const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name });
  await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify(state));
  await evict(name);
}

describe('PlayerActor (Durable Object)', () => {
  it('claim_idle qua DO: patch áp lên state client ra đúng state server, lưu bền qua lần dựng lại', async () => {
    const name = 'p-claim';
    const first = await getState(name);
    expect(first.hash).toBe(stateHash(first.state));
    // Lùi mốc nhận treo máy hai giờ và cho qua vài ải để rương có vàng.
    const s = first.state;
    await seed(name, { ...s, campaign: { ...s.campaign, cleared: 12 }, idle: { ...s.idle, lastClaimAt: s.idle.lastClaimAt - 2 * HOUR } });

    const client = (await getState(name)).state;
    const r = await command(name, { cmdId: 'claim-1', cmd: { kind: 'claim_idle' }, baseHash: stateHash(client) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch).toBeDefined();
    expect(r.state).toBeUndefined();
    expect(Number(r.result.meta?.['elapsedMs'])).toBeGreaterThanOrEqual(2 * HOUR);
    const next = applyPatch(client, r.patch!);
    expect(stateHash(next)).toBe(r.hash);
    expect(next.items['vang'] ?? 0).toBeGreaterThan(client.items['vang'] ?? 0);

    await evict(name);
    const reloaded = await getState(name);
    expect(reloaded.hash).toBe(r.hash);
    expect(reloaded.state).toEqual(next);
  });

  it('cmdId lặp qua DO: trả phản hồi cũ, kể cả sau khi DO dựng lại', async () => {
    const name = 'p-dup';
    const client = (await getState(name)).state;
    const req: CmdRequest = { cmdId: 'dup-1', cmd: { kind: 'mark_seen', id: 'dup' }, baseHash: stateHash(client) };
    const a = await command(name, req);
    expect(a.ok).toBe(true);
    await evict(name);
    const b = await command(name, req);
    expect({ ...b, serverNow: 0 }).toEqual({ ...a, serverNow: 0 });
    expect((await getState(name)).hash).toBe(a.hash);
  });

  it('baseHash lệch qua DO: trả state đầy đủ', async () => {
    const r = await command('p-stale', { cmdId: 'stale-1', cmd: { kind: 'set_speed', speed: 3 }, baseHash: 'cu' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch).toBeUndefined();
    expect(r.state?.settings.speed).toBe(3);
    expect(stateHash(r.state!)).toBe(r.hash);
  });

  it('hai /cmd đan xen trên cùng DO: cả hai chạy, state cuối có cả hai, hash khớp', async () => {
    const name = 'p-interleave';
    const client = (await getState(name)).state;
    const base = stateHash(client);
    const [a, b] = await Promise.all([
      command(name, { cmdId: 'il-a', cmd: { kind: 'mark_seen', id: 'il-a' }, baseHash: base }),
      command(name, { cmdId: 'il-b', cmd: { kind: 'mark_seen', id: 'il-b' }, baseHash: base })
    ]);
    expect(a.ok && b.ok).toBe(true);
    // Lệnh chạy sau thấy baseHash lệch nên nhận state đầy đủ; một trong hai là patch trên state client.
    expect([a, b].filter(r => r.ok && r.state).length).toBe(1);
    const final = await getState(name);
    expect(final.state.story.seen).toEqual(expect.arrayContaining(['il-a', 'il-b']));
    expect([a.hash, b.hash]).toContain(final.hash);
  });

  it('cùng cmdId gửi hai lần cùng lúc: chạy một lần, hai phản hồi như nhau', async () => {
    const name = 'p-interleave-dup';
    const client = (await getState(name)).state;
    const req: CmdRequest = { cmdId: 'ild-1', cmd: { kind: 'mark_seen', id: 'ild' }, baseHash: stateHash(client) };
    const [a, b] = await Promise.all([command(name, req), command(name, req)]);
    expect(a.ok && b.ok).toBe(true);
    expect({ ...b, serverNow: 0 }).toEqual({ ...a, serverNow: 0 });
    const final = await getState(name);
    expect(final.state.story.seen.filter(x => x === 'ild')).toHaveLength(1);
    expect(final.hash).toBe(a.hash);
  });

  it('dev_grant chỉ chạy khi trustClient', async () => {
    const name = 'p-dev';
    const client = (await getState(name)).state;
    const cmd: Command = { kind: 'dev_grant', reward: [{ item: 'vang', qty: 500 }] };
    expect((await command(name, { cmdId: 'dev-1', cmd, baseHash: stateHash(client) })).ok).toBe(false);
    expect((await command(name, { cmdId: 'dev-2', cmd, baseHash: stateHash(client) }, true)).ok).toBe(true);
  });
});
