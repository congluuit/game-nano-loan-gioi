// Tiếng Linh Thú (packages/data/src/pets.json). Trận và màn nuôi gọi:
//   petSfx(petId, 'enter')     Linh Thú xuất hiện đầu trận
//   petSfx(petId, 'cast')      lấy đà tung chiêu (sự kiện petCast)
//   petSfx(petId, 'impact')    chiêu chạm (sự kiện petImpact)
//   petUiSfx(kind)             màn nuôi: feed, level, star, hatch (trứng nứt), hatch_open (trứng nở), collect (nhận ổ)
// petId nhận cả id Linh Thú (ho_bao) lẫn id chiêu (pet_ho_bao). Âm sinh bằng code (recipes.ts, nhóm pet, id pt_*).
import { audio } from './engine';

export const PET_IDS = ['ho_bao', 'than_dieu', 'coc_vang', 'hao_thien_khuyen', 'kim_quy'] as const;
export type PetSfxId = (typeof PET_IDS)[number];
export type PetPhase = 'enter' | 'cast' | 'impact';
export type PetUiKind = 'feed' | 'level' | 'star' | 'hatch' | 'hatch_open' | 'collect';

const SHORT: Record<PetSfxId, string> = { ho_bao: 'ho', than_dieu: 'dieu', coc_vang: 'coc', hao_thien_khuyen: 'cho', kim_quy: 'rua' };
const PHASE_KEY: Record<PetPhase, string> = { enter: 'in', cast: 'cast', impact: 'hit' };

/** Chuẩn hóa id: bỏ tiền tố pet_ của id chiêu. Id lạ trả null. */
export function petKey(petId: string): PetSfxId | null {
  const k = petId.startsWith('pet_') ? petId.slice(4) : petId;
  return (PET_IDS as readonly string[]).includes(k) ? (k as PetSfxId) : null;
}

/** Id âm của một con ở một pha, ví dụ pt_ho_hit. */
export function petSoundId(petId: string, phase: PetPhase): string | null {
  const k = petKey(petId);
  return k ? `pt_${SHORT[k]}_${PHASE_KEY[phase]}` : null;
}
export const petUiSoundId = (kind: PetUiKind) => `pt_ui_${kind}`;

/** Phát tiếng trận của Linh Thú. Trả false khi id lạ hoặc âm tắt. */
export function petSfx(petId: string, phase: PetPhase): boolean {
  const id = petSoundId(petId, phase);
  return id ? audio.play(id) : false;
}

/** Phát tiếng màn nuôi. Lên sao và trứng nở hạ nhạc một chút cho rõ. */
export function petUiSfx(kind: PetUiKind): boolean {
  if (kind === 'star' || kind === 'hatch_open') audio.duckMusic(-6, 1.8);
  return audio.play(petUiSoundId(kind));
}
