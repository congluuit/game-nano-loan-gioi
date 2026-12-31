// Rồng lửa uốn lượn: sinh vật VFX có xương, nền cho các chiêu "chưởng ra rồng" sau này.
// Xương: một chuỗi khớp bám theo đường đi của đầu (path following). Đầu bay theo quỹ đạo, mỗi khi đi được STEP px thì ghi
// một điểm vào vòng lịch sử; khớp thứ i nằm đúng tại quãng đường i * spacing phía sau đầu trên vết đó. Nhờ vậy cả thân đi
// qua đúng những khúc uốn mà đầu đã đi, như múa rồng. Cách "kéo theo khoảng cách" của argonautcode/animal-proc-anim
// (MIT, mỗi khớp giữ khoảng cách với khớp trước và bị giới hạn góc gập) rẻ hơn nhưng thân cắt góc khi đầu lượn gấp; đã thử
// và bỏ vì rồng trông như sợi dây bị kéo. Ý tưởng độ rộng từng khớp và dựng viền thân từ pháp tuyến thì lấy từ repo đó.
// Xoắn thân: khi đổi chiều bay trái phải, rồng không lộn bụng lên trên. Mỗi điểm lịch sử mang một hệ số lật (roll) đổi dần
// từ +1 sang -1; thân dựng hai mép bằng pháp tuyến nhân roll nên chỗ đang xoắn hẹp lại, và chỗ xoắn trôi dọc thân về đuôi
// như dải lụa lật mặt.
// Vẽ: thân là lưới hai mép (texture vảy lặp theo chiều dài), dưới là một dải glow add theo màu lửa; đầu, chân, chóp đuôi
// là sprite; lửa phụt từ vây lưng và đuôi bằng hạt. Không cấp phát mỗi khung.
// Art: (art/vfx/dragon/sheet_v1.png.txt), tách nền và đóng atlas bằng
// art/vfx/dragon/build_dragon.py thành public/vfx/dragon.webp, dragon.json (kèm điểm neo trong meta.dragon) và
// dragon_body.webp (dải thân lặp). Nạp bằng loadDragonArt() lúc khởi động; chưa nạp được thì dùng bộ mảnh vẽ bằng code.
import { Assets, CanvasSource, Container, Mesh, MeshGeometry, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Spritesheet } from 'pixi.js';
import { Particles } from '../fx/Particles';
import type { ParticleBudget } from '../fx/Particles';
import { vfx } from './atlas';
import { Ribbon } from './Ribbon';
import { assetUrl } from '../../assets/url';
import { V2, v2Tex } from './material/tex';
import type { V2Tex } from './material/tex';
import { V2Fx } from './material/V2Fx';
import { mat } from './material/VfxBatch';
import { rampFor, rampV } from './material/ramps';

export interface DragonOpts {
  /** Số khớp thân. */
  segments: number;
  /** Khoảng cách giữa hai khớp (px). */
  spacing: number;
  /** Bề ngang thân lớn nhất (px). */
  width: number;
  /** Tốc độ bay (px/giây). */
  speed: number;
  /** Biên độ lượn sóng ngang của đường bay (px) và tần số (lần/giây). */
  wave: number;
  waveHz: number;
  /** Màu lửa (glow, hạt). */
  fire: number;
  /** Lửa phụt từ lưng: hạt mỗi giây. */
  fireRate: number;
  /** Khung bay (world). */
  bounds: { x: number; y: number; w: number; h: number };
}

export const DEFAULT_DRAGON: DragonOpts = {
  segments: 34, spacing: 15, width: 54, speed: 330, wave: 46, waveHz: 0.9, fire: 0xff6a2a, fireRate: 70,
  bounds: { x: 150, y: 340, w: 420, h: 600 }
};

const STEP = 3;                 // khoảng cách giữa hai điểm lịch sử

interface Parts { body: Texture; head: Texture; legFront: Texture; legBack: Texture }
let parts: Parts | null = null;

/** Điểm neo, chỗ nối của từng mảnh art (meta.dragon trong dragon.json, do build_dragon.py ghi). */
interface ArtMeta {
  finFrac: number;
  bodyAspect: number;
  parts: {
    head: { anchor: [number, number]; neck: number; mouth: [number, number] };
    legFront: { anchor: [number, number]; angle: number };
    legBack: { anchor: [number, number]; angle: number };
    tail?: { anchor: [number, number]; base: number };
  };
}
interface Art { body: Texture; head: Texture; legFront: Texture; legBack: Texture; tail: Texture | null; meta: ArtMeta }
let art: Art | null = null;

/** Nạp art rồng (gọi một lần lúc khởi động, cùng lúc nạp rig), kèm các bộ art khác (skin). Lỗi thì giữ bản vẽ bằng code. */
export async function loadDragonArt(base = '/vfx/') {
  await Promise.all([loadFireArt(base), loadDragonSkins()]);
}

async function loadFireArt(base: string) {
  try {
    const sheet = (await Assets.load({ src: assetUrl(base + 'dragon.json'), data: { cachePrefix: 'dragon/' } })) as Spritesheet;
    const body = (await Assets.load(assetUrl(base + 'dragon_body.webp'))) as Texture;
    body.source.addressMode = 'repeat';
    const meta = (sheet.data.meta as unknown as { dragon: ArtMeta }).dragon;
    const t = sheet.textures;
    art = { body, head: t.head!, legFront: t.legFront!, legBack: t.legBack!, tail: t.tail ?? null, meta };
  } catch {
    art = null;
  }
}

// Bộ art khác của rồng v2 (fx dragon có params.skin)
// Mỗi skin là một atlas riêng cùng định dạng atlas v2 (R cường độ, G hình, không alpha; tools/vfx-tex/build_v2.py), có mảnh
// dragonFull (cả con nằm thẳng một trục, đầu bên phải, meta head và mouth như atlas v2) và các mảnh hạt rời thân (dot, lick,
// wisp, wispThin), nên rồng skin vẽ y như rồng v2 mặc định, chỉ khác texture. Không thêm mảnh vào atlas v2 dùng chung.
// Không ghi skin (hoặc 'fire') là rồng lửa mặc định của atlas v2, giữ nguyên như cũ.

/** Tên skin và đường dẫn atlas (không đuôi; nạp <đường dẫn>.json và .webp). */
const SKINS: Record<string, string> = {
  // Rồng nước của Lạc Long Quân: art/vfx/p32_datviet/build_dragon_water.py.
  water: '/vfx/p32_datviet/fx'
};

interface SkinArt { main: Texture; frames: V2Tex['frames']; meta: V2Tex['meta'] }
const skinArt = new Map<string, SkinArt>();
const skinTexs = new Map<string, V2Tex>();

async function loadDragonSkins() {
  await Promise.all(Object.entries(SKINS).map(async ([name, path]) => {
    try {
      const [json, main] = await Promise.all([
        fetch(assetUrl(path + '.json')).then(r => r.json() as Promise<{ size: [number, number]; frames: Record<string, { x: number; y: number; w: number; h: number }>; meta: V2Tex['meta'] }>),
        Assets.load(assetUrl(path + '.webp')) as Promise<Texture>
      ]);
      main.source.scaleMode = 'linear';
      main.source.addressMode = 'clamp-to-edge';
      const [W, H] = json.size;
      const frames = {} as V2Tex['frames'];
      for (const [k, r] of Object.entries(json.frames)) {
        // Lùi nửa điểm ảnh ở mép như atlas v2 để lọc tuyến tính không ăn sang mảnh bên cạnh.
        frames[k] = { u0: (r.x + 0.5) / W, v0: (r.y + 0.5) / H, u1: (r.x + r.w - 0.5) / W, v1: (r.y + r.h - 0.5) / H, w: r.w, h: r.h };
      }
      skinArt.set(name, { main, frames, meta: json.meta ?? {} });
    } catch (e) {
      console.warn('[dragon] không nạp được skin', name, e);
    }
  }));
}

