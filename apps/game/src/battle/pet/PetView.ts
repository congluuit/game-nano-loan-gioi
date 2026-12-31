// Hình động Linh Thú (mục Linh Thú). Một Linh Thú là con rối cắt ghép riêng (không dùng
// 8 xương chuẩn của tướng): atlas và khung xương ở public/pets/<id>/pet.webp, pet.json (định dạng ở rig.ts), dựng từ sheet bộ phận
// Sheet bằng tools/pet/build_pet.py.
// Hợp đồng dùng chung (BattleView, màn Linh Thú, VFX Lab):
//   - ensurePetArt(ids) nạp atlas trước khi dựng; hasPetArt(id) cho biết đã có art.
//   - new PetView(petId, side, { height }): root đặt ở PET_POS[side] (điểm chân hay tâm mây), side 0 quay lên phải, side 1 quay xuống
//     trái (setFacing đổi được). Ở root.scale = 1 con thú cao đúng height px; người gọi co root tùy ý.
//   - play('cast', { windup }): lấy đà rồi "nhả" chiêu đúng windup giây sau khi gọi (khớp petCast của sim), xong tự về idle.
//     opts.onRelease gọi đúng lúc nhả. Các động tác khác: idle (lặp), enter (xuất hiện đầu trận), win, lose (lặp tới lệnh khác),
//     happy (màn Linh Thú: được cho ăn, lên sao).
//   - update(dt) mỗi khung (giây); castPoint() điểm phóng chiêu (miệng) và center() tâm thân, theo hệ tọa độ của root.parent.
// Cách chạy (học ý tưởng, không chép mã):
//   - Động tác thủ tục ở motion.ts: kênh tư thế (thân, đầu, chân, cánh, đuôi, squash) thay cho khóa khung, idle chạy nền, động tác
//     một lần là độ lệch tắt về 0, đổi giữa chừng thì hòa 0,2 giây.
//   - Lò xo xoay theo kiểu ràng buộc vật lý của Spine (quán tính theo chuyển động của gốc xương, độ cứng kéo về tư thế, giảm chấn,
//     giới hạn lệch) cho tai, mào, cánh; bước cố định 1/120 giây để ổn định khi khung trồi sụt.
//   - Đuôi, lưỡi là dây: chuỗi khúc mỗi khúc một lò xo xoay bám khúc trước (như chuỗi khớp giữ khoảng cách của
//     argonautcode/animal-proc-anim, MIT, nhưng giữ góc thay vì kéo vị trí nên đuôi ngắn không thành sợi dây), vẽ bằng một lưới
//     uốn theo chuỗi; ngọn mềm hơn gốc nên quất như roi.
//   - Như Puppet.ts: xương chỉ lo biến đổi, mảnh nằm phẳng trong một Container theo thứ tự vẽ, cả con chung một atlas.
// Không cấp phát mỗi khung: ma trận, mảng lò xo, lưới dây dựng sẵn.
import { Assets, Container, Graphics, Matrix, Mesh, MeshGeometry, Rectangle, Sprite, Texture } from 'pixi.js';
import { assetUrl } from '../../assets/url';
import { CH, KINDS, PetMotion } from './motion';
import type { ChName } from './motion';
import type { PetAnim, PetFace } from './motion';
import type { PetBoneSpring, PetRig, PetRopeDef, PetSlotDef } from './rig';
import { validatePetRig } from './rig';

export type { PetAnim } from './motion';

export interface PetPlayOpts {
  /** cast: giây từ lúc gọi tới lúc nhả chiêu. */
  windup?: number;
  /** Nhân tốc độ động tác (mặc định 1). windup tính theo giây động tác, nên speed 0,5 thì nhả sau 2 x windup giây thật. */
  speed?: number;
  /** cast: gọi đúng một lần lúc nhả (cả khi động tác bị ngắt trước đó thì không gọi). */
  onRelease?: () => void;
}

/** Chiều cao hiển thị mặc định của Linh Thú trong trận (pixel logic 720x1280; tướng cao HERO_HEIGHT 136). */
export const PET_HEIGHT = 120;

interface PetArt { rig: PetRig; tex: Record<string, Texture> }
const arts = new Map<string, PetArt>();
const loading = new Map<string, Promise<void>>();

