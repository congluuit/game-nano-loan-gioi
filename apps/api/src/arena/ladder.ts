// Stub ArenaLadder: một instance mỗi cụm (`<cụm>/main`, Alpha giữ `main`, mỗi cụm 1.000 ghế
// bot riêng). Tách khỏi objects/ArenaLadder.ts để code chạy trong Node
// (test thuần, script) import được mà không kéo cloudflare:workers.
import type { Env } from '../env';
import { worldName } from '../names';

/** Tên instance (trước tiền tố cụm). */
export const LADDER_NAME = 'main';

/** Tên đầy đủ của bậc thang cụm worldId. */
export const ladderName = (worldId: string): string => worldName(worldId, LADDER_NAME);

/**
 * Bậc thang của cụm worldId. worldId mặc định '' (Alpha) chỉ để code ngoài vùng api-world chưa truyền cụm vẫn biên dịch; code mới
 * luôn truyền cụm (route c.var.worldId, hook h.worldId, DO cụm của chính nó).
 */
export const ladderOf = (env: Env, worldId = '') => env.LADDER.get(env.LADDER.idFromName(ladderName(worldId)));
