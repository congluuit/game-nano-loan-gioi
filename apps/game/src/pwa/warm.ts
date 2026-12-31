// Đưa tài nguyên trang đã tải trước khi service worker nhận trang vào runtime cache.
// Lần mở đầu, ảnh màn Nhà, rig, font tải trước khi service worker cài xong nên không đi qua nó. Khi service worker vừa nhận
// trang (controllerchange), đọc danh sách tài nguyên từ Resource Timing rồi fetch lại từng cái: request đi qua service worker,
// phần lớn trả từ HTTP cache của trình duyệt nên gần như không tốn mạng, và vào cache nxt-assets hoặc nxt-assets-r2
// (build/pwa.ts). Nhờ vậy lần sau mất mạng vẫn mở được màn Nhà.

const ASSET_PATH = /^\/(?:ui|rigs|vfx|bg|battle|audio)\//;
const PARALLEL = 6;

function assetOrigin(): string | null {
  const base = import.meta.env['VITE_ASSET_BASE'] as string | undefined;
  if (!base) return null;
  try {
    return new URL(base, location.href).origin;
  } catch {
    return null;
  }
}

/** Url tài nguyên trang đã tải (cùng origin trong thư mục tài nguyên, hoặc trên domain tài nguyên). */
export function loadedAssetUrls(): string[] {
  if (typeof performance === 'undefined' || !performance.getEntriesByType) return [];
  const r2 = assetOrigin();
  const out = new Set<string>();
  for (const e of performance.getEntriesByType('resource')) {
    let u: URL;
    try {
      u = new URL(e.name);
    } catch {
      continue;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
    if ((u.origin === location.origin && ASSET_PATH.test(u.pathname)) || (r2 && u.origin === r2)) out.add(u.href);
  }
  return [...out];
}

/** Fetch lại các tài nguyên đã tải để service worker cất vào cache. Lỗi từng file bỏ qua. */
export async function warmRuntimeCache(urls = loadedAssetUrls()): Promise<number> {
  let next = 0;
  let ok = 0;
  const r2 = assetOrigin();
  const worker = async () => {
    while (next < urls.length) {
      const url = urls[next++]!;
      try {
        const cross = r2 !== null && url.startsWith(r2);
        const res = await fetch(url, { cache: 'force-cache', mode: cross ? 'cors' : 'same-origin', credentials: 'omit' });
        if (res.ok) ok++;
        await res.arrayBuffer().catch(() => undefined);
      } catch {
        /* bỏ qua */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, urls.length) }, worker));
  return ok;
}
