// Định dạng rig rối cắt ghép (cutout puppet) của NANO Loạn Giới. Thay cho Spine: miễn phí, không runtime bên thứ ba.
// Đơn vị: pixel của ảnh nguồn. Gốc tọa độ nhân vật ở giữa hai bàn chân, trục y hướng xuống.

/**
 * Tên xương chuẩn của mẫu chibi người. Mọi tướng dùng cùng bộ xương nên dùng chung animation.
 * Tay chia hai đoạn: backArm, frontArm là bắp tay (xoay ở vai); backFore, frontFore là cẳng tay kèm bàn tay (xoay ở khuỷu).
 */
export type BoneName =
  | 'root' | 'backLeg' | 'frontLeg' | 'torso' | 'head'
  | 'backArm' | 'backFore' | 'frontArm' | 'frontFore' | 'weapon'
  | 'frontCap';

/**
 * Chỏm vai của tay cầm vũ khí (rig art, không bắt buộc): con của frontArm, cùng biến đổi, luôn vẽ ngay dưới thân
 * và kênh front không nâng nó lên. Giơ tay quá đầu thì nó lộ ra nối bắp tay vào vai; lúc đâm, chém nó nằm dưới giáp vai.
 * Animation không cần khóa cho xương này.
 */
export const STAY_BONES: readonly BoneName[] = ['frontCap'];

export interface BoneDef {
  name: BoneName;
  parent: BoneName | null;
  /** Tên frame trong atlas; xương không có ảnh (root) thì bỏ trống. */
  frame?: string;
  /** Điểm xoay trong ảnh của mảnh (pixel tính từ góc trên trái của frame). */
  pivot: [number, number];
  /** Vị trí điểm xoay trong không gian xương cha. */
  pos: [number, number];
  /** Góc nghỉ (độ), dùng khi mảnh vẽ nghiêng sẵn. */
  rot?: number;
  /** Rig cũ không có danh sách draw: thứ tự vẽ trong xương cha, ảnh của chính xương cha có z = 0. */
  z?: number;
}

export interface RigDef {
  id: string;
  /** Chiều cao nhân vật ở tư thế nghỉ, từ chân tới đỉnh đầu (pixel nguồn). */
  height: number;
  /** Đường dẫn spritesheet Pixi (JSON) tương đối với rig.json. Không có nghĩa là rig dựng sẵn trong code (hình nộm). */
  atlas?: string;
  bones: BoneDef[];
  /**
   * Thứ tự vẽ các mảnh, dưới lên trên, độc lập với cây xương (như slot của Spine). Nhờ vậy bắp tay có thể nằm sau thân
   * trong khi cẳng tay vẫn ở trước. Không có thì suy từ cây xương và z.
   */
  draw?: BoneName[];
  /**
   * Vũ khí cán dài (kích, cào, tre, rìu, gậy, giáo): đòn đánh có khóa grip2 thì tay kia nắm lên cán, phía dưới tay cầm.
   * Kiếm, dao, quạt bỏ trống: một tay. Ghi bằng khóa "two_hand" trong rig-map.json.
   */
  twoHand?: boolean;
  /** Cung: dây do runtime vẽ để tay sau móc, kéo, buông được (ảnh mảnh weapon chỉ có thân cung). */
  bow?: BowDef;
  /**
   * Biểu cảm mặt (tools/rig/add_faces.py): tên khung trong atlas, cùng cỡ với mảnh đầu, chỉ khác vùng mặt. hit:
   * nhăn mặt khi trúng đòn, gục; shout: hét quanh mốc chạm của đòn đánh; blink: nhắm mắt, runtime tự chớp lúc đứng nghỉ.
   */
  faces?: { hit?: string; shout?: string; blink?: string };
}

/**
 * Dây cung và mũi tên vẽ bằng code (Puppet.ts). Ảnh cung không có dây: dây là ảnh phẳng thì không gập theo tay kéo được.
 * Lúc nghỉ dây căng thẳng giữa hai đầu cung; đòn có khóa nock thì tay sau giải IK móc vào giữa dây, khóa pull kéo điểm đó lùi
 * vuông góc với dây về phía người bắn, dây gập thành hai đoạn tới nắm đấm, mũi tên nằm trên dây chĩa qua chỗ cầm cung; buông
 * (nock xuống dưới 0,5) thì dây bật về, rung tắt dần, mũi tên biến mất (đạn của vfx bay ra từ mũi tên lúc kéo căng).
 */
