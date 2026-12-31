// Móc chờ cho lệnh người ảo của phase sau. social.ts gọi hai hàm này; phase nối vào chỉ sửa
// thân hàm ở đây (giữ chữ ký), không phải đụng runVirtualAction.
//   - (Bạn bè và mượn tướng, đã nối): virtualFriendInvite gửi lời mời kết bạn từ từng người ảo tới toPlayerId (mã người
//     chơi hay playerId), đi đúng luật của route bạn bè (virtual/friends.ts virtualInviteTo), trả số lời mời đã gửi.
//   - (Bang chiến, đã nối): virtualGuildWarSignup ghi danh bang chiến cho bang của từng người ảo (người ảo phải là bang chủ
//     hay phó bang theo luật bang chiến; virtual/guildwar.ts virtualWarSignup), trả số bang đã ghi danh.
import type { VirtualFail } from '@nxt/core';
import type { Env } from '../env';
import { virtualInviteTo } from './friends';
import { virtualWarSignup } from './guildwar';

/** Người ảo đã chọn (dòng D1 virtual_players, guildId theo khóa D1 guild_players). */
export interface VirtualRow {
  id: string;
  name: string;
  batch: string;
  guildId: string;
}

export interface VirtualHookResult {
  done: number;
  failed: VirtualFail[];
  notes: string[];
}

/** Mỗi người ảo trong rows gửi lời mời kết bạn tới toPlayerId (mã hay playerId). */
export async function virtualFriendInvite(env: Env, rows: VirtualRow[], toPlayerId: string | undefined, now: number): Promise<VirtualHookResult> {
  return virtualInviteTo(env, rows, toPlayerId, now);
}

/** Ghi danh bang chiến cho bang của người ảo trong rows. */
export async function virtualGuildWarSignup(env: Env, rows: VirtualRow[], now: number): Promise<VirtualHookResult> {
  return virtualWarSignup(env, rows, now);
}
