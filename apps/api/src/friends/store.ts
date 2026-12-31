// Bạn bè trên D1 (bảng ở migrations/0018_friends.sql). Route routes/friends.ts, hook
// objects/hooks/friends.ts và người ảo virtual/friends.ts cùng đi qua lớp này để luật giống nhau:
//   - Tối đa friendsData.maxFriends bạn mỗi bên (kiểm trong cùng lô D1 lúc ghi, hai người cùng nhận không vượt trần).
//   - Lời mời hết hạn sau friendsData.inviteDays ngày; mời người đang mời mình thì thành bạn luôn; đã là bạn thì thôi.
//   - Chặn: gỡ bạn, lời mời, lời mượn hai chiều; hai bên không tìm thấy, không gợi ý, không mời, không mượn tướng của nhau.
//   - Gợi ý: người đã mở Bạn bè, online trong onlineDays ngày, cùng tầm ải (cửa sổ quanh ải của mình, thiếu thì nới), chưa là bạn,
//     không có lời mời hai chiều, không chặn.
//   - Mượn người lạ: chỉ người đã hiện trong GET /v1/friends/helpers của mình trong OFFER_MS (bảng borrow_offers).
//   - (migrations/0021_world.sql): mọi bảng có server_id (máy chủ của người ở cột player_id) để lọc và xóa nhanh. Thẻ ghi
//     server_id theo phạm vi của người gọi (FriendScope); dòng quan hệ lấy server_id từ thẻ của người ở cột player_id (thiếu thẻ thì
//     alpha). Tìm, gợi ý, người lạ cho mượn, kết bạn chỉ trong cụm của người gọi (scope.servers là các máy chủ cùng cụm). Không có
//     scope (code cũ, người ảo) thì không lọc cụm.
//   -: cột defense là JSON mảng UnitInput (thẻ cũ, không mang Linh Thú) hay { team, pet } khi có Linh Thú; không đổi
//     schema D1. defenseOfRow, petOfRow đọc cả hai dạng; pet hỏng thì bỏ.
import { ALPHA_SERVER_ID, cleanPetInput, dayKey, defaultContent } from '@nxt/core';
import type { BorrowedUnit, BorrowPick, PlayerState } from '@nxt/core';
import { economy, friendsData, MOCK_FRIEND_PREFIX, unlockData } from '@nxt/data';
import type { BorrowOffer, FriendCard, FriendsData, FriendsList } from '@nxt/data';
import type { PetInput, UnitInput } from '@nxt/sim';
import type { Env } from '../env';
import { serversOfWorld } from '../servers/world-objects';
import { cardOf, newCode, normCode } from './card';
import type { CardBody, HelperCard } from './card';

const DAY_MS = 86_400_000;
/** Lời mượn người lạ còn hạn chừng này sau khi hiện trong danh sách helpers. */
export const OFFER_MS = DAY_MS;
/** Trần lời mời đang chờ một người gửi đi (chống rải lời mời). */
export const MAX_OUTGOING = 50;
/** Trần số người một người chặn. */
export const MAX_BLOCKS = 200;
/** Số dòng tối đa của tìm kiếm. */
export const SEARCH_LIMIT = 20;
const REASON_MAX = 200;

export interface CardRow {
  player_id: string;
  server_id: string;
  code: string;
  name: string;
  avatar: string;
  frame: string;
  power: number;
  stage: number;
  last_seen: number;
  guild: string;
  helpers: string;
  defense: string;
  flag: string;
  greeting: string;
}

const CARD_COLS = 'c.player_id, c.server_id, c.code, c.name, c.avatar, c.frame, c.power, c.stage, c.last_seen, c.guild, c.helpers, c.defense, c.flag, c.greeting';

function parseJson<T>(s: string, dflt: T): T {
  try {
    const v = JSON.parse(s) as unknown;
    return (v ?? dflt) as T;
  } catch {
    return dflt;
  }
}

export const helpersOfRow = (r: CardRow): HelperCard[] => {
  const v = parseJson<HelperCard[]>(r.helpers, []);
  return Array.isArray(v) ? v.filter(h => h && typeof h.heroId === 'string' && h.unit && typeof h.unit === 'object') : [];
};

export const defenseOfRow = (r: CardRow): UnitInput[] => {
  const v = parseJson<unknown>(r.defense, []);
  if (Array.isArray(v)) return v as UnitInput[];
  const team = v && typeof v === 'object' ? (v as { team?: unknown }).team : undefined;
  return Array.isArray(team) ? (team as UnitInput[]) : [];
};

