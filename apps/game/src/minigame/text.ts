// Chữ của mini game. Lời thoại cảnh "quảng cáo chơi dở" là bản tạm của luồng Mini game; luồng Kịch bản có thể thay
// bằng cách truyền options.lines khi khởi tạo, không cần sửa file này.
import type { MiniHeroId } from './hero';
import type { LoseReason } from './types';

export interface MiniLines {
  /** Dòng chữ to kiểu quảng cáo game lừa đảo, hiện lúc bàn tay giả đang chơi. */
  adHeadline: string;
  adSub: string;
  /** Tướng chen vào khi quảng cáo sắp làm hỏng màn: từng câu, chạm để qua câu. */
  interrupt: string[];
  /** Dòng chữ sau khi tướng giành lại quyền chơi. */
  realPlay: string;
  win: string[];
  lose: Record<LoseReason, string>;
}

const BASE: Omit<MiniLines, 'interrupt'> = {
  adHeadline: '99% người chơi không qua được màn này',
  adSub: 'Chỉ có thiên tài mới rút đúng chốt',
  realPlay: 'Giờ chơi thật. Không lừa.',
  win: ['Qua màn. Không cần nạp.', 'Dễ như quảng cáo nói.', 'Vàng thật, không phải ảnh minh họa.'],
  lose: {
    lava: 'Tướng chín rồi. Giống hệt quảng cáo.',
    eaten: 'Chốt Rút nuốt mất tướng.',
    crushed: 'Bị đá đè. Đau thật.',
    not_enough: 'Không đủ vàng. Nhưng ít ra không lừa.',
    stuck: 'Kẹt rồi. Rút lại từ đầu nhé.'
  }
};

const INTERRUPT: Record<MiniHeroId, string[]> = {
  lu_bo: [
    'Khoan! Ai rút cái chốt dung nham trước vậy?',
    'Quảng cáo nào cũng chơi dở cho người xem ngứa tay. Lữ Bố biết thừa.',
    'Đưa đây. Rút một lần cho đúng.'
  ],
  tru_bat_gioi: [
    'Ấy ấy! Nóng đít lão Trư rồi!',
    'Cái tay quảng cáo này cố tình chơi ngu để dụ người ta tải.',
    'Thôi để lão. Vàng là của lão.'
  ],
  thanh_giong: [
    'Ba năm không nói, nay phải nói: rút sai chốt rồi.',
    'Đây là đoạn mini game trong quảng cáo. Thật đấy.',
    'Giờ tới lượt bạn. Chơi thật đi.'
  ]
};

export function defaultLines(hero: MiniHeroId): MiniLines {
  return { ...BASE, interrupt: INTERRUPT[hero] };
}

export const UI_TEXT = {
  level: (i: number, n: number) => `Màn ${i}/${n}`,
  levelSingle: (i: number) => `Màn ${i}`,
  goalGold: 'Vàng',
  goalTroop: 'Quân ta',
  adTag: 'Quảng cáo',
  restart: 'Chơi lại',
  next: 'Màn tiếp',
  hint: 'Gợi ý',
  exit: 'Thoát',
  tapToContinue: 'Chạm để tiếp',
  won: 'Qua màn',
  lost: 'Toang',
  allDone: 'Phá đảo quảng cáo',
  allDoneSub: 'Năm màn rút chốt, không một đồng nạp.',
  cta: 'Chơi ngay, không cần tải',
  ctaSub: 'NANO Loạn Giới: thẻ tướng xếp trận, treo máy, hài.',
  hintNext: (n: number) => `Rút chốt số ${n} trước`
};
