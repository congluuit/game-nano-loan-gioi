// FCM HTTP v1 (push). APNs đi qua FCM nên iOS cũng gửi ở đây (app iOS phải đổi token APNs sang token FCM).
// Xác thực: JWT RS256 của tài khoản dịch vụ (secret FCM_SERVICE_ACCOUNT, JSON tải từ Firebase) ký bằng jose, đổi lấy access
// token OAuth ở oauth2.googleapis.com/token (grant jwt-bearer). Token giữ trong bộ nhớ isolate tới trước khi hết hạn 5 phút.
// Lỗi token thiết bị: 404 hoặc mã UNREGISTERED là token chết (gỡ app, đổi máy), bên gọi xóa khỏi D1.
import { importPKCS8, SignJWT } from 'jose';
import type { FetchFn, SendOutcome } from './webpush';

export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  private_key_id?: string;
  token_uri?: string;
}

export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as Partial<ServiceAccount>;
    if (typeof sa.client_email !== 'string' || typeof sa.private_key !== 'string') return null;
    return {
      project_id: typeof sa.project_id === 'string' ? sa.project_id : '',
      client_email: sa.client_email,
      // Dán qua dòng lệnh đôi khi giữ nguyên chuỗi \n.
      private_key: sa.private_key.replace(/\\n/g, '\n'),
      ...(sa.private_key_id ? { private_key_id: sa.private_key_id } : {}),
      ...(sa.token_uri ? { token_uri: sa.token_uri } : {})
    };
  } catch {
    return null;
  }
}

/** JWT gửi đổi access token (Google OAuth 2.0 cho tài khoản dịch vụ). */
export async function serviceAccountJwt(sa: ServiceAccount, now: number): Promise<string> {
  const key = await importPKCS8(sa.private_key, 'RS256');
  const iat = Math.floor(now / 1000);
  return new SignJWT({ scope: FCM_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', ...(sa.private_key_id ? { kid: sa.private_key_id } : {}) })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience(sa.token_uri ?? DEFAULT_TOKEN_URI)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(key);
}

let cached: { email: string; token: string; exp: number } | null = null;

/** Chỉ test: quên access token đang giữ. */
export function resetFcmTokenCache(): void {
  cached = null;
}

export async function fcmAccessToken(sa: ServiceAccount, opts: { fetch?: FetchFn; now?: number } = {}): Promise<string> {
  const now = opts.now ?? Date.now();
  if (cached && cached.email === sa.client_email && cached.exp - 300_000 > now) return cached.token;
  const f = opts.fetch ?? ((i, r) => fetch(i, r));
  const assertion = await serviceAccountJwt(sa, now);
  const res = await f(sa.token_uri ?? DEFAULT_TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString()
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) throw new Error(`FCM: đổi access token lỗi ${res.status} ${data.error ?? ''}`.trim());
  cached = { email: sa.client_email, token: data.access_token, exp: now + (data.expires_in ?? 3600) * 1000 };
  return data.access_token;
}

export interface FcmNotification {
  title: string;
  body: string;
  /** Dữ liệu kèm (chỉ chuỗi): kind, screen. Game đọc khi người chơi bấm thông báo. */
  data: Record<string, string>;
  ttlSeconds: number;
  /** Tin cùng nhóm thay tin cũ trên khay (Android tag, iOS apns-collapse-id). */
  collapse?: string;
}

/** Kênh thông báo Android (push-native.ts tạo kênh cùng id). */
export const ANDROID_CHANNEL = 'nxt_default';

export function fcmBody(token: string, n: FcmNotification): unknown {
  return {
    message: {
      token,
      notification: { title: n.title, body: n.body },
      data: n.data,
      android: {
        ttl: `${Math.max(0, Math.floor(n.ttlSeconds))}s`,
        priority: 'normal',
        notification: { channel_id: ANDROID_CHANNEL, ...(n.collapse ? { tag: n.collapse } : {}) }
      },
      apns: {
        headers: {
          'apns-expiration': String(Math.floor(Date.now() / 1000) + Math.max(0, Math.floor(n.ttlSeconds))),
          'apns-priority': '5',
          ...(n.collapse ? { 'apns-collapse-id': n.collapse.slice(0, 64) } : {})
        },
        payload: { aps: { sound: 'default' } }
      }
    }
  };
}

/** Gửi một tin tới một token. Access token hết hạn sớm (401) thì quên để lần sau đổi lại. */
export async function sendFcm(projectId: string, accessToken: string, token: string, n: FcmNotification, opts: { fetch?: FetchFn } = {}): Promise<SendOutcome> {
  const f = opts.fetch ?? ((i, r) => fetch(i, r));
  const res = await f(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(fcmBody(token, n))
  });
  if (res.ok) return 'ok';
  const text = await res.text().catch(() => '');
  if (res.status === 404 || res.status === 410 || /UNREGISTERED/.test(text)) return 'dead';
  // Token sai định dạng (rác từ client) cũng không bao giờ gửi được.
  if (res.status === 400 && /registration token is not a valid|Invalid registration/i.test(text)) return 'dead';
  if (res.status === 401) cached = null;
  console.error(`fcm ${res.status}: ${text.slice(0, 200)}`);
  return 'error';
}