/** Linh Thú đã chụp của thẻ (dạng { team, pet } của cột defense); thẻ cũ hay hỏng thì undefined. */
export const petOfRow = (r: CardRow): PetInput | undefined => {
  const v = parseJson<unknown>(r.defense, []);
  return v && typeof v === 'object' && !Array.isArray(v) ? cleanPetInput((v as { pet?: unknown }).pet, defaultContent()) : undefined;
};

/** Giá trị cột defense của thẻ: mảng như cũ khi không có Linh Thú. */
export const defenseJson = (c: Pick<CardBody, 'defense' | 'pet'>): string => JSON.stringify(c.pet ? { team: c.defense, pet: c.pet } : c.defense);

export function toCard(r: CardRow): FriendCard {
  return {
    playerId: r.player_id,
    code: r.code,
    name: r.name,
    ...(r.avatar ? { avatar: r.avatar } : {}),
    ...(r.frame ? { frame: r.frame } : {}),
    power: Number(r.power) || 0,
    stage: Number(r.stage) || 0,
    lastSeen: Number(r.last_seen) || 0,
    ...(r.guild ? { guild: r.guild } : {}),
    ...(r.flag ? { flag: r.flag } : {}),
    ...(r.greeting ? { greeting: r.greeting } : {}),
    helpers: helpersOfRow(r).map(h => ({ heroId: h.heroId, level: h.level, star: h.star, power: h.power }))
  };
}

/** Ải mở Bạn bè (người chưa tới không hiện trong gợi ý). */
export const friendsStage = (): number => unlockData.features.find(f => f.id === friendsData.feature)?.stage ?? 0;

/** Phạm vi của người gọi: máy chủ của mình (server_id của thẻ) và mọi máy chủ cùng cụm (tìm, gợi ý, kết bạn). */
export interface FriendScope {
  serverId: string;
  servers: readonly string[];
}

/** Phạm vi của nhân vật ở máy chủ serverId thuộc cụm worldId (route: c.var.serverId, c.var.worldId; hook: h.serverId, h.worldId). */
export async function friendScopeOf(env: Env, serverId: string, worldId: string): Promise<FriendScope> {
  const servers = await serversOfWorld(env, worldId ?? '');
  const me = serverId || ALPHA_SERVER_ID;
  return { serverId: me, servers: servers.includes(me) ? servers : [...servers, me] };
}

/** server_id của người ở tham số p (theo thẻ, thiếu thẻ thì alpha). */
const SRV = (p: string): string => `COALESCE((SELECT server_id FROM player_card WHERE player_id = ${p}), '${ALPHA_SERVER_ID}')`;

/** Kết quả thao tác: lỗi kèm mã HTTP. */
export type FriendOp = { ok: true; friends?: boolean } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

const fail = (status: 400 | 403 | 404 | 409, error: string): FriendOp => ({ ok: false, status, error });

/** Lớp D1 của bạn bè cho một thời điểm now. d đổi được để test (trần, hạn). */
export class FriendsDb {
  constructor(
    private readonly db: D1Database, private readonly now: number, private readonly d: FriendsData = friendsData,
    private readonly scope?: FriendScope
  ) {}

  /** Điều kiện SQL thẻ c thuộc cụm của người gọi (tham số param là JSON danh sách máy chủ); không có scope thì luôn đúng. */
  private inWorld(param: string): string {
    return this.scope ? `c.server_id IN (SELECT value FROM json_each(${param}))` : '1 = 1';
  }

  private get worldJson(): string {
    return JSON.stringify(this.scope?.servers ?? []);
  }

  /** Thẻ thuộc cụm của người gọi (không có scope thì mọi thẻ). */
  inScope(r: Pick<CardRow, 'server_id'>): boolean {
    return !this.scope || this.scope.servers.includes(r.server_id);
  }

  get inviteCutoff(): number {
    return this.now - this.d.inviteDays * DAY_MS;
  }

  get suggestCount(): number {
    return this.d.suggest;
  }

  // Thẻ

  async card(playerId: string): Promise<CardRow | null> {
    return this.db.prepare(`SELECT ${CARD_COLS} FROM player_card c WHERE c.player_id = ?1`).bind(playerId).first<CardRow>();
  }

