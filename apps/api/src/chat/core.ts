// Phần thuần của chat thế giới và chat riêng (giữ apps/api/src/chat/**). Không đụng Durable Object nên
// test chạy thẳng trong Node (test/chat-core.test.ts). Lọc từ cấm, làm sạch chữ, sticker dùng lại objects/guild-chat-core.ts.
//   - Tên instance: phòng Thế Giới `room:<n>` (n từ 1) trong cụm (`<cụm>/room:<n>`, Alpha giữ `room:<n>`), chat riêng
//     `dm:<a>~<b>` với a < b (không theo cụm: hai roleId đã đủ riêng).
//   - Id tin: phòng `<room>.<seq>`, chat riêng `dm.<seq>.<a>~<b>` (đủ để route báo cáo, xóa tìm lại DO mà không cần bảng phụ).
//   - Luật gửi (sendGate): cấm chat, cooldown chung world và recruit, cooldown tuyển bang, chặn lặp (so chữ đã gập dấu).
//   - Tin Hệ Thống: systemEventsOf đọc lệnh vừa chạy (ra UR, lên top 10 Đấu trường), systemText dựng câu, SystemThrottle giới
//     hạn số tin mỗi phút và gom phần dư.
import type { ChatAttach, ChatChannel, ChatMessage, CmdResult, Command, PlayerState } from '@nxt/core';
import { heroes, onlineWorldChat, worldChatText } from '@nxt/data';
import type { OnlineWorldChatData, WorldChatSystemEvent } from '@nxt/data';
import { cleanText, foldText } from '../objects/guild-chat-core';
import { parseWorldName, worldName } from '../names';

export const HUB_ROOM = 1;
export const roomName = (room: number): string => `room:${room}`;
/** Tên đầy đủ của phòng room trong cụm worldId (Alpha là ''). */
export const worldRoomName = (worldId: string, room: number): string => worldName(worldId, roomName(room));

/** Số phòng từ tên instance `[<cụm>/]room:<n>` (bỏ tiền tố cụm trước khi đọc); sai thì 0. */
export function roomOfName(full: string | undefined): number {
  const m = /^room:(\d{1,4})$/.exec(parseWorldName(full ?? '').name);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 ? n : 0;
}

export const PLAYER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Cặp chat riêng sắp thứ tự; cùng một người hay id sai thì null. */
export function dmPair(x: string, y: string): [string, string] | null {
  if (!PLAYER_ID_RE.test(x) || !PLAYER_ID_RE.test(y) || x === y) return null;
  return x < y ? [x, y] : [y, x];
}

export const dmName = (a: string, b: string): string => `dm:${a}~${b}`;

/** Cặp từ tên instance `dm:<a>~<b>`. */
export function pairOfName(name: string | undefined): [string, string] | null {
  const m = /^dm:([A-Za-z0-9_-]{1,64})~([A-Za-z0-9_-]{1,64})$/.exec(name ?? '');
  return m && m[1]! < m[2]! ? [m[1]!, m[2]!] : null;
}

export const roomMsgId = (room: number, seq: number): string => `${room}.${seq}`;
export const dmMsgId = (a: string, b: string, seq: number): string => `dm.${seq}.${a}~${b}`;

export type MsgRef = { kind: 'room'; room: number; seq: number } | { kind: 'dm'; a: string; b: string; seq: number };

/** Đọc id tin (xem đầu file); sai thì null. */
export function parseMsgId(id: unknown): MsgRef | null {
  if (typeof id !== 'string' || id.length > 200) return null;
  let m = /^(\d{1,4})\.(\d{1,15})$/.exec(id);
  if (m) {
    const room = Number(m[1]);
    const seq = Number(m[2]);
    return room >= 1 && seq >= 1 ? { kind: 'room', room, seq } : null;
  }
  m = /^dm\.(\d{1,15})\.([A-Za-z0-9_-]{1,64})~([A-Za-z0-9_-]{1,64})$/.exec(id);
  if (m && m[2]! < m[3]!) {
    const seq = Number(m[1]);
    return seq >= 1 ? { kind: 'dm', a: m[2]!, b: m[3]!, seq } : null;
  }
  return null;
}

