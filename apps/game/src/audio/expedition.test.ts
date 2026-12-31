// Soát tiếng (expedition.ts): kế hoạch tiếng thuần đơn điệu theo số lượt, cấp, bậc, kẹp hai đầu, khớp dữ liệu,
// không vượt số bản; nhóm âm đủ id và mọi hàm gọi đúng âm.
import { describe, expect, it, vi } from 'vitest';
import { artifactData, progression } from '@nxt/data';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import type { SoundId } from './sounds';
import { audio } from './engine';
import { SR } from './dsp';
import {
  ARTIFACT_MAX, ARTIFACT_TIER_MID, artifactSfx, CLAIM_BIG_FROM, CLAIM_MAX, claimDuck, claimPlan, expeditionSfx, resonanceSfx,
  TRANSCEND_MAX, TRANSCEND_ROLL_LEN, transcendDuck, transcendHitAt, transcendPlan, transcendSfx, upgradeDuck, upgradePlan
} from './expedition';
import type { ExStep } from './expedition';

/** Trần giọng trên máy yếu (như audio.test.ts). */
const MOBILE_VOICES = 16;
const len = (id: SoundId) => generate(id).data[0]!.length / SR;
const ids = (p: ExStep[]) => p.map(s => s.id);

function overlap(plan: ExStep[]) {
  const spans = plan.map(s => ({ id: s.id, t0: s.at, t1: s.at + len(s.id) / s.rate }));
  let peak = 0;
  const perId: Record<string, number> = {};
  for (const a of spans) {
    const live = spans.filter(b => b.t0 <= a.t0 && b.t1 > a.t0);
    peak = Math.max(peak, live.length);
    perId[a.id] = Math.max(perId[a.id] ?? 0, live.filter(b => b.id === a.id).length);
  }
  return { peak, perId };
}
function withinVoices(plan: ExStep[], label: string) {
  const { peak, perId } = overlap(plan);
  for (const [sid, n] of Object.entries(perId)) expect(n, `${label} ${sid}`).toBeLessThanOrEqual(SOUNDS[sid as SoundId].max);
  expect(peak, label).toBeLessThanOrEqual(MOBILE_VOICES / 4);
}