/** Nạp rig đã có sẵn (test, công cụ): không cần atlas thật, textures rỗng. */
export function registerPetRig(rig: PetRig, tex: Record<string, Texture> = {}) {
  arts.set(rig.id, { rig, tex });
}

async function loadOne(id: string) {
  try {
    const res = await fetch(assetUrl(`/pets/${id}/pet.json`));
    if (!res.ok) return;
    const rig = (await res.json()) as PetRig;
    const err = validatePetRig(rig);
    if (err.length) { console.warn('[pet] rig lỗi', id, err); return; }
    const base = (await Assets.load(assetUrl(`/pets/${id}/${rig.image}`))) as Texture;
    // Trong trận con thú co còn khoảng 1/3 atlas: mipmap cho khỏi rỗ viền.
    base.source.autoGenerateMipmaps = true;
    base.source.style.mipmapFilter = 'linear';
    base.source.scaleMode = 'linear';
    const tex: Record<string, Texture> = {};
    for (const [k, [x, y, w, h]] of Object.entries(rig.frames)) tex[k] = new Texture({ source: base.source, frame: new Rectangle(x, y, w, h) });
    arts.set(id, { rig, tex });
  } catch (e) {
    console.warn('[pet] không nạp được art', id, e);
  }
}

/** Nạp atlas và khung xương của các Linh Thú ids (bỏ qua con đã nạp; con chưa có art thì bỏ qua, hasPetArt vẫn false). */
export async function ensurePetArt(ids: readonly string[]): Promise<void> {
  await Promise.all(ids.map(id => {
    if (arts.has(id)) return undefined;
    let p = loading.get(id);
    if (!p) { p = loadOne(id).finally(() => loading.delete(id)); loading.set(id, p); }
    return p;
  }));
}

/** Đã nạp art của Linh Thú id chưa. */
export function hasPetArt(id: string): boolean {
  return arts.has(id);
}

/** Rig và texture một mảnh của Linh Thú (mảnh rời cho VFX như lông vũ, đồng xu nhỏ; null khi chưa nạp). */
export function petPartTexture(id: string, frame: string): Texture | null {
  return arts.get(id)?.tex[frame] ?? null;
}
export function petRig(id: string): PetRig | null {
  return arts.get(id)?.rig ?? null;
}

/** Nguồn texture đã nạp (BattleView tải sẵn lên GPU lúc dựng trận). */
export function petSources(ids: readonly string[]) {
  const out = [];
  for (const id of ids) { const a = arts.get(id); const t = a && Object.values(a.tex)[0]; if (t) out.push(t.source); }
  return out;
}

const DEG = Math.PI / 180;
/** Bước mô phỏng lò xo (giây) và số bước tối đa một khung (khung dài hơn thì bỏ phần dư, tránh nổ). */
const SUB = 1 / 120;
const MAX_SUB = 8;
/** Kênh vị trí của motion tính cho con thú cao 380. */
const UNIT = 380;

/** Vai của xương theo tên (kênh motion nào lái nó). */
type Role = 'root' | 'body' | 'head' | 'legF' | 'legB' | 'wingN' | 'wingF' | 'cloud' | 'tail' | 'none';
function roleOf(name: string): Role {
  if (name === 'root') return 'root';
  if (name === 'body' || name === 'shell') return 'body';
  if (name === 'head') return 'head';
  if (name.startsWith('leg_front')) return 'legF';
  if (name.startsWith('leg_back') || name === 'foot_back') return 'legB';
  if (name === 'wing_near') return 'wingN';
  if (name.startsWith('wing')) return 'wingF';
  if (name === 'cloud') return 'cloud';
  if (name.startsWith('tail')) return 'tail';
  return 'none';
}

interface Bone {
  name: string;
  parent: number;
  role: Role;
  x: number; y: number; rot: number; s: number;
  local: Matrix;
  world: Matrix;
  spring: PetBoneSpring | null;
  /** Kênh lái thêm (bộ ba kênh, loại xoay hay dời x, y, hệ số) từ trường drive của rig; có drive thì bỏ kênh xoay mặc định theo vai. */
  drive: Float32Array | null;
  /** Lò xo: góc thế giới mô phỏng, vận tốc góc; tâm khối so với gốc xương (khoảng cách, góc trong hệ xương). */
  sa: number; sv: number; armL: number; armA: number;
  /** Vị trí gốc xương hai bước trước (quán tính). */
  px1: number; py1: number; px2: number; py2: number;
  init: boolean;
}

