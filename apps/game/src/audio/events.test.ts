// Soát tiếng sự kiện, Pass Mùa, nạp (events.ts): kế hoạch tiếng thuần, nhận ô pass và lên VIP tăng dần có trần, không chói,
// mức to cân với tiếng UI, không vượt số bản; nhóm âm đủ id và mọi hàm gọi đúng âm.
import { describe, expect, it, vi } from 'vitest';
import { vipData } from '@nxt/data';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import type { SoundId } from './sounds';
import { audio } from './engine';
import { SR } from './dsp';
import {
  EVENT_DUCK, EVENT_PLANS, eventPlan, eventSfx, PASS_BIG_FROM, PASS_CLAIM_CAP, passClaimPlan, passSfx, topupSfx, VIP_BIG_FROM,
  VIP_MAX, vipDuck, vipPlan
} from './events';
import type { EventCue, EvStep } from './events';

const MOBILE_VOICES = 16;
const len = (id: SoundId) => generate(id).data[0]!.length / SR;
const end = (p: readonly EvStep[]) => Math.max(...p.map(s => s.at + len(s.id) / s.rate));
const total = (p: readonly EvStep[]) => p.reduce((a, s) => a + (s.gain ?? 1), 0);

describe('tiếng sự kiện, pass, nạp', () => {
  it('nhận ô pass dày và cao dần theo số ô, có trần', () => {
    expect(passClaimPlan(1).map(s => s.id)).toEqual(['ev_pass']);
    expect(passClaimPlan(2).map(s => s.id)).toEqual(['ev_pass', 'ev_pass_more']);
    expect(passClaimPlan(PASS_BIG_FROM).map(s => s.id)).toEqual(['ev_pass', 'ev_pass_more', 'ev_claim']);
    for (let n = 2; n <= PASS_CLAIM_CAP; n++) {
      const a = passClaimPlan(n - 1), b = passClaimPlan(n);
      expect(total(b), `${n}`).toBeGreaterThan(total(a));
      const ra = a.find(s => s.id === 'ev_pass_more')?.rate ?? 0;
      expect(b.find(s => s.id === 'ev_pass_more')!.rate, `${n}`).toBeGreaterThanOrEqual(ra);
    }
    // Trên trần giữ y như trần; số lạ kẹp về 1.
    expect(passClaimPlan(30)).toEqual(passClaimPlan(PASS_CLAIM_CAP));
    expect(passClaimPlan(0)).toEqual(passClaimPlan(1));
    expect(passClaimPlan(Number.NaN)).toEqual(passClaimPlan(1));
    for (const s of passClaimPlan(PASS_CLAIM_CAP)) {
      expect(s.rate, s.id).toBeLessThanOrEqual(2 ** (9 / 12) + 1e-9);
      expect(s.gain!, s.id).toBeLessThanOrEqual(1.2);
    }
    expect(end(passClaimPlan(PASS_CLAIM_CAP))).toBeLessThan(1.6);
  });

  it('lên VIP cao và dày dần theo cấp, khớp vip.json, không chói', () => {
    expect(VIP_MAX).toBe(vipData.levels.length);
    expect(vipPlan(1).map(s => s.id)).toEqual(['ev_vip']);
    expect(vipPlan(VIP_BIG_FROM).map(s => s.id)).toEqual(['ev_vip', 'ev_vip_big']);
    for (let lv = 2; lv <= VIP_MAX; lv++) {
      const a = vipPlan(lv - 1), b = vipPlan(lv);
      expect(total(b), `${lv}`).toBeGreaterThan(total(a));
      expect(b[0]!.rate, `${lv}`).toBeGreaterThanOrEqual(a[0]!.rate);
    }
    // Không vượt một quãng tám, gain có trần.
    for (let lv = 1; lv <= VIP_MAX; lv++) for (const s of vipPlan(lv)) {
      expect(s.rate, `${lv} ${s.id}`).toBeLessThanOrEqual(2 + 1e-9);
      expect(s.gain!, `${lv} ${s.id}`).toBeLessThanOrEqual(1.2);
    }
    expect(vipPlan(99)).toEqual(vipPlan(VIP_MAX));
    expect(vipPlan(0)).toEqual(vipPlan(1));
    expect(vipDuck(1)).toBeNull();
    expect(vipDuck(VIP_MAX)![0]).toBeLessThan(vipDuck(3)![0]);
    expect(end(vipPlan(VIP_MAX))).toBeLessThan(2.8);
  });

  it('tiếng một lần ngắn, mua gói ấm và không phô hơn lên VIP cao', () => {
    expect(len('ev_claim')).toBeLessThan(1.1);
    expect(len('ev_buy')).toBeLessThan(0.8);
    expect(len('ev_daily')).toBeLessThan(1.1);
    expect(len('ev_pass')).toBeLessThan(1);
    expect(len('ev_pass_level')).toBeLessThan(1.8);
    expect(len('ev_topup')).toBeLessThan(2);
    expect(SOUNDS.ev_topup.db).toBeLessThanOrEqual(SOUNDS.ev_vip_big.db);
    expect(EVENT_DUCK.topup![0]).toBeGreaterThanOrEqual(vipDuck(VIP_MAX)![0]);
    // Kế hoạch trả bản sao: sửa không đụng bảng gốc.
    eventPlan('claim')[0]!.at = 9;
    expect(EVENT_PLANS.claim[0]!.at).toBe(0);
  });

  it('mức to cân với tiếng UI, không tự hạ nhạc, không vượt số bản', () => {
    for (const id of SOUND_IDS.filter(i => SOUNDS[i].group === 'event')) {
      const m = SOUNDS[id];
      expect(m.db, id).toBeGreaterThanOrEqual(SOUNDS.ui_click.db);
      expect(m.db, id).toBeLessThanOrEqual(SOUNDS.ui_reward.db + 1);
      expect(m.pri, id).toBeLessThan(9);
      expect('follow' in m ? m.follow : undefined, id).toBeUndefined();
    }
    const plans = [
      ...(Object.keys(EVENT_PLANS) as EventCue[]).map(c => eventPlan(c)),
      ...Array.from({ length: PASS_CLAIM_CAP }, (_, i) => passClaimPlan(i + 1)),
      ...Array.from({ length: VIP_MAX }, (_, i) => vipPlan(i + 1))
    ];
    for (const p of plans) {
      expect(p.length).toBeLessThanOrEqual(MOBILE_VOICES / 4);
      for (const s of p) expect(p.filter(o => o.id === s.id).length).toBeLessThanOrEqual(SOUNDS[s.id].max);
    }
  });

  it('đủ id, mọi hàm trỏ tới âm có thật đúng thứ tự', () => {
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'event').sort()).toEqual(
      ['ev_claim', 'ev_buy', 'ev_pass', 'ev_pass_more', 'ev_pass_level', 'ev_topup', 'ev_vip', 'ev_vip_big', 'ev_daily'].sort()
    );
    const calls: string[] = [];
    const ducks: number[] = [];
    const real = audio.play.bind(audio), realDuck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = (db: number) => { ducks.push(db); };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      eventSfx.claim(); eventSfx.buy();
      passSfx.claim(); passSfx.claim(5); vi.advanceTimersByTime(1000);
      passSfx.level();
      topupSfx.buy(); topupSfx.vipUp(1); topupSfx.vipUp(VIP_MAX); vi.advanceTimersByTime(1000);
      topupSfx.daily();
    } finally { vi.useRealTimers(); audio.play = real; audio.duckMusic = realDuck; }
    expect(calls).toEqual([
      'ev_claim', 'ev_buy', 'ev_pass', 'ev_pass', 'ev_pass_more', 'ev_claim', 'ev_pass_level', 'ev_topup', 'ev_vip', 'ev_vip',
      'ev_vip_big', 'ev_daily'
    ]);
    // passLevel, topup, vipUp(VIP_MAX).
    expect(ducks.length).toBe(3);
  });
});
