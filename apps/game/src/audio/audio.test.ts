// Soát bộ âm: mọi âm sinh ra sạch (không NaN, không quá đỉnh, không câm), bảng ánh xạ đủ và trỏ đúng âm có thật,
// BattleSfx chạy qua trận sim thật và sự kiện mới mà không lỗi.
import { describe, expect, it, vi } from 'vitest';
import { Battle, TICK } from '@nxt/sim';
import type { SimEvent } from '@nxt/sim';
import { content, DEFAULT_LINEUP, stageDef } from '@nxt/data';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import type { SoundId } from './sounds';
import { BattleSfx, FAMILIES, HIT_FAMILY, SHOT_SOUND } from './battleSfx';
import type { AudioEngine } from './engine';
import { enhanceStep, forgeSound } from './equip';
import { buyPlan, sweepPlan, SWEEP_MAX_TICKS } from './shop';
import type { SfxStep } from './shop';
import { eliteSweepPlan, starPlan } from './elite';
import { floorRate, puzzleOutcome, towerFloorPlan } from './tower';
import { BOSS_HORN2_AT, GATE_HIT_GAP, GATE_WAVES, GateHitLimiter, gateSfx, hornPlan } from './gate';
import { APPEAR_VOICE_AT, appearPlan, BOSS_VOICE, bossSfx, countdownPlan, milestonePlan, phasePlan, RAGE_VOICE_AT, SLAM_GAP, SlamLimiter } from './boss';
import type { BossStep } from './boss';
import { arenaSfx, pointsPlan, RANK_COUNT, RANK_GONG_FROM, RANK_ROLL_FROM, RANK_ROLL_LEN, rankDuck, rankHitAt, rankPlan, VERSUS_STAMP_AT } from './arena';
import { audio } from './engine';
import { SR } from './dsp';

/** Bộ máy giả: ghi lại âm được gọi phát. */
function fakeEngine() {
  const calls: string[] = [];
  const e = {
    play: (id: string) => { calls.push(id); return true; },
    setMusicIntensity() {}, music() {}, setTime() {}, duckMusic() {}, stopAll() {}
  };
  return { engine: e as unknown as AudioEngine, calls };
}

describe('bộ âm', () => {
  it('mọi âm sinh ra sạch', () => {
    for (const id of SOUND_IDS) {
      const { data } = generate(id);
      expect(data.length, id).toBeGreaterThan(0);
      for (const buf of data) {
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const x = buf[i]!;
          if (!Number.isFinite(x)) throw new Error(`${id}: mẫu không hữu hạn tại ${i}`);
          peak = Math.max(peak, Math.abs(x));
        }
        expect(peak, id).toBeLessThan(1);
        expect(peak, id).toBeGreaterThan(0.05);
      }
    }
  }, 60_000); // sinh đủ bộ âm chừng 10 giây khi máy bận

  it('họ âm, kiểu trúng đòn và loại đạn trỏ tới âm có thật', () => {
    const has = (id: string) => id in SOUNDS;
    for (const f of Object.values(FAMILIES)) for (const id of Object.values(f)) expect(has(id), id).toBe(true);
    for (const [t, fam] of Object.entries(HIT_FAMILY)) expect(FAMILIES[fam], t).toBeDefined();
    for (const [k, s] of Object.entries(SHOT_SOUND)) expect(has(s.id), k).toBe(true);
    // Mỗi kiểu trúng đòn mới có âm trúng riêng, không trùng nhau.
    const hits = (['fire', 'ice', 'shock', 'poison', 'water', 'wind', 'holy', 'dark'] as const).map(t => FAMILIES[HIT_FAMILY[t]].hit);
    expect(new Set(hits).size).toBe(hits.length);
  });
});

describe('tiếng màn Kho', () => {
  it('cường hóa lên cao độ theo cấp, rèn phẩm cao kêu khác phẩm thấp', () => {
    const steps = Array.from({ length: 15 }, (_, i) => enhanceStep(i + 1));
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]!);
    expect(steps[0]).toBe(0);
    expect(steps[14]).toBeGreaterThanOrEqual(12);
    expect(enhanceStep(99)).toBe(steps[14]);
    const ids = ['common', 'uncommon', 'rare', 'epic', 'legendary'].map(r => forgeSound(r));
    for (const s of ids) expect(s.id in SOUNDS, s.id).toBe(true);
    expect(ids[0]!.id).not.toBe(ids[3]!.id);
    expect(ids[3]!.id).not.toBe(ids[4]!.id);
    expect(forgeSound('khong_co').id).toBe('eq_forge');
  });
});

