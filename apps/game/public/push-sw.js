// Thông báo đẩy web trong service worker.
// Nạp hai đường: service worker của PWA gọi importScripts('push-sw.js') (build/pwa.ts), hoặc platform/push-web.ts đăng ký riêng
// file này (scope push-sw/) khi chưa có service worker PWA (bản dev). Tin do server mã hóa (apps/api/src/push/webpush.ts), trình
// duyệt giải sẵn; nội dung là JSON { title, body, kind, screen, tag } (WebPushPayload ở apps/api/src/push/send.ts).
// Bấm thông báo: có cửa sổ game đang mở thì đưa lên trước và nhắn { type: 'nxt-push-open', screen } (net/push.ts initPushOpen
// mở màn), không có thì mở cửa sổ mới với ?push=<màn>.
/* eslint-disable no-restricted-globals */
(function () {
  var ICON = 'icons/icon-192.png';

  function appUrl(screen) {
    var root = new URL('./', self.registration.scope);
    // Scope riêng push-sw/ thì về thư mục cha (gốc của game).
    if (/\/push-sw\/$/.test(root.pathname)) root = new URL('../', root);
    var u = new URL(root.href);
    if (screen) u.searchParams.set('push', screen);
    return u;
  }

  self.addEventListener('push', function (event) {
    var data = {};
    try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
    var title = data.title || 'NANO Loạn Giới';
    var root = appUrl('');
    var opts = {
      body: data.body || '',
      tag: data.tag || 'nxt',
      renotify: true,
      icon: new URL(ICON, root).href,
      badge: new URL(ICON, root).href,
      lang: 'vi',
      data: { kind: data.kind || '', screen: data.screen || 'home' }
    };
    event.waitUntil(self.registration.showNotification(title, opts));
  });

  self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    var screen = (event.notification.data && event.notification.data.screen) || 'home';
    var target = appUrl(screen);
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          if (new URL(c.url).origin === target.origin) {
            c.postMessage({ type: 'nxt-push-open', screen: screen });
            return 'focus' in c ? c.focus() : undefined;
          }
        }
        return self.clients.openWindow ? self.clients.openWindow(target.href) : undefined;
      })
    );
  });

  // Bản riêng (scope push-sw/) nhận việc ngay, không chờ trang đóng.
  self.addEventListener('install', function () { if (/\/push-sw\/$/.test(self.registration.scope)) self.skipWaiting(); });
  self.addEventListener('activate', function (event) {
    if (/\/push-sw\/$/.test(self.registration.scope)) event.waitUntil(self.clients.claim());
  });
})();
