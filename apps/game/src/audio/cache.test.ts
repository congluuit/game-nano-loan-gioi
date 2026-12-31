// Cache PCM (cache.ts): khóa đổi theo từng phần, Int16 đi về giữ nguyên âm trong sai số lượng tử, không có IndexedDB thì
// trả null để sinh như cũ. Thêm tách lô nạp ngay và nhóm hiếm của engine.
import { describe, expect, it } from 'vitest';
import { audioCacheKey, fromInt16, hash32, openPcmCache, toInt16 } from './cache';
import { DEFER_GROUPS, SCREEN_GROUPS, splitOrder } from './engine';
import { GEN_ORDER, SOUNDS, SOUND_IDS } from './sounds';
import { generate } from './gen';

describe('audioCacheKey', () => {
  const base = { build: '/assets/synth.worker-ab12.js', recipes: 'hit_slash:3:make(){}', sr: 32000 };

  it('ổn định với cùng đầu vào', () => {
    expect(audioCacheKey(base)).toBe(audioCacheKey({ ...base }));
    expect(hash32('abc')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('đổi bất kỳ phần nào thì khóa đổi', () => {
    const k = audioCacheKey(base);
    expect(audioCacheKey({ ...base, build: '/assets/synth.worker-cd34.js' })).not.toBe(k);
    expect(audioCacheKey({ ...base, recipes: 'hit_slash:2:make(){}' })).not.toBe(k);
    expect(audioCacheKey({ ...base, sr: 44100 })).not.toBe(k);
    expect(audioCacheKey({ ...base, format: 99 })).not.toBe(k);
  });
});

describe('Int16 đi về', () => {
  it('sai số không quá nửa bước lượng tử, độ dài giữ nguyên', () => {
    const a = new Float32Array(4000);
    for (let i = 0; i < a.length; i++) a[i] = Math.sin(i * 0.05) * 0.8 + (i % 7) * 0.01;
    const { pcm, scale } = toInt16(a);
    expect(scale).toBe(1);
    expect(pcm.length).toBe(a.length);
    const b = fromInt16(pcm, scale);
    let err = 0;
    for (let i = 0; i < a.length; i++) err = Math.max(err, Math.abs(a[i]! - b[i]!));
    expect(err).toBeLessThanOrEqual(0.5 / 32767 + 1e-7);
  });

  it('âm có đỉnh vượt 1 không bị cắt (scale theo đỉnh)', () => {
    const a = Float32Array.from([0, 1.6, -1.2, 0.5, -1.6]);
    const { pcm, scale } = toInt16(a);
    expect(scale).toBeCloseTo(1.6, 5);
    const b = fromInt16(pcm, scale);
    for (let i = 0; i < a.length; i++) expect(b[i]!).toBeCloseTo(a[i]!, 3);
  });

  it('âm thật của game đi về gần như y nguyên', () => {
    const r = generate('ui_click');
    for (const a of r.data) {
      const { pcm, scale } = toInt16(a);
      const b = fromInt16(pcm, scale);
      let err = 0;
      for (let i = 0; i < a.length; i++) err = Math.max(err, Math.abs(a[i]! - b[i]!));
      expect(err).toBeLessThanOrEqual((0.5 * scale) / 32767 + 1e-6);
    }
  });
});

describe('openPcmCache', () => {
  it('không có IndexedDB (Node, chế độ chặn) thì trả null', async () => {
    expect(await openPcmCache('k')).toBeNull();
  });
});

describe('splitOrder', () => {
  it('lô nạp ngay giữ thứ tự, không có nhóm hiếm; hai phần cộng lại đủ bộ âm', () => {
    const { now, later } = splitOrder(GEN_ORDER);
    expect(now.length + later.length).toBe(GEN_ORDER.length);
    expect(new Set([...now, ...later]).size).toBe(SOUND_IDS.length);
    for (const id of now) expect(DEFER_GROUPS).not.toContain(SOUNDS[id].group);
    for (const id of later) expect(DEFER_GROUPS).toContain(SOUNDS[id].group);
    expect(now.slice(0, 4)).toEqual(['ui_click', 'ui_confirm', 'ui_back', 'ui_reward']);
    expect(now.filter(id => SOUNDS[id].group === 'inst').length).toBe(SOUND_IDS.filter(id => SOUNDS[id].group === 'inst').length);
  });

  it('mọi nhóm hiếm đều có màn kéo lên trước hoặc nạp lúc rảnh, khóa màn là nhóm có thật', () => {
    const groups = new Set(SOUND_IDS.map(id => SOUNDS[id].group));
    for (const list of Object.values(SCREEN_GROUPS)) for (const g of list) expect(groups.has(g)).toBe(true);
  });
});
