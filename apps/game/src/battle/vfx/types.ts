// Định dạng dữ liệu VFX (battle/vfx/skills/<phe>.json, common.json). Khóa theo id chiêu và id tướng, không đụng dữ liệu
// tướng của sim. Tướng mới chỉ cần viết dữ liệu: kiểu trúng đòn, màu vệt vũ khí, đạn, timeline. Chi tiết
import type { VfxFrame } from './atlas';
import type { V2Frame } from './material/tex';

/** Kiểu hiệu ứng trúng đòn. cut: chém (tia lửa, vệt cắt). pierce: đâm (tia xuyên, nón tia lửa). blunt: đập (bụi, đá,
 *  vết nứt). magic: phép (mảnh sáng, sao lấp lánh).
 *  Hợp đồng (làm hình): fire cháy nổ, ice băng vỡ, shock sét giật, poison độc sủi bọt, water nước
 *  bắn, wind gió xoáy, holy ánh sáng thánh, dark khói tối. Chưa có hình riêng thì vẽ như magic. */
export type HitType = 'cut' | 'pierce' | 'blunt' | 'magic' | 'fire' | 'ice' | 'shock' | 'poison' | 'water' | 'wind' | 'holy' | 'dark';

/**
 * Đạn của đòn đánh xa (sự kiện sim `shoot`), hợp đồng làm runtime (vfx/Projectiles.ts).
 * Thay cho chấm sáng nhỏ cũ: đầu đạn có hình, đuôi vệt, chớp lúc bắn, nổ lúc trúng.
 *   orb quả cầu năng lượng, fireball cầu lửa có đuôi lửa, arrow mũi tên, dart phi tiêu xoay, talisman lá bùa bay lượn,
 *   feather lông vũ, note nốt nhạc lượn sóng, petal cánh hoa, rock đá vồng, bottle bình rượu vồng xoay, coin đồng xu,
 *   bolt tia sét gấp khúc tức thì, wave sóng âm hoặc sóng nước mở rộng dần, blade lưỡi kiếm khí, water giọt nước lớn,
 *   leaf lá xoay, skull đầu lâu khói, star sao xoay.
 */
export type ProjectileKind =
  | 'orb' | 'fireball' | 'arrow' | 'dart' | 'talisman' | 'feather' | 'note' | 'petal' | 'rock' | 'bottle' | 'coin'
  | 'bolt' | 'wave' | 'blade' | 'water' | 'leaf' | 'skull' | 'star';

export interface ProjectileSpec {
  kind: ProjectileKind;
  color?: string;
  color2?: string;
  /** Nhân cỡ đầu đạn (1 là mặc định). */
  size?: number;
  /** Độ vồng (px) ở giữa đường bay; 0 bay thẳng. Không ghi thì theo kind (rock, bottle vồng; arrow vồng nhẹ). */
  arc?: number;
  /** Vòng quay mỗi giây của đầu đạn (phi tiêu, đá). */
  spin?: number;
  /** Đuôi vệt; false là không có. */
  trail?: { color?: string; width?: number; life?: number; alpha?: number } | false;
  /** Bắn nhiều viên tỏa quạt cùng lúc (mưa tên), chỉ một viên tính trúng. */
  count?: number;
  /** Độ tỏa (độ) khi count > 1. */
  spread?: number;
  /** Ảnh riêng cho đầu đạn (đường dẫn trong public, ví dụ /vfx/hoa_vinh_arrow.webp), thay hình vẽ bằng code của kind. */
  tex?: string;
  /** Hiệu ứng lúc bắn (mặc định at = weapon) và lúc trúng (mặc định at = target), cộng thêm vào hiệu ứng có sẵn của kind.
   *  t tính từ lúc bắn hoặc lúc trúng. */
  muzzle?: FxEvent[];
  impact?: FxEvent[];
}

/** Vệt sáng theo vũ khí. Màu dạng '#rrggbb'. */
export interface TrailStyle {
  color?: string;
  /** Màu lõi sáng sát mép lưỡi. */
  core?: string;
  /** Thời gian sống của một mẫu (giây sim): vệt dài hay ngắn. */
  life?: number;
  /** Chân vệt trên trục vũ khí (0 là nắm tay, 1 là mũi). Lưỡi dài thì nhỏ. */
  base?: number;
  /** Nhân bề rộng vệt về phía mũi (1 là đúng lưỡi). */
  width?: number;
  /** Cửa sổ phát vệt theo thời gian animation: từ hit * a tới hit + b (giây). */
  window?: [number, number];
  /** 0 thì tắt vệt (ví dụ đòn phép). */
  alpha?: number;
}