/** Trần giọng trên máy yếu (MAX_VOICES khi MOBILE trong engine.ts); test chạy trên node nên ghi số ở đây. */
const MOBILE_VOICES = 16;

/** Số bản kêu cùng lúc lớn nhất của một chuỗi (theo độ dài buffer thật chia tốc độ phát), tổng và theo từng id. */
function overlap(plan: SfxStep[]) {
  const spans = plan.map(s => ({ id: s.id, t0: s.at, t1: s.at + generate(s.id).data[0]!.length / SR / s.rate }));
  let peak = 0;
  const perId: Record<string, number> = {};
  for (const a of spans) {
    const live = spans.filter(b => b.t0 <= a.t0 && b.t1 > a.t0);
    peak = Math.max(peak, live.length);
    perId[a.id] = Math.max(perId[a.id] ?? 0, live.filter(b => b.id === a.id).length);
  }
  return { peak, perId };
}

describe('tiếng màn Cửa hàng và Phó bản', () => {
  it('mua: nhiều lượt dày hơn, bậc hiếm cao thì có lớp lấp lánh và sáng hơn', () => {
    expect(buyPlan(1, 1).map(s => s.id)).toEqual(['shop_buy']);
    expect(buyPlan(5, 1).map(s => s.id)).toEqual(['shop_buy_many']);
    expect(buyPlan(10, 1)[0]!.rate).toBeLessThan(1);
    expect(buyPlan(1, 3).map(s => s.id)).toEqual(['shop_buy', 'shop_shine']);
    expect(buyPlan(1, 4)[1]!.rate).toBeGreaterThan(buyPlan(1, 3)[1]!.rate);
    expect(buyPlan(1, 5)[1]!.id).toBe('shop_shine_gold');
    expect(buyPlan(0, Number.NaN).map(s => s.id)).toEqual(['shop_buy']);
    for (const c of [1, 5, 10]) for (const r of [1, 2, 3, 4, 5]) for (const s of buyPlan(c, r)) expect(s.id in SOUNDS, s.id).toBe(true);
  });

  it('càn quét 10 lượt: mỗi lượt một nhịp đi lên, không bị gộp, không vượt trần giọng', () => {
    const plan = sweepPlan(10);
    const ticks = plan.filter(s => s.id === 'dg_sweep');
    expect(ticks.length).toBe(10);
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]!.rate).toBeGreaterThan(ticks[i - 1]!.rate);
      // Cách nhau hơn khoảng chống dồn, nếu không engine gộp mất nhịp.
      expect(ticks[i]!.at - ticks[i - 1]!.at).toBeGreaterThan(SOUNDS.dg_sweep.cool);
    }
    expect(plan[plan.length - 1]!.id).toBe('dg_sweep_end');
    const { peak, perId } = overlap(plan);
    // Không nhịp nào phải cắt nhịp trước (giới hạn riêng của âm), và cả chuỗi chiếm ít hơn một phần tư trần giọng máy yếu.
    for (const [id, n] of Object.entries(perId)) expect(n, id).toBeLessThanOrEqual(SOUNDS[id as SoundId].max);
    expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
    // Càn quét nhiều hơn vẫn chỉ chừng ấy nhịp.
    expect(sweepPlan(99).length).toBe(SWEEP_MAX_TICKS + 1);
    expect(sweepPlan(1).map(s => s.id)).toEqual(['dg_sweep', 'dg_sweep_end']);
  });
});

