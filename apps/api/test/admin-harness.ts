// Dựng workerd cho admin.test.ts, giftcode.test.ts (createTestHarness như leaderboard.test.ts): D1 đủ migration (bảng user của
// better-auth, 0005_admin), KV, PlayerActor; ADMIN_DEV_TOKEN là TOKEN. Harness đọc cả apps/api/.dev.vars (đè vars theo từng khóa),
// nên máy có .dev.vars đặt ADMIN_DEV_TOKEN thì test dùng đúng giá trị đó.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { CmdResponse, Command, StateResponse } from '@nxt/core';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const devVarsToken = (): string | null => {
  const p = join(ROOT, '.dev.vars');
  if (!existsSync(p)) return null;
  const line = readFileSync(p, 'utf8').split('\n').find(l => l.trim().startsWith('ADMIN_DEV_TOKEN='));
  return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^"(.*)"$/, '$1') : null;
};

export const TOKEN = devVarsToken() || 'nxt-admin-test-token';

export async function startAdminHarness(name: string): Promise<TestHarness> {
  const server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name,
        main: './test/admin-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: {
          ENV_NAME: 'dev', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '',
          TRUST_CLIENT_FLAGS: '1', STRICT_BATTLE: '1'
        },
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }],
        d1_databases: [{ binding: 'DB', database_name: name, database_id: name, migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${name}-kv` }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  return server;
}

export interface Http { status: number; body: any }

export function client(server: TestHarness) {
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Http> {
    const res = await server.fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
    });
    const text = await res.text();
    let parsed: unknown = text;
    try { parsed = JSON.parse(text); } catch { /* giữ chữ */ }
    return { status: res.status, body: parsed };
  }
  const admin = (method: string, path: string, body?: unknown) => call(method, `/v1/admin${path}`, body, { 'X-Admin-Token': TOKEN });
  const sql = async (q: string, params: unknown[] = []) => (await call('POST', '/test/sql', { sql: q, params })).body.results as any[];
  const state = async (player: string) => (await call('GET', '/v1/state', undefined, { 'X-Dev-Player': player }));
  async function cmd(player: string, c: Command): Promise<Http & { body: CmdResponse }> {
    const st = await state(player);
    if (st.status !== 200) return st as Http & { body: CmdResponse };
    const hash = stateHash((st.body as StateResponse).state);
    return call('POST', '/v1/cmd', { cmdId: `${c.kind}-${Math.random().toString(36).slice(2)}`, cmd: c, baseHash: hash }, { 'X-Dev-Player': player }) as Promise<Http & { body: CmdResponse }>;
  }
  /** Thêm một tài khoản vào bảng user của better-auth (ngày dạng ISO như better-auth ghi). */
  async function addUser(id: string, opts: { name?: string; email?: string; guest?: boolean; createdAt?: number } = {}) {
    const at = new Date(opts.createdAt ?? Date.now()).toISOString();
    await sql('INSERT INTO "user" (id, name, email, emailVerified, image, createdAt, updatedAt, isGuest) VALUES (?, ?, ?, 0, NULL, ?, ?, ?)',
      [id, opts.name ?? `Khách ${id}`, opts.email ?? `${id}@guest.nxt`, at, at, opts.guest === false ? 0 : 1]);
  }
  return { call, admin, sql, state, cmd, addUser };
}
