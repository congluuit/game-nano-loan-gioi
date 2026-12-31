// Trình diễn trận hỗn chiến. Client chạy chính sim (Battle) từng bước TICK: đọc vị trí để vẽ, nhận sự kiện để diễn
// (vung đòn, đạn bay, số sát thương, tuyệt kỹ). Không tính gameplay ở đây, mọi con số đến từ sim.
// Hai đồng hồ: thời gian sim (nhân tốc độ, slow-mo, hit-stop) cho trận, con rối, hạt; GSAP chạy theo tốc độ x1, x2, x3
// nhưng không bị slow-mo, nên cut-in tuyệt kỹ vẫn mượt trong lúc cả trận chậm lại.
// Hiệu ứng (hạt, vệt vũ khí, trúng đòn theo kiểu đòn, timeline tuyệt kỹ) nằm ở vfx/FxStage, dữ liệu ở vfx/skills.json.
// BattleView giữ camera, filter toàn màn hình và cut-in, cho FxStage gọi qua giao diện FxHost.
// Âm thanh: BattleSfx (audio/battleSfx.ts) nghe đúng các sự kiện sim, cut-in, kết quả; cách gắn
// Trạng thái trên đầu (status, control), Hit mới (khiên hút, thiêu, độc, mất nộ, giải trừ, đứng dậy, miễn),
// đơn vị sinh giữa trận (spawn, despawn: triệu hồi, bù nhìn, quái sóng, Cổng), đổi chỗ (swap), băng pha boss và sóng quái
// (phase, wave), kết quả không từ đơn vị nào (pulse). Cờ ult luôn lấy từ sự kiện; chiêu tra theo id kể cả chiêu của pha boss.
// Cb.mode 'defense', Giữ Cổng: Cổng ảnh Giấy Mực ở đáy sân (Gate.ts, UnitView), nền soi gương phía dưới để camera
// nhích xuống thấy trọn Cổng phía trên hàng chân dung HUD mà không lộ mép nền, camera nhích theo cụm (lerp theo thời gian
// thật, kẹp trong biên), thanh máu dàn ra khi đông, GateFx (vfx/GateFx.ts) và gateSfx (audio/gate.ts) theo sự kiện sim:
// wave cộng các spawn cùng bước (waveSpawn, horn), Hit damage lên Cổng (gateHit, đổi ảnh gateStage, vỡ gateBreak), quái của
// một sóng chết hoặc rời sân hết (waveClear), swap (Chốt Rút đổi chỗ).
// Cb.mode 'boss', Săn Boss: boss to gấp đôi (UnitView big) đứng giữa phía trên, đội ta bên dưới; nền soi gương cả
// trên lẫn dưới để camera lùi, nhích theo dải từ đầu boss tới chân đội ta trong vùng không bị HUD che (followBoss). Đổi pha:
// boss sẫm lại rồi nổi điên đỏ son trầm (UnitView.bossLook), rung, chậm, nền tối ngắn, băng pha; pha cuối nền ngả son nhẹ tới
// hết trận. BossFx (vfx/BossFx.ts) và bossSfx (audio/boss.ts) theo sự kiện sim: xuất hiện, pha, quầng giận, đòn lớn của boss,
// ta đánh trúng boss, boss gục, đếm 10 giây cuối, hết giờ.
// Chiêu Siêu Việt, sự kiện attack và impact có tc: không cut-in, không bloom, không chậm trận; dải mực tên chiêu
// hai dòng quệt ra ở mép trên (tcIntro), transcendSfx.cast, trúng đòn như đòn mạnh vừa (TC_POWER), chiêu chưa có timeline
// thì vòng mực nhỏ ở cụm mục tiêu. Tướng UR có vòng hồi chiêu cạnh thanh máu (UnitView.setTc), tiến độ theo lịch hồi chiêu.
// Rạp chiếu, cb.director: lớp directorLayer trên cut-in cho Rạp vẽ; mỗi khung Director có thể thay camera
// (directorPose); cue start, ult, tc, bark, down, end phát đúng lúc diễn. Không có Director thì mọi thứ như cũ.
// Bỏ hoạt ảnh tuyệt kỹ, battlePrefs.skipCutin do BattleHud đẩy từ settings: tuyệt kỹ không cut-in, không chữ to,
// không zoom mờ, không slow-mo, không báo cue ult cho đạo diễn (camera không phóng theo tuyệt kỹ); trong cửa sổ tuyệt kỹ (ULT_QUIET_S giây sim) slowmo của timeline bị bỏ và hit-stop kẹp
// ở ULT_QUIET_STOP_MS. VFX chiêu, sát thương, rung vẫn đủ; sim không đổi. Bật giữa lúc cut-in đang chạy thì cắt ngay (dropCutin).
// Dải chân dung, UltStrip.ts: tuyệt kỹ thường không còn băng màu chéo và con rối lớn giữa màn; dải dọc
// chân dung mọc trên đầu người tung, nền tối 50%, tướng khác 75% (bgLook.ult và tint gốc của từng tướng), người tung và VFX
// giữ sáng, trận chậm 0,7 lúc dải đứng, chớp sáng lúc chạm. Không còn giãn cách 3 giây giữa hai cut-in: dải mới vào hàng đợi
// thay dải cũ. Bỏ hoạt ảnh: không dải, không tối, chỉ tên chiêu nhỏ. Tuyệt kỹ của boss, tướng không có tranh ngầu giữ băng
// chữ nhỏ có nền tối nhẹ như trước; chiêu Siêu Việt, Rạp không đổi.
// Filter toàn màn hình (bloom, zoom, shock) theo chất lượng (perf.ts fullscreenFilters): Thấp tắt, Tự động tắt khi máy đuối.
import { BitmapFont, BitmapText, Container, Graphics, Rectangle, RenderTexture, Sprite, Texture, UPDATE_PRIORITY } from 'pixi.js';
import type { Application, Renderer, Ticker, TextureSource } from 'pixi.js';
import { createPuppet } from './puppet/rigs';
import { atlasSource } from './vfx/atlas';
import { dragonSources } from './vfx/Dragon';
import { v2Sources } from './vfx/material/tex';
import { ANIMS } from './puppet/anims';
import { AdvancedBloomFilter, ShockwaveFilter, ZoomBlurFilter } from 'pixi-filters';
import gsap from 'gsap';
import { Battle, DEFAULT_CAST, FIELD, HOLD_MAX, PET_POS, TICK, spawnHeroIds } from '@nxt/sim';
import type { BattleInput, BattleLog, Content, Hit, PetSkillDef, SimEvent, SimUnit, SkillDef, TranscendSkillDef, UnitSnap } from '@nxt/sim';
import { ensurePetArt, hasPetArt, PET_HEIGHT, petSources, PetView } from './pet/PetView';
import { STAT_NAMES } from '@nxt/data';
import { battleBg, FONT_BANNER, tex } from './host';
import { PAL, SIDE, TEXT, css } from './palette';
import { hex, LOGICAL_H, LOGICAL_W } from './layout';
import { tcArt, UnitView } from './UnitView';
import { bakeStatusIcons, STATUS_COLOR, STATUS_LABEL } from './StatusIcons';
import { StatusAuras } from './vfx/StatusAuras';
import type { IconKind } from './StatusIcons';
import { TintFloaters } from './TintFloaters';
import { ModeBanner } from './ModeBanner';
import { Floaters } from './fx/Floaters';
import { FxStage } from './vfx/FxStage';
import type { CastCtx, FxHost } from './vfx/FxStage';
import { WeaponTrail } from './vfx/WeaponTrail';
import { animFor, hitTypeFor, powerFor, projectileFor, skillVfx, skinHasTrail, skinVfxKey, trailFor } from './vfx/library';
import { WEAPON_GLOW_FROM, unitWeaponLevel, weaponTrail } from './vfx/weaponGlow';
import { glowOf, hasGlow } from './vfx/glowLook';
import type { GlowLook } from './vfx/glowLook';
import type { HitType, ProjectileKind } from './vfx/types';
import { LiveRulesChip, ModifierFx, MOD_COLOR, reducedMotion, RulesBoard } from './vfx/Modifiers';
import { BattleSfx, HIT_FAMILY, VFX_FAMILY } from '../audio/battleSfx';
import { gateSfx } from '../audio/gate';
import { GateFx } from './vfx/GateFx';
import type { Pt } from './vfx/GateFx';
import { GATE } from './Gate';
import { BossFx } from './vfx/BossFx';
import type { BossBody } from './vfx/BossFx';
import { bossSfx } from '../audio/boss';
import { nextBark, skinBark } from '../story/barks';
import type { SkinBarkKind } from '../story/barks';
import { nextHoldBark } from '../story/holdBarks';
import { skinArtId } from '../skins/art';
import { SKIN_FX_PRELOAD } from './vfx/custom';
import { packSources, requestPacks } from './vfx/packs';
import { MONSTER_FX_PRELOAD } from './vfx/custom/monsters';
import { ongTaoLedger } from './vfx/custom/heroes/ong_tao';
import { gcmBrandSync } from './vfx/custom/giangho';
import { skinTone } from './vfx/skinTone';
import type { SkinTone } from './vfx/skinTone';
import { Barks } from './Barks';
import { transcendSfx } from '../audio/expedition';
import { battlePrefs, fullscreenFilters, perfFlags } from './perf';
import { BloomBudget } from './bloomBudget';
import type { CamPose, Director, DirectorCue, DirectorUnit } from './director/types';
import { ULT, UltStrip } from './UltStrip';
import { ComboCutin, comboOf, comboVfxKey } from './ComboCutin';
import { loadFonts, NAME_FAMILY, TC_CUT, TcCutin } from './TcCutin';
import type { TcReq } from './TcCutin';
import type { UltReq } from './UltStrip';
import { heroTier } from '../app/rarity';
import { makeGrid, Stage, STAGE } from './stage/Stage';
import { Stamp } from './stage/Stamp';
import type { StampKind } from './stage/Stamp';
import { endStampFor, resultSoundFor } from './viewer';
import type { ViewerSide } from './viewer';

export interface BattleCallbacks {
  /** Số giây còn lại của trận, gọi mỗi khi đổi sang giây mới. */
  onTime?: (remaining: number) => void;
  onEnd?: (log: BattleLog) => void;
  /** Ảnh nền theo chương ("bg/ch01.webp"), nạp trước bằng loadBattleBg. Không có thì nền vẽ bằng code. */
  bg?: string;
  /** Khóa nhạc trận theo trường music của chương ("tatnien" chương 11 tới 15); không có là nhạc trận mặc định. */
  music?: string;
  /**
   * Bảng luật đầu trận (trận Tinh Anh): tên và câu của từng luật trong input.modifiers hiện khoảng 1,5 giây rồi thu
   * về góc, trận chạy sau khi bảng thu (chạm để bỏ qua). Mặc định tắt để câu đố, tháp không đổi. Dấu luật trên sân (vùng
   * chậm, khóa tuyệt kỹ, pulse) luôn vẽ khi có luật, không phụ thuộc tùy chọn này.
   */
  rules?: boolean;
  /**
   * Bố cục theo chế độ: 'defense' là Giữ Cổng (Cổng ở đáy có thanh máu, lưới ta ngay trên Cổng, quái vào từ trên,
   * camera nhích theo cụm, thanh máu dàn khi đông, GateFx và gateSfx). Luật trận vẫn đọc từ input.mode của sim; tùy chọn này
   * chỉ đổi cách vẽ. 'boss' là Săn Boss: boss to gấp đôi ở giữa sân, đổi màu theo pha, chuyển pha có rung và tối nền,
   * BossFx (vfx/BossFx.ts) và bossSfx (audio/boss.ts) theo sự kiện sim; vẽ.
   */
  mode?: 'defense' | 'boss';
  /**
   * Đạo diễn (director/): camera đạo diễn và chế độ Rạp. BattleView gọi attach lúc dựng, frame mỗi khung (trả camera
   * thay thế), cue khi có tuyệt kỹ, chiêu Siêu Việt, câu thoại, tướng gục, hết trận; detach lúc hủy. Không chạm sim.
   */
  director?: Director;
  /**
   * Vòng ô đứng: 'fade' (mặc định) vẽ lúc mở màn rồi mờ về 0 trong 0,4 giây khi trận bắt đầu; 'keep' giữ suốt (VFX Lab
   * với ?grid=1); 'off' không vẽ. Trước vòng ghép thẳng vào texture nền (host.ts), giờ là một Graphics riêng.
   */
  grid?: 'fade' | 'keep' | 'off';
  /** Sân sống (stage/Stage.ts): false tắt hẳn (đo so sánh). URL ?stage=0 cũng tắt. */
  stage?: boolean;
  /**
   * Bản xem lại: không có chữ Khai Chiến. Không truyền thì đoán theo input.inputs (có lệnh đã ghi là xem lại); trận tự
   * động suốt trận có bản xem lại không mang inputs nên chỗ gọi nên truyền (BattleScreen: replaying.current).
   */
  replay?: boolean;
  /**
   * Người xem (xem lại trận Giải Đỉnh Cao, viewer.ts): bên của người xem (0 trái, 1 phải) hay null trung lập. Chữ dập cuối trận
   * và tiếng thắng thua chấm theo bên này; trung lập thì không dập chữ thắng thua, không kêu. Mặc định 0.
   */
  viewer?: ViewerSide;
  /** Hào quang tướng theo mốc nuôi: false tắt hẳn để đo so sánh. URL ?glow=0 cũng tắt. */
  glow?: boolean;
}

/** ?glow=0 trên URL: tắt hào quang tướng để đo so trên cùng bản build. */
const GLOW_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('glow') === '0';

/** ?stage=0 trên URL: tắt sân sống, chữ Khai Chiến và chữ kết thúc để đo so với trước đây trên cùng bản build. */
const STAGE_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('stage') === '0';
/** Đòn kết liễu: trận chậm còn chừng này trong chừng ấy mili giây thật, rồi chữ kết thúc dập. */
const END_SLOW = 0.4, END_SLOW_MS = 350;

const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
/** Renderer đã làm nóng shader filter toàn màn hình (warmFilters). */
const warmed = new WeakSet<Renderer>();
const BLOOM_BASE = 1.25;
const BLOOM_BRIGHT = 1.05;
/** Bỏ hoạt ảnh tuyệt kỹ: cửa sổ (giây sim) sau lần tung mà slowmo bị bỏ và hit-stop bị kẹp, đủ cho timeline dài nhất. */
const ULT_QUIET_S = 3;
const HOLD_BARK_AT = 1.2;         // giây sim: câu giữ hậu đầu tiên, sau câu vào trận
const HOLD_WAIT_BARK = 3.5;       // còn chừng này giây giữ hậu thì nói câu sắp lên
const ULT_QUIET_STOP_MS = 40;

/** Impact không có hoạt ảnh ra đòn: thiêu, độc trừ máu theo giây, bù nhìn nổ. Màu như icon trạng thái (palette.ts). */
const DOT_COLOR = { burn: STATUS_COLOR.burn, poison: STATUS_COLOR.poison } as const;
const NO_SWING = new Set(['dot_burn', 'dot_poison', 'decoy_burst']);
const SHIELD_COLOR = TEXT.mist;
/** Màu của pulse theo id luật (modifiers.ts, Cổng). Lạ thì mận. */
const PULSE_COLOR: Record<string, number> = {
  ragePulse: MOD_COLOR.buff, slowZone: MOD_COLOR.slow, noHeal: TEXT.son, thorns: MOD_COLOR.thorns, escalate: MOD_COLOR.escalate, hazard: MOD_COLOR.hazard
};
/** Halo, vòng phe (triệu hồi, rời sân): ta ngọc, địch son, bản sáng (palette.ts SIDE). */
const SIDE_COLOR = SIDE;
/** Kết quả nhắm vào phe mình, gom thành neo allies của timeline. */
const ALLY_HITS = new Set<Hit['kind']>(['heal', 'buff', 'shield', 'rage', 'dispel', 'revive', 'immune']);

/** Bay đổi chỗ (swap): vị trí vẽ đi theo đường vồng này thay cho SimUnit trong duration giây. */
interface Fly { fx: number; fy: number; tx: number; ty: number; t: number; dur: number; arc: number }
/** Lịch chiêu Siêu Việt của một tướng UR: lần đầu ở giây first, rồi mỗi cd giây; last là lần tung gần nhất (null: chưa). */
interface TcClock { first: number; cd: number; last: number | null }
/** bt: độ lệch đích của thanh máu khi dàn (defense), BattleView lerp barDy của UnitView về đây. */
/**
 * skin, art, tone: trang phục đang mặc (UnitInput.skin), khóa art (skinArtId: rối, chân dung cut-in) và màu tuyệt kỹ,
 * Chiêu Thiên Mệnh (skinTone). Tướng không mặc: skin undefined, art là heroId, tone undefined.
 */
interface Slot { view: UnitView; sim: SimUnit; px: number; py: number; trail: WeaponTrail; fly: Fly | null; bt: number; tc: TcClock | null; z: number; hb: number; asc?: boolean; skin?: string; art: string; tone?: SkinTone }

/** Chiêu Siêu Việt: cỡ trúng đòn mặc định (giữa đòn thường 1 và tuyệt kỹ 1,8), lực giật lùi, rung mỗi người trúng. */
const TC_POWER = 1.4;
const TC_HURT = 1.3;
const TC_SHAKE = 0.16;
/** Dải tên chiêu Siêu Việt (tông Sơn Thủy): đá mực, giấy sương, nét nhấn phe ta ngọc sẫm, phe địch son. */
const TC_INK = PAL.panel, TC_PAPER = PAL.paper, TC_PAPER2 = PAL.paper2;
const TC_ACCENT = [PAL.ngocDeep, PAL.son] as const;
/** Giây thật dải tên chiêu đứng trước khi mờ đi. */
const TC_HOLD = 1.25;
/**
 * Dải Chiêu Thiên Mệnh của tướng UR thật: son trầm cho dải lót và dấu, đồng trầm cho nét nhấn, vòng
 * quanh dấu và chữ "Thiên Mệnh" (không vàng chói). SSR đã Siêu Việt giữ dải Siêu Việt cũ.
 */
const TM_SON = 0xa8402f, TM_SON_DEEP = 0x6e2018, TM_BRONZE = 0x9c7a44, TM_TAG = 0xc9a86a;
const TM_LABEL = 'Thiên Mệnh';
/** Cỡ tên chiêu Thiên Mệnh so với tên chiêu Siêu Việt. */
const TM_NAME = 1.2;
const FONT_TC = 'nxt-tc';
/** Font thư pháp tên chiêu của dải nhỏ (cùng họ chữ với TcCutin). */
const FONT_TC_NAME = 'nxt-tc-name';
let tcFontChars = '';
let tcFontInstalled = false, tcNameFontReady = false, tcNameFontLoading = false;

/** Defense: vùng màn hình không bị HUD che (phần chiều cao màn), để căn camera. Dải trên của BattleHud và WaveHud chừng 13%,
 *  hàng chân dung đáy chừng 18%. */
const VIEW_TOP = 0.13;
const VIEW_BOTTOM = 0.82;
/** Defense: camera đuổi theo đích với hằng số này (1/giây), đủ chậm để không chóng mặt. */
const CAM_FOLLOW = 2.2;
/** Defense: lùi camera tối đa còn chừng này tỉ lệ gốc khi quái ở mép trên còn Cổng ở đáy (vẫn phủ kín bề ngang nền). */
const ZOOM_OUT = 0.84;
/** Defense: khoảng cách dọc giữa hai thanh máu xếp chồng (thanh 9 px, nộ 4 px, viền). */
const BAR_STACK = 21;
/** Dải Thiên Mệnh UR không bị dải Siêu Việt SSR đè trong ngần này mili giây thời gian thật. */
const TM_KEEP_MS = 1100;
/** Boss: mép trên vùng không bị HUD che (dải trên BattleHud chừng 76 px cộng BossHud chừng 70 px ở màn 844). */
const BOSS_VIEW_TOP = 0.18;
/** Boss: nền tối lúc chuyển pha (phần pha về mực), và phần ngả son giữ ở pha cuối. */
const BOSS_DIM = 0.55;
const BOSS_RAGE_BG = 0.16;
const BG_INK = PAL.ink, BG_SON = PAL.sonDeep;
/** Dải chân dung: nền tối về mực Sơn Thủy, chớp lúc chạm hơi ngả ngà. */
const ULT_INK = PAL.ink, ULT_FLASH = PAL.cream;
/** Hình Cổng đổi màu theo thanh: ngưỡng đổi ảnh đọc từ gate.json, chỉ để đọc ở đây. */
type GateStage = 0 | 1 | 2;

/**
 * Linh Thú trong trận: hình (PetView ở PET_POS[side], lớp tướng), người tung giả cho FxStage (caster có
 * root ở chân Linh Thú, weaponTip là castPoint), Slot giả để applyHit dùng chung đường xử lý kết quả, lịch hồi chiêu cho vòng
 * dưới chân (last là giây sim của lần lấy đà gần nhất, null là chưa tung).
 */
interface PetSlot { side: 0 | 1; petId: string; view: PetView; caster: UnitView; actor: Slot; skill: PetSkillDef; last: number | null; shown: number }
/** uid người tung ẩn của sim (battle/pet.ts petUid): sự kiện status, knockback mang uid này. */
const petUidOf = (side: 0 | 1) => (side === 0 ? 'Lpet' : 'Rpet');
/** Vòng hồi chiêu mảnh dưới chân Linh Thú: bán kính, ép dọc, nét. */
const PET_RING = { r: 52, flat: 0.34, w: 3 };

/** Chiêu có timeline chạy được: bản cũ hoặc chỉ bản v2 (FxStage.tl chọn bản theo cờ v2). */
function hasTl<T extends { timeline?: unknown[]; timelineV2?: unknown[] }>(sv: T | undefined | null): sv is T {
  return !!(sv?.timeline?.length || sv?.timelineV2?.length);
}

export class BattleView implements FxHost {
  private container = new Container();
  private root = new Container();        // nhận filter toàn màn hình
  private world = new Container();       // logic 720x1280, co giãn và rung
  private unitLayer = new Container();
  /** Slot theo root của con rối, cho syncDepth. */
  private slotOfRoot = new Map<Container, Slot>();
  private barLayer = new Container();
  private labelLayer = new Container();
  private overlay = new Sprite(Texture.WHITE);
  private flashLayer = new Sprite(Texture.WHITE);   // chớp cả màn hình theo màu chiêu (blend add)
  private flashA = 0;
  private flashDecay = 0;
  /** Ô của tướng SSR đã Thăng UR, khóa `phe:ô` (đọc từ BattleInput). */
  private ascended = new Set<string>();
  /** Cấp Binh Khí từ +20, khóa `phe:ô:heroId` (vệt vũ khí đổi màu; đọc UnitInput.weapon, cả hai phe). */
  private weaponLv = new Map<string, number>();
  /** Bậc hào quang theo mốc nuôi, khóa `phe:ô:heroId`, chỉ tướng có sáng. */
  private glowLooks = new Map<string, GlowLook>();
  /** Lớp chung của hào quang: quầng mọi tướng ngay dưới lớp con rối, ánh vũ khí và vệt chạy ngay trên (hai batch add cả sân). */
  private glowUnder = new Container();
  private glowOver = new Container();
  /** Trang phục theo `phe:ô:heroId` (UnitInput.skin; skinArtId lọc skin không thuộc tướng). */
  private skins = new Map<string, string>();
  private cutin = new Container();      // ngoài root: không bị blur, không bị rung
  private directorLayer = new Container();   // trên cut-in: viền phim, phụ đề, banner của Rạp (cb.director)
  private dirUnits: DirectorUnit[] = [];
  private sim: Battle;
  private sfx: BattleSfx;
  private slots: Slot[] = [];
  private byUid = new Map<string, Slot>();
  private skills = new Map<string, SkillDef>();
  readonly fx: FxStage;
  /** Luật biến đổi trên sân (vfx/Modifiers.ts) và bảng luật đầu trận (khi cb.rules). */
  readonly mods: ModifierFx;
  private rulesBoard: RulesBoard | null = null;
  /** Thẻ HUD luật boss đang chạy (sự kiện rules), dựng khi có luật boss đầu tiên. */
  private liveRules: LiveRulesChip | null = null;
  private floaters: Floaters;
  private tags = new TintFloaters(40);
  private modeBanner = new ModeBanner();
  /** Lần cuối hiện chữ tên trạng thái theo loại (thời gian sim). */
  private lastLabel = new Map<IconKind, number>();
  /** Hiệu ứng trạng thái bám thân (vfx/StatusAuras.ts), dựng lười khi atlas v2 sẵn. */
  private auras: StatusAuras | null = null;
  private banner: BitmapText;            // tên chiêu nhỏ giữa màn: boss, tướng chưa có tranh ngầu, Bỏ hoạt ảnh
  /** Dải chân dung tuyệt kỹ (UltStrip.ts), trong container giữa root và cut-in: không rung, không filter. */
  private strip: UltStrip;
  /** Cut-in chiêu Siêu Việt: băng chéo giữa màn, lớn hơn dải tuyệt kỹ. Bận thì về dải mực nhỏ ở mép trên. */
  private tcCut: TcCutin;
  /** Cut-in Hợp Kích (ComboCutin.ts): thay dải chân dung khi attack có combo. */
  private combo: ComboCutin;
  private ultDimSeen = -1;
  private ultCasterSeen: string | null = null;
  private lastPose: CamPose = { scale: 1, ox: 0, oy: 0 };
  private readonly reduced: boolean;
  private barks = new Barks();
  private lastDownBark = -1e9;           // câu "bị hạ" cách nhau ít nhất 3 giây thật
  /** Dải mực tên chiêu Siêu Việt ở mép trên (ngoài root: không rung, không filter), dựng lần đầu có chiêu Siêu Việt. */
  private tcBand: {
    view: Container; ink: Sprite; line: Sprite; seal: Sprite; dot: Sprite; name: BitmapText; sub: BitmapText;
    /** Phần riêng của dải Thiên Mệnh (UR): dải son lót dưới nét mực, vòng đồng quanh dấu, chữ "Thiên Mệnh". */
    under: Sprite; ring: Sprite; tag: BitmapText;
  } | null = null;