interface Slot {
  def: PetSlotDef;
  bone: number;
  sprite: Sprite | null;
  /** Ma trận ảnh trong hệ xương cho từng mặt (idle là ảnh gốc). */
  off: Record<PetFace, Matrix>;
  tex: Record<PetFace, Texture | null>;
  rope: Rope | null;
}

interface Rope {
  def: PetRopeDef;
  mesh: Mesh<MeshGeometry>;
  geo: MeshGeometry;
  pos: Float32Array;
  n: number;
  /** Góc thế giới, vận tốc góc từng khúc; độ dài khúc, nửa bề dày trên, dưới (px ảnh). */
  a: Float32Array; v: Float32Array;
  seg: number; top: number; bot: number; px: number;
  bx1: number; by1: number; bx2: number; by2: number;
  init: boolean;
  /** Lưỡi: thò ra theo kênh tongue (nghỉ thu gần hết, phần gốc trượt vào trong miệng). */
  extend: boolean;
  uv: Float32Array;
  uv0: Float32Array;
  ext: number;
  /** Ngọn dây ở khung vừa dựng (hệ inner). */
  tipX: number; tipY: number;
}

const tmp = new Matrix();

/** Ghi hai đỉnh của cột j của lưới dây: mép trên lệch -top theo pháp tuyến, mép dưới +bot. */
function ropeCol(r: Rope, j: number, x: number, y: number, a: number, s: number) {
  const nx = -Math.sin(a), ny = Math.cos(a), pos = r.pos;
  pos[j * 4] = x - nx * r.top * s; pos[j * 4 + 1] = y - ny * r.top * s;
  pos[j * 4 + 2] = x + nx * r.bot * s; pos[j * 4 + 3] = y + ny * r.bot * s;
}

/**
 * drive của rig thành mảng bộ ba (chỉ số kênh, loại, hệ số): "kênh" là độ xoay mỗi đơn vị kênh (loại 0, đổi ra radian),
 * "kênh:x", "kênh:y" là dời gốc xương mỗi đơn vị kênh (loại 1, 2; đơn vị rig trong hệ xương cha).
 */
function driveOf(d: Partial<Record<string, number>> | undefined): Float32Array | null {
  if (!d) return null;
  const out: number[] = [];
  for (const [key, v] of Object.entries(d)) {
    const [k, axis] = key.split(':');
    const ch = (CH as Record<string, number>)[k as ChName];
    if (ch === undefined || typeof v !== 'number') continue;
    if (axis === 'x') out.push(ch, 1, v);
    else if (axis === 'y') out.push(ch, 2, v);
    else out.push(ch, 0, v * DEG);
  }
  return out.length ? Float32Array.from(out) : null;
}

function setSim(m: Matrix, s: number, r: number, x: number, y: number) {
  const c = Math.cos(r) * s, sn = Math.sin(r) * s;
  m.a = c; m.b = sn; m.c = -sn; m.d = c; m.tx = x; m.ty = y;
}

export class PetView {
  readonly root = new Container();
  readonly petId: string;
  readonly side: 0 | 1;
  readonly height: number;
  anim: PetAnim = 'idle';
  /** Nhân thời gian cho mọi thứ (Lab chạy chậm); 1 là thường. */
  timeScale = 1;
  readonly motion: PetMotion;
  /** Có art (false thì vẫn chạy nhịp động tác và onRelease nhưng không vẽ gì). */
  readonly hasArt: boolean;
  private inner = new Container();
  private rig: PetRig | null;
  private bones: Bone[] = [];
  private slots: Slot[] = [];
  private k = 1;              // co rig về height
  private u = 1;              // đơn vị motion -> rig
  private acc = 0;
  private dbg: Graphics | null = null;
  private castBone = 0; private castX = 0; private castY = 0;
  /** Cóc: xương, mảnh đồng xu; dây lưỡi xu bám theo; chỉ số lớp vẽ gốc của xu. */
  private coinBone = -1;
  private coinSlot: Slot | null = null;
  private coinBite: Texture | null = null;
  private tongue: Rope | null = null;
  /** Lớp vẽ gốc của xu (giữa đầu và lớp môi) và xu đang được đưa lên trên cùng (rời miệng). */
  private coinZ = -1;
  private coinTop = false;
  private centerBone = 0; private centerX = 0; private centerY = 0;

