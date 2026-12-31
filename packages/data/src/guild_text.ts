// Chữ của Bang (giữ file này và text/guild.vi.json): tên bang gợi ý, câu hệ thống trong chat và nhật ký,
// tên huy hiệu, chú thích sticker, chữ cố định của màn. game-guild và api-guild đọc qua guildText, guildLine.
import data from './text/guild.vi.json';

export interface GuildText {
  /** Tên bang gợi ý khi tạo. */
  names: string[];
  /** Câu hệ thống theo loại (join, leave, kick, role, create, boss_kill, level_up, ...), có chỗ thay {name}, {role}, {boss}, {level}. */
  system: Record<string, string[]>;
  badges: Record<string, string>;
  stickers: Record<string, string>;
  ui: Record<string, string>;
  /** Tiêu đề, thân thư hệ thống của bang (apps/api guild-mail.ts): donate_*, refund_*, boss_kill_*, có chỗ thay {tên}. */
  mail?: Record<string, string>;
}

export const guildText = data as unknown as GuildText;

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

/** Một câu hệ thống loại kind (chọn theo pick, thay biến); chưa có chữ thì rỗng. */
export function guildLine(kind: string, vars: Record<string, string | number> = {}, pick = 0): string {
  const list = guildText.system[kind] ?? [];
  const s = list.length ? list[Math.abs(Math.floor(pick)) % list.length]! : '';
  return fill(s, vars);
}

/** Chữ thư bang theo khóa (khối mail), thay biến; chưa có chữ thì dùng fallback. */
export function guildMailText(key: string, fallback: string, vars: Record<string, string | number> = {}): string {
  const s = guildText.mail?.[key];
  return fill(typeof s === 'string' && s ? s : fallback, vars);
}