  // Ngưỡng cao: chỉ hiệu ứng thật sáng (lõi vệt, tia lửa, vòng quét) mới tỏa. Ngưỡng cũ 0,42 làm cả nhân vật da sáng,
  // áo trắng và bóng chớp trúng đòn tỏa thành mảng cháy trong khung chạm của tuyệt kỹ.
  // quality 3 (3 lượt blur) cả trên máy bàn, blur nhích lên bù: trận 5v5 toàn tướng đánh xa bật bloom hơn nửa thời gian,
  // lượt blur thứ tư đẩy khung đỉnh vượt 30 draw call.
  private bloom = new AdvancedBloomFilter({ threshold: 0.72, bloomScale: BLOOM_BASE, brightness: BLOOM_BRIGHT, blur: MOBILE ? 5 : 8, quality: 3 });
  /** Cửa sổ bloom 0,5 giây mỗi tuyệt kỹ, mở lúc chạm đích, tuyệt kỹ liền nhau gộp một lần (bloomBudget.ts, ?bloomcap=0 tắt). */
  private bloomBudget = new BloomBudget();
  private zoom = new ZoomBlurFilter({ strength: 0, innerRadius: 80, radius: -1, center: { x: 0, y: 0 } });
  private shock = new ShockwaveFilter({ center: { x: 0, y: 0 }, speed: 1100, amplitude: 26, wavelength: 150, brightness: 1.15, radius: -1, time: 0 });
  private fxOn = { bloom: false, zoom: false, shock: false };

  private cam = { trauma: 0, scale: 1, ox: 0, oy: 0 };
  private speed = 1;
  private slow = 1;
  private slowUntil = 0;                 // mốc thời gian thực (ms) hết slow-mo
  private hitStopMs = 0;
  private acc = 0;                       // thời gian sim dồn lại chưa đủ một TICK
  private running = false;
  private finished = false;
  private skipped = false;
  private destroyed = false;
  private lastSecond = -1;
  private ultSeen = new Set<string>();
  private cutBusyUntil = 0;              // còn trong cửa sổ tuyệt kỹ (bloom giữ bật tới mốc này)
  private ultQuietUntil = -1;            // Bỏ hoạt ảnh tuyệt kỹ: mốc thời gian sim (tcNow) hết cửa sổ tuyệt kỹ
  private resolveEnd!: () => void;
  private endSignal = new Promise<void>(r => { this.resolveEnd = r; });
  private realNow = 0;
  /** Đòn có Hit.at (lan theo nhịp, chuỗi lửa): chờ tới giờ sim at mới hiện số, giật, máu. Trận xong thì xả hết. */
  private deferredHits: { at: number; run: () => void }[] = [];
  /** Mốc realNow tới đó dải Thiên Mệnh UR đang giữ chỗ. */
  private tmBandUntil = 0;
  private paused = false;

  // Giữ Cổng (cb.mode 'defense')
  private readonly defense: boolean;
  /** Hiệu ứng Cổng; null ngoài chế độ defense. */
  readonly gateFx: GateFx | null = null;
  private gateSlot: Slot | null = null;
  private gateStageSeen: GateStage = 0;
  /** Biên và vị trí camera defense (pixel màn hình, cùng hệ với cam.ox, cam.oy). */
  private pan = { base: 1, ready: false };
  /** Sóng vừa phát trong bước sim này: gom điểm sinh của các spawn theo sau rồi gọi waveSpawn một lần. */
  private pendingWave: { index: number; total: number; pts: Pt[]; boss: boolean } | null = null;
  /** Quái còn sống của từng sóng (uid), để biết lúc dọn xong sóng. */
  private waveLeft = new Map<number, Set<string>>();
  private waveOf = new Map<string, number>();
  private barOrder: Slot[] = [];
  private byFeet = (a: Slot, b: Slot) => b.view.root.y - a.view.root.y;

  // Săn Boss (cb.mode 'boss')
  private readonly bossMode: boolean;
  /** Hiệu ứng Săn Boss; null ngoài chế độ boss. */
  readonly bossFx: BossFx | null = null;
  private bossSlot: Slot | null = null;
  /** Ảnh nền và hai bản soi gương (boss), để tô tối lúc chuyển pha. */
  private bgs: Sprite[] = [];
  /** Độ tối nền (tween lúc chuyển pha) và phần ngả son giữ ở pha cuối. */
  /** ult: độ tối của dải chân dung (0 tới 1, nền xuống ULT.bgDim). */
  private bgLook = { dim: 0, son: 0, ult: 0 };
  private bossLast = false;
  private bossBodyPt: BossBody = { x: 0, y: 0, r: 0 };
  /** Linh Thú hai phe [ta, địch] và vòng hồi chiêu dưới chân (một Graphics cho cả hai). */
  private pets: [PetSlot | null, PetSlot | null] = [null, null];
  private petRing: Graphics | null = null;

  // Sân sống, vào trận, kết thúc
  /** Lớp sân sống (sương, mây, chim, hạt theo chương, cảnh tiền mực); null khi cb.stage false hoặc ?stage=0. */
  private stage: Stage | null = null;
  /** Vòng ô đứng (cb.grid), null khi 'off'. */
  private grid: Graphics | null = null;
  /** Chữ dập giữa sân: Khai Chiến, Chiến Thắng, Thất Bại, Hết Giờ. */
  private stamp: Stamp;
  /** Bản xem lại (input mang lệnh đã ghi): không có chữ Khai Chiến. */
  private readonly replay: boolean;
  private readonly viewer: ViewerSide;
  /** Trận kết thúc vì hết giờ (sự kiện end ở mốc maxTime): không chậm, chữ Hết Giờ. */
  private timedOut = false;

  constructor(private app: Application, input: BattleInput, private content: Content, private cb: BattleCallbacks = {}) {
    // Thăng UR: SSR đã thăng dùng cut-in và dải tên bản UR như tướng UR thật (khóa phe:ô).
    for (const [side, team] of [[0, input.left], [1, input.right]] as const) for (const u of team.units) {
      if (u.ascended) this.ascended.add(`${side}:${u.cell}`);
      if (u.skin && skinArtId(u.heroId, u.skin) !== u.heroId) this.skins.set(`${side}:${u.cell}:${u.heroId}`, u.skin);
    }
    // Nạp sẵn atlas VFX riêng của skin đang mặc để lần tung chiêu đầu đã có hình.
    for (const skin of new Set(this.skins.values())) SKIN_FX_PRELOAD[skin]?.();
    // Atlas VFX riêng của quái Mùa 2 (pha mở màn chạy ngay giây 0 nên phải nạp trước).
    for (const u of [...input.left.units, ...input.right.units]) MONSTER_FX_PRELOAD[u.heroId]?.();
    // Binh Khí và hào quang của cả hai phe (đội phòng thủ Đấu trường, Bang chiến, tướng mượn đi qua heroInput).
    for (const [side, team] of [[0, input.left], [1, input.right]] as const) for (const u of team.units) {
      const key = `${side}:${u.cell}:${u.heroId}`;
      const lv = unitWeaponLevel(u);
      if (lv >= WEAPON_GLOW_FROM) this.weaponLv.set(key, lv);
      const def = content.heroes[u.heroId];
      const skin = this.skins.get(key);
      const look = def ? glowOf({ heroId: u.heroId, weapon: lv || undefined, transcend: u.transcend, ascended: u.ascended }, def, skin ? skinTone(skin) : undefined) : null;
      if (look && hasGlow(look) && cb.glow !== false && !GLOW_OFF) this.glowLooks.set(key, look);
    }
    for (const h of Object.values(content.heroes)) {
      this.skills.set(h.basic.id, h.basic);
      if (h.ultimate) this.skills.set(h.ultimate.id, h.ultimate);
      if (h.transcend) this.skills.set(h.transcend.id, h.transcend);
      // Pha boss đổi chiêu: chiêu mới cũng phải tra được theo id khi sự kiện tới.
      for (const p of h.phases ?? []) {
        if (p.basic) this.skills.set(p.basic.id, p.basic);
        if (p.ultimate) this.skills.set(p.ultimate.id, p.ultimate);
      }
    }
    // Filter xuất cả khung hình ở độ phân giải của nó: để thấp hơn renderer là cả cảnh vỡ hạt.
    for (const f of [this.bloom, this.zoom, this.shock]) f.resolution = app.renderer.resolution;
    this.sim = new Battle(input, content);
    // Đòn thường của tướng đánh xa nhả đạn: tiếng bắn theo loại đạn, tiếng trúng theo kiểu trúng suy từ đạn (khớp hình).
    const rangedBasic = new Set(this.sim.units.filter(u => !u.melee).map(u => u.skills.basic.id));
    const ranged = (id: string) => rangedBasic.has(id);
    this.sfx = new BattleSfx(sfxContent(content), this.sim, undefined, {
      music: cb.music ?? null,
      // Trang phục đang mặc theo uid (skins điền ở trên, trước khi dựng BattleSfx) cho lớp tiếng skin Mùa 2.
      skinOf: uid => {
        const u = this.sim.units.find(x => x.uid === uid);
        return u ? this.skins.get(`${u.side}:${u.cell}:${u.def.id}`) : undefined;
      },
      hitType: id => {
        const sk = this.skills.get(id);
        return skillVfx(id)?.hit ?? (sk && ranged(id) ? hitTypeFor(sk, animFor(sk, false), true) : null);
      },
      projectile: id => {
        const sk = this.skills.get(id);
        return sk && ranged(id) ? projectileFor(sk, animFor(sk, false)).kind : skillVfx(id)?.projectile?.kind ?? null;
      }
    });

    const bg = new Sprite(battleBg(cb.bg));
    this.defense = cb.mode === 'defense';
    this.bossMode = cb.mode === 'boss';
    this.bgs.push(bg);
    this.unitLayer.sortableChildren = true;   // xếp theo y mỗi khung: ai đứng thấp hơn vẽ đè lên
    this.fx = new FxStage(this, this.unitLayer);
    const reduced = reducedMotion(app.canvas.parentElement);
    this.reduced = reduced;
    this.stamp = new Stamp(reduced);
    this.replay = cb.replay ?? input.inputs !== undefined;
    this.viewer = cb.viewer === undefined ? 0 : cb.viewer;
    const heroIds = new Set<string>();
    for (const u of [...input.left.units, ...input.right.units, ...(input.waves ?? []).flatMap(w => w.units)]) heroIds.add(u.heroId);
    this.strip = new UltStrip(() => app.screen, this.locateUlt, r => this.ultStart(r), reduced, content, perfFlags.ultFontBattle ? heroIds : undefined);
    this.strip.minTop = this.bossMode ? BOSS_VIEW_TOP : VIEW_TOP;
    this.combo = new ComboCutin(() => app.screen, reduced, r => this.ultStart(r));
    this.combo.minTop = this.strip.minTop;
    // Trang phục: hai ô chân dung Hợp Kích dùng tranh skin của tướng đang mặc (theo phe).
    this.combo.artOf = (h, side) => this.slots.find(s => s.sim.side === side && s.view.def.id === h && !s.view.kind)?.art ?? h;
    this.tcCut = new TcCutin(() => app.screen, reduced, r => this.tcStart(r), () => { if (!this.reduced) this.shake(0.45); },
      r => this.showTcBand({ name: r.name, sub: r.sub } as SkillDef, r.side, r.ur));
    this.tcCut.minTop = this.strip.minTop;
    this.tcCut.blocked = () => this.strip.busy || this.combo.busy;
    this.mods = new ModifierFx(input.modifiers ?? [], this.fx, { unit: uid => this.byUid.get(uid), units: () => this.slots }, reduced);
    if (cb.rules && this.mods.active) this.rulesBoard = new RulesBoard(this.mods.mods, reduced);
    this.floaters = new Floaters(80);
    // Thứ tự lớp gom theo blend để ít draw call: nền và vết nứt (thường), vòng sóng đất (add), con rối, thanh máu, tên
    // (thường), bụi đá đồ ăn (thường), mọi thứ phát sáng kể cả đuôi đạn (add), đầu đạn có viền và chữ hài (thường), số bay.
    // Luật biến đổi: vùng chậm và dấu dưới chân ngay trên lớp ground (cùng blend add), ổ khóa và nhãn luật trên tên tướng.
    this.world.addChild(bg, this.fx.ground, this.mods.under, this.unitLayer, this.barLayer, this.labelLayer, this.mods.over, this.fx.over, this.fx.glow, this.fx.top, this.floaters.view, this.tags.view, this.barks.view);
    // Lớp đổi cấu trúc thường xuyên (con rối xếp lại xương, bật tắt chớp trúng đòn và bóng mờ; pool hiệu ứng, vệt vũ khí,
    // số bay bật tắt sprite) thành render group riêng: Pixi 8 dựng lại danh sách lệnh vẽ theo từng render group, nên một
    // sprite hiệu ứng bật lên chỉ dựng lại lớp của nó thay vì cả sân. Mỗi nhóm tách batch ở mép nhóm,
    // thêm tối đa vài draw call.
    // Chỉ ba lớp đổi nhiều nhất (đo bằng bẫy structureDidChange): lớp tướng, lớp phát sáng (pool sprite
    // sáng, vệt vũ khí, đuôi đạn), số bay. Thêm lớp ground, top thì draw call tăng thêm mà dựng lại không giảm bao nhiêu.
    if (perfFlags.renderGroups) for (const c of [this.unitLayer, this.fx.glow, this.floaters.view]) c.isRenderGroup = true;
    if (this.defense) {
      // Nền soi gương phía dưới mép 1280: camera nhích xuống để thấy trọn Cổng trên hàng chân dung mà không lộ mép nền.
      // Cùng texture với nền nên gộp chung một draw call.
      const mirror = new Sprite(bg.texture);
      mirror.scale.y = -1;
      mirror.y = LOGICAL_H * 2;
      this.world.addChildAt(mirror, 1);
      this.bgs.push(mirror);
      const gfx = new GateFx(this.fx, { gate: { x: LOGICAL_W / 2, y: GATE.bottom, w: GATE.w, h: GATE.h } }, reduced);
      this.gateFx = gfx;
      // Cổng dịch chuyển nằm trên mặt đất ngay sau lớp ground; mảnh vỡ, chớp, vệt đổi chỗ ngay trên lớp con rối.
      this.world.addChildAt(gfx.under, this.world.getChildIndex(this.fx.ground) + 1);
      this.world.addChildAt(gfx.over, this.world.getChildIndex(this.unitLayer) + 1);
    }
    if (this.bossMode) {
      // Nền soi gương trên và dưới: camera lùi và hạ xuống để thấy trọn boss to dưới HUD mà không lộ mép nền.
      for (const y of [0, LOGICAL_H * 2]) {
        const m = new Sprite(bg.texture);
        m.scale.y = -1;
        m.y = y;
        this.world.addChildAt(m, 1);
        this.bgs.push(m);
      }
      const bfx = new BossFx(this.fx, reduced);
      this.bossFx = bfx;
      this.world.addChildAt(bfx.under, this.world.getChildIndex(this.fx.ground) + 1);
      this.world.addChildAt(bfx.over, this.world.getChildIndex(this.unitLayer) + 1);
    }
    // Vòng ô đứng rồi hạt, chim của sân sống ngay trên ảnh nền và các bản soi gương, dưới lớp ground (cùng blend thường
    // với nền nên gộp batch); mây và sương blend screen thêm đúng một batch.
    const gridMode = cb.grid ?? 'fade';
    if (gridMode !== 'off') {
      this.grid = makeGrid();
      this.world.addChildAt(this.grid, this.world.getChildIndex(this.fx.ground));
    }
    if (cb.stage !== false && !STAGE_OFF) {
      this.stage = new Stage({
        renderer: app.renderer, bg: cb.bg, mode: this.defense ? 'defense' : this.bossMode ? 'boss' : 'normal', reduced,
        quality: () => battlePrefs.quality
      });
      this.world.addChildAt(this.stage.back, this.world.getChildIndex(this.fx.ground));
      // Mây và sương (screen) ngay dưới render group con rối: một batch riêng, không tách batch nền với vết nứt của ground.
      this.world.addChildAt(this.stage.veil, this.world.getChildIndex(this.unitLayer));
      // Cảnh tiền mực ngay sau render group lớp con rối: trên tướng, dưới thanh máu, VFX, số bay; gộp batch với thanh máu.
      this.world.addChildAt(this.stage.front, this.world.getChildIndex(this.unitLayer) + 1);
    }
    // Hào quang tướng. Lớp dưới ngay trước lớp con rối (sau sương), lớp trên ngay sau (trước cảnh tiền, thanh máu);
    // không làm render group (cấu trúc hầu như không đổi trong trận: hạt đi qua FxStage, vệt chạy chỉ đổi alpha; đo render group
    // không nhẹ hơn). Không có tướng sáng thì hai lớp rỗng, không tốn draw call.
    this.world.addChildAt(this.glowUnder, this.world.getChildIndex(this.unitLayer));
    this.world.addChildAt(this.glowOver, this.world.getChildIndex(this.unitLayer) + 1);

    // Icon trạng thái nướng thành một atlas trước khi dựng tướng (StatusIcons.ts).
    if (perfFlags.bakeIcons) bakeStatusIcons(app.renderer);
    // Cổng (chế độ defense) sinh ngay trong constructor của sim nên đã có trong snaps từ đầu.
    for (const s of this.sim.snaps) this.addSlot(s);
    this.gateSlot = this.slots.find(sl => sl.view.isGate) ?? null;
    this.bossSlot = this.bossMode ? this.slots.find(sl => sl.view.big) ?? null : null;
    this.setupPets(input);

    this.overlay.tint = 0x000000; this.overlay.alpha = 0;
    this.flashLayer.blendMode = 'add'; this.flashLayer.alpha = 0; this.flashLayer.visible = false;
    this.root.addChild(this.world, this.overlay, this.flashLayer);

    // Tên chiêu nhỏ giữa màn (boss, tướng chưa có tranh ngầu, Bỏ hoạt ảnh). Dải chân dung nằm riêng (this.strip).
    this.banner = new BitmapText({ text: ' ', style: { fontFamily: FONT_BANNER, fontSize: 64 } });
    this.banner.anchor.set(0.5); this.banner.alpha = 0;
    this.cutin.addChild(this.modeBanner.view, this.banner, this.stamp.view);
    if (this.rulesBoard) this.cutin.addChild(this.rulesBoard.view);

    this.container.addChild(this.root, this.strip.view, this.combo.view, this.tcCut.view, this.cutin, this.directorLayer);
    app.stage.addChild(this.container);
    this.layout();
    app.renderer.on('resize', this.layout);
    app.ticker.add(this.tick);
    this.warmFilters();
    // Cài font nxt-tc và dựng dải tên chiêu thứ 4 lúc dựng trận, không để lần tung đầu giật 0,2 đến 1,9 giây.
    if (this.slots.some(sl => sl.sim.skills.transcend)) this.buildTcBand();
    this.warmTextures(input);
    cb.director?.attach({ app, layer: this.directorLayer, slowMo: (f, ms) => this.slowDown(f, ms) });
  }

  /**
   * Làm nóng shader của filter toàn màn hình (bloom, zoom blur, shockwave) lúc dựng trận (vẽ nháp mọi
   * material trước khi vào trận). Không làm thì lần đầu filter bật (khung mở tuyệt kỹ đầu tiên) phải biên dịch chương trình
   * WebGL giữa trận: khung đó dài 60 đến 100 ms ở máy dev. Vẽ một ô 16x16 có đủ filter vào RenderTexture
   * nhỏ, một lần cho mỗi renderer (chương trình được Pixi giữ trong bộ đệm theo mã nguồn shader).
   */
  private warmFilters() {
    const r = this.app.renderer;
    if (!perfFlags.warmFilters || warmed.has(r)) return;
    warmed.add(r);
    const probe = new Container();
    const s = new Sprite(Texture.WHITE);
    s.width = s.height = 16;
    probe.addChild(s);
    probe.filterArea = new Rectangle(0, 0, 16, 16);
    const rt = RenderTexture.create({ width: 16, height: 16, resolution: r.resolution });
    for (const list of [[this.bloom], [this.zoom], [this.shock], [this.bloom, this.zoom, this.shock]]) {
      probe.filters = list;
      r.render({ container: probe, target: rt, clear: true });
    }
    probe.filters = null;
    probe.destroy({ children: true });
    rt.destroy(true);
  }

  /**
   * Xếp trước sau trong lớp tướng theo y, nhưng chỉ ghi zIndex khi thứ tự thật sự đổi. Pixi 8 coi mỗi lần đổi zIndex là đổi
   * cấu trúc: dựng lại danh sách lệnh vẽ của cả render group (cả sân) ở khung đó. Ghi zIndex = y mỗi khung như trước làm
   * mọi khung có tướng di chuyển đều dựng lại (khoảng 9% thời gian CPU trận). Thứ tự giữ nguyên thì zIndex
   * cũ vẫn xếp đúng; con của lớp không phải tướng (bóng mờ, cọc tre) so bằng zIndex của chính nó.
   */
  private syncDepth() {
    if (!perfFlags.lazyDepth) { for (const sl of this.slots) sl.view.root.zIndex = sl.z; return; }
    let prev = -Infinity;
    for (const c of this.unitLayer.children) {
      const z = this.slotOfRoot.get(c)?.z ?? c.zIndex;
      if (z < prev) { for (const sl of this.slots) sl.view.root.zIndex = sl.z; return; }
      prev = z;
    }
  }

  /**
   * Tải sẵn lên GPU mọi texture trận sẽ dùng (vẽ nháp mọi material trước khi vào trận): ảnh trên sân lúc
   * dựng, rig của quái các sóng Giữ Cổng (chưa có trên sân), atlas VFX, art rồng. Không làm thì lần đầu một texture được vẽ
   * (sóng mới vào, rồng bay ra) Pixi mới upload giữa trận: khung đó dài vài chục ms trên máy yếu. Lúc dựng trận là lúc đang
   * tải nên tốn thêm vài ms ở đây không ai thấy.
   */
  private warmTextures(input: BattleInput) {
    if (!perfFlags.warmTextures) return;
    const sys = (this.app.renderer as unknown as { texture?: { initSource?: (s: TextureSource) => unknown } }).texture;
    if (!sys?.initSource) return;
    const seen = new Set<TextureSource>();
    const up = (src: TextureSource | null | undefined) => {
      if (!src || seen.has(src) || src.destroyed) return;
      seen.add(src);
      sys.initSource!(src);
    };
    const walk = (c: Container) => {
      if (c instanceof Sprite) up(c.texture.source);
      for (const ch of c.children) walk(ch);
    };
    walk(this.container);
    const onField = new Set(this.slots.map(sl => sl.view.def.id));
    // Quái các sóng và đơn vị triệu hồi giữa trận (spawnHeroIds) cũng đẩy texture lên GPU trước, lần ra sân đầu không khựng.
    const later = [...(input.waves ?? []).flatMap(w => w.units.map(u => u.heroId)), ...spawnHeroIds(input, this.content)];
    for (const id of later) {
      if (onField.has(id)) continue;
      onField.add(id);
      const { puppet } = createPuppet(id);
      walk(puppet);
      puppet.destroy({ children: true });
    }
    up(atlasSource());
    for (const src of dragonSources()) up(src);
    for (const src of v2Sources()) up(src);
    const petIds = this.pets.flatMap(p => (p ? [p.petId] : []));
    for (const src of petSources(petIds)) up(src);
    // Gói ảnh hiệu ứng riêng (vfx/packs.ts) của đúng các đơn vị trận này: preloadHeroes đã nạp, ở đây xin thêm gói còn thiếu
    // (Linh Thú, trận dựng không qua preloadHeroes) và đẩy gói đã có lên GPU. Gói của phe vắng mặt không đụng tới.
    const fxIds = [...onField, ...this.skins.values(), ...petIds];
    requestPacks(fxIds);
    for (const src of packSources(fxIds)) up(src);
  }

