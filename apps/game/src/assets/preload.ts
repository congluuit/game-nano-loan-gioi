// Tải trước tài nguyên lúc mở game (loading-screen hiện tiến độ).
// preloadBoot tải tài nguyên màn đầu (chữ, khung giấy đá, tranh màn Nhà, manifest), báo tiến độ theo số file. Code trận nạp
// lúc rảnh sau khi màn Nhà vẽ (prefetchBattle, whenIdle), không chặn màn tải.
// preloadHeroes nạp lười rig của các tướng sắp lên sân (gọi trước trận). Mỗi file nạp đúng kiểu nơi dùng sẽ nạp (ảnh DOM và
// CSS nạp không CORS, Pixi và fetch nạp CORS) vì domain R2 trả Vary: Origin, nạp lệch kiểu thì trình duyệt tải lại lần nữa.
import { spawnHeroIds } from '@nxt/sim';
import type { Content } from '@nxt/sim';
import { content as gameContent } from '@nxt/data';
import { assetUrl } from './url';
import { startBattleArt } from './battleArt';
import { skinArtId } from '../skins/art';
import { bootContent } from '../net/content';

export interface LoadProgress {
  done: number;
  total: number;
  /** Khóa giai đoạn (loading_text stages), ví dụ 'code', 'ui', 'rigs', 'audio'. */
  stage: string;
}

type Kind = 'img' | 'fetch' | 'font';
interface Job { stage: string; kind: Kind; path: string; optional?: boolean }

/** Ảnh dùng qua CSS (styles.css, navbar.css) và thẻ img của màn đầu: nạp không CORS như trình duyệt sẽ nạp. */
const UI_IMAGES = [
  '/ui/kit/paper.webp', '/ui/kit/stone.webp', '/ui/kit/grain.webp', '/ui/kit/nav-strip.webp',
  '/ui/kit/corner-tl.svg', '/ui/kit/corner-tr.svg', '/ui/kit/corner-bl.svg', '/ui/kit/corner-br.svg',
  '/ui/bg/app.webp', '/ui/coin.webp', '/ui/chest.webp'
];
/** Manifest JSON code đọc bằng fetch ở màn Nhà. */
const DATA = [
  '/ui/home/map.json', '/rigs/manifest.json', '/ui/icons/manifest.json', '/ui/avatars/manifest.json',
  '/ui/card-thumbs/manifest.json', '/ui/events/manifest.json'
];
/** Phông của styles.css (font-face nạp CORS). */
const FONTS: Array<[string, string]> = [
  ['400 16px "Baloo 2"', 'Tiếng Việt ABC'],
  ['700 16px "Baloo 2"', 'Tiếng Việt ABC'],
  ['400 16px "Protest Riot"', 'Tiếng Việt ABC']
];

const IMG_TIMEOUT = 20000;

function loadImg(url: string): Promise<void> {
  return new Promise((ok, fail) => {
    const im = new Image();
    const t = setTimeout(() => fail(new Error(`quá giờ ${url}`)), IMG_TIMEOUT);
    im.onload = () => { clearTimeout(t); ok(); };
    im.onerror = () => { clearTimeout(t); fail(new Error(`không tải được ${url}`)); };
    im.decoding = 'async';
    im.src = url;
  });
}

async function loadFetch(url: string): Promise<unknown> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return url.endsWith('.json') ? r.json() : r.blob();
}

async function run(jobs: Job[], onProgress: ((p: LoadProgress) => void) | undefined, state: { done: number; total: number }) {
  await Promise.all(jobs.map(async j => {
    try {
      if (j.kind === 'img') await loadImg(assetUrl(j.path));
      else if (j.kind === 'font') await (document as Document & { fonts?: FontFaceSet }).fonts?.load(j.path, FONTS.find(f => f[0] === j.path)?.[1]);
      else await loadFetch(assetUrl(j.path));
    } catch (e) {
      if (!j.optional) throw e;
    }
    state.done++;
    onProgress?.({ done: state.done, total: state.total, stage: j.stage });
  }));
}

let bootPromise: Promise<void> | null = null;

/**
 * Tải code và tài nguyên màn đầu, báo tiến độ (done/total là số file). Lỗi mạng ở file bắt buộc (chữ, khung giấy, manifest)
 * thì ném lỗi để màn tải hiện nút Thử lại; gọi lại sau lỗi chạy lại từ đầu, các file đã có nằm sẵn trong cache trình duyệt.
 */
