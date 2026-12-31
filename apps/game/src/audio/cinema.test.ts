// Soát tiếng Rạp chiếu (cinema.ts): kế hoạch tiếng thuần, tiếng bắt đầu quay xong trước khi ghi, "Tuyệt đối điện ảnh" khớp
// hiệu ứng, caption nhỏ lại khi chồng lên nó, mức to cân với tiếng UI, không vượt số bản; nhóm âm đủ id và mọi hàm gọi đúng âm.
import { describe, expect, it, vi } from 'vitest';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import type { SoundId, SoundMeta } from './sounds';
import { audio } from './engine';
import { SR } from './dsp';
import {
  CAPTION_AFTER_FLAWLESS, captionGain, CINEMA_DUCK, CINEMA_PLANS, cinemaPlan, cinemaSfx, FLAWLESS_HIT_AT, FLAWLESS_OPEN_AT,
  REC_START_LEN, STAMP_HIT_IN
} from './cinema';
import type { CinemaCue, CnStep } from './cinema';

const MOBILE_VOICES = 16;
const len = (id: SoundId) => generate(id).data[0]!.length / SR;
const CUES = Object.keys(CINEMA_PLANS) as CinemaCue[];
const end = (p: readonly CnStep[]) => Math.max(...p.map(s => s.at + len(s.id) / s.rate));

describe('tiếng Rạp chiếu', () => {
  it('bắt đầu quay kêu xong trước khi ghi, caption và quay xong ngắn', () => {
    expect(cinemaPlan('recStart').map(s => s.id)).toEqual(['cn_rec']);
    expect(len('cn_rec')).toBeLessThanOrEqual(REC_START_LEN + 1e-6);
    expect(len('cn_caption')).toBeLessThan(1);
    expect(len('cn_rec_done')).toBeLessThan(1.3);
    expect(len('cn_shared')).toBeLessThan(1.5);
    expect(len('cn_enter')).toBeLessThan(2.4);
    expect(len('cn_exit')).toBeLessThan(len('cn_enter'));
  });

  it('"Tuyệt đối điện ảnh": nét cọ mở, dấu son chạm đúng mốc hình, hạ nhạc sâu nhất', () => {
    const p = cinemaPlan('flawless');
    expect(p.map(s => s.id)).toEqual(['cn_flawless', 'cn_stamp']);
    expect(p[0]!.at).toBe(FLAWLESS_OPEN_AT);
    expect(p[1]!.at + STAMP_HIT_IN).toBeCloseTo(FLAWLESS_HIT_AT, 6);
    // Hiệu ứng dài 2,33 giây, dấu chạm ở 0,84; nét cọ mở chưa chồng lên tiếng dấu. Chiêng ngân quá hình chưa tới
    // một giây, vẫn trong 1,5 giây đuôi BattleScreen chờ trước khi dừng quay.
    expect(FLAWLESS_HIT_AT).toBeLessThan(1.2);
    expect(end(p)).toBeLessThan(2.33 + 1);
    const deepest = Math.min(...Object.values(CINEMA_DUCK).map(d => d![0]));
    expect(CINEMA_DUCK.flawless![0]).toBe(deepest);
  });

  it('caption nhỏ lại khi vừa có "Tuyệt đối điện ảnh", ngoài khoảng thì như thường', () => {
    expect(captionGain(null)).toBe(1);
    expect(captionGain(0)).toBeLessThan(1);
    expect(captionGain(CAPTION_AFTER_FLAWLESS - 0.01)).toBeLessThan(1);
    expect(captionGain(CAPTION_AFTER_FLAWLESS)).toBe(1);
    expect(captionGain(-1)).toBe(1);
    // Theater hiện caption sau hiệu ứng chừng 1,05 giây: còn trong khoảng nhỏ lại.
    expect(captionGain(1.05)).toBeLessThan(1);
    expect(cinemaPlan('caption').map(s => s.gain)).toEqual([undefined]);
    expect(cinemaPlan('caption', 0.2)[0]!.gain).toBeLessThan(1);
    // Kế hoạch trả bản sao: sửa không đụng bảng gốc.
    cinemaPlan('caption', 0.2)[0]!.at = 9;
    expect(CINEMA_PLANS.caption[0]!.at).toBe(0);
  });

  it('mức to cân với tiếng UI, không tự hạ nhạc, không vượt số bản', () => {
    for (const id of SOUND_IDS.filter(i => SOUNDS[i].group === 'cinema')) {
      const m: SoundMeta = SOUNDS[id];
      expect(m.db, id).toBeGreaterThanOrEqual(SOUNDS.ui_click.db);
      expect(m.db, id).toBeLessThanOrEqual(SOUNDS.ui_reward.db + 1);
      // Ưu tiên 9 trở lên thì engine tự hạ nhạc thêm 5 dB; Rạp tự quyết hạ nhạc qua CINEMA_DUCK.
      expect(m.pri, id).toBeLessThan(9);
      expect(m.follow, id).toBeUndefined();
    }
    expect(SOUNDS.cn_caption.db).toBeLessThan(SOUNDS.cn_stamp.db);
    for (const c of CUES) {
      const p = cinemaPlan(c);
      expect(p.length, c).toBeLessThanOrEqual(MOBILE_VOICES / 4);
      for (const s of p) expect(p.filter(o => o.id === s.id).length, c).toBeLessThanOrEqual(SOUNDS[s.id].max);
    }
  });

  it('đủ id, mọi hàm trỏ tới âm có thật đúng thứ tự', () => {
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'cinema').sort()).toEqual(
      ['cn_enter', 'cn_exit', 'cn_rec', 'cn_rec_done', 'cn_caption', 'cn_stamp', 'cn_flawless', 'cn_shared'].sort()
    );
    const calls: { id: string; gain?: number }[] = [];
    const ducks: number[] = [];
    const real = audio.play.bind(audio), realDuck = audio.duckMusic.bind(audio);
    audio.play = ((id: string, o?: { gain?: number }) => { calls.push({ id, gain: o?.gain }); return true; }) as typeof audio.play;
    audio.duckMusic = (db: number) => { ducks.push(db); };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      cinemaSfx.enter(); cinemaSfx.exit(); cinemaSfx.recStart(); cinemaSfx.recDone();
      cinemaSfx.flawless(); cinemaSfx.caption(); vi.advanceTimersByTime(1000);
      cinemaSfx.shared();
    } finally { vi.useRealTimers(); audio.play = real; audio.duckMusic = realDuck; }
    expect(calls.map(c => c.id)).toEqual([
      'cn_enter', 'cn_exit', 'cn_rec', 'cn_rec_done', 'cn_caption', 'cn_flawless', 'cn_stamp', 'cn_shared'
    ]);
    // Caption ngay sau "Tuyệt đối điện ảnh" nhỏ lại.
    expect(calls.find(c => c.id === 'cn_caption')!.gain).toBeLessThan(1);
    // enter, flawless, shared.
    expect(ducks.length).toBe(3);
  });
});
