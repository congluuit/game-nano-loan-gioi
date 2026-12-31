// Gửi FCM và web push với fetch giả (push): JWT tài khoản dịch vụ ký đúng, access token giữ lại, thân FCM đúng hợp
// đồng; web push mã hóa aes128gcm giải lại được bằng khóa của "trình duyệt", JWT VAPID kiểm được bằng khóa công khai; token
// chết (404, 410, UNREGISTERED) báo dead.
import { beforeEach, describe, expect, it } from 'vitest';
import { decodeProtectedHeader, exportPKCS8, generateKeyPair, importJWK, jwtVerify } from 'jose';
import { b64urlDecode, b64urlEncode, concatBytes } from '../src/push/b64';
import { fcmAccessToken, FCM_SCOPE, parseServiceAccount, resetFcmTokenCache, sendFcm } from '../src/push/fcm';
import type { ServiceAccount } from '../src/push/fcm';
import { deriveContentKeys, ecdh, encryptPayload, generateVapidKeys, sendWebPush } from '../src/push/webpush';
import type { WebPushSubscription } from '../src/push/webpush';

interface Call { url: string; init: RequestInit }

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = async (url: string, init: RequestInit = {}) => { calls.push({ url, init }); return handler(url, init); };
  return { fn, calls };
}

// FCM

async function serviceAccount(): Promise<{ sa: ServiceAccount; publicKey: CryptoKey }> {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const pem = await exportPKCS8(privateKey);
  const raw = JSON.stringify({ type: 'service_account', project_id: 'nxt-test', client_email: 'push@nxt-test.iam.gserviceaccount.com', private_key: pem.replace(/\n/g, '\\n'), private_key_id: 'kid-1', token_uri: 'https://oauth2.googleapis.com/token' });
  const sa = parseServiceAccount(raw);
  expect(sa).not.toBeNull();
  return { sa: sa!, publicKey: publicKey as CryptoKey };
}

describe('FCM HTTP v1', () => {
  beforeEach(() => resetFcmTokenCache());

  it('đổi access token bằng JWT RS256 đúng claim, giữ token cho lần sau', async () => {
    const { sa, publicKey } = await serviceAccount();
    const now = Date.now();
    const f = fakeFetch(async (url, init) => {
      expect(url).toBe('https://oauth2.googleapis.com/token');
      const form = new URLSearchParams(String(init.body));
      expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
      const jwt = form.get('assertion')!;
      expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: 'RS256', kid: 'kid-1' });
      const { payload } = await jwtVerify(jwt, publicKey, { issuer: sa.client_email, audience: 'https://oauth2.googleapis.com/token' });
      expect(payload.scope).toBe(FCM_SCOPE);
      expect(payload.exp! - payload.iat!).toBe(3600);
      return Response.json({ access_token: 'ya29.token-1', expires_in: 3599 });
    });
    expect(await fcmAccessToken(sa, { fetch: f.fn, now })).toBe('ya29.token-1');
    expect(await fcmAccessToken(sa, { fetch: f.fn, now: now + 30 * 60_000 })).toBe('ya29.token-1');
    expect(f.calls.length).toBe(1);
    // Gần hết hạn (còn dưới 5 phút) thì đổi lại.
    await fcmAccessToken(sa, { fetch: f.fn, now: now + 56 * 60_000 });
    expect(f.calls.length).toBe(2);
  });

  it('gửi tin đúng thân, token chết báo dead', async () => {
    const f = fakeFetch(async (url, init) => {
      const b = JSON.parse(String(init.body));
      if (b.message.token === 'dead-token-0123456789') return Response.json({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 });
      if (b.message.token === 'gone-token-0123456789') return Response.json({ error: { status: 'INVALID_ARGUMENT', details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 400 });
      return Response.json({ name: 'projects/nxt-test/messages/1' });
    });
    const n = { title: 'Kho đầy', body: 'Vào nhận', data: { kind: 'idle_full', screen: 'home' }, ttlSeconds: 3600, collapse: 'nxt-idle_full' };
    expect(await sendFcm('nxt-test', 'ya29.x', 'good-token-0123456789', n, { fetch: f.fn })).toBe('ok');
    const c = f.calls[0]!;
    expect(c.url).toBe('https://fcm.googleapis.com/v1/projects/nxt-test/messages:send');
    expect((c.init.headers as Record<string, string>).Authorization).toBe('Bearer ya29.x');
    const msg = JSON.parse(String(c.init.body)).message;
    expect(msg.notification).toEqual({ title: 'Kho đầy', body: 'Vào nhận' });
    expect(msg.data).toEqual({ kind: 'idle_full', screen: 'home' });
    expect(msg.android.ttl).toBe('3600s');
    expect(msg.android.notification.channel_id).toBe('nxt_default');
    expect(msg.apns.payload.aps.sound).toBe('default');
    expect(await sendFcm('nxt-test', 'ya29.x', 'dead-token-0123456789', n, { fetch: f.fn })).toBe('dead');
    expect(await sendFcm('nxt-test', 'ya29.x', 'gone-token-0123456789', n, { fetch: f.fn })).toBe('dead');
  });
});

// Web push

