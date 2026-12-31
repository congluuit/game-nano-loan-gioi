// Server POST thẳng tới endpoint trong PushSubscription do trình duyệt cấp, nên chỉ nhận https tới dịch vụ push đã biết
// (chống dùng server gọi địa chỉ lạ). Thêm trình duyệt mới thì thêm đuôi tên miền ở đây.
const PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com', // Chrome, Edge bản Chromium, Opera, Samsung Internet
  'push.services.mozilla.com', // Firefox
  'notify.windows.com', // Edge cũ
  'push.apple.com' // Safari (web.push.apple.com)
];

export function allowedPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some(s => h === s || h.endsWith(`.${s}`));
}