  async cardByCode(code: string): Promise<CardRow | null> {
    return this.db.prepare(`SELECT ${CARD_COLS} FROM player_card c WHERE c.code = ?1`).bind(code).first<CardRow>();
  }

  /** Người theo mã hay playerId. */
  async resolve(to: string): Promise<CardRow | null> {
    const code = normCode(to);
    if (code) {
      const r = await this.cardByCode(code);
      if (r) return r;
    }
    return to.length <= 64 ? this.card(to) : null;
  }

  /**
   * Ghi thẻ (thêm mới thì cấp mã; có rồi thì giữ mã). seen có thì ghi last_seen, không thì giữ (thẻ mới lấy now). Trả mã.
   * Mã trùng (hiếm) thì cấp lại, tối đa vài lần.
   */
  async upsert(playerId: string, c: CardBody, seen?: number): Promise<string> {
    const helpers = JSON.stringify(c.helpers);
    const defense = defenseJson(c);
    for (let t = 0; t < 5; t++) {
      try {
        const row = await this.db.prepare(`INSERT INTO player_card (player_id, code, name, name_key, avatar, frame, power, stage, last_seen, guild,
            helpers, defense, updated_at, server_id, flag, greeting) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
          ON CONFLICT (player_id) DO UPDATE SET ${this.scope ? 'server_id = excluded.server_id, ' : ''}name = excluded.name, name_key = excluded.name_key, avatar = excluded.avatar,
            frame = excluded.frame, power = excluded.power, stage = excluded.stage, guild = excluded.guild, helpers = excluded.helpers,
            flag = excluded.flag, greeting = excluded.greeting, defense = excluded.defense, updated_at = excluded.updated_at, last_seen = ${seen !== undefined ? 'excluded.last_seen' : 'player_card.last_seen'}
          RETURNING code`)
          .bind(playerId, newCode(), c.name, c.nameKey, c.avatar, c.frame, c.power, c.stage, seen ?? this.now, c.guild, helpers, defense, this.now,
            this.scope?.serverId ?? ALPHA_SERVER_ID, c.flag ?? '', c.greeting ?? '')
          .first<{ code: string }>();
        if (row?.code) return row.code;
      } catch (e) {
        if (!/UNIQUE/i.test(String(e))) throw e;
      }
    }
    throw new Error('không cấp được mã người chơi');
  }

  async touch(playerId: string, seen: number): Promise<void> {
    await this.db.prepare('UPDATE player_card SET last_seen = ?2 WHERE player_id = ?1 AND last_seen < ?2').bind(playerId, seen).run();
  }

  /** Thẻ của người chơi, chưa có thì dựng từ state (route gọi để người chưa chạy lệnh nào vẫn có mã). */
  async ensure(playerId: string, state: () => Promise<PlayerState>): Promise<CardRow> {
    const have = await this.card(playerId);
    if (have) return have;
    await this.upsert(playerId, cardOf(await state()), this.now);
    const row = await this.card(playerId);
    if (!row) throw new Error('không ghi được thẻ người chơi');
    return row;
  }

  // Quan hệ

  async friendIds(playerId: string): Promise<string[]> {
    const rows = await this.db.prepare('SELECT friend_id FROM friends WHERE player_id = ?1').bind(playerId).all<{ friend_id: string }>();
    return rows.results.map(r => r.friend_id);
  }

  async isFriend(a: string, b: string): Promise<boolean> {
    return !!(await this.db.prepare('SELECT 1 AS x FROM friends WHERE player_id = ?1 AND friend_id = ?2').bind(a, b).first());
  }

  async friendCount(playerId: string): Promise<number> {
    return (await this.db.prepare('SELECT COUNT(*) AS n FROM friends WHERE player_id = ?1').bind(playerId).first<{ n: number }>())?.n ?? 0;
  }

  /** a chặn b hay b chặn a: 'me' là a chặn, 'them' là b chặn a. */
  async blockedBetween(a: string, b: string): Promise<'me' | 'them' | null> {
    const rows = await this.db.prepare(`SELECT player_id FROM friend_blocks WHERE (player_id = ?1 AND blocked_id = ?2)
      OR (player_id = ?2 AND blocked_id = ?1)`).bind(a, b).all<{ player_id: string }>();
    if (rows.results.some(r => r.player_id === a)) return 'me';
    return rows.results.length ? 'them' : null;
  }