describe('tiếng Đi Công Tác, Cộng Hưởng, Bảo Vật, Siêu Việt', () => {
  it('nhận về: nhiều lượt dày hơn, to hơn, kẹp hai đầu', () => {
    expect(ids(claimPlan(1))).toEqual(['ex_claim']);
    expect(ids(claimPlan(2))).toEqual(['ex_claim', 'ex_claim_more']);
    expect(ids(claimPlan(CLAIM_BIG_FROM))).toEqual(['ex_claim', 'ex_claim_more', 'ex_claim_big']);
    for (let n = 2; n <= CLAIM_MAX; n++) {
      const a = claimPlan(n), b = claimPlan(n - 1);
      expect(a.length, String(n)).toBeGreaterThanOrEqual(b.length);
      expect(a[0]!.gain!, String(n)).toBeGreaterThan(b[0]!.gain!);
      if (n >= 3) expect(a[1]!.rate, String(n)).toBeGreaterThan(b[1]!.rate);
    }
    expect(claimPlan(99)).toEqual(claimPlan(CLAIM_MAX));
    expect(claimPlan(0)).toEqual(claimPlan(1));
    expect(claimPlan(Number.NaN)).toEqual(claimPlan(1));
    expect(claimDuck(1)).toBeNull();
    expect(claimDuck(CLAIM_MAX)![0]).toBeLessThan(claimDuck(2)![0]);
    for (let n = 1; n <= CLAIM_MAX; n++) withinVoices(claimPlan(n), `claim ${n}`);
  });

  it('nâng Bảo Vật cao dần theo cấp, mốc 5 và 10 nổi hơn; khớp dữ liệu', () => {
    expect(ARTIFACT_MAX).toBe(artifactData.maxLevel);
    expect(ARTIFACT_TIER_MID).toBeLessThan(ARTIFACT_MAX);
    const main = (lv: number) => upgradePlan(lv).find(s => s.id === 'bv_up')!;
    for (let lv = 2; lv <= ARTIFACT_MAX; lv++) {
      expect(main(lv).rate, String(lv)).toBeGreaterThan(main(lv - 1).rate);
      expect(main(lv).gain!, String(lv)).toBeGreaterThanOrEqual(main(lv - 1).gain!);
    }
    expect(ids(upgradePlan(4))).toEqual(['bv_up']);
    expect(ids(upgradePlan(ARTIFACT_TIER_MID))).toEqual(['bv_up', 'bv_tier']);
    expect(ids(upgradePlan(ARTIFACT_MAX))).toEqual(['bv_up', 'bv_tier', 'bv_max']);
    expect(upgradePlan(ARTIFACT_MAX).length).toBeGreaterThan(upgradePlan(ARTIFACT_TIER_MID).length);
    expect(upgradePlan(99)).toEqual(upgradePlan(ARTIFACT_MAX));
    expect(upgradePlan(-3)).toEqual(upgradePlan(1));
    expect(upgradeDuck(3)).toBeNull();
    expect(upgradeDuck(ARTIFACT_MAX)![0]).toBeLessThan(upgradeDuck(ARTIFACT_TIER_MID)![0]);
    // Cấp 10 cao nhất cũng không vượt hai quãng tám (bv_up gốc Rê 5, giữ dưới dải chói).
    expect(main(ARTIFACT_MAX).rate).toBeLessThan(4);
    for (let lv = 1; lv <= ARTIFACT_MAX; lv++) withinVoices(upgradePlan(lv), `upgrade ${lv}`);
  });

  it('Siêu Việt: bậc 1 hoành tráng nhất, bậc 2 tới 5 cao dần; khớp dữ liệu', () => {
    expect(TRANSCEND_MAX).toBe(progression.transcend.max);
    expect(ids(transcendPlan(1))).toEqual(['sv_roll', 'sv_open', 'sv_gong']);
    expect(ids(transcendPlan(3))).toEqual(['sv_up']);
    expect(ids(transcendPlan(TRANSCEND_MAX))).toEqual(['sv_up', 'sv_gong']);
    const up = (lv: number) => transcendPlan(lv)[0]!;
    for (let lv = 3; lv <= TRANSCEND_MAX; lv++) {
      expect(up(lv).rate, String(lv)).toBeGreaterThan(up(lv - 1).rate);
      expect(up(lv).gain!, String(lv)).toBeGreaterThanOrEqual(up(lv - 1).gain!);
    }
    for (let lv = 2; lv <= TRANSCEND_MAX; lv++) {
      expect(transcendPlan(1).length, String(lv)).toBeGreaterThan(transcendPlan(lv).length);
      expect(transcendDuck(1)[0], String(lv)).toBeLessThan(transcendDuck(lv)[0]);
      expect(transcendDuck(1)[1], String(lv)).toBeGreaterThan(transcendDuck(lv)[1]);
      expect(transcendHitAt(lv)).toBe(0);
    }
    expect(len('sv_open')).toBeGreaterThan(len('sv_up'));
    // Tiếng nện và chiêng vào đúng lúc trống dồn hết.
    const one = transcendPlan(1);
    expect(one.find(s => s.id === 'sv_open')!.at).toBe(transcendHitAt(1));
    expect(one.find(s => s.id === 'sv_gong')!.at).toBe(TRANSCEND_ROLL_LEN);
    expect(len('sv_roll')).toBeGreaterThan(TRANSCEND_ROLL_LEN);
    expect(transcendPlan(99)).toEqual(transcendPlan(TRANSCEND_MAX));
    expect(transcendPlan(0)).toEqual(transcendPlan(1));
    expect(transcendPlan(Number.NaN)).toEqual(transcendPlan(1));
    for (let lv = 1; lv <= TRANSCEND_MAX; lv++) withinVoices(transcendPlan(lv), `transcend ${lv}`);
  });

  it('chiêu Siêu Việt ngắn, nhỏ hơn đòn và tuyệt kỹ, theo tốc độ trận; tiếng UI ngắn', () => {
    expect(len('sv_cast')).toBeLessThan(1);
    expect(SOUNDS.sv_cast.db).toBeLessThan(SOUNDS.ult_impact.db);
    expect(SOUNDS.sv_cast.db).toBeLessThan(SOUNDS.hit_slash.db);
    expect(SOUNDS.sv_cast.pri).toBeLessThan(SOUNDS.ult_impact.pri);
    expect(SOUNDS.sv_cast.follow).toBe('sim');
    expect(len('ex_pick')).toBeLessThan(0.4);
    expect(len('ex_refresh')).toBeLessThan(1);
    expect(len('rs_remove')).toBeLessThan(1.2);
  });

  it('đủ id, mọi hàm trỏ tới âm có thật đúng nhóm', () => {
    const want: Record<string, string[]> = {
      expedition: ['ex_send', 'ex_claim', 'ex_claim_more', 'ex_claim_big', 'ex_refresh', 'ex_pick'],
      resonance: ['rs_place', 'rs_remove'],
      artifact: ['bv_unlock', 'bv_up', 'bv_tier', 'bv_max'],
      transcend: ['sv_roll', 'sv_open', 'sv_up', 'sv_gong', 'sv_cast', 'tm_cast']
    };
    for (const [g, list] of Object.entries(want)) {
      expect(SOUND_IDS.filter(id => SOUNDS[id].group === g).sort(), g).toEqual([...list].sort());
    }
    const calls: string[] = [];
    const ducks: number[] = [];
    const real = audio.play.bind(audio), realDuck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = (db: number) => { ducks.push(db); };
    vi.useFakeTimers();
    try {
      expeditionSfx.pick(); expeditionSfx.send(); expeditionSfx.refresh();
      expeditionSfx.claim(); expeditionSfx.claim(3); vi.advanceTimersByTime(500);
      resonanceSfx.place(); resonanceSfx.remove();
      artifactSfx.unlock(); artifactSfx.upgrade(2); artifactSfx.upgrade(5); vi.advanceTimersByTime(300);
      artifactSfx.upgrade(10); vi.advanceTimersByTime(300);
      transcendSfx.up(1); vi.advanceTimersByTime(1000);
      transcendSfx.up(5); transcendSfx.cast(); transcendSfx.cast(true);
    } finally { vi.useRealTimers(); audio.play = real; audio.duckMusic = realDuck; }
    expect(calls).toEqual([
      'ex_pick', 'ex_send', 'ex_refresh', 'ex_claim', 'ex_claim', 'ex_claim_more', 'ex_claim_big',
      'rs_place', 'rs_remove', 'bv_unlock', 'bv_up', 'bv_up', 'bv_tier', 'bv_up', 'bv_tier', 'bv_max',
      'sv_roll', 'sv_open', 'sv_gong', 'sv_up', 'sv_gong', 'sv_cast', 'sv_cast', 'tm_cast'
    ]);
    // claim(3), place, unlock, upgrade(5), upgrade(10), up(1), up(5).
    expect(ducks.length).toBe(7);
  });
});
