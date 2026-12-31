// Hẹn nạp ảnh của trận. Các module VFX (tuyệt kỹ, rồng, đạn tex) trước đây nạp ảnh ngay lúc import,
// mà module trận được import từ lúc mở game nên màn Nhà kéo theo khoảng 1,5 MB ảnh chưa dùng. Giờ chúng đăng ký việc nạp ở
// đây; preloadHeroes (gọi trước trận) bật startBattleArt. Hiệu ứng vẫn tự vẽ bằng code khi ảnh chưa về, như trước.
// ở đây chỉ còn ảnh dùng chung mọi trận (rồng, atlas v2, đạn tex; battle/host.ts). Ảnh hiệu ứng riêng của phe, quái,
// Linh Thú, skin là gói theo đơn vị ở battle/vfx/packs.ts: trận chỉ nạp gói của đơn vị có mặt và trả gói của trận cũ.

type Job = () => unknown;
const jobs: Job[] = [];
const running: Promise<unknown>[] = [];
let started = false;

/** Đăng ký việc nạp ảnh trận. Đã bật thì chạy ngay. */
export function onBattleArt(job: Job): void {
  if (typeof window === 'undefined') return;
  if (started) running.push(Promise.resolve().then(job).catch(() => undefined));
  else jobs.push(job);
}

/** Bật mọi việc nạp ảnh trận (một lần). Trả lời hứa xong khi các việc trả promise đã xong (lỗi bỏ qua). */
export function startBattleArt(): Promise<void> {
  if (!started) {
    started = true;
    for (const job of jobs.splice(0)) running.push(Promise.resolve().then(job).catch(() => undefined));
  }
  return Promise.allSettled(running).then(() => undefined);
}

export const battleArtStarted = (): boolean => started;

/** Trang game chính (gốc / hay /index.html, cả bản native). Trang thử thì false: nạp hết rig và ảnh trận như trước đây. */
export function isGamePage(): boolean {
  return typeof location === 'undefined' || /^\/(?:index\.html)?$/.test(location.pathname);
}
