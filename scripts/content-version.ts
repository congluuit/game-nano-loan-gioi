// Gom nội dung game (packages/data/src, trừ schema/ và text/) và tính version, dùng chung cho publish-content.ts (đẩy lên KV) và
// apps/game/vite.config.ts (ghi __CONTENT_VERSION__ vào bản build). Cách băm nằm ở @nxt/core content-bundle.ts (contentVersionOf),
// cùng cách server và client tính version bản đóng gói, nên version bundle trùng bản đóng gói thì bằng nhau.
// Chữ (text/) không vào bundle: client đọc chữ lúc build (apps/game/src/i18n), sửa chữ cần deploy.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { hashString, stableStringify } from '../packages/core/src/net';

export const DATA_DIR = resolve(import.meta.dirname, '../packages/data/src');
// schema chỉ dùng lúc soạn; text đi theo bản build.
const SKIP_DIRS = new Set(['schema', 'text']);

function collect(dir: string, out: Record<string, unknown>): void {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) collect(full, out);
    } else if (e.name.endsWith('.json')) {
      const key = relative(DATA_DIR, full).replace(/\\/g, '/');
      out[key] = JSON.parse(readFileSync(full, 'utf8'));
    }
  }
}

export function collectContentFiles(): Record<string, unknown> {
  const files: Record<string, unknown> = {};
  collect(DATA_DIR, files);
  return files;
}

/** Giống contentVersionOf của @nxt/core content-bundle.ts (không import core ở đây để vite.config không kéo cả @nxt/data). */
export function contentVersionOf(files: Record<string, unknown>): string {
  return hashString(stableStringify(files));
}
