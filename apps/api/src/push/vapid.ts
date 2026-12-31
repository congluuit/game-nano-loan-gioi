// Khóa VAPID của server. Có VAPID_PUBLIC_KEY (biến) và VAPID_PRIVATE_KEY (secret) thì dùng. Bản dev (ENV_NAME dev) thiếu khóa
// thì tự sinh một cặp, cất ở KV CONTENT khóa push:vapid:dev để mọi isolate và lần chạy sau dùng chung (đăng ký cũ vẫn gửi được).
// Staging, production thiếu khóa thì tắt web push (vapidPublicKey rỗng). Tạo khóa thật: node apps/api/src/push/gen-vapid.mjs.
import type { Env } from '../env';
import type { VapidKeys } from './webpush';
import { generateVapidKeys } from './webpush';

export const DEV_VAPID_KV = 'push:vapid:dev';
const DEFAULT_SUBJECT = 'mailto:dev@example.com';

let devCache: VapidKeys | null = null;

export async function getVapid(env: Env): Promise<VapidKeys | null> {
  const subject = env.VAPID_SUBJECT || DEFAULT_SUBJECT;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject };
  if (env.ENV_NAME !== 'dev' || !env.CONTENT) return null;
  if (devCache) return { ...devCache, subject };
  const raw = await env.CONTENT.get(DEV_VAPID_KV);
  if (raw) {
    try {
      const k = JSON.parse(raw) as { publicKey?: string; privateKey?: string };
      if (k.publicKey && k.privateKey) return (devCache = { publicKey: k.publicKey, privateKey: k.privateKey, subject });
    } catch { /* hỏng thì sinh lại */ }
  }
  const k = await generateVapidKeys();
  await env.CONTENT.put(DEV_VAPID_KV, JSON.stringify(k));
  return (devCache = { ...k, subject });
}