  private cue(c: DirectorCue) { if (!this.destroyed) this.cb.director?.cue(c); }

  /**
   * Cú gục này kết thúc trận (cue down last): sim đã xong, hoặc phe người gục không còn người thật nào (đòn chém giữa bước
   * hạ người cuối thì sim chỉ phân thắng bại ở đầu bước sau). Giữ Cổng hết quái giữa hai sóng chưa phải hết trận nên chỉ
   * tin sim.done.
   */
  private finalBlow(side: 0 | 1) {
    if (this.sim.done) return true;
    if (this.defense) return false;
    return !this.sim.units.some(u => u.side === side && u.alive && !u.temp && !u.gate);
  }

  /** Camera của khung này: Director (Rạp, camera đạo diễn) trả camera thay thế, không có thì camera của BattleView. */
  private directorPose(realDt: number): CamPose {
    const d = this.cb.director;
    if (!d) return this.cam;
    this.barks.view.visible = !d.hideBarks;
    const list = this.dirUnits;
    list.length = 0;
    for (const sl of this.slots) {
      const v = sl.view;
      if (v.isGate || v.gone) continue;
      list.push({ uid: sl.sim.uid, heroId: v.def.id, side: sl.sim.side, x: v.root.x, y: v.root.y, h: v.height, alive: v.alive,
        hp: sl.sim.maxHp > 0 ? Math.max(0, sl.sim.hp) / sl.sim.maxHp : 0, hero: v.isHero, big: v.big });
    }
    const s = this.app.screen;
    return d.frame({
      realDt, time: this.sim.time, screen: { w: s.width, h: s.height }, base: this.cam, units: list,
      mode: this.defense ? 'defense' : this.bossMode ? 'boss' : 'normal', live: this.running && !this.sim.done
    }) ?? this.cam;
  }

  // Điều khiển từ UI
  setSpeed(s: number) { this.speed = s; gsap.globalTimeline.timeScale(s); }
  /**
   * Bảng tạm dừng của HUD: dừng hẳn trận. Ticker Pixi của view đứng (sim, camera, dải tuyệt kỹ, vẽ), tween và delayedCall
   * đứng (gsap.globalTimeline), và ngủ luôn gsap.ticker để số bay, hiệu ứng Rạp (hàm trên gsap.ticker, không thuộc
   * timeline) không trôi ngầm. Lúc thức, GSAP cắt quãng ngủ còn 33 ms (lagSmoothing mặc định), Pixi start() đặt lại lastTime.
   */
  setPaused(on: boolean) {
    if (on === this.paused || (on && this.destroyed)) return;
    this.paused = on;
    if (on) {
      this.app.ticker.stop();
      gsap.globalTimeline.pause();
      gsap.ticker.sleep();
    } else {
      gsap.ticker.wake();
      gsap.globalTimeline.resume();
      if (!this.destroyed) this.app.ticker.start();
    }
  }
  get isPaused() { return this.paused; }
  /** Chỉ dùng khi debug. */
  debugState() {
    return { time: this.sim.time, done: this.sim.done, text: this.banner.text, banner: this.banner.alpha, strip: this.strip.alpha, ultDim: this.strip.dim, overlay: this.overlay.alpha, filters: { ...this.fxOn } };
  }
  get battle() { return this.sim; }

  /** Bỏ qua: chạy sim tới cuối không diễn, nhảy thẳng tới kết quả. */
  skip() {
    if (this.finished || this.destroyed) return;
    this.setPaused(false);
    this.skipped = true;
    this.sim.runToEnd();
    this.sfx.stop();
    killAllTweens();
    gsap.globalTimeline.timeScale(this.speed);
    this.fx.clear(); this.auras?.clear(); this.floaters.clear(); this.tags.clear(); this.barks.clear(); this.modeBanner.clear();
    this.strip.drop(); this.combo.drop(); this.tcCut.drop(); this.applyUltDim();
    if (this.tcBand) this.tcBand.view.visible = false;
    this.gateFx?.clear(); this.pendingWave = null;
    if (this.bossFx) {
      // Hiệu ứng dọn hết; màu boss và nền theo pha sim đã tới ở cuối trận (snapTo bên dưới giữ baseTint).
      this.bossFx.clear();
      const boss = this.bossSlot;
      if (boss) {
        const n = boss.view.def.phases?.length ?? 0;
        const ph = boss.sim.phase;
        this.bossLast = n > 0 && ph >= n;
        boss.view.bossLook(this.bossLast ? 2 : ph > 0 ? 1 : 0);
      }
      gsap.killTweensOf(this.bgLook);
      this.bgLook.dim = 0; this.bgLook.son = this.bossLast ? BOSS_RAGE_BG : 0;
      this.applyBgLook();
    }
    this.rulesBoard?.collapse();
    // Cắt chữ Khai Chiến đang dập; vòng ô đứng (tween mờ vừa bị giết) ẩn luôn.
    this.stamp.clear();
    this.hideGrid();
    // Đơn vị sinh trong lúc chạy tới cuối chưa có hình (sự kiện spawn không được diễn).
    for (const s of this.sim.snaps) if (!this.byUid.has(s.uid)) this.addSlot(s)?.view.hideName(0);
    for (const sl of this.slots) {
      sl.trail.clear(); sl.fly = null;
      // Đơn vị tạm đã hết (máu 0 ở cuối trận) thì ẩn hẳn, không nằm lại như tướng gục.
      if ((sl.view.kind === 'summon' || sl.view.kind === 'decoy') && sl.sim.hp <= 0) sl.view.gone = true;
    }
    this.flashA = 0; this.flashLayer.visible = false;
    this.overlay.alpha = 0; this.banner.alpha = 0;
    this.fxOn = { bloom: false, zoom: false, shock: false }; this.applyFilters();
    this.bloomBudget.reset(); this.bloom.bloomScale = BLOOM_BASE; this.bloom.brightness = BLOOM_BRIGHT;
    this.hitStopMs = 0; this.slow = 1;
    for (const sl of this.slots) {
      sl.px = sl.sim.x; sl.py = sl.sim.y;
      sl.view.snapTo(sl.sim.hp);
      sl.view.setRage(sl.sim.rage);
    }
    if (this.gateSlot) this.gateStageSeen = this.gateSlot.view.gateStage;
    this.end();
  }

  async run() {
    // Bỏ qua trong lúc mở màn: skip() giết mọi tween kể cả delayedCall mà intro() đang chờ, nên đợi cái nào xong trước.
    await Promise.race([this.intro(), this.endSignal]);
    if (this.destroyed) return;
    // Bảng luật: trận chạy khi bảng bắt đầu thu về góc (hết giờ hoặc chạm).
    if (this.rulesBoard) await Promise.race([this.rulesBoard.ready, this.endSignal]);
    if (this.destroyed) return;
    // Trận bắt đầu thì vòng ô đứng mờ đi, chữ Khai Chiến dập giữa sân (sim chạy luôn, không chờ chữ).
    if (!this.finished) { this.fadeGrid(); this.startBeat(); }
    this.running = true;
    this.cue({ t: 'start' });
    await this.endSignal;
    if (this.destroyed) return;
    // Đòn kết liễu chậm 0,35 giây thật rồi chữ Chiến Thắng hay Thất Bại dập 0,6 giây; kết quả mở sau khi chữ tan.
    const beat = this.endBeat();
    await this.wait(0.9);
    if (this.destroyed) return;
    const winner = this.sim.winner;
    const flawless = winner === 0 && this.slots.every(sl => sl.sim.side !== 0 || !sl.view.isHero || sl.view.alive);
    this.cue({ t: 'end', winner: winner === 0 || winner === 1 ? winner : null, flawless, duration: this.sim.time, skipped: this.skipped });
    const sound = resultSoundFor(winner === 0 || winner === 1 ? winner : null, this.viewer);
    this.sfx.result(sound === null ? null : sound === 'win');
    for (const sl of this.slots) if (sl.view.alive && sl.view.acts && sl.sim.side === this.sim.winner) sl.view.play('victory');
    for (const ps of this.pets) ps?.view.play(ps.side === winner ? 'win' : 'lose');
    this.winBark();
    await Promise.all([this.wait(1.0), beat]);
    if (!this.destroyed) this.cb.onEnd?.(this.sim.result());
  }

  // Vòng ô đứng, Khai Chiến, nhịp kết thúc
  /** Đang chiếu Rạp (BattleDirector.theaterOn; Director không khai trường này thì coi như không). */
  private get theater() { return !!(this.cb.director as { theaterOn?: boolean } | undefined)?.theaterOn; }

  private fadeGrid() {
    const g = this.grid;
    if (!g || this.cb.grid === 'keep') return;
    gsap.to(g, { alpha: 0, duration: STAGE.grid.fade, ease: 'power1.out', onComplete: () => this.hideGrid() });
  }

  private hideGrid() {
    const g = this.grid;
    if (!g || this.cb.grid === 'keep') return;
    gsap.killTweensOf(g);
    g.alpha = 0; g.visible = false;
  }

  /**
   * Chữ Khai Chiến lúc trận bắt đầu. Bỏ khi: Bỏ hoạt ảnh tuyệt kỹ (battlePrefs.skipCutin), giảm chuyển động, bản xem lại
   * (input có lệnh đã ghi), Rạp đang chiếu (Rạp có băng mở màn riêng), sân sống tắt (cb.stage false, ?stage=0).
   */
  private startBeat() {
    if (!this.stage || this.noCut || this.reduced || this.replay || this.theater) return;
    void this.stamp.show('start');
  }

  /**
   * Nhịp kết thúc: đòn kết liễu chậm (đặt ở sự kiện end), chờ END_SLOW_MS mili giây thật rồi dập chữ. Hết giờ: không chậm, chữ
   * Hết Giờ ngay. Bỏ qua (skip) hay sân sống tắt: không gì cả. Rạp: chỉ chậm, không chữ (Rạp có caption cuối trận riêng).
   */
  private async endBeat(): Promise<void> {
    if (this.skipped || this.destroyed || !this.stage) return;
    if (!this.timedOut) await this.realDelay(END_SLOW_MS);
    if (this.skipped || this.destroyed || this.theater) return;
    const w = this.sim.winner;
    const kind: StampKind | null = endStampFor(w === 0 || w === 1 ? w : null, this.viewer, this.timedOut, this.defense);
    if (kind) await this.stamp.show(kind);
  }

  /** Chờ theo giờ thật của ticker trận (tạm dừng thì đứng, hủy trận thì xong ngay). */
  private realDelay(ms: number) {
    const until = this.realNow + ms;
    return new Promise<void>(resolve => {
      const check = () => {
        if (this.destroyed || this.realNow >= until) { this.app.ticker.remove(check); resolve(); }
      };
      this.app.ticker.add(check);
      if (this.destroyed) resolve();
    });
  }

  destroy() {
    if (this.destroyed) return;
    this.setPaused(false);
    this.destroyed = true;
    this.cb.director?.detach();
    this.sfx.dispose();
    this.resolveEnd();
    this.app.ticker.remove(this.tick);
    this.app.renderer.off('resize', this.layout);
    // Giết tween của mọi thứ sắp hủy trước (filter, cut-in, số bay, từng tướng), rồi mới quét toàn cục: Container Pixi
    // đã hủy có position null, tween nào còn ghi x, y vào nó sẽ ném "Cannot set properties of null".
    gsap.killTweensOf([this.bloom, this.zoom, this.shock, this.overlay, this.banner, this.banner.scale, this.world, this.cutin, this.bgLook]);
    this.killTcBand();
    if (this.grid) gsap.killTweensOf(this.grid);
    this.stamp.destroy();
    this.stage?.destroy();
    this.stage = null;
    this.strip.destroy();
    this.combo.destroy();
    this.tcCut.destroy();
    this.floaters.stop();
    this.tags.stop();
    this.modeBanner.stop();
    for (const sl of this.slots) sl.view.stop();
    killAllTweens();
    gsap.globalTimeline.timeScale(1);
    for (const sl of this.slots) { sl.trail.destroy(); sl.view.destroy(); }
    for (const ps of this.pets) ps?.view.destroy();
    this.pets = [null, null];
    this.fx.clear(); this.auras?.clear();
    this.gateFx?.clear();
    if (this.bossFx) { this.bossFx.clear(); this.bossFx.destroy(); }
    this.root.filters = null;
    this.fx.glow.filters = null;
    this.container.destroy({ children: true });
    // Filter hủy sau một khung đã vẽ không có chúng: hủy ngay thì bind group của shader còn giữ texture của filter, Pixi cảnh
    // báo "[BindGroup] a 'textureSource' was destroyed while still bound to a shader" mỗi lần rời trận có tuyệt kỹ.
    // Ticker dừng (tab ẩn) thì hủy sau 1 giây.
    const filters = [this.bloom, this.zoom, this.shock];
    let gone = false;
    const kill = () => { if (gone) return; gone = true; for (const f of filters) f.destroy(); };
    this.app.ticker.addOnce(() => this.app.ticker.addOnce(kill, null, UPDATE_PRIORITY.UTILITY), null, UPDATE_PRIORITY.UTILITY);
    setTimeout(kill, 1000);
  }

  // Khung hình
  private layout = () => {
    const w = this.app.screen.width, h = this.app.screen.height;
    // Phủ kín chiều cao, cắt bớt hai bên nhưng luôn chừa đủ 600 px logic theo chiều ngang cho sân đấu.
    const s = Math.min(Math.max(w / LOGICAL_W, h / LOGICAL_H), w / 600);
    this.cam.scale = s;
    this.cam.ox = (w - LOGICAL_W * s) / 2;
    this.cam.oy = (h - LOGICAL_H * s) / 2;
    // Defense: followCluster đặt lại tỉ lệ và vị trí ngay khung sau, từ tỉ lệ gốc này.
    if (this.defense || this.bossMode) { this.pan.base = s; this.pan.ready = false; }
    this.world.scale.set(s);
    this.world.position.set(this.cam.ox, this.cam.oy);
    this.overlay.width = w; this.overlay.height = h;
    this.flashLayer.width = w; this.flashLayer.height = h;
    this.root.filterArea = this.app.screen;
    this.cutin.position.set(w / 2, h * 0.47);
    const cs = Math.min(w / LOGICAL_W, h / LOGICAL_H) * 1.15;
    this.cutin.scale.set(cs);
    // Săn Boss: băng pha hạ xuống dưới BossHud (chừng 44 px màn hình) để nhãn pha không bị HUD che.
    this.modeBanner.layout(w / cs, -h * 0.47 / cs, this.bossMode ? 44 / cs : 0);
    this.rulesBoard?.layout(w / cs, -h * 0.47 / cs);
    this.liveRules?.layout(w / cs, -h * 0.47 / cs, this.liveRulesBelow());
    this.layoutTc();
    this.stage?.layout(w, h);
    this.stamp.width = w / cs;
  };

  private tick = (ticker: Ticker) => {
    const realMs = ticker.deltaMS;
    this.realNow += realMs;
    if (this.fxOn.bloom && perfFlags.bloomCap) this.tickBloom();
    if (this.slowUntil && this.realNow >= this.slowUntil) { this.slow = 1; this.slowUntil = 0; }
    if (this.noCut && (this.strip.busy || this.overlay.alpha > 0)) this.dropCutin();
    let scale = this.speed * this.slow;
    if (this.hitStopMs > 0) { this.hitStopMs -= realMs; scale = 0; }
    // Giới hạn bước để tab bị treo lâu rồi quay lại không dồn hàng trăm bước sim một lúc.
    const dt = Math.min(realMs / 1000, 0.1) * scale;

    if (this.running && !this.sim.done) {
      this.acc += dt;
      while (this.acc >= TICK && !this.sim.done) {
        for (const sl of this.slots) { sl.px = sl.sim.x; sl.py = sl.sim.y; }
        const events = this.sim.step();
        for (const e of events) this.handle(e);
        this.flushDeferredHits();
        this.holdBarks();
        if (this.pendingWave) this.flushWave();
        this.labAfterStep?.();
        this.acc -= TICK;
      }
      // Giới hạn theo chế độ (boss 60 giây), không cố định 90.
      const remain = Math.max(0, Math.ceil(this.sim.maxTime - this.sim.time));
      if (remain !== this.lastSecond) {
        this.lastSecond = remain;
        this.cb.onTime?.(remain);
        // Săn Boss: mỗi giây trong 10 giây cuối một tiếng đếm (boss đã gục thì trận xong, không tới đây).
        if (this.bossMode && remain >= 1 && remain <= 10 && !this.sim.done) bossSfx.countdown(remain);
      }
    }
    // Trận xong (kể cả Bỏ qua chạy hết sim một lúc) thì xả các đòn trễ còn chờ.
    if (this.sim.done) this.flushDeferredHits();
    // Sau vòng sim để cut-in kịp hủy tiếng gồng trong cùng khung; tốc độ và slow-mo đi vào đây.
    this.sfx.update(dt, this.speed, this.slow);

    const a = this.sim.done ? 1 : Math.min(1, this.acc / TICK);
    const now = this.sim.time;
    for (const sl of this.slots) {
      let x = sl.px + (sl.sim.x - sl.px) * a;
      let y = sl.py + (sl.sim.y - sl.py) * a;
      let lift = 0;
      if (sl.fly) {
        // Đang bay đổi chỗ: đi theo đường vồng từ chỗ cũ tới chỗ mới, xong thì trả về vị trí sim.
        const f = sl.fly;
        f.t += dt;
        const u = Math.min(1, f.t / f.dur);
        const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
        x = f.fx + (f.tx - f.fx) * e;
        y = f.fy + (f.ty - f.fy) * e;
        lift = Math.sin(u * Math.PI) * f.arc;
        if (u >= 1) sl.fly = null;
      }
      sl.view.place(x, y - lift, sl.sim.facing, this.running && sl.sim.state === 'move');
      // Cổng đứng mép dưới nhưng vẽ sau lưng mọi người: tướng hàng sau đứng trước Cổng vẫn thấy rõ. zIndex chỉ đổi khi
      // thứ tự trước sau đổi (syncDepth sau vòng này).
      sl.z = sl.view.isGate ? -1e4 : y;
      sl.view.update(dt);
      sl.view.updateStatus(now, sl.sim, realMs / 1000);
      sl.view.tickFlash(realMs / 1000);
      // Hào quang theo giây thật (không theo x2, x3, không đứng theo hit-stop), hạ về 0,4 trong cửa sổ bloom tuyệt kỹ.
      if (sl.view.glow) sl.view.tickGlow(Math.min(realMs, 100) / 1000, this.fxOn.bloom ? 0.4 : 1, battlePrefs.quality !== 'low' && !this.reduced);
      sl.trail.update(dt);
      if (sl.tc) sl.view.setTc(this.finished || !sl.view.alive ? null : this.tcProgress(sl, sl.tc), realMs / 1000);
    }
    this.updatePets(dt);
    this.syncDepth();
    this.barks.update(realMs / 1000);
    this.mods.update(dt, now);
    // Bảng luật theo thời gian thật: đọc được như nhau ở x1, x3.
    this.rulesBoard?.update(Math.min(realMs, 100) / 1000);
    if (!this.finished) this.liveRules?.update(now);
    this.updateLab(dt);
    this.fx.update(dt);
    this.statusAuras()?.update(dt, this.slots);
    if (this.defense) {
      this.gateFx?.update(dt);
      this.applyGateLook();
      this.spreadBars(realMs / 1000);
      this.followCluster(realMs / 1000);
    }
    if (this.bossFx) {
      this.trackBoss();
      this.bossFx.update(dt);
      this.followBoss(realMs / 1000);
    }
    if (this.flashA > 0) {
      this.flashA = Math.max(0, this.flashA - this.flashDecay * realMs / 1000);
      this.flashLayer.alpha = this.flashA;
      this.flashLayer.visible = this.flashA > 0;
    }
    // Camera đạo diễn thay vị trí và tỉ lệ nếu có; rung cộng sau.
    const pose = this.directorPose(realMs / 1000);
    this.lastPose = pose;
    // Dải chân dung theo giây thật nhân tốc độ trận (kẹp x2 để vẫn đọc được tên ở x3), không chịu slow-mo, hit-stop.
    this.strip.update(Math.min(realMs, 100) / 1000 * Math.min(this.speed, 2));
    this.combo.update(Math.min(realMs, 100) / 1000 * Math.min(this.speed, 2));
    this.tcCut.update(Math.min(realMs, 100) / 1000 * Math.min(this.speed, 2));
    this.applyUltDim();
    // Sân sống theo giờ thật nhân hệ số chậm (không theo tốc độ x2, x3); chữ dập theo giờ thật (sim không chờ chữ nên
    // ở x3 chữ vẫn đứng đủ 0,6 giây).
    this.stage?.update(Math.min(realMs, 100) / 1000 * this.slow, pose, this.cam);
    if (this.stamp.busy) this.stamp.update(Math.min(realMs, 100) / 1000);
    this.world.scale.set(pose.scale);
    // Rung camera chạy theo thời gian thật, kể cả lúc hit-stop, để cú đánh có lực.
    const sh = this.cam.trauma * this.cam.trauma * 22 * pose.scale;
    this.world.position.set(pose.ox + (Math.random() * 2 - 1) * sh, pose.oy + (Math.random() * 2 - 1) * sh);
    this.stage?.pin(this.world);
    this.cam.trauma = Math.max(0, this.cam.trauma - (realMs / 1000) * 1.7);
  };