/**
 * Texture vật liệu của một skin (atlas riêng, dùng chung nhiễu và dải màu của atlas v2). Null khi atlas v2 hoặc skin chưa nạp.
 * Hiệu ứng riêng của phe (vfx/custom) dùng lại được để vẽ các mảnh khác cùng atlas bằng một V2Fx riêng.
 */
export function dragonSkinTex(name: string): V2Tex | null {
  const base = v2Tex(), a = skinArt.get(name);
  if (!base || !a) return null;
  let t = skinTexs.get(name);
  if (!t || t.noise !== base.noise || t.ramp !== base.ramp) {
    t = { main: a.main, noise: base.noise, ramp: base.ramp, frames: a.frames, meta: a.meta };
    skinTexs.set(name, t);
  }
  return t;
}

/** Nguồn texture của art rồng đã nạp (BattleView tải sẵn lên GPU lúc dựng trận); chưa có art thì rỗng. */
export function dragonSources() {
  const out = art ? [art.body.source, art.head.source] : [];
  for (const a of skinArt.values()) out.push(a.main.source);
  return out;
}

/** Cách vẽ đã chọn cho một con rồng: art hay bộ mảnh vẽ bằng code, cùng các hệ số đặt mảnh. */
interface Look {
  body: Texture; head: Texture; legFront: Texture; legBack: Texture; tail: Texture | null;
  headAnchor: [number, number]; headScale: number; mouthX: number; mouthY: number;
  legAnchor: [[number, number], [number, number]]; legAngle: [number, number]; legScale: number;
  tailAnchor: [number, number]; tailScale: number;
  /** Mép lưng của lưới thân = nửa bề dày thân nhân hệ số này (phần trên là vây). */
  top: number;
  /** Chiều dài thân (px) cho một lần lặp texture vảy. */
  period: number;
  /** Bề dày ở khớp cuối so với lớn nhất (art có chóp đuôi riêng nên không vuốt nhọn). */
  tailEnd: number;
  whiskers: boolean;
}

export class Dragon {
  readonly view = new Container();
  private o: DragonOpts;
  private hx: Float32Array; private hy: Float32Array; private hr: Float32Array;   // vòng lịch sử: vị trí, roll
  private hHead = 0; private hLen = 0;
  private jx: Float32Array; private jy: Float32Array; private jr: Float32Array;   // khớp thân
  private jw: Float32Array;
  private pos: Float32Array; private uv: Float32Array;
  private geo: MeshGeometry;
  private body: Mesh<MeshGeometry>;
  private glow: Ribbon;
  private head: Sprite;
  private tailSprite: Sprite | null = null;
  private look: Look;
  private legs: Array<{ s: Sprite; at: number; side: number; phase: number; k: 0 | 1 }> = [];
  private whiskers: Array<{ r: Ribbon; x: Float32Array; y: Float32Array; side: number }> = [];
  private fire: Particles;
  private t = 0;
  private dist = 0;               // quãng đường đầu đã bay, cho lượn sóng và texture
  private headX: number; private headY: number;
  private dirX = 1; private dirY = 0;
  private roll = 1;
  private fireAcc = 0;
  private breathT = 0;
  /** Chế độ bay: 'roam' tự lượn trong khung, 'path' bay theo điểm đích (chiêu thức gọi goTo). */
  private target: { x: number; y: number } | null = null;
  /** Đường bay kịch bản (chiêu thức): điểm Catmull-Rom, thời gian đã bay, tổng thời gian. */
  private path: Array<{ x: number; y: number }> | null = null;
  private pathT = 0;
  private pathDur = 1;
  /** Gia tốc dọc đường (mũ của thời gian, trên 1 là chậm đầu nhanh cuối), lao tiếp sau điểm cuối, hệ số lượn khi bay đường. */
  private pathEase = 1;
  private plunge = 0;
  private plungeT = 0;
  private pathWave = 0.4;
  /** Tan thân (0..1), FxStage tăng dần khi rồng đã lao vào mục tiêu. */
  dissolve = 0;
  /** Quãng đường đầu đã bay kể từ flyPath: khớp nằm xa hơn quãng này là phần thân chưa chui ra, không vẽ. */
  private pathDist = 1e9;
  /** Điểm đường đang dời dần (setPathPoint): chỉ số, gốc, đích, thời gian đã chạy, thời lượng. */
  private pathMoves: Array<{ i: number; x0: number; y0: number; x1: number; y1: number; t: number; d: number }> = [];
  /** Đã bay hết đường kịch bản. */
  done = false;
  /** Rồng năng lượng VFX v2: thân là dải lửa chảy, đầu và vuốt là art xám tô dải màu. Null là bản art cũ. */
  private v2: V2Fx | null = null;
  /** Ba lớp chứa của bản v2, V2Fx mặc định (rồng lửa của atlas v2) và V2Fx của từng skin (tạo lười). */
  private v2Slots: [Container, Container, Container] | null = null;
  private v2Base: V2Fx | null = null;
  private v2Skins = new Map<string, V2Fx>();
  /** Skin đang dùng ('' là mặc định) và dải màu ghi đè (null là chọn theo màu lửa như cũ). */
  private skin = '';
  private rampName: string | null = null;
  private v2Shed = 0;
  private v2M = mat(0);
  /** Điểm mẫu dọc thân của rồng liền khối (vị trí, roll), cấp một lần. */
  private sx = new Float32Array(81);
  private sy = new Float32Array(81);
  private sr = new Float32Array(81);