/** Chữ so lặp: làm sạch, gập dấu, bỏ dấu câu, gộp khoảng trắng. */
export function dupKey(text: string): string {
  return foldText(cleanText(text)).replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

/** Lịch sử gần đây của một người trong phòng (tin mới trước). */
export interface SentRow {
  at: number;
  channel: ChatChannel;
  /** dupKey của chữ (sticker là 'sticker:<id>'). */
  dup: string;
}

export type GateResult = { ok: true } | { ok: false; error: string; retryAt?: number };

export const ERR_MUTED = 'Bạn đang bị cấm chat';
export const ERR_FAST = 'Gửi nhanh quá, chờ chút rồi gửi tiếp';
export const ERR_RECRUIT_FAST = 'Tin tuyển bang chỉ đăng được vài phút một lần';
export const ERR_DUP = 'Tin này vừa gửi rồi, đổi câu khác nhé';

/**
 * Luật gửi kênh world, recruit: cấm chat (muteUntil), một tin mỗi cooldownSec giây (mọi kênh), tin recruit mỗi recruitCooldownSec
 * giây, cùng dup trong dupWindowSec giây. recent là tin của người đó, mới trước (đủ dài để phủ cửa sổ lớn nhất).
 */
export function sendGate(
  recent: readonly SentRow[], channel: 'world' | 'recruit', dup: string, now: number, muteUntil = 0, d: OnlineWorldChatData = onlineWorldChat
): GateResult {
  if (muteUntil > now) return { ok: false, error: ERR_MUTED, retryAt: muteUntil };
  const last = recent.reduce((m, r) => Math.max(m, r.at), 0);
  if (last && now < last + d.cooldownSec * 1000) return { ok: false, error: ERR_FAST, retryAt: last + d.cooldownSec * 1000 };
  if (channel === 'recruit') {
    const lastR = recent.reduce((m, r) => (r.channel === 'recruit' ? Math.max(m, r.at) : m), 0);
    if (lastR && now < lastR + d.recruitCooldownSec * 1000) {
      return { ok: false, error: ERR_RECRUIT_FAST, retryAt: lastR + d.recruitCooldownSec * 1000 };
    }
  }
  if (dup && recent.some(r => r.dup === dup && r.at > now - d.dupWindowSec * 1000)) return { ok: false, error: ERR_DUP };
  return { ok: true };
}

/** Cửa sổ lịch sử sendGate cần (ms). */
export const gateWindowMs = (d: OnlineWorldChatData = onlineWorldChat): number =>
  Math.max(d.cooldownSec, d.recruitCooldownSec, d.dupWindowSec) * 1000;

// Đính kèm (phần kiểm hình dạng; số liệu lấy từ state ở chat/attach.ts)

const ID_RE = /^[A-Za-z0-9_:-]{1,64}$/;
export const TEAM_MAX = 6;
export const CAPTION_MAX = 60;

/** Kiểm hình dạng đính kèm client gửi; trả bản chỉ còn trường cần (số do server điền lại), sai thì chuỗi lỗi. */
export function attachShape(raw: unknown): { ok: true; attach: ChatAttach } | { ok: false; error: string } {
  const x = raw as Record<string, unknown> | null;
  const bad = { ok: false as const, error: 'Đính kèm không hợp lệ' };
  if (!x || typeof x !== 'object' || Array.isArray(x)) return bad;
  switch (x['kind']) {
    case 'hero':
      return typeof x['heroId'] === 'string' && ID_RE.test(x['heroId'])
        ? { ok: true, attach: { kind: 'hero', heroId: x['heroId'], star: 0, level: 0, power: 0 } } : bad;
    case 'team': {
      const units = x['units'];
      if (!Array.isArray(units) || !units.length || units.length > TEAM_MAX) return bad;
      const seenHero = new Set<string>();
      const seenCell = new Set<number>();
      const out: Array<{ heroId: string; cell: number; star: number; level: number }> = [];
      for (const u of units as Array<Record<string, unknown> | null>) {
        const heroId = u?.['heroId'];
        const cell = u?.['cell'];
        if (typeof heroId !== 'string' || !ID_RE.test(heroId) || seenHero.has(heroId)) return bad;
        if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell > 8 || seenCell.has(cell)) return bad;
        seenHero.add(heroId);
        seenCell.add(cell);
        out.push({ heroId, cell, star: 0, level: 0 });
      }
      const f = x['formation'];
      if (f !== undefined && (typeof f !== 'string' || !ID_RE.test(f))) return bad;
      return { ok: true, attach: { kind: 'team', units: out, ...(typeof f === 'string' ? { formation: f } : {}), power: 0 } };
    }
    case 'clip': {
      const id = x['clipId'];
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(id)) return bad;
      const cap = x['caption'];
      if (cap !== undefined && typeof cap !== 'string') return bad;
      const caption = typeof cap === 'string' ? Array.from(cleanText(cap)).slice(0, CAPTION_MAX).join('') : '';
      return { ok: true, attach: { kind: 'clip', clipId: id, ...(caption ? { caption } : {}) } };
    }
    case 'guild':
      return typeof x['guildId'] === 'string' && ID_RE.test(x['guildId'])
        ? { ok: true, attach: { kind: 'guild', guildId: x['guildId'], name: '', members: 0, minStage: 0 } } : bad;
    default:
      return bad;
  }
}

// Tin Hệ Thống