/** "Trình duyệt": cặp khóa ECDH và auth secret như PushManager.subscribe cấp. */
async function browserSub(endpoint = 'https://fcm.googleapis.com/fcm/send/abc:xyz'): Promise<{ sub: WebPushSubscription; keys: CryptoKeyPair; auth: Uint8Array }> {
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { sub: { endpoint, keys: { p256dh: b64urlEncode(pub), auth: b64urlEncode(auth) } }, keys, auth };
}

/** Giải mã như trình duyệt (RFC 8291 phía nhận). */
async function decrypt(body: Uint8Array, keys: CryptoKeyPair, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  expect(rs).toBe(4096);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer);
  const secret = await ecdh(keys.privateKey, asPublic);
  const { cek, nonce } = await deriveContentKeys(secret, auth, uaPublic, asPublic, salt);
  const k = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, k, cipher));
  // Bản ghi cuối kết thúc bằng 0x02 rồi các byte 0 đệm.
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;
  expect(plain[end]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, end));
}

describe('web push (RFC 8291, VAPID)', () => {
  it('mã hóa giải lại được, salt và khóa tạm mới mỗi lần', async () => {
    const { sub, keys, auth } = await browserSub();
    const text = JSON.stringify({ title: 'Kho treo máy đầy rồi sếp', body: 'Có dấu tiếng Việt đầy đủ: ăn, ư, ơ' });
    const a = await encryptPayload(sub.keys.p256dh, sub.keys.auth, new TextEncoder().encode(text));
    const b = await encryptPayload(sub.keys.p256dh, sub.keys.auth, new TextEncoder().encode(text));
    expect(await decrypt(a, keys, auth)).toBe(text);
    expect(await decrypt(b, keys, auth)).toBe(text);
    expect(b64urlEncode(a.slice(0, 16))).not.toBe(b64urlEncode(b.slice(0, 16)));
  });

  it('khớp vector thử của RFC 8291 phụ lục A', async () => {
    // Khóa và salt cố định của RFC 8291 mục 5 (phụ lục A), kết quả phải trùng từng byte.
    const v = {
      plaintext: 'When I grow up, I want to be a watermelon',
      asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
      asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
      uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
      auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      salt: 'DGv6ra1nlYgDCS1FRnbzlw',
      out: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
    };
    const pubRaw = b64urlDecode(v.asPublic);
    const jwk = { kty: 'EC', crv: 'P-256', x: b64urlEncode(pubRaw.slice(1, 33)), y: b64urlEncode(pubRaw.slice(33, 65)), d: v.asPrivate, ext: true };
    const asPrivate = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const asPublic = await crypto.subtle.importKey('raw', pubRaw, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
    const out = await encryptPayload(v.uaPublic, v.auth, new TextEncoder().encode(v.plaintext), { salt: b64urlDecode(v.salt), asKeys: { privateKey: asPrivate, publicKey: asPublic } });
    expect(b64urlEncode(out)).toBe(v.out);
  });

  it('gửi với header chuẩn, JWT VAPID kiểm được, 410 báo dead', async () => {
    const vk = await generateVapidKeys();
    const vapid = { ...vk, subject: 'mailto:dev@example.com' };
    const { sub, keys, auth } = await browserSub();
    let got: { headers: Record<string, string>; body: Uint8Array } | null = null;
    const f = fakeFetch(async (url, init) => {
      if (url.endsWith('/gone')) return new Response('', { status: 410 });
      got = { headers: init.headers as Record<string, string>, body: new Uint8Array(init.body as ArrayBuffer) };
      return new Response('', { status: 201 });
    });
    const now = Date.now();
    const payload = JSON.stringify({ title: 'Boss mới nhận ca', body: 'Vào đánh', kind: 'boss_new', screen: 'boss', tag: 'nxt-boss_new' });
    expect(await sendWebPush(sub, payload, vapid, 600, { fetch: f.fn, now, topic: 'nxt-boss_new' })).toBe('ok');
    expect(f.calls[0]!.url).toBe(sub.endpoint);
    const h = got!.headers;
    expect(h['Content-Encoding']).toBe('aes128gcm');
    expect(h.TTL).toBe('600');
    expect(h.Topic).toBe('nxt-boss_new');
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(h.Authorization!)!;
    expect(m[2]).toBe(vk.publicKey);
    const pub = b64urlDecode(m[2]!);
    const key = await importJWK({ kty: 'EC', crv: 'P-256', x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)) }, 'ES256');
    const { payload: claims, protectedHeader } = await jwtVerify(m[1]!, key, { audience: 'https://fcm.googleapis.com' });
    expect(protectedHeader.alg).toBe('ES256');
    expect(claims.sub).toBe('mailto:dev@example.com');
    expect(claims.exp! - Math.floor(now / 1000)).toBe(12 * 3600);
    expect(JSON.parse(await decrypt(got!.body, keys, auth))).toEqual(JSON.parse(payload));
    expect(await sendWebPush({ ...sub, endpoint: 'https://fcm.googleapis.com/fcm/send/gone' }, payload, vapid, 60, { fetch: f.fn })).toBe('dead');
    expect(concatBytes(new Uint8Array([1]), new Uint8Array([2]))).toEqual(new Uint8Array([1, 2]));
  });
});
