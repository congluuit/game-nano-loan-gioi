// Quy tắc link và login, dùng chung cho callback web và id token native.
//   link (cần người chơi hiện tại):
//     provider chưa gắn với ai: gắn vào người chơi hiện tại (playerId giữ nguyên); người chơi đã gắn tài khoản khác cùng
//       provider thì provider_taken.
//     đã gắn với chính người này: không đổi gì (cập nhật email, tên).
//     đã gắn với người khác: không gắn, trả conflict (UI hỏi có đổi sang tài khoản đó không).
//   login:
//     đã gắn với ai đó: đăng nhập người đó, switched khi khác người chơi hiện tại.
//     chưa gắn với ai: có người chơi hiện tại thì gắn vào (như link; người đó đã gắn tài khoản khác cùng provider thì
//       not_linked); không có thì tạo tài khoản mới (không phải khách) và gắn, switched true.
import type { AuthProvider } from '@nxt/core';
import type { Env } from '../../env';
import { getAuth } from '../auth';
import { OAuthError } from './errors';
import { findLink, findUserLink, insertLink, touchLink } from './links';
import type { Identity } from './providers';

export interface Outcome {
  userId: string;
  switched: boolean;
  conflictUserId?: string;
}

async function createUserFor(env: Env, id: Identity): Promise<string> {
  const ctx = await getAuth(env).$context;
  const user = await ctx.internalAdapter.createUser(
    {
      name: id.name ?? 'Người chơi',
      // Email thật (nếu có) nằm ở account.providerEmail; user.email phải duy nhất nên dùng địa chỉ giả như khách.
      email: `oauth-${crypto.randomUUID()}@user.nxt.invalid`,
      emailVerified: false,
      isGuest: false,
    },
    { method: 'oauth' } as never,
  );
  return user.id;
}

async function deleteUser(env: Env, userId: string): Promise<void> {
  const ctx = await getAuth(env).$context;
  await ctx.internalAdapter.deleteUser(userId);
}

/** Gắn provider vào userId; vấp chỉ mục duy nhất thì đọc lại để biết ai vừa giữ nó. */
async function linkTo(env: Env, userId: string, provider: AuthProvider, id: Identity): Promise<Outcome> {
  if (await insertLink(env.DB, userId, provider, id)) return { userId, switched: false };
  const holder = await findLink(env.DB, provider, id.sub);
  if (holder && holder.userId === userId) return { userId, switched: false };
  if (holder) return { userId, switched: false, conflictUserId: holder.userId };
  throw new OAuthError('provider_taken', 'Tài khoản này đã liên kết một tài khoản khác cùng loại', 409);
}

export async function resolveIdentity(
  env: Env,
  provider: AuthProvider,
  id: Identity,
  mode: 'link' | 'login',
  currentUserId: string | null,
): Promise<Outcome> {
  const existing = await findLink(env.DB, provider, id.sub);
  if (existing) await touchLink(env.DB, provider, id);

  if (mode === 'link') {
    if (!currentUserId) throw new OAuthError('unauthorized', 'Cần đăng nhập để liên kết', 401);
    if (existing) {
      if (existing.userId === currentUserId) return { userId: currentUserId, switched: false };
      return { userId: currentUserId, switched: false, conflictUserId: existing.userId };
    }
    if (await findUserLink(env.DB, currentUserId, provider)) {
      throw new OAuthError('provider_taken', 'Tài khoản đang chơi đã liên kết một tài khoản khác cùng loại', 409);
    }
    return linkTo(env, currentUserId, provider, id);
  }

  if (existing) return { userId: existing.userId, switched: existing.userId !== currentUserId };
  if (currentUserId) {
    if (await findUserLink(env.DB, currentUserId, provider)) {
      throw new OAuthError('not_linked', 'Tài khoản này chưa liên kết với người chơi nào', 404);
    }
    return linkTo(env, currentUserId, provider, id);
  }
  const fresh = await createUserFor(env, id);
  if (await insertLink(env.DB, fresh, provider, id)) return { userId: fresh, switched: true };
  // Hai lần đăng nhập đầu cùng lúc: bản kia đã tạo tài khoản và gắn trước.
  await deleteUser(env, fresh);
  const holder = await findLink(env.DB, provider, id.sub);
  if (!holder) throw new OAuthError('provider_error', 'Không gắn được tài khoản, thử lại', 502);
  return { userId: holder.userId, switched: true };
}

/** Tên và ải đã qua của người chơi để UI conflict hiện. Không đọc được (DO lỗi, test không có PLAYER) thì để trống. */
export async function playerSummary(env: Env, playerId: string): Promise<{ playerId: string; name: string; stage: number }> {
  try {
    const ns = env.PLAYER;
    if (!ns) return { playerId, name: '', stage: 0 };
    const state = await ns.get(ns.idFromName(playerId)).peekState();
    return { playerId, name: String(state?.profile?.name ?? ''), stage: Number(state?.campaign?.cleared ?? 0) };
  } catch {
    return { playerId, name: '', stage: 0 };
  }
}
