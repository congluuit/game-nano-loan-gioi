// Tiếng Mùa 2 "Thiên Đình Tất Niên". Âm sinh bằng code (recipes.ts, nhóm s2 và s2le, id s2_*).
//   SKILL_SOUND   tiếng riêng theo id chiêu của 5 tướng mới và 6 quái: BattleSfx tự phát lúc ra đòn (cast) và lúc chạm (hit),
//                 chồng lên tiếng họ âm chung. BattleView, timeline VFX không phải gọi thêm.
//   PHASE_SOUND   tiếng đổi pha theo id quái (Bản Cập Nhật 2 mỗi pha một tiếng, Niên Thú, Ông Già Tuyết Hàng Nhái), thay boss_phase.
//   battleTrack   nhạc trận theo trường music của chương (chapters.json); "tatnien" là "Tất Niên Lăng Tiêu" cho chương 11 tới 15.
//   ongTaoSfx     lễ Ông Táo: open, coin, page, send.
//   adStuntSfx    stunt Hội chiếm app, sự kiện Gỡ Quảng Cáo: popup, later, tear, clear.
import { audio } from './engine';
import { SONGS } from './music';
import type { TrackId } from './music';
import type { SoundId } from './sounds';

/** cast: phát lúc ra đòn (sự kiện attack). hit: phát một lần lúc chạm (impact), ở vị trí mục tiêu. gain, rate: chỉnh thêm. */
export interface SkillVoice {
  cast?: SoundId;
  hit?: SoundId;
  castGain?: number;
  hitGain?: number;
  castRate?: number;
}

/** Tiếng riêng theo id chiêu (packages/data/src/heroes/*.json, cả chiêu đổi theo pha boss). Chiêu không có ở đây thì chỉ có tiếng họ âm. */
export const SKILL_SOUND: Readonly<Record<string, SkillVoice>> = {
  // Hằng Nga: đèn lồng trăng, Trăng Rằm, Thỏ Ngọc giã thuốc.
  hng_basic: { cast: 's2_hng_lantern' },
  hng_ult: { cast: 's2_hng_moon' },
  hng_tc: { cast: 's2_hng_pestle' },
  // Thân Công Báo: phất trần, rao mời chào, lên hạng kim cương.
  tcb_basic: { cast: 's2_tcb_whisk' },
  tcb_ult: { cast: 's2_tcb_pitch' },
  tcb_tc: { cast: 's2_tcb_rank' },
  // Thái Bạch Kim Tinh: phất trần gõ bàn, thư bay rồi đóng mộc khi tới tay.
  tbk_basic: { cast: 's2_tbk_tap' },
  tbk_ult: { cast: 's2_tbk_letter', hit: 's2_tbk_stamp' },
  // Ông Táo: đũa gõ nồi lúc chạm, cá chép cuộn nước rồi quật nước, lật sổ báo cáo.
  otao_basic: { hit: 's2_otao_pot' },
  otao_ult: { cast: 's2_otao_rise', hit: 's2_otao_splash' },
  otao_tc: { cast: 's2_otao_ledger' },
  // Đại Hiệp Đòi Nợ: gảy bàn tính lúc lấy đà, gõ cửa lúc chạm.
  dhdn_basic: { cast: 's2_dhdn_abacus', hit: 's2_dhdn_knock', hitGain: 0.8 },
  // Thiên Binh Tăng Ca: ngáp (cả lúc ở lại trực thay, ngáp trầm hơn).
  q_tbtc_basic: { cast: 's2_tbtc_yawn' },
  q_tbtc_ult: { cast: 's2_tbtc_yawn', castRate: 0.85 },
  // Thiên Tướng Chấm Công: máy chấm công bíp, chấm đi muộn bíp lỗi.
  q_ttcc_basic: { hit: 's2_ttcc_beep', hitGain: 0.9 },
  q_ttcc_ult: { cast: 's2_ttcc_late' },
  // Thông Báo Cập Nhật: hộp thoại nảy.
  q_tbcn_basic: { cast: 's2_tbcn_pop' },
  q_tbcn_ult: { cast: 's2_tbcn_pop', castRate: 0.8, hit: 's2_tbcn_pop', hitGain: 0.8 },
  // Niên Thú: gầm, giả ngủ (ngáp trầm), cắn liều (gầm).
  q_nien_ult: { cast: 's2_nien_roar' },
  q_nien_ult2: { cast: 's2_tbtc_yawn', castRate: 0.62 },
  q_nien_ult3: { cast: 's2_nien_roar', castRate: 1.12 },
  // Ông Già Tuyết Hàng Nhái: lục lạc lệch tông, hô hô hô.
  q_ogtn_basic: { cast: 's2_ogtn_bells' },
  q_ogtn_ult: { cast: 's2_ogtn_hoho' },
  q_ogtn_ult2: { cast: 's2_ogtn_bells', castRate: 0.9 },
  q_ogtn_ult3: { cast: 's2_ogtn_hoho', castRate: 0.9 },
  // Bản Cập Nhật 2: tiếng tải, chuông thông báo (mọi tuyệt kỹ theo pha).
  q_bcn2_basic: { cast: 's2_bcn2_dl' },
  q_bcn2_ult: { cast: 's2_bcn2_notify' },
  q_bcn2_ult2: { cast: 's2_bcn2_notify', castRate: 0.9 },
  q_bcn2_ult3: { cast: 's2_bcn2_notify', castRate: 0.8 }
};

