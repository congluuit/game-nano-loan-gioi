// Nhát phụ và dáng kết cho tuyệt kỹ của tướng SR. Tuyệt kỹ SR viết tay thường là một nhát rồi thu tay;
// ở đây phần tới mốc chạm giữ nguyên bản viết tay, đuôi thay bằng một hoặc hai nhịp dựng sẵn chọn theo vũ khí và tính cách,
// thành chuỗi (chain) như SSR. Góc theo quy ước đầu anims.ts; thời gian của nhịp tính từ lúc nhịp bắt đầu.
import type { AnimDef, BoneName, Key } from '../types';
import { k } from '../animKit';

type Chan = 'x' | 'y' | 'rot' | 'aim' | 'spin' | 'slide' | 'sx' | 'sy' | 'knee';
type Pose = Partial<Record<BoneName, Partial<Record<Chan, Key[]>>>>;
/** len: dài bao lâu; beat: mốc nhát phụ (không có thì là dáng kết); bones: khóa đích, kênh không nhắc tới tự về nghỉ. */
interface Phrase { len: number; beat?: number; bones: Pose; grip2?: boolean; backFront?: boolean }

const legs = (t: number, f: number, b: number): Pose => ({ frontLeg: { rot: [k(t, f, 'in')] }, backLeg: { rot: [k(t, b, 'in')] } });