  constructor(petId: string, side: 0 | 1, opts: { height?: number } = {}) {
    this.petId = petId;
    this.side = side;
    this.height = opts.height ?? PET_HEIGHT;
    this.root.label = `pet:${petId}`;
    const art = arts.get(petId) ?? null;
    this.rig = art?.rig ?? null;
    this.hasArt = !!art;
    this.motion = new PetMotion(KINDS[this.rig?.kind ?? 'quad'] ?? KINDS.quad!);
    this.root.addChild(this.inner);
    this.setFacing(side === 0 ? 1 : -1);
    if (art) this.build(art);
  }

  private build(art: PetArt) {
    const r = art.rig;
    this.k = this.height / r.height;
    this.u = r.height / UNIT;
    this.inner.scale.set(this.k);
    const idx = new Map<string, number>();
    for (const b of r.bones) {
      idx.set(b.name, this.bones.length);
      this.bones.push({
        name: b.name, parent: b.parent ? idx.get(b.parent)! : -1, role: roleOf(b.name),
        x: b.x, y: b.y, rot: b.rot, s: b.s, local: new Matrix(), world: new Matrix(), spring: b.spring ?? null,
        drive: driveOf(b.drive),
        sa: 0, sv: 0, armL: 1, armA: 0, px1: 0, py1: 0, px2: 0, py2: 0, init: false
      });
    }
    for (const d of r.slots) {
      const bi = idx.get(d.bone)!;
      const base = new Matrix().translate(-d.px, -d.py);
      const off = { idle: base, cast: base, blink: base } as Record<PetFace, Matrix>;
      const tex = { idle: art.tex[d.frame] ?? null, cast: null, blink: null } as Record<PetFace, Texture | null>;
      for (const f of ['cast', 'blink'] as const) {
        const v = d.variants?.[f];
        if (!v) { tex[f] = tex.idle; continue; }
        const m = new Matrix();
        setSim(m, v.s, v.rot, v.x, v.y);
        off[f] = m;
        tex[f] = art.tex[v.frame] ?? tex.idle;
      }
      const fr = r.frames[d.frame]!;
      const b = this.bones[bi]!;
      if (b.spring) {
        // Tâm khối của mảnh so với gốc xương: lò xo quán tính cần cánh tay đòn.
        const cx = fr[2] / 2 - d.px, cy = fr[3] / 2 - d.py;
        b.armL = Math.max(8, Math.hypot(cx, cy));
        b.armA = Math.atan2(cy, cx);
      }
      let sprite: Sprite | null = null, rope: Rope | null = null;
      if (d.rope) rope = this.makeRope(d, tex.idle!, fr);
      else {
        sprite = new Sprite(tex.idle ?? Texture.EMPTY);
        this.inner.addChild(sprite);
      }
      const sl = { def: d, bone: bi, sprite, off, tex, rope };
      this.slots.push(sl);
      if (rope?.extend) this.tongue = rope;
      if (d.name === 'coin' && sprite) { this.coinSlot = sl; this.coinBone = bi; this.coinBite = d.bite ? art.tex[d.bite] ?? null : null; }
    }
    if (this.coinSlot) this.coinZ = this.inner.getChildIndex(this.coinSlot.sprite!);
    const cp = r.points.cast, ce = r.points.center;
    this.castBone = idx.get(cp.bone) ?? 0; this.castX = cp.x; this.castY = cp.y;
    this.centerBone = idx.get(ce.bone) ?? 0; this.centerX = ce.x; this.centerY = ce.y;
    this.pose(0);
  }