  constructor(opts: Partial<DragonOpts> = {}, budget: ParticleBudget | null = null) {
    this.o = { ...DEFAULT_DRAGON, ...opts };
    const L = this.look = makeLook(this.o.width);
    const n = this.o.segments;
    const histCap = Math.ceil((n * this.o.spacing) / STEP) + 8;
    this.hx = new Float32Array(histCap); this.hy = new Float32Array(histCap); this.hr = new Float32Array(histCap);
    this.jx = new Float32Array(n); this.jy = new Float32Array(n); this.jr = new Float32Array(n); this.jw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      // Cổ thon, thân đầy, đuôi vuốt nhọn.
      const neck = L.whiskers && f < 0.1 ? 0.72 + 0.28 * (f / 0.1) : 1;
      const tail = f > 0.45 ? Math.pow(1 - (f - 0.45) / 0.55, 1.25) * (1 - L.tailEnd) + L.tailEnd : 1;
      this.jw[i] = this.o.width * neck * tail;
    }
    this.pos = new Float32Array(n * 4);
    this.uv = new Float32Array(n * 4);
    const idx = new Uint32Array((n - 1) * 6);
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
    this.geo = new MeshGeometry({ positions: this.pos, uvs: this.uv, indices: idx });
    this.geo.batchMode = 'batch';
    this.body = new Mesh({ geometry: this.geo, texture: L.body });
    this.glow = new Ribbon(n, vfx('beam'));
    this.glow.mesh.tint = this.o.fire;
    this.head = new Sprite(L.head);
    this.head.anchor.set(L.headAnchor[0], L.headAnchor[1]);
    this.head.scale.set(L.headScale);
    for (const [at, side, phase] of [[0.2, -1, 0], [0.2, 1, Math.PI], [0.55, -1, Math.PI * 0.5], [0.55, 1, Math.PI * 1.5]] as const) {
      const k = side < 0 ? 1 : 0;
      const s = new Sprite(k ? L.legBack : L.legFront);
      s.anchor.set(L.legAnchor[k][0], L.legAnchor[k][1]);
      s.scale.set(L.legScale);
      this.legs.push({ s, at, side, phase, k });
    }
    if (L.whiskers) {
      for (const side of [-1, 1]) {
        const r = new Ribbon(14, vfx('trail'));
        r.mesh.tint = 0xffd27a;
        this.whiskers.push({ r, x: new Float32Array(14), y: new Float32Array(14), side });
      }
    }
    if (L.tail) {
      this.tailSprite = new Sprite(L.tail);
      this.tailSprite.anchor.set(L.tailAnchor[0], L.tailAnchor[1]);
    }
    this.fire = new Particles(320, 'add', budget);
    // Chân sau lưng, glow, chóp đuôi (dưới mép cắt của thân), thân, chân trước, đầu, râu, lửa.
    this.view.addChild(this.legs[0]!.s, this.legs[2]!.s, this.glow.mesh);
    if (this.tailSprite) this.view.addChild(this.tailSprite);
    this.view.addChild(this.body, this.legs[1]!.s, this.legs[3]!.s, this.head);
    for (const w of this.whiskers) this.view.addChild(w.r.mesh);
    this.view.addChild(this.fire.view);
    const vt = V2.on ? v2Tex() : null;
    if (vt) this.initV2(vt);
    const b = this.o.bounds;
    this.headX = b.x + b.w * 0.2; this.headY = b.y + b.h * 0.5;
    this.reset();
  }

  get options() { return this.o; }

  /** Đổi tham số nhẹ (tốc độ, lượn, lửa). Đổi số khớp hay bề ngang thì tạo rồng mới. */
  tune(p: Partial<DragonOpts>) {
    Object.assign(this.o, p);
    this.glow.mesh.tint = this.o.fire;
  }

  /** Bật bản năng lượng: ẩn các mảnh art cũ, thêm ba lớp vật liệu vào view. */
  private initV2(t: V2Tex) {
    // Gỡ hẳn mảnh art cũ (ẩn thôi không đủ: Ribbon.commit tự bật visible mỗi khung, dải glow cũ hiện thành thân trơn đuôi cụt).
    this.view.removeChildren();
    const ink = new Container(), ground = new Container(), glow = new Container();
    this.view.addChild(ink, ground, glow);
    this.v2Slots = [ink, ground, glow];
    this.v2 = this.v2Base = new V2Fx(t, ink, ground, glow, 220);
    this.v2.pre = v => this.drawV2(v);
  }

  /**
   * Đổi bộ art của rồng v2 (fx dragon, params.skin) và dải màu (params.ramp). name rỗng hoặc 'fire' là rồng lửa mặc định;
   * ramp null là chọn dải theo màu lửa như cũ. Skin chưa nạp thì dùng tạm hình mặc định, lần gọi sau thử lại. Bản art cũ
   * (không v2) bỏ qua skin.
   */
  setSkin(name: string | null, ramp: string | null = null) {
    this.rampName = ramp;
    const want = name && name !== 'fire' ? name : '';
    if (!this.v2Slots || !this.v2 || want === this.skin) return;
    let next = this.v2Base!;
    if (want) {
      let s = this.v2Skins.get(want);
      const t = s ? null : dragonSkinTex(want);
      if (!s && t) {
        const [ink, ground, glow] = this.v2Slots;
        s = new V2Fx(t, ink, ground, glow, 220);
        s.pre = v => this.drawV2(v);
        this.v2Skins.set(want, s);
      }
      if (s) next = s;
    }
    if (next !== this.v2) { this.v2.clear(); this.v2 = next; }
    this.skin = next === this.v2Base ? '' : want;
  }

  /** Dải màu theo màu lửa của rồng (hoặc dải ghi đè của setSkin). */
  private get v2Ramp() { return rampV(this.rampName ?? rampFor(this.o.fire)); }

  /**
   * Rồng năng lượng liền khối (gọi mỗi khung trong V2Fx.update): một mảnh art cả con nằm thẳng (atlas `dragonFull`, đầu
   * bên phải) dán lên lưới bám xương, chỉ tô dải màu, nên đầu, thân, vây, chân, đuôi cùng một nét. u của mảnh chạy từ đầu
   * (khớp 0) về đuôi (khớp cuối), trục thân nằm ở `axis` theo chiều cao mảnh, mép trên (lưng) về phía pháp tuyến lưng.
   * Phần đầu giữ cứng (thẳng theo hướng cổ) để mặt rồng không bị bẻ cong khi cuộn vòng; qua khỏi đầu thì bám xương.
   */
  private drawV2(v: V2Fx) {
    const n = this.o.segments, m = this.v2M, ramp = this.v2Ramp;
    const fr = v.tex.frames.dragonFull;
    if (!fr) return;
    const meta = v.tex.meta.dragonFull ?? {};
    const head = (meta.head ?? [0.73, 0.63]) as [number, number];
    const axis = head[1];
    const len = (n - 1) * this.o.spacing;
    // Bề cao mảnh theo tỉ lệ ảnh: cả con dài len thì dày len * h / w.
    // Dày hơn tỉ lệ ảnh 1,7 lần: art cả con rất dài và mảnh, giữ đúng tỉ lệ thì trên sân chỉ còn một sợi lửa.
    const H = len * fr.h / fr.w * 1.7;
    const up = H * axis, down = H * (1 - axis);
    const headLen = len * (1 - head[0]);
    // Hướng cổ: từ khớp ở cuối phần đầu về khớp 0.
    const kh = Math.min(n - 1, Math.max(1, Math.round(headLen / this.o.spacing)));
    let hdx = this.jx[0]! - this.jx[kh]!, hdy = this.jy[0]! - this.jy[kh]!;
    const hl = Math.hypot(hdx, hdy) || 1; hdx /= hl; hdy /= hl;
    const N = 80;
    const sx = this.sx, sy = this.sy, sr = this.sr;
    // Bước 1: điểm mẫu trên xương (đều theo quãng đường), phần đầu giữ cứng theo hướng cổ.
    for (let q = 0; q <= N; q++) {
      const s = (q / N) * len;
      const fi = s / this.o.spacing, i = Math.min(n - 2, Math.floor(fi)), t = fi - i;
      let px = this.jx[i]! + (this.jx[i + 1]! - this.jx[i]!) * t, py = this.jy[i]! + (this.jy[i + 1]! - this.jy[i]!) * t;
      if (s < headLen * 1.3) {
        const w = s < headLen ? 1 : 1 - (s - headLen) / (headLen * 0.3);
        const rx = this.jx[0]! - hdx * s, ry = this.jy[0]! - hdy * s;
        px = rx + (px - rx) * (1 - w); py = ry + (py - ry) * (1 - w);
      }
      sx[q] = px; sy[q] = py;
      sr[q] = s < headLen ? this.jr[0]! : this.jr[i]! + (this.jr[i + 1]! - this.jr[i]!) * t;
    }
    // Bước 2: tiếp tuyến lấy từ chính các điểm mẫu, cách hai điểm mỗi bên (mượt, không gãy ở ranh giới khớp; gãy là
    // các ô lưới cạnh nhau bắt chéo thành vạch sáng ngang thân).
    v.glow.stripBegin(fr);
    let arc = 0;
    for (let q = 0; q <= N; q++) {
      const a0 = Math.max(0, q - 2), a1 = Math.min(N, q + 2);
      let tx = sx[a0]! - sx[a1]!, ty = sy[a0]! - sy[a1]!;
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      if (q > 0) arc += Math.hypot(sx[q]! - sx[q - 1]!, sy[q]! - sy[q - 1]!);
      // Lật lưng liền mạch (qua 0 thì thân hẹp lại như thấy cạnh), không đổi dấu đột ngột.
      const rs = Math.max(-1, Math.min(1, sr[q]! * 2.5));
      const nx = ty * rs, ny = -tx * rs;
      const sd = (q / N) * len, k = q / N;
      const out = Math.max(0, Math.min(1, (this.pathDist - sd) / 50));
      // Rồng nước: dải nước đỉnh gần trắng, chồng lớp dễ cháy trắng nên cường độ thấp hơn rồng lửa.
      m.ramp = ramp; m.inten = (this.skin === 'water' ? 0.95 : 1.45) - 0.3 * k; m.alpha = out;
      m.ero = Math.min(1, this.dissolve * (0.6 + 0.4 * k) + Math.max(0, k - 0.8) * 0.4); m.soft = 0.3; m.streak = 0.5;
      // Nhiễu tần số thấp: chỉ làm sáng tối chảy chậm dọc thân, giữ nguyên nét mặt, vảy lửa, móng của art.
      m.ny = this.t * 0.1; m.nsy = 0.2;
      // Chỗ uốn gắt: mép phía tâm cong không được vượt quá bán kính cong, nếu không lưới gập lại thành nét quạt.
      let ua = up, ub = down;
      if (q > 0 && q < N) {
        const b0 = Math.max(0, q - 3), b1 = Math.min(N, q + 3);
        const ax0 = sx[q]! - sx[b0]!, ay0 = sy[q]! - sy[b0]!, ax1 = sx[b1]! - sx[q]!, ay1 = sy[b1]! - sy[q]!;
        const cr = ax0 * ay1 - ay0 * ax1, ds = Math.hypot(ax0, ay0) + Math.hypot(ax1, ay1);
        const dth = Math.atan2(cr, ax0 * ax1 + ay0 * ay1);
        if (Math.abs(dth) > 1e-3) {
          const R = ds / Math.abs(dth) * 0.85;
          // Tâm cong nằm phía (-ay1, ax1) khi dth dương (hệ toạ độ màn hình).
          const cx = dth > 0 ? -ty : ty, cy = dth > 0 ? tx : -tx;
          // Hướng tiếp tuyến đang chạy từ đuôi về đầu (tx, ty), còn ax là từ đầu về đuôi: đổi dấu cho khớp.
          const side = -(nx * cx + ny * cy);
          if (side > 0) ua = Math.min(ua, R); else if (side < 0) ub = Math.min(ub, R);
        }
      }
      v.glow.stripPointUV(sx[q]! + nx * ua, sy[q]! + ny * ua, sx[q]! - nx * ub, sy[q]! - ny * ub, 1 - k, arc / (this.o.width * 9) - this.t * 0.6, m);
    }
    v.glow.stripEnd();
  }

  /** Lửa rời thân và lửa phun của bản năng lượng (sinh phần tử, gọi trong updateParts). */
  private shedV2(dt: number, px: number, py: number, ang: number, fy: number) {
    const v = this.v2!, n = this.o.segments, ramp = this.v2Ramp;
    this.v2Shed += dt * 26;
    while (this.v2Shed >= 1) {
      this.v2Shed -= 1;
      const i = 1 + Math.floor(Math.random() * (n - 2));
      const k = i / (n - 1);
      if (i * this.o.spacing > this.pathDist) continue;
      if (this.skin === 'water') {
        // Rồng nước: giọt nước rơi khỏi thân (có trọng lực), thỉnh thoảng một vệt bọt cong trôi lại sau.
        const sz = this.o.width * (1.3 - k * 0.6);
        if (Math.random() < 0.7) {
          v.spawn(this.jx[i]! + (Math.random() - 0.5) * 10, this.jy[i]!, { frame: 'dot', ramp, size: sz * (0.22 + Math.random() * 0.14), dur: 0.35 + Math.random() * 0.15, inten: 1.15 - k * 0.3, inten2: 0.6, from: 1, to: 0.6, fadeIn: 0.05, fadeAt: 0.5, soft: 0.3, vx: (Math.random() - 0.5) * 80, vy: -60 - Math.random() * 80, ay: 900, ns: 0.5 });
        } else {
          v.spawn(this.jx[i]!, this.jy[i]!, { frame: 'wispThin', ramp, size: sz * 0.9, dur: 0.26 + Math.random() * 0.1, inten: 0.95 - k * 0.3, inten2: 0.45, from: 0.6, to: 1.1, fadeIn: 0.08, fadeAt: 0.25, soft: 0.35, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 6, vy: -20, nvx: -1.5, streak: 0.5 });
        }
        continue;
      }
      // Lưỡi lửa nhỏ bốc thẳng lên từ thân, tắt nhanh (xoay ngẫu nhiên thì trông như lá vụn bay).
      v.spawn(this.jx[i]!, this.jy[i]!, { frame: 'lick', ramp, size: this.o.width * (1.3 - k * 0.6), dur: 0.22 + Math.random() * 0.12, inten: 1.0 - k * 0.3, inten2: 0.5, from: 0.6, to: 1.1, anchorY: 1, fadeIn: 0.1, fadeAt: 0.2, soft: 0.35, vy: -50 - Math.random() * 50, rot: (Math.random() - 0.5) * 0.4, nvy: 1.8, ns: 0.6, streak: 0.3 });
    }
    if (this.breathT > 0) {
      const L = this.look, hs = L.headScale;
      const cs = Math.cos(ang), sn = Math.sin(ang);
      // Miệng theo điểm neo của art v2 (bề ngang đầu 4,6 lần bề dày thân).
      // Miệng ở mũi rồng: khớp 0 là chóp mõm của mảnh liền khối, miệng lùi một chút và thấp hơn trục.
      const fr = v.tex.frames.dragonFull, mouth = (v.tex.meta.dragonFull?.mouth ?? [0.97, 0.68]) as [number, number];
      const H = (this.o.segments - 1) * this.o.spacing * (fr ? fr.h / fr.w : 0.16) * 1.7;
      const ox = -(1 - mouth[0]) * (this.o.segments - 1) * this.o.spacing, oy = (mouth[1] - 0.63) * H * (fy < 0 ? -1 : 1);
      const mx = px + cs * ox - sn * oy, my = py + sn * ox + cs * oy;
      const fa = this.aim ? Math.atan2(this.aim.y - my, this.aim.x - mx) : ang;
      void hs;
      for (let j = 0; j < (Math.random() < 0.6 ? 2 : 1); j++) {
        const sp = 520 + Math.random() * 220, a = fa + (Math.random() - 0.5) * 0.3;
        const e = v.spawn(mx, my, { frame: j ? 'wispThin' : 'wisp', ramp, size: 70, dur: 0.42 + Math.random() * 0.15, inten: 0.95, inten2: 0.55, from: 0.5, to: 2.6, grow: 0.9, fadeIn: 0.03, fadeAt: 0.35, soft: 0.35, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 2.4, nvx: -2.5, streak: 0.7 });
        if (e) { e.rotVel = true; e.rotTan = 0.5; }
      }
    }
  }

  /** Bay tới một điểm (chiêu thức dùng); null là thả cho tự lượn. */
  goTo(p: { x: number; y: number } | null) { this.target = p; }

  /** Phun lửa từ miệng trong sec giây, nhắm vào điểm aim nếu có (không có thì phun theo hướng đầu). */
  breathe(sec: number, aim: { x: number; y: number } | null = null) { this.breathT = sec; this.aim = aim; }
  private aim: { x: number; y: number } | null = null;

  /**
   * Bay theo đường cho trước trong dur giây (thời gian sim): đầu chạy dọc spline Catmull-Rom qua các điểm, thân trồi ra
   * từ điểm đầu tiên như chui ra từ cổng lửa. Xong thì done = true.
   */
  flyPath(pts: Array<{ x: number; y: number }>, dur: number, opts: { ease?: number; plunge?: number; wave?: number } = {}) {
    this.path = pts; this.pathT = 0; this.pathDur = Math.max(0.1, dur); this.done = false;
    this.pathEase = opts.ease ?? 1; this.plunge = opts.plunge ?? 0; this.plungeT = 0; this.pathWave = opts.wave ?? 0.4; this.dissolve = 0; this.pathDist = 0;
    this.target = null;
    this.pathMoves.length = 0;
    const a = pts[0]!, b = pts[1] ?? a;
    this.headX = a.x; this.headY = a.y;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    this.dirX = (b.x - a.x) / l; this.dirY = (b.y - a.y) / l;
    this.reset(true);
  }

  /**
   * Dời điểm i của đường flyPath đang bay tới p, nội suy mượt trong blend giây (thời gian sim) thay vì gán thẳng, để đầu
   * rồng không bẻ hướng gấp khi đích đổi giữa đường. Không đang bay theo đường hoặc i ngoài mảng thì bỏ qua.
   */
  setPathPoint(i: number, p: { x: number; y: number }, blend = 0.1) {
    const q = this.path?.[i];
    if (!q) return;
    const k = this.pathMoves.findIndex(m => m.i === i);
    if (k >= 0) this.pathMoves.splice(k, 1);
    if (blend <= 0) { q.x = p.x; q.y = p.y; return; }
    this.pathMoves.push({ i, x0: q.x, y0: q.y, x1: p.x, y1: p.y, t: 0, d: blend });
  }

  /** Rải lịch sử thành đường thẳng phía sau đầu để vừa xuất hiện đã có đủ thân (collapse: dồn cả thân vào một điểm). */
  reset(collapse = false) {
    for (let i = 0; i < this.hx.length; i++) {
      this.hx[i] = collapse ? this.headX : this.headX - i * STEP; this.hy[i] = this.headY; this.hr[i] = this.dirX >= 0 ? 1 : -1;
    }
    this.hHead = 0; this.hLen = this.hx.length;
    if (!collapse) { this.dirX = 1; this.dirY = 0; }
    this.roll = this.dirX >= 0 ? 1 : -1;
    this.layout();
  }

  destroy() { this.fire.clear(); this.v2Base?.clear(); for (const s of this.v2Skins.values()) s.clear(); this.view.destroy({ children: true }); }

  update(dt: number) {
    if (dt <= 0) return;
    this.t += dt;
    let sp: number;
    if (this.path) {
      for (let k = this.pathMoves.length - 1; k >= 0; k--) {
        const m = this.pathMoves[k]!, q = this.path[m.i];
        m.t += dt;
        const u = Math.min(1, m.t / m.d), e = u * u * (3 - 2 * u);
        if (q) { q.x = m.x0 + (m.x1 - m.x0) * e; q.y = m.y0 + (m.y1 - m.y0) * e; }
        if (u >= 1 || !q) this.pathMoves.splice(k, 1);
      }
      // Kịch bản: vị trí lấy thẳng từ spline, hướng theo đạo hàm; lượn sóng nhỏ hơn để không lệch khỏi đích.
      this.pathT += dt;
      const u0 = Math.min(1, this.pathT / this.pathDur);
      if (u0 < 1 || this.plunge <= 0) {
        const u = Math.pow(u0, this.pathEase);
        const nx = splineAt(this.path, u, 0), ny = splineAt(this.path, u, 1);
        sp = Math.hypot(nx - this.headX, ny - this.headY);
        if (sp > 0.01) { this.dirX = (nx - this.headX) / sp; this.dirY = (ny - this.headY) / sp; }
        this.headX = nx; this.headY = ny;
        if (u0 >= 1) this.done = true;
      } else {
        // Lao tiếp theo hướng cuối vào mục tiêu (thân chui vào điểm chạm).
        this.plungeT += dt;
        sp = 1100 * dt;
        this.headX += this.dirX * sp; this.headY += this.dirY * sp;
        if (this.plungeT >= this.plunge) this.done = true;
      }
    } else {
      this.steer(dt);
      sp = this.o.speed * dt;
      this.headX += this.dirX * sp; this.headY += this.dirY * sp;
    }
    this.dist += sp;
    this.pathDist += sp;
    // Lật dần theo chiều bay ngang (bay sang trái thì lưng vẫn ở trên).
    // Có vùng trễ: bay gần thẳng đứng (dirX quanh 0, lượn sóng làm nó đổi dấu liên tục) thì giữ chiều lưng cũ, nếu không
    // lưng lật qua lật lại dọc thân, lưới thân xoắn thành vạch sáng ngang.
    const want = this.dirX > 0.35 ? 1 : this.dirX < -0.35 ? -1 : (this.roll >= 0 ? 1 : -1);
    this.roll += Math.max(-dt * 3.2, Math.min(dt * 3.2, want - this.roll));
    // Đầu thật = đường bay + lượn sóng ngang theo pháp tuyến.
    // Bay đường: lượn tắt dần ở cuối để đầu trúng đúng đích.
    const pk = this.path ? this.pathWave * (1 - Math.pow(Math.min(1, this.pathT / this.pathDur), 3)) : 1;
    const w = Math.sin(this.dist / this.o.speed * this.o.waveHz * Math.PI * 2) * this.o.wave * pk;
    const px = this.headX - this.dirY * w, py = this.headY + this.dirX * w;
    // Ghi lịch sử mỗi STEP px.
    let lx = this.hx[this.hHead]!, ly = this.hy[this.hHead]!;
    let d = Math.hypot(px - lx, py - ly);
    while (d >= STEP) {
      const k = STEP / d;
      lx += (px - lx) * k; ly += (py - ly) * k;
      this.hHead = (this.hHead - 1 + this.hx.length) % this.hx.length;
      this.hx[this.hHead] = lx; this.hy[this.hHead] = ly; this.hr[this.hHead] = this.roll;
      d = Math.hypot(px - lx, py - ly);
    }
    this.layout(px, py);
    this.updateParts(dt, px, py);
  }

  /** Lái đầu: tự lượn thì nhắm một điểm chạy theo quỹ đạo Lissajous trong khung; có đích thì nhắm đích. */
  private steer(dt: number) {
    const b = this.o.bounds;
    const tx = this.target ? this.target.x : b.x + b.w * (0.5 + 0.46 * Math.sin(this.t * 0.53));
    const ty = this.target ? this.target.y : b.y + b.h * (0.5 + 0.44 * Math.sin(this.t * 0.37 + 1.3));
    let ax = tx - this.headX, ay = ty - this.headY;
    const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
    // Quay đầu có giới hạn tốc độ góc để đường bay cong mềm.
    const cur = Math.atan2(this.dirY, this.dirX), want = Math.atan2(ay, ax);
    let da = want - cur;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const turn = 2.2 * dt;
    const a = cur + Math.max(-turn, Math.min(turn, da));
    this.dirX = Math.cos(a); this.dirY = Math.sin(a);
  }

  /** Đặt khớp theo lịch sử rồi dựng lưới thân. */
  private layout(px = this.hx[this.hHead]!, py = this.hy[this.hHead]!) {
    const n = this.o.segments, cap = this.hx.length;
    for (let i = 0; i < n; i++) {
      // Quãng đường i * spacing tính từ đầu thật, đổi ra chỉ số lịch sử (có phần lẻ để nội suy).
      const f = (i * this.o.spacing) / STEP;
      const k = Math.min(cap - 2, Math.floor(f)), u = f - k;
      const a = (this.hHead + k) % cap, b = (this.hHead + k + 1) % cap;
      if (i === 0) { this.jx[0] = px; this.jy[0] = py; this.jr[0] = this.hr[this.hHead]!; continue; }
      this.jx[i] = this.hx[a]! + (this.hx[b]! - this.hx[a]!) * u;
      this.jy[i] = this.hy[a]! + (this.hy[b]! - this.hy[a]!) * u;
      this.jr[i] = this.hr[a]! + (this.hr[b]! - this.hr[a]!) * u;
    }
    const p = this.pos, q = this.uv;
    let arc = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let tx = this.jx[i0]! - this.jx[i1]!, ty = this.jy[i0]! - this.jy[i1]!;
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      // Pháp tuyến "lưng" khi bay sang phải là phía trên màn hình; roll lật nó, chỗ đang lật hẹp lại (thấy cạnh thân).
      const r = this.jr[i]!;
      const rs = (r >= 0 ? 1 : -1) * (0.28 + 0.72 * Math.abs(r));
      const nx = ty * rs, ny = -tx * rs;
      const hw = this.jw[i]! * 0.5;
      // Mép lưng xa hơn mép bụng vì texture có vây lưng ở trên (hệ số theo tỉ lệ vây đo từ art).
      const k4 = i * 4, top = this.look.top;
      p[k4] = this.jx[i]! + nx * hw * top; p[k4 + 1] = this.jy[i]! + ny * hw * top;
      p[k4 + 2] = this.jx[i]! - nx * hw; p[k4 + 3] = this.jy[i]! - ny * hw;
      if (i > 0) arc += Math.hypot(this.jx[i]! - this.jx[i - 1]!, this.jy[i]! - this.jy[i - 1]!);
      const uu = arc / this.look.period;
      q[k4] = uu; q[k4 + 1] = 0; q[k4 + 2] = uu; q[k4 + 3] = 1;
      // Glow: rộng gấp rưỡi thân, đều hai bên.
      this.glow.set(i, this.jx[i]! + ty * hw * 1.9, this.jy[i]! - tx * hw * 1.9, this.jx[i]! - ty * hw * 1.9, this.jy[i]! + tx * hw * 1.9, 0.5);
    }
    this.geo.getBuffer('aPosition').update();
    this.geo.getBuffer('aUV').update();
    this.glow.commit(n);
  }

  private updateParts(dt: number, px: number, py: number) {
    const n = this.o.segments;
    if (this.v2) {
      const ang = Math.atan2(this.jy[0]! - this.jy[2]!, this.jx[0]! - this.jx[2]!);
      const r0 = this.jr[0]!;
      this.shedV2(dt, px, py, ang, r0 >= 0 ? 1 : -1);
      if (this.breathT > 0) this.breathT -= dt;
      this.v2.update(dt);
      return;
    }
    // Đầu: hướng theo đoạn cổ, lật dọc theo roll.
    const ang = Math.atan2(this.jy[0]! - this.jy[2]!, this.jx[0]! - this.jx[2]!);
    const r0 = this.jr[0]!;
    const L = this.look, hs = L.headScale;
    const fy = (r0 >= 0 ? 1 : -1) * (0.45 + 0.55 * Math.abs(r0));
    this.head.position.set(px, py);
    this.head.rotation = ang;
    this.head.scale.set(hs, hs * fy);
    // Chân: gắn ở bụng, quạt theo nhịp bay.
    for (const L of this.legs) {
      const i = Math.round(L.at * (n - 1));
      const r = this.jr[i]!;
      const tx = this.jx[i - 1]! - this.jx[i + 1]!, ty = this.jy[i - 1]! - this.jy[i + 1]!;
      const a = Math.atan2(ty, tx);
      const rs = r >= 0 ? 1 : -1;
      const nx = Math.sin(a) * rs, ny = -Math.cos(a) * rs;     // pháp tuyến lưng
      const hw = this.jw[i]! * 0.42;
      const g = this.look;
      L.s.position.set(this.jx[i]! - nx * hw + Math.cos(a) * L.side * 6, this.jy[i]! - ny * hw + Math.sin(a) * L.side * 6);
      const swing = Math.sin(this.t * 7 + L.phase) * 0.55;
      // Hướng hông tới móng: chĩa xuống phía bụng, ngả về đuôi, quạt theo nhịp; trừ góc sẵn có của mảnh art.
      const sy = rs * (0.5 + 0.5 * Math.abs(r));
      L.s.rotation = a + rs * (0.9 + swing) - g.legAngle[L.k] * (sy >= 0 ? 1 : -1);
      L.s.scale.set(g.legScale, g.legScale * sy);
    }
    if (this.tailSprite) {
      // Chóp đuôi nối mép cắt ở khớp cuối, chĩa tiếp ra sau (art vẽ chĩa sang trái).
      const a = Math.atan2(this.jy[n - 1]! - this.jy[n - 3]!, this.jx[n - 1]! - this.jx[n - 3]!);
      const r = this.jr[n - 1]!;
      const ts = L.tailScale * (this.jw[n - 1]! / this.o.width);
      this.tailSprite.position.set(this.jx[n - 1]!, this.jy[n - 1]!);
      this.tailSprite.rotation = a - Math.PI;
      // Bay sang phải thì đuôi chĩa sang trái đúng như art; bay sang trái thì xoay 180 độ nên lật dọc theo roll.
      this.tailSprite.scale.set(ts, ts * (r >= 0 ? 1 : -1) * (0.45 + 0.55 * Math.abs(r)));
    }
    // Râu: gốc ở mõm, mỗi đốt kéo theo đốt trước (có trễ) nên phất phơ khi rồng lượn.
    const cs = Math.cos(ang), sn = Math.sin(ang), flip = r0 >= 0 ? 1 : -1;
    for (const W of this.whiskers) {
      // Gốc râu ở mép mõm: (136, 4 + 5 * bên) so với gốc cổ, theo hệ đầu (đã lật theo roll).
      const lat = (4 + 5 * W.side) * flip;
      const bx = px + (cs * 136 - sn * lat) * hs;
      const by = py + (sn * 136 + cs * lat) * hs;
      W.x[0] = bx; W.y[0] = by;
      const seg = 9 * hs;
      for (let j = 1; j < W.x.length; j++) {
        // Trôi ra sau và hơi võng xuống, rồi ép khoảng cách đốt.
        let dx = W.x[j]! - W.x[j - 1]! - cs * 1.4, dy = W.y[j]! - W.y[j - 1]! - sn * 1.4 + 0.5 + Math.sin(this.t * 5 + j * 0.6 + W.side) * 0.9;
        const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        W.x[j] = W.x[j - 1]! + dx * seg; W.y[j] = W.y[j - 1]! + dy * seg;
      }
      const m = W.x.length;
      for (let j = 0; j < m; j++) {
        const j0 = Math.max(0, j - 1), j1 = Math.min(m - 1, j + 1);
        let tx = W.x[j1]! - W.x[j0]!, ty = W.y[j1]! - W.y[j0]!;
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const w = 3.2 * hs * (1 - j / m * 0.7);
        W.r.set(j, W.x[j]! - ty * w, W.y[j]! + tx * w, W.x[j]! + ty * w, W.y[j]! - tx * w, j / (m - 1) * 0.85, 0.15, 0.85);
      }
      W.r.commit(m);
    }
    // Lửa: phụt từ lưng ngẫu nhiên dọc thân, đuôi luôn có ngọn lửa.
    this.fireAcc += dt * this.o.fireRate;
    while (this.fireAcc >= 1) {
      this.fireAcc -= 1;
      const i = 2 + Math.floor(Math.random() * (n - 3));
      const tx = this.jx[i - 1]! - this.jx[i + 1]!, ty = this.jy[i - 1]! - this.jy[i + 1]!;
      const a = Math.atan2(ty, tx), rs = this.jr[i]! >= 0 ? 1 : -1;
      const nx = Math.sin(a) * rs, ny = -Math.cos(a) * rs;
      const hw = this.jw[i]! * 0.55;
      this.fire.burst(this.jx[i]! + nx * hw, this.jy[i]! + ny * hw, { count: 1, frame: 'fire', color: 0xfff1a8, color2: this.o.fire, speed: [30, 90], life: [0.35, 0.65], angle: Math.atan2(ny, nx), spread: 0.8, gravity: -260, size: 0.42 * this.o.width / 54, size2: 0.2, fadeIn: 0.15 });
    }
    const tx = this.jx[n - 1]!, ty = this.jy[n - 1]!;
    if (Math.random() < dt * 40) this.fire.burst(tx, ty, { count: 1, frame: 'fire', color: 0xfff1a8, color2: this.o.fire, speed: [40, 120], life: [0.3, 0.5], gravity: -200, size: 0.5 * this.o.width / 54, size2: 0.2 });
    if (this.breathT > 0) {
      this.breathT -= dt;
      const ox = L.mouthX * hs, oy = L.mouthY * hs * fy;
      const mx = px + cs * ox - sn * oy, my = py + sn * ox + cs * oy;
      const fa = this.aim ? Math.atan2(this.aim.y - my, this.aim.x - mx) : ang;
      this.fire.burst(mx, my, { count: 3, frame: 'fire', color: 0xffffff, color2: this.o.fire, speed: [380, 640], life: [0.3, 0.55], angle: fa, spread: 0.35, gravity: -120, drag: 1.2, size: 0.7 * hs, size2: 1.4 });
    }
    this.fire.update(dt);
  }
}