describe('tiếng Tinh Anh', () => {
  it('sao đạt cao dần theo thứ tự, sao thứ ba có lấp lánh, sao không đạt là tiếng tắt', () => {
    const lit = [1, 2, 3].map(n => starPlan(n, true));
    for (const p of lit) expect(p[0]!.id).toBe('el_star');
    expect(lit[1]![0]!.rate).toBeGreaterThan(lit[0]![0]!.rate);
    expect(lit[2]![0]!.rate).toBeGreaterThan(lit[1]![0]!.rate);
    expect(lit[0]!.length).toBe(1);
    expect(lit[2]!.map(s => s.id)).toEqual(['el_star', 'el_star_full']);
    for (const n of [1, 2, 3]) expect(starPlan(n, false).map(s => s.id)).toEqual(['el_star_off']);
    // Tham số hỏng thì như sao thứ nhất, quá 3 thì như sao thứ ba.
    expect(starPlan(Number.NaN)).toEqual(starPlan(1));
    expect(starPlan(9)).toEqual(starPlan(3));
    // Ba sao gọi cách nhau (màn kết quả) không vượt giới hạn riêng của âm.
    const all = [1, 2, 3].flatMap(n => starPlan(n).map(s => ({ ...s, at: s.at + (n - 1) * 0.25 })));
    const { perId, peak } = overlap(all);
    for (const [id, k] of Object.entries(perId)) expect(k, id).toBeLessThanOrEqual(SOUNDS[id as SoundId].max);
    expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
  });

  it('càn quét Tinh Anh: nhịp như phó bản thường, tiếng riêng, không vượt trần giọng', () => {
    const plan = eliteSweepPlan(9);
    const ticks = plan.filter(s => s.id === 'el_sweep');
    expect(ticks.length).toBe(9);
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]!.rate).toBeGreaterThan(ticks[i - 1]!.rate);
      expect(ticks[i]!.at - ticks[i - 1]!.at).toBeGreaterThan(SOUNDS.el_sweep.cool);
    }
    expect(plan[plan.length - 1]!.id).toBe('el_sweep_end');
    const { peak, perId } = overlap(plan);
    for (const [id, n] of Object.entries(perId)) expect(n, id).toBeLessThanOrEqual(SOUNDS[id as SoundId].max);
    expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
    expect(eliteSweepPlan(99).length).toBe(SWEEP_MAX_TICKS + 1);
    // Cả lô không dài hơn một giây.
    expect(eliteSweepPlan(99).at(-1)!.at).toBeLessThan(1);
  });
});

describe('tiếng Tháp và Câu đố', () => {
  it('lên tầng cao dần trong mỗi mười tầng, tầng mốc có rương rơi rồi mở', () => {
    for (let f = 2; f <= 9; f++) expect(floorRate(f)).toBeGreaterThan(floorRate(f - 1));
    expect(floorRate(11)).toBe(floorRate(1));
    expect(floorRate(0)).toBe(1);
    expect(towerFloorPlan(7, false).map(s => s.id)).toEqual(['tw_floor']);
    const big = towerFloorPlan(10, true);
    expect(big.map(s => s.id)).toEqual(['tw_chest_land', 'tw_chest_open']);
    // Cú nện của tw_chest_land nằm 0,3 giây sau đầu âm: trùng lúc rương chạm đất của TowerFx (0,5 giây).
    expect(big[0]!.at + 0.3).toBeCloseTo(0.5, 2);
    expect(big[1]!.at).toBeGreaterThan(0.8);
    expect(big[1]!.at).toBeLessThan(1);
    expect(towerFloorPlan(10, true, true).map(s => s.id)).toEqual(['tw_chest_open']);
  });

  it('câu đố: giải được, thử thêm mà chưa giải, hay chưa có gì mới', () => {
    const a = { id: 'p01', attempts: 0, solved: false };
    expect(puzzleOutcome(null, a)).toBeNull();
    expect(puzzleOutcome(a, a)).toBeNull();
    expect(puzzleOutcome(a, { ...a, attempts: 1, solved: true })).toBe('solved');
    expect(puzzleOutcome(a, { ...a, attempts: 1 })).toBe('fail');
    expect(puzzleOutcome(a, { id: 'p02', attempts: 1, solved: false })).toBeNull();
    // Đã giải từ trước, thử lại thì không đóng dấu lần nữa, cũng không kêu chưa giải.
    const done = { id: 'p01', attempts: 2, solved: true };
    expect(puzzleOutcome(done, { ...done, attempts: 3 })).toBeNull();
  });
});

