// Định dạng rig Linh Thú (public/pets/<id>/pet.json, do tools/pet/build_pet.py ghi mục Linh Thú).
// Tọa độ rig: pixel atlas, gốc (0, 0) là giữa chân chạm đất, y hướng xuống, con thú quay mặt sang phải. Góc tính radian, chiều kim
// đồng hồ (y xuống). Xương xếp cha trước con.

export interface PetBoneSpring {
  /** Độ cứng (rad/s² mỗi rad lệch), giảm chấn (1/s), quán tính theo gia tốc gốc xương (0..1), lệch tối đa (độ), trọng lực (rad/s²). */
  stiff: number;
  damp: number;
  inertia: number;
  limit: number;
  gravity?: number;
}

export interface PetBoneDef {
  name: string;
  parent: string | null;
  /** Vị trí, góc, tỉ lệ đều của xương trong hệ của xương cha lúc nghỉ. */
  x: number;
  y: number;
  rot: number;
  s: number;
  spring?: PetBoneSpring;
  /** Kênh động tác lái thêm xương: "kênh" -> độ xoay mỗi đơn vị kênh (cánh gập fold, vụt sweep, đuôi tail...); "kênh:x", "kênh:y" -> dời gốc xương (đơn vị rig, hệ xương cha). */
  drive?: Partial<Record<string, number>>;
}

export interface PetRopeDef {
  /** Số khúc của chuỗi lò xo; góc gốc so với xương (độ); độ cong mỗi khúc lúc nghỉ (độ). */
  segments: number;
  angle: number;
  curl: number;
  stiff: number;
  damp: number;
  inertia: number;
  limit: number;
  /** Chiều dài từ pivot tới ngọn (px atlas, chưa nhân tỉ lệ xương). */
  length: number;
}

export interface PetVariantDef {
  frame: string;
  /** Biến đổi của ảnh biến thể (góc trên trái) trong hệ xương: dời, xoay, co. */
  x: number;
  y: number;
  rot: number;
  s: number;
}

export interface PetSlotDef {
  name: string;
  bone: string;
  frame: string;
  /** Điểm của ảnh (px trong khung) nằm đúng gốc xương. */
  px: number;
  py: number;
  z: number;
  rope?: PetRopeDef;
  /** Ảnh thay thế theo vai: cast (há miệng tung chiêu), blink (nhắm mắt). */
  variants?: Partial<Record<'cast' | 'blink', PetVariantDef>>;
  /** Khung chỉ có phần dưới của mảnh (cùng cỡ, cùng pivot): vẽ khi đang ngậm, nửa trên như khuất sau môi (xu của cóc). */
  bite?: string;
}

export interface PetPointDef { bone: string; x: number; y: number }

export type PetKind = 'quad' | 'bird' | 'toad' | 'dog' | 'turtle';

export interface PetRig {
  id: string;
  version: number;
  kind: PetKind;
  image: string;
  size: [number, number];
  /** Chiều cao, bề ngang của hình mẫu trong hệ rig (px atlas). */
  height: number;
  width: number;
  frames: Record<string, [number, number, number, number]>;
  bones: PetBoneDef[];
  /** Xếp theo thứ tự vẽ, dưới trước. */
  slots: PetSlotDef[];
  points: { cast: PetPointDef; center: PetPointDef };
  /** Mảnh chỉ có trong atlas (hạt, đồng xu nhỏ) cho VFX dùng. */
  free?: string[];
}

/** Kiểm rig vừa nạp: xương cha đứng trước, mảnh có khung, điểm bám xương có thật. Trả danh sách lỗi (rỗng là sạch). */
export function validatePetRig(r: PetRig): string[] {
  const err: string[] = [];
  const seen = new Set<string>();
  for (const b of r.bones) {
    if (b.parent !== null && !seen.has(b.parent)) err.push(`xương ${b.name}: cha ${b.parent} chưa có`);
    seen.add(b.name);
  }
  if (!seen.has('root')) err.push('thiếu xương root');
  for (const s of r.slots) {
    if (!seen.has(s.bone)) err.push(`mảnh ${s.name}: xương ${s.bone} không có`);
    if (!r.frames[s.frame]) err.push(`mảnh ${s.name}: khung ${s.frame} không có`);
    for (const v of Object.values(s.variants ?? {})) if (v && !r.frames[v.frame]) err.push(`mảnh ${s.name}: khung ${v.frame} không có`);
    if (s.rope && (s.rope.segments < 1 || s.rope.length <= 0)) err.push(`mảnh ${s.name}: dây sai`);
  }
  for (const k of ['cast', 'center'] as const) if (!seen.has(r.points[k].bone)) err.push(`điểm ${k}: xương ${r.points[k].bone} không có`);
  for (let i = 1; i < r.slots.length; i++) if (r.slots[i]!.z < r.slots[i - 1]!.z) err.push('mảnh không xếp theo z');
  return err;
}
