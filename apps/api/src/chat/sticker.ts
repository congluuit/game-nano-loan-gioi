// Tin sticker cho chat thế giới, riêng, bang. Sticker bang (guild.json) ai cũng gửi được. Sticker Tiệm Meme phải đang sở
// hữu (đọc state người gửi) và đi dưới dạng tin chữ kèm sticker, để bản client chưa biết sticker này hiện chữ thay thế.
import { canUseSticker } from '@nxt/core';
import { guildData, stickerById, stickerFallback } from '@nxt/data';
import type { Env } from '../env';
import { validSticker } from '../objects/guild-chat-core';

export type StickerBody = { kind: 'sticker'; sticker: string } | { kind: 'text'; text: string; sticker: string };
export type StickerResult = { ok: true; body: StickerBody } | { ok: false; error: string };

export const isMemeSticker = (id: unknown): id is string => typeof id === 'string' && !!stickerById(id);

export async function stickerBody(env: Env, playerId: string, id: unknown): Promise<StickerResult> {
  if (validSticker(id, guildData.stickers)) return { ok: true, body: { kind: 'sticker', sticker: id } };
  if (!isMemeSticker(id)) return { ok: false, error: 'Sticker không có' };
  try {
    const state = await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState();
    if (!canUseSticker({ items: state.items }, id)) return { ok: false, error: 'Chưa có sticker này, ghé Tiệm Meme nhé' };
  } catch (e) {
    console.error('sticker: không đọc được kho', e);
    return { ok: false, error: 'Không gửi được sticker, thử lại sau' };
  }
  return { ok: true, body: { kind: 'text', text: stickerFallback(id), sticker: id } };
}
