// Dựng workerd cho experiment.test.ts, như admin-harness.ts nhưng chọn worker và có lệnh kèm opts.
// D1 chạy đủ migrations (gồm 0012_funnels, 0014_experiments), KV CONTENT, PlayerActor, token admin dev.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { CmdRequest, CmdResponse, Command, StateResponse } from '@nxt/core';
import { TOKEN } from './admin-harness';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

export async function startAdminHarnessWith(name: string, main: string): Promise<TestHarness> {
  const server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name,
        main,
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', TRUST_CLIENT_FLAGS: '1' },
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
  async function cmd(player: string, c: Command, opts?: CmdRequest['opts']): Promise<Http & { body: CmdResponse }> {
    const st = await call('GET', '/v1/state', undefined, { 'X-Dev-Player': player });
    if (st.status !== 200) return st as Http & { body: CmdResponse };
    const hash = stateHash((st.body as StateResponse).state);
    const req = { cmdId: `${c.kind}-${Math.random().toString(36).slice(2)}`, cmd: c, baseHash: hash, ...(opts ? { opts } : {}) };
    return call('POST', '/v1/cmd', req, { 'X-Dev-Player': player }) as Promise<Http & { body: CmdResponse }>;
  }
  return { call, admin, sql, cmd };
}