  async inviteAt(from: string, to: string): Promise<number | null> {
    const r = await this.db.prepare('SELECT at FROM friend_invites WHERE player_id = ?1 AND to_id = ?2 AND at >= ?3')
      .bind(from, to, this.inviteCutoff).first<{ at: number }>();
    return r ? r.at : null;
  }

  /** Dọn lời mời hết hạn (mọi người, theo chỉ mục at). */
  async sweepInvites(): Promise<void> {
    await this.db.prepare('DELETE FROM friend_invites WHERE at < ?1').bind(this.inviteCutoff).run();
  }

  /**
   * Thành bạn (a nhận lời b hay hai bên mời nhau): một lô D1 thêm hai dòng nếu cả hai còn chỗ, xóa lời mời hai chiều. Đầy thì báo
   * bên nào đầy.
   */
  async makeFriends(a: string, b: string): Promise<FriendOp> {
    const max = this.d.maxFriends;
    await this.db.batch([
      this.db.prepare(`INSERT OR IGNORE INTO friends (player_id, friend_id, since, server_id)
        SELECT ?1, ?2, ?3, ${SRV('?1')} WHERE (SELECT COUNT(*) FROM friends WHERE player_id = ?1) < ?4 AND (SELECT COUNT(*) FROM friends WHERE player_id = ?2) < ?4`)
        .bind(a, b, this.now, max),
      this.db.prepare(`INSERT OR IGNORE INTO friends (player_id, friend_id, since, server_id)
        SELECT ?2, ?1, ?3, ${SRV('?2')} WHERE EXISTS (SELECT 1 FROM friends WHERE player_id = ?1 AND friend_id = ?2)`).bind(a, b, this.now),
      this.db.prepare(`DELETE FROM friend_invites WHERE ((player_id = ?1 AND to_id = ?2) OR (player_id = ?2 AND to_id = ?1))
        AND EXISTS (SELECT 1 FROM friends WHERE player_id = ?1 AND friend_id = ?2)`).bind(a, b),
      this.db.prepare('DELETE FROM borrow_offers WHERE (player_id = ?1 AND owner_id = ?2) OR (player_id = ?2 AND owner_id = ?1)').bind(a, b)
    ]);
    if (await this.isFriend(a, b)) return { ok: true, friends: true };
    if ((await this.friendCount(a)) >= max) return fail(409, `Danh sách bạn đã đủ ${max} người`);
    return fail(409, `Danh sách bạn của người này đã đủ ${max} người`);
  }

  /** from mời to (to là mã hay playerId đã tra thành thẻ). */
  async request(from: string, target: CardRow | null): Promise<FriendOp> {
    if (!target || !this.inScope(target)) return fail(404, 'Không tìm thấy người chơi');
    const to = target.player_id;
    if (to === from) return fail(400, 'Không tự kết bạn với chính mình');
    const blocked = await this.blockedBetween(from, to);
    if (blocked === 'them') return fail(404, 'Không tìm thấy người chơi');
    if (blocked === 'me') return fail(409, 'Bạn đang chặn người này, bỏ chặn trước');
    if (await this.isFriend(from, to)) return { ok: true, friends: true };
    // Người kia đã mời mình (còn hạn): thành bạn luôn.
    if ((await this.inviteAt(to, from)) !== null) return this.makeFriends(from, to);
    const max = this.d.maxFriends;
    if ((await this.friendCount(from)) >= max) return fail(409, `Danh sách bạn đã đủ ${max} người`);
    if ((await this.friendCount(to)) >= max) return fail(409, `Danh sách bạn của người này đã đủ ${max} người`);
    const out = (await this.db.prepare('SELECT COUNT(*) AS n FROM friend_invites WHERE player_id = ?1 AND at >= ?2')
      .bind(from, this.inviteCutoff).first<{ n: number }>())?.n ?? 0;
    const again = (await this.inviteAt(from, to)) !== null;
    if (!again && out >= MAX_OUTGOING) return fail(409, `Đang chờ quá ${MAX_OUTGOING} lời mời, chờ người ta trả lời đã`);
    await this.db.prepare(`INSERT OR REPLACE INTO friend_invites (player_id, to_id, at, server_id) VALUES (?1, ?2, ?3, ${SRV('?1')})`)
      .bind(from, to, this.now).run();
    return { ok: true, friends: false };
  }

