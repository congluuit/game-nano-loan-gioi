// Tạo cặp khóa VAPID cho web push (push). Chạy: node apps/api/src/push/gen-vapid.mjs
// In khóa công khai (đặt vào VAPID_PUBLIC_KEY của wrangler.toml, môi trường tương ứng) và lệnh đặt khóa riêng làm secret.
// Mỗi môi trường (staging, production) một cặp riêng. Đổi khóa thì mọi đăng ký web push cũ hỏng, game tự đăng ký lại lần mở sau.
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
const b64url = bytes => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

console.log('VAPID_PUBLIC_KEY (wrangler.toml, [env.<tên>.vars]):');
console.log(b64url(raw));
console.log('');
console.log('VAPID_PRIVATE_KEY (secret, không commit). Chạy trong apps/api rồi dán chuỗi dưới khi được hỏi:');
console.log('  npx wrangler secret put VAPID_PRIVATE_KEY --env staging');
console.log(jwk.d);
