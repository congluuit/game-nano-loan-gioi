// Cổng Thiên Thư của chế độ Giữ Cổng: ảnh tĩnh tông Giấy Mực của
// (public/ui/gate/gate_0|1|2.webp, gate.json). Từ Cổng là một đoạn tường sách chạy hết bề ngang sân, vẽ cùng góc
// camera trận (thấy mặt lối đi trên tường), thay bản cổng chính diện đứng riêng trông dẹt. Ba ảnh cùng khung 720x334 neo tâm
// đáy, đổi ảnh khi máu dưới ngưỡng stateThresholds (0,6 và 0,3). Cỡ trên sân lấy từ `display` (rộng 720, đáy ở y 1236 của
// sân logic), thanh máu theo `hpBar`.
// Sim đặt Cổng ở GATE_POS (360, 1110) nằm trong thân Cổng, nên ảnh lệch xuống dưới gốc đơn vị một đoạn GATE.dy.
// Dưới đế có bóng mực elip mép mềm (gateShadow) để Cổng tiếp đất; ảnh đã được chỉnh sáng đêm khi xuất.
// BattleScreen gọi loadGateArt() trước khi dựng trận Cổng để ảnh có ngay khung đầu; chưa nạp xong thì sprite trống rồi
// tự đổi khi nạp xong.
import { Assets, Container, Sprite, Texture } from 'pixi.js';
import { assetUrl } from '../assets/url';

const BASE = '/ui/gate/';
/** Gốc đơn vị Cổng của sim (GATE_POS.y trong packages/sim/src/battle/waves.ts). */
const SIM_Y = 1110;

export interface GateJson {
  states: string[];
  stateThresholds: number[];
  size: [number, number];
  anchor: [number, number];
  display: { width: number; height: number; anchorY: number };
  hpBar: { cx: number; y: number; w: number; h: number };
}

/** Số mặc định khớp gate.json hiện có, dùng khi file chưa nạp. */
const DEFAULT: GateJson = {
  states: ['gate_0.webp', 'gate_1.webp', 'gate_2.webp'],
  stateThresholds: [0.6, 0.3],
  size: [720, 334],
  anchor: [0.5, 1],
  display: { width: 720, height: 334, anchorY: 1236 },
  hpBar: { cx: 0.5, y: -0.051, w: 0.62, h: 0.035 }
};

/** Cỡ Cổng trên sân (đơn vị logic), tính lại khi gate.json nạp xong. */
export const GATE = {
  w: 720, h: 334,
  /** Đáy ảnh so với gốc đơn vị Cổng (dương là thấp hơn). */
  dy: 126,
  /** Tọa độ y của đáy ảnh trên sân. */
  bottom: 1236,
  thresholds: [0.6, 0.3] as number[],
  /** Thanh máu: tâm ngang, mép trên (so với gốc đơn vị), bề ngang, bề cao. */
  bar: { x: 0, y: -138, w: 347, h: 9 }
};

function apply(j: GateJson) {
  GATE.w = j.display.width;
  GATE.h = j.display.height;
  GATE.bottom = j.display.anchorY;
  GATE.dy = j.display.anchorY - SIM_Y;
  GATE.thresholds = [...j.stateThresholds];
  const top = GATE.dy - GATE.h;
  GATE.bar = { x: (j.hpBar.cx - 0.5) * GATE.w, y: top + j.hpBar.y * GATE.h, w: j.hpBar.w * GATE.w, h: j.hpBar.h * GATE.h };
}
apply(DEFAULT);

/** Bóng đổ dưới đế: bề ngang theo phần bề ngang Cổng, bề cao theo đơn vị sân; tâm cao hơn đáy ảnh một đoạn (khớp preview). */
const SHADOW_W = 1.18, SHADOW_H = 74, SHADOW_UP = 0.12 * SHADOW_H;
let shadowTex: Texture | null = null;

