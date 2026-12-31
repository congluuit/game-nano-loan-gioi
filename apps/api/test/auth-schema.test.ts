// Migration D1 còn khớp cấu hình better-auth (authOptions kèm mọi plugin): áp migrations/*.sql vào SQLite trong bộ nhớ
// rồi hỏi getMigrations của better-auth còn thiếu bảng, cột nào. Thêm plugin mà quên migration thì test
// này hỏng và in SQL cần thêm vào một file migrations/000N_*.sql mới.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getMigrations } from 'better-auth/db/migration';
import { authOptions } from '../src/auth/auth';

// node:sqlite nạp động: kiểu của @cloudflare/workers-types không có module này.
const sqliteModule = 'node:sqlite';

describe('schema better-auth', () => {
  it('migrations/*.sql đủ mọi bảng và cột better-auth cần', async () => {
    const { DatabaseSync, StatementSync } = (await import(/* @vite-ignore */ sqliteModule)) as any;
    // Node 22.15 chưa có StatementSync.columns() mà dialect node:sqlite của better-auth gọi.
    const proto = StatementSync.prototype;
    if (typeof proto.columns !== 'function') {
      proto.columns = function (this: { sourceSQL: string }) {
        return /^\s*(select|pragma|with)/i.test(this.sourceSQL) ? [{}] : [];
      };
    }
    const db = new DatabaseSync(':memory:');
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
    for (const f of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
      db.exec(await readFile(join(dir, f), 'utf8'));
    }
    const m = await getMigrations(authOptions({ DB: db, ENV_NAME: 'dev', AUTH_SECRET: '', ALLOWED_ORIGINS: '' }));
    const missing = m.toBeCreated.length + m.toBeAdded.length ? await m.compileMigrations() : '';
    expect(missing).toBe('');
  });
});