const PHRASES = {
  // Nhát phụ
  // Hất ngược từ dưới lên, người bật theo.
  rise: {
    len: 0.36, beat: 0.25, grip2: true,
    bones: {
      root: { x: [k(0.13, 4), k(0.25, 26, 'in')], y: [k(0.13, 9, 'out'), k(0.25, -16, 'in'), k(0.36, -6)], sy: [k(0.13, 0.93, 'out'), k(0.25, 1.04, 'in'), k(0.36, 1)] },
      torso: { rot: [k(0.13, 18, 'out'), k(0.25, -9, 'in'), k(0.36, -11)] }, head: { rot: [k(0.13, 10), k(0.25, -8), k(0.36, -10)] },
      frontArm: { rot: [k(0.13, 30, 'out'), k(0.25, -92, 'in'), k(0.36, -112)] }, weapon: { aim: [k(0.13, 128, 'out'), k(0.25, 48, 'in'), k(0.36, 22)] },
      backArm: { rot: [k(0.13, -24), k(0.25, 26), k(0.36, 30)] }, ...legs(0.25, -20, 16)
    }
  },
  // Rút về hông rồi đâm thẳng, chân trước bước dài.
  stab: {
    len: 0.36, beat: 0.24, grip2: true,
    bones: {
      root: { x: [k(0.13, 2, 'out'), k(0.24, 38, 'in'), k(0.36, 34)], y: [k(0.13, 2), k(0.24, 6, 'in'), k(0.36, 5)] },
      torso: { rot: [k(0.13, -9, 'out'), k(0.24, 15, 'in'), k(0.36, 13)] }, head: { rot: [k(0.13, -6), k(0.24, 5), k(0.36, 4)] },
      frontArm: { rot: [k(0.13, 34, 'out'), k(0.24, -36, 'in'), k(0.36, -32)] }, weapon: { aim: [k(0.13, 80, 'out'), k(0.24, 88, 'in'), k(0.36, 87)], slide: [k(0.13, 0), k(0.24, 0.26, 'in'), k(0.36, 0.26)] },
      backArm: { rot: [k(0.13, -34), k(0.24, 34, 'in'), k(0.36, 30)] }, ...legs(0.24, -30, 24)
    }
  },
  // Bật lên bổ xuống lần nữa.
  slam: {
    len: 0.4, beat: 0.28, grip2: true,
    bones: {
      root: { x: [k(0.15, 10), k(0.28, 28, 'in')], y: [k(0.15, -34, 'out'), k(0.28, 6, 'in'), k(0.38, 0)], sy: [k(0.15, 1.05), k(0.28, 0.88, 'in'), k(0.4, 1)] },
      torso: { rot: [k(0.15, -15, 'out'), k(0.28, 20, 'in'), k(0.4, 16)] }, head: { rot: [k(0.15, -12), k(0.28, 10), k(0.4, 6)] },
      frontArm: { rot: [k(0.15, -160, 'out'), k(0.28, -30, 'in'), k(0.4, -22)] }, weapon: { aim: [k(0.15, -88, 'out'), k(0.28, 104, 'in'), k(0.4, 112)] },
      backArm: { rot: [k(0.15, -120), k(0.28, 28, 'in'), k(0.4, 24)] }, ...legs(0.28, -24, 20)
    }
  },
  // Xoay cả người một vòng, vũ khí quét theo.
  spin: {
    len: 0.4, beat: 0.27,
    bones: {
      root: { x: [k(0.27, 24, 'in')], y: [k(0.1, -12, 'out'), k(0.27, 0, 'in')], sx: [k(0.05, 1), k(0.12, -1), k(0.19, 1)] },
      torso: { rot: [k(0.08, -10, 'out'), k(0.27, 14, 'in'), k(0.4, 10)] }, head: { rot: [k(0.08, -6), k(0.27, 6)] },
      frontArm: { rot: [k(0.1, 24, 'out'), k(0.18, -30), k(0.27, -48, 'in'), k(0.4, -30)] }, weapon: { aim: [k(0.1, -40, 'out'), k(0.18, 60), k(0.27, 92, 'in'), k(0.4, 122)] },
      backArm: { rot: [k(0.1, -44), k(0.27, 28), k(0.4, 18)] }, ...legs(0.27, -18, 14)
    }
  },
  // Tay sau móc ngang (tay không).
  hook: {
    len: 0.32, beat: 0.2, backFront: true,
    bones: {
      root: { x: [k(0.1, 6, 'out'), k(0.2, 36, 'in'), k(0.32, 32)] }, torso: { rot: [k(0.1, -12, 'out'), k(0.2, 20, 'in'), k(0.32, 15)] }, head: { rot: [k(0.1, 4), k(0.2, -6)] },
      backArm: { rot: [k(0.1, 36, 'out'), k(0.2, -60, 'in'), k(0.32, -54)] }, backFore: { rot: [k(0.1, -96, 'out'), k(0.2, -30, 'in'), k(0.32, -38)] },
      frontArm: { rot: [k(0.1, -36), k(0.32, -34)] }, frontFore: { rot: [k(0.1, -100), k(0.32, -96)] }, ...legs(0.2, -22, 18)
    }
  },
  // Tống hai lòng bàn tay.
  palms: {
    len: 0.36, beat: 0.24, backFront: true,
    bones: {
      root: { x: [k(0.13, 2, 'out'), k(0.24, 26, 'in'), k(0.36, 22)], y: [k(0.13, 9, 'out'), k(0.24, 4, 'in')], sy: [k(0.13, 0.93, 'out'), k(0.24, 1.02, 'in'), k(0.36, 1)] },
      torso: { rot: [k(0.13, -11, 'out'), k(0.24, 15, 'in'), k(0.36, 12)] }, head: { rot: [k(0.13, 5), k(0.24, -5)] },
      frontArm: { rot: [k(0.13, 28, 'out'), k(0.24, -96, 'in'), k(0.36, -92)] }, frontFore: { rot: [k(0.13, -100, 'out'), k(0.24, -2, 'in'), k(0.36, -6)] },
      backArm: { rot: [k(0.13, 24, 'out'), k(0.24, -54, 'in'), k(0.36, -50)] }, backFore: { rot: [k(0.13, -96, 'out'), k(0.24, -12, 'in'), k(0.36, -16)] }, ...legs(0.24, -20, 18)
    }
  },
  // Phép: vung vũ khí qua đầu rồi phất tới lần nữa.
  wave: {
    len: 0.36, beat: 0.25,
    bones: {
      root: { x: [k(0.13, -2, 'out'), k(0.25, 14, 'in'), k(0.36, 11)], y: [k(0.13, -9, 'out'), k(0.25, 2, 'in')] },
      torso: { rot: [k(0.13, -12, 'out'), k(0.25, 12, 'in'), k(0.36, 9)] }, head: { rot: [k(0.13, -9), k(0.25, 6)] },
      frontArm: { rot: [k(0.13, -138, 'out'), k(0.25, -66, 'in'), k(0.36, -60)] }, weapon: { aim: [k(0.13, -56, 'out'), k(0.25, 64, 'in'), k(0.36, 74)] },
      backArm: { rot: [k(0.13, 26), k(0.25, -20)] }, ...legs(0.25, -14, 12)
    }
  },
  // Phép: hất vũ khí từ dưới lên, gió hay đất dâng theo.
  lift: {
    len: 0.38, beat: 0.26,
    bones: {
      root: { x: [k(0.14, 2), k(0.26, 10, 'in')], y: [k(0.14, 9, 'out'), k(0.26, -15, 'in'), k(0.38, -8)], sy: [k(0.14, 0.94, 'out'), k(0.26, 1.04, 'in'), k(0.38, 1)] },
      torso: { rot: [k(0.14, 14, 'out'), k(0.26, -9, 'in'), k(0.38, -9)] }, head: { rot: [k(0.14, 8), k(0.26, -12), k(0.38, -12)] },
      frontArm: { rot: [k(0.14, 26, 'out'), k(0.26, -104, 'in'), k(0.38, -122)] }, weapon: { aim: [k(0.14, 112, 'out'), k(0.26, 36, 'in'), k(0.38, 8)] },
      backArm: { rot: [k(0.14, 18), k(0.26, -96, 'in'), k(0.38, -108)] }, ...legs(0.26, -14, 12)
    }
  },
  // Tay buông đẩy tới một chưởng, tay cầm thu về.
  offhand: {
    len: 0.34, beat: 0.23, backFront: true,
    bones: {
      root: { x: [k(0.12, -2, 'out'), k(0.23, 16, 'in'), k(0.34, 12)] }, torso: { rot: [k(0.12, -9, 'out'), k(0.23, 12, 'in'), k(0.34, 9)] }, head: { rot: [k(0.12, -5), k(0.23, 5)] },
      backArm: { rot: [k(0.12, 20, 'out'), k(0.23, -60, 'in'), k(0.34, -56)] }, backFore: { rot: [k(0.12, -96, 'out'), k(0.23, -4, 'in'), k(0.34, -8)] },
      frontArm: { rot: [k(0.12, -30), k(0.23, 14), k(0.34, 14)] }, weapon: { aim: [k(0.12, 0), k(0.34, 0)] }, ...legs(0.23, -18, 14)
    }
  },
  // Dậm chân rung đất.
  stomp: {
    len: 0.36, beat: 0.25,
    bones: {
      root: { y: [k(0.13, -10, 'out'), k(0.25, 7, 'in'), k(0.35, 0)], sy: [k(0.13, 1.04), k(0.25, 0.9, 'in'), k(0.36, 1)] },
      torso: { rot: [k(0.13, -9, 'out'), k(0.25, 13, 'in'), k(0.36, 9)] }, head: { rot: [k(0.13, -10), k(0.25, 9)] },
      frontLeg: { rot: [k(0.13, -58, 'out'), k(0.25, -10, 'in')], knee: [k(0.13, 62, 'out'), k(0.25, 0, 'in')] }, backLeg: { rot: [k(0.25, 10)] },
      frontArm: { rot: [k(0.13, -34, 'out'), k(0.25, 10, 'in')] }, weapon: { aim: [k(0.25, 0)] }, backArm: { rot: [k(0.13, -50), k(0.25, 34, 'in')] }
    }
  },
  // Dáng kết
  shoulder: {
    len: 0.42,
    bones: { torso: { rot: [k(0.2, -8, 'out'), k(0.42, -6)] }, head: { rot: [k(0.2, -10, 'out'), k(0.32, -5), k(0.42, -9)] }, frontArm: { rot: [k(0.2, -96, 'out'), k(0.42, -92)] }, weapon: { aim: [k(0.2, -78, 'out'), k(0.42, -74)] }, backArm: { rot: [k(0.2, 18), k(0.42, 16)] } }
  },
  plant: {
    len: 0.44,
    bones: { root: { y: [k(0.14, -7, 'out'), k(0.24, 4, 'in'), k(0.34, 0)] }, torso: { rot: [k(0.14, -7), k(0.24, 7, 'in'), k(0.44, 2)] }, head: { rot: [k(0.24, 6), k(0.36, -7, 'out'), k(0.44, -6)] }, frontArm: { rot: [k(0.14, -66, 'out'), k(0.24, -20, 'in'), k(0.44, -20)] }, weapon: { aim: [k(0.14, -14), k(0.24, 0, 'in'), k(0.44, 0)] }, backArm: { rot: [k(0.24, 26), k(0.44, 24)] } }
  },
  point: {
    len: 0.4,
    bones: { root: { x: [k(0.18, 8), k(0.4, 7)] }, torso: { rot: [k(0.18, 7), k(0.4, 4)] }, head: { rot: [k(0.18, -8, 'out'), k(0.28, -3), k(0.4, -8)] }, frontArm: { rot: [k(0.18, -60, 'out'), k(0.4, -55)] }, weapon: { aim: [k(0.18, 62, 'out'), k(0.28, 56), k(0.4, 62)] }, backArm: { rot: [k(0.18, 24), k(0.4, 22)] } }
  },
  twirl: {
    len: 0.4,
    bones: { root: { y: [k(0.2, -5), k(0.4, 0)] }, torso: { rot: [k(0.2, -5), k(0.4, 2)] }, head: { rot: [k(0.2, -6), k(0.4, 0)] }, frontArm: { rot: [k(0.1, -52, 'out'), k(0.4, -46)] }, weapon: { aim: [k(0.1, -10), k(0.4, -8)], spin: [k(0.08, 0), k(0.36, 360, 'linear')] } }
  },
  // Cúi người thu tay về ngực: người có lễ nghĩa, thầy tu.
  bowdown: {
    len: 0.42,
    bones: { root: { y: [k(0.2, 5), k(0.42, 4)] }, torso: { rot: [k(0.2, 15, 'out'), k(0.42, 13)] }, head: { rot: [k(0.2, 12), k(0.42, 9)] }, frontArm: { rot: [k(0.2, -26, 'out'), k(0.42, -24)] }, backArm: { rot: [k(0.2, -44, 'out'), k(0.42, -42)] }, backFore: { rot: [k(0.2, -78, 'out'), k(0.42, -76)] } }
  },
  // Ngửa mặt cười, vai rung.
  laugh: {
    len: 0.46,
    bones: { root: { y: [k(0.14, -3), k(0.2, 1), k(0.26, -3), k(0.32, 1), k(0.38, -3), k(0.46, 0)] }, torso: { rot: [k(0.14, -12, 'out'), k(0.46, -10)] }, head: { rot: [k(0.14, -20, 'out'), k(0.2, -14), k(0.26, -20), k(0.32, -14), k(0.38, -20), k(0.46, -14)] }, frontArm: { rot: [k(0.16, 12), k(0.46, 10)] }, backArm: { rot: [k(0.16, 34, 'out'), k(0.46, 32)] }, backFore: { rot: [k(0.16, -84, 'out'), k(0.46, -82)] } }
  },
  // Giơ cao vũ khí.
  raise: {
    len: 0.42,
    bones: { root: { y: [k(0.18, -9, 'out'), k(0.42, -3)] }, torso: { rot: [k(0.18, -8, 'out'), k(0.42, -6)] }, head: { rot: [k(0.18, -13, 'out'), k(0.42, -11)] }, frontArm: { rot: [k(0.18, -146, 'out'), k(0.3, -138), k(0.42, -143)] }, weapon: { aim: [k(0.18, -26, 'out'), k(0.42, -22)] }, backArm: { rot: [k(0.18, 24), k(0.42, 22)] } }
  }
} satisfies Record<string, Phrase>;

