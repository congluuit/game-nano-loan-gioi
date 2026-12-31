// Một tướng ở Khu Tập Thể: con rối, đạo cụ trong tay, ghế và bóng đổ. Cảnh (scene.ts) và trang soát tư thế (dorm-lab) dùng chung.
// Hình vẽ gọn ở đây tính theo pixel nguồn của rig (cao chừng 460).
import { Assets, Container, Graphics, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { ChoreName } from '../../../battle/puppet/anims/chores';
import type { Puppet } from '../../../battle/puppet/Puppet';
import { DORM_ART_READY, dormArt } from './art';

export type Pose = ChoreName | 'run' | 'idle';
type PropName = 'broom' | 'can' | 'bowl' | 'dumbbell';

const INK = 0x14201d;
/** Phần chiều cao hông mà ghế hạ người xuống. */
const SEAT = 0.52;
const WALK_ANIM = 0.55;
/** Tay cầm chổi tới đầu chổi, dài hơn độ cao nắm tay để chổi luôn chạm đất xiên. */
const BROOM = 230;

const PROP_OF: Partial<Record<Pose, PropName>> = { dorm_sweep: 'broom', dorm_water: 'can', dorm_meal: 'bowl', dorm_lift: 'dumbbell' };
const SITS = new Set<Pose>(['dorm_sit', 'dorm_meal', 'dorm_doze']);
/** Ảnh đạo cụ: điểm nắm theo tỉ lệ ảnh và cạnh dài theo pixel nguồn. */
const PROP_ART: Record<PropName | 'stool', { anchor: [number, number]; size: number }> = {
  broom: { anchor: [0.5, 0.26], size: 310 }, can: { anchor: [0.3, 0.08], size: 150 }, bowl: { anchor: [0.5, 0.75], size: 92 },
  dumbbell: { anchor: [0.5, 0.5], size: 150 }, stool: { anchor: [0.5, 0], size: 130 }
};

/** Nạp ảnh đạo cụ trước khi dựng tướng; chưa có ảnh thì thôi. */
export async function loadProps(): Promise<void> {
  if (DORM_ART_READY) await Assets.load(Object.keys(PROP_ART).map(n => dormArt(n)));
}

function art(name: keyof typeof PROP_ART): Container | null {
  const tex = DORM_ART_READY ? (Assets.get(dormArt(name)) as Texture | undefined) : undefined;
  if (!tex) return null;
  const s = new Sprite(tex), d = PROP_ART[name];
  s.anchor.set(...d.anchor);
  s.scale.set(d.size / Math.max(tex.width, tex.height));
  return s;
}

/** Gốc tọa độ là chỗ nắm tay. */
function drawProp(name: PropName): Container {
  const made = art(name);
  if (made) return made;
  const g = new Graphics(), line = { width: 7, color: INK, join: 'round', cap: 'round' } as const;
  switch (name) {
    case 'broom':
      g.roundRect(-6, -80, 12, BROOM + 30, 5).fill(0xa98b69).stroke(line);
      g.poly([-13, BROOM - 58, 13, BROOM - 58, 36, BROOM, -36, BROOM]).fill(0xb9a570).stroke(line);
      g.moveTo(-12, BROOM - 34).lineTo(-16, BROOM - 6).moveTo(2, BROOM - 34).lineTo(3, BROOM - 6).moveTo(14, BROOM - 34).lineTo(19, BROOM - 6).stroke({ ...line, width: 4 });
      break;
    case 'can':
      g.moveTo(44, 52).lineTo(100, 14).stroke({ ...line, width: 24 }).moveTo(44, 52).lineTo(100, 14).stroke({ ...line, width: 11, color: 0x6d8f80 });
      g.moveTo(-34, 24).quadraticCurveTo(4, -22, 42, 24).stroke({ ...line, width: 17 }).moveTo(-34, 24).quadraticCurveTo(4, -22, 42, 24).stroke({ ...line, width: 6, color: 0x6d8f80 });
      g.roundRect(-40, 20, 88, 66, 12).fill(0x6d8f80).stroke(line);
      break;
    case 'bowl':
      g.ellipse(0, -30, 36, 17).fill(0xe9e2cf).stroke(line);
      g.moveTo(-44, -28).quadraticCurveTo(-34, 16, 0, 16).quadraticCurveTo(34, 16, 44, -28).closePath().fill(0xc9d4cd).stroke(line);
      break;
    case 'dumbbell':
      g.roundRect(-48, -7, 96, 14, 5).fill(0x8d9896).stroke(line);
      for (const x of [-68, 40]) g.roundRect(x, -30, 28, 60, 8).fill(0x4c5b58).stroke(line);
  }
  return g;
}

/** Mặt ghế ở gốc tọa độ, h là độ cao ghế. */
function drawStool(h: number): Container {
  const made = art('stool');
  if (made) { made.height = h; return made; }
  const line = { width: 7, color: INK, join: 'round' } as const;
  return new Graphics().poly([-44, 6, -30, 6, -40, h, -56, h]).poly([44, 6, 30, 6, 40, h, 56, h]).fill(0x8a6f55).stroke(line)
    .roundRect(-58, -8, 116, 22, 9).fill(0xa98b69).stroke(line);
}

export class DormActor {
  readonly view = new Container();
  private readonly stool: Container;
  private readonly drops = new Graphics();
  private readonly drop: number;
  private readonly hand = { x: 0, y: 0, rot: 0 };
  private prop: Container | null = null;
  private pose: Pose = 'idle';
  private face: 1 | -1 = 1;

  constructor(readonly puppet: Puppet) {
    this.drop = puppet.hipHeight * SEAT;
    this.stool = drawStool(puppet.hipHeight - this.drop);
    this.stool.position.set(-8, this.drop - puppet.hipHeight);
    this.stool.visible = false;
    for (let i = 0; i < 3; i++) this.drops.ellipse(i * 13 - 13, i % 2 ? 16 : 0, 4, 9);
    this.drops.fill({ color: 0x9fc0c4, alpha: 0.9 });
    this.drops.visible = false;
    this.view.addChild(new Graphics().ellipse(0, 0, 100, 24).fill({ color: INK, alpha: 0.28 }), this.stool, puppet, this.drops);
  }

  setPose(pose: Pose, phase = 0): void {
    if (pose === this.pose) return;
    this.pose = pose;
    const sit = SITS.has(pose), name = PROP_OF[pose];
    this.puppet.holdProp(null);
    this.prop?.destroy({ children: true });
    this.prop = name ? drawProp(name) : null;
    this.puppet.holdProp(this.prop ?? (sit ? this.empty() : null), name === 'bowl');
    this.puppet.position.y = sit ? this.drop : 0;
    this.stool.visible = sit;
    this.drops.visible = false;
    this.puppet.setBase(pose);
    this.puppet.play(pose, pose === 'run' ? WALK_ANIM : 1);
    if (phase) this.puppet.update(phase);
    this.update(0);
  }

  /** Tay không: ngồi nghỉ, ngủ gật cũng cất vũ khí. */
  private empty(): Container { return (this.prop = new Container()); }

  turn(face: 1 | -1): void {
    this.face = face;
    this.view.scale.x = face * Math.abs(this.view.scale.y);
  }

  get facing(): 1 | -1 { return this.face; }

  update(dt: number): void {
    const { puppet: p, prop, hand } = this;
    p.update(dt);
    if (!prop || !p.handPoint(hand)) return;
    prop.position.set(hand.x, hand.y);
    if (this.pose === 'dorm_sweep') {
      // Đầu chổi luôn chạm đất: góc nghiêng suy từ độ cao nắm tay, tay đưa ra trước thì chổi ngả theo.
      prop.rotation = -Math.acos(Math.min(1, Math.max(0, -hand.y / BROOM)));
    } else if (this.pose === 'dorm_water') {
      const t = p.animTime, pour = t > 0.55 && t < 2.6;
      const tilt = Math.min(1, Math.max(0, t < 1.6 ? (t - 0.2) / 0.5 : (3 - t) / 0.5));
      prop.rotation = 0.62 * tilt;
      this.drops.visible = pour;
      const x = hand.x + 88, y = hand.y + 70, fall = (t * 1.9) % 1;
      this.drops.position.set(x + fall * 14, y + (-y - 14) * fall);
    } else if (this.pose === 'dorm_lift') prop.rotation = hand.rot + Math.PI / 2;
    else prop.rotation = 0;
  }

  destroy(): void {
    this.puppet.holdProp(null);
    this.prop?.destroy({ children: true });
    this.view.destroy({ children: true });
  }
}
