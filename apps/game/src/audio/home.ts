// Tiếng màn Nhà Sơn Thủy, màn chào và Bảng thông báo. Các màn gọi:
// homeSfx.pin(buildingId) khi chạm ghim công trình đã mở, homeSfx.locked() khi chạm công trình còn sương, homeSfx.unlockPopup()
// khi popup mở khóa hiện, homeSfx.unlock() lúc sương tan trên bản đồ; titleSfx.tap() khi chạm "Chạm để bắt đầu",
// titleSfx.start() ở nút Vào game; noticeSfx.open(), close(), tab() cho Bảng thông báo. Nút gọi các hàm này nên đặt
// data-sfx="none" để không kêu thêm tiếng bấm chung. Nhạc: audio.music(musicForScreen(screen)).
// Âm sinh bằng code (recipes.ts, nhóm hm_, nt_, tt_): dấu triện gỗ, đàn tranh, chuông gió, khánh, gió núi; không trống, không còi.
// HOME_PLANS, pinPlan, musicForScreen là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';
import type { TrackId } from './music';

const semis = (n: number) => Math.pow(2, n / 12);

export type HomeStep = BossStep;
export type HomeCue = 'pin' | 'locked' | 'unlockPopup' | 'unlock' | 'noticeOpen' | 'noticeClose' | 'noticeTab' | 'titleTap' | 'titleStart';

export const HOME_PLANS: Readonly<Record<HomeCue, readonly HomeStep[]>> = {
  pin: [{ id: 'hm_pin', rate: 1, at: 0 }],
  locked: [{ id: 'hm_locked', rate: 1, at: 0 }],
  unlockPopup: [{ id: 'hm_unlock_pop', rate: 1, at: 0 }],
  unlock: [{ id: 'hm_mist', rate: 1, at: 0 }],
  noticeOpen: [{ id: 'nt_open', rate: 1, at: 0 }],
  noticeClose: [{ id: 'nt_close', rate: 1, at: 0 }],
  noticeTab: [{ id: 'nt_tab', rate: 1, at: 0 }],
  titleTap: [{ id: 'tt_tap', rate: 1, at: 0 }],
  titleStart: [{ id: 'tt_start', rate: 1, at: 0 }]
};

/** Hạ nhạc (dB, giây) theo tiếng; tiếng không có ở đây thì không hạ. */
export const HOME_DUCK: Readonly<Partial<Record<HomeCue, readonly [number, number]>>> = {
  unlockPopup: [-2, 0.9],
  unlock: [-3, 1.8],
  titleStart: [-4, 1.4]
};

export const homePlan = (cue: HomeCue): HomeStep[] => HOME_PLANS[cue].map(s => ({ ...s }));

/** Cao độ nốt đàn tranh của ghim (nửa cung so với Rê 5): ngũ cung Rê, hợp với nhạc nền màn Nhà. */
export const PIN_STEPS = [0, 2, 4, 7, 9] as const;

/** Mỗi công trình một nốt cố định (băm id), chạm nhiều ghim nghe thành giai điệu; không có id thì nốt gốc. */
export function pinPlan(buildingId?: string): HomeStep[] {
  let k = 0;
  if (buildingId) {
    let h = 0;
    for (let i = 0; i < buildingId.length; i++) h = (h * 31 + buildingId.charCodeAt(i)) >>> 0;
    k = h % PIN_STEPS.length;
  }
  return [{ id: 'hm_pin', rate: semis(PIN_STEPS[k]!), at: 0 }];
}

/**
 * Bài nhạc theo màn: màn chào là "Mây Núi", Mê Cung là "Lối Rẽ", Bang chiến là "Trống Thành", Giải Đỉnh Cao là
 * "Đỉnh Mây Tranh Hùng", trận để
 * BattleView tự chọn (null), màn khác là nhạc màn Nhà.
 */
export function musicForScreen(screen: string): TrackId | null {
  if (screen === 'guild_war') return 'guildwar';
  if (screen === 'summit') return 'summit';
  return screen === 'battle' ? null : screen === 'title' ? 'title' : screen === 'maze' ? 'maze' : 'home';
}

function play(plan: HomeStep[], duck: readonly [number, number] | undefined): void {
  playBoss(plan);
  if (duck) audio.duckMusic(duck[0], duck[1]);
}
const cue = (c: HomeCue) => play(homePlan(c), HOME_DUCK[c]);

export const homeSfx = {
  /** Chạm ghim công trình đã mở: dấu triện gỗ, một nốt đàn tranh riêng của công trình (pinPlan). */
  pin(buildingId?: string): void { play(pinPlan(buildingId), undefined); },
  /** Chạm công trình còn phủ sương: mõ trầm, gió thoảng. */
  locked(): void { cue('locked'); },
  /** Popup mở khóa hiện: cuộn giấy, phách, khánh. Hạ nhạc 2 dB. */
  unlockPopup(): void { cue('unlockPopup'); },
  /** Sương phong ấn tan trên bản đồ: gió dài, chuông gió rải, đàn tranh. Hạ nhạc 3 dB 1,8 giây. */
  unlock(): void { cue('unlock'); }
};

export const titleSfx = {
  /** Chạm để bắt đầu: chuông gió, khánh. */
  tap(): void { cue('titleTap'); },
  /** Nút Vào game: gió vén mây, chiêng nhỏ, đàn tranh rải. Hạ nhạc 4 dB 1,4 giây (nhạc màn chào chuyển sang nhạc màn Nhà). */
  start(): void { cue('titleStart'); }
};

export const noticeSfx = {
  /** Mở Bảng thông báo: cuộn lụa trải ra. */
  open(): void { cue('noticeOpen'); },
  /** Đóng Bảng thông báo. */
  close(): void { cue('noticeClose'); },
  /** Lật tab Cập nhật, Thông báo, Thư. */
  tab(): void { cue('noticeTab'); }
};
