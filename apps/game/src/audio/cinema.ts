// Tiếng Rạp chiếu và xuất clip. BattleScreen, Theater, ShareSheet gọi các hàm này. Âm sinh bằng
// code (recipes.ts, nhóm cn_*): tông ấm, nhạc cụ cổ (đàn tranh, mõ, khánh, chiêng nhỏ, phách) cùng tiếng cơ của rèm và máy
// chiếu, không còi điện tử. CINEMA_PLANS, cinemaPlan, captionGain là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

/** Một tiếng trong chuỗi Rạp chiếu: như SfxStep, thêm độ to (phát bằng playBoss). */
export type CnStep = BossStep;
export type CinemaCue = 'enter' | 'exit' | 'recStart' | 'recDone' | 'caption' | 'flawless' | 'shared';

/**
 * Độ dài tiếng bắt đầu quay (giây). Máy ghi bắt đầu sau chừng này thì tiếng lách cách không lọt vào clip; ghi ngay thì
 * clip chỉ dính đuôi cửa sập ở 0,3 giây đầu.
 */
export const REC_START_LEN = 0.3;
/**
 * Mốc của "Tuyệt đối điện ảnh" (giây từ lúc gọi flawless, cùng lúc playFlawless), khớp FLAWLESS
 * battle/vfx/cinema/plan.ts: nét bút lông quệt ở strokeAt 0,06, dấu son chạm giấy ở hitAt 0,84. Hiệu ứng đổi mốc thì sửa ở đây.
 */
export const FLAWLESS_OPEN_AT = 0.06;
export const FLAWLESS_HIT_AT = 0.84;
/** Trong cn_stamp, tiếng dấu chạm giấy nằm ở giây này (trước đó là tiếng giấy lún). */
export const STAMP_HIT_IN = 0.05;
/** Caption hiện trong chừng này giây sau "Tuyệt đối điện ảnh" thì nhỏ lại, nhường dấu son và chiêng (Theater hiện caption ở 1,05). */
export const CAPTION_AFTER_FLAWLESS = 1.6;

export const CINEMA_PLANS: Readonly<Record<CinemaCue, readonly CnStep[]>> = {
  enter: [{ id: 'cn_enter', rate: 1, at: 0 }],
  exit: [{ id: 'cn_exit', rate: 1, at: 0 }],
  recStart: [{ id: 'cn_rec', rate: 1, at: 0 }],
  recDone: [{ id: 'cn_rec_done', rate: 1, at: 0 }],
  caption: [{ id: 'cn_caption', rate: 1, at: 0 }],
  flawless: [
    { id: 'cn_flawless', rate: 1, at: FLAWLESS_OPEN_AT },
    { id: 'cn_stamp', rate: 1, at: FLAWLESS_HIT_AT - STAMP_HIT_IN }
  ],
  shared: [{ id: 'cn_shared', rate: 1, at: 0 }]
};

/** Hạ nhạc (dB, giây) theo tiếng; tiếng không có ở đây thì không hạ. */
export const CINEMA_DUCK: Readonly<Partial<Record<CinemaCue, readonly [number, number]>>> = {
  enter: [-3, 1.2],
  flawless: [-5, 2.4],
  shared: [-2, 0.8]
};

/** Độ to caption theo số giây kể từ lần "Tuyệt đối điện ảnh" gần nhất (null: chưa có). */
export function captionGain(sinceFlawless: number | null): number {
  return sinceFlawless != null && sinceFlawless >= 0 && sinceFlawless < CAPTION_AFTER_FLAWLESS ? 0.55 : 1;
}

/** Chuỗi tiếng của một cue; caption nhận số giây kể từ "Tuyệt đối điện ảnh" để nhỏ lại khi hai tiếng chồng nhau. */
export function cinemaPlan(cue: CinemaCue, sinceFlawless: number | null = null): CnStep[] {
  const plan = CINEMA_PLANS[cue].map(s => ({ ...s }));
  if (cue === 'caption') {
    const g = captionGain(sinceFlawless);
    if (g !== 1) plan[0]!.gain = g;
  }
  return plan;
}

let flawlessAt: number | null = null;
const nowSec = () => performance.now() / 1000;

function cue(c: CinemaCue): void {
  playBoss(cinemaPlan(c, c === 'caption' && flawlessAt != null ? nowSec() - flawlessAt : null));
  const d = CINEMA_DUCK[c];
  if (d) audio.duckMusic(d[0], d[1]);
  if (c === 'flawless') flawlessAt = nowSec();
}

export const cinemaSfx = {
  /** Vào Rạp: rèm nhung kéo ra, máy chiếu quay lên, đàn tranh Rê La. Hạ nhạc 3 dB 1,2 giây. */
  enter() { cue('enter'); },
  /** Thoát Rạp: máy chiếu chậm dần, rèm khép, đàn tranh La Rê. */
  exit() { cue('exit'); },
  /** Bắt đầu quay: máy quay lách cách (REC_START_LEN giây, phát trước khi ghi). */
  recStart() { cue('recStart'); },
  /** Quay xong, file đã đóng: cuộn phim dừng, cần gạt, mõ hai nốt, khánh. */
  recDone() { cue('recDone'); },
  /** Caption cuối trận hiện lên: nét cọ, mõ nhẹ; nhỏ lại nếu vừa có "Tuyệt đối điện ảnh". */
  caption() { cue('caption'); },
  /** "Tuyệt đối điện ảnh": nét cọ và đàn tranh rải, dấu son và chiêng nhỏ chạm ở FLAWLESS_HIT_AT, khánh. Hạ nhạc 5 dB 2,4 giây. */
  flawless() { cue('flawless'); },
  /** Chia sẻ hoặc lưu xong: giấy trượt, phách, đàn tranh Rê La Rê, khánh. */
  shared() { cue('shared'); }
};
