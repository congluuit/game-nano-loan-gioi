// Đẩy tài nguyên public của game lên R2 theo tên có hash. Cách dùng và số đo
//   pnpm tsx scripts/upload-assets.ts --env staging            đẩy file còn thiếu lên nxt-assets-staging
//   pnpm tsx scripts/upload-assets.ts --env dev --dry          chỉ in số file sẽ đẩy
//   pnpm tsx scripts/upload-assets.ts --bucket nxt-assets --base https://assets.example.com   bucket khác (production)
// Tên có hash do apps/game/build/assets.ts scanAssets() tính, cùng hàm bản build dùng để nhúng bảng hash, nên chạy script này
// trước khi deploy bản build có VITE_ASSET_BASE. Tên đã có trên R2 thì bỏ qua (nội dung giống thì tên giống): kiểm bằng HEAD qua
// domain công khai (--base), không có domain thì đọc danh sách _index/keys.txt trong bucket. Đẩy bằng wrangler (đã đăng nhập),
// chạy song song --jobs tiến trình. Mỗi file có Cache-Control một năm, immutable. Cuối cùng ghi _manifest/latest.json (đường dẫn
// gốc tới khóa có hash) và cập nhật _index/keys.txt.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanAssets, type AssetEntry } from '../apps/game/build/assets';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC = join(ROOT, 'apps/game/public');
const API = join(ROOT, 'apps/api');
const CACHE_CONTROL = 'public, max-age=31536000, immutable';

/** Bucket và domain công khai theo môi trường (domain r2.dev bật). */
const ENVS: Record<string, { bucket: string; base?: string }> = {
  dev: { bucket: 'nxt-assets-dev' },
  staging: { bucket: 'nxt-assets-staging', base: 'https://pub-THAY_BANG_ID_R2.r2.dev' }
};

function args() {
  const a = process.argv.slice(2);
  const get = (k: string) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : undefined; };
  const env = get('env') ?? 'staging';
  const preset = ENVS[env];
  const bucket = get('bucket') ?? preset?.bucket;
  if (!bucket) throw new Error(`Không biết bucket cho --env ${env}; dùng --bucket`);
  return {
    bucket,
    base: (get('base') ?? (get('bucket') ? undefined : preset?.base))?.replace(/\/+$/, ''),
    jobs: Math.max(1, Number(get('jobs') ?? 12)),
    dry: a.includes('--dry'),
    force: a.includes('--force')
  };
}

const wranglerJs = join(API, 'node_modules/wrangler/bin/wrangler.js');

function wrangler(argv: string[], input?: Buffer): Promise<{ code: number; out: Buffer; err: string }> {
  return new Promise(res => {
    const p = spawn(process.execPath, [wranglerJs, ...argv], { cwd: API, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', FORCE_COLOR: '0' } });
    const out: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (d: Buffer) => out.push(d));
    p.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    p.on('close', code => res({ code: code ?? 1, out: Buffer.concat(out), err }));
    if (input) p.stdin.end(input); else p.stdin.end();
  });
}

async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i]!, i); }
  }));
}

/** Khóa đã có trên R2: HEAD qua domain công khai, không có domain thì đọc _index/keys.txt. */
async function existing(bucket: string, base: string | undefined, entries: AssetEntry[]): Promise<Set<string>> {
  const have = new Set<string>();
  const r = await wrangler(['r2', 'object', 'get', `${bucket}/_index/keys.txt`, '--remote', '--pipe']);
  if (r.code === 0) for (const k of r.out.toString('utf8').split('\n')) if (k.trim()) have.add(k.trim());
  if (!base) return have;
  // Khóa chưa có trong danh sách: hỏi thẳng domain công khai. r2.dev giới hạn tần suất (429), nên ít luồng và chờ lùi;
  // trả lời không rõ (không phải 200 hay 404) thì coi như thiếu, đẩy lại cũng vô hại (cùng tên cùng nội dung).
  const rest = entries.filter(e => !have.has(e.key));
  await pool(rest, 6, async e => {
    for (let t = 0; t < 5; t++) {
      try {
        const res = await fetch(`${base}/${e.key}`, { method: 'HEAD' });
        if (res.ok) have.add(e.key);
        if (res.ok || res.status === 404) return;
      } catch { /* thử lại */ }
      await new Promise(ok => setTimeout(ok, 500 * 2 ** t));
    }
  });
  return have;
}

async function put(bucket: string, key: string, file: string, type: string, cc?: string): Promise<boolean> {
  const argv = ['r2', 'object', 'put', `${bucket}/${key}`, '--remote', '--file', file, '--ct', type];
  if (cc) argv.push('--cc', cc);
  for (let t = 0; t < 3; t++) {
    const r = await wrangler(argv);
    if (r.code === 0) return true;
    if (t === 2) console.error(`  lỗi ${key}: ${r.err.split('\n').filter(Boolean).slice(-3).join(' | ')}`);
  }
  return false;
}

async function main() {
  const o = args();
  const t0 = Date.now();
  const entries = scanAssets(PUBLIC);
  const bytes = entries.reduce((s, e) => s + e.body.length, 0);
  console.log(`Tài nguyên: ${entries.length} file, ${(bytes / 1048576).toFixed(1)} MB; bucket ${o.bucket}${o.base ? `, domain ${o.base}` : ''}`);

  const have = o.force ? new Set<string>() : await existing(o.bucket, o.base, entries);
  const todo = entries.filter(e => !have.has(e.key));
  const todoBytes = todo.reduce((s, e) => s + e.body.length, 0);
  console.log(`Đã có ${have.size}, cần đẩy ${todo.length} file (${(todoBytes / 1048576).toFixed(1)} MB)`);
  if (o.dry) { for (const e of todo.slice(0, 30)) console.log(`  ${e.key}`); return; }

  const tmp = join(ROOT, 'node_modules/.cache/upload-assets');
  mkdirSync(tmp, { recursive: true });
  let done = 0;
  const failed: string[] = [];
  await pool(todo, o.jobs, async (e, i) => {
    // Atlas đã đổi meta.image: ghi nội dung mới ra file tạm. File khác đẩy thẳng từ public.
    const src = join(PUBLIC, e.path.slice(1));
    let file = src;
    if (!existsSync(src) || !readFileSync(src).equals(e.body)) { file = join(tmp, `${i}-${e.hash}${e.path.slice(e.path.lastIndexOf('.'))}`); writeFileSync(file, e.body); }
    if (await put(o.bucket, e.key, file, e.contentType, CACHE_CONTROL)) have.add(e.key); else failed.push(e.key);
    if (++done % 50 === 0 || done === todo.length) console.log(`  ${done}/${todo.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
  });

  const manifest: Record<string, string> = {};
  for (const e of entries) manifest[e.path] = e.key;
  const mf = join(tmp, 'manifest.json');
  writeFileSync(mf, JSON.stringify(manifest, null, 1));
  await put(o.bucket, '_manifest/latest.json', mf, 'application/json', 'no-cache');
  const idx = join(tmp, 'keys.txt');
  writeFileSync(idx, [...have].sort().join('\n') + '\n');
  await put(o.bucket, '_index/keys.txt', idx, 'text/plain', 'no-cache');

  console.log(`Xong sau ${Math.round((Date.now() - t0) / 1000)} s: đẩy ${todo.length - failed.length}, lỗi ${failed.length}`);
  if (failed.length) { for (const k of failed) console.log(`  lỗi: ${k}`); process.exitCode = 1; }
}

main().catch(e => { console.error(e); process.exit(1); });
