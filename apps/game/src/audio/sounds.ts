// Bảng âm: tên, nhóm, mức phối (dB), độ ưu tiên và luật chống dồn cho từng âm. Không chứa code sinh âm
// (code đó nằm ở recipes.ts, chỉ chạy trong worker) nên file này nhẹ, nằm trong bundle chính được.

export type SoundGroup = 'hit' | 'move' | 'big' | 'support' | 'ult' | 'result' | 'ui' | 'gacha' | 'equip' | 'shop' | 'dungeon' | 'elite' | 'tower' | 'gate' | 'boss' | 'arena' | 'expedition' | 'resonance' | 'artifact' | 'transcend' | 'cinema' | 'event' | 'home' | 'maze' | 'pinpull' | 'guildwar' | 'summit' | 'weapon' | 'pet' | 's2' | 's2le' | 'inst';

/**
 * db: mức phối so với độ to gốc (mọi âm sinh ra đã được chuẩn cùng độ to cảm nhận).
 * pri: 0..10, đầy chỗ thì âm ưu tiên thấp bị bỏ hoặc bị cắt trước.
 * max: số bản cùng lúc của riêng âm này. cool: hai lần phát cách nhau ít nhất chừng này giây, gần hơn thì gộp.
 * pv: lệch cao độ ngẫu nhiên tối đa (0,05 là 5%). follow: 'sim' đi theo tốc độ trận và slow-mo,
 * 'speed' chỉ theo x1 x2 x3 (cut-in chạy trên đồng hồ GSAP, không bị slow-mo), không có thì đứng yên.
 */
export interface SoundMeta {
  label: string;
  group: SoundGroup;
  db: number;
  pri: number;
  max: number;
  cool: number;
  pv: number;
  follow?: 'sim' | 'speed';
}

const hit = (label: string, db = -6): SoundMeta => ({ label, group: 'hit', db, pri: 4, max: 4, cool: 0.035, pv: 0.06, follow: 'sim' });
const shot = (label: string, db = -12): SoundMeta => ({ label, group: 'move', db, pri: 2, max: 3, cool: 0.05, pv: 0.07, follow: 'sim' });
const inst = (label: string): SoundMeta => ({ label, group: 'inst', db: 0, pri: 5, max: 8, cool: 0, pv: 0 });