describe('tiếng Giữ Cổng', () => {
  it('còi sóng: sóng thường căng dần, sóng boss khác hẳn, sóng cuối thêm chiêng', () => {
    const ids = (p: SfxStep[]) => p.map(s => s.id);
    for (let w = 1; w <= 9; w++) expect(ids(hornPlan(w))).toEqual(['gt_horn']);
    for (let w = 2; w <= 9; w++) expect(hornPlan(w)[0]!.rate).toBeGreaterThanOrEqual(hornPlan(w - 1)[0]!.rate);
    expect(hornPlan(9)[0]!.rate).toBeGreaterThan(hornPlan(1)[0]!.rate);
    expect(ids(hornPlan(5, true))).toEqual(['gt_horn_boss']);
    const last = hornPlan(GATE_WAVES, true);
    expect(ids(last)).toEqual(['gt_horn_boss', 'gt_gong']);
    // Chiêng đánh trùng tiếng tù và thứ hai (đã tính tốc độ phát của bản trầm).
    expect(last[1]!.at * last[0]!.rate).toBeCloseTo(BOSS_HORN2_AT, 5);
    expect(hornPlan(Number.NaN)).toEqual(hornPlan(1));
    const { peak, perId } = overlap(last);
    for (const [id, n] of Object.entries(perId)) expect(n, id).toBeLessThanOrEqual(SOUNDS[id as SoundId].max);
    expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
  });

  it('đủ id, mọi hàm trỏ tới âm nhóm gate có thật', () => {
    const want = ['gt_horn', 'gt_horn_boss', 'gt_gong', 'gt_hit', 'gt_crack', 'gt_broken', 'gt_clear', 'gt_enter', 'gt_pick', 'gt_record'];
    for (const id of want) {
      expect(id in SOUNDS, id).toBe(true);
      expect(SOUNDS[id as SoundId].group, id).toBe('gate');
    }
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'gate').sort()).toEqual([...want].sort());
    for (const w of [1, 5, 10]) for (const b of [false, true]) for (const s of hornPlan(w, b)) expect(want).toContain(s.id);
    // Gọi thật qua engine giả: đúng âm, đúng thứ tự.
    const calls: string[] = [];
    const real = audio.play.bind(audio), duck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = () => {};
    try {
      gateSfx.enter(); gateSfx.horn(1); gateSfx.gateHit(0.8); gateSfx.crack(1); gateSfx.waveClear();
      gateSfx.pick(2); gateSfx.record(); gateSfx.gateBroken();
    } finally { audio.play = real; audio.duckMusic = duck; }
    expect(calls).toEqual(['gt_enter', 'gt_horn', 'gt_hit', 'gt_crack', 'gt_clear', 'gt_pick', 'gt_record', 'gt_broken']);
  });

  it('Cổng trúng đòn: 18 quái đánh dồn không bị gộp, không vượt trần giọng, cao độ đổi luân phiên, càng dồn càng nhỏ', () => {
    const lim = new GateHitLimiter();
    // 18 quái, mỗi con một đòn mỗi 0,9 giây lệch pha nhau, trong 6 giây: khoảng 20 đòn mỗi giây.
    const calls: number[] = [];
    for (let u = 0; u < 18; u++) for (let t = (u * 0.9) / 18; t < 6; t += 0.9) calls.push(t);
    calls.sort((a, b) => a - b);
    const plan: SfxStep[] = [];
    const gains: number[] = [];
    for (const t of calls) {
      const h = lim.next(t, 0.8);
      if (h) { plan.push({ id: 'gt_hit', rate: h.rate, at: t }); gains.push(h.gain); }
    }
    // Có tiếng đều (ít nhất 4 tiếng mỗi giây) nhưng không quá 1 / GATE_HIT_GAP.
    expect(plan.length).toBeGreaterThanOrEqual(6 * 4);
    expect(plan.length).toBeLessThanOrEqual(Math.ceil(6 / GATE_HIT_GAP) + 1);
    // Tiếng đã cho qua cách nhau hơn khoảng chống dồn của engine, nên engine không gộp mất.
    for (let i = 1; i < plan.length; i++) expect(plan[i]!.at - plan[i - 1]!.at).toBeGreaterThan(SOUNDS.gt_hit.cool);
    // Hai tiếng liền nhau không cùng cao độ.
    for (let i = 1; i < plan.length; i++) expect(plan[i]!.rate).not.toBe(plan[i - 1]!.rate);
    const { peak, perId } = overlap(plan);
    expect(perId.gt_hit!).toBeLessThanOrEqual(SOUNDS.gt_hit.max);
    expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 8);
    // Đòn dồn thì nhỏ hơn đòn đầu, nhưng không nhỏ hơn 0,45.
    expect(gains.at(-1)!).toBeLessThan(gains[0]!);
    expect(Math.min(...gains)).toBeGreaterThanOrEqual(0.45);
    // Cổng sắp vỡ thì trầm hơn.
    const a = new GateHitLimiter(), b = new GateHitLimiter();
    expect(a.next(0, 0.2)!.rate).toBeLessThan(b.next(0, 0.9)!.rate);
  });
});

