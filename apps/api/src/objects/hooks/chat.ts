// Hook tin Hệ Thống của chat Thế Giới. publish: sau lệnh thành công, lệnh ra UR (kết quả
// gacha có bậc UR) hay đưa người chơi vào top 10 Đấu trường bậc thang (state.arena.rank từ ngoài top 10 vào 1 đến 10, hay lên hạng
// 1) thì báo phòng 1 của WorldChat (systemEvent); phòng 1 giới hạn systemPerMinute tin mỗi phút, dư thì gom và phát tới mọi phòng.
// Lệnh không liên quan không gọi mạng (chat/core.ts systemEventsOf thuần). Lệnh dev_* bỏ qua.
// (Giải Đỉnh Cao) gọi postSystemEvent với kind 'summit_champion' khi chốt nhà vô địch.
// Tin vào hub của cụm nhân vật (h.worldId); SummitActor truyền cụm của giải.
import type { Env } from '../../env';
import { HUB_ROOM, systemEventsOf, worldRoomName } from '../../chat/core';
import type { SystemEvent } from '../../chat/core';
import type { CmdHook } from './types';

/** Worker không gắn WORLD_CHAT (test cũ) thì bỏ qua. */
const hasChat = (env: Env): boolean => !!(env as { WORLD_CHAT?: unknown }).WORLD_CHAT;

export async function postSystemEvent(env: Env, ev: SystemEvent, worldId: string): Promise<void> {
  if (!hasChat(env)) return;
  await env.WORLD_CHAT.get(env.WORLD_CHAT.idFromName(worldRoomName(worldId, HUB_ROOM))).systemEvent(ev);
}

export const chatHook: CmdHook = {
  name: 'chat',

  async publish(cmd, before, after, result, h) {
    if (!hasChat(h.env)) return;
    for (const ev of systemEventsOf(cmd, before, after, result, h.playerId)) await postSystemEvent(h.env, ev, h.worldId);
  }
};
