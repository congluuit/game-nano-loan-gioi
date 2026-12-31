// Ký callback SSV giả như máy chủ AdMob (ads): khóa ECDSA P-256 tự sinh, chữ ký DER base64 an toàn URL, signature
// rồi key_id là hai tham số cuối. Dùng chung cho ads-ssv.test.ts (Node) và ads.test.ts (workerd).

export interface TestSigner {
  keyId: number;
  /** JSON dạng verifier-keys.json của Google. */
  keysJson: { keys: { keyId: number; pem: string; base64: string }[] };
  sign(query: string): Promise<string>;
}

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64');
const b64url = (bytes: Uint8Array): string => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** r || s (P1363) sang DER SEQUENCE { INTEGER r, INTEGER s }. */
export function rawToDer(raw: Uint8Array): Uint8Array {
  const half = raw.length / 2;
  const int = (b: Uint8Array): number[] => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    const v = Array.from(b.subarray(i));
    if (v[0]! & 0x80) v.unshift(0);
    return [0x02, v.length, ...v];
  };
  const body = [...int(raw.subarray(0, half)), ...int(raw.subarray(half))];
  return new Uint8Array([0x30, body.length, ...body]);
}

export async function createSigner(keyId = 1234567890): Promise<TestSigner> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const spki = new Uint8Array((await crypto.subtle.exportKey('spki', pair.publicKey)) as ArrayBuffer);
  const base64 = b64(spki);
  return {
    keyId,
    keysJson: { keys: [{ keyId, pem: `-----BEGIN PUBLIC KEY-----\n${base64}\n-----END PUBLIC KEY-----`, base64 }] },
    async sign(query: string): Promise<string> {
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(query)));
      return `${query}&signature=${b64url(rawToDer(raw))}&key_id=${keyId}`;
    }
  };
}

/** Chuỗi query SSV đúng thứ tự tham số của Google (chưa có signature, key_id). */
export function ssvQuery(p: { customData?: string; userId?: string; tx?: string; ts?: number; adUnit?: string }): string {
  const parts = [
    'ad_network=5450213213286189855',
    `ad_unit=${p.adUnit ?? '1234567890'}`,
    ...(p.customData !== undefined ? [`custom_data=${encodeURIComponent(p.customData)}`] : []),
    'reward_amount=1',
    'reward_item=x2',
    `timestamp=${p.ts ?? Date.now()}`,
    `transaction_id=${p.tx ?? Math.random().toString(16).slice(2) + Date.now().toString(16)}`,
    ...(p.userId !== undefined ? [`user_id=${encodeURIComponent(p.userId)}`] : [])
  ];
  return parts.join('&');
}
