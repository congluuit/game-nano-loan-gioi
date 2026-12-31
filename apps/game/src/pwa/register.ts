// Đăng ký service worker. main.tsx gọi registerPwa một lần.
// registerType prompt (build/pwa.ts): bản build mới cài xong thì bật needRefresh cho UpdatePrompt, không tự thay. Bấm "Bản mới,
// tải lại" thì applyUpdate() gửi skipWaiting, service worker mới nhận trang rồi tải lại. Nếu service worker mới nhận trang vì
// tab khác đã bấm, tab này đang giữa trận thì hoãn tải lại tới khi rời màn trận.
// Vừa mở game (BOOT_MS đầu, không ở màn trận) mà có bản mới thì tự áp luôn, không hỏi: người chơi chưa làm gì nên tải lại
// ngay là đỡ phiền nhất. Báo "Có bản nội dung mới" của src/net/sync.ts đi qua cổng ở đây: code cũ thì service worker sẽ có bản
// mới nên chỉ còn một lần tải lại, không hiện hai thanh báo.
import { registerSW } from 'virtual:pwa-register';
import { useGame } from '../app/store';
import { setContentGate } from '../net/sync';
import { getPwaState, setPwaState, subscribePwa } from './state';
import { warmRuntimeCache } from './warm';

/** Hỏi máy chủ có bản mới chưa (mỗi 30 phút và mỗi lần quay lại app). */
const CHECK_MS = 30 * 60 * 1000;
/** Bản mới cài xong trong khoảng này kể từ lúc mở trang thì tự áp, không hỏi. */
const BOOT_MS = 60 * 1000;
/** Nội dung máy chủ khác bản build mà service worker chưa có bản mới sau chừng này thì mới hiện báo nội dung. */
const GATE_MS = 45 * 1000;

let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | null = null;
let userAsked = false;

function inBattle(): boolean {
  return useGame.getState().screen === 'battle';
}

function reloadWhenSafe(): void {
  if (userAsked || !inBattle()) {
    location.reload();
    return;
  }
  const off = useGame.subscribe(s => {
    if (s.screen !== 'battle') {
      off();
      location.reload();
    }
  });
}

export function registerPwa(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Bộ đệm Resource Timing mặc định 250 mục, màn Nhà tải nhiều hơn thế; warm.ts cần đủ danh sách.
  try { performance.setResourceTimingBufferSize(3000); } catch { /* trình duyệt cũ */ }

  // Lần cài đầu: service worker chưa nhận trang. Khi nhận (clientsClaim) thì cất tài nguyên đã tải vào cache.
  if (!navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => { void warmRuntimeCache(); }, { once: true });
  }

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh: () => {
      setPwaState({ needRefresh: true });
      if (performance.now() < BOOT_MS && !inBattle()) applyUpdate();
    },
    onNeedReload: reloadWhenSafe,
    onRegisteredSW: (_url, reg) => {
      if (!reg) return;
      registration = reg;
      setInterval(checkNow, CHECK_MS);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkNow(); });
    }
  });
  setContentGate(gateContent);
}

function checkNow(): void {
  const reg = registration;
  if (!reg || reg.installing || !navigator.onLine) return;
  void reg.update().catch(() => undefined);
}

/**
 * Máy chủ có nội dung khác bản build đang chạy: code cũ. Hỏi service worker ngay; có bản mới thì thanh "Bản mới, tải lại"
 * (hoặc tự áp lúc mới mở) lo luôn phần nội dung. Hết GATE_MS vẫn không có thì mới hiện báo nội dung riêng.
 */
function gateContent(show: () => void): void {
  const pending = () => { const st = getPwaState(); return st.needRefresh || st.updating; };
  if (pending()) return;
  checkNow();
  let off: (() => void) | null = null;
  const t = setTimeout(() => { off?.(); if (!pending()) show(); }, GATE_MS);
  off = subscribePwa(() => {
    if (!pending()) return;
    clearTimeout(t);
    off?.();
  });
}

/** Người chơi bấm "Bản mới, tải lại". */
export function applyUpdate(): void {
  if (!updateSW) {
    location.reload();
    return;
  }
  userAsked = true;
  setPwaState({ updating: true });
  void updateSW(true);
  // Service worker mới không nhận trang được (lỗi cài, bị trình duyệt chặn) thì vẫn tải lại sau vài giây.
  setTimeout(() => location.reload(), 4000);
}