describe('tiếng Săn Boss', () => {
  const ids = (p: SfxStep[]) => p.map(s => s.id);

  it('boss xuất hiện: trống dồn rồi tiếng riêng của từng boss đúng lúc nện, boss lạ vẫn có tiếng', () => {
    const want = ['yeu_quai_giat_lag', 'thang_dem_nguoi', 'dai_bang_tinh', 'chan_tinh', 'ho_canh_duong_cuong', 'xe_keo_nguoc', 'chot_rut', 'ban_cap_nhat_2', 'nien_thu', 'ong_gia_tuyet_nhai'];
    expect(Object.keys(BOSS_VOICE).sort()).toEqual([...want].sort());
    const voices = new Set<string>();
    for (const id of want) {
      const p = appearPlan(id);
      expect(p[0]!.id, id).toBe('bs_appear');
      // Tiếng riêng vào đúng lúc nện trong bs_appear (đã tính tốc độ phát của trống).
      expect(p[1]!.at * p[0]!.rate, id).toBeCloseTo(APPEAR_VOICE_AT, 5);
      const v = BOSS_VOICE[id]!;
      expect(v.variant, id).toBeLessThan(generate(v.id).data.length);
      voices.add(`${v.id}:${v.variant}:${v.rate}:${v.drum}`);
      const { peak, perId } = overlap(p);
      for (const [sid, n] of Object.entries(perId)) expect(n, sid).toBeLessThanOrEqual(SOUNDS[sid as SoundId].max);
      expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
    }
    // Mười boss nghe khác nhau.
    expect(voices.size).toBe(want.length);
    expect(ids(appearPlan('boss_la'))).toEqual(['bs_appear', 'bs_roar']);
    expect(ids(appearPlan())).toEqual(['bs_appear', 'bs_roar']);
  });

  it('đổi pha nặng dần, pha cuối nổi điên có tiếng riêng của boss to hơn', () => {
    expect(ids(phasePlan(2, false))).toEqual(['bs_phase']);
    expect(phasePlan(3, false)[0]!.rate).toBeLessThan(phasePlan(2, false)[0]!.rate);
    expect(phasePlan(9, false)[0]!.rate).toBeGreaterThan(0.75);
    expect(phasePlan(Number.NaN, false)).toEqual(phasePlan(2, false));
    const rage = phasePlan(3, true, 'dai_bang_tinh');
    expect(ids(rage)).toEqual(['bs_rage', 'bs_cry']);
    expect(rage[1]!.at).toBeCloseTo(RAGE_VOICE_AT, 5);
    expect(rage[1]!.rate).toBeLessThan(BOSS_VOICE.dai_bang_tinh!.rate);
    expect((rage[1] as BossStep).gain!).toBeGreaterThan(1);
    expect(ids(phasePlan(3, true))).toEqual(['bs_rage', 'bs_roar']);
    const { peak } = overlap(rage);
    expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
  });

  it('vượt mốc cao dần theo mốc, mốc thừa giữ cao nhất', () => {
    const r = [0, 1, 2, 3, 4, 5].map(i => milestonePlan(i)[0]!.rate);
    for (let i = 1; i < r.length; i++) expect(r[i]!).toBeGreaterThan(r[i - 1]!);
    expect(milestonePlan(9)).toEqual(milestonePlan(5));
    expect(milestonePlan(-1)).toEqual(milestonePlan(0));
    expect(ids(milestonePlan(2))).toEqual(['bs_milestone']);
  });

  it('mõ đếm 10 giây cuối gấp dần, cao dần, vừa một giây trận ở x3, ngoài khoảng thì im', () => {
    const n = (s: number) => countdownPlan(s).length;
    for (let s = 10; s > 1; s--) {
      expect(n(s - 1)).toBeGreaterThanOrEqual(n(s));
      expect(countdownPlan(s - 1)[0]!.rate).toBeGreaterThan(countdownPlan(s)[0]!.rate);
    }
    expect(n(10)).toBe(1);
    expect(n(1)).toBe(3);
    for (const s of [0, 11, -3, Number.NaN, Number.POSITIVE_INFINITY]) expect(countdownPlan(s)).toEqual([]);
    // Ở x3 mỗi giây trận là 0,33 giây thật: các tiếng của một giây phải gõ xong trước giây sau, cách nhau hơn khoảng chống dồn.
    for (let s = 1; s <= 10; s++) {
      const p = countdownPlan(s);
      expect(p.at(-1)!.at).toBeLessThan(1 / 3);
      for (let i = 1; i < p.length; i++) expect(p[i]!.at - p[i - 1]!.at).toBeGreaterThan(SOUNDS.bs_tick.cool);
    }
    // Mười giây cuối ở x3 nối liền: không vượt số bản của mõ.
    const all: SfxStep[] = [];
    for (let s = 10; s >= 1; s--) for (const st of countdownPlan(s)) all.push({ ...st, at: st.at + (10 - s) / 3 });
    expect(overlap(all).perId.bs_tick!).toBeLessThanOrEqual(SOUNDS.bs_tick.max);
  });

  it('đòn lớn: tuyệt kỹ trúng cả đội chỉ một tiếng, đòn liền đổi cao độ, dồn thì nhỏ dần', () => {
    const lim = new SlamLimiter();
    // 8 tuyệt kỹ, mỗi lần trúng 5 tướng cách 0,04 giây, các lần cách 0,7 giây.
    const plan: SfxStep[] = [];
    const gains: number[] = [];
    for (let k = 0; k < 8; k++) for (let u = 0; u < 5; u++) {
      const t = k * 0.7 + u * 0.04;
      const s = lim.next(t);
      if (s) { plan.push({ id: 'bs_slam', rate: s.rate, at: t }); gains.push(s.gain); }
    }
    expect(plan.length).toBe(8);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i]!.at - plan[i - 1]!.at).toBeGreaterThanOrEqual(SLAM_GAP);
      expect(plan[i]!.at - plan[i - 1]!.at).toBeGreaterThan(SOUNDS.bs_slam.cool);
      expect(plan[i]!.rate).not.toBe(plan[i - 1]!.rate);
    }
    expect(gains[0]).toBe(1);
    expect(gains.at(-1)!).toBeLessThan(gains[0]!);
    expect(Math.min(...gains)).toBeGreaterThanOrEqual(0.6);
    expect(overlap(plan).perId.bs_slam!).toBeLessThanOrEqual(SOUNDS.bs_slam.max);
    // Nghỉ lâu thì to lại.
    expect(lim.next(60)!.gain).toBeGreaterThan(gains.at(-1)!);
    lim.reset();
    expect(lim.next(60.1)!.gain).toBe(1);
  });

  it('đủ id, mọi hàm trỏ tới âm nhóm boss có thật, gục và hết giờ dừng mõ', () => {
    const want = ['bs_enter', 'bs_appear', 'bs_roar', 'bs_cry', 'bs_creak', 'bs_count', 'bs_phase', 'bs_rage', 'bs_slam', 'bs_milestone', 'bs_tick', 'bs_timeup', 'bs_kill', 'bs_record'];
    for (const id of want) {
      expect(id in SOUNDS, id).toBe(true);
      expect(SOUNDS[id as SoundId].group, id).toBe('boss');
    }
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'boss').sort()).toEqual([...want].sort());
    const calls: string[] = [];
    const real = audio.play.bind(audio), duck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = () => {};
    vi.useFakeTimers();
    try {
      bossSfx.enter(); bossSfx.appear('chan_tinh'); vi.advanceTimersByTime(2000);
      bossSfx.phase(2, false); bossSfx.slam(); bossSfx.slam(); bossSfx.milestone(0);
      bossSfx.phase(3, true); vi.advanceTimersByTime(1000);
      bossSfx.countdown(10); bossSfx.countdown(2); bossSfx.kill(); vi.advanceTimersByTime(1000);
      bossSfx.timeUp(); bossSfx.record();
    } finally { vi.useRealTimers(); audio.play = real; audio.duckMusic = duck; }
    expect(calls).toEqual(['bs_enter', 'bs_appear', 'bs_roar', 'bs_phase', 'bs_slam', 'bs_milestone', 'bs_rage', 'bs_roar', 'bs_tick', 'bs_tick', 'bs_kill', 'bs_timeup', 'bs_record']);
  });
});

