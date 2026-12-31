// Tiện ích thuần của Bang: khóa tên, tuần, hồ sơ thành viên, câu hệ thống. Cấp bang, Boss của ngày,
// máu Boss Bang dùng hàm của @nxt/data guild.ts (core-guild) để server và reducer cùng một công thức. GuildActor, route, hook cùng dùng; test thuần ở test/guild-util.test.ts.
import { arenaPower, bossPower, dayKey, defaultContent } from '@nxt/core';
import type { GuildRole, PlayerState } from '@nxt/core';
import { economy, guildData, guildLine, guildText } from '@nxt/data';

const DAY_MS = 86_400_000;

/** Khóa so tên bang: bỏ dấu (cả đ), chữ thường, gộp khoảng trắng. Hai tên cùng khóa coi là trùng. */
export function guildNameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Tên bang hợp lệ: chữ (mọi ngôn ngữ), số, khoảng trắng đơn; độ dài theo guild.json name. Trả tên đã gọn hoặc lỗi. */
export function cleanGuildName(raw: unknown): { name: string } | { error: string } {
  if (typeof raw !== 'string') return { error: 'Thiếu tên bang' };
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  const { min, max } = guildData.name;
  if ([...name].length < min || [...name].length > max) return { error: `Tên bang dài ${min} đến ${max} ký tự` };
  if (!/^[\p{L}\p{N} ]+$/u.test(name)) return { error: 'Tên bang chỉ gồm chữ, số và khoảng trắng' };
  return { name };
}

/** Chữ tự do (giới thiệu, thông báo): bỏ ký tự điều khiển, cắt theo độ dài tối đa. */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return [...raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
}

/** Ngày game lúc now (05:00 giờ Việt Nam theo economy.daily). */
export const guildDay = (now: number): string => dayKey(now, economy.daily);

/** Khóa tuần của ngày game: ngày thứ hai đầu tuần (YYYY-MM-DD). */
export function guildWeek(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY_MS).toISOString().slice(0, 10);
}

/** Ngày game liền trước. */
export const prevGuildDay = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

/** Tên chức vụ để ghép câu (text/guild.vi.json ui). */
export function roleLabel(role: GuildRole): string {
  const ui = guildText.ui ?? {};
  if (role === 'leader') return ui['role_leader'] ?? 'Bang chủ';
  if (role === 'officer') return ui['role_deputy'] ?? 'Phó bang';
  return ui['role_member'] ?? 'Thành viên';
}

/** Câu hệ thống kind (chọn ngẫu nhiên trong danh sách); chưa có chữ thì câu dự phòng ngắn. */
export function guildSystemLine(kind: string, vars: Record<string, string | number>, pick = Math.floor(Math.random() * 1000)): string {
  return guildLine(kind, vars, pick) || [kind, ...Object.values(vars)].join(' ');
}

/** Hồ sơ thành viên lấy từ state người chơi: tên, ảnh, khung, lực chiến đội chiến dịch, ải cao nhất. */
export interface GuildProfile {
  name: string;
  avatar: string;
  frame: string;
  /** Lực chiến đội chiến dịch (hiện ở danh sách, xếp gợi ý bang). */
  power: number;
  /** Lực chiến đội Săn Boss (bossPower của core): máu Boss Bang theo thành viên (guildBossMaxHp của @nxt/data). */
  bossPower: number;
  stage: number;
}

export function profileOf(state: PlayerState): GuildProfile {
  const p = state.profile;
  const content = defaultContent();
  const safe = (f: () => number): number => { try { return Math.max(0, Math.round(f())) || 0; } catch { return 0; } };
  return {
    name: p.name, avatar: p.avatar, frame: p.frame, power: safe(() => arenaPower(state, content)),
    bossPower: safe(() => bossPower(state, content)), stage: state.campaign.cleared
  };
}

/** Lúc được vào bang khác sau khi rời (guild.json rejoinHours); 0 là không phải chờ. */
export function rejoinAt(state: PlayerState, now: number): number {
  const left = state.guild?.leftAt ?? 0;
  if (!left) return 0;
  const at = left + guildData.rejoinHours * 3_600_000;
  return at > now ? at : 0;
}

/** Id ngắn ngẫu nhiên (chữ thường và số). */
export function shortId(len = 10): string {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const b = crypto.getRandomValues(new Uint8Array(len));
  return [...b].map(x => abc[x % abc.length]).join('');
}
