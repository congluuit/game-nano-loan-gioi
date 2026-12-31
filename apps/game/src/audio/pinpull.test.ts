import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../minigame/game';
import { generate } from './gen';
import { COIN_CAP, pinPlan } from './pinpull';
import { SOUND_IDS, SOUNDS } from './sounds';

describe('tiếng Rút Chốt', () => {
  it('âm nhóm pinpull sinh ra không câm, không vượt đỉnh', () => {
    const ids = SOUND_IDS.filter(id => SOUNDS[id].group === 'pinpull').sort();
    expect(ids).toEqual(['pp_coin', 'pp_hiss', 'pp_pin', 'pp_squash']);
    for (const id of ids) for (const buf of generate(id).data) {
      let peak = 0;
      for (const x of buf) peak = Math.max(peak, Math.abs(x));
      expect(peak, id).toBeGreaterThan(0.05);
      expect(peak, id).toBeLessThanOrEqual(1);
    }
  });

  it('khung yên thì không kêu; vàng đổ dồn chỉ kêu COIN_CAP đồng, cao dần', () => {
    expect(pinPlan([], [])).toEqual([]);
    const many: GameEvent[] = Array.from({ length: 20 }, () => ({ t: 'collect', x: 0, y: 0, kind: 0 }));
    const plan = pinPlan(many, []);
    expect(plan.map(s => s.id)).toEqual(Array(COIN_CAP).fill('pp_coin'));
    expect(plan[1]!.rate).toBeGreaterThan(plan[0]!.rate);
  });

  it('rút chốt, thắng, thua, dung nham mỗi loại một tiếng', () => {
    expect(pinPlan([{ t: 'pin', id: 'a' }, { t: 'win' }], [{ t: 'steam', x: 0, y: 0 }, { t: 'burn', x: 0, y: 0 }]).map(s => s.id))
      .toEqual(['pp_pin', 'pp_hiss', 'pz_solved']);
    expect(pinPlan([{ t: 'lose', reason: 'stuck' }], []).map(s => s.id)).toEqual(['pz_fail']);
  });
});