describe('tiếng Đấu trường', () => {
  const ids = (p: SfxStep[]) => p.map(s => s.id);
  const len = (id: SoundId) => generate(id).data[0]!.length / SR;

  it('điểm cộng đi lên, trừ hay 0 đi xuống, độ lớn theo delta', () => {
    for (const d of [1, 30, 40, 55, 200]) expect(pointsPlan(d)[0]!.id, String(d)).toBe('ar_pt_up');
    for (const d of [0, -10, -15, -20, -500, Number.NaN]) expect(pointsPlan(d)[0]!.id, String(d)).toBe('ar_pt_down');
    // Cộng: cao và to không giảm theo delta, cộng lớn có thêm lớp chiêng nhỏ.
    const up = [10, 30, 40, 55, 80].map(d => pointsPlan(d)[0]!);
    for (let i = 1; i < up.length; i++) {
      expect(up[i]!.rate).toBeGreaterThanOrEqual(up[i - 1]!.rate);
      expect(up[i]!.gain!).toBeGreaterThanOrEqual(up[i - 1]!.gain!);
    }
    expect(pointsPlan(55)[0]!.rate).toBeGreaterThan(pointsPlan(30)[0]!.rate);
    expect(ids(pointsPlan(55))).toEqual(['ar_pt_up', 'ar_pt_big']);
    expect(ids(pointsPlan(30))).toEqual(['ar_pt_up']);
    // Trừ: càng trừ nhiều càng trầm và to hơn (có sàn), 0 điểm nhỏ nhất, không bao giờ cao hơn gốc.
    const down = [0, -10, -15, -20, -40].map(d => pointsPlan(d)[0]!);
    for (let i = 1; i < down.length; i++) {
      expect(down[i]!.rate).toBeLessThanOrEqual(down[i - 1]!.rate);
      expect(down[i]!.gain!).toBeGreaterThanOrEqual(down[i - 1]!.gain!);
    }
    expect(down[0]!.rate).toBe(1);
    expect(down[3]!.rate).toBeLessThan(down[1]!.rate);
    expect(pointsPlan(-1000)[0]!.rate).toBeGreaterThan(0.8);
    expect(pointsPlan(Number.NaN)).toEqual(pointsPlan(0));
    for (const d of [55, -20]) expect(overlap(pointsPlan(d)).peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
  });

  it('lên hạng cao và hoành tráng dần theo chỉ số hạng, kẹp hai đầu', () => {
    const main = (i: number) => rankPlan(i).find(s => s.id === 'ar_rank')!;
    for (let i = 1; i < RANK_COUNT; i++) {
      expect(main(i).rate, String(i)).toBeGreaterThan(main(i - 1).rate);
      expect(main(i).gain!, String(i)).toBeGreaterThanOrEqual(main(i - 1).gain!);
      expect(rankPlan(i).length, String(i)).toBeGreaterThanOrEqual(rankPlan(i - 1).length);
      expect(rankDuck(i)[0]).toBeLessThan(rankDuck(i - 1)[0]);
    }
    expect(ids(rankPlan(1))).toEqual(['ar_rank']);
    expect(ids(rankPlan(RANK_ROLL_FROM))).toEqual(['ar_rank_roll', 'ar_rank']);
    expect(ids(rankPlan(RANK_GONG_FROM))).toEqual(['ar_rank_roll', 'ar_rank', 'ar_rank_gong']);
    expect(ids(rankPlan(RANK_COUNT - 1))).toEqual(['ar_rank_roll', 'ar_rank', 'ar_rank_gong', 'ar_pt_big']);
    expect(rankPlan(99)).toEqual(rankPlan(RANK_COUNT - 1));
    expect(rankPlan(-2)).toEqual(rankPlan(0));
    expect(rankPlan(Number.NaN)).toEqual(rankPlan(0));
    // Tiếng nện chính vào đúng lúc trống dồn hết, chiêng đánh cùng lúc nện; rankHitAt khớp chuỗi.
    for (let i = 0; i < RANK_COUNT; i++) {
      const p = rankPlan(i);
      expect(main(i).at, String(i)).toBe(rankHitAt(i));
      for (const s of p.filter(s => s.id === 'ar_rank_gong')) expect(s.at).toBe(main(i).at);
      const { peak, perId } = overlap(p);
      for (const [sid, n] of Object.entries(perId)) expect(n, sid).toBeLessThanOrEqual(SOUNDS[sid as SoundId].max);
      expect(peak).toBeLessThanOrEqual(MOBILE_VOICES / 4);
    }
    expect(rankHitAt(RANK_ROLL_FROM)).toBe(RANK_ROLL_LEN);
    expect(len('ar_rank_roll')).toBeGreaterThan(RANK_ROLL_LEN);
  });

  it('màn VS chừng 1,5 giây, dấu VS đóng trong khoảng màn chiếu; các âm ngắn đủ để không lấn trận', () => {
    expect(VERSUS_STAMP_AT).toBeGreaterThan(0.5);
    expect(VERSUS_STAMP_AT).toBeLessThan(1.4);
    expect(len('ar_versus')).toBeLessThan(3); // thân 1,5 giây cộng đuôi vang
    expect(len('ar_refresh')).toBeLessThan(1);
    expect(len('ar_enter')).toBeLessThan(2);
  });

  it('đủ id, mọi hàm trỏ tới âm nhóm arena có thật', () => {
    const want = ['ar_enter', 'ar_versus', 'ar_refresh', 'ar_pt_up', 'ar_pt_big', 'ar_pt_down', 'ar_rank_roll', 'ar_rank', 'ar_rank_gong', 'ar_season'];
    for (const id of want) {
      expect(id in SOUNDS, id).toBe(true);
      expect(SOUNDS[id as SoundId].group, id).toBe('arena');
    }
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'arena').sort()).toEqual([...want].sort());
    const calls: string[] = [];
    const ducks: number[] = [];
    const real = audio.play.bind(audio), duck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = (db: number) => { ducks.push(db); };
    vi.useFakeTimers();
    try {
      arenaSfx.enter(); arenaSfx.versus(); arenaSfx.refresh();
      arenaSfx.points(55); arenaSfx.points(-15); arenaSfx.points(0); vi.advanceTimersByTime(500);
      arenaSfx.rankUp(1); arenaSfx.rankUp(5); vi.advanceTimersByTime(2000);
      arenaSfx.season();
    } finally { vi.useRealTimers(); audio.play = real; audio.duckMusic = duck; }
    expect(calls).toEqual(['ar_enter', 'ar_versus', 'ar_refresh', 'ar_pt_up', 'ar_pt_down', 'ar_pt_down', 'ar_pt_big',
      'ar_rank', 'ar_rank_roll', 'ar_rank', 'ar_rank_gong', 'ar_pt_big', 'ar_season']);
    expect(ducks.length).toBe(4);
  });
});

