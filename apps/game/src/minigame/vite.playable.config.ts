// Build riêng cho playable ad: chỉ minigame.html, không PWA (playable không được đăng ký service worker), đường dẫn
// tương đối, đổi tên thành index.html, chép đúng ba rối tướng thay vì cả thư mục public.
// Chạy trong apps/game: npx vite build --config src/minigame/vite.playable.config.ts
// Kết quả ở apps/game/dist-playable, nén zip là nộp được. Không để trong dist/ vì build
// chính xóa sạch dist/ mỗi lần; thư mục tự mang .gitignore riêng nên git bỏ qua mà không phải sửa .gitignore chung.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

const root = resolve(import.meta.dirname, '../..');
const outDir = resolve(root, 'dist-playable');
const HEROES = ['lu_bo', 'tru_bat_gioi', 'thanh_giong'];

function playable(): Plugin {
  return {
    name: 'nxt-playable',
    generateBundle() {
      for (const id of HEROES) {
        for (const f of ['rig.json', 'atlas.json', 'atlas.webp']) {
          this.emitFile({ type: 'asset', fileName: `rigs/${id}/${f}`, source: readFileSync(resolve(root, 'public/rigs', id, f)) });
        }
      }
    },
    // Mạng quảng cáo đòi file vào là index.html.
    writeBundle() {
      renameSync(resolve(outDir, 'minigame.html'), resolve(outDir, 'index.html'));
      writeFileSync(resolve(outDir, '.gitignore'), '*\n');
    }
  };
}

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  plugins: [playable()],
  build: {
    target: 'es2020',
    outDir,
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: { input: { minigame: resolve(root, 'minigame.html') } }
  }
});