export type PhraseName = keyof typeof PHRASES;

/** at: chỗ cắt bản gốc (giây animation, sau hit); phrases: các nhịp nối tiếp. from: lấy động tác lõi dùng chung làm gốc. */
interface EncoreDef { at: number; phrases: PhraseName[]; from?: string }

export const ENCORES = {
  // Tam Quốc
  luu_bi_bless: { from: 'bless', at: 0.45, phrases: ['offhand', 'bowdown'] },
  truong_phi_roar: { at: 0.63, phrases: ['stab', 'plant'] },
  dieu_thuyen_dance: { at: 0.56, phrases: ['spin', 'bowdown'] },
  // Thần Ma
  tru_bat_gioi_feast: { from: 'feast', at: 0.66, phrases: ['rise', 'laugh'] },
  nguu_ma_vuong_charge: { from: 'charge', at: 0.55, phrases: ['rise', 'plant'] },
  thai_thuong_lao_quan_summon: { from: 'summon', at: 0.72, phrases: ['lift', 'point'] },
  thiet_phien_cong_chua_gale: { at: 0.77, phrases: ['lift', 'point'] },
  duong_tang_lecture: { at: 0.76, phrases: ['wave', 'bowdown'] },
  hong_hai_nhi_tantrum: { at: 0.84, phrases: ['stomp', 'raise'] },
  // Lương Sơn
  vo_tong_tiger: { at: 0.6, phrases: ['hook', 'palms'] },
  ly_quy_whirlwind: { at: 0.7, phrases: ['rise', 'laugh'] },
  cong_ton_thang_storm: { at: 0.7, phrases: ['wave', 'raise'] },
  // Giang Hồ
  an_dao_toan_bless: { from: 'bless', at: 0.42, phrases: ['wave', 'laugh'] },
  hoa_thuong_thieu_lam_bell: { at: 0.72, phrases: ['palms', 'bowdown'] },
  dao_si_vo_dang_taichi: { at: 0.84, phrases: ['offhand', 'twirl'] },
  nu_hiep_lai_nhai_rant: { at: 0.82, phrases: ['stomp', 'point'] },
  nguy_quan_tu_oath: { at: 0.62, phrases: ['stab', 'bowdown'] },
  // Đất Việt
  chu_cuoi_lie: { at: 0.72, phrases: ['spin', 'laugh'] },
  trang_quynh_riddle: { at: 0.74, phrases: ['offhand', 'laugh'] },
  mai_an_tiem_heave: { at: 0.8, phrases: ['lift', 'raise'] },
  lang_lieu_offer: { at: 0.72, phrases: ['lift', 'bowdown'] },
  luc_van_tien_justice: { at: 0.76, phrases: ['rise', 'plant'] },
  coc_kien_troi_sue: { at: 0.78, phrases: ['stomp', 'raise'] }
} satisfies Record<string, EncoreDef>;

