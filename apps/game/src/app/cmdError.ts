// Báo lỗi chung khi lệnh bị từ chối (việc để lại). Lệnh người chơi vừa bấm mà core hay server từ chối, và màn
// không tự báo, thì App hiện câu lỗi ở dải toast giữa màn (CmdErrorLayer trong components/CmdErrorLayer.tsx).
//   - "Vừa bấm": lệnh chạy đồng bộ trong lúc trình duyệt xử lý một cú chạm (click, kể cả Enter trên nút). dispatchAsync ghi cờ lúc
//     gọi rồi báo khi server trả. Lệnh nền (đồng bộ, đếm sự kiện, tự nhận, giữ để lên nhanh) không báo.
//   - "Màn không tự báo": trong WAIT_MS sau lỗi không có Toast nào hiện (kit Toast.show gọi markErrorShown) và màn không gọi
//     markErrorShown (màn hiện lỗi ngay trong khung của nó, như cổng Điều khoản, Xưng danh, Boss Sự Kiện).
let clickActive = false;
let lastShown = 0;
const subs = new Set<(text: string) => void>();
/** Chờ màn tự báo trước khi hiện câu chung. */
const WAIT_MS = 150;

if (typeof window !== 'undefined') {
  // Cờ bật ở pha bắt sự kiện (trước mọi bộ onClick của React), tắt sau khi trình duyệt xử lý xong cú chạm.
  window.addEventListener('click', () => {
    clickActive = true;
    window.setTimeout(() => { clickActive = false; }, 0);
  }, true);
}

/** Đang trong lúc xử lý một cú chạm của người chơi. */
export const inUserClick = (): boolean => clickActive;

/** Màn đã tự báo cho người chơi (Toast hay chữ lỗi trong khung): câu chung đang chờ thì bỏ. */
export function markErrorShown(): void {
  lastShown = typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** store gọi khi lệnh bị từ chối; user là lệnh do người chơi vừa bấm. */
export function reportCmdError(error: string, user: boolean): void {
  if (!user || !error || typeof window === 'undefined') return;
  const at = performance.now();
  window.setTimeout(() => {
    if (lastShown >= at) return;
    for (const f of subs) f(error);
  }, WAIT_MS);
}

/** Đăng ký nghe câu lỗi chung; trả hàm gỡ. */
export function onCmdError(f: (text: string) => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}
