// Áp mọi file migrations/*.sql theo thứ tự tên lên D1 của test harness, như wrangler d1 migrations apply (
// các test tài khoản, thanh toán, quảng cáo, push cần bảng roles, user_legal của 0020 và cột server_id của 0022).
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function applyAllMigrations(d1: D1Database, root: string): Promise<void> {
  const dir = join(root, 'migrations');
  for (const f of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
    const text = (await readFile(join(dir, f), 'utf8')).replace(/^--.*$/gm, '');
    const stmts = text.split(/;\s*(?:\n|$)/).map(s => s.trim()).filter(Boolean);
    await d1.batch(stmts.map((s: string) => d1.prepare(s)));
  }
}
