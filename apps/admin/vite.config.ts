// Trang admin (giữ apps/admin/** trừ src/pages/Metrics.tsx của task analytics).
// Dev: pnpm --filter @nxt/admin dev (cổng 5300). API: ?api=<url> hoặc VITE_API_URL thì gọi thẳng (CORS theo ADMIN_ORIGINS);
// không đặt thì gọi cùng origin, dev proxy /v1 sang ADMIN_API_PROXY (mặc định http://localhost:8787, wrangler dev "p19-api").
// Staging trên Cloudflare Pages sau Cloudflare Access: functions/v1/admin/[[path]].ts chuyển tiếp sang API kèm Cf-Access-Jwt-Assertion.
// Ảnh vật phẩm, banner sự kiện, chân dung tướng lấy thẳng từ apps/game/public (GAME_DIRS) dưới đường dẫn /game/ui/... Dev phục vụ
// từ thư mục game, build chép vào dist/game. Không phụ thuộc server game đang chạy hay URL game.
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const GAME_PUBLIC = resolve(import.meta.dirname, '../game/public');
const GAME_DIRS = ['ui/items', 'ui/events', 'ui/avatars'];
const PREFIX = '/game/';

function gameAssets(): Plugin {
  let outDir = '';
  return {
    name: 'nxt-admin-game-assets',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]!;
        if (!url.startsWith(PREFIX)) return next();
        const rel = normalize(decodeURIComponent(url.slice(PREFIX.length))).replace(/\\/g, '/');
        if (!GAME_DIRS.some(d => rel.startsWith(`${d}/`))) return next();
        const file = join(GAME_PUBLIC, rel);
        if (!existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404;
          return res.end();
        }
        res.setHeader('content-type', file.endsWith('.webp') ? 'image/webp' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream');
        res.setHeader('cache-control', 'no-cache');
        createReadStream(file).pipe(res);
      });
    },
    writeBundle() {
      for (const d of GAME_DIRS) {
        const from = join(GAME_PUBLIC, d);
        if (existsSync(from)) cpSync(from, join(outDir, 'game', d), { recursive: true, filter: f => !/\.(json|txt|md)$/i.test(f) });
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), gameAssets()],
  server: {
    port: 5300,
    strictPort: true,
    proxy: {
      '/v1': { target: process.env.ADMIN_API_PROXY ?? 'http://localhost:8787', changeOrigin: true }
    }
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 2000 }
});