  // Tiện ích thời gian, và FxHost cho FxStage
  private wait(sec: number) { return new Promise<void>(r => { gsap.delayedCall(sec, r); }); }
  shake(t: number) { this.cam.trauma = Math.min(1, this.cam.trauma + t); }
  hitStop(ms: number) { this.hitStopMs = Math.max(this.hitStopMs, this.ultQuiet ? Math.min(ms, ULT_QUIET_STOP_MS) : ms); }
  /** Làm chậm trận (không làm chậm cut-in) trong realMs mili giây thời gian thật. Timeline tuyệt kỹ gọi qua đây (FxHost). */
  slowMo(factor: number, realMs: number) {
    if (this.ultQuiet) return;
    this.slowDown(factor, realMs);
  }
  /** Bỏ hoạt ảnh tuyệt kỹ (settings.skipCutin) đang bật: đọc mỗi lần, đổi giữa trận có hiệu lực ngay. Lab luôn theo labCutin. */
  private get noCut() { return battlePrefs.skipCutin; }
  /** Đang trong cửa sổ tuyệt kỹ khi bỏ hoạt ảnh: không slow-mo, hit-stop ngắn. */
  private get ultQuiet() { return this.noCut && this.tcNow() < this.ultQuietUntil; }
  /** Làm chậm không qua cửa bỏ hoạt ảnh: đòn chót, đổi pha boss, camera Rạp. */
  private slowDown(factor: number, realMs: number) {
    this.slow = Math.min(this.slow, factor);
    this.slowUntil = Math.max(this.slowUntil, this.realNow + realMs);
  }
  /** Chớp cả màn hình theo màu (blend add), tắt dần trong dur giây thật. */
  screenFlash(color: number, alpha: number, dur: number) {
    this.flashLayer.tint = color;
    this.flashA = Math.max(this.flashA, alpha);
    this.flashDecay = this.flashA / Math.max(0.05, dur);
    this.flashLayer.alpha = this.flashA; this.flashLayer.visible = true;
  }
  /** Sóng méo không gian tại điểm (world). Filter chỉ bật trong lúc sóng chạy. */
  shockwave(x: number, y: number, dur: number, amplitude = 26, wavelength = 150) {
    const g = this.toScreen(x, y);
    this.shock.center = { x: g.x, y: g.y };
    this.shock.amplitude = amplitude * this.cam.scale; this.shock.wavelength = wavelength * this.cam.scale;
    this.shock.speed = 1100 * this.cam.scale;
    gsap.killTweensOf(this.shock);
    this.shock.time = 0; this.fxOn.shock = true; this.applyFilters();
    gsap.to(this.shock, { time: dur, duration: dur, ease: 'none', onComplete: () => { this.fxOn.shock = false; this.applyFilters(); } });
  }
  zoomBlur(x: number, y: number, strength: number, dur: number) {
    const g = this.toScreen(x, y);
    this.zoom.center = { x: g.x, y: g.y };
    gsap.killTweensOf(this.zoom);
    this.zoom.strength = strength; this.fxOn.zoom = true; this.applyFilters();
    gsap.to(this.zoom, { strength: 0, duration: dur, onComplete: () => { this.fxOn.zoom = false; this.applyFilters(); } });
  }
  /** Tiếng bắn cho đạn trong timeline (fx projectile, rain). */
  shot(kind: ProjectileKind, caster: UnitView, gain = 1) { this.sfx.shot(kind, caster.snap.uid, gain); }
  /**
   * Bloom phồng lên rồi về mức thường. Có giới hạn (mặc định): chỉ mở hay nhấp sáng trong cửa sổ của bloomBudget, nhịp
   * không lấn vào đoạn mờ cuối, xin lúc đang nghỉ thì bỏ (gộp vào lần bloom trước); tickBloom tắt khi hết cửa sổ.
   * ?bloomcap=0: cách cũ, bật tới khi nhịp xong và ra khỏi cửa sổ tuyệt kỹ (cutBusyUntil).
   */
  bloomPulse(scale: number, dur: number) {
    if (perfFlags.bloomCap) {
      const r = this.bloomBudget.request(this.realNow);
      if (r === 'merged') return;
      if (r === 'open') { this.bloom.brightness = BLOOM_BRIGHT; this.fxOn.bloom = true; this.applyFilters(); }
      gsap.killTweensOf(this.bloom);
      const d = Math.min(dur, this.bloomBudget.untilFade(this.realNow));
      if (d > 0.02) gsap.fromTo(this.bloom, { bloomScale: scale }, { bloomScale: BLOOM_BASE, duration: d });
      else this.bloom.bloomScale = BLOOM_BASE;
      return;
    }
    this.fxOn.bloom = true; this.applyFilters();
    gsap.killTweensOf(this.bloom);
    gsap.fromTo(this.bloom, { bloomScale: scale }, {
      bloomScale: BLOOM_BASE, duration: dur,
      onComplete: () => { if (this.realNow >= this.cutBusyUntil) { this.fxOn.bloom = false; this.applyFilters(); } }
    });
  }
  /** Mỗi khung khi bloom đang bật có giới hạn: mờ dần trong đoạn cuối cửa sổ, hết cửa sổ thì tắt và trả về mức thường. */
  private tickBloom() {
    const k = this.bloomBudget.level(this.realNow);
    if (k >= 1) return;
    if (k <= 0) {
      this.fxOn.bloom = false; this.applyFilters();
      this.bloom.bloomScale = BLOOM_BASE; this.bloom.brightness = BLOOM_BRIGHT;
      return;
    }
    this.bloom.bloomScale = BLOOM_BASE * k;
    this.bloom.brightness = 1 + (BLOOM_BRIGHT - 1) * k;
  }
  /** Trang thử hào quang (vfx-lab/glow.html): hai lớp chung để đếm draw call khi ẩn, và các HeroGlow đang có. */
  labGlow() {
    return { under: this.glowUnder, over: this.glowOver, glows: this.slots.map(s => s.view.glow).filter(g => !!g) };
  }
  /** Tuyệt kỹ này được bloom không. Săn Boss: tuyệt kỹ của boss không (vùng trắng của boss to, lệch tông Giấy Mực). */
  private ultGlow(sl: Slot) { return !(this.bossMode && sl.sim.side === 1); }
  /**
   * Bloom chỉ phủ lớp VFX sáng (fx.glow): bloom trên cả sân làm nền sáng (chương 3) và con rối cháy trắng khi
   * nhiều tuyệt kỹ chồng nhau; VFX mới là thứ cần tỏa. Zoom blur và sóng chấn vẫn trên cả sân.
   */
  private applyFilters() {
    if (!fullscreenFilters()) { this.root.filters = null; this.fx.glow.filters = null; return; }
    const list = [];
    if (this.fxOn.zoom) list.push(this.zoom);
    if (this.fxOn.shock) list.push(this.shock);
    // Chất lượng Tự động có thể đã hạ resolution giữa trận (perf.ts): filter theo kịp, không vẽ dư.
    for (const f of [...list, this.bloom]) f.resolution = this.app.renderer.resolution;
    this.root.filters = list.length ? list : null;
    this.fx.glow.filters = this.fxOn.bloom ? [this.bloom] : null;
  }
  private statusAuras(): StatusAuras | null {
    if (this.auras) return this.auras;
    const v2 = this.fx.v2;
    const views = v2 ? this.fx.v2Views(v2.tex) : null;
    if (!v2 || !views) return null;
    this.auras = new StatusAuras(v2.tex, views.glow, views.ground, v2);
    return this.auras;
  }
  private toScreen(x: number, y: number) { return this.world.toGlobal({ x, y }); }
  private end() {
    if (this.finished) return;
    this.finished = true;
    this.running = false;
    // Hết trận thì bỏ biểu tượng trạng thái (thời gian sim dừng, biểu tượng sẽ đứng mãi), cả dấu luật biến đổi.
    for (const sl of this.slots) { sl.view.status.clear(); sl.view.setShield(0); }
    // Bỏ trạng thái bám thân luôn, không cho khiên vỡ hàng loạt lúc hết trận.
    this.auras?.clear();
    this.mods.clear();
    this.liveRules?.clear();
    this.resolveEnd();
  }

  /** Tạo hình cho một đơn vị sim (đầu trận, hoặc khi spawn). Vị trí và def luôn lấy từ SimUnit. */
  private addSlot(s: UnitSnap): Slot | null {
    const su = this.sim.units.find(u => u.uid === s.uid);
    if (!su) return null;
    const big = this.bossMode && s.side === 1 && !!s.boss && !s.spawn;
    // Trang phục chỉ cho tướng của đội hình (không cho đơn vị triệu hồi, quái sóng). Bù nhìn là hóa thân của tướng chủ nên mặc
    // theo trang phục của chủ (Mùa 2 hinh-con-lai).
    const skin = s.spawn === 'decoy' ? (s.owner ? this.byUid.get(s.owner)?.skin : undefined)
      : s.spawn ? undefined : this.skins.get(`${su.side}:${su.cell}:${su.def.id}`);
    const art = skinArtId(su.def.id, skin);
    const view = new UnitView(s, su.def, su.x, su.y, this.barLayer, this.labelLayer, big, art);
    const slot: Slot = { view, sim: su, px: su.x, py: su.y, trail: new WeaponTrail(this.fx.trails, view), fly: null, bt: 0, tc: null, z: 0, hb: 0, asc: this.ascended.has(`${su.side}:${su.cell}`),
      art, ...(art !== su.def.id ? { skin, tone: skinTone(skin) } : {}) };
    this.slotOfRoot.set(view.root, slot);
    if (su.skills.transcend) slot.tc = this.tcClock(su.skills.transcend);
    this.slots.push(slot);
    this.byUid.set(s.uid, slot);
    this.unitLayer.addChild(view.root);
    // Hào quang theo mốc nuôi, chỉ tướng của đội hình (attachGlow bỏ qua đơn vị sinh giữa trận).
    const glow = s.spawn ? undefined : this.glowLooks.get(`${su.side}:${su.cell}:${su.def.id}`);
    if (glow) view.attachGlow(glow, this.glowUnder, this.glowOver, { particles: battlePrefs.quality !== 'low' && !this.reduced, reduced: this.reduced, fx: this.fx });
    this.mods.attach(slot);
    if (view.isHero && !big) {
      this.strip.preload(view.def.id, art); this.combo.preload([view.def.id], [art]);
      if (su.skills.transcend) this.tcCut.preload(view.def.id, art);
    }
    return slot;
  }

  /** Chiêu theo id: dữ liệu tướng, chiêu đang dùng của người ra đòn (pha boss, Cổng, bù nhìn), không có thì chiêu trống. */
  private skillOf(id: string, actor?: Slot): SkillDef {
    const s = this.skills.get(id);
    if (s) return s;
    if (actor) {
      const { basic, ultimate, transcend } = actor.sim.skills;
      if (basic.id === id) return basic;
      if (ultimate?.id === id) return ultimate;
      if (transcend?.id === id) return transcend;
    }
    const blank: SkillDef = { id, name: '', vfx: 'melee', color: actor?.view.def.tint ?? '#ffffff', effects: [] };
    this.skills.set(id, blank);
    return blank;
  }

  // Mở màn
  private async intro() {
    this.slots.forEach((sl, i) => {
      const v = sl.view;
      if (v.kind) { v.enter(); return; }
      if (v.big) { this.bossEnter(sl); return; }
      v.body.alpha = 0;
      gsap.fromTo(v.body, { y: -60, alpha: 0 }, { y: 0, alpha: 1, duration: 0.35, delay: i * 0.04, ease: 'back.out(2)' });
    });
    for (const ps of this.pets) if (ps) { ps.view.play('enter'); this.sfx.petEnter(ps.petId, ps.side); }
    gsap.delayedCall(0.4, () => this.enterBarks());
    await this.wait(0.6);
    for (const sl of this.slots) sl.view.hideName(0.8);
  }

  // Sự kiện từ sim
  private handle(e: SimEvent) {
    this.sfx.event(e);
    switch (e.t) {
      case 'attack': return this.onAttack(e);
      case 'shoot': return this.onShoot(e);
      case 'impact': return this.onImpact(e);
      case 'skip': {
        const sl = this.byUid.get(e.actor)!;
        sl.view.play('eat');
        sl.view.setRage(e.rage);
        const h = sl.view.head();
        this.floaters.show(h.x, h.y, 'Cho ăn cơm trước đã', 'info');
        return;
      }
      case 'regen': {
        const sl = this.byUid.get(e.unit)!;
        const c = sl.view.center();
        this.floaters.show(c.x, c.y, `+${e.amount}`, 'heal');
        sl.view.setHp(e.hp);
        return;
      }
      case 'dash': {
        const sl = this.byUid.get(e.actor);
        if (sl) this.fx.dash(e.from.x, e.from.y, e.to.x, e.to.y, hex(sl.view.def.tint), sl.view.height);
        return;
      }
      case 'knockback': {
        const sl = this.byUid.get(e.unit);
        if (!sl) return;
        sl.view.flash(0.8);
        this.fx.knockback(e.from.x, e.from.y, e.to.x, e.to.y);
        return;
      }
      case 'status': return this.onStatus(e);
      case 'surge': return this.onSurge(e);
      case 'spawn': return this.onSpawn(e);
      case 'despawn': return this.onDespawn(e);
      case 'swap': return this.onSwap(e);
      case 'phase': return this.onPhase(e);
      case 'rules': return this.onRules(e);
      case 'wave':
        this.modeBanner.wave(e.index, e.total);
        if (this.defense) {
          this.pendingWave = { index: e.index, total: e.total, pts: [], boss: false };
          this.waveLeft.set(e.index, new Set());
        }
        return;
      case 'proc': return this.onProc(e);
      case 'petCast': return this.onPetCast(e);
      case 'petImpact': return this.onPetImpact(e);
      // Mùa 2: sổ ghi của Ông Táo (VFX sổ trả đòn theo sim), trả đòn áp sát thương như phản đòn.
      case 'ledger': {
        const sl = this.byUid.get(e.unit) ?? null;
        ongTaoLedger(e, uid => this.byUid.get(uid)?.view ?? null);
        const skill = this.skillOf(`ledger_${e.unit}`);
        for (const h of e.hits) this.applyHit(h, sl, skill, false, 'blunt', 0.7, null, hex('#b8664e'));
        return;
      }
      case 'pulse': {
        const color = PULSE_COLOR[e.source] ?? TEXT.man;
        const skill = this.skillOf(`pulse:${e.source}`);
        // Luật có hình riêng (phản đòn, lạm phát, sân độc) vẽ trước, rồi áp kết quả theo kiểu luật trả về.
        const style = this.mods.pulse(e);
        for (const h of e.hits) {
          if (style === 'skipBuff' && h.kind === 'buff') continue;
          const hit: Hit = style === 'poison' && h.kind === 'damage' ? { ...h, dot: 'poison' } : h;
          this.applyHit(hit, null, skill, false, 'magic', 1, null, color);
        }
        return;
      }
      case 'end':
        // Đòn chót: chậm lại cho sướng mắt rồi mới kết thúc. Chậm còn 0,4 trong 0,35 giây thật rồi chữ kết thúc dập
        // (endBeat); hết giờ thì không chậm. Sân sống tắt (?stage=0) giữ nhịp cũ 0,25 trong 0,8 giây để đo so sánh.
        this.timedOut = this.sim.time >= this.sim.maxTime - TICK;
        if (!this.stage) this.slowDown(0.25, 800);
        else if (!this.timedOut) this.slowDown(END_SLOW, END_SLOW_MS);
        // Săn Boss: hết giờ mà boss còn đứng (boss gục có tiếng riêng lúc trúng đòn chót, cả đội ngã không phải hết giờ).
        if (this.bossSlot?.view.alive && this.sim.time >= this.sim.maxTime - TICK) bossSfx.timeUp();
        this.end();
        return;
    }
  }

  private onAttack(e: Extract<SimEvent, { t: 'attack' }>) {
    const sl = this.byUid.get(e.actor);
    if (!sl) return;
    // Trang phục: chiêu có VFX riêng của skin (khóa <id>@<skinId>) chạy trọn dữ liệu đó; không có thì tuyệt kỹ, Chiêu Thiên Mệnh
    // tô theo ultRamp (màu chiêu, vệt, timeline), đòn thường giữ gốc (skinSkill).
    const { skill, tone } = this.skinSkill(this.skillOf(e.skill, sl), sl, !!(e.ult || e.tc));
    const anim = animFor(skill, sl.sim.melee);
    // Co giãn animation để khung chạm trùng lúc sim tính đòn.
    const hit = ANIMS[anim].hit ?? e.windup;
    // Đòn đánh thêm (nội tại extraAttack, bộ Chuyển Việc): sim phát attack windup 0 rồi impact ngay sau đòn chính.
    // Vung nhanh có trần tốc độ, kèm bóng mờ để thấy là đòn thứ hai, thay vì chạy animation ở tốc độ tối đa.
    const extra = e.windup <= 0 && !e.ult;
    // Đòn thường của tướng (không phải quái, không phải đòn đánh thêm): con rối theo nhịp combo và diễn động tác xen sau đòn.
    // Tuyệt kỹ, Siêu Việt: động tác một nhát (R, SR) được cộng lớp phủ lấy đà và diễn động tác kết; chuỗi của SSR, UR giữ nguyên.
    const flow = extra || sl.view.kind ? 0 : e.ult || e.tc ? 3 : skill.id === sl.sim.skills.basic.id ? (sl.sim.melee ? 1 : 2) : 0;
    sl.view.play(anim, extra ? Math.min(4, Math.max(1.6, hit / 0.12)) : hit / Math.max(0.05, e.windup), flow);
    if (extra) sl.view.afterimage({ count: 3, interval: 0.04, alpha: 0.55, color: hex(skill.color), life: 0.22, blend: 'add' });
    sl.view.setRage(sl.sim.rage);
    let trail = trailFor(sl.view.def.id, skill, anim, skill.color, sl.skin);
    // Skin có vệt riêng thì giữ màu vệt đó, không tô.
    if (tone && !skinHasTrail(sl.skin)) trail = { ...trail, color: tone.hex(trail.color), core: tone.hex(trail.core) };
    sl.trail.style(sl.view.kind ? trail : weaponTrail(trail, sl.view.def.id, this.weaponLv.get(`${sl.sim.side}:${sl.sim.cell}:${sl.view.def.id}`) ?? 0));
    const sv = skillVfx(skill.id);
    // Mở cửa sổ tuyệt kỹ trước khi timeline chạy: sự kiện ở mốc 0 của timeline gọi slowMo, hitStop ngay trong cast.
    if (e.ult) this.ultQuietUntil = this.tcNow() + ULT_QUIET_S;
    // Tổng sát thương tuyệt kỹ (Floaters): mở đợt cộng dồn, các lần trúng của chiêu này cộng vào, tự hiện khi ngớt.
    if (e.ult) this.floaters.beginTotal();
    if (hasTl(sv)) {
      const target = e.target ? this.byUid.get(e.target) : undefined;
      this.fx.cast(this.castCtx(sl, skill.color, target ? [target.view] : [], tone), sv, e.windup);
    }
    if (e.ult) {
      // Cut-in Siêu Việt đang đứng nhường dải tuyệt kỹ, Hợp Kích (không che tuyệt kỹ đồng đội).
      if (!this.noCut) this.tcCut.yieldTo();
      // Hợp Kích: cut-in hai chân dung thay dải chân dung; attack thứ hai của cặp bị nuốt.
      const comboCut = !!e.combo && this.labCutin && !this.noCut
        && this.combo.push({ combo: e.combo, uid: sl.sim.uid, partner: e.partner, heroId: sl.view.def.id, side: sl.sim.side });
      if (comboCut) this.cutBusyUntil = Math.max(this.cutBusyUntil, this.realNow + 1100);
      const full = comboCut ? false : this.ultIntro(sl, skill, hasTl(sv));
      this.mods.onUlt(sl);
      // full: lần đầu tướng phe ta có dải chân dung (camera đạo diễn phóng vào, Rạp hiện băng tên).
      // Bỏ hoạt ảnh: không báo đạo diễn, để camera không phóng hay lùi theo tuyệt kỹ (punch, hợp kích).
      if (!this.noCut) this.cue({ t: 'ult', uid: sl.sim.uid, heroId: sl.view.def.id, side: sl.sim.side, name: skill.name, sub: skill.sub ?? '', full, x: sl.view.root.x, y: sl.view.root.y });
    } else if (e.tc) {
      this.tcIntro(sl, skill, hasTl(sv));
      this.cue({ t: 'tc', uid: sl.sim.uid, heroId: sl.view.def.id, side: sl.sim.side, name: skill.name, sub: skill.sub ?? '', x: sl.view.root.x, y: sl.view.root.y });
    }
  }

  /**
   * Phần extra của Hợp Kích: impact mang skill là id cặp, không có attack đi trước. Chạy timeline combo_<id> ở
   * vfx/skills/combo.json (lấy đà 0) rồi chạm ngay, số bay như tuyệt kỹ.
   */
  private onComboExtra(e: Extract<SimEvent, { t: 'impact' }>, actor: Slot) {
    const def = comboOf(e.combo);
    const key = comboVfxKey(e.combo!);
    const sv = skillVfx(key);
    let skill = this.skills.get(e.skill);
    if (!skill) {
      skill = { id: e.skill, name: def?.name ?? '', vfx: 'magic', color: def?.color ?? actor.view.def.tint, effects: [] };
      this.skills.set(e.skill, skill);
    }
    const foes = this.enemiesOf(e.hits, actor);
    if (hasTl(sv)) this.fx.cast(this.castCtx(actor, skill.color, foes), sv, 0);
    for (const h of e.hits) this.applyHit(h, actor, skill, true, sv?.hit ?? 'magic', sv?.power ?? 1.2, null);
    const timed = this.fx.impact(actor.sim.uid, foes, this.alliesOf(e.hits, actor, skill));
    if (!timed) this.ultImpact(e.hits, skill);
  }

  /**
   * Trang phục: bản sao của chiêu với màu chiêu đổi theo ultRamp của skin (cùng id, cùng dữ liệu VFX), để mọi chỗ đọc
   * skill.color (vòng tụ lực, trúng đòn, băng tên, cut-in Siêu Việt) theo skin. Không tone thì trả nguyên chiêu.
   */
  private toned(skill: SkillDef, tone: SkinTone | undefined): SkillDef {
    if (!tone) return skill;
    let per = this.tonedCache.get(skill);
    if (!per) { per = new Map(); this.tonedCache.set(skill, per); }
    let out = per.get(tone.skin);
    if (!out) { out = { ...skill, color: tone.hex(skill.color) }; per.set(tone.skin, out); this.skillTone.set(out, tone); }
    return out;
  }
  private tonedCache = new WeakMap<SkillDef, Map<string, SkillDef>>();

  /**
   * Chiêu dùng để vẽ cho tướng mặc skin: có VFX riêng của skin (khóa <id>@<skinId>, vfx/skills/skins) thì bản sao mang
   * id khóa đó, mọi tra cứu VFX (timeline, hit, hitRamp, power, trail, projectile, anim) đọc dữ liệu skin với màu riêng, không tô;
   * không có thì tuyệt kỹ, Thiên Mệnh (tonable) tô ultRamp, đòn thường, nội tại giữ gốc. Tướng không mặc trả nguyên chiêu.
   */
  private skinSkill(skill: SkillDef, sl: Slot, tonable: boolean): { skill: SkillDef; tone?: SkinTone } {
    if (!sl.skin) return { skill };
    const key = skinVfxKey(skill.id, sl.skin);
    if (key) {
      let per = this.tonedCache.get(skill);
      if (!per) { per = new Map(); this.tonedCache.set(skill, per); }
      let out = per.get(key);
      if (!out) { out = { ...skill, id: key }; per.set(key, out); }
      return { skill: out };
    }
    if (!tonable || !sl.tone) return { skill };
    return { skill: this.toned(skill, sl.tone), tone: sl.tone };
  }
  /** Chiêu đã tô theo skin (toned) và SkinTone của nó: trúng đòn dùng dải skin thay hitRamp. */
  private skillTone = new WeakMap<SkillDef, SkinTone>();

  private castCtx(sl: Slot, color: string, targets: UnitView[], tone?: SkinTone): CastCtx {
    const v = sl.view;
    let dx: number = v.facing, dy = 0;
    const t = targets[0];
    if (t) { dx = t.root.x - v.root.x; dy = t.root.y - v.root.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }
    return { caster: v, targets, allies: [], color: hex(color), dirX: dx, dirY: dy, ...(tone ? { tone } : {}) };
  }

  /**
   * Đòn thường đánh xa: đạn theo ProjectileSpec (vfx/Projectiles.ts), bay đúng flight để chạm cùng lúc impact của sim. Đạn
   * vật thể vẽ bằng texture v2 tô dải màu bản gọn (v2, vfx/material/ShotV2.ts) để không che tuyệt kỹ.
   */
  private onShoot(e: Extract<SimEvent, { t: 'shoot' }>) {
    const sl = this.byUid.get(e.actor);
    const target = this.byUid.get(e.target);
    if (!sl || !target) return;
    // Trang phục: đạn của đòn thường theo khóa skin nếu có (skinSkill, đòn thường không tô).
    const skill = this.skinSkill(this.skillOf(e.skill, sl), sl, false).skill;
    const spec = projectileFor(skill, animFor(skill, sl.sim.melee));
    this.fx.projectiles.launch(spec, { caster: sl.view, target: target.view, dur: e.flight, color: hex(skill.color), v2: true });
  }