  /** me nhận lời mời của from. */
  async accept(me: string, from: string): Promise<FriendOp> {
    if (await this.isFriend(me, from)) return { ok: true, friends: true };
    if ((await this.inviteAt(from, me)) === null) return fail(404, 'Lời mời đã hết hạn hoặc không còn');
    if (await this.blockedBetween(me, from)) return fail(404, 'Lời mời đã hết hạn hoặc không còn');
    return this.makeFriends(me, from);
  }

  async decline(me: string, from: string): Promise<void> {
    await this.db.prepare('DELETE FROM friend_invites WHERE player_id = ?1 AND to_id = ?2').bind(from, me).run();
  }

  /** Gỡ bạn (và hủy lời mời mình gửi người đó nếu có). */
  async remove(me: string, id: string): Promise<void> {
    await this.db.batch([
      this.db.prepare('DELETE FROM friends WHERE (player_id = ?1 AND friend_id = ?2) OR (player_id = ?2 AND friend_id = ?1)').bind(me, id),
      this.db.prepare('DELETE FROM friend_invites WHERE player_id = ?1 AND to_id = ?2').bind(me, id),
      this.db.prepare('DELETE FROM borrow_offers WHERE (player_id = ?1 AND owner_id = ?2) OR (player_id = ?2 AND owner_id = ?1)').bind(me, id)
    ]);
  }

  async block(me: string, id: string): Promise<FriendOp> {
    if (me === id) return fail(400, 'Không tự chặn chính mình');
    const n = (await this.db.prepare('SELECT COUNT(*) AS n FROM friend_blocks WHERE player_id = ?1').bind(me).first<{ n: number }>())?.n ?? 0;
    const already = (await this.blockedBetween(me, id)) === 'me';
    if (!already && n >= MAX_BLOCKS) return fail(409, `Đã chặn ${MAX_BLOCKS} người, bỏ chặn bớt trước`);
    await this.db.batch([
      this.db.prepare(`INSERT OR REPLACE INTO friend_blocks (player_id, blocked_id, at, server_id) VALUES (?1, ?2, ?3, ${SRV('?1')})`)
        .bind(me, id, this.now),
      this.db.prepare('DELETE FROM friends WHERE (player_id = ?1 AND friend_id = ?2) OR (player_id = ?2 AND friend_id = ?1)').bind(me, id),
      this.db.prepare('DELETE FROM friend_invites WHERE (player_id = ?1 AND to_id = ?2) OR (player_id = ?2 AND to_id = ?1)').bind(me, id),
      this.db.prepare('DELETE FROM borrow_offers WHERE (player_id = ?1 AND owner_id = ?2) OR (player_id = ?2 AND owner_id = ?1)').bind(me, id)
    ]);
    return { ok: true };
  }

  async unblock(me: string, id: string): Promise<void> {
    await this.db.prepare('DELETE FROM friend_blocks WHERE player_id = ?1 AND blocked_id = ?2').bind(me, id).run();
  }

  async report(me: string, id: string, reason: string): Promise<FriendOp> {
    if (me === id) return fail(400, 'Không tự báo cáo chính mình');
    await this.db.prepare(`INSERT OR REPLACE INTO friend_reports (player_id, target_id, reason, at, server_id) VALUES (?1, ?2, ?3, ?4, ${SRV('?1')})`)
      .bind(me, id, reason.slice(0, REASON_MAX), this.now).run();
    return { ok: true };
  }

  // Danh sách

  /** Điều kiện SQL loại người chặn hai chiều với ?1 (cột c.player_id). */
  private static readonly NOT_BLOCKED = `c.player_id NOT IN (SELECT blocked_id FROM friend_blocks WHERE player_id = ?1)
    AND c.player_id NOT IN (SELECT player_id FROM friend_blocks WHERE blocked_id = ?1)`;

