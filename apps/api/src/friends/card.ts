// Thẻ người chơi: dựng từ PlayerState, mã người chơi, vân tay lần ghi cuối trong SQLite của PlayerActor.
//   - cardOf: phần thẻ lấy từ state (tên, ảnh, khung, lực chiến đội chiến dịch, ải đã qua, bang, tướng trợ giúp kèm UnitInput chụp sẵn,
//     đội phòng thủ đã tính chỉ số như Đấu trường: lineups.defense, rỗng thì đội chiến dịch, bỏ tướng chưa sở hữu). Pet
//     Linh Thú đang mang (petInputOf) để Giao Hữu đặt right.pet; power (arenaPower) đã cộng lực chiến Linh Thú.
//   - newCode, normCode: mã 8 ký tự in hoa bỏ 0, O, 1, I (32 ký tự, khoảng 1,1 nghìn tỉ mã), cấp ngẫu nhiên, trùng thì cấp lại.
//   - CardPubStore: vân tay thẻ và lần cuối ghi last_seen (bảng friend_pub của PlayerActor); hook chỉ ghi D1 khi thẻ đổi, hoặc
//     last_seen cũ hơn SEEN_EVERY_MS.
import { activeFlag, activeGreeting, arenaPower, defaultContent, hashString, heroInput, isUnlocked, lineupOf, petInputOf, playerCodexBonus, stableStringify, teamInputOf } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { friendsData } from '@nxt/data';
import type { FriendHelper } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { PetInput, UnitInput } from '@nxt/sim';
import { guildNameKey } from '../objects/guild-util';

/** Bảng chữ của mã người chơi: không có 0, O, 1, I. */
export const CODE_ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LEN = 8;
const CODE_RE = new RegExp(`^[${CODE_ABC}]{${CODE_LEN}}$`);

/** Ghi last_seen không quá một lần mỗi chừng này (ms). */
export const SEEN_EVERY_MS = 5 * 60_000;

export function newCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return [...b].map(x => CODE_ABC[x % CODE_ABC.length]).join('');
}

/** Chuỗi người chơi gõ thành mã (bỏ khoảng trắng, gạch, chữ thường); không phải mã thì null. */
export function normCode(raw: string): string | null {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  return CODE_RE.test(s) ? s : null;
}

export type HelperCard = FriendHelper & { unit: UnitInput };

/** Phần thẻ dựng từ state (không có mã, last_seen). */
export interface CardBody {
  name: string;
  nameKey: string;
  avatar: string;
  frame: string;
  power: number;
  stage: number;
  guild: string;
  helpers: HelperCard[];
  defense: UnitInput[];
  /** Linh Thú đang mang (thiếu là không mang; thẻ không Linh Thú giữ y vân tay cũ). */
  pet?: PetInput;
  /** Id cờ hiệu, câu chào đang dùng (thiếu là không dùng, giữ y vân tay cũ). */
  flag?: string;
  greeting?: string;
}

const safe = (f: () => number): number => {
  try {
    return Math.max(0, Math.round(f())) || 0;
  } catch {
    return 0;
  }
};

/** Tướng trợ giúp của state (bỏ tướng không còn sở hữu, trùng), kèm UnitInput ở ô 0 (người mượn đặt lại ô). */
export function helpersOf(state: PlayerState): HelperCard[] {
  const content = defaultContent();
  const ids = state.friends?.helpers ?? [];
  const codex = playerCodexBonus(state, content);
  const out: HelperCard[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const h = state.heroes[id];
    if (!h || seen.has(id) || !content.sim.heroes[id]) continue;
    seen.add(id);
    const unit = heroInput(state, id, 0, content, codex);
    out.push({ heroId: id, level: unit.level ?? h.level, star: h.star, power: safe(() => teamPower([unit], content.sim)), unit });
  }
  return out;
}

/** Đội phòng thủ đã tính chỉ số (như ladderEntry của Đấu trường). */
export function defenseOf(state: PlayerState): UnitInput[] {
  const content = defaultContent();
  let slots = lineupOf(state, 'defense');
  if (!slots.length) slots = lineupOf(state, 'campaign');
  return teamInputOf(state, slots.filter(s => state.heroes[s.heroId] && content.sim.heroes[s.heroId]), content);
}

export function cardOf(state: PlayerState): CardBody {
  const p = state.profile;
  let pet: PetInput | undefined;
  try { pet = petInputOf(state, defaultContent()); } catch { pet = undefined; }
  const flag = activeFlag(state);
  const greeting = activeGreeting(state);
  return {
    name: p.name,
    nameKey: guildNameKey(p.name),
    avatar: p.avatar ?? '',
    frame: p.frame ?? '',
    power: safe(() => arenaPower(state, defaultContent())),
    stage: state.campaign.cleared,
    guild: state.guild?.name ?? '',
    helpers: helpersOf(state),
    defense: defenseOf(state),
    ...(pet ? { pet } : {}),
    ...(flag ? { flag } : {}),
    ...(greeting ? { greeting } : {})
  };
}

export const cardHash = (c: CardBody): string => hashString(stableStringify(c));

/** Đã mở Bạn bè (ải friendsData.feature). */
export function friendsUnlocked(state: PlayerState): boolean {
  const content = defaultContent();
  try {
    return isUnlocked(friendsData.feature, state, content);
  } catch {
    return false;
  }
}

/** Vân tay thẻ đã ghi và lần cuối ghi last_seen (một dòng trong SQLite của PlayerActor). */
export class CardPubStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS friend_pub (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, seen INTEGER NOT NULL)');
  }

  get(): { hash: string; seen: number } | null {
    return this.sql.exec<{ hash: string; seen: number }>('SELECT hash, seen FROM friend_pub WHERE id = 1').toArray()[0] ?? null;
  }

  put(hash: string, seen: number): void {
    this.sql.exec('INSERT OR REPLACE INTO friend_pub (id, hash, seen) VALUES (1, ?, ?)', hash, seen);
  }
}