describe('BattleSfx', () => {
  it('trận defense: sự kiện wave im (còi sóng do gateSfx.horn), trận thường vẫn kêu', () => {
    const run = (mode?: string) => {
      const { engine, calls } = fakeEngine();
      const sfx = new BattleSfx(content, { units: [], mode }, engine);
      sfx.event({ t: 'wave', time: 0, index: 1, total: 10 });
      return calls;
    };
    expect(run('defense')).not.toContain('wave_start');
    expect(run()).toContain('wave_start');
  });

  it('trận boss: sự kiện phase im (tiếng pha do bossSfx.phase), trận thường vẫn kêu', () => {
    const run = (mode?: string) => {
      const { engine, calls } = fakeEngine();
      const sfx = new BattleSfx(content, { units: [], mode }, engine);
      sfx.event({ t: 'phase', time: 0, unit: 'b0', phase: 2 });
      return calls;
    };
    expect(run('boss')).not.toContain('boss_phase');
    expect(run()).toContain('boss_phase');
  });

  it('chạy trận sim thật với hooks loại đạn và kiểu trúng', () => {
    const { engine, calls } = fakeEngine();
    const battle = new Battle({ seed: 11, left: { units: DEFAULT_LINEUP }, right: stageDef(8).team }, content);
    const sfx = new BattleSfx(content, battle, engine, { projectile: () => 'arrow', hitType: () => 'ice' });
    let n = 0, shoots = 0;
    while (!battle.done && n++ < 20000) {
      for (const e of battle.step()) { if (e.t === 'shoot') shoots++; sfx.event(e); }
      sfx.update(TICK, 1);
    }
    expect(calls).toContain('hit_ice');
    expect(calls).toContain('finisher');
    expect(shoots).toBeGreaterThan(0);
    expect(calls).toContain('shot_bow');
  });

  it('sự kiện ra âm', () => {
    const { engine, calls } = fakeEngine();
    const battle = new Battle({ seed: 3, left: { units: DEFAULT_LINEUP }, right: stageDef(5).team }, content);
    const sfx = new BattleSfx(content, battle, engine);
    const a = battle.units[0]!.uid, b = battle.units[battle.units.length - 1]!.uid;
    const evs: SimEvent[] = [
      { t: 'status', time: 0, unit: b, status: 'charm', until: 3 },
      { t: 'status', time: 2, unit: b, status: 'taunt', until: 1 },
      { t: 'phase', time: 0, unit: b, phase: 2 },
      { t: 'wave', time: 0, index: 1, total: 3 },
      { t: 'despawn', time: 0, unit: a, reason: 'expire' },
      { t: 'impact', time: 0, actor: a, skill: 'dot_burn', ult: false, hits: [{ target: b, kind: 'damage', amount: 5, crit: false, counter: false, hp: 9, rage: 0, died: false, revived: false, dot: 'burn' }] },
      { t: 'impact', time: 0, actor: a, skill: battle.units[0]!.uid, ult: false, hits: [{ target: b, kind: 'dispel', removed: ['burn'] }, { target: a, kind: 'shield', amount: 9, shield: 9 }] },
      { t: 'pulse', time: 0, source: 'gate', hits: [{ target: b, kind: 'heal', amount: 5, hp: 9 }] }
    ];
    for (const e of evs) sfx.event(e);
    const want: SoundId[] = ['st_charm', 'boss_phase', 'wave_start', 'spawn', 'dot', 'st_dispel', 'shield', 'heal'];
    for (const id of want) expect(calls, id).toContain(id);
    // Trạng thái bị xóa trước hạn (until <= time) thì im.
    expect(calls).not.toContain('st_taunt');
  });
});
