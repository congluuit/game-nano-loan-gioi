import { describe, expect, it } from 'vitest';
import { CLIP_H, CLIP_W, clipFrame } from './types';
import { MIME_AUDIO, containerOf, pace, pickMime, sourceRect, supportOf } from './Recorder';

const only = (...ok: string[]) => (m: string) => ok.includes(m);

describe('pickMime', () => {
  it('ưu tiên mp4 H.264 có tiếng', () => {
    expect(pickMime(() => true, true)).toBe('video/mp4;codecs=avc1.640028,mp4a.40.2');
    expect(pickMime(() => true, false)).toBe('video/mp4;codecs=avc1.640028');
  });
  it('không có mp4 thì webm vp9 opus', () => {
    expect(pickMime(only('video/webm;codecs=vp9,opus', 'video/webm'), true)).toBe('video/webm;codecs=vp9,opus');
  });
  it('Safari chỉ nhận video/mp4 trơn', () => {
    expect(pickMime(only('video/mp4'), true)).toBe('video/mp4');
  });
  it('bỏ qua chuỗi làm trình duyệt ném lỗi, không có gì thì rỗng', () => {
    const throwy = (m: string) => { if (m.includes('avc1')) throw new Error('lạ'); return m === 'video/webm'; };
    expect(pickMime(throwy, true)).toBe('video/webm');
    expect(pickMime(() => false, true)).toBe('');
  });
});

describe('containerOf', () => {
  it('đuôi theo mime', () => {
    expect(containerOf(MIME_AUDIO[0]!)).toEqual({ mime: 'video/mp4', ext: 'mp4' });
    expect(containerOf('video/webm;codecs=vp9,opus')).toEqual({ mime: 'video/webm', ext: 'webm' });
    expect(containerOf('')).toEqual({ mime: 'video/webm', ext: 'webm' });
  });
});

describe('supportOf', () => {
  it('thiếu MediaRecorder hay captureStream thì không quay, có lý do', () => {
    const a = supportOf({ mediaRecorder: false, canvasCapture: true, isTypeSupported: () => true });
    expect(a.ok).toBe(false);
    expect(a.reason).toBeTruthy();
    expect(supportOf({ mediaRecorder: true, canvasCapture: false, isTypeSupported: () => true }).ok).toBe(false);
    expect(supportOf({ mediaRecorder: true, canvasCapture: true }).ok).toBe(false);
    expect(supportOf({ mediaRecorder: true, canvasCapture: true, isTypeSupported: () => false }).ok).toBe(false);
  });
  it('đủ thì trả mime sẽ dùng', () => {
    expect(supportOf({ mediaRecorder: true, canvasCapture: true, isTypeSupported: only('video/webm') }))
      .toEqual({ ok: true, mime: 'video/webm' });
  });
});

describe('sourceRect', () => {
  it('nhân resolution ra px canvas', () => {
    const f = clipFrame(1000, 1280);
    const r = sourceRect(f, 2, 2000, 2560)!;
    expect(r.x).toBeCloseTo(f.x * 2);
    expect(r.w).toBeCloseTo(f.w * 2);
    expect(r.h).toBeCloseTo(2560);
    expect(r.w / r.h).toBeCloseTo(CLIP_W / CLIP_H, 3);
  });
  it('kẹp trong canvas và giữ 9:16', () => {
    const r = sourceRect({ x: -20, y: 0, w: 450, h: 800 }, 1, 400, 800)!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(400 + 1e-6);
    expect(r.y + r.h).toBeLessThanOrEqual(800 + 1e-6);
    expect(r.w / r.h).toBeCloseTo(CLIP_W / CLIP_H, 3);
  });
  it('khung rỗng thì null', () => {
    expect(sourceRect({ x: 0, y: 0, w: 0, h: 100 }, 2, 100, 100)).toBeNull();
    expect(sourceRect({ x: 500, y: 0, w: 100, h: 100 }, 1, 100, 100)).toBeNull();
  });
});

describe('pace', () => {
  const count = (hz: number, fps: number, jitter = 0) => {
    let next = 0, n = 0;
    for (let i = 0; i < hz * 10; i++) {
      const now = (i * 1000) / hz + (i % 2 ? jitter : -jitter);
      const r = pace(now, next, fps);
      if (r !== null) { next = r; n++; }
    }
    return n / 10;
  };
  it('trung bình đúng fps ở màn 60, 120, 144 Hz, kể cả lệch nhịp', () => {
    for (const hz of [60, 120, 144]) {
      expect(count(hz, 30)).toBeGreaterThan(29.5);
      expect(count(hz, 30)).toBeLessThanOrEqual(30.2);
    }
    expect(count(60, 30, 0.8)).toBeGreaterThan(29.5);
    expect(count(144, 60)).toBeGreaterThan(59);
  });
  it('màn chậm hơn fps thì chép mỗi khung', () => {
    expect(count(24, 30)).toBeCloseTo(24, 0);
  });
  it('tụt nhịp thì đặt lại, không chép dồn', () => {
    const r = pace(5000, 100, 30)!;
    expect(r).toBeGreaterThan(5000);
    expect(pace(5001, r, 30)).toBeNull();
  });
});