/** Elip mực mép mềm vẽ một lần bằng canvas. */
function gateShadow(): Texture {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d')!;
  g.translate(128, 32); g.scale(1, 0.25);
  const rad = g.createRadialGradient(0, 0, 0, 0, 0, 128);
  for (let i = 0; i <= 8; i++) rad.addColorStop(i / 8, `rgba(20,12,14,${(0.72 * (1 - i / 8) ** 0.8).toFixed(3)})`);
  g.fillStyle = rad;
  g.beginPath(); g.arc(0, 0, 128, 0, Math.PI * 2); g.fill();
  shadowTex = Texture.from(c);
  return shadowTex;
}

let textures: Texture[] = [];
let loading: Promise<void> | null = null;

/** Nạp gate.json và ba ảnh trạng thái một lần cho cả app. Lỗi thì giữ số mặc định, Cổng chỉ còn thanh máu. */
export function loadGateArt(): Promise<void> {
  loading ??= (async () => {
    let j = DEFAULT;
    try {
      const r = await fetch(assetUrl(`${BASE}gate.json`));
      if (r.ok) j = { ...DEFAULT, ...(await r.json() as Partial<GateJson>) } as GateJson;
    } catch { /* giữ mặc định */ }
    apply(j);
    textures = await Promise.all(j.states.map(f => Assets.load<Texture>(assetUrl(BASE + f)).then(t => t ?? Texture.EMPTY, () => Texture.EMPTY)));
  })();
  return loading;
}

/** Trạng thái ảnh theo phần máu còn lại: 0 nguyên, 1 nứt, 2 sắp vỡ. */
export function gateStageOf(frac: number): 0 | 1 | 2 {
  const [a = 0.6, b = 0.3] = GATE.thresholds;
  return frac < b ? 2 : frac < a ? 1 : 0;
}

/** Hình Cổng: một sprite đổi texture theo trạng thái. Gốc là gốc đơn vị Cổng của sim. */
export class GateArt {
  readonly view = new Container();
  private sprite = new Sprite(Texture.EMPTY);
  private shadow = new Sprite(gateShadow());
  stage: 0 | 1 | 2 = 0;

  constructor() {
    this.shadow.anchor.set(0.5);
    this.view.addChild(this.shadow);
    this.sprite.anchor.set(0.5, 1);
    this.sprite.y = GATE.dy;
    this.view.addChild(this.sprite);
    this.show(0);
    this.applyLook();
    if (!textures.length) void loadGateArt().then(() => { if (!this.view.destroyed) this.show(this.stage); });
  }

  /** Đặt ảnh trạng thái; trả true nếu đổi. */
  show(stage: 0 | 1 | 2): boolean {
    const changed = stage !== this.stage;
    this.stage = stage;
    const t = textures[stage] ?? textures[0];
    if (t && t !== Texture.EMPTY) {
      this.sprite.texture = t;
      this.base = GATE.w / t.width;
      this.applyLook();
    }
    return changed;
  }

  private base = 1;
  private look = { x: 0, y: 0, sx: 1, sy: 1, alpha: 1 };

  /** Độ lệch, co giãn, độ mờ của GateFx (gateLook) cộng lên vị trí gốc, nhân vào scale gốc. */
  setLook(l: { x: number; y: number; sx: number; sy: number; alpha: number }) {
    const o = this.look;
    if (o.x === l.x && o.y === l.y && o.sx === l.sx && o.sy === l.sy && o.alpha === l.alpha) return;
    o.x = l.x; o.y = l.y; o.sx = l.sx; o.sy = l.sy; o.alpha = l.alpha;
    this.applyLook();
  }

  private applyLook() {
    const l = this.look;
    this.sprite.position.set(l.x, GATE.dy + l.y);
    this.sprite.scale.set(this.base * l.sx, this.base * l.sy);
    this.sprite.alpha = l.alpha;
    // Bóng nằm trên đất: theo độ lệch ngang và co giãn ngang, không nhún theo chiều dọc của Cổng.
    this.shadow.position.set(l.x, GATE.dy - SHADOW_UP);
    this.shadow.width = GATE.w * SHADOW_W * l.sx;
    this.shadow.height = SHADOW_H;
    this.shadow.alpha = l.alpha;
  }

  set tint(c: number) { this.sprite.tint = c; }
}
