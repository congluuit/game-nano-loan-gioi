// Nội dung theo KV qua workerd thật: PlayerActor dùng bundle mới ngay sau khi ghi KV như publish-content, version
// client lệch trả content_stale (lệnh không chạy, gửi lại cùng cmdId được), bundle khác lược đồ thì về bản đóng gói, route
// /v1/content?version= trả đúng bundle.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { builtinContentFiles, CONTENT_SCHEMA } from '@nxt/data';
import { builtinContentVersion, CONTENT_STALE, makeContentBundle, stateHash } from '@nxt/core';
import type { CmdResponse, ContentBundle, StateResponse } from '@nxt/core';
import { KV_CONTENT_VERSION, kvContentKey } from '../src/content-keys';

const NAME = 'nxt-content-live-test';
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: NAME,
        main: './test/content-live-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${NAME}-kv` }]
      }
    }]
  });
  await server.listen();
}, 60_000);

afterAll(async () => { await server?.close(); });

async function putKv(key: string, value: string) {
  const r = await server.fetch(`/kv?key=${encodeURIComponent(key)}`, { method: 'PUT', body: value });
  expect(r.status).toBe(200);
}

/** Ghi như scripts/publish-content.ts: bundle trước, version sau. */
async function publish(b: ContentBundle) {
  await putKv(kvContentKey(b.version), JSON.stringify(b));
  await putKv(KV_CONTENT_VERSION, b.version);
}

async function state(name: string): Promise<StateResponse> {
  return (await (await server.fetch(`/state?name=${name}`)).json()) as StateResponse;
}

async function claimLogin(name: string, cmdId: string, content: string): Promise<{ res: CmdResponse; before: StateResponse }> {
  const before = await state(name);
  const r = await server.fetch(`/cmd?name=${name}`, {
    method: 'POST',
    body: JSON.stringify({ cmdId, cmd: { kind: 'claim_login' }, baseHash: stateHash(before.state), content })
  });
  return { res: (await r.json()) as CmdResponse, before };
}

const TICKET = 'phu_thienthu';
const gained = (before: StateResponse, after: StateResponse) => (after.state.items[TICKET] ?? 0) - (before.state.items[TICKET] ?? 0);

/** Bộ file với thưởng điểm danh ngày 1 là qty Phù Thiên Thư (login.json là file nóng). */
function filesWithLogin(qty: number): Record<string, unknown> {
  const files = JSON.parse(JSON.stringify(builtinContentFiles)) as Record<string, unknown>;
  const login = files['login.json'] as { week: Array<{ reward: Array<{ item: string; qty: number }> }> };
  login.week[0]!.reward = [{ item: TICKET, qty }];
  return files;
}

describe('nội dung theo KV qua PlayerActor', () => {
  const builtin = builtinContentVersion();
  const base = (builtinContentFiles['login.json'] as { week: Array<{ reward: Array<{ item: string; qty: number }> }> }).week[0]!.reward;
  const baseQty = base.find(r => r.item === TICKET)?.qty ?? 0;
  const fresh = makeContentBundle(filesWithLogin(baseQty + 4), 1);

  it('KV trống: version lạ trả content_stale kèm version server, lệnh chưa chạy; gửi lại cùng cmdId với version đúng thì chạy', async () => {
    const { res, before } = await claimLogin('c-a', 'login-a', 'deadbeef');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe(CONTENT_STALE);
    expect(res.content).toBe(builtin);
    expect(res.hash).toBe(before.hash);
    expect((await state('c-a')).hash).toBe(before.hash);

    const again = await claimLogin('c-a', 'login-a', builtin);
    expect(again.res.ok).toBe(true);
    expect(gained(before, await state('c-a'))).toBe(baseQty);
  });

  it('sau khi publish bundle đổi file nóng: PlayerActor dùng ngay bản mới cho client đã có bản đó, client cũ nhận content_stale', async () => {
    expect(fresh.version).not.toBe(builtin);
    await publish(fresh);

    const { res, before } = await claimLogin('c-b', 'login-b', fresh.version);
    expect(res.ok).toBe(true);
    expect(gained(before, await state('c-b'))).toBe(baseQty + 4);

    const old = await claimLogin('c-c', 'login-c', builtin);
    expect(old.res.ok).toBe(false);
    if (old.res.ok) return;
    expect(old.res.code).toBe(CONTENT_STALE);
    expect(old.res.content).toBe(fresh.version);
  });

  it('client không gửi version (bản cũ) thì không so, chạy theo bản server', async () => {
    const before = await state('c-d');
    const r = await server.fetch('/cmd?name=c-d', {
      method: 'POST',
      body: JSON.stringify({ cmdId: 'login-d', cmd: { kind: 'claim_login' }, baseHash: stateHash(before.state) })
    });
    expect(((await r.json()) as CmdResponse).ok).toBe(true);
    expect(gained(before, await state('c-d'))).toBe(baseQty + 4);
  });

  it('/v1/content?version= trả đúng bundle, ?have= trả version hiện hành', async () => {
    const oneRes = await server.fetch(`/v1/content?version=${fresh.version}`);
    expect(oneRes.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    const one = (await oneRes.json()) as { version: string; changed: boolean; bundle: ContentBundle };
    expect(one.version).toBe(fresh.version);
    expect(one.changed).toBe(true);
    expect(one.bundle.coldHash).toBe(fresh.coldHash);
    expect((await server.fetch('/v1/content?version=00ff')).status).toBe(404);
    expect((await server.fetch('/v1/content?version=../x')).status).toBe(400);
    const curRes = await server.fetch(`/v1/content?have=${fresh.version}`);
    expect(curRes.headers.get('Cache-Control')).toBe('public, max-age=30');
    const cur = (await curRes.json()) as { version: string; changed: boolean };
    expect(cur).toEqual({ version: fresh.version, changed: false });
    const full = await server.fetch('/v1/content?have=');
    expect(full.headers.get('Cache-Control')).toBe('public, max-age=30');
    expect(((await full.json()) as { bundle: ContentBundle }).bundle.coldHash).toBe(fresh.coldHash);
  });

  it('bundle khác lược đồ: server bỏ, quay về bản đóng gói', async () => {
    const other = makeContentBundle(filesWithLogin(baseQty + 9), 2);
    await publish({ ...other, schema: CONTENT_SCHEMA + 1 });
    // Client mang version của bundle đó (code khác lược đồ): server đọc lại KV, bỏ bundle, báo version bản đóng gói.
    const probe = await claimLogin('c-e', 'login-e', other.version);
    expect(probe.res.ok).toBe(false);
    if (probe.res.ok) return;
    expect(probe.res.content).toBe(builtin);
    const { res, before } = await claimLogin('c-e', 'login-e', builtin);
    expect(res.ok).toBe(true);
    expect(gained(before, await state('c-e'))).toBe(baseQty);
  });
});
