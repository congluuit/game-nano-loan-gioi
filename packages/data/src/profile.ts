// Hồ sơ người chơi: luật đổi tên và danh sách khung chân dung. Số liệu ở profile.json; luật kiểm tra
// (setProfile, frameUnlocked) ở @nxt/core reducers/profile.ts.
import profileJson from './profile.json';
import type { Reward } from './items';

/** Điều kiện mở khung; trường rỗng là không đòi, nhiều trường thì phải đủ cả. */
export interface FrameUnlock {
  /** campaign.cleared >= stage. */
  stage?: number;
  /** Cấp VIP tối thiểu. */
  vip?: number;
  /** Danh hiệu thành tựu đã có, khóa `<id chuỗi>:<chỉ số bậc>` như quests.titles. */
  title?: string;
  /** Sở hữu từ 1 vật phẩm này (không tiêu), ví dụ khung_nap_tuan từ mốc Tích Nạp. */
  item?: string;
}

export interface FrameDef {
  id: string;
  name: string;
  desc: string;
  unlock: FrameUnlock;
}

/** Dùng được khi đang có từ 1 vật phẩm item (không tiêu). */
export interface GreetingDef { id: string; name: string; text: string; item: string }
export interface FlagDef { id: string; name: string; desc: string; item: string }

export interface ProfileData {
  /** Ngôn ngữ set_settings nhận (mã như 'vi'). */
  langs: string[];
  /** Ngôn ngữ sắp có, màn Cài đặt hiện mà không chọn được. */
  langsSoon: string[];
  rename: { min: number; max: number; cost: Reward };
  /** Khung đầu tiên là khung mặc định (unlock rỗng). */
  frames: FrameDef[];
  /** Câu chào cho người ghé hồ sơ. */
  greetings: GreetingDef[];
  /** Cờ hiệu cạnh tên lúc vào Đấu trường, ảnh public/ui/flags/<id>.webp. */
  flags: FlagDef[];
}

export const profileData = profileJson as unknown as ProfileData;

/** Khóa story.seen đánh dấu đã dùng lượt đổi tên miễn phí. */
export const RENAME_SEEN = 'profile:renamed';

export function frameById(id: string, d: ProfileData = profileData): FrameDef | undefined {
  return d.frames.find(f => f.id === id);
}

export const flagById = (id: string, d: ProfileData = profileData): FlagDef | undefined => d.flags.find(f => f.id === id);
export const greetingById = (id: string, d: ProfileData = profileData): GreetingDef | undefined => d.greetings.find(g => g.id === id);

/** Khung mặc định: khung đầu danh sách. profile.frame rỗng đọc như khung này. */
export function defaultFrame(d: ProfileData = profileData): FrameDef {
  return d.frames[0]!;
}

/** Tên sau khi chuẩn hóa (NFC, cắt và gộp khoảng trắng). */
export function cleanName(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** Lỗi của tên đã chuẩn hóa, null là hợp lệ. Độ dài tính theo ký tự (code point), không theo UTF-16. */
export function nameError(name: string, d: ProfileData = profileData): string | null {
  const len = Array.from(name).length;
  if (len < d.rename.min || len > d.rename.max) return `Tên phải dài ${d.rename.min} đến ${d.rename.max} ký tự`;
  if (/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/u.test(name)) return 'Tên có ký tự không dùng được';
  return null;
}

/** Tiến độ cần để xét mở khung: ải đã qua, cấp VIP, danh hiệu đã có, kho vật phẩm (thiếu items thì khung theo vật phẩm còn khóa). */
export interface FrameProgress { cleared: number; vip: number; titles: readonly string[]; items?: Readonly<Record<string, number>> }

/** Khung đã mở chưa: đủ mọi điều kiện trong unlock. */
export function frameOpen(frame: FrameDef, p: FrameProgress): boolean {
  const u = frame.unlock;
  if (u.stage !== undefined && p.cleared < u.stage) return false;
  if (u.vip !== undefined && p.vip < u.vip) return false;
  if (u.title !== undefined && !p.titles.includes(u.title)) return false;
  if (u.item !== undefined && !((p.items?.[u.item] ?? 0) >= 1)) return false;
  return true;
}

/** Id khung đang đeo: rỗng hoặc id không còn trong danh sách đọc như khung mặc định. */
export function activeFrameId(frame: string, d: ProfileData = profileData): string {
  return d.frames.some(f => f.id === frame) ? frame : defaultFrame(d).id;
}

/**
 * Lỗi dữ liệu hồ sơ (rỗng là hợp lệ). itemIds để soát giá đổi tên, titles là mọi khóa danh hiệu có thể có
 * (`<id>:<bậc>` của các bậc có title trong achievements.json).
 */
export function validateProfile(d: ProfileData, itemIds: readonly string[], titles: readonly string[]): string[] {
  const errors: string[] = [];
  if (!d.langs.includes('vi')) errors.push('langs phải có vi');
  for (const l of d.langsSoon) if (d.langs.includes(l)) errors.push(`ngôn ngữ ${l} vừa có vừa sắp có`);
  const r = d.rename;
  if (!(Number.isInteger(r.min) && r.min >= 1 && Number.isInteger(r.max) && r.max >= r.min)) errors.push('rename: min, max hỏng');
  for (const c of r.cost) {
    if (!itemIds.includes(c.item)) errors.push(`rename: không có vật phẩm ${c.item}`);
    if (!(Number.isInteger(c.qty) && c.qty > 0)) errors.push(`rename: số lượng ${c.item} hỏng`);
  }
  if (d.frames.length === 0) errors.push('frames rỗng');
  else if (Object.keys(d.frames[0]!.unlock).length > 0) errors.push('khung đầu tiên phải mở sẵn');
  const seen = new Set<string>();
  for (const f of d.frames) {
    if (!/^[a-z0-9_]+$/.test(f.id)) errors.push(`khung ${f.id}: id phải là chữ thường, số, gạch dưới`);
    if (seen.has(f.id)) errors.push(`trùng khung ${f.id}`);
    seen.add(f.id);
    if (!f.name) errors.push(`khung ${f.id}: thiếu tên`);
    const u = f.unlock;
    if (u.stage !== undefined && !(Number.isInteger(u.stage) && u.stage > 0)) errors.push(`khung ${f.id}: stage hỏng`);
    if (u.vip !== undefined && !(Number.isInteger(u.vip) && u.vip > 0)) errors.push(`khung ${f.id}: vip hỏng`);
    if (u.title !== undefined && !titles.includes(u.title)) errors.push(`khung ${f.id}: không có danh hiệu ${u.title}`);
    if (u.item !== undefined && !itemIds.includes(u.item)) errors.push(`khung ${f.id}: không có vật phẩm ${u.item}`);
  }
  for (const [kind, list] of [['câu chào', d.greetings], ['cờ', d.flags]] as const) {
    const ids = new Set<string>();
    for (const x of list) {
      if (!/^[a-z0-9_]+$/.test(x.id)) errors.push(`${kind} ${x.id}: id phải là chữ thường, số, gạch dưới`);
      if (ids.has(x.id)) errors.push(`trùng ${kind} ${x.id}`);
      ids.add(x.id);
      if (!x.name) errors.push(`${kind} ${x.id}: thiếu tên`);
      if ('text' in x && !(x.text && x.text.length <= 60)) errors.push(`${kind} ${x.id}: câu rỗng hoặc dài quá 60 ký tự`);
      if (!itemIds.includes(x.item)) errors.push(`${kind} ${x.id}: không có vật phẩm ${x.item}`);
    }
  }
  return errors;
}