export interface BowDef {
  /** Đầu dây trên và dưới trong ảnh mảnh weapon (pixel tính từ góc trên trái frame). */
  top: [number, number];
  bottom: [number, number];
  /** Kéo căng hết cỡ (pull 1): giữa dây lùi bao xa (pixel nguồn), cỡ tầm với của tay sau tới cằm. */
  draw: number;
  /** Bề dày nét dây (gồm viền mực) và màu viền, màu lõi. */
  width?: number;
  color?: string;
  core?: string;
  /** Mũi tên đặt lên dây khi kéo: dài (pixel nguồn, mặc định từ dây kéo căng tới quá chỗ cầm một đoạn) và màu. */
  arrow?: { length?: number; shaft?: string; head?: string; fletch?: string };
}

// Animation

/**
 * rot, x, y, sx, sy: lệch so với tư thế nghỉ (rot tính bằng độ, sx sy là hệ số nhân).
 * front: 1 thì đưa xương này cùng mọi xương con lên trên cùng khi vẽ (ví dụ tay cầm vũ khí vòng ra trước bụng lúc chém).
 * slide: chỉ cho xương weapon. Trượt vũ khí dọc cán về phía mũi, tính theo phần cán dưới nắm tay (1 là nắm đúng đuôi cán).
 *   Vũ khí cán dài hai đầu (cây tre của Thánh Gióng) giơ cao hay đâm tới thì đuôi cán quét ngang mặt; trượt tay xuống đuôi
 *   cán như cầm giáo là hết. Tướng cán ngắn gần như không đổi.
 * aim: chỉ cho xương weapon. Hướng cán so với lúc nghỉ, tính theo thân (độ, dương là mũi chúi về trước). Có aim thì runtime
 *   tự đặt cẳng tay và cổ tay cho vũ khí nằm đúng trong nắm tay: góc cán so với cẳng tay giữ như art gốc của từng tướng,
 *   khuỷu không gập ngược, cổ tay chỉ bẻ tới 10 độ; phần còn thiếu thì vai xoay bù (tối đa 100 độ, cả cánh tay xoay theo),
 *   nên cán luôn nằm dọc lỗ nắm như lúc nghỉ, ở mọi tướng. rot của frontFore và weapon khi đó bị bỏ qua; khóa rot của bắp
 *   tay (frontArm) là góc gợi ý, runtime xoay thêm khi cần. Đòn đánh mới luôn dùng aim: cộng góc cho từng khớp thì mỗi tướng
 *   một độ gập khuỷu lúc nghỉ, ra mỗi tướng một kiểu, có tướng cán xuyên ngang nắm tay.
 * spin: chỉ cho xương weapon. Xoay vũ khí quanh nắm tay (độ, dương là theo chiều kim đồng hồ), cộng SAU khi đã kẹp cổ tay
 *   40 độ, nên quay được trọn vòng như múa thương, xoay gậy. Kết hợp slide 0,5 để xoay quanh giữa cán. Khóa cuối phải là bội
 *   của 360 để cán về đúng góc cầm. Rig twoHand: tay kia tự nhả cán khi đang quay hoặc cán lệch góc cầm quá 25 độ, nắm lại
 *   khi dừng. Nắm tay cầm vẽ trên vũ khí nên đè lên cán khi quay.
 * bend: chỉ cho frontFore, backFore. Góc khuỷu tuyệt đối (độ, 0 là duỗi thẳng, âm là gập về trước, -160 đến 5), giống nhau
 *   ở mọi tướng dù lúc nghỉ mỗi tướng gập một kiểu (dùng cho đấm thẳng, kéo cung, chắp tay). Giá trị của khóa đầu và khóa
 *   cuối bị thay bằng độ gập lúc nghỉ của chính tướng đó, nên animation bắt đầu và kết thúc liền với idle. Có bend thì rot
 *   của xương đó bị bỏ qua; frontFore có aim của weapon thì aim thắng.
 * behind: chỉ cho weapon (hinh-con-lai Mùa 2). 1 thì vẽ vũ khí ngay dưới thân, sau cả đầu: cán gác vai đi sau vai và sau
 *   đầu thay vì cắt ngang mặt (idle giáo dựa vai của Thiên Binh Tăng Ca). Nắm tay vẫn vẽ trên thân như thường.
 * knee: chỉ cho frontLeg, backLeg. Độ gập gối cộng thêm (độ, dương là gập, gót về sau). Gối vốn tự gập theo góc
 *   đùi (Puppet.ts KNEE_*); kênh này để xuống tấn sâu, co chân lúc nhảy, đá. Chỉ có tác dụng khi chân có lưới biến dạng.
 */
export type Channel = 'rot' | 'x' | 'y' | 'sx' | 'sy' | 'front' | 'slide' | 'aim' | 'spin' | 'bend' | 'behind' | 'knee';

