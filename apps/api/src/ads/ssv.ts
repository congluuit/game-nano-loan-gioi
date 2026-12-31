// Kiểm callback SSV (server-side verification) của AdMob rewarded (ads).
// Theo tài liệu Google (developers.google.com/admob/android/ssv): hai tham số cuối luôn là signature rồi key_id; nội dung được ký
// là nguyên chuỗi query trước "&signature=" (không giải mã, không đổi thứ tự). Chữ ký ECDSA SHA-256 mã DER, base64 an toàn URL.
// Khóa công khai lấy ở verifier-keys.json (ads/keys.ts), mỗi khóa có keyId số và base64 là SPKI (hiện là P-256).
// Code thuần (WebCrypto), test bằng vitest Node ở test/ads-ssv.test.ts.

export interface SsvParams {
  adNetwork: string;
  adUnit: string;
  /** Nonce của phiên quảng cáo (game đặt qua serverSideVerificationOptions). Rỗng ở lần bấm "Xác minh URL" trong AdMob. */
  customData: string;
  userId: string;
  rewardAmount: number;
  rewardItem: string;
  timestamp: number;
  transactionId: string;
  keyId: number;
}

export interface SsvParsed {
  /** Byte được ký (chuỗi query trước &signature=). */
  message: Uint8Array;
  signature: Uint8Array;
  params: SsvParams;
}

/** Tách query (có hoặc không dấu ?) thành phần ký và tham số. Sai dạng thì null. */
export function parseSsvQuery(query: string): SsvParsed | null {
  const q = query.startsWith('?') ? query.slice(1) : query;
  const i = q.indexOf('&signature=');
  if (i <= 0) return null;
  const tail = new URLSearchParams(q.slice(i + 1));
  const sig = tail.get('signature');
  const keyId = Number(tail.get('key_id'));
  if (!sig || !Number.isSafeInteger(keyId) || keyId <= 0) return null;
  const signature = b64Decode(sig);
  if (!signature) return null;
  const p = new URLSearchParams(q.slice(0, i));
  const params: SsvParams = {
    adNetwork: p.get('ad_network') ?? '',
    adUnit: p.get('ad_unit') ?? '',
    customData: p.get('custom_data') ?? '',
    userId: p.get('user_id') ?? '',
    rewardAmount: Number(p.get('reward_amount') ?? 0) || 0,
    rewardItem: p.get('reward_item') ?? '',
    timestamp: Number(p.get('timestamp') ?? 0) || 0,
    transactionId: p.get('transaction_id') ?? '',
    keyId
  };
  return { message: new TextEncoder().encode(q.slice(0, i)), signature, params };
}

/** Nhận cả base64 thường và base64 an toàn URL, có hoặc không dấu =. */
export function b64Decode(s: string): Uint8Array | null {
  try {
    const std = s.replace(/-/g, '+').replace(/_/g, '/');
    const pad = std.length % 4 === 0 ? std : std + '='.repeat(4 - (std.length % 4));
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
    return out;
  } catch {
    return null;
  }
}

/**
 * Chữ ký DER (SEQUENCE { INTEGER r, INTEGER s }) sang dạng r || s mà WebCrypto cần, mỗi nửa size byte (P-256 là 32).
 * Sai cấu trúc thì null.
 */
export function derToRaw(der: Uint8Array, size: number): Uint8Array | null {
  let o = 0;
  const len = (): number | null => {
    if (o >= der.length) return null;
    let n = der[o++]!;
    if (n < 0x80) return n;
    const bytes = n & 0x7f;
    if (bytes < 1 || bytes > 2) return null;
    n = 0;
    for (let k = 0; k < bytes; k++) {
      if (o >= der.length) return null;
      n = (n << 8) | der[o++]!;
    }
    return n;
  };
  if (der[o++] !== 0x30) return null;
  const seqLen = len();
  if (seqLen === null || o + seqLen !== der.length) return null;
  const out = new Uint8Array(size * 2);
  for (let part = 0; part < 2; part++) {
    if (der[o++] !== 0x02) return null;
    const n = len();
    if (n === null || n < 1 || o + n > der.length) return null;
    let int = der.subarray(o, o + n);
    o += n;
    while (int.length > 1 && int[0] === 0) int = int.subarray(1);
    if (int.length > size) return null;
    out.set(int, part * size + (size - int.length));
  }
  return o === der.length ? out : null;
}

/** Khóa đã nạp: CryptoKey và độ dài một nửa chữ ký (32 cho P-256, 48 cho P-384). */
export interface VerifierKey {
  key: CryptoKey;
  size: number;
  hash: 'SHA-256';
}

/** Nạp SPKI base64 của Google. Thử P-256 rồi P-384. */
export async function importVerifierKey(spkiB64: string): Promise<VerifierKey | null> {
  const der = b64Decode(spkiB64);
  if (!der) return null;
  for (const [curve, size] of [['P-256', 32], ['P-384', 48]] as const) {
    try {
      const key = await crypto.subtle.importKey('spki', der, { name: 'ECDSA', namedCurve: curve }, false, ['verify']);
      return { key, size, hash: 'SHA-256' };
    } catch { /* thử đường cong kế */ }
  }
  return null;
}

/** Kiểm chữ ký của một callback đã tách. */
export async function verifySsvSignature(parsed: SsvParsed, key: VerifierKey): Promise<boolean> {
  const raw = derToRaw(parsed.signature, key.size);
  if (!raw) return false;
  try {
    return await crypto.subtle.verify({ name: 'ECDSA', hash: key.hash }, key.key, raw, parsed.message);
  } catch {
    return false;
  }
}