/** Catmull-Rom qua mọi điểm, u từ 0 tới 1 trên cả đường; axis 0 là x, 1 là y. */
function splineAt(pts: Array<{ x: number; y: number }>, u: number, axis: 0 | 1) {
  const n = pts.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f), t = f - i;
  const g = (k: number) => { const p = pts[Math.max(0, Math.min(n, k))]!; return axis === 0 ? p.x : p.y; };
  const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Chọn cách vẽ: art nếu đã nạp, không thì bộ mảnh vẽ bằng code. width là bề dày thân lớn nhất (px). */
function makeLook(width: number): Look {
  if (art) {
    const m = art.meta, hp = m.parts.head, tp = m.parts.tail;
    const ff = m.finFrac;
    // Cổ của đầu art dày đúng bằng thân; khúc cổ nằm sẵn trong mảnh đầu.
    const headScale = width / (hp.neck * art.head.height);
    const tailEnd = 0.55;
    return {
      body: art.body, head: art.head, legFront: art.legFront, legBack: art.legBack, tail: art.tail,
      headAnchor: hp.anchor, headScale,
      mouthX: (hp.mouth[0] - hp.anchor[0]) * art.head.width, mouthY: (hp.mouth[1] - hp.anchor[1]) * art.head.height,
      legAnchor: [m.parts.legFront.anchor, m.parts.legBack.anchor], legAngle: [m.parts.legFront.angle, m.parts.legBack.angle],
      legScale: (width * 1.35) / art.legFront.height,
      tailAnchor: tp ? tp.anchor : [1, 0.5], tailScale: tp && art.tail ? width / (tp.base * art.tail.height) : 1,
      top: 1 + (2 * ff) / (1 - ff),
      period: (m.bodyAspect * width) / (1 - ff),
      tailEnd, whiskers: false
    };
  }
  if (!parts) parts = buildParts();
  const hs = width / 70;
  return {
    body: parts.body, head: parts.head, legFront: parts.legFront, legBack: parts.legBack, tail: null,
    headAnchor: [72 / 238, 84 / 166], headScale: hs, mouthX: 140, mouthY: 0,
    legAnchor: [[12 / 76, 14 / 64], [12 / 76, 14 / 64]], legAngle: [0, 0], legScale: width / 62,
    tailAnchor: [1, 0.5], tailScale: 1, top: 1.25, period: 150, tailEnd: 0.12, whiskers: true
  };
}

