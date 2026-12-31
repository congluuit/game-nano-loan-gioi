// Test runtime Linh Thú: rig Hổ Báo nạp sạch, cast nhả đúng windup, đổi động tác giữa chừng không giật, lò xo
// và dây không nổ.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BLEND, CAST_RECOVER, CAST_STRIKE, CH, CH_N, KINDS, PetMotion } from './motion';
import type { PetAnim } from './motion';
import { validatePetRig } from './rig';
import type { PetRig } from './rig';
import { PetView, registerPetRig } from './PetView';

const rigOf = (id: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../../public/pets/${id}/pet.json`, import.meta.url)), 'utf8')) as PetRig;

/** Bộ sinh số giả cố định cho chớp mắt (test tất định). */
function lcg(seed = 7) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const DT = 1 / 60;

describe('rig Hổ Báo', () => {
  const rig = rigOf('ho_bao');
  it('nạp sạch: xương cha trước, mảnh có khung, điểm bám xương có thật', () => {
    expect(validatePetRig(rig)).toEqual([]);
    expect(rig.kind).toBe('quad');
  });
  it('có đầu đổi mặt (cast, blink), đuôi dây, thân, bốn chân', () => {
    const head = rig.slots.find(s => s.name === 'head')!;
    expect(head.variants?.cast?.frame).toBe('head_cast');
    expect(head.variants?.blink?.frame).toBe('head_blink');
    expect(rig.slots.find(s => s.name === 'tail')?.rope?.segments).toBeGreaterThan(3);
    for (const n of ['body', 'leg_front_near', 'leg_front_far', 'leg_back_near', 'leg_back_far']) expect(rig.slots.some(s => s.name === n)).toBe(true);
  });
  it('chân vẽ sau thân, đầu trên thân', () => {
    const z = (n: string) => rig.slots.find(s => s.name === n)!.z;
    expect(z('leg_front_near')).toBeLessThan(z('body'));
    expect(z('head')).toBeGreaterThan(z('body'));
  });
});

describe('PetMotion cast', () => {
  for (const w of [0.25, 0.6, 1.1]) {
    it(`nhả đúng windup ${w} giây sau khi gọi, rồi tự về idle`, () => {
      const m = new PetMotion(KINDS.quad!, lcg());
      let at = -1, t = 0;
      m.play('cast', { windup: w, onRelease: () => { at = t; } });
      while (t < w + CAST_STRIKE + CAST_RECOVER + 0.2) {
        t += DT;
        m.update(DT);
        if (t < w - 1e-9) expect(at).toBe(-1);
      }
      expect(at).toBeGreaterThanOrEqual(w - 1e-9);
      expect(at).toBeLessThan(w + DT + 1e-9);
      expect(m.anim).toBe('idle');
    });
  }
  it('mặt há miệng quanh lúc nhả', () => {
    const m = new PetMotion(KINDS.quad!, lcg());
    m.play('cast', { windup: 0.5 });
    let t = 0;
    while (t < 0.5) { t += DT; m.update(DT); }
    expect(m.face).toBe('cast');
  });
  it('tốc độ 0,5 thì nhả sau 2 x windup giây thật', () => {
    const m = new PetMotion(KINDS.quad!, lcg());
    let at = -1, t = 0;
    m.play('cast', { windup: 0.4, speed: 0.5, onRelease: () => { at = t; } });
    while (at < 0 && t < 3) { t += DT; m.update(DT); }
    expect(at).toBeGreaterThanOrEqual(0.8 - 1e-9);
    expect(at).toBeLessThan(0.8 + DT + 1e-9);
  });
  it('bị ngắt trước lúc nhả thì không gọi onRelease', () => {
    const m = new PetMotion(KINDS.quad!, lcg());
    let n = 0;
    m.play('cast', { windup: 0.6, onRelease: () => { n++; } });
    for (let i = 0; i < 20; i++) m.update(DT);
    m.play('idle');
    for (let i = 0; i < 120; i++) m.update(DT);
    expect(n).toBe(0);
  });
  it('windup 0 nhả ngay khi gọi', () => {
    const m = new PetMotion(KINDS.quad!, lcg());
    let n = 0;
    m.play('cast', { windup: 0, onRelease: () => { n++; } });
    expect(n).toBe(1);
  });
});

// Kênh vị trí (đơn vị con thú cao 380): sai lệch dưới 0,35 đơn vị là dưới 0,3 px ngay cả ở con to trong Lab.
const POS = new Set<number>([CH.x, CH.y, CH.headX, CH.headY, CH.cloud]);

describe('PetMotion không giật khi đổi động tác', () => {
  const anims: PetAnim[] = ['idle', 'cast', 'win', 'lose', 'happy'];
  for (const kind of Object.keys(KINDS)) {
    it(`${kind}: bước nhảy lúc đổi không lớn hơn bước nhảy tự nhiên của chính động tác`, () => {
      // Bước lớn nhất mỗi kênh khi từng động tác chạy trọn một mình (cast có cú bật ra đòn).
      const nat = new Float32Array(CH_N);
      for (const a of anims) {
        const m = new PetMotion(KINDS[kind]!, lcg());
        m.play(a, { windup: 0.5 });
        for (let i = 0; i < 14; i++) m.update(DT);   // qua lúc hòa trộn đầu (0,2 giây), trước cú bật của cast
        const prev = Float32Array.from(m.pose);
        for (let i = 0; i < 150; i++) {
          m.update(DT);
          for (let c = 0; c < CH_N; c++) nat[c] = Math.max(nat[c]!, Math.abs(m.pose[c]! - prev[c]!));
          prev.set(m.pose);
        }
      }
      // Đổi dồn dập ở thời điểm ngẫu nhiên (tất định). Hòa vào một động tác dao động nhanh (đuôi chim vẫy 4 lần mỗi giây) cộng
      // thêm tốc độ của chính lúc hòa, nên cho dư 50%.
      const r = lcg(3);
      const m = new PetMotion(KINDS[kind]!, lcg());
      const prev = Float32Array.from(m.pose);
      let next = 0.2, t = 0, worst = 0;
      for (let i = 0; i < 60 * 20; i++) {
        t += DT;
        if (t >= next) {
          m.play(anims[(r() * anims.length) | 0]!, { windup: 0.2 + r() * 0.8 });
          next = t + 0.12 + r() * 0.5;
        }
        m.update(DT);
        for (let c = 0; c < CH_N; c++) {
          const d = Math.abs(m.pose[c]! - prev[c]!);
          const q = d / (nat[c]! * 1.5 + (POS.has(c) ? 0.35 : 0.004));
          worst = Math.max(worst, q);
        }
        prev.set(m.pose);
      }
      expect(worst).toBeLessThanOrEqual(1);
    });
  }
  it('hòa trộn trong khoảng 0,15 tới 0,25 giây', () => {
    expect(BLEND).toBeGreaterThanOrEqual(0.15);
    expect(BLEND).toBeLessThanOrEqual(0.25);
  });
});

describe('PetView', () => {
  const rig = rigOf('ho_bao');
  registerPetRig(rig);
  it('dựng từ rig, castPoint ở trước và trên tâm thân, cao đúng height', () => {
    const v = new PetView('ho_bao', 0, { height: 120 });
    v.update(DT);
    const c = v.center(), p = v.castPoint();
    expect(p.x).toBeGreaterThan(c.x);
    expect(p.y).toBeLessThan(c.y);
    expect(c.y).toBeLessThan(0);
    expect(c.y).toBeGreaterThan(-120);
    v.destroy();
  });
  it('phe địch quay trái: castPoint ở bên trái', () => {
    const v = new PetView('ho_bao', 1);
    v.update(DT);
    expect(v.castPoint().x).toBeLessThan(v.center().x);
    v.destroy();
  });
  it('ra đòn đẩy miệng tới trước; lò xo, dây không nổ sau 20 giây đổi dồn dập', () => {
    const v = new PetView('ho_bao', 0);
    for (let i = 0; i < 60; i++) v.update(DT);
    const rest = v.castPoint().x;
    v.play('cast', { windup: 0.4 });
    let peak = -Infinity;
    for (let i = 0; i < 40; i++) { v.update(DT); peak = Math.max(peak, v.castPoint().x); }
    expect(peak).toBeGreaterThan(rest + 2);
    const r = lcg(5);
    const anims: PetAnim[] = ['idle', 'enter', 'cast', 'win', 'lose', 'happy'];
    for (let i = 0; i < 1200; i++) {
      if (i % 17 === 0) v.play(anims[(r() * anims.length) | 0]!, { windup: 0.3 });
      v.update(i % 50 === 0 ? 0.09 : DT);   // khung trồi sụt
      const p = v.castPoint();
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      expect(Math.abs(p.x)).toBeLessThan(400);
    }
    v.destroy();
  });
  it('chưa có art vẫn chạy nhịp cast và onRelease', () => {
    const v = new PetView('khong_co', 0);
    let n = 0;
    v.play('cast', { windup: 0.3, onRelease: () => { n++; } });
    for (let i = 0; i < 30; i++) v.update(DT);
    expect(v.hasArt).toBe(false);
    expect(n).toBe(1);
    v.destroy();
  });
});

describe('động tác riêng từng con', () => {
  const run = (kind: string, anim: PetAnim, secs: number, w = 0.5) => {
    const m = new PetMotion(KINDS[kind]!, lcg());
    m.play(anim, { windup: w });
    const seen: number[][] = [];
    for (let t = 0; t < secs; t += DT) { m.update(DT); seen.push(Array.from(m.pose)); }
    return { m, seen };
  };
  it('chim: nghỉ gập cánh, tung chiêu giang rồi vụt cánh tới trước, vui vỗ cánh liên tục', () => {
    const idle = run('bird', 'idle', 1);
    expect(idle.m.pose[CH.fold]).toBeCloseTo(1, 3);
    const cast = run('bird', 'cast', 1.2);
    expect(Math.min(...cast.seen.map(p => p[CH.fold]!))).toBeLessThan(0.05);
    expect(Math.max(...cast.seen.map(p => p[CH.sweep]!))).toBeGreaterThan(0.9);
    expect(cast.m.pose[CH.fold]).toBeCloseTo(1, 2);   // xong về gập
    const happy = run('bird', 'happy', 1.2).seen.map(p => p[CH.fold]!);
    let flips = 0;
    for (let i = 1; i < happy.length; i++) if ((happy[i]! < 0.5) !== (happy[i - 1]! < 0.5)) flips++;
    expect(flips).toBeGreaterThanOrEqual(6);
  });
  it('cóc: lúc nhả xu đã ở ngọn lưỡi, lưỡi thò hết; thắng thì xu bay lên rồi về miệng', () => {
    const m = new PetMotion(KINDS.toad!, lcg());
    let tip = -1, tongue = -1;
    m.play('cast', { windup: 0.5, onRelease: () => { tip = m.pose[CH.coinTip]!; tongue = m.pose[CH.tongue]!; } });
    for (let t = 0; t < 0.6; t += DT) m.update(DT);
    expect(tip).toBeGreaterThan(0.6);
    expect(tongue).toBeGreaterThan(0.3);
    const win = run('toad', 'win', 1.5).seen;
    expect(Math.min(...win.map(p => p[CH.coinY]!))).toBeLessThan(-100);
    expect(Math.min(...win.map(p => p[CH.tongueAim]!))).toBeLessThan(-1.2);
    expect(Math.abs(win[win.length - 1]![CH.coinY]!)).toBeLessThan(3);
  });
  it('rùa: thua thì rụt cổ', () => {
    expect(run('turtle', 'lose', 1).m.pose[CH.headX]).toBeLessThan(-10);
  });
});

describe('rig 5 con', () => {
  for (const id of ['ho_bao', 'than_dieu', 'coc_vang', 'hao_thien_khuyen', 'kim_quy']) {
    it(`${id}: nạp sạch, đủ chân (chim có móng liền thân)`, () => {
      const r = rigOf(id);
      expect(validatePetRig(r)).toEqual([]);
      const legs = r.slots.filter(s => s.name.startsWith('leg_') || s.name.startsWith('foot_')).length;
      expect(legs).toBe(id === 'than_dieu' ? 0 : 4);
    });
  }
  it('Kim Quy: cổ vẽ trên mai, đuôi là dây', () => {
    const r = rigOf('kim_quy');
    const z = (n: string) => r.slots.find(s => s.name === n)!.z;
    expect(z('head')).toBeGreaterThan(z('shell'));
    // Bản người dùng duyệt (ba29cab1): khúc cổ vẽ trên mai (gốc cổ mờ dần), dưới đầu; vành mai phủ trên đầu cổ.
    expect(z('neck')).toBeGreaterThan(z('shell'));
    expect(z('neck')).toBeLessThan(z('head'));
    expect(z('shell_front')).toBeGreaterThan(z('head'));
    expect(r.slots.find(s => s.name === 'tail')?.rope).toBeTruthy();
  });
  it('Cóc: xu có khung ngậm, castPoint là xu và bay theo lưỡi', () => {
    const r = rigOf('coc_vang');
    registerPetRig(r);
    // Xu kẹp giữa đầu (khoang miệng) và lớp môi tách từ chính đầu đó; lớp môi đổi theo mặt như đầu.
    const z = (n: string) => r.slots.find(s => s.name === n)!.z;
    expect(z('head')).toBeLessThan(z('coin'));
    expect(z('coin')).toBeLessThan(z('head_lips'));
    expect(r.slots.find(s => s.name === 'head_lips')?.variants?.cast?.frame).toBe('head_cast_lips');
    const v = new PetView('coc_vang', 0);
    for (let i = 0; i < 30; i++) v.update(DT);
    const rest = v.castPoint().x;
    let atRelease = 0;
    v.play('cast', { windup: 0.5, onRelease: () => { atRelease = v.castPoint().x; } });
    for (let i = 0; i < 40; i++) v.update(DT);
    expect(atRelease).toBeGreaterThan(rest + 20);
    v.destroy();
  });
  it('Thần Điêu: cánh có drive gập và vụt', () => {
    const r = rigOf('than_dieu');
    for (const n of ['wing_near', 'wing_far']) {
      const b = r.bones.find(x => x.name === n)!;
      expect(b.drive?.fold).toBeLessThan(-90);
      expect(b.drive?.sweep).toBeGreaterThan(45);
    }
  });
});