  private onImpact(e: Extract<SimEvent, { t: 'impact' }>) {
    const actor = this.byUid.get(e.actor) ?? null;
    // Thiêu, độc trừ máu theo giây, bù nhìn nổ: không có hoạt ảnh ra đòn, không có timeline chiêu.
    if (NO_SWING.has(e.skill)) { this.onTickImpact(e, actor); return; }
    // Mùa 2: nhịp channel (`<chiêu>_beat`, ví dụ Thỏ Ngọc giã thuốc) diễn như nội tại tự phát.
    if (actor && (e.skill.startsWith('passive_') || e.skill.endsWith('_beat'))) { this.onPassive(e, actor); return; }
    if (actor && e.combo && e.skill === e.combo) { this.onComboExtra(e, actor); return; }
    // Kết quả phụ có actor là người tung ẩn của Linh Thú (Lpet, Rpet): gốc ở Linh Thú, không vung đòn.
    const pet = actor ? null : this.pets.find(p => p?.caster.snap.uid === e.actor);
    if (pet) {
      const sk = this.skillOf(e.skill);
      for (const h of e.hits) this.applyHit(h, pet.actor, sk, false, skillVfx(sk.id)?.hit ?? 'magic', 0.8, null);
      return;
    }
    let skill = this.skillOf(e.skill, actor ?? undefined);
    if (!actor) {
      for (const h of e.hits) this.applyHit(h, null, skill, e.ult, 'magic', 1, null);
      return;
    }
    actor.view.setRage(actor.sim.rage);
    // Đòn thường đánh xa chưa ghi kiểu trúng thì theo đạn (cầu lửa cháy, đầu lâu khói tối, mũi tên đâm).
    // Chiêu Siêu Việt không phải đòn thường: không suy kiểu trúng theo đạn, cỡ mặc định giữa đòn thường và tuyệt kỹ.
    const tc = !!e.tc && !e.ult;
    // Trang phục: khóa VFX của skin nếu có (trúng đòn theo dữ liệu skin), không thì tuyệt kỹ, Thiên Mệnh tô dải skin (skillTone).
    skill = this.skinSkill(skill, actor, e.ult || tc).skill;
    const type = hitTypeFor(skill, animFor(skill, actor.sim.melee), !e.ult && !tc && !actor.sim.melee);
    const power = tc ? skillVfx(skill.id)?.power ?? TC_POWER : powerFor(skill, e.ult);
    // Cận chiến: vệt cắt xoay theo hướng mũi vũ khí đang quét. Tầm xa: theo đường đạn.
    const dir = actor.sim.melee ? { x: actor.trail.dirX, y: actor.trail.dirY } : null;
    for (const h of e.hits) this.applyHit(h, actor, skill, e.ult, type, power, dir, undefined, tc);
    // Bloom của tuyệt kỹ mở đúng lúc chạm (trước timeline, để nhịp bloom ở mốc 0 của timeline nhấp sáng trong cửa sổ này).
    if (e.ult && perfFlags.bloomCap && this.ultGlow(actor)) this.bloomPulse(BLOOM_BASE, 0);
    const timed = this.fx.impact(actor.sim.uid, this.enemiesOf(e.hits, actor), this.alliesOf(e.hits, actor, skill));
    // Dải chân dung của người tung còn đứng: chớp sáng 1 đến 2 khung, dải tan (tối giữ chớp).
    if (e.ult && (this.strip.impact(actor.sim.uid) || this.combo.impact(actor.sim.uid)) && !this.reduced) this.screenFlash(ULT_FLASH, ULT.flash, ULT.flashDur);
    if (e.ult && !timed) this.ultImpact(e.hits, skill);
    if (tc && this.tcCut.impact(actor.sim.uid) && !this.reduced) this.screenFlash(ULT_FLASH, ULT.flash, ULT.flashDur);
    if (tc && !timed) this.tcImpact(e.hits, skill, actor);
    if (e.ult && actor === this.bossSlot) this.bossSlam(e.hits);
  }

  /**
   * Nội tại tự phát (skill passive_<heroId>, không có sự kiện attack trước): kết quả hiện như phép (hoặc kiểu hit của dữ
   * liệu), không vệt chém; dữ liệu VFX có khóa đó thì chạy các mốc từ 0 của timeline ngay, không đụng timeline tuyệt kỹ
   * đang chờ của cùng tướng.
   */
  private onPassive(e: Extract<SimEvent, { t: 'impact' }>, actor: Slot) {
    const skill = this.skillOf(e.skill, actor);
    // Trang phục: timeline nội tại riêng của skin (passive_<heroId>@<skinId>) nếu có, không tô.
    const sv = skillVfx(skinVfxKey(e.skill, actor.skin) ?? e.skill);
    const color = hex((sv?.timeline ?? sv?.timelineV2)?.[0]?.color ?? actor.view.def.tint);
    actor.view.setRage(actor.sim.rage);
    for (const h of e.hits) this.applyHit(h, actor, skill, false, sv?.hit ?? 'magic', sv?.power ?? 0.8, null, color);
    if (hasTl(sv)) {
      const targets = this.enemiesOf(e.hits, actor);
      const ctx = this.castCtx(actor, actor.view.def.tint, targets);
      ctx.allies = this.alliesOf(e.hits, actor, skill);
      if (!ctx.allies.length && !targets.length) ctx.allies = [actor.view];
      this.fx.passive(ctx, sv);
    }
  }

  /**
   * Nội tại phản ứng (onKill, onDodge, onHit, onHurt) vừa kích hoạt giữa một đòn: kết quả đã nằm trong impact của đòn đó
   * (applyHit ở đấy), ở đây chỉ chạy timeline của khóa passive_<heroId> nếu dữ liệu có.
   */
  private onProc(e: Extract<SimEvent, { t: 'proc' }>) {
    const actor = this.byUid.get(e.unit);
    const sv = skillVfx(skinVfxKey(e.skill, actor?.skin) ?? e.skill);
    if (!actor || !hasTl(sv)) return;
    const skill = this.skillOf(e.skill, actor);
    const ctx = this.castCtx(actor, actor.view.def.tint, this.enemiesOf(e.hits, actor));
    ctx.allies = this.alliesOf(e.hits, actor, skill);
    if (!ctx.allies.length && !ctx.targets.length) ctx.allies = [actor.view];
    this.fx.passive(ctx, sv);
  }

  /** Impact skill dot_burn, dot_poison (actor là người gây), decoy_burst (actor là bù nhìn vừa nổ). */
  private onTickImpact(e: Extract<SimEvent, { t: 'impact' }>, actor: Slot | null) {
    const skill = this.skillOf(e.skill, actor ?? undefined);
    if (e.skill === 'decoy_burst') {
      // Bù nhìn nổ: vòng sóng sát đất, rơm và bụi tung ra, rung nhẹ; trúng choáng đi qua Hit control như thường.
      const p = actor ? { x: actor.view.root.x, y: actor.view.root.y } : null;
      if (p) {
        this.fx.ring(p.x, p.y, PAL.gold, 0.3, 2.8, 0.5);
        this.fx.sparks.burst(p.x, p.y - 60, { count: 22, frame: 'spark', color: 0xffffff, color2: PAL.gold, speed: [260, 700], life: [0.2, 0.45], gravity: 900, stretch: 0.7, size: 0.5, size2: 0.3, priority: 2 });
        this.fx.dust.burst(p.x, p.y - 6, { count: 10, frame: 'dust', color: 0xc8d2c8, alpha: 0.6, speed: [120, 320], life: [0.45, 0.8], angle: 0, spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.8, size2: 2, fadeIn: 0.1, priority: 0 });
        this.shake(0.35);
      }
      for (const h of e.hits) this.applyHit(h, actor, skill, false, 'blunt', 1.2, null, PAL.gold);
      return;
    }
    const color = e.skill === 'dot_poison' ? DOT_COLOR.poison : DOT_COLOR.burn;
    for (const h of e.hits) this.applyHit(h, null, skill, false, 'magic', 1, null, color);
  }

  /**
   * Đồng minh của timeline (neo allies): người cùng phe với actor nhận hồi máu, buff, khiên, nộ, giải trừ, hồi sinh, miễn,
   * kể cả chính actor. Chiêu chỉ gắn trạng thái lên đồng đội (phản đòn, miễn khống chế đi qua sự kiện status, không nằm
   * trong hits) thì theo luật mục tiêu của chiêu: allAllies là mọi đồng đội còn đứng, self là chính actor.
   */
  private alliesOf(hits: Hit[], actor: Slot, skill: SkillDef) {
    const out: UnitView[] = [];
    for (const h of hits) {
      if (!ALLY_HITS.has(h.kind)) continue;
      const sl = this.byUid.get(h.target);
      if (sl && sl.sim.side === actor.sim.side && !out.includes(sl.view)) out.push(sl.view);
    }
    if (out.length) return out;
    const rules = skill.effects.filter(ef => ef.kind !== 'damage' && ef.kind !== 'control').map(ef => (ef as { target?: string }).target);
    if (rules.includes('allAllies')) {
      for (const sl of this.slots) if (sl.sim.side === actor.sim.side && sl.view.alive && sl.view.acts) out.push(sl.view);
    } else if (rules.includes('self')) out.push(actor.view);
    return out;
  }

  /** Mục tiêu phe địch của đòn: mọi người khác phe nhận một kết quả bất kỳ (sát thương, choáng, câm, độc...), nên tuyệt kỹ chỉ
   *  khống chế vẫn có mục tiêu cho timeline. Không ai khác phe thì lấy người trúng sát thương (đánh nhầm khi bị mê hoặc). */
  private enemiesOf(hits: Hit[], actor: Slot) {
    const out: UnitView[] = [];
    for (const h of hits) {
      const sl = this.byUid.get(h.target);
      if (sl && sl.sim.side !== actor.sim.side && !out.includes(sl.view)) out.push(sl.view);
    }
    return out.length ? out : this.unitsOf(hits, 'damage');
  }

  private unitsOf(hits: Hit[], kind: Hit['kind']) {
    const out: UnitView[] = [];
    for (const h of hits) {
      if (h.kind !== kind) continue;
      const v = this.byUid.get(h.target)?.view;
      if (v && !out.includes(v)) out.push(v);
    }
    return out;
  }

  /**
   * Kết quả trên một mục tiêu. actor null: không đến từ một cú đánh (thiêu, độc, pulse của luật biến đổi), chỉ chớp,
   * vòng sáng và số, không có vệt chém, không giật lùi. tint thay màu chiêu khi có.
   */
  private applyHit(h: Hit, actor: Slot | null, skill: SkillDef, ult: boolean, type: HitType, power: number, dir: { x: number; y: number } | null, tint?: number, tc = false) {
    // Nhóm kit: bước lan sau của chuỗi (Hit.at giây sau lúc chạm) hiện đúng nhịp thay vì cùng lúc.
    if (h.kind === 'damage' && h.at && h.at > 0 && !this.sim.done) {
      const at = this.sim.time + h.at;
      this.deferredHits.push({ at, run: () => this.applyHit({ ...h, at: 0 }, actor, skill, ult, type, power, dir, tint, tc) });
      return;
    }
    const t = this.byUid.get(h.target);
    if (!t) return;
    const v = t.view;
    const c = v.center();
    const color = tint ?? hex(skill.color);
    switch (h.kind) {
      case 'damage': {
        const dot = h.dot ?? (skill.id === 'dot_burn' ? 'burn' : skill.id === 'dot_poison' ? 'poison' : undefined);
        if (dot) {
          // Thiêu, độc: chớp nhẹ, vài đốm màu bốc lên, số nhỏ màu riêng.
          v.flash(0.35);
          this.fx.sparks.burst(c.x, c.y + 10, { count: 5, color: DOT_COLOR[dot], angle: -Math.PI / 2, spread: 1.2, speed: [60, 180], gravity: -160, life: [0.35, 0.6], size: 0.32, priority: 0 });
          if (h.amount > 0) this.tags.show(c.x, c.y - 20, `${h.amount}`, DOT_COLOR[dot], 0.55, 50);
        } else if (actor) {
          v.hurt(actor.view.root.x, actor.view.root.y, ult ? 1.6 : tc ? TC_HURT : 1, t.sim.state !== 'windup');
          this.fx.hit(type, v, actor.view.root.x, actor.view.root.y - actor.view.height * 0.5, dir, color, h.crit ? power * 1.35 : power, h.crit, ult, tint === undefined ? this.skillTone.get(skill)?.ramp ?? skillVfx(skill.id)?.hitRamp : undefined);
          // Khiên hút trọn đòn thì không hiện "0" vàng, chỉ hiện số khiên.
          if (h.amount > 0 || !h.absorbed) this.floaters.show(c.x, c.y - 30, h.crit ? `${h.amount}!` : `${h.amount}`, h.crit ? 'crit' : 'dmg');
          if (ult) this.floaters.addTotal(c.x, c.y, h.amount);
          this.shake(ult ? 0.3 : tc ? TC_SHAKE : h.crit ? 0.2 : 0.07);
          if (h.crit) this.hitStop(45);
        } else {
          v.flash(0.6);
          this.fx.halo(c.x, c.y, color, 0.3, 1.2, 0.35);
          if (h.amount > 0) this.floaters.show(c.x, c.y - 30, `${h.amount}`, 'dmg');
        }
        if (h.absorbed) {
          // Phần khiên hút: số màu khiên lệch sang bên, phần khiên trên thanh máu tụt theo.
          this.tags.show(c.x + 28, c.y - 52, `${h.absorbed}`, SHIELD_COLOR, 0.58, 55);
          this.fx.halo(c.x, c.y, SHIELD_COLOR, 0.45, 1.15, 0.25);
          v.setShield(v.shield - h.absorbed);
          this.auras?.ripple(v);
        }
        v.setHp(h.hp); v.setRage(h.rage);
        if (h.revived) {
          this.floaters.show(c.x, c.y - 70, 'Hồi sinh', 'heal');
          this.fx.sparks.burst(c.x, c.y + 40, { count: 24, color: TEXT.ngoc, angle: -Math.PI / 2, spread: 1.2, speed: [200, 500], gravity: -150 });
          v.revive(h.hp);
        }
        if (this.bossSlot === t) {
          // Ta đánh trúng boss: vệt mực ở mép thân phía người đánh (tự giới hạn tần suất), lớn khi chí mạng, tuyệt kỹ.
          if (actor && actor.sim.side !== t.sim.side && h.amount > 0) this.bossFx?.hit(this.bossHitPt(actor), h.crit || ult);
          if (h.died) this.bossKill();
        }
        if (h.died) {
          v.die();
          const said = v.isHero && this.downBark(t);
          if (!said && actor?.skin && actor.sim.side !== t.sim.side) this.killBark(actor);
          this.cue({ t: 'down', uid: t.sim.uid, side: t.sim.side, hero: v.isHero, last: this.finalBlow(t.sim.side), x: v.root.x, y: v.root.y });
        }
        if (this.defense) {
          if (v.isGate) this.onGateHit(h, actor);
          else if (h.died) this.waveUnitGone(h.target);
        }
        return;
      }
      case 'dodge':
        v.dodge();
        this.floaters.show(c.x, c.y - 30, 'Né', 'dodge');
        return;
      case 'heal':
        // Hồi cho người đầy máu (0) thì chỉ có vòng sáng nhẹ, không hiện "+0" gây nhiễu.
        this.fx.ring(v.root.x, v.root.y, TEXT.ngoc, 0.3, 1.4, 0.45);
        if (h.amount > 0) {
          this.fx.sparks.burst(c.x, c.y + 40, { count: 10, color: TEXT.ngoc, angle: -Math.PI / 2, spread: 1.0, speed: [120, 380], gravity: -120, life: [0.5, 0.9], size: 0.36 });
          this.floaters.show(c.x, c.y - 30, `+${h.amount}`, 'heal');
          v.setHp(h.hp);
        }
        return;
      case 'buff':
        this.fx.ring(v.root.x, v.root.y, color, 0.3, 1.5, 0.5);
        this.floaters.show(c.x, c.y - 40, `${STAT_NAMES[h.stat]} ${h.value > 0 ? '+' : ''}${Math.round(h.value * 100)}%`, 'info');
        return;
      case 'control':
        this.fx.ring(v.root.x, v.root.y, STATUS_COLOR[h.status], 0.3, 1.3, 0.4);
        this.floaters.show(c.x, c.y - 40, h.status === 'stun' ? 'Choáng' : 'Câm lặng', 'bad');
        v.status.set(h.status, h.until, this.sim.time);
        return;
      case 'resist':
        this.floaters.show(c.x, c.y - 40, 'Kháng', 'dodge');
        return;
      case 'rage':
        v.setRage(h.rage);
        if (h.target !== actor?.sim.uid || h.value > 0) this.floaters.show(c.x, c.y - 60, `+${h.value} nộ`, 'rage');
        return;
      case 'drain':
        v.setRage(h.rage);
        this.tags.show(c.x, c.y - 60, `-${h.value} nộ`, TEXT.man, 0.55, 50);
        return;
      case 'shield':
        v.setShield(h.shield);
        this.fx.halo(c.x, c.y, SHIELD_COLOR, 0.3, 1.5, 0.5);
        if (h.amount > 0) this.tags.show(c.x, c.y - 40, `Khiên +${h.amount}`, SHIELD_COLOR, 0.55, 55);
        return;
      case 'dispel':
        for (const k of h.removed) v.status.remove(k);
        if (h.removed.includes('shield')) v.setShield(0);
        this.fx.halo(c.x, c.y, 0xffffff, 0.3, 1.6, 0.45);
        this.fx.sparks.burst(c.x, c.y, { count: 10, frame: 'star', color: 0xffffff, color2: TEXT.mist, speed: [120, 320], life: [0.3, 0.6], gravity: -100, size: 0.45, priority: 0 });
        this.tags.show(c.x, c.y - 40, 'Giải trừ', TEXT.paper, 0.55, 55);
        return;
      case 'revive':
        // Đồng đội đã gục đứng dậy.
        this.fx.ring(v.root.x, v.root.y, TEXT.ngoc, 0.3, 2.2, 0.55);
        this.fx.sparks.burst(c.x, c.y + 40, { count: 24, color: TEXT.ngoc, angle: -Math.PI / 2, spread: 1.2, speed: [200, 500], gravity: -150 });
        this.tags.show(c.x, c.y - 70, 'Đứng dậy', TEXT.ngoc, 0.62, 60);
        v.revive(h.hp);
        return;
      case 'immune':
        this.tags.show(c.x, c.y - 40, 'Miễn', STATUS_COLOR.immune, 0.62, 55);
        this.fx.halo(c.x, c.y, STATUS_COLOR.immune, 0.4, 1.3, 0.3);
        return;
    }
  }

  // Trạng thái, đơn vị sinh giữa trận, đổi chỗ, pha boss

  /** Hăng máu (trận cuối game quá giây 30): chữ giữa sân mỗi nấc, rung nhẹ; sát thương, hồi máu do sim tính. */
  private onSurge(e: Extract<SimEvent, { t: 'surge' }>) {
    const alive = this.slots.filter(sl => sl.view.alive);
    if (!alive.length) return;
    let x = 0, y = 0;
    for (const sl of alive) { x += sl.view.root.x; y += sl.view.root.y; }
    x /= alive.length; y /= alive.length;
    this.tags.show(x, y - 120, e.level > 1 ? `Hăng máu ${e.level}` : 'Hăng máu', TEXT.son, 0.9, 70);
    if (!this.reduced) this.shake(0.12);
  }

  /** Xả các đòn trễ đã tới giờ sim; trận xong thì xả hết. */
  private flushDeferredHits() {
    if (!this.deferredHits.length) return;
    const now = this.sim.done ? Infinity : this.sim.time;
    const due = this.deferredHits.filter(d => d.at <= now);
    if (!due.length) return;
    this.deferredHits = this.deferredHits.filter(d => d.at > now);
    for (const d of due) d.run();
  }

  private onStatus(e: Extract<SimEvent, { t: 'status' }>) {
    const sl = this.byUid.get(e.unit);
    if (!sl) return;
    // Dấu Người Xem: hạn và lúc nổ theo sim (custom/giangho.ts).
    if (e.status === 'mark' && e.src) gcmBrandSync(e, uid => this.byUid.get(uid)?.view ?? null);
    const v = sl.view;
    const fresh = v.status.set(e.status, e.until, e.time);
    if (e.status === 'shield') v.setShield(e.until > e.time ? (e.value ?? v.shield) : 0, true);
    // Khiên có số riêng từ Hit shield; trạng thái khác mới vào thì tên bay lên và vòng sáng màu trạng thái.
    if (!fresh || e.status === 'shield' || !v.alive) return;
    const kind = e.status;
    const c = v.center();
    // Một chiêu khiêu khích cả hàng thì chỉ một chữ (người đầu), biểu tượng trên đầu đã đủ cho những người còn lại.
    if (e.time - (this.lastLabel.get(kind) ?? -1) >= 0.3) {
      this.lastLabel.set(kind, e.time);
      this.tags.show(c.x, c.y - 44, STATUS_LABEL[kind], STATUS_COLOR[kind], 0.52, 50);
    }
    this.fx.halo(c.x, c.y, STATUS_COLOR[kind], 0.3, 1.2, 0.35);
  }

  private onSpawn(e: Extract<SimEvent, { t: 'spawn' }>) {
    if (this.byUid.has(e.unit.uid)) return;
    const sl = this.addSlot(e.unit);
    if (!sl) return;
    const v = sl.view;
    v.enter();
    if (v.kind === 'wave' && this.pendingWave) {
      const w = this.pendingWave;
      w.pts.push({ x: e.x, y: e.y });
      if (e.unit.boss) w.boss = true;
      this.waveLeft.get(w.index)?.add(e.unit.uid);
      this.waveOf.set(e.unit.uid, w.index);
    }
    if (v.kind === 'wave') return;
    const color = v.kind === 'decoy' ? PAL.gold : SIDE_COLOR[e.unit.side];
    this.fx.ring(e.x, e.y, color, 0.3, 1.8, 0.5);
    if (v.kind === 'summon') {
      this.fx.sparks.burst(e.x, e.y - v.height * 0.5, { count: 14, frame: 'star', color: 0xffffff, color2: color, speed: [120, 360], life: [0.3, 0.6], gravity: -120, size: 0.45, priority: 0 });
    } else if (v.kind === 'decoy') {
      this.fx.dust.burst(e.x, e.y - 6, { count: 8, frame: 'dust', color: 0xc8d2c8, alpha: 0.55, speed: [60, 200], life: [0.4, 0.7], angle: 0, spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.6, size2: 1.6, fadeIn: 0.1, priority: 0 });
    }
  }

  private onDespawn(e: Extract<SimEvent, { t: 'despawn' }>) {
    const sl = this.byUid.get(e.unit);
    if (!sl || sl.view.gone) return;
    const v = sl.view;
    const c = v.center();
    if (e.reason === 'broken') {
      this.fx.ring(v.root.x, v.root.y, PAL.gold, 0.3, 1.6, 0.4);
      this.fx.dust.burst(v.root.x, v.root.y - 6, { count: 8, frame: 'dust', color: 0xc8d2c8, alpha: 0.55, speed: [60, 220], life: [0.4, 0.7], angle: 0, spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.6, size2: 1.6, fadeIn: 0.1, priority: 0 });
    } else {
      this.fx.halo(c.x, c.y, SIDE_COLOR[sl.sim.side], 0.3, 1.2, 0.4);
      // Quái sóng rời sân không qua cái chết là đi lọt.
      if (v.kind === 'wave') this.tags.show(c.x, c.y - 40, 'Lọt', TEXT.son, 0.6, 55);
    }
    v.vanish(e.reason);
    this.waveUnitGone(e.unit);
  }

  private onSwap(e: Extract<SimEvent, { t: 'swap' }>) {
    const pairs: Array<[string, { x: number; y: number }]> = [[e.a, e.aTo], [e.b, e.bTo]];
    for (const [uid, to] of pairs) {
      const sl = this.byUid.get(uid);
      if (!sl) continue;
      // Bay từ chỗ đang vẽ (sim có thể đã đặt chỗ mới ngay), vồng lên rồi đáp đúng chỗ sim.
      const fx = sl.view.root.x, fy = sl.view.root.y;
      sl.fly = { fx, fy, tx: to.x, ty: to.y, t: 0, dur: Math.max(0.15, e.duration), arc: 110 };
      // Giữ Cổng: vệt đổi chỗ tông Giấy Mực của GateFx thay cho vệt lướt tím chung.
      if (this.gateFx) continue;
      this.fx.dash(fx, fy, to.x, to.y, PAL.man, sl.view.height);
      this.fx.ring(fx, fy, PAL.man, 0.3, 1.4, 0.4);
    }
    if (this.gateFx) {
      const a = this.byUid.get(e.a), b = this.byUid.get(e.b);
      if (a && b) {
        this.gateFx.swap(
          { from: { x: a.fly?.fx ?? a.view.root.x, y: a.fly?.fy ?? a.view.root.y }, to: { x: e.aTo.x, y: e.aTo.y } },
          { from: { x: b.fly?.fx ?? b.view.root.x, y: b.fly?.fy ?? b.view.root.y }, to: { x: e.bTo.x, y: e.bTo.y } }
        );
      }
    }
    const a = this.byUid.get(e.a);
    if (a) { const c = a.view.center(); this.tags.show(c.x, c.y - 50, 'Đổi chỗ', TEXT.man, 0.55, 55); }
  }

  private onPhase(e: Extract<SimEvent, { t: 'phase' }>) {
    // Sự kiện đếm pha mới từ 1; người chơi thấy pha đầu là Pha 1 nên lần đổi đầu tiên hiện Pha 2.
    const n = e.phase + 1;
    // VFX chuyển pha riêng của boss nếu dữ liệu có (khóa phase_<heroId>_<pha>).
    this.phaseVfx(e);
    // Mùa 2 hinh-con-lai: vòng tải trên đầu rig đổi màu theo pha (UnitView.setPhase, chỉ rig có HEAD_RING).
    this.byUid.get(e.unit)?.view.setPhase(e.phase);
    // Pha mở màn (HeroDef.startPhase): chỉ băng pha, không nổi giận, không đổi màu boss.
    if (e.phase === 0) {
      this.modeBanner.phase(1, e.name ?? 'Pha 1', e.line ?? '');
      const sl = this.byUid.get(e.unit);
      if (sl) sl.view.play('cast');
      return;
    }
    const hunt = this.bossSlot && this.bossSlot.sim.uid === e.unit ? this.bossSlot : null;
    if (hunt) { this.bossPhase(hunt, e); return; }
    this.modeBanner.phase(n, e.name ?? `Pha ${n}`, e.line ?? '');
    // Chớp son nhẹ (blend add nên giữ thấp, không đỏ chói cả màn).
    this.screenFlash(PAL.son, 0.16, 0.45);
    this.slowDown(0.35, 700);
    this.shake(0.45);
    const sl = this.byUid.get(e.unit);
    if (!sl) return;
    const v = sl.view;
    v.enrage(e.phase);
    v.flash(1);
    v.play('cast');
    const c = v.center();
    this.fx.ring(v.root.x, v.root.y, PAL.son, 0.3, 3.2, 0.6);
    this.fx.sparks.burst(c.x, c.y, { count: 26, frame: 'spark', color: 0xffffff, color2: PAL.son, speed: [260, 720], life: [0.25, 0.55], gravity: 300, stretch: 0.8, size: 0.55, size2: 0.3, priority: 2 });
  }