/** Tiếng đổi pha. base: phát thêm boss_phase nhỏ bên dưới (trống, cồng chung). */
export interface PhaseVoice { id: SoundId; base?: boolean; rate?: number }

/** Theo id quái, chỉ số là số pha của sự kiện phase (0 là pha mở màn startPhase). null là dùng tiếng pha chung. */
export const PHASE_SOUND: Readonly<Record<string, readonly (PhaseVoice | null)[]>> = {
  ban_cap_nhat_2: [{ id: 's2_bcn2_p0' }, { id: 's2_bcn2_p1' }, { id: 's2_bcn2_p2' }, { id: 's2_bcn2_p3' }],
  nien_thu: [null, { id: 's2_nien_drum', base: true }, { id: 's2_nien_roar', base: true }],
  ong_gia_tuyet_nhai: [null, { id: 's2_ogtn_hoho', base: true }, { id: 's2_ogtn_hoho', base: true, rate: 0.84 }]
};

export const skillVoice = (skillId: string): SkillVoice | undefined => SKILL_SOUND[skillId];

export function phaseVoice(defId: string | undefined, phase: number): PhaseVoice | undefined {
  if (!defId) return undefined;
  return PHASE_SOUND[defId]?.[phase] ?? undefined;
}

/** Bài được phép làm nhạc trận (có trống, đủ nhịp). Trường music của chương ngoài danh sách này thì về "battle". */
export const BATTLE_TRACKS: readonly TrackId[] = ['battle', 'tatnien'];

/** Nhạc trận theo trường music của chương (chapters.json): khóa lạ, rỗng, hay bài không phải nhạc trận thì "battle". */
export function battleTrack(music?: string | null): TrackId {
  return music && (BATTLE_TRACKS as readonly string[]).includes(music) && music in SONGS ? (music as TrackId) : 'battle';
}

/** Khóa nhạc cho chapters.json: chương 11 tới 15 dùng "tatnien". */
export const SEASON2_CHAPTER_MUSIC: Readonly<Record<number, TrackId>> = { 11: 'tatnien', 12: 'tatnien', 13: 'tatnien', 14: 'tatnien', 15: 'tatnien' };

/** Lễ Ông Táo (holidays.json id ong_tao). Âm giao diện, không theo tốc độ trận. */
export const ongTaoSfx = {
  /** Mở thẻ sự kiện, banner lễ: nước chảy, cá chép quẫy, khánh, đàn tranh. */
  open: () => audio.play('s2_ot_open'),
  /** Nhận Xu Cá Chép (đăng nhập, mốc): xu rơi, giọt nước. Gọi dồn nhiều lần thì tự gộp. */
  coin: () => audio.play('s2_ot_coin'),
  /** Đủ một "trang báo cáo" (mốc điểm của lễ): lật trang, đóng mộc. */
  page: () => audio.play('s2_ot_page'),
  /** Tiễn Táo về trời (mốc cuối, hay ngày 23 tháng Chạp): cá chép vọt lên, chiêng, chuông rải. Hạ nhạc 6 dB. */
  send: () => { audio.duckMusic(-6, 2.2); return audio.play('s2_ot_send'); }
};

/** Stunt Hội chiếm app (18 tới) và sự kiện Gỡ Quảng Cáo. Âm giao diện, không theo tốc độ trận. */
export const adStuntSfx = {
  /** Hộp thoại Thông Báo Cập Nhật nhảy ra. */
  popup: () => audio.play('s2_ad_popup'),
  /** Bấm "Để sau": hộp thoại tắt, nhận kim cương. Nút nên có data-sfx="none". "Cập nhật" dùng tiếng bấm chung. */
  later: () => audio.play('s2_ad_later'),
  /** Gỡ một biển (mỗi trận thắng): ván kẽo kẹt, đinh bật, rơi bộp. */
  tear: () => audio.play('s2_ad_tear'),
  /** Cả máy chủ gỡ đủ biển, app về bình thường: biển đổ, trống, chiêng, kèn bầu. Hạ nhạc 8 dB. */
  clear: () => { audio.duckMusic(-8, 2.6); return audio.play('s2_ad_clear'); }
};
