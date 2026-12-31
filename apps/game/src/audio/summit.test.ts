// Soát tiếng và nhạc Giải Đỉnh Cao: âm sm_* sinh sạch, vòng cao dần, dự đoán nối nhau và gộp khi nhiều,
// nhạc "Đỉnh Mây Tranh Hùng".
import { describe, expect, it } from 'vitest';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import { PREDICT_GAP, PREDICT_MAX, SUMMIT_STAGE_ORDER, predictPlan, stagePlan } from './summit';
import { musicForScreen } from './home';
import { SONGS } from './music';

describe('tiếng Giải Đỉnh Cao', () => {
  it('đủ sáu âm nhóm summit, sinh ra không câm, không vượt đỉnh', () => {
    const ids = SOUND_IDS.filter(id => SOUNDS[id].group === 'summit').sort();
    expect(ids).toEqual(['sm_bet', 'sm_champion', 'sm_fanfare', 'sm_predict_lose', 'sm_predict_win', 'sm_stage']);
    for (const id of ids) {
      for (const buf of generate(id).data) {
        let peak = 0;
        for (const x of buf) {
          expect(Number.isFinite(x), id).toBe(true);
          peak = Math.max(peak, Math.abs(x));
        }
        expect(peak, id).toBeGreaterThan(0.05);
        expect(peak, id).toBeLessThanOrEqual(1);
      }
    }
  }, 30_000); // sinh âm nặng: chạy cùng cả bộ test lúc máy bận quá 5 giây mặc định

  it('vòng càng sâu nốt càng cao, vòng lạ như vòng bảng', () => {
    const rates = SUMMIT_STAGE_ORDER.map(s => stagePlan(s)[0]!.rate);
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1]!);
    expect(stagePlan('group')[0]!.rate).toBe(1);
    expect(stagePlan('khong_co')).toEqual(stagePlan('group'));
    expect(stagePlan('final', 0.3)[0]!.at).toBe(0.3);
  });

  it('kết quả dự đoán nối nhau, nhiều quá thì gộp, rỗng thì im', () => {
    expect(predictPlan([])).toEqual([]);
    const p = predictPlan([true, false, true], 0.1);
    expect(p.map(s => s.id)).toEqual(['sm_predict_win', 'sm_predict_lose', 'sm_predict_win']);
    expect(p.map(s => s.at)).toEqual([0.1, 0.1 + PREDICT_GAP, 0.1 + 2 * PREDICT_GAP]);
    const many = Array.from({ length: PREDICT_MAX + 3 }, (_, i) => i % 2 === 0);
    expect(predictPlan(many).map(s => s.id)).toEqual(['sm_predict_lose', 'sm_predict_win']);
    expect(predictPlan(Array(9).fill(true)).map(s => s.id)).toEqual(['sm_predict_win']);
  });

  it('màn summit phát nhạc Đỉnh Mây Tranh Hùng, chỉ dùng nhạc cụ có sẵn', () => {
    expect(musicForScreen('summit')).toBe('summit');
    expect(musicForScreen('guild_war')).toBe('guildwar');
    const song = SONGS.summit;
    expect(song.sections.length).toBe(2);
    for (const id of song.needs) expect(SOUNDS[id].group).toBe('inst');
  });
});