export function preloadBoot(onProgress?: (p: LoadProgress) => void): Promise<void> {
  if (bootPromise) return bootPromise.then(() => onProgress?.({ done: 1, total: 1, stage: 'done' }));
  const p = (async () => {
    const state = { done: 0, total: 0 };
    // Bước 1: chữ, khung giấy đá và manifest; tranh màn Nhà cần map.json nên tính sau. Code trận không còn là một bước chặn
    // màn Nhà vẽ xong thì App gọi prefetchBattle lúc rảnh.
    const first: Job[] = [
      ...FONTS.map(([f]) => ({ stage: 'fonts', kind: 'font' as const, path: f, optional: true })),
      ...UI_IMAGES.map(path => ({ stage: 'ui', kind: 'img' as const, path })),
      ...DATA.map(path => ({ stage: 'data', kind: 'fetch' as const, path, optional: path !== '/ui/home/map.json' }))
    ];
    state.total = first.length + 1 + 4; // ảnh màn Nhà (ước trước 4 tấm, sửa lại khi đọc map.json)
    onProgress?.({ done: 0, total: state.total, stage: 'start' });
    // Nội dung theo KV (net/content.ts): chọn bản nội dung trước khi vào game; không ném, chờ tối đa vài giây.
    await Promise.all([run(first, onProgress, state), bootContent()]);
    // Bước 2: tranh màn Nhà (Pixi nạp CORS).
    const map = (await loadFetch(assetUrl('/ui/home/map.json')).catch(() => null)) as { tiles?: string[] } | null;
    const tiles = (map?.tiles ?? []).map(path => ({ stage: 'bg', kind: 'fetch' as const, path }));
    state.total = state.done + tiles.length + 1;
    await run(tiles, onProgress, state);
    state.done = state.total;
    onProgress?.({ done: state.done, total: state.total, stage: 'done' });
  })();
  bootPromise = p;
  p.catch(() => { if (bootPromise === p) bootPromise = null; });
  return p;
}

/**
 * Chạy fn lúc trình duyệt rảnh. Safari chưa có requestIdleCallback nên dùng setTimeout; timeout là hạn chót (ms) để việc
 * vẫn chạy khi trang không bao giờ rảnh. Trả hàm hủy.
 */
export function whenIdle(fn: () => void, timeout = 2000): () => void {
  const w = (typeof window === 'undefined' ? undefined : window) as (Window & typeof globalThis) | undefined;
  if (w && typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(() => fn(), { timeout });
    return () => w.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, Math.min(timeout, 200));
  return () => clearTimeout(id);
}

/**
 * Nạp trước code trận (host Pixi, BattleView, rối) lúc rảnh sau khi màn Nhà đã vẽ, để lần bấm Đánh đầu tiên không phải chờ
 * tải. Chỉ nạp module, không dựng gì; lỗi mạng bỏ qua (lúc vào trận nạp lại).
 */
let battlePrefetch: Promise<void> | null = null;
export function prefetchBattle(): Promise<void> {
  battlePrefetch ??= Promise.all([import('../battle/host'), import('../battle/BattleView'), import('../battle/puppet/rigs')])
    .then(() => undefined, () => { battlePrefetch = null; });
  return battlePrefetch;
}

type TeamIds ={ units: Array<{ heroId: string; passives?: unknown[]; skin?: string }> };

/**
 * Mọi tướng có mặt trong một trận (hai đội, các sóng quái và đơn vị có thể được triệu hồi giữa trận theo chiêu, nội tại,
 * pha boss), để nạp rig trước khi dựng trận. Thiếu đơn vị triệu hồi thì lần đầu nó ra là hình nộm và rig nạp giữa trận.
 */
export function battleHeroIds(input: { left: TeamIds; right: TeamIds; waves?: TeamIds[] }, content: Pick<Content, 'heroes'> = gameContent): string[] {
  const ids = new Set<string>();
  for (const u of input.left.units) ids.add(u.heroId);
  for (const u of input.right.units) ids.add(u.heroId);
  for (const w of input.waves ?? []) for (const u of w.units) ids.add(u.heroId);
  for (const id of spawnHeroIds(input as Parameters<typeof spawnHeroIds>[0], content)) ids.add(id);
  // Trang phục: rig của skin đang mặc nạp cùng rig gốc (ensureRigs bỏ qua skin chưa có rig, trận dùng rig gốc).
  for (const u of [...input.left.units, ...input.right.units]) if (u.skin) ids.add(skinArtId(u.heroId, u.skin));
  return [...ids];
}

/**
 * Nạp lười rig của các tướng (rig.json, atlas, ảnh) trước khi dựng con rối. Gọi nhiều lần an toàn; tướng không có art thì bỏ
 * qua (dùng hình nộm). Module trận nạp động để màn tải không kéo Pixi trước khi cần.
 */
export async function preloadHeroes(heroIds: string[]): Promise<void> {
  // Ảnh dùng chung của trận (rồng, atlas v2, đạn tex; battleArt.ts) bật ở trận đầu tiên. Gói ảnh hiệu ứng riêng (vfx/packs.ts)
  // chỉ nạp gói của tướng, quái, skin có trong heroIds (kể cả atlas skin, trước đây nạp giữa trận nên khựng), gói của trận cũ
  // quá KEEP_BATTLES trận thì trả. Chờ tối đa ART_WAIT_MS, phần chưa về thì hiệu ứng vẽ tạm bằng code rồi tự dùng ảnh khi về.
  const art = startBattleArt();
  // custom/index nạp mọi module VFX (chúng đăng ký gói lúc import) trước khi hỏi sổ gói.
  const [{ ensureRigs }, , { useBattlePacks }] = await Promise.all([
    import('../battle/puppet/rigs'), import('../battle/vfx/custom'), import('../battle/vfx/packs')
  ]);
  const packs = useBattlePacks(heroIds);
  await Promise.all([ensureRigs(heroIds), Promise.race([Promise.all([art, packs]), new Promise(ok => setTimeout(ok, ART_WAIT_MS))])]);
}

const ART_WAIT_MS = 2500;