  /**
   * VFX chuyển pha riêng của boss: khóa phase_<heroId>_<pha> trong skills/<phe>.json (pha 0 là pha mở màn), chạy các mốc
   * từ 0 của timeline như nội tại; mục tiêu là mọi đơn vị phe kia còn đứng, đồng minh là chính boss. Không có khóa thì như cũ.
   */
  private phaseVfx(e: Extract<SimEvent, { t: 'phase' }>) {
    const sl = this.byUid.get(e.unit);
    if (!sl) return;
    const sv = skillVfx(`phase_${sl.view.def.id}_${e.phase}`);
    if (!hasTl(sv)) return;
    const foes = [...this.byUid.values()].filter(x => x.sim.side !== sl.sim.side && x.view.alive).map(x => x.view);
    const ctx = this.castCtx(sl, sl.view.def.tint, foes);
    ctx.allies = [sl.view];
    this.fx.passive(ctx, sv);
  }

  /**
   * Luật boss đổi giữa trận: lớp trên sân (ModifierFx.rules) và thẻ HUD liệt kê luật đang chạy. Băng pha đã hiện ở sự
   * kiện phase ngay trước; ở đây thêm vòng sóng mỏng quanh người thêm luật cho thấy luật đến từ đâu.
   */
  private onRules(e: Extract<SimEvent, { t: 'rules' }>) {
    this.mods.rules(e);
    if (!this.liveRules) {
      this.liveRules = new LiveRulesChip();
      this.cutin.addChild(this.liveRules.view);
      this.layout();
    }
    this.liveRules.apply(e, this.sim.time);
    const sl = e.unit && e.add?.length ? this.byUid.get(e.unit) : undefined;
    if (sl) this.fx.ring(sl.view.root.x, sl.view.root.y, PAL.gold, 0.4, 2.4, 0.5);
  }

  /** Phần thẻ HUD phía trên thẻ luật boss: thẻ bảng luật đầu trận. */
  private liveRulesBelow() {
    return this.rulesBoard ? this.rulesBoard.chipHeight + 8 : 0;
  }

  // Săn Boss: xuất hiện, pha, đòn lớn, gục, camera

  /** Thân boss lúc này cho BossFx (tâm đáy, bán kính thân theo cỡ hiển thị). Một object dùng lại, không cấp phát mỗi khung. */
  private bossBody(): BossBody {
    const b = this.bossBodyPt, v = this.bossSlot!.view;
    b.x = v.root.x + v.body.x; b.y = v.root.y; b.r = v.height * 0.34;
    return b;
  }

  /** Mở màn: boss rơi từ trên xuống, chạm đất thì bụi mực (BossFx.appear), tiếng gầm, rung. */
  private bossEnter(sl: Slot) {
    const v = sl.view;
    v.body.alpha = 0;
    gsap.fromTo(v.body, { y: -320, alpha: 0 }, {
      y: 0, alpha: 1, duration: 0.42, ease: 'power3.in',
      onComplete: () => {
        if (this.destroyed || this.finished) return;
        this.bossFx?.appear(this.bossBody());
        bossSfx.appear(v.def.id);
        this.shake(0.5);
      }
    });
  }

  /**
   * Boss đổi pha (sự kiện đếm từ 1): pha giữa sẫm lại, pha cuối nổi điên đỏ son trầm và quầng giận giữ tới hết trận. Băng pha
   * hiện tên và câu của pha (dữ liệu boss), nền tối ngắn rồi sáng lại (pha cuối giữ ngả son nhẹ), rung, chậm, chớp thân.
   */
  private bossPhase(sl: Slot, e: Extract<SimEvent, { t: 'phase' }>) {
    const n = e.phase + 1;
    const total = sl.view.def.phases?.length ?? 0;
    const last = total > 0 && e.phase >= total;
    this.bossLast = last;
    this.modeBanner.phase(n, e.name ?? `Pha ${n}`, e.line ?? '', last);
    this.slowDown(0.35, 800);
    this.shake(last ? 0.75 : 0.55);
    this.hitStop(70);
    gsap.killTweensOf(this.bgLook);
    gsap.timeline({ onUpdate: () => this.applyBgLook() })
      .to(this.bgLook, { dim: BOSS_DIM, duration: 0.14, ease: 'power2.out' }, 0)
      .to(this.bgLook, { dim: 0, son: last ? BOSS_RAGE_BG : 0, duration: 0.7, ease: 'power1.inOut' }, 0.75);
    const v = sl.view;
    v.bossLook(last ? 2 : 1);
    v.flash(1);
    v.play('cast');
    const body = this.bossBody();
    this.bossFx?.phase(body, e.phase, last);
    if (last) this.bossFx?.aura(true, body);
    bossSfx.phase(e.phase, last);
  }

  /**
   * Nền theo bgLook: phần dim pha về mực, phần son pha về đỏ son trầm, phần ult (dải chân dung) hạ về mực Sơn Thủy tới
   * ULT.bgDim (nhân tint, không thêm draw call).
   */
  private applyBgLook() {
    const { dim, son, ult } = this.bgLook;
    let c = mixRgb(0xffffff, BG_SON, son);
    c = mixRgb(c, BG_INK, dim);
    if (ult > 0) c = mixRgb(c, ULT_INK, ult * ULT.bgDim);
    for (const s of this.bgs) s.tint = c;
    this.stage?.tint(c);
  }

  /** Tuyệt kỹ của boss chạm: sóng chấn tới chỗ đứng của những người trúng, tiếng đòn lớn, rung. */
  private bossSlam(hits: Hit[]) {
    const pts: Array<{ x: number; y: number }> = [];
    for (const h of hits) {
      if (h.kind !== 'damage' && h.kind !== 'control') continue;
      const v = this.byUid.get(h.target)?.view;
      if (v && v !== this.bossSlot?.view && !pts.some(p => p.x === v.root.x && p.y === v.root.y)) pts.push({ x: v.root.x, y: v.root.y });
    }
    this.bossFx?.slam(this.bossBody(), pts);
    bossSfx.slam();
    this.shake(0.45);
  }

  /** Điểm trúng trên thân boss: mép thân về phía người đánh, quanh ngang ngực. */
  private bossHitPt(actor: Slot) {
    const v = this.bossSlot!.view;
    const c = v.center();
    const dx = actor.view.root.x - c.x, dy = actor.view.root.y - v.height * 0.5 - c.y;
    const l = Math.hypot(dx, dy) || 1;
    const r = v.height * 0.22;
    return { x: c.x + (dx / l) * r, y: c.y + (dy / l) * r * 0.7 };
  }

  /** Boss gục: vỡ mực (BossFx.kill tự tắt quầng giận), tiếng gục, rung mạnh. */
  private bossKill() {
    this.bossFx?.kill(this.bossBody());
    bossSfx.kill();
    this.shake(0.8);
    this.hitStop(120);
  }

  /**
   * Quầng giận và hiệu ứng bám thân đi theo boss: BossFx giữ tham chiếu tới object BossBody đã nhận (appear, phase, aura, slam,
   * kill) và đọc lại x, y, r mỗi lần update, nên mỗi khung cập nhật chính object đó (bossBodyPt) trước BossFx.update.
   */
  private trackBoss() {
    if (this.bossSlot) this.bossBody();
  }

  /**
   * Camera Săn Boss: dải quan tâm từ đầu boss (cả thanh nộ) tới chân người thấp nhất phe ta, đặt giữa vùng màn không bị HUD
   * che (BOSS_VIEW_TOP..VIEW_BOTTOM); dải cao quá thì lùi ra tối đa ZOOM_OUT nhưng vẫn phủ kín bề ngang nền. Lúc boss lao
   * xuống áp sát đội ta thì dải ngắn lại, camera tự nhích vào. Đuổi theo đích theo thời gian thật như defense; kẹp để mép
   * trên nền (nối bản soi gương) luôn nằm sau dải HUD trên, mép dưới sau hàng chân dung.
   */
  private followBoss(realDt: number) {
    const p = this.pan;
    const w = this.app.screen.width, h = this.app.screen.height;
    let top = Infinity, bot = -Infinity, sx = 0, n = 0;
    for (const sl of this.slots) {
      const v = sl.view;
      if (!v.alive || v.gone) continue;
      if (v.big) top = Math.min(top, v.root.y - v.height - 34);
      else if (sl.sim.side === 0) { top = Math.min(top, v.root.y - v.height - 30); bot = Math.max(bot, v.root.y + 24); }
      sx += v.root.x; n++;
    }
    if (top === Infinity) top = FIELD.minY;
    if (bot === -Infinity) bot = Math.max(top + 600, this.bossSlot ? this.bossSlot.view.root.y + 40 : LOGICAL_H * 0.8);
    const winTop = h * BOSS_VIEW_TOP, winBot = h * VIEW_BOTTOM;
    const sMin = Math.min(p.base, Math.max(w / LOGICAL_W, p.base * ZOOM_OUT));
    const ts = Math.min(p.base, Math.max(sMin, (winBot - winTop) / Math.max(1, bot - top)));
    const k = p.ready ? 1 - Math.exp(-realDt * CAM_FOLLOW) : 1;
    const s = this.cam.scale + (ts - this.cam.scale) * k;
    const spareX = LOGICAL_W * s - w;
    const minX = spareX > 0 ? -spareX : -spareX / 2, maxX = spareX > 0 ? 0 : -spareX / 2;
    const maxY = winTop * 0.9, minY = Math.min(maxY, winBot - LOGICAL_H * s);
    const ty = Math.min(maxY, Math.max(minY, (winTop + winBot) / 2 - ((top + bot) / 2) * s));
    const fx = n ? sx / n : LOGICAL_W / 2;
    const center = (minX + maxX) / 2;
    const tx = Math.min(maxX, Math.max(minX, center + (w / 2 - fx * s - center) * 0.5));
    p.ready = true;
    this.cam.scale = s;
    this.world.scale.set(s);
    this.cam.ox = Math.min(maxX, Math.max(minX, this.cam.ox + (tx - this.cam.ox) * k));
    this.cam.oy = Math.min(maxY, Math.max(minY, this.cam.oy + (ty - this.cam.oy) * k));
  }

  // Giữ Cổng: sóng, Cổng, camera, thanh máu

  /** Sau bước sim có sự kiện wave: mở cổng dịch chuyển tại chỗ sinh của từng quái (GateFx tự gộp), thổi còi. */
  private flushWave() {
    const w = this.pendingWave!;
    this.pendingWave = null;
    this.gateFx?.waveSpawn(w.pts, w.boss);
    gateSfx.horn(w.index, w.boss);
  }

  /** Một quái sóng chết hoặc rời sân: sóng của nó hết quái thì báo dọn sóng (trừ khi trận vừa xong, tiếng thắng lo). */
  private waveUnitGone(uid: string) {
    const i = this.waveOf.get(uid);
    if (i === undefined) return;
    this.waveOf.delete(uid);
    const left = this.waveLeft.get(i);
    if (!left) return;
    left.delete(uid);
    if (left.size > 0) return;
    this.waveLeft.delete(i);
    if (!this.sim.done) gateSfx.waveClear();
  }

  /** Cổng nhận sát thương: hiệu ứng trúng đòn ở phần vòm gần quái, tiếng (gateSfx tự giới hạn tần suất), đổi ảnh, vỡ. */
  private onGateHit(h: Extract<Hit, { kind: 'damage' }>, actor: Slot | null) {
    const gate = this.gateSlot;
    if (!gate) return;
    const v = gate.view;
    const frac = Math.max(0, h.hp) / Math.max(1, v.snap.maxHp);
    if (h.amount > 0) {
      const half = GATE.w * 0.4;
      const top = v.root.y + GATE.dy - GATE.h;
      const x = actor ? Math.min(v.root.x + half, Math.max(v.root.x - half, actor.view.root.x)) : v.root.x;
      const y = actor ? Math.min(v.center().y, Math.max(top + 40, actor.view.root.y)) : v.center().y;
      this.gateFx?.gateHit({ x, y }, frac);
      gateSfx.gateHit(frac);
    }
    const st = v.gateStage;
    if (st !== this.gateStageSeen) {
      if (st > this.gateStageSeen) {
        this.gateFx?.gateStage(st);
        gateSfx.crack(st);
      }
      this.gateStageSeen = st;
    }
    if (h.died) {
      this.gateFx?.gateBreak();
      gateSfx.gateBroken();
      this.shake(0.6);
    }
  }

  /** Độ giật, co giãn, mờ (GateFx.gateLook nếu có) áp lên ảnh Cổng. */
  private applyGateLook() {
    const look = (this.gateFx as unknown as { gateLook?: { x: number; y: number; sx: number; sy: number; alpha: number } } | null)?.gateLook;
    if (look && this.gateSlot) this.gateSlot.view.gateLook(look);
  }