const REST: Record<string, number> = { sx: 1, sy: 1 };
/** Về nghỉ sau nhịp cuối. */
const HOME = 0.26;

/** Giá trị kênh ở lúc cắt: gần đúng tuyến tính là đủ vì chỗ cắt nằm ở đoạn giữ dáng sau chạm. */
function valueAt(keys: Key[], t: number, rest: number): number {
  if (!keys.length) return rest;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!, b = keys[i]!;
    if (t <= b.t) return b.ease === 'step' ? (t < b.t ? a.v : b.v) : a.v + (b.v - a.v) * (t - a.t) / Math.max(1e-6, b.t - a.t);
  }
  return keys[keys.length - 1]!.v;
}

function extend(base: AnimDef, d: EncoreDef): AnimDef {
  const total = d.phrases.reduce((s, p) => s + PHRASES[p].len, 0), end = Math.round((d.at + total + HOME) * 1000) / 1000;
  const bones: Record<string, Record<string, Key[]>> = {};
  const beats: number[] = [...(base.beats ?? []).filter(b => b < d.at)];
  const bent = (b: string) => !!(base.bones as Record<string, Record<string, Key[]>>)[b]?.bend;
  const track = (bone: string, chan: string) => {
    const ch = bones[bone] ??= {};
    if (!ch[chan]) {
      const src = (base.bones as Record<string, Record<string, Key[]>>)[bone]?.[chan], rest = REST[chan] ?? 0;
      ch[chan] = src ? [...src.filter(q => q.t < d.at - 0.02), k(d.at, valueAt(src, d.at, rest))] : [k(0, rest), k(d.at, rest)];
    }
    return ch[chan]!;
  };
  // Tay đã quay trọn vòng ở bản gốc thì nhịp sau tính tiếp từ bội 360 gần nhất, không quay ngược lại.
  const turns = (chan: string, v: number) => (chan === 'rot' || chan === 'spin' ? 360 * Math.round(v / 360) : 0);
  for (const [bone, ch] of Object.entries(base.bones)) for (const chan of Object.keys(ch ?? {})) if (chan !== 'front' && chan !== 'behind') track(bone, chan);
  let t0 = d.at;
  for (const name of d.phrases) {
    const p: Phrase = PHRASES[name];
    const told = new Set<string>();
    for (const [bone, ch] of Object.entries(p.bones)) {
      for (const [chan0, keys] of Object.entries(ch ?? {}) as Array<[string, Key[]]>) {
        // Bản gốc gập khuỷu bằng bend (góc tuyệt đối) thì nhịp cũng ghi vào bend, cộng độ gập lúc nghỉ thường gặp.
        const asBend = chan0 === 'rot' && bone.endsWith('Fore') && bent(bone), chan = asBend ? 'bend' : chan0;
        const list = track(bone, chan), from = turns(chan, list[list.length - 1]!.v);
        told.add(`${bone}.${chan}`);
        for (const q of keys) list.push(k(Math.round((t0 + q.t) * 1000) / 1000, asBend ? Math.max(-150, q.v - 18) : q.v + from, q.ease));
      }
    }
    // Kênh nhịp này không nhắc tới: về nghỉ trong nửa đầu nhịp (nhịp dáng kết), giữ nguyên trong nhát phụ ngắn thì trông cứng.
    for (const [bone, ch] of Object.entries(bones)) for (const chan of Object.keys(ch)) {
      if (told.has(`${bone}.${chan}`) || chan === 'bend') continue;
      const list = ch[chan]!, last = list[list.length - 1]!.v, rest = (REST[chan] ?? 0) + turns(chan, last);
      if (Math.abs(last - rest) > 1e-6) list.push(k(Math.round((t0 + Math.min(0.24, p.len * 0.6)) * 1000) / 1000, rest));
    }
    if (p.beat !== undefined) beats.push(Math.round((t0 + p.beat) * 1000) / 1000);
    t0 += p.len;
  }
  for (const ch of Object.values(bones)) for (const [chan, list] of Object.entries(ch)) {
    const last = list[list.length - 1]!, rest = (REST[chan] ?? 0) + (chan === 'bend' ? 0 : turns(chan, last.v));
    if (last.t < t0 - 0.01) list.push(k(Math.round(t0 * 1000) / 1000, last.v));
    list.push(k(end, rest));
  }
  const src = base.bones as Record<string, Record<string, Key[]>>;
  const on = src.frontArm?.front?.find(q => q.v === 1)?.t ?? d.at + 0.02;
  bones.frontArm!.front = [k(0, 0), k(on, 1, 'step'), k(end - 0.06, 0, 'step')];
  const bf = (src.backArm?.front ?? []).filter(q => q.t < d.at);
  const back: Key[] = bf.length ? [...bf] : [k(0, 0)];
  if (back[back.length - 1]!.v === 1) back.push(k(d.at, 0, 'step'));
  let tb = d.at;
  for (const name of d.phrases) {
    const p: Phrase = PHRASES[name];
    if (p.backFront) back.push(k(tb + 0.05, 1, 'step'), k(tb + p.len + 0.04, 0, 'step'));
    tb += p.len;
  }
  if (back.length > 1) (bones.backArm ??= {}).front = back;
  if (src.weapon?.behind) bones.weapon!.behind = [...src.weapon.behind.filter(q => q.t < d.at), k(d.at, 0, 'step')];
  let grip2 = base.grip2 ? [...base.grip2.filter(q => q.t < d.at), k(d.at, valueAt(base.grip2, d.at, 0))] : [k(0, 0), k(d.at, 0)];
  let tg = d.at;
  for (const name of d.phrases) {
    const p: Phrase = PHRASES[name];
    grip2.push(...(p.grip2 ? [k(tg + 0.12, 1), k(tg + p.len, 1)] : [k(tg + 0.1, 0), k(tg + p.len, 0)]));
    tg += p.len;
  }
  grip2.push(k(end, 0));
  grip2 = grip2.filter((q, i) => i === 0 || q.t > grip2[i - 1]!.t + 1e-6);
  return { ...base, duration: end, chain: true, beats, grip2, like: base.like ?? d.from, bones: bones as unknown as AnimDef['bones'] };
}

/** Dựng các chuỗi trong ENCORES từ bảng animation gốc. Tên trùng thì thay bản gốc, có from thì thêm tên mới. */
export function buildEncores(anims: Record<string, AnimDef>): Record<EncoreName, AnimDef> {
  const out = {} as Record<EncoreName, AnimDef>;
  for (const [name, d] of Object.entries(ENCORES) as Array<[EncoreName, EncoreDef]>) out[name] = extend(anims[d.from ?? name]!, d);
  return out;
}
export type EncoreName = keyof typeof ENCORES;
