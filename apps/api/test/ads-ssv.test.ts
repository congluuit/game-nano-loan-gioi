// Kiểm chữ ký SSV và adToken bằng vitest Node thuần (ads). Luồng đầy đủ qua route và PlayerActor ở ads.test.ts.
import { describe, expect, it } from 'vitest';
import { derToRaw, importVerifierKey, parseSsvQuery, verifySsvSignature } from '../src/ads/ssv';
import { loadVerifierKeys } from '../src/ads/keys';
import { checkAdToken, newNonce, NONCE_RE, signAdToken } from '../src/ads/token';
import { createSigner, rawToDer, ssvQuery } from './ads-sign';

// Khóa thật của Google lúc viết test, chỉ để chắc import được SPKI dạng của họ.
const GOOGLE_KEY = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+nzvoGqvDeB9+SzE6igTl7TyK4JBbglwir9oTcQta8NuG26ZpZFxt+F2NDk7asTE6/2Yc8i1ATcGIqtuS5hv0Q==';

describe('SSV AdMob', () => {
  it('chữ ký thật tự ký bằng khóa thử: đúng thì qua, đọc đủ tham số', async () => {
    const s = await createSigner(42);
    const keys = await loadVerifierKeys(s.keysJson);
    const nonce = newNonce();
    const url = await s.sign(ssvQuery({ customData: nonce, userId: 'p-1', tx: 'tx-1', ts: 1_700_000_000_000 }));
    const parsed = parseSsvQuery(`?${url}`)!;
    expect(parsed).not.toBeNull();
    expect(parsed.params).toMatchObject({ customData: nonce, userId: 'p-1', transactionId: 'tx-1', keyId: 42, rewardAmount: 1, timestamp: 1_700_000_000_000 });
    expect(await verifySsvSignature(parsed, keys.get(42)!)).toBe(true);
  });

  it('sửa một tham số, đổi chữ ký hoặc sai khóa thì từ chối', async () => {
    const s = await createSigner(7);
    const other = await createSigner(7);
    const key = (await loadVerifierKeys(s.keysJson)).get(7)!;
    const otherKey = (await loadVerifierKeys(other.keysJson)).get(7)!;
    const url = await s.sign(ssvQuery({ customData: newNonce(), userId: 'p-1' }));
    // Đổi người nhận sau khi ký.
    const tampered = url.replace('user_id=p-1', 'user_id=p-2');
    expect(await verifySsvSignature(parseSsvQuery(tampered)!, key)).toBe(false);
    // Chữ ký của khóa khác cùng key_id.
    expect(await verifySsvSignature(parseSsvQuery(url)!, otherKey)).toBe(false);
    // Lật một byte chữ ký.
    const p = parseSsvQuery(url)!;
    p.signature[p.signature.length - 1]! ^= 1;
    expect(await verifySsvSignature(p, key)).toBe(false);
    // Callback "Xác minh URL" không có custom_data, user_id vẫn kiểm được chữ ký.
    const bare = await s.sign(ssvQuery({}));
    expect(await verifySsvSignature(parseSsvQuery(bare)!, key)).toBe(true);
  });

  it('sai dạng: thiếu signature, key_id hỏng, DER hỏng', async () => {
    expect(parseSsvQuery('ad_network=1&user_id=x')).toBeNull();
    expect(parseSsvQuery('ad_network=1&signature=AAAA&key_id=abc')).toBeNull();
    expect(derToRaw(new Uint8Array([0x30, 0x03, 0x02, 0x01, 0x01]), 32)).toBeNull();
    const raw = new Uint8Array(64).map((_, i) => (i * 37 + 200) & 0xff);
    expect(derToRaw(rawToDer(raw), 32)).toEqual(raw);
  });

  it('nạp được khóa SPKI dạng của Google', async () => {
    expect(await importVerifierKey(GOOGLE_KEY)).not.toBeNull();
    expect(await importVerifierKey('không phải base64')).toBeNull();
  });
});

describe('adToken', () => {
  const SECRET = 'test-secret-0123456789';
  const now = 1_800_000_000_000;

  it('ký và kiểm: đúng người, còn hạn thì qua', async () => {
    const nonce = newNonce();
    expect(NONCE_RE.test(nonce)).toBe(true);
    const t = await signAdToken(SECRET, 'p-1', nonce, 'idle_double', now + 60_000);
    expect(t.length).toBeLessThanOrEqual(256);
    expect(await checkAdToken(SECRET, 'p-1', t, now)).toEqual({ ok: true, claims: { nonce, placement: 'idle_double', exp: now + 60_000 } });
  });

  it('hết hạn, người khác, khóa khác, sửa placement thì từ chối', async () => {
    const nonce = newNonce();
    const t = await signAdToken(SECRET, 'p-1', nonce, 'idle_double', now + 60_000);
    expect(await checkAdToken(SECRET, 'p-1', t, now + 60_000)).toEqual({ ok: false, reason: 'expired' });
    expect(await checkAdToken(SECRET, 'p-2', t, now)).toEqual({ ok: false, reason: 'signature' });
    expect(await checkAdToken('khóa-khác-0123456789', 'p-1', t, now)).toEqual({ ok: false, reason: 'signature' });
    const parts = t.split('.');
    expect(await checkAdToken(SECRET, 'p-1', [parts[0], parts[1], 'quick_free', parts[3], parts[4]].join('.'), now)).toEqual({ ok: false, reason: 'format' });
    // Kéo dài hạn bằng tay làm hỏng chữ ký.
    expect(await checkAdToken(SECRET, 'p-1', [parts[0], parts[1], parts[2], (now + 9e9).toString(36), parts[4]].join('.'), now)).toEqual({ ok: false, reason: 'signature' });
    expect(await checkAdToken(SECRET, 'p-1', 'rác', now)).toEqual({ ok: false, reason: 'format' });
  });
});