export const SOUNDS = {
  // Đòn trúng theo loại chiêu (trường vfx của chiêu, xem battleSfx.ts).
  hit_slash: hit('Chém'),
  hit_pierce: hit('Đâm'),
  hit_blunt: hit('Đấm, đập'),
  hit_heavy: hit('Đập nặng', -4),
  hit_wood: hit('Gậy tre'),
  hit_magic: hit('Phép thuật', -7),
  hit_dark: hit('Phép tối', -6),
  hit_fire: hit('Lửa nổ', -6),
  hit_rock: hit('Đá ném trúng', -6),
  talk: { ...hit('Lải nhải (sóng âm)', -4), max: 1, cool: 0.3 },
  wind_gust: { ...hit('Gió quạt', -5), max: 1, cool: 0.3 },
  // Kiểu trúng đòn mới của VFX (HitType), xem HIT_FAMILY trong battleSfx.ts.
  hit_ice: hit('Băng vỡ', -7),
  hit_shock: hit('Sét giật', -7),
  hit_poison: hit('Độc sủi bọt', -7),
  hit_water: hit('Nước bắn', -6),
  hit_wind: hit('Gió chém', -6),
  hit_holy: hit('Ánh sáng thánh', -7),

  // Vung, bắn, niệm: nhỏ và ưu tiên thấp, trận dày thì bị bỏ trước.
  swing: { label: 'Vung nhẹ', group: 'move', db: -15, pri: 1, max: 3, cool: 0.05, pv: 0.08, follow: 'sim' },
  swing_heavy: { label: 'Vung nặng', group: 'move', db: -13, pri: 1, max: 3, cool: 0.05, pv: 0.08, follow: 'sim' },
  throw: { label: 'Ném', group: 'move', db: -12, pri: 2, max: 3, cool: 0.05, pv: 0.08, follow: 'sim' },
  cast_magic: { label: 'Niệm phép', group: 'move', db: -14, pri: 1, max: 2, cool: 0.06, pv: 0.05, follow: 'sim' },
  cast_fire: { label: 'Phóng lửa', group: 'move', db: -11, pri: 2, max: 2, cool: 0.06, pv: 0.06, follow: 'sim' },
  dash: { label: 'Lướt tới', group: 'move', db: -11, pri: 3, max: 2, cool: 0.06, pv: 0.06, follow: 'sim' },
  // Tiếng bắn đạn theo ProjectileKind (SHOT_SOUND trong battleSfx.ts). Nhỏ, ưu tiên thấp như vung.
  shot_orb: shot('Bắn cầu năng lượng'),
  shot_bow: shot('Dây cung bật', -11),
  shot_dart: shot('Phi tiêu vút'),
  shot_talisman: shot('Bùa phất'),
  shot_note: shot('Nốt nhạc bay', -13),
  shot_bolt: shot('Sét phóng', -10),
  shot_water: shot('Phụt nước'),
  shot_wave: shot('Sóng tỏa'),
  shot_blade: shot('Kiếm khí'),
  shot_skull: shot('Đầu lâu rít', -13),
  shot_star: shot('Sao lấp lánh', -13),
  shot_coin: shot('Búng đồng xu', -13),

  // Đòn lớn.
  crit: { label: 'Chí mạng', group: 'big', db: -3, pri: 7, max: 2, cool: 0.06, pv: 0.03, follow: 'sim' },
  dodge: { label: 'Né', group: 'big', db: -9, pri: 3, max: 2, cool: 0.06, pv: 0.07, follow: 'sim' },
  land: { label: 'Bị hất văng, rơi đất', group: 'big', db: -9, pri: 4, max: 3, cool: 0.05, pv: 0.07, follow: 'sim' },
  ko: { label: 'Hạ gục', group: 'big', db: -2, pri: 8, max: 2, cool: 0.08, pv: 0.04, follow: 'sim' },
  finisher: { label: 'Đòn kết liễu', group: 'big', db: 0, pri: 10, max: 1, cool: 1, pv: 0, follow: 'sim' },

  // Hỗ trợ và trạng thái.
  heal: { label: 'Hồi máu', group: 'support', db: -9, pri: 3, max: 2, cool: 0.08, pv: 0.02, follow: 'sim' },
  heal_big: { label: 'Hồi máu lớn, hồi sinh', group: 'support', db: -6, pri: 6, max: 1, cool: 0.2, pv: 0, follow: 'sim' },
  regen: { label: 'Hồi máu nội tại', group: 'support', db: -16, pri: 1, max: 1, cool: 0.25, pv: 0.02, follow: 'sim' },
  buff: { label: 'Tăng chỉ số', group: 'support', db: -11, pri: 3, max: 1, cool: 0.12, pv: 0.02, follow: 'sim' },
  shield: { label: 'Khiên', group: 'support', db: -8, pri: 4, max: 1, cool: 0.15, pv: 0.02, follow: 'sim' },
  stun: { label: 'Choáng', group: 'support', db: -9, pri: 4, max: 1, cool: 0.12, pv: 0.04, follow: 'sim' },
  silence: { label: 'Câm lặng', group: 'support', db: -10, pri: 4, max: 1, cool: 0.12, pv: 0.04, follow: 'sim' },
  resist: { label: 'Kháng', group: 'support', db: -11, pri: 3, max: 1, cool: 0.1, pv: 0.05, follow: 'sim' },
  formation: { label: 'Trận pháp, duyên kích hoạt', group: 'support', db: -8, pri: 7, max: 1, cool: 0.35, pv: 0, follow: 'speed' },
  eat: { label: 'Ăn cơm (bỏ lượt)', group: 'support', db: -7, pri: 5, max: 1, cool: 0.3, pv: 0.05, follow: 'sim' },
  // Sự kiện sim: trạng thái, đơn vị vào sân, pha boss, sóng quái.
  st_debuff: { label: 'Dính trạng thái xấu', group: 'support', db: -12, pri: 2, max: 1, cool: 0.15, pv: 0.05, follow: 'sim' },
  st_charm: { label: 'Mê hoặc', group: 'support', db: -10, pri: 4, max: 1, cool: 0.2, pv: 0.03, follow: 'sim' },
  st_taunt: { label: 'Khiêu khích', group: 'support', db: -10, pri: 4, max: 1, cool: 0.2, pv: 0.04, follow: 'sim' },
  st_stealth: { label: 'Ẩn thân', group: 'support', db: -11, pri: 3, max: 1, cool: 0.2, pv: 0.03, follow: 'sim' },
  st_dispel: { label: 'Xóa trạng thái', group: 'support', db: -11, pri: 3, max: 1, cool: 0.15, pv: 0.03, follow: 'sim' },
  st_drain: { label: 'Mất nộ', group: 'support', db: -12, pri: 2, max: 1, cool: 0.15, pv: 0.04, follow: 'sim' },
  dot: { label: 'Cháy, độc rỉ máu', group: 'support', db: -16, pri: 1, max: 2, cool: 0.12, pv: 0.08, follow: 'sim' },
  spawn: { label: 'Triệu hồi, bù nhìn hiện ra', group: 'support', db: -9, pri: 5, max: 2, cool: 0.1, pv: 0.05, follow: 'sim' },
  boss_phase: { label: 'Boss sang pha mới', group: 'big', db: -3, pri: 9, max: 1, cool: 1, pv: 0, follow: 'speed' },
  wave_start: { label: 'Sóng quái bắt đầu', group: 'big', db: -4, pri: 8, max: 1, cool: 1, pv: 0, follow: 'speed' },

  // Tuyệt kỹ.
  ult_charge: { label: 'Gồng tuyệt kỹ', group: 'ult', db: -7, pri: 7, max: 1, cool: 0.2, pv: 0, follow: 'sim' },
  ult_impact: { label: 'Tuyệt kỹ trúng', group: 'ult', db: -1, pri: 9, max: 2, cool: 0.15, pv: 0.03, follow: 'sim' },
  cutin_full: { label: 'Cut-in lớn', group: 'ult', db: -2, pri: 9, max: 1, cool: 0.5, pv: 0, follow: 'speed' },
  cutin_banner: { label: 'Băng tên chiêu', group: 'ult', db: -6, pri: 8, max: 1, cool: 0.3, pv: 0, follow: 'speed' },
  cutin_ur: { label: 'Cut-in tuyệt kỹ UR (dải son)', group: 'ult', db: -3, pri: 9, max: 1, cool: 0.5, pv: 0, follow: 'speed' },

  // Kết quả trận.
  win: { label: 'Thắng', group: 'result', db: -3, pri: 10, max: 1, cool: 1, pv: 0 },
  lose: { label: 'Thua (kèn buồn)', group: 'result', db: -3, pri: 10, max: 1, cool: 1, pv: 0 },

  // Giao diện.
  ui_click: { label: 'Bấm nút', group: 'ui', db: -12, pri: 6, max: 3, cool: 0.03, pv: 0.03 },
  ui_confirm: { label: 'Xác nhận', group: 'ui', db: -10, pri: 6, max: 2, cool: 0.05, pv: 0.01 },
  ui_back: { label: 'Quay lại', group: 'ui', db: -12, pri: 6, max: 2, cool: 0.05, pv: 0.01 },
  ui_reward: { label: 'Nhận vàng', group: 'ui', db: -7, pri: 7, max: 1, cool: 0.2, pv: 0 },

  // Màn Chiêu Mộ (gacha.ts). Đứng yên với tốc độ trận; thẻ bay không lệch ngẫu nhiên vì cao độ đi theo thứ tự thẻ.
  g_pull1: { label: 'Bấm quay 1 lượt', group: 'gacha', db: -7, pri: 7, max: 1, cool: 0.2, pv: 0 },
  g_pull10: { label: 'Bấm quay 10 lượt', group: 'gacha', db: -5, pri: 8, max: 1, cool: 0.3, pv: 0 },
  g_fly: { label: 'Thẻ bay vào chỗ', group: 'gacha', db: -11, pri: 5, max: 4, cool: 0.02, pv: 0 },
  g_flip_r: { label: 'Lật thẻ R', group: 'gacha', db: -9, pri: 6, max: 3, cool: 0.03, pv: 0.04 },
  g_flip_sr: { label: 'Lật thẻ SR', group: 'gacha', db: -7, pri: 7, max: 2, cool: 0.05, pv: 0.02 },
  g_ssr_charge: { label: 'Lấy đà trước khi lật SSR', group: 'gacha', db: -6, pri: 8, max: 1, cool: 0.2, pv: 0 },
  g_flip_ssr: { label: 'Lật thẻ SSR', group: 'gacha', db: -6, pri: 8, max: 1, cool: 0.2, pv: 0 },
  g_ssr: { label: 'SSR nổ trước cut-in', group: 'gacha', db: -2, pri: 9, max: 1, cool: 0.4, pv: 0 },
  g_flip_ur: { label: 'Lật thẻ UR (lửa, chiêng đồng)', group: 'gacha', db: -5, pri: 9, max: 1, cool: 0.3, pv: 0 },
  g_done: { label: 'Đóng màn lật thẻ', group: 'gacha', db: -10, pri: 6, max: 1, cool: 0.2, pv: 0 },

  // Màn Kho trang bị (equip.ts). Cường hóa không lệch ngẫu nhiên vì cao độ đi theo cấp khi giữ nút (6 đến 8 lần mỗi giây).
  eq_equip: { label: 'Mặc trang bị', group: 'equip', db: -9, pri: 6, max: 2, cool: 0.05, pv: 0.03 },
  eq_unequip: { label: 'Tháo trang bị', group: 'equip', db: -11, pri: 6, max: 2, cool: 0.05, pv: 0.03 },
  eq_enhance: { label: 'Cường hóa một cấp', group: 'equip', db: -9, pri: 7, max: 3, cool: 0.04, pv: 0 },
  eq_enhance_big: { label: 'Cường hóa mốc +5, +10, +15', group: 'equip', db: -4, pri: 8, max: 1, cool: 0.2, pv: 0 },
  eq_merge: { label: 'Hợp nhất 3 món', group: 'equip', db: -6, pri: 7, max: 1, cool: 0.2, pv: 0 },
  eq_dismantle: { label: 'Phân rã', group: 'equip', db: -8, pri: 6, max: 2, cool: 0.08, pv: 0.04 },
  eq_forge: { label: 'Rèn ra món phẩm thấp', group: 'equip', db: -8, pri: 7, max: 1, cool: 0.15, pv: 0 },
  eq_forge_high: { label: 'Rèn ra món Sử Thi', group: 'equip', db: -5, pri: 8, max: 1, cool: 0.2, pv: 0 },
  eq_forge_legend: { label: 'Rèn ra món Truyền Thuyết', group: 'equip', db: -3, pri: 9, max: 1, cool: 0.3, pv: 0 },

  // Màn Cửa hàng (shop.ts). Lớp lấp lánh theo bậc hiếm kêu chồng lên tiếng tiền, không lệch ngẫu nhiên vì cao độ theo bậc.
  shop_buy: { label: 'Mua một món (tiền rơi vào quầy)', group: 'shop', db: -8, pri: 7, max: 2, cool: 0.08, pv: 0.03 },
  shop_buy_many: { label: 'Mua nhiều lượt (đổ cả túi tiền)', group: 'shop', db: -7, pri: 7, max: 1, cool: 0.2, pv: 0.02 },
  shop_shine: { label: 'Lấp lánh món hiếm (bậc 3, 4)', group: 'shop', db: -10, pri: 7, max: 1, cool: 0.15, pv: 0 },
  shop_shine_gold: { label: 'Lấp lánh món bậc 5', group: 'shop', db: -7, pri: 8, max: 1, cool: 0.3, pv: 0 },
  shop_deny: { label: 'Thiếu tiền, hết lượt', group: 'shop', db: -9, pri: 6, max: 1, cool: 0.25, pv: 0.02 },
  shop_refresh: { label: 'Làm mới hàng (lật biển, xáo hàng)', group: 'shop', db: -8, pri: 6, max: 1, cool: 0.25, pv: 0.02 },
  shop_tab: { label: 'Đổi tab cửa hàng', group: 'shop', db: -13, pri: 5, max: 2, cool: 0.04, pv: 0.04 },

  // Màn Phó bản (shop.ts). Nhịp càn quét không lệch ngẫu nhiên vì cao độ đi theo thứ tự lượt.
  dg_sweep: { label: 'Một nhịp càn quét', group: 'dungeon', db: -10, pri: 6, max: 3, cool: 0.04, pv: 0 },
  dg_sweep_end: { label: 'Càn quét xong', group: 'dungeon', db: -8, pri: 7, max: 1, cool: 0.3, pv: 0 },
  dg_ticket: { label: 'Mua vé (xé và bấm vé)', group: 'dungeon', db: -8, pri: 6, max: 1, cool: 0.2, pv: 0.03 },
  dg_enter: { label: 'Vào phó bản', group: 'dungeon', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0 },

  // Phó bản Tinh Anh (elite.ts). Sao và nhịp càn quét không lệch ngẫu nhiên vì cao độ đi theo thứ tự.
  el_star: { label: 'Sao đạt hiện ra', group: 'elite', db: -8, pri: 7, max: 3, cool: 0.05, pv: 0 },
  el_star_full: { label: 'Đủ 3 sao (lấp lánh thêm)', group: 'elite', db: -9, pri: 7, max: 1, cool: 0.3, pv: 0 },
  el_star_off: { label: 'Sao không đạt (tắt nhẹ)', group: 'elite', db: -13, pri: 6, max: 3, cool: 0.05, pv: 0 },
  el_chest: { label: 'Nhận rương sao', group: 'elite', db: -6, pri: 8, max: 1, cool: 0.4, pv: 0 },
  el_sweep: { label: 'Một nhịp càn quét Tinh Anh', group: 'elite', db: -10, pri: 6, max: 3, cool: 0.04, pv: 0 },
  el_sweep_end: { label: 'Càn quét Tinh Anh xong', group: 'elite', db: -8, pri: 7, max: 1, cool: 0.3, pv: 0 },
  el_rule: { label: 'Bảng luật biến đổi hiện lên', group: 'elite', db: -9, pri: 7, max: 1, cool: 0.5, pv: 0 },
  el_enter: { label: 'Vào trận Tinh Anh', group: 'elite', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0 },

  // Tháp Thiên Thư và Thử Thách Trận Pháp (tower.ts). Lên tầng không lệch ngẫu nhiên vì cao độ đi theo tầng.
  tw_floor: { label: 'Lên tầng mới', group: 'tower', db: -7, pri: 7, max: 1, cool: 0.3, pv: 0 },
  tw_chest_land: { label: 'Tầng mốc: rương rơi xuống, rung', group: 'tower', db: -7, pri: 7, max: 1, cool: 0.4, pv: 0 },
  tw_chest_open: { label: 'Tầng mốc: rương bật mở', group: 'tower', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0 },
  pz_submit: { label: 'Nộp cách xếp câu đố', group: 'tower', db: -8, pri: 7, max: 1, cool: 0.3, pv: 0.02 },
  pz_solved: { label: 'Câu đố giải được (đóng dấu)', group: 'tower', db: -6, pri: 8, max: 1, cool: 0.5, pv: 0 },
  pz_fail: { label: 'Câu đố chưa giải được', group: 'tower', db: -10, pri: 6, max: 1, cool: 0.5, pv: 0 },

  // Giữ Cổng Thiên Thư (gate.ts). Còi sóng không theo tốc độ trận (cao độ đã tính theo sóng). Cổng trúng đòn có bộ giới hạn
  // riêng trong gate.ts (một tiếng mỗi 0,16 giây, cao độ luân phiên), ở đây chỉ thêm lệch nhẹ.
  gt_horn: { label: 'Còi sóng (tù và trầm)', group: 'gate', db: -5, pri: 8, max: 1, cool: 0.8, pv: 0 },
  gt_horn_boss: { label: 'Còi sóng boss (trống dồn, tù và hai lần)', group: 'gate', db: -3, pri: 9, max: 1, cool: 1.5, pv: 0 },
  gt_gong: { label: 'Chiêng lớn sóng cuối', group: 'gate', db: -4, pri: 9, max: 1, cool: 1, pv: 0 },
  gt_hit: { label: 'Cổng trúng đòn (bìa sách gỗ bị nện)', group: 'gate', db: -10, pri: 4, max: 2, cool: 0.1, pv: 0.03, follow: 'sim' },
  gt_crack: { label: 'Cổng nứt thêm (gỗ răng rắc)', group: 'gate', db: -7, pri: 6, max: 1, cool: 0.5, pv: 0.02 },
  gt_broken: { label: 'Cổng vỡ (gỗ gãy, sách đổ, giấy bay)', group: 'gate', db: -2, pri: 10, max: 1, cool: 2, pv: 0 },
  gt_clear: { label: 'Dọn xong một sóng', group: 'gate', db: -9, pri: 6, max: 1, cool: 0.5, pv: 0 },
  gt_enter: { label: 'Vào trận Giữ Cổng', group: 'gate', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0 },
  gt_pick: { label: 'Chọn độ khó', group: 'gate', db: -11, pri: 6, max: 2, cool: 0.05, pv: 0 },
  gt_record: { label: 'Kỷ lục mới', group: 'gate', db: -5, pri: 8, max: 1, cool: 0.8, pv: 0 },

  // Săn Boss (boss.ts). Tiếng riêng của từng boss (gầm, kêu, gỗ) chọn biến thể theo BOSS_VOICE. Đòn lớn có bộ giới hạn
  // riêng trong boss.ts (một tiếng mỗi 0,6 giây), mõ đếm giờ gõ dồn tới 3 tiếng mỗi giây nên cho 3 bản.
  bs_enter: { label: 'Vào trận Săn Boss (trống, chiêng, tù và)', group: 'boss', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0 },
  bs_appear: { label: 'Boss xuất hiện (trống dồn, chiêng lớn)', group: 'boss', db: -3, pri: 9, max: 1, cool: 1.5, pv: 0 },
  bs_roar: { label: 'Boss gầm (hổ, giật lag, khàn có tiếng phì)', group: 'boss', db: -4, pri: 8, max: 1, cool: 0.8, pv: 0 },
  bs_cry: { label: 'Đại Bàng Tinh kêu (đập cánh, rít khàn)', group: 'boss', db: -5, pri: 8, max: 1, cool: 0.8, pv: 0 },
  bs_creak: { label: 'Boss gỗ (bánh xe kéo lùi, chốt rút và ghế kéo)', group: 'boss', db: -5, pri: 8, max: 1, cool: 0.8, pv: 0 },
  bs_count: { label: 'Thằng Đếm Người (mõ đếm, phách chốt sổ)', group: 'boss', db: -6, pri: 8, max: 1, cool: 0.8, pv: 0 },
  bs_phase: { label: 'Boss sang pha (chiêng, trống nặng)', group: 'boss', db: -4, pri: 9, max: 1, cool: 1, pv: 0 },
  bs_rage: { label: 'Boss nổi điên (trống dồn gấp, chiêng đôi, tù và gắt)', group: 'boss', db: -2, pri: 10, max: 1, cool: 2, pv: 0 },
  bs_slam: { label: 'Đòn lớn của boss chạm đội ta', group: 'boss', db: -6, pri: 7, max: 3, cool: 0.3, pv: 0.03, follow: 'sim' },
  bs_milestone: { label: 'Vượt mốc phần trăm (khánh, đàn tranh)', group: 'boss', db: -7, pri: 8, max: 2, cool: 0.15, pv: 0 },
  bs_tick: { label: 'Mõ đếm 10 giây cuối', group: 'boss', db: -9, pri: 7, max: 3, cool: 0.05, pv: 0 },
  bs_timeup: { label: 'Hết giờ (chiêng, tù và thu quân)', group: 'boss', db: -4, pri: 9, max: 1, cool: 2, pv: 0 },
  bs_kill: { label: 'Boss gục (đổ sập, chiêng, trống thắng)', group: 'boss', db: -1, pri: 10, max: 1, cool: 2, pv: 0 },
  bs_record: { label: 'Kỷ lục mới Săn Boss', group: 'boss', db: -5, pri: 8, max: 1, cool: 0.8, pv: 0 },

  // Đấu trường (arena.ts). Cao độ và độ to của điểm, lên hạng tính trong arena.ts nên không lệch ngẫu nhiên.
  ar_enter: { label: 'Khiêu chiến (phách, trống, kèn bầu hất)', group: 'arena', db: -6, pri: 8, max: 1, cool: 0.4, pv: 0 },
  ar_versus: { label: 'Màn VS (hai dải giấy vào, dấu VS đóng xuống)', group: 'arena', db: -4, pri: 9, max: 1, cool: 1, pv: 0 },
  ar_refresh: { label: 'Làm mới đối thủ (lật giấy)', group: 'arena', db: -9, pri: 6, max: 1, cool: 0.25, pv: 0.02 },
  ar_pt_up: { label: 'Điểm cộng (đàn tranh rải lên)', group: 'arena', db: -7, pri: 7, max: 1, cool: 0.3, pv: 0 },
  ar_pt_big: { label: 'Điểm cộng lớn (chiêng nhỏ, chuông)', group: 'arena', db: -9, pri: 7, max: 1, cool: 0.3, pv: 0 },
  ar_pt_down: { label: 'Điểm trừ (đàn tranh rải xuống, trống trầm)', group: 'arena', db: -9, pri: 7, max: 1, cool: 0.3, pv: 0 },
  ar_rank_roll: { label: 'Lên hạng: trống dồn trước (từ Vàng)', group: 'arena', db: -6, pri: 8, max: 1, cool: 1, pv: 0 },
  ar_rank: { label: 'Lên hạng (trống, phách, kèn bầu, đàn tranh)', group: 'arena', db: -3, pri: 9, max: 1, cool: 1, pv: 0 },
  ar_rank_gong: { label: 'Lên hạng cao: chiêng lớn (từ Kim Cương)', group: 'arena', db: -5, pri: 9, max: 1, cool: 1, pv: 0 },
  ar_season: { label: 'Mở thư thưởng mùa (bóc dấu, mở giấy, chuông)', group: 'arena', db: -6, pri: 8, max: 1, cool: 0.8, pv: 0 },

  // Đi Công Tác, Cộng Hưởng, Bảo Vật, Siêu Việt (expedition.ts). Cao độ theo cấp, bậc, số lượt tính trong expedition.ts nên
  // không lệch ngẫu nhiên; chiêu Siêu Việt trong trận theo tốc độ trận, nhỏ hơn tiếng đòn.
  ex_send: { label: 'Gửi đi công tác (đóng dấu giấy giao việc)', group: 'expedition', db: -7, pri: 7, max: 1, cool: 0.3, pv: 0.02 },
  ex_claim: { label: 'Nhận về (túi quà, xu, đàn tranh)', group: 'expedition', db: -7, pri: 7, max: 1, cool: 0.2, pv: 0 },
  ex_claim_more: { label: 'Nhận hết nhiều lượt: xu đổ dày, đàn rải', group: 'expedition', db: -9, pri: 7, max: 1, cool: 0.2, pv: 0 },
  ex_claim_big: { label: 'Nhận hết từ 3 lượt: trống, chiêng nhỏ, chuông', group: 'expedition', db: -8, pri: 7, max: 1, cool: 0.4, pv: 0 },
  ex_refresh: { label: 'Đổi bảng đơn (lật giấy đôi)', group: 'expedition', db: -9, pri: 6, max: 1, cool: 0.25, pv: 0.02 },
  ex_pick: { label: 'Chọn tướng gửi đi (mõ gõ nhẹ)', group: 'expedition', db: -12, pri: 6, max: 2, cool: 0.04, pv: 0.02 },
  rs_place: { label: 'Đặt vào ô Cộng Hưởng (cấp vọt lên, đàn rải lên)', group: 'resonance', db: -7, pri: 7, max: 1, cool: 0.2, pv: 0 },
  rs_remove: { label: 'Gỡ khỏi ô Cộng Hưởng', group: 'resonance', db: -10, pri: 6, max: 1, cool: 0.15, pv: 0.02 },
  bv_unlock: { label: 'Mở Bảo Vật (hộp gỗ, chiêng, chuông)', group: 'artifact', db: -5, pri: 8, max: 1, cool: 0.6, pv: 0 },
  bv_up: { label: 'Nâng cấp Bảo Vật (mõ, khánh, đàn tranh)', group: 'artifact', db: -8, pri: 7, max: 2, cool: 0.08, pv: 0 },
  bv_tier: { label: 'Bảo Vật mốc cấp 5 (chiêng nhỏ, đàn rải)', group: 'artifact', db: -7, pri: 8, max: 1, cool: 0.4, pv: 0 },
  bv_max: { label: 'Bảo Vật cấp tối đa (trống đôi, chiêng lớn, kèn bầu)', group: 'artifact', db: -5, pri: 8, max: 1, cool: 0.8, pv: 0 },
  sv_roll: { label: 'Siêu Việt bậc 1: trống dồn trước', group: 'transcend', db: -6, pri: 8, max: 1, cool: 1, pv: 0 },
  sv_open: { label: 'Siêu Việt bậc 1: mở chiêu thứ 4', group: 'transcend', db: -3, pri: 9, max: 1, cool: 1.5, pv: 0 },
  sv_up: { label: 'Siêu Việt bậc 2 tới 5', group: 'transcend', db: -4, pri: 9, max: 1, cool: 1, pv: 0 },
  sv_gong: { label: 'Siêu Việt: chiêng lớn (bậc 1 và 5)', group: 'transcend', db: -5, pri: 9, max: 1, cool: 1, pv: 0 },
  sv_cast: { label: 'Chiêu Siêu Việt tung trong trận', group: 'transcend', db: -10, pri: 5, max: 2, cool: 0.2, pv: 0.03, follow: 'sim' },
  tm_cast: { label: 'Chiêu Thiên Mệnh (UR) tung trong trận, lớp thêm', group: 'transcend', db: -12, pri: 5, max: 2, cool: 0.2, pv: 0.02, follow: 'sim' },
  cn_enter: { label: 'Vào Rạp (kéo rèm nhung, máy chiếu quay)', group: 'cinema', db: -8, pri: 7, max: 1, cool: 0.4, pv: 0 },
  cn_exit: { label: 'Thoát Rạp (máy chiếu dừng, rèm khép)', group: 'cinema', db: -10, pri: 7, max: 1, cool: 0.4, pv: 0 },
  cn_rec: { label: 'Bắt đầu quay (máy quay lách cách)', group: 'cinema', db: -9, pri: 8, max: 1, cool: 0.3, pv: 0 },
  cn_rec_done: { label: 'Quay xong (cuộn phim dừng, mõ, khánh)', group: 'cinema', db: -8, pri: 7, max: 1, cool: 0.3, pv: 0 },
  cn_caption: { label: 'Caption cuối trận (nét cọ, mõ nhẹ)', group: 'cinema', db: -10, pri: 6, max: 1, cool: 0.3, pv: 0.02 },
  cn_stamp: { label: 'Tuyệt đối điện ảnh: dấu son, chiêng nhỏ, khánh', group: 'cinema', db: -6, pri: 8, max: 1, cool: 1, pv: 0 },
  cn_flawless: { label: 'Tuyệt đối điện ảnh: nét cọ, đàn tranh rải', group: 'cinema', db: -7, pri: 8, max: 1, cool: 1, pv: 0 },
  cn_shared: { label: 'Chia sẻ, lưu clip xong', group: 'cinema', db: -8, pri: 7, max: 1, cool: 0.4, pv: 0 },
  ev_claim: { label: 'Nhận mốc sự kiện (mõ, chuông nhỏ)', group: 'event', db: -9, pri: 6, max: 2, cool: 0.08, pv: 0.02 },
  ev_buy: { label: 'Đổi cửa hàng sự kiện (đồng xu)', group: 'event', db: -10, pri: 6, max: 2, cool: 0.06, pv: 0.03 },
  ev_pass: { label: 'Nhận ô pass (phách, đàn tranh)', group: 'event', db: -9, pri: 6, max: 1, cool: 0.06, pv: 0.02 },
  ev_pass_more: { label: 'Nhận nhiều ô pass: dòng xu, đàn rải', group: 'event', db: -10, pri: 6, max: 1, cool: 0.1, pv: 0 },
  ev_pass_level: { label: 'Lên cấp pass (phách đôi, đàn tranh, chiêng nhỏ)', group: 'event', db: -8, pri: 7, max: 1, cool: 0.3, pv: 0 },
  ev_topup: { label: 'Mua gói xong (mõ, chiêng nhỏ ấm)', group: 'event', db: -8, pri: 8, max: 1, cool: 0.5, pv: 0 },
  ev_vip: { label: 'Lên VIP (phách, đàn tranh rải)', group: 'event', db: -8, pri: 8, max: 1, cool: 0.3, pv: 0 },
  ev_vip_big: { label: 'VIP cấp cao: trống mềm, chiêng nhỏ, khánh', group: 'event', db: -8, pri: 8, max: 1, cool: 0.5, pv: 0 },
  ev_daily: { label: 'Nhận kim cương ngày (xu, khánh)', group: 'event', db: -9, pri: 6, max: 1, cool: 0.15, pv: 0.02 },
  // Màn Nhà Sơn Thủy, màn chào, Bảng thông báo (audio/home.ts).
  hm_pin: { label: 'Chạm ghim công trình (dấu triện gỗ, đàn tranh)', group: 'home', db: -11, pri: 5, max: 2, cool: 0.06, pv: 0.01 },
  hm_locked: { label: 'Chạm công trình còn sương (mõ trầm, gió)', group: 'home', db: -12, pri: 5, max: 1, cool: 0.15, pv: 0.02 },
  hm_unlock_pop: { label: 'Popup mở khóa (cuộn giấy, phách, khánh)', group: 'home', db: -9, pri: 7, max: 1, cool: 0.4, pv: 0 },
  hm_mist: { label: 'Sương tan khi mở khóa (gió, chuông gió, đàn tranh)', group: 'home', db: -8, pri: 7, max: 1, cool: 0.6, pv: 0 },
  nt_open: { label: 'Mở Bảng thông báo (cuộn lụa trải)', group: 'home', db: -10, pri: 6, max: 1, cool: 0.2, pv: 0 },
  nt_close: { label: 'Đóng Bảng thông báo (cuộn lụa cuộn lại)', group: 'home', db: -12, pri: 5, max: 1, cool: 0.2, pv: 0 },
  nt_tab: { label: 'Lật tab thông báo (giấy dó, phách nhỏ)', group: 'home', db: -12, pri: 5, max: 1, cool: 0.05, pv: 0.03 },
  tt_tap: { label: 'Chạm để bắt đầu (chuông gió, khánh)', group: 'home', db: -10, pri: 6, max: 1, cool: 0.4, pv: 0 },
  tt_start: { label: 'Vào game (gió vén mây, chiêng nhỏ, đàn tranh)', group: 'home', db: -8, pri: 8, max: 1, cool: 0.8, pv: 0 },
  // Mê Cung (audio/maze.ts).
  mz_open: { label: 'Mở ô Mê Cung (nét cọ, bước đá, đàn tranh)', group: 'maze', db: -10, pri: 6, max: 2, cool: 0.08, pv: 0 },
  mz_card: { label: 'Thẻ di vật lật', group: 'maze', db: -11, pri: 6, max: 3, cool: 0.05, pv: 0.02 },
  mz_relic: { label: 'Nhận di vật (dấu son, khánh, chuông rải)', group: 'maze', db: -7, pri: 8, max: 1, cool: 0.3, pv: 0 },
  mz_relic_rare: { label: 'Di vật hiếm (chiêng nhỏ, gió vén)', group: 'maze', db: -9, pri: 7, max: 1, cool: 0.5, pv: 0 },
  mz_spring: { label: 'Suối hồi (nước róc rách, chuông gió)', group: 'maze', db: -8, pri: 7, max: 1, cool: 0.6, pv: 0 },
  mz_chest: { label: 'Rương Mê Cung (chốt gỗ, xu rơi)', group: 'maze', db: -7, pri: 7, max: 1, cool: 0.4, pv: 0 },

  // Rút Chốt (audio/pinpull.ts). Thắng, thua dùng lại pz_solved, pz_fail của Câu đố.
  pp_pin: { label: 'Rút chốt (thanh gỗ trượt, bật ra)', group: 'pinpull', db: -8, pri: 7, max: 2, cool: 0.05, pv: 0.03 },
  pp_coin: { label: 'Vàng về tay tướng', group: 'pinpull', db: -14, pri: 5, max: 4, cool: 0.045, pv: 0.02 },
  pp_hiss: { label: 'Dung nham gặp nước (xèo hơi)', group: 'pinpull', db: -13, pri: 5, max: 2, cool: 0.16, pv: 0.06 },
  pp_squash: { label: 'Quái hay tướng gục (bẹp)', group: 'pinpull', db: -8, pri: 7, max: 2, cool: 0.12, pv: 0.05 },

  // Bang chiến (audio/guildwar.ts).
  gw_drum: { label: 'Trống ra trận (trống dồn, tù và)', group: 'guildwar', db: -5, pri: 8, max: 1, cool: 1, pv: 0 },
  gw_star: { label: 'Lấy sao (dấu son, chuông sao)', group: 'guildwar', db: -8, pri: 7, max: 3, cool: 0.05, pv: 0 },
  gw_star_full: { label: 'Đủ 3 sao (chiêng, kèn bầu)', group: 'guildwar', db: -7, pri: 8, max: 1, cool: 0.6, pv: 0 },
  gw_win: { label: 'Thắng tuần Bang chiến', group: 'guildwar', db: -4, pri: 10, max: 1, cool: 2, pv: 0 },
  gw_lose: { label: 'Thua tuần Bang chiến (tù và hụt hơi)', group: 'guildwar', db: -4, pri: 10, max: 1, cool: 2, pv: 0 },

  // Giải Đỉnh Cao (audio/summit.ts).
  sm_fanfare: { label: 'Kèn mở chung kết (trống chầu dồn, kèn bầu, chiêng)', group: 'summit', db: -5, pri: 9, max: 1, cool: 2, pv: 0 },
  sm_stage: { label: 'Lên vòng mới (dấu son, khánh)', group: 'summit', db: -8, pri: 7, max: 1, cool: 0.3, pv: 0 },
  sm_bet: { label: 'Đặt dự đoán (xu rơi vào ống tre)', group: 'summit', db: -9, pri: 6, max: 2, cool: 0.08, pv: 0.03 },
  sm_predict_win: { label: 'Đoán trúng (xu reo, chuông rải lên)', group: 'summit', db: -7, pri: 8, max: 1, cool: 0.5, pv: 0 },
  sm_predict_lose: { label: 'Đoán trật (mõ lạc, kèn bầu xìu)', group: 'summit', db: -8, pri: 7, max: 1, cool: 0.5, pv: 0 },
  sm_champion: { label: 'Vô địch tuần (chiêng lớn, kèn bầu, trống)', group: 'summit', db: -4, pri: 10, max: 1, cool: 3, pv: 0 },

  // Binh Khí Bản Mệnh và Thiên Phú (audio/weapon.ts).
  wp_forge: { label: 'Rèn Binh Khí một cấp (búa gõ đe, tia lửa)', group: 'weapon', db: -9, pri: 6, max: 2, cool: 0.06, pv: 0.02 },
  wp_unlock: { label: 'Thức tỉnh Binh Khí (rút kiếm khỏi vỏ, khánh, trống)', group: 'weapon', db: -6, pri: 9, max: 1, cool: 1.5, pv: 0 },
  wp_mile_10: { label: 'Binh Khí lên +10 (búa nặng, chuông quãng năm)', group: 'weapon', db: -7, pri: 8, max: 1, cool: 0.8, pv: 0 },
  wp_mile_20: { label: 'Binh Khí lên +20 (nhúng nước, kiếm ngân, kèn bầu)', group: 'weapon', db: -6, pri: 9, max: 1, cool: 1, pv: 0 },
  wp_mile_30: { label: 'Binh Khí lên +30 (trống chầu, chiêng, kiếm ngân dài)', group: 'weapon', db: -5, pri: 10, max: 1, cool: 1.5, pv: 0 },
  wp_talent_pick: { label: 'Chọn nút Thiên Phú (dấu son, khánh)', group: 'weapon', db: -9, pri: 6, max: 2, cool: 0.08, pv: 0 },
  wp_talent_reset: { label: 'Đặt lại Thiên Phú (dấu rơi lách cách, gió cuốn ngược)', group: 'weapon', db: -8, pri: 7, max: 1, cool: 0.6, pv: 0 },

  // Linh Thú (audio/pet.ts, packages/data/src/pets.json). Tiếng trận theo tốc độ trận, chạm chiêu to hơn lấy đà.
  pt_ho_in: { label: 'Hổ ra trận (gầm ngắn, chân dậm)', group: 'pet', db: -10, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_ho_cast: { label: 'Hổ lấy đà (gừ trầm dâng)', group: 'pet', db: -11, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_ho_hit: { label: 'Hổ gầm chạm chiêu (gầm vang, đất rung)', group: 'pet', db: -7, pri: 8, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_dieu_in: { label: 'Thần Điêu ra trận (rít cao, vỗ cánh)', group: 'pet', db: -11, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_dieu_cast: { label: 'Thần Điêu lấy đà (gió cuốn lên)', group: 'pet', db: -11, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_dieu_hit: { label: 'Thần Điêu chạm chiêu (rít, cuồng phong)', group: 'pet', db: -8, pri: 8, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_coc_in: { label: 'Cóc ra trận (ộp ộp)', group: 'pet', db: -10, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_coc_cast: { label: 'Cóc lấy đà (phồng má, ộp kéo dài)', group: 'pet', db: -11, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_coc_hit: { label: 'Cóc chạm chiêu (mưa xu leng keng)', group: 'pet', db: -8, pri: 8, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_cho_in: { label: 'Hao Thiên Khuyển ra trận (sủa hai tiếng)', group: 'pet', db: -10, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_cho_cast: { label: 'Hao Thiên Khuyển lấy đà (hú vang)', group: 'pet', db: -11, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_cho_hit: { label: 'Hao Thiên Khuyển chạm chiêu (sủa vang, cắn phập)', group: 'pet', db: -8, pri: 8, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_rua_in: { label: 'Kim Quy ra trận (gõ mai cốc cốc)', group: 'pet', db: -10, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_rua_cast: { label: 'Kim Quy lấy đà (mai ngân trầm)', group: 'pet', db: -11, pri: 6, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_rua_hit: { label: 'Kim Quy chạm chiêu (vòm khiên ngân)', group: 'pet', db: -8, pri: 8, max: 1, cool: 0.3, pv: 0.03, follow: 'sim' },
  pt_ui_feed: { label: 'Cho Linh Thú ăn (nhai rộp rộp, ực)', group: 'pet', db: -10, pri: 5, max: 2, cool: 0.08, pv: 0.02 },
  pt_ui_level: { label: 'Linh Thú lên cấp (chuông nhỏ đi lên)', group: 'pet', db: -9, pri: 6, max: 2, cool: 0.12, pv: 0.02 },
  pt_ui_star: { label: 'Linh Thú lên sao (khánh, chuông rải, trống)', group: 'pet', db: -7, pri: 8, max: 2, cool: 0.8, pv: 0.02 },
  pt_ui_hatch: { label: 'Trứng nứt (rắc vỏ)', group: 'pet', db: -9, pri: 6, max: 2, cool: 0.1, pv: 0.02 },
  pt_ui_hatch_open: { label: 'Trứng nở (vỏ bung, chuông reo)', group: 'pet', db: -7, pri: 8, max: 2, cool: 0.8, pv: 0.02 },
  pt_ui_collect: { label: 'Nhận ổ (xu rơi vào giỏ)', group: 'pet', db: -9, pri: 6, max: 2, cool: 0.15, pv: 0.02 },

  // Mùa 2 (audio/season2.ts). Chiêu riêng 5 tướng và 6 quái: BattleSfx tự phát theo id chiêu (SKILL_SOUND) và theo id
  // quái khi đổi pha (PHASE_SOUND), chồng lên tiếng họ âm chung nên nhỏ hơn âm trúng chung; tiếng pha boss thay boss_phase.
  s2_hng_lantern: { label: 'Hằng Nga: đèn lồng trăng đung đưa (đòn thường)', group: 's2', db: -13, pri: 3, max: 2, cool: 0.12, pv: 0.03, follow: 'sim' },
  s2_hng_moon: { label: 'Hằng Nga: Trăng Rằm, nền ngân và chuông trăng rải (tuyệt kỹ)', group: 's2', db: -8, pri: 7, max: 1, cool: 0.6, pv: 0, follow: 'sim' },
  s2_hng_pestle: { label: 'Thỏ Ngọc giã thuốc: chày gỗ, cối đá (Siêu Việt)', group: 's2', db: -9, pri: 6, max: 1, cool: 0.5, pv: 0.02, follow: 'sim' },
  s2_tcb_whisk: { label: 'Thân Công Báo: phất trần vụt (đòn thường)', group: 's2', db: -13, pri: 3, max: 2, cool: 0.12, pv: 0.04, follow: 'sim' },
  s2_tcb_pitch: { label: 'Thân Công Báo: rao mời chào qua loa (tuyệt kỹ)', group: 's2', db: -7, pri: 7, max: 1, cool: 0.8, pv: 0, follow: 'sim' },
  s2_tcb_rank: { label: 'Thân Công Báo: lên hạng kim cương (Siêu Việt)', group: 's2', db: -9, pri: 6, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_tbk_tap: { label: 'Thái Bạch Kim Tinh: phất trần gõ bàn (đòn thường)', group: 's2', db: -13, pri: 3, max: 2, cool: 0.12, pv: 0.04, follow: 'sim' },
  s2_tbk_letter: { label: 'Thái Bạch Kim Tinh: thư mời bay (tuyệt kỹ)', group: 's2', db: -8, pri: 6, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_tbk_stamp: { label: 'Thái Bạch Kim Tinh: thư tới tay, đóng mộc', group: 's2', db: -11, pri: 5, max: 1, cool: 0.3, pv: 0.02, follow: 'sim' },
  s2_otao_pot: { label: 'Ông Táo: đũa cả gõ nồi (đòn thường)', group: 's2', db: -12, pri: 3, max: 2, cool: 0.1, pv: 0.03, follow: 'sim' },
  s2_otao_rise: { label: 'Ông Táo: cá chép cuộn nước lấy đà (tuyệt kỹ)', group: 's2', db: -10, pri: 6, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_otao_splash: { label: 'Ông Táo: cá chép quật nước (tuyệt kỹ trúng)', group: 's2', db: -6, pri: 7, max: 1, cool: 0.5, pv: 0.02, follow: 'sim' },
  s2_otao_ledger: { label: 'Ông Táo: lật sổ báo cáo cuối năm (Siêu Việt)', group: 's2', db: -9, pri: 6, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_dhdn_abacus: { label: 'Đại Hiệp Đòi Nợ: bàn tính lách cách', group: 's2', db: -13, pri: 3, max: 2, cool: 0.15, pv: 0.04, follow: 'sim' },
  s2_dhdn_knock: { label: 'Đại Hiệp Đòi Nợ: gõ cửa cộc cộc', group: 's2', db: -12, pri: 3, max: 2, cool: 0.12, pv: 0.03, follow: 'sim' },
  s2_tbtc_yawn: { label: 'Thiên Binh Tăng Ca: ngáp dài', group: 's2', db: -12, pri: 2, max: 1, cool: 1.2, pv: 0.05, follow: 'sim' },
  s2_ttcc_beep: { label: 'Thiên Tướng Chấm Công: máy chấm công bíp', group: 's2', db: -14, pri: 2, max: 2, cool: 0.15, pv: 0, follow: 'sim' },
  s2_ttcc_late: { label: 'Thiên Tướng Chấm Công: chấm đi muộn (bíp lỗi)', group: 's2', db: -10, pri: 5, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_tbcn_pop: { label: 'Thông Báo Cập Nhật: hộp thoại nảy', group: 's2', db: -13, pri: 3, max: 2, cool: 0.12, pv: 0.04, follow: 'sim' },
  s2_nien_roar: { label: 'Niên Thú: gầm đầu năm', group: 's2', db: -6, pri: 8, max: 1, cool: 0.8, pv: 0.02, follow: 'sim' },
  s2_nien_drum: { label: 'Niên Thú: trống lân, chập chõa', group: 's2', db: -6, pri: 8, max: 1, cool: 1, pv: 0, follow: 'sim' },
  s2_ogtn_bells: { label: 'Ông Già Tuyết Hàng Nhái: lục lạc lệch tông', group: 's2', db: -12, pri: 3, max: 1, cool: 0.3, pv: 0.02, follow: 'sim' },
  s2_ogtn_hoho: { label: 'Ông Già Tuyết Hàng Nhái: hô hô hô lạc giọng', group: 's2', db: -7, pri: 7, max: 1, cool: 0.8, pv: 0, follow: 'sim' },
  s2_bcn2_dl: { label: 'Bản Cập Nhật 2: tiếng tải (đòn thường)', group: 's2', db: -13, pri: 3, max: 1, cool: 0.2, pv: 0.02, follow: 'sim' },
  s2_bcn2_notify: { label: 'Bản Cập Nhật 2: chuông thông báo (tuyệt kỹ)', group: 's2', db: -8, pri: 6, max: 1, cool: 0.4, pv: 0, follow: 'sim' },
  s2_bcn2_p0: { label: 'Bản Cập Nhật 2 pha 0: Đang Tải 99% (khởi động, kẹt ở 99)', group: 's2', db: -6, pri: 8, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_bcn2_p1: { label: 'Bản Cập Nhật 2 pha 1: Cân Bằng Lại (cài bản vá, tiếng giảm sức mạnh)', group: 's2', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_bcn2_p2: { label: 'Bản Cập Nhật 2 pha 2: Sự Kiện Giới Hạn (kèn sự kiện, xu, đồng hồ)', group: 's2', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  s2_bcn2_p3: { label: 'Bản Cập Nhật 2 pha 3: Hoàn Tác (tua ngược, bíp lỗi)', group: 's2', db: -5, pri: 8, max: 1, cool: 0.5, pv: 0, follow: 'sim' },
  // Lễ Ông Táo và stunt Gỡ Quảng Cáo (audio/season2.ts ongTaoSfx, adStuntSfx). Âm giao diện, không theo tốc độ trận.
  s2_ot_open: { label: 'Lễ Ông Táo: mở sự kiện (nước chảy, cá chép quẫy, khánh)', group: 's2le', db: -9, pri: 6, max: 1, cool: 0.6, pv: 0 },
  s2_ot_coin: { label: 'Lễ Ông Táo: nhận Xu Cá Chép (xu rơi, giọt nước)', group: 's2le', db: -10, pri: 5, max: 2, cool: 0.08, pv: 0.02 },
  s2_ot_page: { label: 'Lễ Ông Táo: đủ một trang báo cáo (lật trang, đóng mộc, khánh)', group: 's2le', db: -9, pri: 6, max: 1, cool: 0.4, pv: 0 },
  s2_ot_send: { label: 'Lễ Ông Táo: tiễn Táo về trời (cá chép vọt lên, chiêng, chuông rải)', group: 's2le', db: -7, pri: 8, max: 1, cool: 1.5, pv: 0 },
  s2_ad_popup: { label: 'Gỡ Quảng Cáo: hộp thoại Thông Báo Cập Nhật nhảy ra', group: 's2le', db: -10, pri: 5, max: 1, cool: 0.4, pv: 0 },
  s2_ad_later: { label: 'Gỡ Quảng Cáo: bấm Để sau (hộp thoại tắt, kim cương)', group: 's2le', db: -10, pri: 5, max: 1, cool: 0.3, pv: 0 },
  s2_ad_tear: { label: 'Gỡ Quảng Cáo: gỡ một biển (ván kẽo kẹt, đinh bật, rơi bộp)', group: 's2le', db: -8, pri: 6, max: 2, cool: 0.15, pv: 0.03 },
  s2_ad_clear: { label: 'Gỡ Quảng Cáo: cả máy chủ gỡ xong (biển đổ, trống, chiêng)', group: 's2le', db: -6, pri: 8, max: 1, cool: 2, pv: 0 },

  // Nhạc cụ cho nhạc nền (music.ts phát, không gọi trực tiếp).
  inst_kick: inst('Trống kick'),
  inst_taiko: inst('Trống cái'),
  inst_snare: inst('Trống snare'),
  inst_clap: inst('Vỗ tay'),
  inst_hat: inst('Hi-hat đóng'),
  inst_ohat: inst('Hi-hat mở'),
  inst_wood: inst('Mõ'),
  inst_bass: inst('Bass 808'),
  inst_pluck_lo: inst('Đàn tranh trầm'),
  inst_pluck_hi: inst('Đàn tranh bổng'),
  inst_flute: inst('Sáo'),
  inst_pad: inst('Nền đệm'),
  inst_gong: inst('Cồng'),
  inst_crackle: inst('Rè đĩa than'),
  inst_chime: inst('Chuông gió'),
  inst_drone: inst('Nền ngân (sine)'),
  inst_sao: inst('Sáo trúc'),
  inst_wind: inst('Gió núi (lặp)'),
  // Nhạc trận Mùa 2 "Tất Niên Lăng Tiêu".
  inst_chap: inst('Chập chõa'),
  inst_kenbau: inst('Kèn bầu')
} satisfies Record<string, SoundMeta>;

export type SoundId = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];

export const GROUP_LABELS: Record<SoundGroup, string> = {
  hit: 'Đòn trúng', move: 'Vung, bắn, niệm', big: 'Chí mạng, né, hạ gục', support: 'Hỗ trợ, trạng thái',
  ult: 'Tuyệt kỹ', result: 'Kết quả trận', ui: 'Giao diện', gacha: 'Chiêu Mộ', equip: 'Kho trang bị', shop: 'Cửa hàng', dungeon: 'Phó bản', elite: 'Tinh Anh', tower: 'Tháp và Câu đố', gate: 'Giữ Cổng', boss: 'Săn Boss', arena: 'Đấu trường', expedition: 'Đi Công Tác', resonance: 'Cộng Hưởng', artifact: 'Bảo Vật', transcend: 'Siêu Việt', cinema: 'Rạp chiếu', event: 'Sự kiện, Pass Mùa, nạp', home: 'Màn Nhà, màn chào, Bảng thông báo', maze: 'Mê Cung', pinpull: 'Rút Chốt', guildwar: 'Bang chiến', summit: 'Giải Đỉnh Cao', weapon: 'Binh Khí và Thiên Phú', pet: 'Linh Thú', s2: 'Mùa 2: chiêu tướng và quái', s2le: 'Mùa 2: lễ Ông Táo, Gỡ Quảng Cáo', inst: 'Nhạc cụ (dùng cho nhạc nền)'
};

/** Thứ tự sinh: giao diện trước (màn chính cần ngay), rồi đòn đánh, nhạc cụ, cuối cùng là âm hiếm. */
const FIRST: SoundId[] = [
  'ui_click', 'ui_confirm', 'ui_back', 'ui_reward',
  // Màn chào và màn Nhà mở đầu tiên: nhạc Sơn Thủy và tiếng màn chào sinh ngay sau âm giao diện.
  'inst_drone', 'inst_wind', 'inst_chime', 'inst_pluck_lo', 'inst_pluck_hi', 'inst_sao', 'inst_gong', 'tt_tap', 'tt_start', 'nt_open', 'nt_tab', 'nt_close', 'hm_pin',
  'g_pull1', 'g_pull10', 'g_fly', 'g_flip_r', 'g_flip_sr', 'g_ssr_charge', 'g_flip_ssr', 'g_ssr', 'g_flip_ur', 'g_done',
  'eq_equip', 'eq_unequip', 'eq_enhance', 'eq_enhance_big', 'shop_tab', 'shop_buy', 'shop_deny',
  'inst_kick', 'inst_hat', 'inst_clap', 'inst_wood', 'inst_bass', 'inst_pluck_lo', 'inst_pluck_hi', 'inst_pad', 'inst_crackle', 'inst_flute', 'inst_snare', 'inst_taiko', 'inst_gong', 'inst_chap', 'inst_kenbau',
  'hit_slash', 'hit_pierce', 'hit_blunt', 'hit_magic', 'hit_fire', 'hit_rock', 'swing', 'swing_heavy', 'throw', 'cast_magic', 'cast_fire',
  'crit', 'dodge', 'ko', 'heal', 'regen', 'buff', 'ult_charge', 'ult_impact', 'cutin_full', 'cutin_banner'
];
export const GEN_ORDER: SoundId[] = [...FIRST, ...SOUND_IDS].filter((id, i, a) => a.indexOf(id) === i);