  async list(me: string, state: PlayerState | null, myCode: string): Promise<FriendsList> {
    const cut = this.inviteCutoff;
    const [fr, inc, out, bl] = await this.db.batch<CardRow & { since?: number; at?: number }>([
      this.db.prepare(`SELECT ${CARD_COLS}, f.since AS since FROM friends f JOIN player_card c ON c.player_id = f.friend_id
        WHERE f.player_id = ?1 ORDER BY c.last_seen DESC`).bind(me),
      this.db.prepare(`SELECT ${CARD_COLS}, i.at AS at FROM friend_invites i JOIN player_card c ON c.player_id = i.player_id
        WHERE i.to_id = ?1 AND i.at >= ?2 ORDER BY i.at DESC`).bind(me, cut),
      this.db.prepare(`SELECT ${CARD_COLS}, i.at AS at FROM friend_invites i JOIN player_card c ON c.player_id = i.to_id
        WHERE i.player_id = ?1 AND i.at >= ?2 ORDER BY i.at DESC`).bind(me, cut),
      this.db.prepare(`SELECT ${CARD_COLS} FROM friend_blocks b JOIN player_card c ON c.player_id = b.blocked_id
        WHERE b.player_id = ?1 ORDER BY b.at DESC`).bind(me)
    ]);
    const sent = sentToday(state, this.now);
    return {
      friends: (fr?.results ?? []).map(r => ({ ...toCard(r), since: Number(r.since) || 0, sentToday: sent.has(r.player_id) })),
      incoming: (inc?.results ?? []).map(r => ({ ...toCard(r), at: Number(r.at) || 0 })),
      outgoing: (out?.results ?? []).map(r => ({ ...toCard(r), at: Number(r.at) || 0 })),
      blocked: (bl?.results ?? []).map(toCard),
      me: { code: myCode }
    };
  }

  /** Tìm theo mã (đúng cả mã) hay tên (tiền tố, bỏ dấu, không phân biệt hoa thường). */
  async search(me: string, q: string, nameKey: string): Promise<FriendCard[]> {
    const out: CardRow[] = [];
    const code = normCode(q);
    if (code) {
      const r = await this.db.prepare(`SELECT ${CARD_COLS} FROM player_card c WHERE c.code = ?2 AND c.player_id <> ?1 AND ${FriendsDb.NOT_BLOCKED}
          AND ${this.inWorld('?3')}`)
        .bind(me, code, this.worldJson).first<CardRow>();
      if (r) out.push(r);
    }
    if (nameKey) {
      const rows = await this.db.prepare(`SELECT ${CARD_COLS} FROM player_card c WHERE c.name_key >= ?2 AND c.name_key < ?3
          AND c.player_id <> ?1 AND ${FriendsDb.NOT_BLOCKED} AND ${this.inWorld('?5')}
          ORDER BY (c.name_key = ?2) DESC, c.last_seen DESC LIMIT ?4`)
        .bind(me, nameKey, `${nameKey}￿`, SEARCH_LIMIT, this.worldJson).all<CardRow>();
      for (const r of rows.results) if (!out.some(x => x.player_id === r.player_id)) out.push(r);
    }
    return out.slice(0, SEARCH_LIMIT).map(toCard);
  }

  /**
   * Người lạ cùng tầm ải vừa online (gợi ý kết bạn, hay người cho mượn khi withHelpers). Cửa sổ ải quanh stage, thiếu thì nới gấp
   * ba rồi bỏ cửa sổ. Không gồm bạn, người chặn hai chiều; gợi ý kết bạn bỏ cả người đang có lời mời hai chiều.
   */
  async strangers(me: string, stage: number, limit: number, withHelpers: boolean): Promise<CardRow[]> {
    const since = this.now - this.d.onlineDays * DAY_MS;
    const minStage = friendsStage();
    const width = Math.max(20, Math.round(stage * 0.2));
    const picked: CardRow[] = [];
    const extra = withHelpers
      ? "AND c.helpers <> '[]'"
      : `AND c.player_id NOT IN (SELECT to_id FROM friend_invites WHERE player_id = ?1 AND at >= ?6)
         AND c.player_id NOT IN (SELECT player_id FROM friend_invites WHERE to_id = ?1 AND at >= ?6)`;
    for (const w of [width, width * 3, 1_000_000]) {
      const lo = Math.max(minStage, stage - w);
      const hi = stage + w;
      const rows = await this.db.prepare(`SELECT ${CARD_COLS} FROM player_card c
          WHERE c.stage BETWEEN ?2 AND ?3 AND c.last_seen >= ?4 AND c.player_id <> ?1
            AND c.player_id NOT IN (SELECT friend_id FROM friends WHERE player_id = ?1)
            AND ${FriendsDb.NOT_BLOCKED} AND ${this.inWorld('?8')} ${extra}
          ORDER BY ABS(c.stage - ?5), c.last_seen DESC LIMIT ?7`)
        .bind(me, lo, hi, since, stage, this.inviteCutoff, limit, this.worldJson).all<CardRow>();
      for (const r of rows.results) if (!picked.some(x => x.player_id === r.player_id)) picked.push(r);
      if (picked.length >= limit) break;
    }
    return picked.slice(0, limit);
  }