/**
 * Điểm đặt hiệu ứng.
 *   caster: chân người ra chiêu. casterCenter: giữa thân. weapon: mũi vũ khí lúc đó.
 *   target: giữa thân từng mục tiêu trúng đòn (hiệu ứng lặp cho mỗi người). targetFeet: chân từng mục tiêu.
 *   targets, targetsFeet: tâm của cụm mục tiêu. front: trước mặt người ra chiêu (dx theo hướng mặt).
 *   allies: giữa thân từng đồng minh được hồi máu, buff.
 */
export type Anchor = 'caster' | 'casterCenter' | 'weapon' | 'target' | 'targetFeet' | 'targets' | 'targetsFeet' | 'front' | 'allies';

export type FxKind =
  | 'burst'      // hạt: frame, count, color, color2, speed, life, gravity, size, size2, angle, spread, drag, stretch, spin, radius, flat, layer, fadeIn
  | 'sprite'     // một sprite nở, mờ: frame, color, dur, from, to, flat, rot, spin, alpha, layer
  | 'ring'       // vòng sóng dưới đất: color, from, to, dur, flat
  | 'arc'        // vòng quét quanh người ra chiêu: color, radius, inner, flat, arcFrom, arcTo, tail, dur, grow, width
  | 'beam'       // dải sáng dọc đường cột (từ người ra chiêu theo hướng mục tiêu): color, length, width, dur
  | 'crack'      // vết nứt dưới đất: color, size, dur
  | 'spikes'     // cây tre trồi theo đường cột: length, spacing, interval, height, hold, start
  | 'toss'       // ném đồ vật vồng tới từng đồng minh: frames, count, height, dur
  | 'dragon'     // rồng lửa bay từ điểm đặt qua cụm mục tiêu: width, dur, arrive, height, breath, color
  | 'gust'       // dải gió lượn: count, length, width, dur, velocity, amplitude, spread, interval; swirl thì xoáy quanh điểm: radius
  | 'hit'        // hiệu ứng trúng đòn theo kiểu: type, power
  | 'shake'      // amount
  | 'hitstop'    // ms
  | 'slowmo'     // factor, ms
  | 'flash'      // chớp màn hình: color, alpha, dur
  | 'bloom'      // bloom phồng lên rồi về: scale, dur
  | 'shockwave'  // sóng méo không gian: dur, amplitude, wavelength
  | 'zoom'       // zoom blur: strength, dur
  // Hợp đồng làm runtime (chưa có thì bỏ qua):
  | 'lightning'  // tia sét gấp khúc từ điểm đặt (hoặc trời) xuống từng mục tiêu: color, width, count, dur
  | 'chain'      // sét hoặc dây nối lần lượt các mục tiêu: color, width, dur, interval
  | 'pillar'     // cột sáng dựng đứng tại điểm đặt: color, width, height, dur
  | 'aura'       // quầng bám người (caster hoặc allies) trong dur giây: color, radius, dur, alpha
  | 'dome'       // khiên bán cầu quanh điểm đặt: color, radius, dur
  | 'projectile' // bắn đạn theo ProjectileSpec trong trường projectile tới từng mục tiêu (mưa tên, ném bom trong tuyệt kỹ)
  | 'rain'       // mưa vật thể rơi xuống vùng mục tiêu: frame, count, radius, dur, color
  | 'afterimage' // bóng mờ của người ra chiêu đuổi theo động tác: count, interval, alpha, color
  | 'slashwave'  // lưỡi kiếm khí hình trăng khuyết bay theo hướng đánh: color, width, length, velocity
  | 'text'       // chữ hài nổi lên (ví dụ "BÙM", "Ực"): text, color, size, dur
  // VFX v2, vật liệu texture xám tô bằng dải màu (ramp); chưa nạp atlas v2 thì bỏ qua:
  | 'wisp'       // xoáy lưỡi liềm quanh điểm: count, radius, flat, dur, velocity (rad/giây), size, ramp, power, inward
  | 'sigil'      // vòng ấn phẳng dưới chân: size, flat, dur, spin, ramp, power, v2frame
  | 'band'       // dải lửa quét cung elip trên đất: radius, width, flat, arcFrom, arcTo, dur (quét), hold, fade, velocity (chảy), ramp, power
  | 'flames'     // lưỡi lửa bốc lên rải trong dur giây: count, radius, flat, height, life, ramp, power
  | 'mat'        // một mảnh vật liệu: v2frame, size, from, to, flat, rot, spin, dur, fadeIn, fadeAt, power, alpha, layer, ink, velocity, stretch
  // Hiệu ứng riêng của một tướng do task VFX phe viết trong vfx/custom/<phe>.ts, tên x_<heroId>_<tên>.
  | `x_${string}`;