  /**
   * Thanh máu không đè nhau khi đông: xét từ người đứng thấp nhất (gần màn nhất) lên, thanh nào chạm thanh đã đặt thì đẩy lên
   * trên thanh đó. Đích bt đổi theo khung, barDy đuổi theo cho khỏi giật. Không cấp phát (mảng dùng lại, so sánh dựng sẵn).
   */
  private spreadBars(realDt: number) {
    const list = this.barOrder;
    list.length = 0;
    for (const sl of this.slots) {
      const v = sl.view;
      if (v.isGate || !v.alive || v.gone) { sl.bt = 0; continue; }
      list.push(sl);
    }
    list.sort(this.byFeet);
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      const av = a.view;
      const ax = av.root.x + av.body.x, ay = av.root.y + av.body.y + av.barTop;
      let dy = 0;
      for (let pass = 0; pass < 4; pass++) {
        let moved = false;
        for (let j = 0; j < i; j++) {
          const b = list[j]!;
          const bv = b.view;
          const bx = bv.root.x + bv.body.x, by = bv.root.y + bv.body.y + bv.barTop + b.bt;
          if (Math.abs(ax - bx) < (av.barWidth + bv.barWidth) / 2 + 2 && Math.abs(ay + dy - by) < BAR_STACK) {
            dy = by - BAR_STACK - ay;
            moved = true;
          }
        }
        if (!moved) break;
      }
      a.bt = dy;
    }
    const k = 1 - Math.exp(-realDt * 12);
    for (const sl of this.slots) {
      const v = sl.view;
      if (v.isGate) continue;
      v.barDy += (sl.bt - v.barDy) * k;
      if (Math.abs(sl.bt - v.barDy) < 0.2) v.barDy = sl.bt;
    }
  }

  /**
   * Camera nhích theo cụm: dải quan tâm từ đầu quái cao nhất (không có quái thì đầu tướng ta) tới đáy Cổng, đặt giữa vùng màn
   * không bị HUD che (VIEW_TOP..VIEW_BOTTOM); dải cao quá vùng đó thì lùi ra tối đa ZOOM_OUT nhưng không nhỏ hơn bề ngang nền.
   * Ngang theo trung bình các đơn vị còn đứng. Tỉ lệ và vị trí đuổi theo đích theo thời gian thật, kẹp để không lộ mép nền:
   * hai bên luôn phủ kín, mép trên oy <= 0, phía dưới có nền soi gương.
   */
  private followCluster(realDt: number) {
    const p = this.pan;
    const w = this.app.screen.width, h = this.app.screen.height;
    let top = Infinity, heroTop = Infinity, sx = 0, n = 0;
    for (const sl of this.slots) {
      const v = sl.view;
      if (v.isGate || !v.alive || v.gone) continue;
      const y = v.root.y - v.height - 20;
      if (sl.sim.side === 1) top = Math.min(top, y); else heroTop = Math.min(heroTop, y);
      sx += v.root.x; n++;
    }
    if (top === Infinity) top = heroTop === Infinity ? GATE.bottom - GATE.h - 300 : heroTop;
    const winTop = h * VIEW_TOP, winBot = h * VIEW_BOTTOM;
    const sMin = Math.min(p.base, Math.max(w / LOGICAL_W, p.base * ZOOM_OUT));
    const ts = Math.min(p.base, Math.max(sMin, (winBot - winTop) / Math.max(1, GATE.bottom - top)));
    const k = p.ready ? 1 - Math.exp(-realDt * CAM_FOLLOW) : 1;
    const s = this.cam.scale + (ts - this.cam.scale) * k;
    // Biên ở tỉ lệ đang dùng.
    const spareX = LOGICAL_W * s - w;
    const minX = spareX > 0 ? -spareX : -spareX / 2, maxX = spareX > 0 ? 0 : -spareX / 2;
    const maxY = 0, minY = Math.min(0, winBot - GATE.bottom * s);
    const mid = (top + GATE.bottom) / 2;
    const ty = Math.min(maxY, Math.max(minY, (winTop + winBot) / 2 - mid * s));
    // Ngang chỉ nhích một nửa về phía cụm: sân hẹp, đuổi hết cỡ thì cả màn đung đưa theo từng con quái.
    const fx = n ? sx / n : LOGICAL_W / 2;
    const center = (minX + maxX) / 2;
    const tx = Math.min(maxX, Math.max(minX, center + (w / 2 - fx * s - center) * 0.5));
    p.ready = true;
    this.cam.scale = s;
    this.world.scale.set(s);
    this.cam.ox = Math.min(maxX, Math.max(minX, this.cam.ox + (tx - this.cam.ox) * k));
    this.cam.oy = Math.min(maxY, Math.max(minY, this.cam.oy + (ty - this.cam.oy) * k));
  }

  // Tuyệt kỹ
  /**
   * Tuyệt kỹ không chặn trận. Tướng có tranh ngầu: dải chân dung (UltStrip) trên đầu, vào hàng đợi nếu đang có dải khác;
   * làm tối, làm chậm, tiếng cut-in chạy lúc dải thật sự bắt đầu (ultStart). Boss và đơn vị chưa có tranh: băng chữ nhỏ giữa
   * màn với nền tối nhẹ như trước. Bỏ hoạt ảnh: chỉ tên chiêu nhỏ, không tối, không chậm. Trả true khi đây là dải đầu tiên
   * của tướng phe ta (cue ult full cho đạo diễn).
   */
  private ultIntro(sl: Slot, skill: SkillDef, custom: boolean): boolean {
    const actor = sl.view;
    const color = hex(skill.color);
    // Bloom có giới hạn mở lúc tuyệt kỹ chạm đích (onImpact), không mở ở đây. ?bloomcap=0: bật từ lúc tung như cũ.
    const glow = !perfFlags.bloomCap && this.ultGlow(sl);
    if (!this.labCutin) { if (glow) this.bloomPulse(BLOOM_BASE, 1.0); return false; }
    if (this.noCut) {
      if (glow) this.bloomPulse(BLOOM_BASE, 1.0);
      this.smallName(skill.name, 0.5);
      return false;
    }
    // Tuyệt kỹ có timeline riêng tự lo phần tụ lực; còn lại dùng vòng sáng và hạt chung.
    if (!custom) {
      this.fx.ring(actor.root.x, actor.root.y, color, 0.3, 2.4, 0.5);
      this.fx.sparks.burst(actor.root.x, actor.root.y - actor.height * 0.5, { count: 18, color, speed: [150, 420], life: [0.3, 0.6], gravity: -200, size: 0.4 });
    }
    if (glow) { this.fxOn.bloom = true; this.applyFilters(); }
    let full = false;
    if (sl !== this.bossSlot && actor.isHero && this.strip.has(actor.def.id, sl.art)) {
      full = sl.sim.side === 0 && !this.ultSeen.has(sl.sim.uid);
      this.ultSeen.add(sl.sim.uid);
      this.cutBusyUntil = Math.max(this.cutBusyUntil, this.realNow + 1100);
      this.strip.push({ uid: sl.sim.uid, heroId: actor.def.id, art: sl.art, side: sl.sim.side, name: skill.name, full, ur: heroTier(actor.def, { ascended: sl.asc }) === 'UR' });
    } else {
      this.cutBusyUntil = Math.max(this.cutBusyUntil, this.realNow + 500);
      this.sfx.cutIn('banner');
      this.slowMo(0.4, 350);
      gsap.killTweensOf(this.overlay);
      gsap.to(this.overlay, { alpha: 0.3, duration: 0.12 });
      gsap.to(this.overlay, { alpha: 0, duration: 0.3, delay: 0.45 });
      this.smallName(skill.name, 0.7);
    }
    if (glow) gsap.delayedCall(1.4, () => { if (this.realNow >= this.cutBusyUntil) { this.fxOn.bloom = false; this.applyFilters(); } });
    return full;
  }

  /** Một dải chân dung bắt đầu (ngay, hoặc sau hàng đợi): tiếng cut-in, trận chậm ULT.slow trong lúc dải đứng. */
  private ultStart(r: UltReq) {
    if (this.destroyed) return;
    this.sfx.cutIn(r.full ? 'full' : 'banner', !!r.ur);
    this.slowMo(ULT.slow, (ULT.dim + ULT.grow + ULT.hold) / Math.min(this.speed, 2) * 1000);
    this.cutBusyUntil = Math.max(this.cutBusyUntil, this.realNow + 900);
    // Câu tuyệt kỹ không hiện trong sân nữa (dải đã có tên chiêu), vẫn báo đạo diễn để Rạp làm phụ đề.
    if (r.full) {
      const said = this.ultBark(r.heroId, r.name, this.byUid.get(r.uid)?.skin);
      if (said) this.cue({ t: 'bark', uid: r.uid, heroId: r.heroId, side: r.side, kind: 'ult', text: said });
    }
  }

  /** Đầu tướng trên màn (pixel) theo camera khung này, không tính rung, cho dải chân dung bám theo. */
  private locateUlt = (uid: string) => {
    const sl = this.byUid.get(uid);
    if (!sl || sl.view.gone) return null;
    const p = this.lastPose, hd = sl.view.head();
    return { x: p.ox + hd.x * p.scale, y: p.oy + hd.y * p.scale };
  };

  /**
   * Tách mức tối theo dải chân dung: nền về ULT.bgDim (bgLook.ult), tướng khác, thanh máu, tên xuống còn 1 - ULT.unitDim
   * (tint gốc của từng tướng), người tung giữ sáng; VFX, số bay không đổi. Chỉ ghi tint khi đổi.
   */
  private applyUltDim() {
    // Hợp Kích (ComboCutin) tối nền như dải chân dung, giữ sáng cả hai người của cặp.
    const cd = this.combo.dim, td = this.tcCut.dim;
    let d = Math.max(this.strip.dim, cd), c = cd > this.strip.dim ? this.combo.caster : this.strip.caster;
    if (td > d) { d = td; c = this.tcCut.caster; }
    if (d === this.ultDimSeen && c === this.ultCasterSeen) return;
    this.ultDimSeen = d; this.ultCasterSeen = c;
    this.bgLook.ult = d; this.applyBgLook();
    const v = Math.round(255 * (1 - ULT.unitDim * d));
    const g = (v << 16) | (v << 8) | v;
    const lit = (uid: string) => uid === c || (cd > 0 && this.combo.lit(uid));
    for (const sl of this.slots) sl.view.root.tint = lit(sl.sim.uid) ? 0xffffff : g;
    this.barLayer.tint = g; this.labelLayer.tint = g;
  }

  /** Tên chiêu nhỏ giữa màn, hiện rồi tắt trong chừng nửa giây. */
  private smallName(name: string, size: number) {
    gsap.killTweensOf([this.banner, this.banner.scale]);
    const visW = this.app.screen.width / this.cutin.scale.x;   // bề rộng nhìn thấy, theo đơn vị lớp cut-in
    this.banner.text = name;
    this.banner.position.set(0, -10); this.banner.rotation = 0;
    this.banner.scale.set(this.fitScale(this.banner, visW - 40) * size);
    this.banner.alpha = 0;
    gsap.to(this.banner, { alpha: 1, duration: 0.08, yoyo: true, repeat: 1, repeatDelay: 0.35 });
  }

  /** Bỏ hoạt ảnh tuyệt kỹ bật lúc dải đang chạy: cắt dải, nền tối, băng chữ và slow-mo của tuyệt kỹ ngay. */
  private dropCutin() {
    gsap.killTweensOf([this.overlay, this.banner, this.banner.scale]);
    this.overlay.alpha = 0; this.banner.alpha = 0;
    this.strip.drop(); this.combo.drop(); this.tcCut.drop(); this.applyUltDim();
    this.cutBusyUntil = 0;
    this.slow = 1; this.slowUntil = 0; this.hitStopMs = Math.min(this.hitStopMs, ULT_QUIET_STOP_MS);
  }

  // Chiêu Siêu Việt

  /** Lịch hồi chiêu theo chiêu (TranscendSkillDef ghi riêng) rồi progression.transcendSkill. */
  private tcClock(sk: TranscendSkillDef): TcClock {
    const p = this.content.progression.transcendSkill;
    return { first: sk.first ?? p?.first ?? 6, cd: sk.cooldown ?? p?.cooldown ?? 12, last: null };
  }

  /** Đồng hồ của lịch hồi chiêu: thời gian sim khi trận chạy, đồng hồ Lab khi Lab giả sự kiện (sim đứng yên). */
  private tcNow() { return this.running ? this.sim.time : this.labNow; }

  /**
   * Tiến độ tới lần tung kế (0 tới 1). Trận chạy: đọc thẳng sim (tcFrom, tcReadyAt của SimUnit); Lab: theo lịch của TcClock.
   * Sim hoãn lần tung (choáng, câm, đang ra đòn khác, chưa áp sát) thì vòng đầy chờ.
   */
  private tcProgress(sl: Slot, c: TcClock) {
    const u = sl.sim;
    if (this.running && u.tcCooldown > 0 && Number.isFinite(u.tcReadyAt)) {
      return Math.max(0, Math.min(1, (this.sim.time - u.tcFrom) / Math.max(0.1, u.tcReadyAt - u.tcFrom)));
    }
    const now = this.tcNow();
    return c.last === null ? Math.min(1, now / Math.max(0.1, c.first)) : Math.min(1, (now - c.last) / Math.max(0.1, c.cd));
  }

  /**
   * Tung chiêu Siêu Việt: cut-in Siêu Việt (TcCutin) khi rảnh, lớn hơn dải tuyệt kỹ; đang có dải tuyệt kỹ, Hợp Kích hay
   * cut-in khác, hoặc bỏ hoạt ảnh, thì dải mực nhỏ như cũ: quệt ra ở mép trên với tên chiêu hai dòng (name,
   * sub), nét nhấn màu phe, dấu son nhỏ; vòng hồi chiêu về 0; tiếng transcendSfx.cast. Chiêu chưa có timeline thì thêm vòng
   * nhỏ và bụi mực dưới chân người tung.
   */
  private tcIntro(sl: Slot, skill: SkillDef, custom: boolean) {
    if (sl.tc) sl.tc.last = this.tcNow();
    else if (sl.sim.skills.transcend) { sl.tc = this.tcClock(sl.sim.skills.transcend); sl.tc.last = this.tcNow(); }
    const ur = sl.view.isHero && heroTier(sl.view.def, { ascended: sl.asc }) === 'UR';
    transcendSfx.cast(ur);
    const v = sl.view;
    if (!custom) {
      this.fx.ring(v.root.x, v.root.y, TC_PAPER2, 0.3, 1.9, 0.45);
      this.fx.dust.burst(v.root.x, v.root.y - 8, { count: 10, frame: 'dust', color: TC_INK, color2: PAL.line, alpha: 0.7, speed: [60, 200], life: [0.4, 0.7], angle: 0, spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.6, size2: 1.5, fadeIn: 0.08, priority: 0 });
    }
    // Thiên Mệnh UR luôn xin cut-in lớn (TcCutin tự chờ dải tuyệt kỹ, Hợp Kích xong); Siêu Việt SSR chỉ khi màn rảnh như cũ.
    const big = this.labCutin && !this.noCut && v.isHero && (ur || (!this.strip.busy && !this.combo.busy))
      && this.tcCut.push({ uid: sl.sim.uid, heroId: v.def.id, art: sl.art, side: sl.sim.side, name: skill.name, sub: skill.sub ?? '', color: hex(skill.color), ur });
    if (!big) this.showTcBand(skill, sl.sim.side, ur);
  }

  /** Cut-in Siêu Việt bắt đầu: tiếng cut-in lớn, trận chậm TC_CUT.slow trong lúc băng đứng, giữ cửa sổ bloom. */
  private tcStart(r: TcReq) {
    if (this.destroyed) return;
    this.sfx.cutIn('full', r.ur);
    this.slowDown(TC_CUT.slow, TC_CUT.outAt / Math.min(this.speed, 2) * 1000);
    this.cutBusyUntil = Math.max(this.cutBusyUntil, this.realNow + 1000);
  }

  /** Chiêu Siêu Việt chưa có timeline riêng lúc chạm: vòng mực nhỏ ở cụm mục tiêu, rung vừa, dừng hình ngắn. */
  private tcImpact(hits: Hit[], skill: SkillDef, actor: Slot) {
    const vs = this.enemiesOf(hits, actor);
    if (!vs.length) return;
    let mx = 0, my = 0;
    for (const v of vs) { mx += v.root.x; my += v.root.y; }
    mx /= vs.length; my /= vs.length;
    this.fx.ring(mx, my, hex(skill.color), 0.4, 2.4, 0.5);
    this.fx.ring(mx, my, TC_PAPER2, 0.3, 1.6, 0.35);
    this.shake(0.3);
    this.hitStop(40);
  }

  /**
   * Font riêng cho dải tên chiêu Siêu Việt (font chung của host.ts chỉ có tên tuyệt kỹ): chữ của mọi chiêu Siêu Việt trong dữ
   * liệu cộng chữ của extra. Thiếu chữ (dữ liệu mới, chiêu tạm của Lab) thì cài lại và trả true để dựng lại hai dòng chữ.
   */
  private ensureTcFont(extra = '') {
    const want = 'Siêu Việt' + TM_LABEL + '0123456789 .,!?:-' + extra + Object.values(this.content.heroes).map(h => (h.transcend?.name ?? '') + (h.transcend?.sub ?? '')).join('');
    let missing = false;
    for (const ch of want) if (!tcFontChars.includes(ch)) { missing = true; break; }
    if (!missing) return false;
    const set = new Set<string>(tcFontChars + want);
    for (const ch of [...set]) { set.add(ch.toUpperCase()); set.add(ch.toLowerCase()); }
    // Cài lại thì gỡ bản cũ trước (cài trùng tên Pixi báo cảnh báo); tcFontChars rỗng sau khi font thư pháp tải xong vẫn phải gỡ.
    if (tcFontInstalled) { BitmapFont.uninstall(FONT_TC); BitmapFont.uninstall(FONT_TC_NAME); }
    tcFontChars = [...set].sort().join('');
    BitmapFont.install({
      name: FONT_TC,
      style: { fontFamily: '"Baloo 2", system-ui, sans-serif', fontSize: 40, fontWeight: '800', fill: '#ffffff', stroke: { color: css(PAL.outline), width: 6, join: 'round' } },
      chars: tcFontChars, resolution: 2, padding: 4
    });
    // Tên chiêu viết thư pháp như cut-in lớn (TcCutin): trước đây dải nhỏ dùng Baloo nên khi bỏ hoạt ảnh hay đang có dải tuyệt
    // kỹ, tên Siêu Việt, Thiên Mệnh hiện kiểu chữ thường. Font chưa tải xong thì cài tạm, tải xong cài lại (tcNameFontReady).
    BitmapFont.install({
      name: FONT_TC_NAME,
      style: { fontFamily: NAME_FAMILY, fontSize: 48, fill: '#ffffff', stroke: { color: css(PAL.outline), width: 8, join: 'round' } },
      chars: tcFontChars, resolution: 2, padding: 8
    });
    tcFontInstalled = true;
    if (!tcNameFontReady && !tcNameFontLoading) {
      tcNameFontLoading = true;
      void loadFonts(want).then(() => { tcNameFontReady = true; tcFontChars = ''; });
    }
    return true;
  }

  private buildTcBand() {
    this.ensureTcFont();
    const art = tcArt();
    const view = new Container();
    const ink = new Sprite(art.band); ink.anchor.set(0, 0.5); ink.tint = TC_INK; ink.alpha = 0.9;
    const line = new Sprite(art.band); line.anchor.set(0, 0.5);
    const under = new Sprite(art.band); under.anchor.set(0, 0.5); under.tint = TM_SON;
    const ring = new Sprite(art.disc); ring.anchor.set(0.5); ring.tint = TM_BRONZE;
    const seal = new Sprite(art.disc); seal.anchor.set(0.5);
    const dot = new Sprite(art.dot); dot.anchor.set(0.5); dot.tint = TC_PAPER;
    view.addChild(under, line, ink, ring, seal, dot);
    view.visible = false;
    this.container.addChild(view);
    this.tcBand = { view, ink, line, seal, dot, under, ring, ...this.tcTexts(view) };
    this.layoutTc();
    return this.tcBand;
  }

  /** Hai dòng chữ của dải (dựng lại sau khi cài lại font). */
  private tcTexts(view: Container) {
    const name = new BitmapText({ text: ' ', style: { fontFamily: FONT_TC_NAME, fontSize: 38 } });
    name.anchor.set(0, 0.5); name.tint = TC_PAPER;
    const sub = new BitmapText({ text: ' ', style: { fontFamily: FONT_TC, fontSize: 19 } });
    sub.anchor.set(0, 0.5); sub.tint = TC_PAPER2;
    const tag = new BitmapText({ text: TM_LABEL, style: { fontFamily: FONT_TC, fontSize: 15, letterSpacing: 2 } });
    tag.anchor.set(0, 0.5); tag.tint = TM_TAG;
    view.addChild(name, sub, tag);
    return { name, sub, tag };
  }

  /** Dải ở giữa mép trên, dưới dải HUD trên (Săn Boss thấp hơn vì có BossHud); cỡ theo màn như cut-in nhưng không phóng. */
  private layoutTc() {
    const b = this.tcBand;
    if (!b) return;
    const w = this.app.screen.width, h = this.app.screen.height;
    const s = Math.min(w / LOGICAL_W, h / LOGICAL_H) * 1.2;
    b.view.scale.set(s);
    b.view.position.set(w / 2, h * (this.bossMode ? 0.215 : 0.15));
  }

  private killTcBand() {
    const b = this.tcBand;
    if (!b) return;
    gsap.killTweensOf([b.view, b.ink.scale, b.line.scale, b.seal, b.seal.scale, b.dot, b.name, b.sub, b.under.scale, b.ring, b.ring.scale, b.tag]);
  }

  /**
   * Dải mực hiện: nét bút quệt ra từ phía phe tung (ta từ trái, địch từ phải) trong 0,22 giây, nét nhấn mảnh màu phe chạy theo
   * dưới mép, dấu son đóng xuống, tên chiêu rồi dòng phụ trượt vào, đứng TC_HOLD giây rồi mờ. Chiêu mới tới khi dải đang hiện
   * thì vẽ lại từ đầu với tên mới. Chạy theo GSAP (thời gian thật nhân tốc độ trận), không đụng slow-mo, hit-stop.
   * ur (Chiêu Thiên Mệnh của tướng UR thật): dải son lót lệch dưới nét mực quệt theo, nét nhấn đồng trầm (không theo phe),
   * dấu son to hơn có vòng đồng, chữ "Thiên Mệnh" nhỏ màu đồng trên tên, tên to hơn TM_NAME lần. Vẫn không dừng trận.
   */
  private showTcBand(skill: SkillDef, side: 0 | 1, ur = false) {
    // Dải Thiên Mệnh UR giữ chỗ TM_KEEP_MS (thời gian thật): dải Siêu Việt SSR tới trong lúc đó thì bỏ, không đè.
    if (!ur && this.realNow < this.tmBandUntil) return;
    if (ur) this.tmBandUntil = this.realNow + TM_KEEP_MS;
    const b = this.tcBand ?? this.buildTcBand();
    this.killTcBand();
    if (this.ensureTcFont(skill.name + (skill.sub ?? ''))) {
      b.name.destroy(); b.sub.destroy(); b.tag.destroy();
      Object.assign(b, this.tcTexts(b.view));
    }
    b.name.text = skill.name || ' ';
    b.sub.text = skill.sub ?? '';
    b.name.scale.set(ur ? TM_NAME : 1);
    b.under.visible = b.ring.visible = b.tag.visible = ur;
    const visW = this.app.screen.width / b.view.scale.x;
    const textW = Math.max(b.name.width, b.sub.width);
    const bw = Math.min(visW - 24, Math.max(300, textW + 150));
    const k = bw / b.ink.texture.width;
    const dir = side === 0 ? 1 : -1;
    const x0 = -bw / 2 * dir;
    // Dải vẽ từ đầu nét (đậm, mép trái ảnh) về đuôi (lông bút khô): phe địch lật ngang nên quệt từ phải sang.
    b.ink.position.set(x0, 0); b.ink.scale.set(0, 1.12);
    b.line.position.set(x0 + 18 * dir, 34); b.line.scale.set(0, ur ? 0.16 : 0.11); b.line.tint = ur ? TM_BRONZE : TC_ACCENT[side]; b.line.alpha = 0.95;
    const sealX = -bw / 2 + 58;
    const tx = sealX + (ur ? 40 : 34);
    b.seal.position.set(sealX, -2); b.seal.tint = ur ? TM_SON : TC_ACCENT[side]; b.seal.alpha = 0; b.seal.scale.set(0.5);
    b.dot.position.set(sealX, -2); b.dot.alpha = 0; b.dot.scale.set(0.3);
    b.name.position.set(tx + 16, ur ? -8 : -12); b.name.alpha = 0;
    b.sub.position.set(tx + 16, ur ? 26 : 20); b.sub.alpha = 0;
    const tl = gsap.timeline();
    if (ur) {
      // Dải son lót: lệch xuống dưới, dày hơn nét mực, quệt theo sau 0,04 giây nên mép son lộ dưới đáy và đuôi nét.
      b.under.position.set(x0 - 6 * dir, 9); b.under.scale.set(0, 1.42); b.under.tint = TM_SON_DEEP; b.under.alpha = 0.95;
      b.ring.position.set(sealX, -2); b.ring.alpha = 0; b.ring.scale.set(0.9);
      b.tag.position.set(tx + 16, -35); b.tag.alpha = 0;
      tl.to(b.under.scale, { x: k * 1.04 * dir, duration: 0.26, ease: 'power2.out' }, 0.04)
        .to(b.ring, { alpha: 0.9, duration: 0.1 }, 0.1)
        .fromTo(b.ring.scale, { x: 0.95, y: 0.95 }, { x: 0.56, y: 0.56, duration: 0.2, ease: 'back.out(2)' }, 0.1)
        .to(b.tag, { alpha: 1, x: tx, duration: 0.18, ease: 'power2.out' }, 0.08);
    }
    b.view.alpha = 1; b.view.visible = true;
    tl
      .to(b.ink.scale, { x: k * dir, duration: 0.22, ease: 'power2.out' }, 0)
      .to(b.line.scale, { x: k * 0.94 * dir, duration: 0.3, ease: 'power2.out' }, 0.06)
      .to(b.seal, { alpha: 1, duration: 0.08 }, 0.1)
      .fromTo(b.seal.scale, { x: 0.7, y: 0.7 }, { x: ur ? 0.48 : 0.4, y: ur ? 0.48 : 0.4, duration: 0.18, ease: 'back.out(2.2)' }, 0.1)
      .to(b.dot, { alpha: 1, duration: 0.1 }, 0.2)
      .to(b.name, { alpha: 1, x: tx, duration: 0.18, ease: 'power2.out' }, 0.12)
      .to(b.sub, { alpha: 1, x: tx, duration: 0.18, ease: 'power2.out' }, 0.22)
      .to(b.view, { alpha: 0, duration: 0.3, onComplete: () => { b.view.visible = false; } }, TC_HOLD);
  }

  // Thoại tướng

  /** Mở màn: 1 đến 2 tướng phe ta ngẫu nhiên nói câu vào trận. */
  private enterBarks() {
    if (this.destroyed || this.finished) return;
    const ours = this.slots.filter(s => s.sim.side === 0 && s.view.isHero);
    const n = Math.min(ours.length, Math.random() < 0.5 ? 1 : 2);
    for (let i = 0; i < n; i++) {
      const k = Math.floor(Math.random() * ours.length);
      const sl = ours.splice(k, 1)[0]!;
      gsap.delayedCall(i * 0.45, () => { if (!this.destroyed) this.say(sl.view, 'enter', this.bark(sl, 'enter'), 1.6); });
    }
  }

  /**
   * Câu của tướng theo trang phục (story/barks.ts skinBark): tướng mặc skin lấy câu skin cùng loại, thiếu loại thì câu
   * gốc; tướng không mặc là nextBark như cũ (hurt là câu bị hạ down).
   */
  private bark(sl: Slot, kind: SkinBarkKind) {
    return sl.skin ? skinBark(sl.view.def.id, sl.skin, kind) : nextBark(sl.view.def.id, kind === 'hurt' ? 'down' : kind as 'enter' | 'ult' | 'win');
  }

  /** Bóng thoại trong sân, kèm cue bark cho Director (Rạp chiếu thành phụ đề; câu hạ địch như câu bị hạ, câu thua như câu thắng). */
  private say(v: UnitView, kind: 'enter' | 'down' | 'win' | 'kill' | 'lose', text: string | undefined, life: number, force = false) {
    const ok = this.barks.say(v, text, life, force);
    const ck = kind === 'kill' ? 'down' : kind === 'lose' ? 'win' : kind;
    if (ok && text) this.cue({ t: 'bark', uid: v.snap.uid, heroId: v.def.id, side: v.snap.side, kind: ck, text });
    return ok;
  }

  /**
   * Giữ hậu (sim movement.ts hold): cận chiến hàng sau phe ta nói vì sao đứng yên, nói lần nữa khi sắp hết giờ giữ, rồi nói
   * vì sao lao lên (SimUnit.holdEnd), để người chơi không tưởng tướng bị kẹt. Bit trong hb: 1 đã nói câu đầu, 2 câu chờ, 4 câu lên.
   */
  private holdBarks() {
    const now = this.sim.time;
    for (const sl of this.slots) {
      const u = sl.sim;
      if (u.side !== 0 || !u.alive || !sl.view.isHero || sl.hb & 4) continue;
      if (u.holding) {
        // Câu đầu chờ câu vào trận nói xong; đủ bóng thì thử lại bước sau.
        if (!(sl.hb & 1)) { if (now >= HOLD_BARK_AT && this.barks.free(sl.view) && this.barks.say(sl.view, nextHoldBark('start'), 2.2)) sl.hb |= 1; }
        else if (!(sl.hb & 2) && now >= HOLD_MAX - HOLD_WAIT_BARK && this.barks.free(sl.view)) { this.barks.say(sl.view, nextHoldBark('wait'), 2); sl.hb |= 2; }
      } else if (u.holdEnd) {
        sl.hb |= 4;
        // Thôi giữ trước khi kịp nói câu đầu thì chỉ nói khi bắt được địch lẻn vào, câu khác lúc đó nghe lạc.
        if (sl.hb & 1 || u.holdEnd === 'near') this.barks.say(sl.view, nextHoldBark(u.holdEnd), 2, true);
      }
    }
  }

  /** Bị hạ: một câu ngắn, tối đa một câu mỗi 3 giây thật. Trả true khi đã nói. */
  private downBark(sl: Slot) {
    if (this.realNow - this.lastDownBark < 3000) return false;
    if (!this.say(sl.view, 'down', this.bark(sl, 'hurt'), 1.1)) return false;
    this.lastDownBark = this.realNow;
    return true;
  }

  /**
   * Hạ địch: chỉ tướng mặc skin có câu kill (tướng gốc không có loại này nên im như cũ); chung giới hạn 3 giây với câu
   * bị hạ để cụm hỗn chiến không rối chữ.
   */
  private killBark(sl: Slot) {
    if (!sl.skin || !sl.view.alive || this.realNow - this.lastDownBark < 3000) return;
    if (this.say(sl.view, 'kill', skinBark(sl.view.def.id, sl.skin, 'kill'), 1.2)) this.lastDownBark = this.realNow;
  }

  /**
   * Thắng: tướng phe thắng gây sát thương nhiều nhất (ưu tiên người còn đứng) nói. Phe ta thua mà có tướng mặc skin có câu lose
   * thì người gây sát thương nhiều nhất trong số đó nói thêm câu thua.
   */
  private winBark() {
    const top = (side: 0 | 1 | null, only?: (s: Slot) => boolean) => {
      const list = this.slots.filter(s => s.sim.side === side && s.view.isHero && (!only || only(s)));
      list.sort((a, b) => Number(b.view.alive) - Number(a.view.alive) || b.sim.dealt - a.sim.dealt);
      return list[0];
    };
    const win = top(this.sim.winner);
    if (win) this.say(win.view, 'win', this.bark(win, 'win'), 2.2, true);
    if (this.sim.winner !== 1) return;
    const lose = top(0, s => !!s.skin);
    const text = lose && skinBark(lose.view.def.id, lose.skin, 'lose');
    if (lose && text) gsap.delayedCall(0.8, () => { if (!this.destroyed) this.say(lose.view, 'lose', text, 2.2, true); });
  }

  /** Câu tuyệt kỹ cho cut-in; bỏ câu chỉ là tên chiêu hét lên vì tên chiêu đã to ngay trên. skin: câu của trang phục. */
  private ultBark(heroId: string, skillName: string, skin?: string) {
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    for (let i = 0; i < 3; i++) {
      const b = skin ? skinBark(heroId, skin, 'ult') : nextBark(heroId, 'ult');
      if (!b) return undefined;
      if (norm(b) !== norm(skillName)) return b;
    }
    return undefined;
  }

  /** Hệ số co để chữ không rộng quá maxW (đơn vị của lớp cut-in). */
  private fitScale(t: BitmapText, maxW: number) {
    t.scale.set(1);
    return Math.min(1, maxW / Math.max(1, t.width));
  }

  /** Hiệu ứng tuyệt kỹ chung cho chiêu chưa có timeline riêng. */
  private ultImpact(hits: Hit[], skill: SkillDef) {
    const ids = [...new Set(hits.filter(h => h.kind === 'damage').map(h => h.target))];
    if (ids.length === 0) return;
    const pts = ids.map(id => this.byUid.get(id)!.view.center());
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    this.shockwave(mx, my, 0.9);
    if (!perfFlags.bloomCap) gsap.fromTo(this.bloom, { bloomScale: 2.4 }, { bloomScale: BLOOM_BASE, duration: 0.35 });
    else if (this.fxOn.bloom) this.bloomPulse(2.4, 0.35);
    this.fx.ring(mx, my + 40, hex(skill.color), 0.5, 3.2, 0.6);
    this.shake(0.6);
    this.hitStop(80);
  }

  // Linh Thú
  // Linh Thú đứng ở PET_POS[side] trong lớp tướng (xếp trước sau theo y như tướng), không bị đánh, không có thanh máu. petCast:
  // PetView diễn cast khớp windup, timeline chiêu (vfx/skills/pets.json, mã ở vfx/custom/pets.ts) chạy với caster giả gốc ở
  // castPoint; petImpact: kết quả đi qua applyHit như impact của tướng (số bay, máu, khiên, nộ, giải trừ). Vòng hồi chiêu mảnh
  // dưới chân vẽ theo lịch first, cooldown của chiêu và lần lấy đà gần nhất.

  private setupPets(input: BattleInput) {
    const pets = this.content.pets;
    if (!pets) return;
    for (const p of Object.values(pets)) this.skills.set(p.skill.id, p.skill);
    const ids: string[] = [];
    for (const [side, team] of [[0, input.left], [1, input.right]] as const) {
      const pi = team.pet;
      if (!pi || !pets[pi.petId] || pi.level < 1 || pi.star < 1) continue;
      this.buildPet(side, pi.petId);
      ids.push(pi.petId);
    }
    if (!ids.length) return;
    this.petRing = new Graphics();
    this.world.addChildAt(this.petRing, this.world.getChildIndex(this.fx.ground) + 1);
    // Art Linh Thú nạp lười: chưa có thì dựng lại hình khi nạp xong (chiêu vẫn diễn với hình tạm).
    const missing = ids.filter(id => !hasPetArt(id));
    if (missing.length) {
      void ensurePetArt(ids).then(() => {
        if (this.destroyed) return;
        for (const ps of this.pets) if (ps && missing.includes(ps.petId) && hasPetArt(ps.petId)) this.buildPet(ps.side, ps.petId);
      }, () => undefined);
    }
  }

  /** Dựng (hoặc dựng lại) hình Linh Thú phe side; giữ lịch hồi chiêu nếu đã có. */
  private buildPet(side: 0 | 1, petId: string) {
    const def = this.content.pets![petId]!;
    const old = this.pets[side];
    if (old) old.view.destroy();
    const view = new PetView(petId, side);
    const pos = PET_POS[side];
    view.root.position.set(pos.x, pos.y);
    view.root.zIndex = pos.y;
    // Quay mặt vào giữa sân.
    view.setFacing(pos.x < FIELD.w / 2 ? 1 : -1);
    this.unitLayer.addChild(view.root);
    if (old) view.play(old.view.anim === 'cast' ? 'idle' : old.view.anim);
    // Caster giả đọc hình hiện tại của phe (getter), nên chiêu đang chờ chạm vẫn đúng khi hình bị dựng lại lúc art nạp xong.
    const caster = old?.caster ?? petCaster(() => this.pets[side]?.view ?? view, side, def.tint);
    const actor = old?.actor ?? { view: caster, sim: { uid: petUidOf(side), side, rage: 0, melee: false }, trail: { dirX: 0, dirY: 0 } } as unknown as Slot;
    this.pets[side] = { side, petId, view, caster, actor, skill: def.skill, last: old?.last ?? null, shown: -1 };
  }

  private onPetCast(e: Extract<SimEvent, { t: 'petCast' }>) {
    const ps = this.pets[e.side];
    if (!ps) return;
    ps.last = e.time;
    ps.view.play('cast', { windup: e.windup });
    const skill = this.skillOf(e.skill);
    const sv = skillVfx(skill.id);
    if (!hasTl(sv)) return;
    const target = e.target ? this.byUid.get(e.target) : undefined;
    this.fx.cast(this.petCtx(ps, skill.color, target ? [target.view] : []), sv, e.windup);
  }

  private onPetImpact(e: Extract<SimEvent, { t: 'petImpact' }>) {
    const ps = this.pets[e.side];
    const skill = this.skillOf(e.skill);
    const sv = skillVfx(skill.id);
    if (!ps) {
      for (const h of e.hits) this.applyHit(h, null, skill, false, sv?.hit ?? 'magic', 1, null);
      return;
    }
    const type = sv?.hit ?? 'magic', power = sv?.power ?? 1;
    for (const h of e.hits) this.applyHit(h, ps.actor, skill, false, type, power, null);
    const foes = this.enemiesOf(e.hits, ps.actor);
    const allies = this.alliesOf(e.hits, ps.actor, skill);
    const timed = this.fx.impact(ps.caster.snap.uid, foes, allies);
    if (!timed) {
      for (const v of foes) this.fx.ring(v.root.x, v.root.y, hex(skill.color), 0.3, 1.8, 0.45);
      for (const v of allies) this.fx.halo(v.center().x, v.center().y, hex(skill.color), 0.3, 1.4, 0.45);
    }
  }

  /** Ngữ cảnh chiêu Linh Thú: hướng từ castPoint tới mục tiêu chính (không có thì về phía sân địch), đồng đội là mọi người còn đứng. */
  private petCtx(ps: PetSlot, color: string, targets: UnitView[]): CastCtx {
    const cp = ps.view.castPoint();
    let dx: number, dy: number;
    const t = targets[0];
    if (t) { dx = t.root.x - cp.x; dy = t.root.y - t.height * 0.5 - cp.y; }
    else { const r = FIELD.rows[ps.side === 0 ? 1 : 0][1]; dx = FIELD.w / 2 - cp.x; dy = r - cp.y; }
    const l = Math.hypot(dx, dy) || 1;
    const allies = this.slots.filter(sl => sl.sim.side === ps.side && sl.view.alive && sl.view.acts).map(sl => sl.view);
    return { caster: ps.caster, targets, allies, color: hex(color), dirX: dx / l, dirY: dy / l };
  }

  /** Mỗi khung: động tác Linh Thú theo thời gian sim (tốc độ, slow-mo, hit-stop áp vào), vòng hồi chiêu. */
  private updatePets(dt: number) {
    if (!this.petRing) return;
    const now = this.tcNow();
    let dirty = false;
    for (const ps of this.pets) {
      if (!ps) continue;
      ps.view.update(dt);
      const sk = ps.skill;
      // Lịch của sim (battle/pet.ts PetRun.from, nextAt) khi trận chạy; Lab (sim đứng yên) theo lần lấy đà giả gần nhất.
      const run = this.running ? this.sim.pets?.[ps.side] : null;
      const p = this.finished ? -1
        : run ? Math.min(1, Math.max(0, (now - run.from) / Math.max(0.1, run.nextAt - run.from)))
        : ps.last === null ? Math.min(1, now / Math.max(0.1, sk.first)) : Math.min(1, (now - ps.last) / Math.max(0.1, sk.cooldown));
      if (Math.abs(p - ps.shown) > 0.008 || (p >= 1) !== (ps.shown >= 1)) { ps.shown = p; dirty = true; }
    }
    if (dirty) this.drawPetRing();
  }

  private drawPetRing() {
    const g = this.petRing!;
    g.clear();
    const N = 40;
    for (const ps of this.pets) {
      if (!ps || ps.shown < 0) continue;
      const { x, y } = PET_POS[ps.side];
      const col = hex(ps.skill.color);
      const pt = (a: number) => [x + Math.cos(a) * PET_RING.r, y + Math.sin(a) * PET_RING.r * PET_RING.flat] as const;
      // Rãnh mờ cả vòng, phần đã hồi sáng dần từ đỉnh sau lưng theo chiều kim đồng hồ; đầy thì sáng hẳn.
      g.moveTo(...pt(0));
      for (let i = 1; i <= N; i++) g.lineTo(...pt((i / N) * Math.PI * 2));
      g.stroke({ width: PET_RING.w, color: PAL.ink, alpha: 0.35 });
      const n = Math.max(1, Math.round(N * ps.shown));
      const a0 = -Math.PI / 2;
      g.moveTo(...pt(a0));
      for (let i = 1; i <= n; i++) g.lineTo(...pt(a0 + (i / N) * Math.PI * 2));
      g.stroke({ width: PET_RING.w, color: col, alpha: ps.shown >= 1 ? 0.95 : 0.7 });
    }
  }

  // VFX Lab: diễn một chiêu mà không chạy sim
  // Lab dựng BattleView như trận thật nhưng không gọi run(): sim đứng yên, Lab tự đặt vị trí và giả sự kiện attack,
  // impact đi qua đúng đường xử lý của trận, nên thứ chỉnh trong Lab là thứ chạy trong trận.

  private labQueue: Array<{ at: number; e: SimEvent }> = [];
  private labNow = 0;
  /** Lab tắt cut-in để soát hiệu ứng tại chỗ (trận luôn bật). */
  labCutin = true;

  /** Đặt vị trí, hướng mặt một tướng (chỉ dùng trong Lab). */
  labPlace(uid: string, x: number, y: number, facing: 1 | -1) {
    const sl = this.byUid.get(uid);
    if (!sl) return;
    sl.sim.x = x; sl.sim.y = y; sl.sim.facing = facing; sl.sim.state = 'idle';
    sl.px = x; sl.py = y;
    sl.view.place(x, y, facing, false);
  }

  /**
   * Giả một lần ra chiêu: attack ngay, impact sau windup (thời gian sim, nên slow-mo của Lab áp vào).
   * Cờ ult đi vào sự kiện như sim phát; không ghi thì so với tuyệt kỹ đang dùng (đã tính pha boss), không so với def.
   */
  labCast(actorUid: string, skillId: string, targetUids: string[], opts: { crit?: boolean; windup?: number; ult?: boolean; tc?: boolean } = {}) {
    const sl = this.byUid.get(actorUid);
    if (!sl) return;
    const skill = this.skillOf(skillId, sl);
    // Chiêu Siêu Việt: cờ tc như sim phát (không phải tuyệt kỹ), lấy đà như tuyệt kỹ khi chiêu không ghi cast.
    const tc = opts.tc ?? (sl.sim.skills.transcend?.id === skillId || /_tc$/.test(skillId));
    const ult = !tc && (opts.ult ?? sl.sim.skills.ultimate?.id === skillId);
    const windup = opts.windup ?? skill.cast ?? (ult || tc ? DEFAULT_CAST.ult : sl.sim.melee ? DEFAULT_CAST.melee : DEFAULT_CAST.ranged);
    const target = targetUids[0] ?? null;
    const flag = tc ? { tc: true } : {};
    this.handle({ t: 'attack', time: 0, actor: actorUid, skill: skillId, ult, target, windup, ...flag });
    const hits = this.labHits(sl, skill.effects, targetUids, ult, !!opts.crit);
    // Như sim: chỉ đòn thường đánh xa (gây sát thương hoặc khống chế) mới nhả đạn; tuyệt kỹ và cận chiến tính ngay.
    const first = skill.effects[0];
    if (!ult && !tc && !sl.sim.melee && target && (first?.kind === 'damage' || first?.kind === 'control')) {
      const flight = 0.3;
      this.labQueue.push({ at: this.labNow + windup, e: { t: 'shoot', time: 0, actor: actorUid, skill: skillId, target, flight } });
      this.labQueue.push({ at: this.labNow + windup + flight, e: { t: 'impact', time: 0, actor: actorUid, skill: skillId, ult, hits } });
    } else {
      this.labQueue.push({ at: this.labNow + windup, e: { t: 'impact', time: 0, actor: actorUid, skill: skillId, ult, hits, ...flag } });
    }
  }

  /**
   * Lab: giả một lần Hợp Kích như sim phát (combo.ts): hai attack tuyệt kỹ cùng lúc mang id cặp và partner (cut-in Hợp Kích khi
   * labCutin), mỗi người chạm theo cast của tuyệt kỹ mình (impact ult mang combo), người chạm sau cùng xong thì người mở tung
   * extra (impact skill là id cặp, chạy timeline combo_<id>). Kết quả là số giả, không đụng sim.
   */
  labCombo(openerUid: string, partnerUid: string, comboId: string, targetUids: string[], opts: { crit?: boolean } = {}) {
    const o = this.byUid.get(openerUid), p = this.byUid.get(partnerUid);
    const def = comboOf(comboId);
    if (!o || !p || !def) return;
    const target = targetUids[0] ?? null;
    let last = 0;
    for (const [sl, other] of [[o, p], [p, o]] as const) {
      const skill = sl.sim.skills.ultimate;
      if (!skill) continue;
      this.skills.set(skill.id, skill);
      const windup = skill.cast ?? DEFAULT_CAST.ult;
      last = Math.max(last, windup);
      this.handle({ t: 'attack', time: 0, actor: sl.sim.uid, skill: skill.id, ult: true, target, windup, combo: comboId, partner: other.sim.uid });
      const hits = this.labHits(sl, skill.effects, targetUids, true, !!opts.crit);
      this.labQueue.push({ at: this.labNow + windup, e: { t: 'impact', time: 0, actor: sl.sim.uid, skill: skill.id, ult: true, hits, combo: comboId } });
    }
    if (def.extra?.length) {
      const hits = this.labHits(o, def.extra, targetUids, false, !!opts.crit);
      this.labQueue.push({ at: this.labNow + last + 0.02, e: { t: 'impact', time: 0, actor: openerUid, skill: comboId, ult: false, hits, combo: comboId } });
    }
  }

  /** Kết quả giả cho Lab theo danh sách hiệu ứng: sát thương lên mọi mục tiêu, hồi, buff, khiên, nộ cho phe mình. */
  private labHits(sl: Slot, effects: SkillDef['effects'], targetUids: string[], ult: boolean, crit: boolean): Hit[] {
    const hits: Hit[] = [];
    for (const ef of effects) {
      if (ef.kind === 'damage') for (const uid of targetUids) {
        const u = this.byUid.get(uid)!;
        hits.push({ target: uid, kind: 'damage', amount: Math.round((80 + Math.random() * 120) * (ult ? 3 : 1)), crit, counter: false, hp: u.sim.hp, rage: u.sim.rage, died: false, revived: false });
      }
      if (ef.kind === 'heal') for (const a of this.slots) if (a.sim.side === sl.sim.side) hits.push({ target: a.sim.uid, kind: 'heal', amount: 120, hp: a.sim.hp });
      // Buff, khiên, nộ cho phe mình: đủ để thử neo allies của timeline (giá trị giả, không đụng sim).
      if (ef.kind === 'buff' || ef.kind === 'shield' || ef.kind === 'rage') {
        const mates = ef.target === 'self' ? [sl] : ef.target === 'allAllies' || ef.target === 'lowestHpAlly' ? this.slots.filter(a => a.sim.side === sl.sim.side) : [];
        for (const a of ef.target === 'lowestHpAlly' ? mates.slice(0, 1) : mates) {
          const uid = a.sim.uid;
          if (ef.kind === 'buff') hits.push({ target: uid, kind: 'buff', stat: ef.stat, value: ef.value, turns: ef.turns });
          else if (ef.kind === 'shield') hits.push({ target: uid, kind: 'shield', amount: 150, shield: 150 });
          else hits.push({ target: uid, kind: 'rage', value: ef.value, rage: a.sim.rage });
        }
      }
    }
    return hits;
  }

  /**
   * Lab: đặt chiêu Siêu Việt cho một tướng khi sim chưa mở (dữ liệu chưa có hoặc Lab chưa Siêu Việt): đăng ký chiêu để tra theo
   * id, bật vòng hồi chiêu theo đồng hồ Lab. def null thì tắt vòng.
   */
  labTc(uid: string, def: TranscendSkillDef | null) {
    const sl = this.byUid.get(uid);
    if (!sl) return;
    if (!def) { sl.tc = null; sl.view.setTc(null); return; }
    this.skills.set(def.id, def);
    sl.tc = this.tcClock(def);
    sl.tc.last = this.labNow;
  }

  /**
   * Lab Linh Thú: giả một lần tung chiêu của Linh Thú phe side như sim phát (petCast ngay, petImpact sau windup), mục
   * tiêu chọn gần đúng theo luật của hiệu ứng đầu (cụm trước, hàng sau, cả đội, Công cao nhất...), kết quả là số giả không đụng
   * sim. Đi qua đúng đường xử lý của trận.
   */
  labPetCast(side: 0 | 1, opts: { windup?: number; crit?: boolean } = {}) {
    const ps = this.pets[side];
    if (!ps) return;
    const skill = ps.skill;
    const windup = opts.windup ?? skill.cast ?? DEFAULT_CAST.ult;
    const pos = PET_POS[side];
    const foes = this.slots.filter(sl => sl.sim.side !== side && sl.view.alive && sl.view.acts);
    const mates = this.slots.filter(sl => sl.sim.side === side && sl.view.alive && sl.view.acts);
    const dist = (sl: Slot) => Math.hypot(sl.sim.x - pos.x, sl.sim.y - pos.y);
    const near = (list: Slot[], c: Slot, r: number) => list.filter(sl => Math.hypot(sl.sim.x - c.sim.x, sl.sim.y - c.sim.y) <= r);
    const pick = (rule: string): Slot[] => {
      if (!foes.length) return [];
      const byDist = [...foes].sort((a, b) => dist(a) - dist(b));
      switch (rule) {
        case 'frontRow': return near(foes, byDist[0]!, 150);
        case 'backRow': return near(foes, byDist[byDist.length - 1]!, 170);
        case 'allEnemies': return foes;
        case 'highestAtkEnemy': return [[...foes].sort((a, b) => b.sim.base.atk - a.sim.base.atk)[0]!];
        default: return [byDist[0]!];
      }
    };
    const first = skill.effects[0];
    const rule = first && 'target' in first ? String(first.target) : '';
    const enemyFirst = !!first && ['damage', 'control', 'dot', 'charm'].includes(first.kind);
    const chosen = enemyFirst ? pick(rule) : [];
    this.handle({ t: 'petCast', time: this.labNow, side, pet: ps.petId, skill: skill.id, target: chosen[0]?.sim.uid ?? null, windup });
    const hits: Hit[] = [];
    let prev = chosen;
    for (const ef of skill.effects) {
      const tg = 'target' in ef ? String(ef.target) : 'prev';
      const enemies = tg === 'prev' ? prev : pick(tg);
      switch (ef.kind) {
        case 'damage':
          for (const sl of enemies) hits.push({ target: sl.sim.uid, kind: 'damage', amount: Math.round(120 + Math.random() * 160), crit: !!opts.crit, counter: false, hp: sl.sim.hp, rage: sl.sim.rage, died: false, revived: false });
          prev = enemies;
          break;
        case 'buff':
          for (const sl of tg === 'prev' ? prev : mates) hits.push({ target: sl.sim.uid, kind: 'buff', stat: ef.stat, value: ef.value, turns: ef.turns });
          break;
        case 'dispel':
          for (const sl of prev) hits.push({ target: sl.sim.uid, kind: 'dispel', removed: [] });
          break;
        case 'rageDrain':
          for (const sl of prev) hits.push({ target: sl.sim.uid, kind: 'drain', value: ef.value, rage: sl.sim.rage });
          break;
        case 'rage':
          for (const sl of mates) hits.push({ target: sl.sim.uid, kind: 'rage', value: ef.value, rage: sl.sim.rage });
          break;
        case 'shield':
          for (const sl of mates) hits.push({ target: sl.sim.uid, kind: 'shield', amount: 160, shield: 160 });
          break;
        case 'heal':
          for (const sl of [...mates].sort((a, b) => a.sim.hp / a.sim.maxHp - b.sim.hp / b.sim.maxHp).slice(0, tg === 'lowestHpAllies3' ? 3 : mates.length)) hits.push({ target: sl.sim.uid, kind: 'heal', amount: 140, hp: sl.sim.hp });
          break;
      }
    }
    this.labQueue.push({ at: this.labNow + windup, e: { t: 'petImpact', time: 0, side, pet: ps.petId, skill: skill.id, hits } });
  }

  /** Lab: Linh Thú đang có trên sân (phe, id, hình). */
  labPets() { return this.pets.filter((p): p is PetSlot => !!p).map(p => ({ side: p.side, petId: p.petId, view: p.view })); }

  /** Trang dev chế độ trận: gọi sau mỗi bước sim (đã diễn xong sự kiện của bước đó), để phát sự kiện giả đúng nhịp sim. */
  labAfterStep: (() => void) | null = null;

  /**
   * Trang dev chế độ trận: chạy fn trên sim giữa hai bước (sinh đơn vị bằng Battle.spawn, phát sự kiện giả bằng emit) rồi
   * diễn ngay các sự kiện fn phát ra, như thể sim vừa phát trong một bước.
   */
  labInject(fn: (b: Battle) => void) {
    const saved = this.sim.out;
    this.sim.out = [];
    try { fn(this.sim); } finally {
      const events = this.sim.out;
      this.sim.out = saved;
      for (const e of events) this.handle(e);
    }
  }

  /** Lab chỉnh tốc độ phát (slow-mo để soát từng khung). */
  labSlow(f: number) { this.slow = f; this.slowUntil = 0; }

  /** Ngữ cảnh để Lab bắn riêng một hiệu ứng FxStage từ một tướng vào các mục tiêu. */
  labCtx(actorUid: string, targetUids: string[], color: string): CastCtx | null {
    const sl = this.byUid.get(actorUid);
    if (!sl) return null;
    const ctx = this.castCtx(sl, color, targetUids.map(u => this.byUid.get(u)!.view));
    ctx.allies = this.slots.filter(a => a.sim.side === sl.sim.side).map(a => a.view);
    return ctx;
  }

  /**
   * Lab thử bóng thoại: vào trận (không uid là 1 đến 2 tướng ngẫu nhiên), bị hạ (bỏ giới hạn 3 giây), thắng, và theo trang phục
   * tuyệt kỹ, hạ địch, thua. Trả câu đã nói (rỗng khi loại đó không có câu).
   */
  labBark(kind: 'enter' | 'down' | 'win' | 'ult' | 'kill' | 'lose', uid?: string): string {
    if (kind === 'enter' && !uid) { this.enterBarks(); return ''; }
    const sl = (uid && this.byUid.get(uid)) || this.slots[0];
    if (!sl) return '';
    const text = kind === 'ult' ? this.ultBark(sl.view.def.id, sl.sim.skills.ultimate?.name ?? '', sl.skin)
      : kind === 'down' ? this.bark(sl, 'hurt') : kind === 'kill' || kind === 'lose' ? skinBark(sl.view.def.id, sl.skin, kind) : this.bark(sl, kind);
    this.barks.say(sl.view, text, 2.2, true);
    return text ?? '';
  }

  /** Trang thử sân sống (vfx-lab/stage-lab.ts): lớp sân, chữ dập, vòng ô đứng. */
  labStage() { return { stage: this.stage, stamp: this.stamp, grid: this.grid }; }
  labUnits() { return this.slots.map(s => ({ uid: s.sim.uid, heroId: s.view.def.id, side: s.sim.side, view: s.view, skin: s.skin, art: s.art })); }

  labStats() { return { ...this.fx.stats(), tweens: gsap.globalTimeline.getChildren(true, true, false).length, filters: { ...this.fxOn } }; }

  private updateLab(dt: number) {
    this.labNow += dt;
    if (!this.labQueue.length) return;
    for (let i = 0; i < this.labQueue.length; i++) {
      const q = this.labQueue[i]!;
      if (this.labNow >= q.at) { this.labQueue.splice(i--, 1); this.handle(q.e); }
    }
  }
}