  /** Tướng mượn được: của bạn trước, người lạ gợi ý sau (ghi borrow_offers cho người lạ). */
  async helpers(me: string, stage: number): Promise<BorrowOffer[]> {
    const fr = await this.db.prepare(`SELECT ${CARD_COLS} FROM friends f JOIN player_card c ON c.player_id = f.friend_id
      WHERE f.player_id = ?1 AND c.helpers <> '[]' ORDER BY c.last_seen DESC`).bind(me).all<CardRow>();
    const st = await this.strangers(me, stage, this.d.suggest, true);
    await this.db.batch([
      this.db.prepare('DELETE FROM borrow_offers WHERE player_id = ?1 AND at < ?2').bind(me, this.now - OFFER_MS),
      ...st.map(r => this.db.prepare(`INSERT OR REPLACE INTO borrow_offers (player_id, owner_id, at, server_id) VALUES (?1, ?2, ?3, ${SRV('?1')})`)
        .bind(me, r.player_id, this.now))
    ]);
    const offers = (r: CardRow, friend: boolean): BorrowOffer[] => helpersOfRow(r).map(h => ({
      ownerId: r.player_id, ownerName: r.name, friend,
      helper: { heroId: h.heroId, level: h.level, star: h.star, power: h.power }, unit: h.unit
    }));
    return [...fr.results.flatMap(r => offers(r, true)), ...st.flatMap(r => offers(r, false))];
  }

  /**
   * Tướng mượn cho start_battle (prepare của hook): chủ là bạn, hay người lạ đã hiện trong helpers còn hạn; tướng phải đang ở ô
   * trợ giúp trên thẻ. Không hợp lệ thì null. Chỉ số lấy từ thẻ (chụp lúc chủ cập nhật), ô theo lựa chọn của người mượn.
   */
  async borrow(me: string, pick: BorrowPick): Promise<BorrowedUnit | null> {
    const owner = pick?.ownerId;
    if (typeof owner !== 'string' || !owner || owner === me || owner.startsWith(MOCK_FRIEND_PREFIX)) return null;
    if (typeof pick.heroId !== 'string' || !Number.isInteger(pick.cell)) return null;
    if (await this.blockedBetween(me, owner)) return null;
    const ok = (await this.isFriend(me, owner))
      || !!(await this.db.prepare('SELECT 1 AS x FROM borrow_offers WHERE player_id = ?1 AND owner_id = ?2 AND at >= ?3')
        .bind(me, owner, this.now - OFFER_MS).first());
    if (!ok) return null;
    const card = await this.card(owner);
    const h = card ? helpersOfRow(card).find(x => x.heroId === pick.heroId) : undefined;
    if (!card || !h) return null;
    return { ownerId: owner, heroId: pick.heroId, cell: pick.cell, ownerName: card.name, unit: { ...h.unit, heroId: h.heroId, cell: pick.cell } };
  }
}

/** playerId đã gửi Tim hôm nay (FriendsState.sent của ngày game hiện tại). */
export function sentToday(state: PlayerState | null, now: number): Set<string> {
  const f = state?.friends;
  if (!f || f.day !== dayKey(now, economy.daily)) return new Set();
  return new Set(f.sent ?? []);
}

/** Gỡ mọi dòng bạn bè của các người chơi ids (xóa tài khoản, xóa người ảo), cả hai cột. */
export async function removeFriendRows(db: D1Database, ids: readonly string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    const list = JSON.stringify(ids.slice(i, i + 100));
    const inIds = '(SELECT value FROM json_each(?1))';
    await db.batch([
      db.prepare(`DELETE FROM player_card WHERE player_id IN ${inIds}`).bind(list),
      db.prepare(`DELETE FROM friends WHERE player_id IN ${inIds} OR friend_id IN ${inIds}`).bind(list),
      db.prepare(`DELETE FROM friend_invites WHERE player_id IN ${inIds} OR to_id IN ${inIds}`).bind(list),
      db.prepare(`DELETE FROM friend_blocks WHERE player_id IN ${inIds} OR blocked_id IN ${inIds}`).bind(list),
      db.prepare(`DELETE FROM friend_reports WHERE player_id IN ${inIds} OR target_id IN ${inIds}`).bind(list),
      db.prepare(`DELETE FROM borrow_offers WHERE player_id IN ${inIds} OR owner_id IN ${inIds}`).bind(list)
    ]);
  }
}
