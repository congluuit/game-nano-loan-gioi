// Nội dung hẹn giờ theo mùa. Hàm thuần dùng chung client và server (PlayerActor), giờ lấy từ ctx.now.
// Số liệu ở @nxt/data release.json (content.release, đè của admin ở content.release.overrides do applyLiveEvents chép).
// Chỗ lọc:
//   - Tướng chưa ra mắt: không vào mọi hồ chiêu mộ (bannerPools, firstPullPool, SSR tăng tỷ lệ của Banner Tuần, tướng nổi bật banner
//     giới hạn), không đổi bằng Ước Nguyện, không rơi mảnh ở Tinh Anh, không bày ở cửa hàng mảnh (cả cửa hàng đổi Mảnh Vạn Năng),
//     không chọn được ở mốc sự kiện, đăng nhập; mảnh của tướng đó trong thưởng sự kiện bị bỏ (stripUnreleasedShards), món cửa hàng
//     sự kiện chỉ có mảnh đó thì không mua được. heroStatus trả released, releaseAt cho Thiên Thư Lục ("Sắp ra mắt").
//   - Chương chưa mở: không qua được ải đầu (win_stage, start_battle chiến dịch), chapterStatus có releaseLocked, releaseAt; treo máy
//     tính theo ải cao nhất của các chương đã mở (releasedMaxStage).
//   - Skin, gói chưa bán: grant_product từ chối, topupView bỏ gói, skinsView (có now) bỏ skin chưa bán mà chưa sở hữu, ô skin Pass
//     chưa bán thì không có.
import { isReleasedAt, monetizeTextOf, RELEASE_KINDS, releaseAt, skinData, skinDef, skinTextOf } from '@nxt/data';
import type { ProductDef, ReleaseKind, Reward } from '@nxt/data';
import type { GameContent } from './ctx';

/** Mốc ra mắt (ms) theo content.release (có đè admin), null là không hẹn giờ. */
export function contentReleaseAt(content: GameContent, kind: ReleaseKind, id: string | number): number | null {
  return releaseAt(content.release, kind, id);
}

/** Đã ra mắt lúc now chưa. */
export function isReleased(content: GameContent, kind: ReleaseKind, id: string | number, now: number): boolean {
  return isReleasedAt(content.release, kind, id, now);
}

/** Mọi id có hẹn giờ của loại kind (trong dữ liệu hay trong đè của admin). */
export function releaseIds(content: GameContent, kind: ReleaseKind): string[] {
  const ids = new Set(Object.keys(content.release[kind] ?? {}));
  const prefix = `${kind}:`;
  for (const k of Object.keys(content.release.overrides ?? {})) if (k.startsWith(prefix)) ids.add(k.slice(prefix.length));
  return [...ids];
}

/** Tướng gacha chưa ra mắt lúc now (để lọc hồ chiêu mộ, mảnh, cửa hàng, Thiên Thư Lục). */
export function unreleasedHeroes(content: GameContent, now: number): Set<string> {
  const out = new Set<string>();
  for (const id of releaseIds(content, 'hero')) if (!isReleased(content, 'hero', id, now)) out.add(id);
  return out;
}

/** Tướng đã ra mắt lúc now (không hẹn giờ là đã ra mắt). */
export const heroReleased = (content: GameContent, heroId: string, now: number): boolean => isReleased(content, 'hero', heroId, now);

/** heroOrder bỏ tướng chưa ra mắt lúc now. */
export function releasedHeroOrder(content: GameContent, now: number): string[] {
  const off = unreleasedHeroes(content, now);
  return off.size === 0 ? [...content.heroOrder] : content.heroOrder.filter(id => !off.has(id));
}

