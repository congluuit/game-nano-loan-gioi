// Plugin build cho tài nguyên trên R2: bảng hash nhúng vào bundle, đổi url trong CSS
// và đường dẫn trong HTML sang domain tài nguyên, bỏ thư mục tài nguyên khỏi dist khi đọc từ R2. vite.config.ts chỉ gọi
// assetsPlugins(). scripts/upload-assets.ts dùng chung scanAssets() để tên có hash trên R2 khớp đúng với bản build.
// Bật khi build có VITE_ASSET_BASE (biến môi trường hoặc .env.<mode>), ví dụ
//   VITE_ASSET_BASE=https://pub-THAY_BANG_ID_R2.r2.dev pnpm --filter @nxt/game exec vite build --outDir ...
// Không có biến: bản build giữ public/ trong dist như cũ (bản native đóng gói tài nguyên). Chi tiết
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadEnv, type Plugin, type PluginOption } from 'vite';
import { R2_DIRS, hashedPath, type AssetTable } from '../src/assets/url';

export interface AssetEntry {
  /** Đường dẫn gốc như code gọi assetUrl: '/ui/coin.webp'. */
  path: string;
  /** Khóa trên R2 (không có / đầu): 'ui/coin.3f9a0c1b2d.webp'. */
  key: string;
  hash: string;
  /** Nội dung đẩy lên (atlas JSON đã đổi meta.image sang tên có hash). */
  body: Buffer;
  contentType: string;
}

const HASH_LEN = 10;
const TYPES: Record<string, string> = {
  webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', gif: 'image/gif',
  json: 'application/json', atlas: 'text/plain', skel: 'application/octet-stream', txt: 'text/plain',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', webm: 'audio/webm', mp4: 'video/mp4'
};
export const contentTypeOf = (path: string) => TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';

const hashOf = (b: Buffer) => createHash('sha256').update(b).digest('hex').slice(0, HASH_LEN);

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n.startsWith('.')) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/**
 * Băm mọi file trong các thư mục R2_DIRS của publicDir. Atlas Pixi (JSON có frames và meta.image tương đối) được đổi meta.image
 * sang tên có hash của ảnh cùng thư mục trước khi băm, vì Pixi tự ghép đường ảnh theo URL của JSON. Kết quả xếp theo path.
 */
export function scanAssets(publicDir: string): AssetEntry[] {
  const files: Array<{ path: string; abs: string }> = [];
  for (const d of R2_DIRS) {
    const root = join(publicDir, d);
    if (!existsSync(root)) continue;
    for (const abs of walk(root)) files.push({ abs, path: '/' + abs.slice(publicDir.length + 1).split(/[\\/]/).join('/') });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  const byPath = new Map<string, AssetEntry>();
  const make = (path: string, body: Buffer): AssetEntry => {
    const hash = hashOf(body);
    return { path, key: hashedPath(path, hash).slice(1), hash, body, contentType: contentTypeOf(path) };
  };
  const sheets: Array<{ path: string; json: { meta: { image: string } }; raw: Buffer }> = [];
  for (const f of files) {
    const raw = readFileSync(f.abs);
    if (f.path.endsWith('.json')) {
      try {
        const json = JSON.parse(raw.toString('utf8')) as { frames?: unknown; meta?: { image?: unknown } };
        if (json && json.frames && typeof json.meta?.image === 'string' && !/^(?:[a-z]+:|\/)/i.test(json.meta.image)) {
          sheets.push({ path: f.path, json: json as { meta: { image: string } }, raw });
          continue;
        }
      } catch { /* JSON hỏng: đẩy nguyên */ }
    }
    byPath.set(f.path, make(f.path, raw));
  }
  for (const s of sheets) {
    const dir = s.path.slice(0, s.path.lastIndexOf('/') + 1);
    const img = byPath.get(dir + s.json.meta.image);
    if (img) s.json.meta.image = img.key.slice(img.key.lastIndexOf('/') + 1);
    byPath.set(s.path, make(s.path, img ? Buffer.from(JSON.stringify(s.json)) : s.raw));
  }
  return [...byPath.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Bảng nhúng vào bundle. */
export function assetTable(entries: AssetEntry[], base: string): AssetTable {
  const hashes: Record<string, string> = {};
  for (const e of entries) hashes[e.path] = e.hash;
  return { base: base.replace(/\/+$/, ''), hashes };
}

const REF_RE = new RegExp(`(^|["'(\\s,])(/(?:${R2_DIRS.join('|')})/[^"')\\s?#,]+)`, 'g');

/** Đổi đường dẫn tài nguyên trong CSS hay HTML (url(...), href, src) sang URL trên domain tài nguyên. */
export function rewriteRefs(text: string, table: AssetTable): string {
  return text.replace(REF_RE, (m, pre: string, p: string) => {
    const h = table.hashes[p];
    return h ? pre + table.base + hashedPath(p, h) : m;
  });
}

function assetsPlugin(): Plugin {
  let table: AssetTable | null = null;
  return {
    name: 'nxt-assets-r2',
    apply: 'build',
    config(cfg, env) {
      const root = resolve(cfg.root ?? process.cwd());
      const base = process.env['VITE_ASSET_BASE'] || loadEnv(env.mode, cfg.envDir ? resolve(root, cfg.envDir) : root, 'VITE_')['VITE_ASSET_BASE'];
      if (!base) return;
      const publicDir = resolve(root, typeof cfg.publicDir === 'string' ? cfg.publicDir : 'public');
      const t0 = Date.now();
      table = assetTable(scanAssets(publicDir), base);
      console.log(`[nxt-assets] tài nguyên R2: ${Object.keys(table.hashes).length} file, base ${table.base} (${Date.now() - t0} ms)`);
      return { define: { __NXT_ASSETS__: JSON.stringify(table) } };
    },
    transformIndexHtml: {
      order: 'post',
      handler: html => (table ? rewriteRefs(html, table) : html)
    },
    generateBundle(_opts, bundle) {
      if (!table) return;
      for (const f of Object.values(bundle)) {
        if (f.type === 'asset' && f.fileName.endsWith('.css')) {
          const src = typeof f.source === 'string' ? f.source : Buffer.from(f.source).toString('utf8');
          f.source = rewriteRefs(src, table);
        }
      }
    },
    // public/ đã được chép vào outDir trước writeBundle; bỏ các thư mục đã nằm trên R2 (trước closeBundle của PWA để precache
    // không ôm ảnh). icons, offline.html, push-sw.js ở lại cùng origin.
    writeBundle(opts) {
      if (!table || !opts.dir) return;
      for (const d of R2_DIRS) rmSync(join(opts.dir, d), { recursive: true, force: true });
    }
  };
}

export function assetsPlugins(): PluginOption[] {
  return [assetsPlugin()];
}