  private makeRope(d: PetSlotDef, t: Texture, fr: [number, number, number, number]): Rope {
    const def = d.rope!;
    const n = def.segments;
    const cols = n + 2;   // mép sau (phần đè vào thân trước pivot), pivot, rồi n mốc
    const pos = new Float32Array(cols * 4);
    const uv = new Float32Array(cols * 4);
    const w = fr[2], h = fr[3];
    const seg = def.length / n;
    for (let j = 0; j < cols; j++) {
      const ux = j === 0 ? 0 : (d.px + (j - 1) * seg) / w;
      uv[j * 4] = ux; uv[j * 4 + 1] = 0;
      uv[j * 4 + 2] = ux; uv[j * 4 + 3] = 1;
    }
    const ind = new Uint32Array((cols - 1) * 6);
    for (let j = 0; j < cols - 1; j++) {
      const a = j * 2;
      ind.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], j * 6);
    }
    const geo = new MeshGeometry({ positions: pos, uvs: uv, indices: ind });
    const mesh = new Mesh({ geometry: geo, texture: t });
    this.inner.addChild(mesh);
    return {
      def, mesh, geo, pos, n, a: new Float32Array(n), v: new Float32Array(n), seg, top: d.py, bot: h - d.py, px: d.px,
      bx1: 0, by1: 0, bx2: 0, by2: 0, init: false, extend: d.name.startsWith('tongue'), uv, uv0: Float32Array.from(uv), ext: 1,
      tipX: 0, tipY: 0
    };
  }

  play(anim: PetAnim, opts: PetPlayOpts = {}): void {
    this.motion.play(anim, opts);
    this.anim = anim;
  }

  update(dt: number): void {
    const d = Math.min(0.1, Math.max(0, dt)) * this.timeScale;
    this.motion.update(d);
    this.anim = this.motion.anim;
    if (!this.rig) return;
    this.acc += d;
    let n = 0;
    while (this.acc >= SUB && n < MAX_SUB) { this.pose(SUB); this.acc -= SUB; n++; }
    if (n === MAX_SUB) this.acc = 0;
    if (n === 0) this.pose(0);
    this.draw();
  }

  /** Dựng ma trận xương từ kênh tư thế, bước lò xo h giây (0 là chỉ dựng). */
  private pose(h: number) {
    const p = this.motion.pose, u = this.u;
    const pAlpha = p[CH.alpha]!;
    this.inner.alpha = pAlpha;
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i]!;
      let x = b.x, y = b.y, rot = b.rot;
      switch (b.role) {
        case 'root': {
          // Gốc: dời, xoay, squash quanh điểm chân.
          const sx = p[CH.sx]!, sy = p[CH.sy]!, r = p[CH.rot]!;
          const c = Math.cos(r), s = Math.sin(r);
          b.local.a = c * sx; b.local.b = s * sx; b.local.c = -s * sy; b.local.d = c * sy;
          b.local.tx = p[CH.x]! * u; b.local.ty = p[CH.y]! * u;
          b.world.copyFrom(b.local);
          continue;
        }
        case 'body': rot += p[CH.bodyRot]!; break;
        case 'head': rot += p[CH.headRot]!; x += p[CH.headX]! * u; y += p[CH.headY]! * u; break;
        case 'legF': rot += p[CH.legF]!; break;
        case 'legB': rot += p[CH.legB]!; break;
        case 'wingN': rot += p[CH.wing]!; break;
        case 'wingF': rot += p[CH.wing]! * 0.85; break;
        case 'cloud': y += p[CH.cloud]! * u; break;
        case 'tail': rot += p[CH.tail]! * 0.6; break;
        default: break;
      }
      if (b.drive) {
        // Có drive thì kênh mặc định theo vai bị thay: trừ lại phần vai đã cộng rồi cộng theo drive.
        rot = b.rot + (b.role === 'head' ? p[CH.headRot]! : 0);
        for (let j = 0; j < b.drive.length; j += 3) {
          const ch = b.drive[j]!, kind = b.drive[j + 1]!, f = b.drive[j + 2]!;
          let v = p[ch]!;
          if (ch === CH.fold) v = v < 0 ? 0 : v > 1 ? 1 : v;
          if (kind === 0) rot += v * f;
          else if (kind === 1) x += v * f;
          else y += v * f;
        }
      }
      const par = this.bones[b.parent]!;
      setSim(b.local, b.s, rot, x, y);
      b.world.copyFrom(b.local).prepend(par.world);
      if (b.spring) this.stepSpring(b, h);
    }
    for (const sl of this.slots) if (sl.rope) { this.stepRope(sl, h); this.ropeTip(sl.rope, this.bones[sl.bone]!.world); }
    if (this.coinSlot) this.poseCoin();
  }

  /** Cóc: đồng xu đi từ miệng tới ngọn lưỡi theo coinTip, cộng độ cao tung, xoay. Đang ngậm thì vẽ khung bite (nửa dưới). */
  private poseCoin() {
    const p = this.motion.pose, w = this.bones[this.coinBone]!.world;
    const t = Math.max(0, Math.min(1, p[CH.coinTip]!));
    if (this.tongue && t > 0) {
      w.tx += (this.tongue.tipX - w.tx) * t;
      w.ty += (this.tongue.tipY - w.ty) * t;
    }
    w.ty += p[CH.coinY]! * this.u;
    // Xu rời miệng (gắn lưỡi, đang tung) thì vẽ trên cùng; đang ngậm thì nằm giữa đầu và lớp môi.
    const top = t > 0.04 || p[CH.coinFront]! > 0.5;
    if (top !== this.coinTop) {
      this.coinTop = top;
      const sp = this.coinSlot!.sprite!;
      const last = this.inner.children.length - 1 - (this.dbg ? 1 : 0);
      this.inner.setChildIndex(sp, top ? last : Math.min(this.coinZ, last));
    }
    const r = p[CH.coinRot]!;
    if (r) {
      const c = Math.cos(r), sn = Math.sin(r);
      const a = w.a, bb = w.b, cc = w.c, d = w.d;
      w.a = a * c - bb * sn; w.b = a * sn + bb * c; w.c = cc * c - d * sn; w.d = cc * sn + d * c;
    }
  }

  /** Ngọn dây theo góc các khúc và độ thò (lưỡi). */
  private ropeTip(r: Rope, w: Matrix) {
    const s = Math.hypot(w.a, w.b);
    r.ext = r.extend ? 0.12 + 0.88 * Math.max(0, Math.min(1.2, this.motion.pose[CH.tongue]!)) : 1;
    // Lưỡi giữ độ dài khúc, chỉ phần ngọn thò ra (phần gốc trượt vào trong miệng); dây khác dài đủ.
    const seg = r.seg * s * (r.extend ? r.ext : 1);
    let x = w.tx, y = w.ty;
    for (let i = 0; i < r.n; i++) { x += Math.cos(r.a[i]!) * seg; y += Math.sin(r.a[i]!) * seg; }
    r.tipX = x; r.tipY = y;
  }

  /** Lò xo xoay một xương: góc thế giới mô phỏng đuổi theo góc đích, bị quán tính của gốc xương đẩy lệch. */
  private stepSpring(b: Bone, h: number) {
    const w = b.world;
    const target = Math.atan2(w.b, w.a);
    const gx = w.tx, gy = w.ty;
    const sp = b.spring!;
    if (!b.init) {
      b.sa = target; b.sv = 0; b.px1 = b.px2 = gx; b.py1 = b.py2 = gy; b.init = true;
    }
    if (h > 0) {
      const ax = (gx - 2 * b.px1 + b.px2) / (h * h), ay = (gy - 2 * b.py1 + b.py2) / (h * h);
      b.px2 = b.px1; b.py2 = b.py1; b.px1 = gx; b.py1 = gy;
      // Lực quán tính -a đặt ở tâm khối: mô-men = r x (-a), gia tốc góc = mô-men / r².
      const dirA = b.sa + b.armA;
      const dx = Math.cos(dirA), dy = Math.sin(dirA);
      const torque = -(dx * ay - dy * ax) / b.armL;
      const grav = sp.gravity ? sp.gravity * Math.cos(dirA) : 0;
      let diff = target - b.sa;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      const acc = sp.stiff * diff - sp.damp * b.sv + sp.inertia * Math.max(-400, Math.min(400, torque)) + grav;
      b.sv += acc * h;
      b.sa += b.sv * h;
      let off = b.sa - target;
      off -= Math.PI * 2 * Math.round(off / (Math.PI * 2));
      const lim = sp.limit * DEG;
      if (off > lim) { b.sa = target + lim; if (b.sv > 0) b.sv = 0; }
      else if (off < -lim) { b.sa = target - lim; if (b.sv < 0) b.sv = 0; }
    }
    // Xoay khung xương thêm phần lệch của lò xo (giữ vị trí, tỉ lệ).
    const extra = b.sa - target;
    const c = Math.cos(extra), sn = Math.sin(extra);
    const a = w.a, bb = w.b, cc = w.c, d = w.d;
    w.a = a * c - bb * sn; w.b = a * sn + bb * c; w.c = cc * c - d * sn; w.d = cc * sn + d * c;
  }

  /** Chuỗi lò xo của dây: mỗi khúc đuổi theo góc khúc trước cộng độ cong nghỉ; gốc bám xương, kênh tail lắc gốc. */
  private stepRope(sl: Slot, h: number) {
    const r = sl.rope!, def = r.def, w = this.bones[sl.bone]!.world;
    const s = Math.hypot(w.a, w.b);
    const base = Math.atan2(w.b, w.a) + def.angle * DEG + (r.extend ? this.motion.pose[CH.tongueAim]! : this.motion.pose[CH.tail]!);
    const curl = def.curl * DEG;
    const bx = w.tx, by = w.ty;
    if (!r.init) {
      for (let i = 0; i < r.n; i++) { r.a[i] = base + curl * (i + 0.5); r.v[i] = 0; }
      r.bx1 = r.bx2 = bx; r.by1 = r.by2 = by; r.init = true;
    }
    if (h > 0) {
      const ax = (bx - 2 * r.bx1 + r.bx2) / (h * h), ay = (by - 2 * r.by1 + r.by2) / (h * h);
      r.bx2 = r.bx1; r.by2 = r.by1; r.bx1 = bx; r.by1 = by;
      const lim = def.limit * DEG;
      for (let i = 0; i < r.n; i++) {
        // Gốc cứng hơn ngọn: ngọn trễ nhịp, quất như roi.
        const f = 1 - 0.55 * (i / Math.max(1, r.n - 1));
        const target = (i === 0 ? base : r.a[i - 1]!) + curl * (i === 0 ? 0.5 : 1);
        const dirx = Math.cos(r.a[i]!), diry = Math.sin(r.a[i]!);
        const arm = r.seg * s * (i + 0.5);
        const torque = -(dirx * ay - diry * ax) / Math.max(4, arm);
        let diff = target - r.a[i]!;
        diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
        const acc = def.stiff * f * diff - def.damp * r.v[i]! + def.inertia * Math.max(-400, Math.min(400, torque));
        r.v[i] = r.v[i]! + acc * h;
        r.a[i] = r.a[i]! + r.v[i]! * h;
        let off = r.a[i]! - target;
        off -= Math.PI * 2 * Math.round(off / (Math.PI * 2));
        if (off > lim) r.a[i] = target + lim;
        else if (off < -lim) r.a[i] = target - lim;
      }
    }
  }

  private draw() {
    const face = this.motion.face;
    for (const sl of this.slots) {
      const b = this.bones[sl.bone]!;
      if (sl.sprite) {
        let t = sl.tex[face] ?? sl.tex.idle;
        if (sl === this.coinSlot && this.coinBite) {
          const p = this.motion.pose;
          if (p[CH.coinTip]! < 0.04 && p[CH.coinFront]! < 0.5) t = this.coinBite;
        }
        if (t && sl.sprite.texture !== t) sl.sprite.texture = t;
        tmp.copyFrom(sl.off[face]).prepend(b.world);
        sl.sprite.setFromMatrix(tmp);
      } else if (sl.rope) this.drawRope(sl.rope, b.world);
    }
    if (this.dbg) this.drawDebug();
  }

  private drawRope(r: Rope, w: Matrix) {
    const s = Math.hypot(w.a, w.b);
    const ext = r.ext;
    const seg = r.seg * s * ext;
    // Lưỡi gốc nằm trong miệng há, vẽ trên đầu: thu vào thì ẩn hẳn.
    if (r.extend) r.mesh.visible = ext > 0.2;
    if (r.extend) {
      // Lưỡi: lấy đoạn ngọn của ảnh (u từ 1 - ext tới 1) cho đoạn thò ra, nên ngọn tròn không bị bóp.
      // Hai cột đầu giữ nguyên (gốc mờ dần nằm ở miệng), các cột sau trượt về phía ngọn.
      const uv = r.uv, u0 = r.uv0, u1 = u0[4]!;
      for (let c = 2; c * 4 < uv.length; c++) {
        const v = Math.max(u1, 1 - (1 - u0[c * 4]!) * ext);
        uv[c * 4] = v; uv[c * 4 + 2] = v;
      }
      r.geo.getBuffer('aUV').update();
    }
    let x = w.tx, y = w.ty;
    // Cột 0: lùi từ pivot về mép ảnh theo hướng khúc đầu (phần đè lên thân).
    const a0 = r.a[0]!;
    ropeCol(r, 0, x - Math.cos(a0) * r.px * s, y - Math.sin(a0) * r.px * s, a0, s);
    ropeCol(r, 1, x, y, a0, s);
    for (let i = 0; i < r.n; i++) {
      const a = r.a[i]!;
      x += Math.cos(a) * seg; y += Math.sin(a) * seg;
      const an = i + 1 < r.n ? (a + r.a[i + 1]!) / 2 : a;   // pháp tuyến ở mốc là trung bình hai khúc kề
      ropeCol(r, i + 2, x, y, an, s);
    }
    r.geo.getBuffer('aPosition').update();
  }

  /** Bật khung xương (đường vàng, gốc đỏ), castPoint (xanh) và center (lục) cho Lab. */
  showBones(on: boolean) {
    if (on && !this.dbg) { this.dbg = new Graphics(); this.inner.addChild(this.dbg); this.drawDebug(); }
    else if (!on && this.dbg) { this.dbg.destroy(); this.dbg = null; }
  }

  private drawDebug() {
    const g = this.dbg!;
    g.clear();
    const lw = 2 / this.k;
    for (const b of this.bones) {
      if (b.parent >= 0) {
        const p = this.bones[b.parent]!.world;
        g.moveTo(p.tx, p.ty).lineTo(b.world.tx, b.world.ty).stroke({ color: 0xffd23c, width: lw });
      }
      g.circle(b.world.tx, b.world.ty, 4 / this.k).fill(b.spring ? 0x3cd2ff : 0xff3c3c);
    }
    for (const sl of this.slots) {
      const r = sl.rope;
      if (!r) continue;
      for (let j = 1; j < r.n + 2; j++) g.circle((r.pos[j * 4]! + r.pos[j * 4 + 2]!) / 2, (r.pos[j * 4 + 1]! + r.pos[j * 4 + 3]!) / 2, 2.5 / this.k).fill(0xffa040);
    }
    const c = this.bonePoint(this.castBone, this.castX, this.castY);
    g.circle(c.x, c.y, 7 / this.k).stroke({ color: 0x3cc8ff, width: lw * 1.5 });
    const e = this.bonePoint(this.centerBone, this.centerX, this.centerY);
    g.circle(e.x, e.y, 7 / this.k).stroke({ color: 0x78ff78, width: lw * 1.5 });
    g.circle(0, 0, 3 / this.k).fill(0xffffff);
  }

  private bonePoint(bi: number, x: number, y: number) {
    const m = this.bones[bi]?.world;
    if (!m) return { x, y };
    return { x: m.a * x + m.c * y + m.tx, y: m.b * x + m.d * y + m.ty };
  }

  /** Điểm hệ inner -> hệ root.parent. */
  private toParent(p: { x: number; y: number }) {
    const r = this.root;
    const lx = p.x * this.k * r.scale.x, ly = p.y * this.k * r.scale.y;
    const c = Math.cos(r.rotation), s = Math.sin(r.rotation);
    return { x: r.x + c * lx - s * ly, y: r.y + s * lx + c * ly };
  }

  setFacing(dir: 1 | -1): void {
    this.root.scale.x = Math.abs(this.root.scale.x) * dir;
  }

  castPoint(): { x: number; y: number } {
    if (!this.rig) return { x: this.root.x, y: this.root.y - this.height * 0.6 * Math.abs(this.root.scale.y) };
    return this.toParent(this.bonePoint(this.castBone, this.castX, this.castY));
  }

  center(): { x: number; y: number } {
    if (!this.rig) return { x: this.root.x, y: this.root.y - this.height * 0.5 * Math.abs(this.root.scale.y) };
    return this.toParent(this.bonePoint(this.centerBone, this.centerX, this.centerY));
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
