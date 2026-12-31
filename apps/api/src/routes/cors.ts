// CORS theo ALLOWED_ORIGINS (ngăn bằng dấu phẩy). Origin lạ thì không gắn header, trình duyệt tự chặn.
import { cors } from 'hono/cors';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../env';

const cache = new Map<string, Set<string>>();

function allowed(list: string): Set<string> {
  let set = cache.get(list);
  if (!set) {
    set = new Set(list.split(',').map(s => s.trim()).filter(Boolean));
    cache.set(list, set);
  }
  return set;
}

export const corsMiddleware: MiddlewareHandler<AppEnv> = (c, next) =>
  cors({
    origin: origin => (allowed(c.env.ALLOWED_ORIGINS ?? '').has(origin) ? origin : null),
    allowHeaders: ['Content-Type', 'Authorization', 'X-Dev-Player', 'X-Role'],
    // DELETE: gỡ token push khi đăng xuất (game net/push.ts unregisterPushToken).
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    maxAge: 600
  })(c, next);