/**
 * Bản content cho BattleSfx: chiêu có khóa vfx chung chung (melee) mà chưa ép họ âm thì gán họ âm theo kiểu trúng đòn
 * của dữ liệu VFX (HIT_FAMILY của audio/battleSfx.ts, mỗi kiểu trúng có âm riêng). Không sửa dữ liệu tướng gốc; chiêu đã có "sfx" hoặc khóa vfx có họ âm riêng giữ nguyên.
 */
function sfxContent(content: Content): Content {
  const fix = (sk: SkillDef): SkillDef => {
    if ((sk as { sfx?: string }).sfx || VFX_FAMILY[sk.vfx]) return sk;
    return { ...sk, sfx: HIT_FAMILY[hitTypeFor(sk, animFor(sk, true))] } as SkillDef;
  };
  const heroes = Object.fromEntries(Object.entries(content.heroes).map(([id, h]) => [id, { ...h, basic: fix(h.basic), ...(h.ultimate ? { ultimate: fix(h.ultimate) } : {}) }]));
  return { ...content, heroes };
}

/**
 * Người tung giả cho FxStage khi Linh Thú ra chiêu: đủ phần FxStage, applyHit và hiệu ứng riêng đọc từ UnitView (root
 * là gốc PetView ở chân, weaponTip là castPoint, center là tâm thân, hướng mặt về giữa sân). Hàm động tác là rỗng.
 */
function petCaster(cur: () => PetView, side: 0 | 1, tint: string): UnitView {
  const pos = PET_POS[side];
  const noop = () => undefined;
  // Hình bị hủy (hết trận) thì đứng ở PET_POS: hiệu ứng còn hẹn không đọc vào Container đã hủy.
  const root = {
    get x() { const r = cur().root; return r.destroyed ? pos.x : r.x; },
    get y() { const r = cur().root; return r.destroyed ? pos.y : r.y; }
  };
  const fake = {
    snap: { uid: petUidOf(side), side }, def: { id: cur().petId, tint }, root, body: { x: 0, y: 0 },
    get height() { return cur().height; }, facing: pos.x < FIELD.w / 2 ? 1 : -1, alive: true, gone: false, isHero: false, acts: false, kind: 'pet',
    center: () => (cur().root.destroyed ? { x: pos.x, y: pos.y - PET_HEIGHT * 0.5 } : cur().center()),
    weaponTip: () => (cur().root.destroyed ? { x: pos.x, y: pos.y - PET_HEIGHT * 0.6 } : cur().castPoint()),
    hand: () => (cur().root.destroyed ? { x: pos.x, y: pos.y - PET_HEIGHT * 0.6 } : cur().castPoint()),
    head: () => { const v = cur(); const c = v.root.destroyed ? { x: pos.x, y: pos.y - PET_HEIGHT * 0.5 } : v.center(); return { x: c.x, y: c.y - v.height * 0.4 }; },
    play: noop, flash: noop, afterimage: noop, hurt: noop
  };
  return fake as unknown as UnitView;
}

function killAllTweens() {
  for (const t of gsap.globalTimeline.getChildren(true, true, true)) t.kill();
}

/** Pha hai màu RGB, k là phần của màu b. */
function mixRgb(a: number, b: number, k: number) {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