// Texture vẽ bằng code (dự phòng khi chưa có art)

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}

const INK = '#0b1110';

function buildParts(): Parts {
  // Thân: dải lặp theo chiều dài (address mode repeat), v = 0 là mép lưng (vây), v = 1 là mép bụng.
  const B = canvas(256, 128), g = B.g;
  const top = 34, belly = 92, bot = 124;
  for (let x = -64; x < 256 + 64; x += 64) {
    // Vây lưng nghiêng về phía đuôi (u tăng dần về đuôi).
    g.beginPath(); g.moveTo(x + 4, top + 4); g.quadraticCurveTo(x + 22, 18, x + 44, 3); g.quadraticCurveTo(x + 40, 22, x + 54, top + 4); g.closePath();
    g.fillStyle = '#ffb83a'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke();
    g.beginPath(); g.moveTo(x + 14, top + 2); g.quadraticCurveTo(x + 26, 22, x + 40, 10); g.lineWidth = 2; g.strokeStyle = '#ffe6a0'; g.stroke();
  }
  const lg = g.createLinearGradient(0, top, 0, belly);
  lg.addColorStop(0, '#a3241c'); lg.addColorStop(0.35, '#e8452c'); lg.addColorStop(1, '#c8341f');
  g.fillStyle = lg; g.fillRect(0, top, 256, belly - top);
  // Vảy: hàng cung so le, nét sẫm và vệt sáng.
  for (let row = 0; row < 3; row++) {
    const y = top + 10 + row * 16;
    for (let x = (row % 2) * 16 - 32; x < 256 + 32; x += 32) {
      g.beginPath(); g.arc(x, y, 15, 0.15 * Math.PI, 0.85 * Math.PI); g.lineWidth = 3; g.strokeStyle = '#7d1712'; g.stroke();
      g.beginPath(); g.arc(x, y - 2, 10, 0.25 * Math.PI, 0.6 * Math.PI); g.lineWidth = 2; g.strokeStyle = '#ff8a4a'; g.stroke();
    }
  }
  // Bụng: các tấm ngang màu kem.
  const bg2 = g.createLinearGradient(0, belly, 0, bot);
  bg2.addColorStop(0, '#ffe2a8'); bg2.addColorStop(1, '#e8b56a');
  g.fillStyle = bg2; g.fillRect(0, belly, 256, bot - belly);
  g.lineWidth = 3; g.strokeStyle = '#b07a3a';
  for (let x = 0; x < 256; x += 16) { g.beginPath(); g.moveTo(x, belly + 3); g.quadraticCurveTo(x + 5, (belly + bot) / 2, x, bot - 2); g.stroke(); }
  // Viền đen dày trên dưới, vạch phân lưng bụng.
  g.fillStyle = INK; g.fillRect(0, top - 2, 256, 6); g.fillRect(0, bot - 3, 256, 7); g.fillRect(0, belly - 2, 256, 3);
  g.fillStyle = 'rgba(255,200,140,0.5)'; g.fillRect(0, top + 5, 256, 3);
  const bodySrc = new CanvasSource({ resource: B.c, addressMode: 'repeat' });
  const body = new Texture({ source: bodySrc });

  // Các mảnh: đầu (236x160, nhìn sang phải, gốc cổ ở (36, 92)), chân trước, chân sau.
  const P = canvas(400, 170), h = P.g;
  h.lineJoin = 'round'; h.lineCap = 'round';
  const fillStroke = (fill: string, w = 4) => { h.fillStyle = fill; h.fill(); h.lineWidth = w; h.strokeStyle = INK; h.stroke(); };
  h.save(); h.translate(2, 4);
  // Bờm lửa sau gáy.
  h.beginPath(); h.moveTo(78, 40); h.lineTo(30, 18); h.lineTo(50, 46); h.lineTo(8, 50); h.lineTo(44, 70); h.lineTo(4, 92); h.lineTo(46, 98);
  h.lineTo(14, 128); h.lineTo(62, 116); h.lineTo(70, 138); h.lineTo(92, 112); h.closePath(); fillStroke('#ffb83a');
  h.beginPath(); h.moveTo(70, 50); h.lineTo(40, 58); h.lineTo(64, 72); h.lineTo(34, 92); h.lineTo(70, 96); h.lineTo(46, 116); h.lineTo(86, 106); h.closePath(); h.fillStyle = '#ffe07a'; h.fill();
  // Sừng sau (sẫm) và sừng trước (vàng) có nhánh.
  h.beginPath(); h.moveTo(96, 40); h.quadraticCurveTo(70, 12, 40, 2); h.quadraticCurveTo(66, 22, 84, 46); h.closePath(); fillStroke('#c9922a', 3.5);
  h.beginPath(); h.moveTo(112, 36); h.quadraticCurveTo(92, 6, 58, -2); h.quadraticCurveTo(86, 16, 98, 42); h.closePath(); fillStroke('#ffd24a', 3.5);
  h.beginPath(); h.moveTo(84, 14); h.quadraticCurveTo(84, 0, 92, -4); h.quadraticCurveTo(90, 8, 92, 18); h.closePath(); fillStroke('#ffd24a', 3);
  // Hàm dưới (mở), lòng miệng, răng.
  h.beginPath(); h.moveTo(70, 104); h.lineTo(150, 96); h.lineTo(214, 108); h.lineTo(206, 124); h.lineTo(140, 128); h.lineTo(76, 126); h.closePath(); fillStroke('#e8452c');
  h.beginPath(); h.moveTo(142, 98); h.lineTo(212, 109); h.lineTo(206, 120); h.lineTo(146, 116); h.closePath(); h.fillStyle = '#ffe2a8'; h.fill();
  h.beginPath(); h.moveTo(136, 86); h.lineTo(220, 82); h.lineTo(214, 104); h.lineTo(140, 98); h.closePath(); h.fillStyle = '#4a0d1a'; h.fill();
  h.fillStyle = '#fff4dc'; h.strokeStyle = INK; h.lineWidth = 1.5;
  for (const x of [160, 178, 196]) { h.beginPath(); h.moveTo(x, 84); h.lineTo(x + 7, 84); h.lineTo(x + 3, 95); h.closePath(); h.fill(); h.stroke(); }
  for (const x of [166, 186]) { h.beginPath(); h.moveTo(x, 104); h.lineTo(x + 7, 105); h.lineTo(x + 4, 95); h.closePath(); h.fill(); h.stroke(); }
  // Sọ và hàm trên.
  h.beginPath(); h.moveTo(64, 56); h.quadraticCurveTo(96, 30, 138, 34); h.quadraticCurveTo(168, 36, 186, 50); h.lineTo(222, 58);
  h.quadraticCurveTo(236, 64, 230, 78); h.lineTo(222, 84); h.lineTo(140, 88); h.quadraticCurveTo(110, 96, 74, 104); h.quadraticCurveTo(54, 84, 64, 56); h.closePath();
  const hg = h.createLinearGradient(0, 30, 0, 100); hg.addColorStop(0, '#ff7a3a'); hg.addColorStop(0.5, '#e8452c'); hg.addColorStop(1, '#b8301e');
  fillStroke(hg as unknown as string);
  // Mảng sáng cel trên mõm, nếp mũi, vảy má.
  h.beginPath(); h.moveTo(120, 40); h.quadraticCurveTo(170, 40, 214, 60); h.lineTo(196, 62); h.quadraticCurveTo(160, 50, 118, 48); h.closePath(); h.fillStyle = '#ffa060'; h.fill();
  h.beginPath(); h.arc(214, 66, 6, Math.PI * 0.9, Math.PI * 2.2); h.lineWidth = 3; h.strokeStyle = INK; h.stroke();
  for (const [x, y] of [[92, 76], [106, 86], [120, 78]] as const) { h.beginPath(); h.arc(x, y, 7, 0.1 * Math.PI, 0.9 * Math.PI); h.lineWidth = 2.5; h.strokeStyle = '#7d1712'; h.stroke(); }
  // Mắt sáng, đồng tử dọc, lông mày cau.
  h.beginPath(); h.ellipse(148, 58, 13, 8, -0.15, 0, Math.PI * 2); fillStroke('#fff6b0', 3);
  h.beginPath(); h.ellipse(151, 58, 2.6, 6.5, -0.15, 0, Math.PI * 2); h.fillStyle = INK; h.fill();
  h.beginPath(); h.moveTo(128, 46); h.quadraticCurveTo(150, 36, 172, 50); h.lineTo(166, 54); h.quadraticCurveTo(148, 44, 132, 52); h.closePath(); fillStroke('#7d1712', 3);
  // Gốc râu.
  h.beginPath(); h.arc(206, 84, 5, 0, Math.PI * 2); fillStroke('#ffd24a', 2.5);
  h.restore();

  // Chân (76x64): đùi và vuốt ba móng. Chân sau màu sẫm hơn để thấy chiều sâu.
  const leg = (ox: number, dark: boolean) => {
    h.save(); h.translate(ox, 0);
    h.beginPath(); h.moveTo(4, 6); h.quadraticCurveTo(24, 2, 40, 30); h.lineTo(50, 40); h.lineTo(36, 48); h.quadraticCurveTo(18, 30, 6, 24); h.closePath();
    fillStroke(dark ? '#9a2a1c' : '#e8452c', 3.5);
    for (const [x, y] of [[50, 40], [44, 50], [36, 52]] as const) {
      h.beginPath(); h.moveTo(x - 4, y - 4); h.quadraticCurveTo(x + 10, y + 2, x + 14, y + 12); h.quadraticCurveTo(x + 4, y + 6, x - 4, y + 4); h.closePath();
      fillStroke(dark ? '#b88a2a' : '#ffd24a', 2.5);
    }
    h.restore();
  };
  leg(244, false);
  leg(322, true);
  const ps = Texture.from(P.c).source;
  return {
    body,
    head: new Texture({ source: ps, frame: new Rectangle(0, 0, 238, 166) }),
    legFront: new Texture({ source: ps, frame: new Rectangle(240, 0, 78, 66) }),
    legBack: new Texture({ source: ps, frame: new Rectangle(318, 0, 78, 66) })
  };
}
