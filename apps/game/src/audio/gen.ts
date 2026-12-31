// Sinh PCM cho một âm (mọi biến thể). Dùng chung cho worker và cho đường dự phòng chạy trên luồng chính.
import { makeRand, SR } from './dsp';
import { RECIPES } from './recipes';
import type { SoundId } from './sounds';

export interface GenResult { id: SoundId; sr: number; data: Float32Array[]; ms: number }

/** Seed cố định theo tên âm (FNV-1a), nên mọi máy sinh ra đúng cùng một âm. */
function seedOf(id: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function generate(id: SoundId): GenResult {
  const t0 = performance.now();
  const rec = RECIPES[id];
  const data: Float32Array[] = [];
  for (let v = 0; v < (rec.variants ?? 1); v++) data.push(rec.make(makeRand(seedOf(id) + v * 7919), v));
  return { id, sr: SR, data, ms: performance.now() - t0 };
}
