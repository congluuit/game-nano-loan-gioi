// Hàm thuần của bảng chia sẻ clip: cỡ file, độ dài, nhận biết iOS, chọn nút Chia sẻ hay chỉ Lưu, lời báo lỗi.
import { describe, expect, it, vi } from 'vitest';

// kit kéo theo audio (cần trình duyệt); bảng không được dựng trong test này nên thay bằng rỗng.
vi.mock('./kit', () => ({ Button: () => null, Modal: () => null }));

const { canShareFile, formatBytes, formatSeconds, isAbort, isIOS, shareErrorText } = await import('./ShareSheet');

const file = new File([new Uint8Array(10)], 'clip.mp4', { type: 'video/mp4' });

describe('ShareSheet', () => {
  it('cỡ file và độ dài', () => {
    expect(formatBytes(300)).toBe('1 KB');
    expect(formatBytes(850 * 1024)).toBe('850 KB');
    expect(formatBytes(2.44 * 1024 * 1024)).toBe('2,4 MB');
    expect(formatBytes(14.6 * 1024 * 1024)).toBe('15 MB');
    expect(formatSeconds(7.4)).toBe('0:07');
    expect(formatSeconds(92)).toBe('1:32');
    expect(formatSeconds(-1)).toBe('0:00');
  });

  it('nhận biết iOS, kể cả iPad báo là Mac', () => {
    expect(isIOS({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe(true);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
    expect(isIOS({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(false);
  });

  it('chỉ hiện Chia sẻ khi trình duyệt nhận file', () => {
    const share = async () => {};
    expect(canShareFile({}, file)).toBe(false);
    // Chrome desktop: có share nhưng canShare từ chối file video.
    expect(canShareFile({ share, canShare: () => false }, file)).toBe(false);
    expect(canShareFile({ share }, file)).toBe(false);
    expect(canShareFile({ share, canShare: d => !!d.files?.length }, file)).toBe(true);
    expect(canShareFile({ share, canShare: () => { throw new TypeError('x'); } }, file)).toBe(false);
  });

  it('hủy thì im, lỗi khác có lời', () => {
    expect(isAbort(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isAbort(new DOMException('x', 'NotAllowedError'))).toBe(false);
    expect(isAbort(null)).toBe(false);
    expect(shareErrorText(new DOMException('x', 'NotAllowedError'))).toContain('chặn');
    expect(shareErrorText(new Error('lạ'))).toContain('Lưu về máy');
    for (const s of [shareErrorText({ name: 'DataError' }), shareErrorText(undefined)]) expect(s).not.toMatch(/[–—]/);
  });
});
