import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { pwaPlugin } from './build/pwa';
import { assetsPlugins } from './build/assets';
import { collectContentFiles, contentVersionOf } from '../../scripts/content-version';

// Mặc định chạy http://localhost (localhost là secure context nên PWA, MediaRecorder vẫn chạy).
// Test trên điện thoại qua LAN cần HTTPS: chạy "pnpm dev:https" (chứng chỉ tự ký, chấp nhận cảnh báo trên máy).
// Cấu hình PWA ở build/pwa.ts, plugin tài nguyên R2 ở build/assets.ts.
const useHttps = process.env['HTTPS'] === '1';

/**
 * Trang lab build kèm (src/labs/registry.json mục labBuildPaths, mở từ Admin tab Công cụ test). Người chơi không được vào trang lab,
 * nên bản build production (vite build mặc định là mode production, deploy.mjs cũng vậy) bỏ hẳn các trang này: không có file html,
 * không có chunk JS riêng, service worker không precache. Build mode khác production, hoặc có VITE_LABS=1 (dành cho bản staging),
 * thì có lại. Server dev (vite dev) không dùng danh sách này nên mọi trang lab vẫn mở được như cũ.
 * minigame.html là trang thử của playable ad; bản playable thật build riêng bằng src/minigame/vite.playable.config.ts.
 */
const LAB_PAGES = ['minigame.html', 'summon.html', 'vfx.html'];

export default defineConfig(({ mode }) => {
  const withLabs = mode !== 'production' || loadEnv(mode, import.meta.dirname, 'VITE_')['VITE_LABS'] === '1';
  const labInputs = withLabs ? Object.fromEntries(LAB_PAGES.map(f => [f.replace(/\.html$/, ''), resolve(import.meta.dirname, f)])) : {};
  return {
    // Version nội dung đóng gói trong bản build, cùng cách tính với scripts/publish-content.ts. src/net/sync.ts so với version
    // trên máy chủ: khác là code đang chạy cũ, để service worker nhận bản mới thay vì báo tải lại riêng.
    define: { __CONTENT_VERSION__: JSON.stringify(contentVersionOf(collectContentFiles())) },
    plugins: [react(), tailwindcss(), ...(useHttps ? [basicSsl()] : []), ...assetsPlugins(), pwaPlugin()],
    server: { port: 5190, strictPort: true },
    build: {
      target: 'es2022',
      sourcemap: false,
      rollupOptions: {
        input: { main: resolve(import.meta.dirname, 'index.html'), ...labInputs }
      }
    }
  };
});