export interface FxEvent {
  /** Giây so với mốc chạm (âm là trong lúc lấy đà). Giá trị âm tính theo windup thật của sim. */
  t: number;
  fx: FxKind;
  at?: Anchor;
  /** Dời theo hướng mặt (dx dương là phía trước) và theo trục y màn hình. */
  dx?: number;
  dy?: number;
  frame?: VfxFrame;
  frames?: VfxFrame[];
  color?: string;
  color2?: string;
  count?: number;
  speed?: [number, number];
  life?: [number, number];
  gravity?: number;
  size?: number;
  size2?: number;
  /** Độ, theo hướng mặt: 0 là phía trước, -90 là lên trời. */
  angle?: number;
  spread?: number;
  drag?: number;
  stretch?: number;
  spin?: [number, number];
  radius?: number;
  /** Ép trục y (vòng trên mặt đất, bụi tỏa ngang). */
  flat?: number;
  layer?: 'add' | 'normal' | 'ground';
  fadeIn?: number;
  alpha?: number;
  dur?: number;
  from?: number;
  to?: number;
  rot?: number;
  amount?: number;
  ms?: number;
  factor?: number;
  scale?: number;
  strength?: number;
  amplitude?: number;
  wavelength?: number;
  size3?: number;
  inner?: number;
  arcFrom?: number;
  arcTo?: number;
  tail?: number;
  grow?: number;
  width?: number;
  length?: number;
  spacing?: number;
  interval?: number;
  height?: number;
  hold?: number;
  start?: number;
  type?: HitType;
  power?: number;
  floor?: boolean;
  /** dragon: phần thời gian bay (0..1) lúc tới cụm mục tiêu, nên khớp mốc chạm. */
  arrive?: number;
  /** dragon: phun lửa trong bao nhiêu giây kể từ lúc tới mục tiêu. */
  breath?: number;
  /** gust: xoáy quanh điểm đặt thay vì thổi ngang. */
  swirl?: boolean;
  /** gust: tốc độ dải gió (px/giây). */
  velocity?: number;
  /** burst: mức ưu tiên khi chạm trần số hạt (0 trang trí, 1 mặc định, 2 phản hồi trúng đòn). */
  priority?: 0 | 1 | 2;
  /** projectile: đạn bắn trong timeline. */
  projectile?: ProjectileSpec;
  /** text: chữ hiện. */
  text?: string;
  /** v2: dải màu (ramps.ts); không ghi thì chọn theo color. */
  ramp?: string;
  /** v2: mảnh trong atlas v2 (material/tex.ts). */
  v2frame?: V2Frame;
  /** v2: trễ thêm (giây). */
  delay?: number;
  /** v2: phần đời bắt đầu tan; band: thời gian tan. */
  fadeAt?: number;
  fade?: number;
  /** v2 wisp: co vào (gom) thay vì nở ra. */
  inward?: boolean;
  /** dragon v2: lượn nhanh rồi lao thẳng vào cụm mục tiêu (không phun lửa, không bay ra). */
  dive?: boolean;
  /** v2 mat: thêm vệt mực dưới đất. */
  ink?: boolean;
  /** Tham số tự do cho hiệu ứng riêng x_*. */
  params?: Record<string, number | string | boolean>;
}

export interface SkillVfx {
  /** Animation con rối thay cho trường anim của chiêu (tên trong ANIMS; tên chưa có thì bỏ qua). */
  anim?: string;
  /** Đạn của đòn đánh xa (sự kiện shoot). */
  projectile?: ProjectileSpec;
  hit?: HitType;
  /** Dải màu riêng cho hiệu ứng trúng đòn v2 (tên ramp, kể cả dải phe đăng ký bằng registerRamp). Không có thì theo kiểu trúng rồi màu chiêu. */
  hitRamp?: string;
  /** Cỡ hiệu ứng trúng đòn (1 đòn thường, 2 tuyệt kỹ). */
  power?: number;
  trail?: TrailStyle;
  /** Timeline tuyệt kỹ. Có timeline thì bỏ hiệu ứng tuyệt kỹ chung (vòng sáng, sóng chấn chung). */
  timeline?: FxEvent[];
  /** Timeline VFX v2, dùng thay timeline khi atlas v2 đã nạp và v2 đang bật. */
  timelineV2?: FxEvent[];
}

export interface VfxData {
  /** Kiểu trúng đòn mặc định theo animation của chiêu. */
  hitByAnim: Record<string, HitType>;
  /** Vệt vũ khí mặc định theo tướng (màu theo phe, độ dài lưỡi). */
  heroes: Record<string, { trail?: TrailStyle }>;
  skills: Record<string, SkillVfx>;
}