export interface SystemEvent {
  kind: WorldChatSystemEvent;
  playerId: string;
  name: string;
  /** ur_pull: tướng UR vừa ra (có thể nhiều). */
  heroes?: string[];
  /** arena_top10: hạng mới. */
  rank?: number;
}

const TOP = 10;

/** Sự kiện Hệ Thống của một lệnh vừa chạy thành công (lệnh dev_* bỏ qua). */
export function systemEventsOf(cmd: Command, before: PlayerState, after: PlayerState, result: CmdResult, playerId: string): SystemEvent[] {
  if (cmd.kind.startsWith('dev_')) return [];
  const name = after.profile.name || 'Một đạo hữu giấu tên';
  const out: SystemEvent[] = [];
  const urs = (result.gacha ?? []).filter(p => p.rarity === 'UR').map(p => p.heroId);
  if (urs.length) out.push({ kind: 'ur_pull', playerId, name, heroes: [...new Set(urs)] });
  const was = before.arena?.rank ?? 0;
  const now = after.arena?.rank ?? 0;
  if (now >= 1 && now <= TOP && (was < 1 || was > TOP || (now === 1 && was !== 1))) out.push({ kind: 'arena_top10', playerId, name, rank: now });
  return out;
}

function pickLine(key: string, rand: () => number): string {
  const v = worldChatText.system[key];
  const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
  return list.length ? list[Math.floor(rand() * list.length) % list.length]! : '';
}

const heroName = (id: string): string => heroes[id]?.name ?? id;

/** Câu cho một sự kiện. */
export function systemText(ev: SystemEvent, rand: () => number = Math.random): string {
  const key = ev.kind === 'arena_top10' && ev.rank === 1 ? 'arena_top1' : ev.kind;
  return pickLine(key, rand)
    .replace(/\{name\}/g, ev.name)
    .replace(/\{hero\}/g, (ev.heroes ?? []).map(heroName).join(', '))
    .replace(/\{rank\}/g, String(ev.rank ?? ''));
}

/** Kể tên tối đa chừng này người trong câu gom. */
export const GROUP_NAMES = 3;

/** Câu gom nhiều sự kiện cùng loại. */
export function systemGroupText(kind: WorldChatSystemEvent, names: readonly string[], rand: () => number = Math.random): string {
  const uniq = [...new Set(names)];
  const shown = uniq.slice(0, GROUP_NAMES);
  const more = uniq.length - shown.length;
  const moreText = more > 0 ? pickLine('groupMore', rand).replace(/\{more\}/g, String(more)) : '';
  return pickLine(`${kind}_group`, rand).replace(/\{names\}/g, shown.join(', ')).replace(/\{more\}/g, moreText);
}

/**
 * Giới hạn tin Hệ Thống: trong 60 giây gần nhất đã gửi dưới perMinute tin và không có tin đang chờ thì gửi ngay; còn lại vào hàng
 * chờ, tới mốc flushAt thì gom theo loại (một loại một tin; loại chỉ có một sự kiện thì dùng câu thường).
 */
export function throttleDecision(sentAts: readonly number[], pending: number, now: number, perMinute: number): { now: true } | { now: false; flushAt: number } {
  const recent = sentAts.filter(t => t > now - 60_000).sort((a, b) => a - b);
  if (!pending && recent.length < perMinute) return { now: true };
  const flushAt = recent.length >= perMinute ? recent[recent.length - perMinute]! + 60_000 : now + 1000;
  return { now: false, flushAt: Math.max(now + 1000, flushAt) };
}

/** Gom hàng chờ thành câu: mỗi loại một câu. */
export function flushTexts(pending: readonly SystemEvent[], rand: () => number = Math.random): string[] {
  const byKind = new Map<WorldChatSystemEvent, SystemEvent[]>();
  for (const ev of pending) byKind.set(ev.kind, [...(byKind.get(ev.kind) ?? []), ev]);
  const out: string[] = [];
  for (const [kind, evs] of byKind) {
    out.push(evs.length === 1 ? systemText(evs[0]!, rand) : systemGroupText(kind, evs.map(e => e.name), rand));
  }
  return out.filter(Boolean);
}

/** Tin Hệ Thống (không có người gửi). */
export function systemMessage(text: string, at: number): Omit<ChatMessage, 'id'> {
  return { at, channel: 'system', kind: 'system', text: Array.from(text.normalize('NFC').trim()).slice(0, 300).join('') };
}

// Báo cáo

export const REPORT_REASONS = ['spam', 'abuse', 'scam', 'other'] as const;
export const isReportReason = (x: unknown): x is (typeof REPORT_REASONS)[number] =>
  typeof x === 'string' && (REPORT_REASONS as readonly string[]).includes(x);
export const isChannel = (x: unknown): x is ChatChannel => x === 'world' || x === 'recruit' || x === 'system' || x === 'dm';
