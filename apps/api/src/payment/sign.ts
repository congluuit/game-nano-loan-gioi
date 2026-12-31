// Ký và kiểm HMAC-SHA256 cho webhook (payment/**). Cổng giả dùng trực tiếp; cổng thật (ZaloPay mac, MoMo signature, VNPay
// vnp_SecureHash dùng SHA512) dựng chuỗi ký theo tài liệu của cổng rồi gọi hmacHex với thuật toán tương ứng.

export class WebhookSignatureError extends Error {
  constructor(message = 'Sai chữ ký webhook') {
    super(message);
  }
}

const enc = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string, hash: 'SHA-256' | 'SHA-512'): Promise<CryptoKey> {
  const id = `${hash}:${secret}`;
  let k = keys.get(id);
  if (!k) {
    k = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash }, false, ['sign']);
    keys.set(id, k);
  }
  return k;
}

export async function hmacHex(secret: string, data: string, hash: 'SHA-256' | 'SHA-512' = 'SHA-256'): Promise<string> {
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret, hash), enc.encode(data)));
  let s = '';
  for (const b of sig) s += b.toString(16).padStart(2, '0');
  return s;
}

/** So hai chuỗi hex không lộ thời gian theo vị trí khác nhau đầu tiên. */
export function safeEqual(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
