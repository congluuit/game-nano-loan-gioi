// Hook Bạn bè và mượn tướng. Logic D1 ở friends/store.ts, thẻ ở friends/card.ts.
//   prepare: friend_heart_send điền ext.friends.friendIds (bạn hiện tại theo D1); start_battle có spec.borrow điền
//            ext.friends.borrow (tướng mượn đã chụp từ thẻ của chủ: bạn, hay người lạ đã hiện trong helpers còn hạn; null là không
//            mượn được, core từ chối).
//   publish: sau mọi lệnh thành công: thẻ người chơi (đã mở Bạn bè, hoặc đã có thẻ) đổi thì ghi D1 player_card; lệnh của người
//            chơi (không phải lệnh hệ thống) thì cập nhật last_seen không quá một lần mỗi SEEN_EVERY_MS. friend_heart_send thành
//            công thì gọi PlayerActor.system(friend_heart_in, gift) của người nhận; start_battle mở phiên có borrowed thì gọi chủ
//            tướng bằng friend_heart_in (borrow). Chủ là bạn giả 'mock:' hay chính mình thì bỏ qua.
// Worker không có D1 (test cũ dựng PlayerActor riêng) thì bỏ qua hook.
// Thẻ ghi server_id của nhân vật (h.serverId). Hook không tìm hay gợi ý nên phạm vi chỉ cần máy chủ của mình.
import type { Command, PlayerState } from '@nxt/core';
import { friendsData, MOCK_FRIEND_PREFIX } from '@nxt/data';
import { CardPubStore, cardHash, cardOf, friendsUnlocked, SEEN_EVERY_MS } from '../../friends/card';
import { FriendsDb } from '../../friends/store';
import type { FriendScope } from '../../friends/store';
import type { CmdHook, HookEnv } from './types';

/** Lệnh hệ thống: không tính là người chơi online. */
const SYSTEM_KINDS = new Set<string>(['system_mail', 'arena_defended', 'system_grant', 'guild_sync', 'friend_heart_in', 'grant_product', 'referral_bind', 'referral_invitee', 'comeback_called', 'comeback_back', 'market_robbed', 'market_watched', 'dorm_watered', 'dorm_stuck']);

const hasDb = (h: HookEnv): boolean => !!(h.env as { DB?: unknown }).DB;

const scopeOf = (h: HookEnv): FriendScope => ({ serverId: h.serverId, servers: [h.serverId] });
const dbOf = (h: HookEnv): FriendsDb => new FriendsDb(h.env.DB, h.now, friendsData, scopeOf(h));

/** Lệnh friend_heart_in cần gửi sau lệnh cmd của playerId (thuần, test gọi thẳng). */
export function heartCalls(cmd: Command, before: PlayerState, after: PlayerState, playerId: string, now: number): Array<{ to: string; cmd: Command }> {
  const name = after.profile.name;
  if (cmd.kind === 'friend_heart_send') {
    const to = cmd.to;
    if (!to || to === playerId || to.startsWith(MOCK_FRIEND_PREFIX)) return [];
    return [{ to, cmd: { kind: 'friend_heart_in', from: playerId, name, at: now, heartKind: 'gift' } }];
  }
  if (cmd.kind === 'start_battle') {
    const s = after.battle?.session;
    const b = s?.borrowed;
    if (!s || !b || b.again || before.battle?.session?.id === s.id) return [];
    if (!b.ownerId || b.ownerId === playerId || b.ownerId.startsWith(MOCK_FRIEND_PREFIX)) return [];
    return [{ to: b.ownerId, cmd: { kind: 'friend_heart_in', from: playerId, name, at: s.at || now, heartKind: 'borrow' } }];
  }
  return [];
}

/** Ghi thẻ khi đổi, last_seen khi cần. system true là lệnh hệ thống (không đổi last_seen trừ khi ghi thẻ lần đầu). */
export async function publishCard(after: PlayerState, h: HookEnv, system: boolean): Promise<void> {
  const store = new CardPubStore(h.sql);
  const prev = store.get();
  // Người vừa nhập mã giới thiệu đã có bạn từ trước ải mở Bạn bè nên cần thẻ.
  if (!prev && !friendsUnlocked(after) && !after.referral?.by) return;
  const body = cardOf(after);
  const hash = cardHash(body);
  const db = dbOf(h);
  if (!prev || prev.hash !== hash) {
    const seen = system ? undefined : h.now;
    await db.upsert(h.playerId, body, seen);
    store.put(hash, seen ?? prev?.seen ?? h.now);
    return;
  }
  if (!system && h.now - prev.seen >= SEEN_EVERY_MS) {
    await db.touch(h.playerId, h.now);
    store.put(hash, h.now);
  }
}

export const friendsHook: CmdHook = {
  name: 'friends',

  async prepare(cmd, _state, h) {
    if (!hasDb(h)) return undefined;
    if (cmd.kind === 'friend_heart_send') {
      return { friends: { friendIds: await dbOf(h).friendIds(h.playerId) } };
    }
    if (cmd.kind === 'start_battle' && cmd.spec && 'borrow' in cmd.spec && cmd.spec.borrow) {
      return { friends: { borrow: await dbOf(h).borrow(h.playerId, cmd.spec.borrow) } };
    }
    return undefined;
  },

  async publish(cmd, before, after, _result, h) {
    if (!hasDb(h)) return;
    try {
      await publishCard(after, h, SYSTEM_KINDS.has(cmd.kind));
    } catch (e) {
      console.error(`friends card ${h.playerId}`, e);
    }
    for (const call of heartCalls(cmd, before, after, h.playerId, h.now)) {
      const res = await h.env.PLAYER.get(h.env.PLAYER.idFromName(call.to)).system(call.cmd);
      if (!res.ok) console.warn(`friend_heart_in ${call.to}: ${res.error}`);
    }
  }
};
