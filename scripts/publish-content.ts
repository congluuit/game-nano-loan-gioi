// Đẩy packages/data lên KV kèm version (khóa ở apps/api/src/content-keys.ts).
// Chạy: pnpm publish-content [--env dev|staging|production] [--local] [--dry]
//   --dry   chỉ gom, in version và kích thước, không ghi
//   --local ghi vào KV của wrangler dev (thư mục .wrangler của apps/api; --persist-to <dir> khi wrangler dev chạy với thư mục khác)
//   --env môi trường trong wrangler.toml, mặc định dev (khối gốc); production là game.example.com
// Version là băm ổn định của files, publishedAt không tính vào. Version trên KV đã bằng thì bỏ qua.
// Bundle kèm schema (CONTENT_SCHEMA) và coldHash (@nxt/core content-bundle.ts). Server và game chỉ dùng bundle cùng lược đồ, phần file
// nguội trùng bản đang chạy; đổi file nóng (HOT_CONTENT_FILES của packages/data/src/content-files.ts) có hiệu lực không cần deploy,
// đổi file nguội phải deploy (mục Đẩy nội dung không deploy). Script so với bundle đang trên KV và in hai nhóm.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { collectContentFiles } from './content-version';
import { KV_CONTENT_VERSION, kvContentKey } from '../apps/api/src/content-keys';
import { HOT_CONTENT_FILES } from '../packages/data/src/content-files';
import { makeContentBundle } from '../packages/core/src/content-bundle';
import { stableStringify } from '../packages/core/src/net';

const ROOT = resolve(import.meta.dirname, '..');
const API_DIR = join(ROOT, 'apps/api');
// File tạm để ngoài ổ C khi có ổ E (máy dev chính), máy khác dùng node_modules/.cache của repo.
const TMP_DIR = join(ROOT, 'node_modules/.cache/nxt-content');
const ENVS = ['dev', 'staging', 'production'];

function parseArgs(argv: string[]) {
  let env = 'dev';
  let local = false;
  let dry = false;
  let persistTo = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry') dry = true;
    else if (a === '--local') local = true;
    else if (a === '--env') env = argv[++i] ?? '';
    else if (a?.startsWith('--env=')) env = a.slice(6);
    else if (a === '--persist-to') persistTo = argv[++i] ?? '';
    else throw new Error(`Tham số lạ: ${a}`);
  }
  if (!ENVS.includes(env)) throw new Error(`--env chỉ nhận ${ENVS.join(', ')}, nhận "${env}"`);
  if (persistTo && !local) throw new Error('--persist-to chỉ dùng kèm --local');
  return { env, local, dry, persistTo };
}

function wrangler(args: string[], target: { env: string; local: boolean; persistTo?: string }) {
  const full = ['exec', 'wrangler', ...args, '--binding', 'CONTENT'];
  if (target.env !== 'dev') full.push('--env', target.env);
  full.push(target.local ? '--local' : '--remote');
  // shell trên Windows không tự bọc đối số có khoảng trắng.
  if (target.persistTo) full.push('--persist-to', /\s/.test(target.persistTo) ? `"${target.persistTo}"` : target.persistTo);
  const r = spawnSync('pnpm', full, { cwd: API_DIR, encoding: 'utf8', shell: process.platform === 'win32' });
  return { ok: r.status === 0, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
}

function kb(n: number): string {
  return `${(n / 1024).toFixed(1)} KB`;
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  const files = collectContentFiles();
  const bundle = makeContentBundle(files, Date.now());
  const version = bundle.version;
  const body = JSON.stringify(bundle);
  const where = opts.local ? `local (${opts.env})` : `remote ${opts.env}`;
  console.log(`content: ${Object.keys(files).length} file, version ${version}, lược đồ ${bundle.schema}, ${kb(Buffer.byteLength(body))}`);
  if (opts.dry) return;

  const cur = wrangler(['kv', 'key', 'get', KV_CONTENT_VERSION, '--text'], opts);
  if (cur.ok && cur.stdout.split(/\r?\n/).pop()?.trim() === version) {
    console.log(`KV ${where} đã ở version ${version}, bỏ qua.`);
    return;
  }

  if (cur.ok) reportChanges(cur.stdout.split(/\r?\n/).pop()?.trim() ?? '', files, opts);

  mkdirSync(TMP_DIR, { recursive: true });
  const bundlePath = join(TMP_DIR, `bundle-${version}.json`);
  const versionPath = join(TMP_DIR, 'version.txt');
  writeFileSync(bundlePath, body);
  writeFileSync(versionPath, version);

  // Ghi bundle trước, version sau: client không bao giờ thấy version trỏ vào khóa chưa có.
  for (const [key, path] of [[kvContentKey(version), bundlePath], [KV_CONTENT_VERSION, versionPath]] as const) {
    const r = wrangler(['kv', 'key', 'put', key, '--path', path], opts);
    if (!r.ok) {
      console.error(r.stdout, '\n', r.stderr);
      throw new Error(`Ghi ${key} lên KV ${where} thất bại`);
    }
  }
  console.log(`Đã đẩy version ${version} lên KV ${where}.`);
}

/** So với bundle đang trên KV: in file nóng (có hiệu lực ngay) và file nguội (cần deploy) đã đổi. Lỗi đọc thì bỏ qua. */
function reportChanges(curVersion: string, files: Record<string, unknown>, opts: { env: string; local: boolean; persistTo?: string }): void {
  if (!curVersion) return;
  const r = wrangler(['kv', 'key', 'get', kvContentKey(curVersion), '--text'], opts);
  if (!r.ok) return;
  let old: Record<string, unknown>;
  try {
    const start = r.stdout.indexOf('{');
    old = (JSON.parse(r.stdout.slice(start)) as { files?: Record<string, unknown> }).files ?? {};
  } catch { return; }
  const hot = new Set(HOT_CONTENT_FILES);
  const changed = [...new Set([...Object.keys(files), ...Object.keys(old)])].filter(k => stableStringify(files[k]) !== stableStringify(old[k])).sort();
  const h = changed.filter(k => hot.has(k));
  const c = changed.filter(k => !hot.has(k));
  if (h.length) console.log(`File nóng đổi (có hiệu lực trong khoảng một phút, không cần deploy): ${h.join(', ')}`);
  if (c.length) console.log(`File nguội đổi (server và game chỉ dùng bundle này sau khi deploy bản code cùng dữ liệu): ${c.join(', ')}`);
}

main();
