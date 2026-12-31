// Build riêng trang đo apps/game/perf.html (bản production, minify) vào thư mục ngoài repo, để tools/perf/run.mjs --dist
// đo một bản đóng băng: không HMR, không bị session khác sửa file giữa lúc đo, cùng kiểu code người chơi nhận.
// Dùng lại toàn bộ cấu hình của game (plugin React, Tailwind, assets, PWA), chỉ thay input và thư mục ra.
//   pnpm --filter @nxt/game exec vite build --config ../../tools/perf/vite.perf.config.mts
//   PERF_OUT=perf-out/before pnpm --filter @nxt/game exec vite build --config ../../tools/perf/vite.perf.config.mts
import { resolve } from 'node:path';
import type { UserConfig } from 'vite';
import base from '../../apps/game/vite.config';

const game = resolve(import.meta.dirname, '../../apps/game');
const cfg = base as UserConfig;

export default {
  ...cfg,
  root: game,
  build: {
    ...cfg.build,
    outDir: process.env['PERF_OUT'] ?? 'node_modules/.cache/nxt-perf-dist',
    emptyOutDir: true,
    rollupOptions: { input: { perf: resolve(game, 'perf.html') } }
  }
} satisfies UserConfig;
