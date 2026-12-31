// Giới hạn bloom toàn màn hình (việc để lại).
// Bloom chỉ bật trong cửa sổ tối đa WINDOW_MS cho mỗi tuyệt kỹ, mở lúc tuyệt kỹ chạm đích. Tuyệt kỹ khác chạm trong lúc cửa sổ
// đang mở, hoặc trong GAP_MS nghỉ ngay sau đó, gộp vào lần bloom ấy chứ không mở lần mới: nhiều tuyệt kỹ liền nhau chỉ một
// lần bloom. FADE_MS cuối cửa sổ bloom mờ dần về 0 để lúc tắt không giật sáng. Thời gian là ms thật (BattleView.realNow),
// không theo tốc độ trận hay slow-mo.
// Trước bản này mỗi tuyệt kỹ giữ bloom 1 đến 1,4 giây và tuyệt kỹ sau kéo dài thêm, Giữ Cổng đông (5 tướng và boss tung liên
// tục) bật bloom tới 69% số khung. Với cửa sổ 0,5 giây và nghỉ 1 giây, bloom bật nhiều nhất một phần ba thời gian.

export const BLOOM_WINDOW_MS = 500;
export const BLOOM_GAP_MS = 1000;
export const BLOOM_FADE_MS = 150;

export class BloomBudget {
  /** Mốc mở và hết cửa sổ hiện tại (ms). */
  private start = -Infinity;
  private end = -Infinity;
  /** Số lần xin bị gộp vào cửa sổ đã mở, cho trang đo và test. */
  merged = 0;
  opened = 0;

  constructor(readonly windowMs = BLOOM_WINDOW_MS, readonly gapMs = BLOOM_GAP_MS, readonly fadeMs = BLOOM_FADE_MS) {}

  /**
   * Xin bloom tại now. 'open': mở cửa sổ mới (bật bloom). 'in': đang trong cửa sổ, gộp vào (bloom đang bật, được nhấp
   * sáng thêm). 'merged': đang nghỉ sau cửa sổ trước, gộp vào lần bloom vừa rồi (không bật).
   */
  request(now: number): 'open' | 'in' | 'merged' {
    if (now < this.end) { this.merged++; return 'in'; }
    if (now < this.end + this.gapMs) { this.merged++; return 'merged'; }
    this.start = now;
    this.end = now + this.windowMs;
    this.opened++;
    return 'open';
  }

  /** Còn trong cửa sổ không (bloom được bật). */
  active(now: number): boolean { return now >= this.start && now < this.end; }

  /** Hệ số độ mạnh của bloom: 1 trong cửa sổ, giảm tuyến tính về 0 trong fadeMs cuối, 0 ngoài cửa sổ. */
  level(now: number): number {
    if (!this.active(now)) return 0;
    const left = this.end - now;
    return left >= this.fadeMs ? 1 : left / this.fadeMs;
  }

  /** Giây còn lại trước lúc bắt đầu mờ, để một nhịp nhấp sáng không chạy lấn vào đoạn mờ. */
  untilFade(now: number): number { return Math.max(0, this.end - this.fadeMs - now) / 1000; }

  /** Bỏ cửa sổ đang mở (bỏ qua tới cuối trận, hủy trận). */
  reset() { this.start = this.end = -Infinity; }
}
