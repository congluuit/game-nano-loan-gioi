// Caption clip và chữ chia sẻ của Rạp chiếu: câu hiện cuối clip, chọn theo kết cục.
// Câu dựa vào meme đang sống (vỏ theo mùa) gắn cờ season để lần rà hằng quý thay, không phải đọc lại toàn bộ.
import captionsJson from './captions.json';

/** Kết cục caption hợp: flawless (thắng không mất ai), close (thắng sát nút), win, lose, any (mọi trận). */
export type CaptionWhen = 'flawless' | 'close' | 'win' | 'lose' | 'any';
export const CAPTION_WHEN: readonly CaptionWhen[] = ['flawless', 'close', 'win', 'lose', 'any'];

/**
 * Chế độ trận của BattleScreen (khớp battle_end của @nxt/core), thêm summit_final: xem lại trận chung kết Giải Đỉnh Cao ở Rạp
 * (components/summit/ReplayBattle.tsx). Chế độ riêng (CAPTION_OWN_MODES) chỉ lấy câu gắn đúng chế độ đó, không lấy câu chung.
 */
export type CaptionMode = 'campaign' | 'tower' | 'dungeon' | 'puzzle' | 'elite' | 'boss' | 'arena' | 'gate' | 'summit_final';

/** Chế độ chỉ dùng câu riêng của mình (câu chung như "Thắng rồi, giờ đi treo máy tiếp" không hợp trận chung kết). */
export const CAPTION_OWN_MODES: readonly CaptionMode[] = ['summit_final'];

export interface CaptionDef {
  id: string;
  when: CaptionWhen;
  text: string;
  /** Chỉ dùng cho các chế độ này (không có: mọi chế độ). */
  modes?: CaptionMode[];
  /** Dựa vào meme theo mùa: rà hằng quý. */
  season?: boolean;
}

export interface CaptionsData {
  /** Chữ watermark góc clip. */
  watermark: string;
  hashtags: string[];
  /** Tiêu đề và câu kèm khi chia sẻ (Web Share API), caption cuối trận ghép thêm phía trước. */
  share: { title: string; text: string };
  captions: CaptionDef[];
}

export const captionsData = captionsJson as unknown as CaptionsData;

export interface CaptionContext {
  mode: CaptionMode;
  win: boolean;
  flawless: boolean;
  /** Thắng sát nút (phe ta còn ít máu), BattleScreen hoặc Theater tự tính. */
  close: boolean;
  /** Người xem không phải một trong hai bên (xem lại trận người khác): chỉ lấy câu any, không chấm thắng thua theo ai. */
  neutral?: boolean;
}

/** Kết cục ưu tiên của trận: câu hợp nhất trước, any sau cùng. */
export function captionWhens(ctx: CaptionContext): CaptionWhen[] {
  if (ctx.neutral) return ['any'];
  if (!ctx.win) return ['lose', 'any'];
  if (ctx.flawless) return ['flawless', 'win', 'any'];
  if (ctx.close) return ['close', 'win', 'any'];
  return ['win', 'any'];
}

/** Băm số nguyên (để cùng seed cùng câu). */
function mix(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Chọn caption cho trận: nhóm kết cục hợp nhất còn câu (lọc theo chế độ), trong nhóm chọn theo seed. */
export function pickCaption(ctx: CaptionContext, seed: number, d: CaptionsData = captionsData): CaptionDef | null {
  for (const w of captionWhens(ctx)) {
    const own = CAPTION_OWN_MODES.includes(ctx.mode);
    const list = d.captions.filter(c => c.when === w && (c.modes ? c.modes.includes(ctx.mode) : !own));
    if (list.length) return list[mix(seed) % list.length]!;
  }
  return null;
}

/** Chữ chia sẻ: caption, câu kèm, hashtag. */
export function shareText(caption: string | null, d: CaptionsData = captionsData): string {
  return [caption, d.share.text, d.hashtags.join(' ')].filter(Boolean).join('\n');
}

const MODES: readonly CaptionMode[] = ['campaign', 'tower', 'dungeon', 'puzzle', 'elite', 'boss', 'arena', 'gate', 'summit_final'];

/** Lỗi dữ liệu caption (rỗng là sạch): id trùng, kết cục lạ, chữ rỗng hoặc có gạch dài, thiếu nhóm. */
export function validateCaptions(d: CaptionsData = captionsData): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  if (!d.watermark.trim()) out.push('watermark rỗng');
  for (const c of d.captions) {
    if (ids.has(c.id)) out.push(`caption trùng id ${c.id}`);
    ids.add(c.id);
    if (!CAPTION_WHEN.includes(c.when)) out.push(`${c.id}: when lạ ${c.when}`);
    if (!c.text.trim()) out.push(`${c.id}: chữ rỗng`);
    if (/[–—]|--/.test(c.text)) out.push(`${c.id}: có gạch dài`);
    for (const m of c.modes ?? []) if (!MODES.includes(m)) out.push(`${c.id}: chế độ lạ ${m}`);
  }
  for (const w of CAPTION_WHEN) if (!d.captions.some(c => c.when === w)) out.push(`thiếu caption ${w}`);
  // Chế độ riêng cần đủ câu thắng, thua và any (người xem trung lập chỉ lấy any).
  for (const m of CAPTION_OWN_MODES) {
    for (const w of ['win', 'lose', 'any'] as const) {
      if (!d.captions.some(c => c.when === w && c.modes?.includes(m))) out.push(`thiếu caption ${w} cho ${m}`);
    }
  }
  return out;
}

/** Chế độ caption Rạp khi xem lại một trận Giải Đỉnh Cao: chung kết có câu riêng (summit_final), vòng khác dùng câu Đấu trường. */
export function summitCaptionMode(stage: string): CaptionMode {
  return stage === 'final' ? 'summit_final' : 'arena';
}