/** Chữ "Sắp ra mắt ngày dd/mm/yyyy" theo giờ game (economy.daily.utcOffsetHours). */
export function releaseDateText(at: number, content: GameContent): string {
  const d = new Date(at + content.economy.daily.utcOffsetHours * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

const SHARD_PREFIX = 'manh_';

/** Thưởng bỏ mảnh riêng của tướng chưa ra mắt lúc now (mảnh chung manh_r, manh_sr... giữ nguyên vì không phải id tướng). */
export function stripUnreleasedShards(reward: Reward, content: GameContent, now: number): Reward {
  const off = unreleasedHeroes(content, now);
  if (off.size === 0) return reward;
  const out = reward.filter(r => !(r.item.startsWith(SHARD_PREFIX) && off.has(r.item.slice(SHARD_PREFIX.length))));
  return out.length === reward.length ? reward : out;
}

/** Thưởng có mảnh riêng của tướng chưa ra mắt lúc now không. */
export const hasUnreleasedShards = (reward: Reward, content: GameContent, now: number): boolean =>
  stripUnreleasedShards(reward, content, now) !== reward;

// Chương

/** Mốc mở (ms) của chương chapter nếu chưa mở lúc now, null là đã mở hay không hẹn giờ. */
export function chapterReleaseLock(content: GameContent, chapter: number, now: number): number | null {
  const at = contentReleaseAt(content, 'chapter', chapter);
  return at !== null && now < at ? at : null;
}

/** Chương chứa ải stage (không kẹp theo số chương có trong dữ liệu). */
export const stageChapterOf = (content: GameContent, stage: number): number => Math.max(1, Math.ceil(stage / content.campaign.stagesPerChapter));

/** Mốc mở (ms) của chương chứa ải stage nếu chương đó chưa mở lúc now, null là đánh được. */
export function stageReleaseLock(content: GameContent, stage: number, now: number): number | null {
  return chapterReleaseLock(content, stageChapterOf(content, stage), now);
}

/**
 * Ải cao nhất của các chương đã mở lúc now (dừng ở ải cuối chương liền trước chương khóa sớm nhất), không vượt maxStage. Treo máy
 * tính theo min(campaign.cleared, số này): admin dời ngày mở về sau thì ải đã qua trong chương bị khóa lại không tính.
 */
export function releasedMaxStage(content: GameContent, now: number): number {
  let max = content.maxStage;
  const per = content.campaign.stagesPerChapter;
  for (const id of releaseIds(content, 'chapter')) {
    const ch = Number(id);
    if (!Number.isInteger(ch) || ch < 1 || chapterReleaseLock(content, ch, now) === null) continue;
    max = Math.min(max, (ch - 1) * per);
  }
  return max;
}

/** Thông báo lỗi khi ải stage thuộc chương chưa mở (rỗng là đánh được). */
export function stageReleaseError(content: GameContent, stage: number, now: number): string {
  const at = stageReleaseLock(content, stage, now);
  return at === null ? '' : `Chương ${stageChapterOf(content, stage)} mở ngày ${releaseDateText(at, content)}`;
}

// Skin, gói

/** Id skin bán bằng gói productId (kind shop), undefined khi gói không bán skin. */
const skinOfProductId = (productId: string): string | undefined =>
  skinData.skins.find(s => s.kind === 'shop' && s.product === productId)?.id;

/** Skin đã bán lúc now chưa. */
export const skinReleased = (content: GameContent, skinId: string, now: number): boolean => isReleased(content, 'skin', skinId, now);

/** Gói lễ thanh toán xong muộn (cổng chậm, hàng đợi gửi lại) vẫn cấp được tới 1 ngày sau khi lễ hết. */
export const HOLIDAY_SALE_GRACE_MS = 86_400_000;

/** Một lượt của lễ holiday đang chạy lúc now (cộng graceMs sau giờ hết); lượt admin tắt không còn trong content.events. */
export function holidaySaleOpen(content: GameContent, holiday: string, now: number, graceMs = 0): boolean {
  return content.events.events.some(e => e.holiday === holiday && !!e.start && !!e.end && Date.parse(e.start) <= now && now < Date.parse(e.end) + graceMs);
}

/**
 * Gói đã bán lúc now chưa: gói có hẹn giờ riêng, gói skin thì skin của nó cũng phải đã bán, gói lễ (ProductDef.holiday) thì lễ
 * phải đang chạy (graceMs cho phép cấp muộn sau giờ hết, màn Nạp gọi với 0).
 */
export function productReleased(content: GameContent, def: ProductDef | string, now: number, graceMs = 0): boolean {
  const id = typeof def === 'string' ? def : def.id;
  if (!isReleased(content, 'product', id, now)) return false;
  const skin = skinOfProductId(id);
  if (skin && !skinReleased(content, skin, now)) return false;
  const d = typeof def === 'string' ? content.products.products.find(p => p.id === def) : def;
  return !d?.holiday || holidaySaleOpen(content, d.holiday, now, graceMs);
}

/** Lý do gói chưa bán (rỗng là đã bán). */
export function productReleaseError(content: GameContent, def: ProductDef, now: number): string {
  if (productReleased(content, def, now, HOLIDAY_SALE_GRACE_MS)) return '';
  if (def.holiday && productReleased(content, { ...def, holiday: undefined }, now)) {
    return 'Gói này chỉ bán trong ngày lễ';
  }
  const skin = skinOfProductId(def.id);
  const at = Math.max(contentReleaseAt(content, 'product', def.id) ?? 0, skin ? contentReleaseAt(content, 'skin', skin) ?? 0 : 0);
  return at > 0 ? `Mở bán ngày ${releaseDateText(at, content)}` : 'Chưa mở bán';
}

/**
 * Tên hiển thị ngắn của một nội dung hẹn giờ: tên tướng, "Chương 11", tên skin (text/skins.vi.json, không kèm chữ "Trang phục" của
 * vật phẩm để câu "Mở bán trang phục ..." không lặp), tên gói (text/monetize.vi.json). Thiếu chữ thì rơi về tên vật phẩm, id.
 */
export function releaseLabel(content: GameContent, kind: ReleaseKind, id: string): string {
  switch (kind) {
    case 'hero': return content.sim.heroes[id]?.name ?? id;
    case 'chapter': return `Chương ${id}`;
    case 'skin': {
      const text = skinTextOf(id).name;
      if (text && text !== id) return text;
      const item = skinDef(id)?.item ?? `skin_${id}`;
      return (content.items[item]?.name ?? id).replace(/^Trang phục\s+/i, '');
    }
    case 'product': return monetizeTextOf().products[id]?.name ?? id;
  }
}

/** Mọi khóa `<loại>:<id>` có hẹn giờ (dữ liệu và đè), theo thứ tự RELEASE_KINDS. */
export function releaseKeys(content: GameContent): { kind: ReleaseKind; id: string }[] {
  return RELEASE_KINDS.flatMap(kind => releaseIds(content, kind).map(id => ({ kind, id })));
}

// Đè của admin

const RELEASE_KEY_RE = /^(hero|chapter|skin|product):[a-z0-9_]{1,64}$/;
/** ISO có múi giờ (Z hay +07:00), như release.json. */
const RELEASE_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Khóa đè `<loại>:<id>` và ngày ISO hợp lệ không (dùng ở applyLiveEvents và route admin). */
export const validReleaseOverride = (key: string, iso: unknown): boolean =>
  RELEASE_KEY_RE.test(key) && typeof iso === 'string' && RELEASE_ISO_RE.test(iso) && Number.isFinite(Date.parse(iso));

/**
 * live.release (khóa `<loại>:<id>`, giá trị ISO có múi giờ) chép vào content.release.overrides; khóa, ngày hỏng bỏ riêng
 * mục đó. Không có mục hợp lệ thì trả nguyên. Áp hai lần cho kết quả như một lần (upcomingLive gọi lại cho chắc).
 */
export function withLiveRelease(content: GameContent, live: { release?: Record<string, string> } | null): GameContent {
  const rel = live?.release;
  if (!rel || typeof rel !== 'object' || Array.isArray(rel)) return content;
  const overrides: Record<string, string> = {};
  for (const [k, v] of Object.entries(rel)) if (validReleaseOverride(k, v)) overrides[k] = v;
  if (Object.keys(overrides).length === 0) return content;
  return { ...content, release: { ...content.release, overrides: { ...(content.release.overrides ?? {}), ...overrides } } };
}