/** Một khóa: thời điểm (giây) và giá trị. ease 'step' giữ nguyên giá trị khóa trước cho tới đúng thời điểm này. */
export interface Key {
  t: number; v: number; ease?: 'linear' | 'in' | 'out' | 'inOut' | 'step';
  /**
   * Tiếp tuyến (giá trị mỗi giây) ở đầu và cuối đoạn kết thúc tại khóa này, do smoothAnims (motion.ts) tính sẵn cho đoạn mượt.
   * Không viết tay.
   */
  m0?: number; m1?: number;
  /** Đà còn lại sau khóa này (giá trị mỗi giây), do carryAnim (motion.ts) tính sẵn cho mốc chạm và nhát phụ. Không viết tay. */
  c?: number;
}

export interface AnimDef {
  duration: number;
  loop: boolean;
  /** Mỗi xương một tập kênh; kênh nào không khai báo thì giữ tư thế nghỉ. */
  bones: Partial<Record<BoneName, Partial<Record<Channel, Key[]>>>>;
  /**
   * Độ trễ (giây) của từng xương: xương con chạm đỉnh muộn hơn xương cha (follow-through). Học từ spine-animation-ai:
   * "đầu chạm đỉnh sau thân 0,1 giây". Rẻ hơn viết thêm khóa cho mỗi xương.
   */
  lag?: Partial<Record<BoneName, number>>;
  /** Thời điểm (giây) đòn chạm mục tiêu. Trận dùng để co giãn animation cho khớp nhịp ra đòn của sim. */
  hit?: number;
  /**
   * Chuỗi động tác (tuyệt kỹ, Siêu Việt, Thiên Mệnh của SSR và UR): nhiều nhịp nối nhau thay vì một nhát.
   * Khác animation thường ở ba chỗ (Puppet.ts): phần trước hit vẫn co giãn khớp đà của sim, phần sau hit (đuôi) chạy đúng tốc
   * độ thật nên mốc timeline VFX sau chạm (t dương) trùng nhịp ở t = nhịp - hit; trúng đòn không cắt ngang (chỉ chớp, giật
   * thân); bị cắt giữa chừng (sim cho chạy, đòn kế tiếp, gục) thì trộn từ tư thế đang dở chứ không giật về tư thế nghỉ.
   */
  chain?: boolean;
  /**
   * Mốc các nhát phụ của chuỗi (giây theo animation, tăng dần, trước hoặc sau hit): vệt vũ khí hiện quanh từng mốc như quanh
   * hit. Nhát phụ chỉ là hình: sim vẫn tính sát thương một lần ở hit.
   */
  beats?: number[];
  /**
   * Đòn thường nhiều kiểu (SSR, UR): tên các kiểu phụ. Mỗi lần trận gọi play tên này, con rối lần lượt chạy
   * chính nó rồi từng kiểu phụ (vòng lại), tốc độ tự chỉnh theo hit của kiểu đang chạy nên mốc chạm vẫn khớp sim. Kiểu trúng
   * đòn, vệt, đạn của chiêu vẫn suy theo tên gốc. Kiểu phụ không khai alts.
   */
  alts?: string[];
  /** Tư thế lặp: khóa đầu, khóa cuối của bend giữ đúng số đã viết thay vì về độ gập lúc nghỉ. */
  hold?: boolean;
  /**
   * Animation lõi mà animation riêng này thay thế (ví dụ 'twirl'): kiểu trúng đòn, tắt vệt, loại đạn suy theo animation đó như
   * trước khi đổi tên (vfx/library.ts). Không có thì suy theo chính tên này.
   */
  like?: string;
  /**
   * Độ nắm hai tay 0..1 theo thời gian. Chỉ có tác dụng với rig twoHand: tay sau (backArm, backFore) được giải IK hai
   * đoạn để nắm đấm nằm trên cán, dưới tay cầm, và vẽ đè lên cán. Giữa 0 và 1 thì pha với góc theo khóa của tay sau.
   */
  grip2?: Key[];
  /**
   * Cung (rig có bow): độ móc dây 0..1 của tay sau. Từ 0,5 trở lên là đang giữ dây (dây gập tới nắm đấm, có mũi tên); tay sau
   * được giải IK tới điểm giữa dây, pha với góc theo khóa theo đúng giá trị này. Hạ xuống dưới 0,5 là buông: viết hai khóa sát
   * nhau (1 rồi 0 sau 0,001 giây) để dây bật đúng mốc.
   */
  nock?: Key[];
  /** Cung: độ kéo dây 0..1 (nhân với bow.draw). Chỉ có tác dụng khi nock từ 0,5. */
  pull?: Key[];
}

/** Tên animation: bộ lõi trong anims.ts cộng đòn riêng các phe trong anims/<phe>.ts. */
export type { AnimName } from './anims';
