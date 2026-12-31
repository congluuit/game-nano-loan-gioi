// Cấu hình vite-plugin-pwa. vite.config.ts chỉ gọi pwaPlugin.
// Cache theo version:
// - Precache (workbox, khóa theo revision của từng bản build): code (js, css), index.html, offline.html, font, khung giấy đá
//   (ui/kit), nền app, icon. Bản build mới có danh sách khác thì service worker mới cài song song, đợi người chơi bấm
//   "Bản mới, tải lại" (registerType prompt, src/pwa/), không tự thay giữa trận. Cache precache cũ dọn khi bản mới kích hoạt.
// - Tài nguyên còn lại (tranh màn Nhà, rig, vfx, nền trận, âm) không precache để lần tải đầu nhẹ. Chúng vào runtime cache:
//   cùng origin (tên không hash) dùng StaleWhileRevalidate, domain tài nguyên R2 (VITE_ASSET_BASE, tên có hash) dùng CacheFirst
//   giữ lâu. Lần đầu service worker nhận trang, src/pwa/warm.ts đọc lại các tài nguyên trang đã tải trước đó cho chúng vào cache,
//   nên lần sau mất mạng vẫn mở được màn Nhà.
// - (deploy-prod): thêm khung thẻ theo bậc (ui/cards/frame_*, back) vào precache cùng origin. Bản build có R2
//   (VITE_ASSET_BASE) không còn ui/ trong dist nên phông đi vào precache bằng additionalManifestEntries (URL R2 có hash, revision
//   null). Phông nạp kiểu CORS nên khớp được bản trong cache dù R2 trả Vary: Origin; ảnh khung nạp không CORS (CSS url(), img)
//   nên cache.match lệch Vary, vì vậy ở bản R2 ảnh khung vẫn chỉ ở runtime cache. Production (game.example.com) phục vụ tài
//   nguyên cùng origin nên phông, khung giấy đá, khung thẻ đều nằm trong precache.
// - API (/v1/*, origin VITE_API_URL) không cache.
// - Điều hướng: index.html trong precache (app shell). Điều hướng không thuộc app shell mà mạng lỗi thì trả offline.html.
import { VitePWA } from 'vite-plugin-pwa';
import { loadEnv, type PluginOption } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { scanAssets } from './assets';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Trang thử build kèm (vite.config.ts input), không precache cho người chơi. */
const LAB_ENTRIES = ['minigame', 'summon', 'vfx'];

function envOf(name: string): string {
  if (process.env[name]) return process.env[name] as string;
  const mode = process.env['NODE_ENV'] === 'development' ? 'development' : 'production';
  return loadEnv(mode, ROOT, 'VITE_')[name] ?? '';
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** Tài nguyên của bản R2 cần có khi mở lần đầu mà mất mạng (xem đầu file). */
const R2_PRECACHE = [/^\/ui\/fonts\/[^/]+\.woff2$/];

/** Mục precache trỏ thẳng tới R2 cho bản build có VITE_ASSET_BASE (tên có hash nên revision null). */
function r2PrecacheEntries(base: string): Array<{ url: string; revision: null }> {
  const b = base.replace(/\/+$/, '');
  return scanAssets(resolve(ROOT, 'public'))
    .filter(e => R2_PRECACHE.some(re => re.test(e.path)))
    .map(e => ({ url: `${b}/${e.key}`, revision: null }));
}

export function pwaPlugin(): PluginOption {
  const assetBase = envOf('VITE_ASSET_BASE');
  const assetOrigin = originOf(assetBase);
  const apiOrigin = originOf(envOf('VITE_API_URL'));

  return VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    // icon chỉ vào precache một lần qua globPatterns (trước đây includeAssets, icon của manifest và globPatterns
    // cùng thêm nên icon-512 nằm hai lần). Chỉ icon-192 cần lúc mất mạng (favicon, apple-touch-icon, thông báo đẩy);
    // icon-512 trình duyệt tự tải khi cài app từ manifest.
    includeManifestIcons: false,
    manifest: {
      name: 'NANO Loạn Giới',
      short_name: 'Loạn Giới',
      description: 'Game thẻ tướng xếp trận, treo máy, xem trận cho sướng mắt',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#0b0f1a',
      theme_color: '#0b0f1a',
      start_url: '/',
      icons: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
      ]
    },
    workbox: {
      cacheId: 'nxt',
      globPatterns: [
        'index.html',
        'offline.html',
        'assets/**/*.{js,css,woff2}',
        'ui/fonts/*.woff2',
        'ui/kit/*.{webp,svg}',
        'ui/cards/{frame_*,back}.webp',
        'ui/bg/app.webp',
        'icons/icon-192.png'
      ],
      ...(assetOrigin ? { additionalManifestEntries: r2PrecacheEntries(assetBase) } : {}),
      // Chỉ bỏ trang html của lab. Chunk js trùng tên lab (minigame, vfx) có thể là code dùng chung với game nên vẫn precache.
      globIgnores: LAB_ENTRIES.map(n => `${n}.html`),
      maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      cleanupOutdatedCaches: true,
      // Lần cài đầu nhận trang ngay để tài nguyên tải sau đó vào runtime cache. Bản cập nhật vẫn đợi người chơi bấm
      // (skipWaiting chỉ chạy khi src/pwa/ gửi lệnh), clientsClaim không ép gì khi đã có service worker cũ.
      clientsClaim: true,
      skipWaiting: false,
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [/^\/v1\//, /^\/api\//, /\.[a-z0-9]+$/i],
      // Thông báo đẩy web (task push giữ public/push-sw.js).
      importScripts: ['push-sw.js'],
      runtimeCaching: [
        // API không bao giờ cache.
        { urlPattern: ({ url }) => url.pathname.startsWith('/v1/'), handler: 'NetworkOnly' },
        ...(apiOrigin ? [{ urlPattern: new RegExp(`^${escapeRe(apiOrigin)}/`), handler: 'NetworkOnly' as const }] : []),
        // Điều hướng ngoài app shell (navigateFallbackDenylist) mà mạng lỗi thì hiện offline.html.
        {
          urlPattern: ({ request }) => request.mode === 'navigate',
          handler: 'NetworkOnly',
          options: {
            plugins: [{
              handlerDidError: async () => (await caches.match('offline.html', { ignoreSearch: true }))
                ?? (await caches.match('/offline.html', { ignoreSearch: true }))
                ?? Response.error()
            }]
          }
        },
        // Domain tài nguyên R2: tên có hash nên giữ lâu, không hỏi lại mạng.
        ...(assetOrigin ? [{
          urlPattern: new RegExp(`^${escapeRe(assetOrigin)}/`),
          handler: 'CacheFirst' as const,
          options: {
            cacheName: 'nxt-assets-r2',
            expiration: { maxEntries: 2000, maxAgeSeconds: 60 * 60 * 24 * 180, purgeOnQuotaError: true },
            cacheableResponse: { statuses: [200] }
          }
        }] : []),
        // Tài nguyên cùng origin (bản không có R2, tên không hash): trả cache ngay, cập nhật ngầm.
        {
          // Hàm được chép nguyên văn vào sw.js nên không dùng biến ngoài. Thư mục như src/assets/url.ts.
          urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(?:ui|rigs|vfx|bg|battle|audio)\//.test(url.pathname),
          handler: 'StaleWhileRevalidate',
          options: {
            cacheName: 'nxt-assets',
            expiration: { maxEntries: 2000, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
            cacheableResponse: { statuses: [200] }
          }
        }
      ]
    }
  });
}
