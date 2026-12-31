// Cảnh màn Nhà ba lớp trên một canvas Pixi.
// Lớp: mặt đất (tấm tranh nối dọc) > bóng mực dưới chân > công trình (ảnh rời theo ô đất, mảnh động, người gác, giàn tre,
// mái tuyết) > sương phong ấn; trên đó quầng đèn đêm và bụi, hạt hiệu ứng không đi qua lọc màu; trên cùng là hạt mùa
// (createAmbientPixi của ux-ambient, theo khung nhìn). Lọc màu theo mùa và giờ là một ColorMatrixFilter trên lớp mặt đất và
// công trình (sceneMatrix của @nxt/data, chuyển dần 3 giây), gỡ hẳn khi là ma trận đơn vị.
// Canvas chỉ to bằng khung nhìn (không phủ cả bản đồ dài), đứng yên trong lớp dính của HomeMap; mỗi khung đọc scrollTop của
// khung cuộn, dời thế giới và gọi onScroll để HomeMap dời lớp DOM (biển tên, vùng chạm) cùng một khung, nên chữ và tranh không
// lệch nhau khi cuộn. Công trình và tấm đất ngoài khung nhìn bị ẩn (cull) và không cập nhật mảnh động.
// Trạng thái công trình: chưa mở (sương, giàn tre, ảnh xỉn, mảnh động tắt), vừa mở (unlock: giàn tre đổ, sương tan, nảy
// 92% lên 100% kèm bụi), có việc chờ (hạt sáng theo đợt quanh nóc; bong bóng icon là DOM), chạm (press: phóng 104%, sáng lên
// 0,12 giây). Tắt chuyển động (chất lượng Thấp, Giảm chuyển động, prefers-reduced-motion) thì mảnh động, người gác, hạt đứng yên
// và chỉ vẽ lại khi cuộn hay đổi trạng thái.
import { Application, Assets, ColorMatrixFilter, Container, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import { IDENTITY_MATRIX } from '@nxt/data';
import { createAmbientPixi } from '../../../ambient/AmbientPixi';
import type { AmbientPixi } from '../../../ambient/AmbientPixi';
import { setPixiGrade, tweenMatrix } from '../../../ambient/grade';
import { motionOff, watchMotion } from '../../../ambient/motion';
import { currentScene, watchScene } from '../../../ambient/scene';
import type { BuildingId } from '../buildings';
import { buildingBox } from './mapData';
import type { BuildingArt, HomeMap3 } from './mapData';
import { makePart, makeSparkle } from './parts';
import type { Frame, Part, PartEnv } from './parts';
import { softTex, shadowTex } from './tex';
import { assetUrl } from '../../../assets/url';

export interface SceneEntry { id: BuildingId; open: boolean; dot?: boolean }

export interface Layout {
  /** Khung nhìn (px CSS). */
  viewW: number;
  viewH: number;
  /** Bản đồ (px CSS): bề rộng, chiều cao, lề trái, khoảng trời phía trên trong khung cuộn. */
  mapW: number;
  mapH: number;
  left: number;
  padTop: number;
}

export interface HomeSceneOpts {
  map: HomeMap3;
  /** Phần tử chứa canvas (lớp dính cỡ khung nhìn). */
  host: HTMLElement;
  layout: Layout;
  scrollTop: () => number;
  /** Mỗi khi vị trí cuộn đổi (trong cùng khung vẽ). */
  onScroll: (top: number) => void;
  entries: SceneEntry[];
}

interface Anim { t: number; dur: number; step: (k: number, t: number) => void; done?: () => void }

interface BNode {
  id: BuildingId;
  def: BuildingArt;
  root: Container;
  sprite: Sprite | null;
  flash: Sprite | null;
  shadow: Sprite;
  parts: Part[];
  glows: Part[];
  /** Quầng đèn của công trình (lớp riêng không qua lọc màu); ẩn khi khóa hoặc ngoài khung nhìn. */
  glowHolder: Container;
  scaffold: Sprite | null;
  mists: Sprite[];
  mistPh: number;
  snow: Sprite | null;
  snowLoading: boolean;
  guard: GuardNode | null;
  sparkle: Part | null;
  frame: Frame;
  /** Mép trên, mép dưới theo px thế giới để cull. */
  top: number;
  bottom: number;
  open: boolean;
  dot: boolean;
  visible: boolean;
}

interface GuardNode { puppet: import('../../../battle/puppet/Puppet').Puppet; wait: number }

const NIGHT_GLOW = { day: 0, dusk: 0.6, night: 1 } as const;
const GUARD_ANIMS = ['bow', 'fan', 'pose', 'point'] as const;
const CULL_MARGIN = 120;
const LOCK_TINT = 0xc2cbc7;
const MIST_ALPHA = 0.92;
/** destroy(true) của Pixi 8 xả cả bộ đệm batch dùng chung (GlobalResourceRegistry) làm hỏng renderer khác đang sống (trận, con rối). */
const KEEP_GLOBALS = { removeView: true };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const easeOutBack = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
const smooth = (k: number) => k * k * (3 - 2 * k);

async function load(src: string | undefined): Promise<Texture | null> {
  if (!src) return null;
  try { return await Assets.load<Texture>(assetUrl(src)); } catch { return null; }
}

export class HomeScene {
  private app!: Application;
  private world = new Container();
  private graded = new Container();
  private groundLayer = new Container();
  private shadowLayer = new Container();
  private buildingLayer = new Container();
  private mistLayer = new Container();
  private glowLayer = new Container();
  private fxLayer = new Container();
  private tiles: { s: Sprite; top: number; bottom: number }[] = [];
  private groundParts: Part[] = [];
  private nodes = new Map<BuildingId, BNode>();
  private anims: Anim[] = [];
  private grade = new ColorMatrixFilter();
  private gradeCur: number[] = [...IDENTITY_MATRIX];
  private cancelGrade: () => void = () => {};
  private amb: AmbientPixi | null = null;
  private env: PartEnv = { night: 0 };
  private nightTarget = 0;
  private still = motionOff();
  private winter = false;
  private dirty = true;
  private lastTop = Number.NaN;
  private raf = 0;
  private last = 0;
  private time = 0;
  private dead = false;
  private gen = 0;
  private frames: number[] = [];
  private unsub: (() => void)[] = [];
  private entries = new Map<BuildingId, SceneEntry>();
  private layoutNow: Layout;

  private constructor(private opts: HomeSceneOpts) {
    this.layoutNow = opts.layout;
    for (const e of opts.entries) this.entries.set(e.id, e);
  }

  static async create(opts: HomeSceneOpts): Promise<HomeScene> {
    const s = new HomeScene(opts);
    await s.init();
    return s;
  }

  private async init() {
    const { viewW, viewH } = this.layoutNow;
    this.app = new Application();
    await this.app.init({
      backgroundAlpha: 0,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      autoStart: false,
      preference: 'webgl',
      powerPreference: 'low-power',
      width: Math.max(1, viewW),
      height: Math.max(1, viewH)
    });
    this.app.ticker.stop();
    if (this.dead) { this.app.destroy(KEEP_GLOBALS, { children: true }); return; }
    const canvas = this.app.canvas;
    canvas.className = 'home-scene-canvas';
    this.opts.host.appendChild(canvas);

    this.buildingLayer.sortableChildren = true;
    this.graded.addChild(this.groundLayer, this.shadowLayer, this.buildingLayer, this.mistLayer);
    this.world.addChild(this.graded, this.glowLayer, this.fxLayer);
    this.app.stage.addChild(this.world);

    // Mùa và giờ: lọc màu, độ sáng đèn, mái tuyết, hạt.
    const sc = currentScene();
    this.applyScene(sc.matrix, sc.tod, sc.season, 0);
    this.env.night = this.nightTarget;
    this.amb = createAmbientPixi(this.app.renderer, { particles: sc.particles });
    this.amb.resize(viewW, viewH);
    this.app.stage.addChild(this.amb.view);
    // Mất context WebGL (iOS ra nền lâu, GPU reset): Pixi tự nạp lại ảnh, còn texture hạt nướng bằng generateTexture về rỗng.
    // Context về thì dựng lại bộ hạt và vẽ lại một khung.
    const onRestored = () => {
      if (this.dead) return;
      const old = this.amb;
      const amb = createAmbientPixi(this.app.renderer, { particles: currentScene().particles });
      amb.resize(this.layoutNow.viewW, this.layoutNow.viewH);
      if (old) {
        this.app.stage.addChildAt(amb.view, this.app.stage.getChildIndex(old.view));
        this.app.stage.removeChild(old.view);
        old.destroy();
      } else this.app.stage.addChild(amb.view);
      this.amb = amb;
      this.dirty = true;
    };
    canvas.addEventListener('webglcontextrestored', onRestored);
    this.unsub.push(() => canvas.removeEventListener('webglcontextrestored', onRestored));
    this.unsub.push(
      watchScene(s => { this.applyScene(s.matrix, s.tod, s.season, this.still ? 0 : 3000); this.amb?.set(s.particles); }),
      watchMotion(off => {
        this.still = off;
        this.amb?.set(currentScene().particles);
        this.dirty = true;
      })
    );

    await this.build();
    if (this.dead) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private applyScene(matrix: number[], tod: keyof typeof NIGHT_GLOW, season: string, ms: number) {
    this.cancelGrade();
    this.cancelGrade = tweenMatrix(this.gradeCur, matrix, ms, m => {
      this.gradeCur = m;
      const id = m.every((v, i) => Math.abs(v - IDENTITY_MATRIX[i]!) < 1e-4);
      if (id) this.graded.filters = null;
      else { setPixiGrade(this.grade, m); this.graded.filters = [this.grade]; }
      this.dirty = true;
    });
    this.nightTarget = NIGHT_GLOW[tod];
    if (ms === 0) this.env.night = this.nightTarget;
    this.winter = season === 'winter';
    for (const n of this.nodes.values()) this.applySnow(n);
    this.dirty = true;
  }

  /**
   * Mùa đông: bản mái tuyết (cùng khung ảnh) thay hẳn ảnh công trình, không chồng lên để mép lệch không lộ. Ảnh tuyết chỉ tải
   * khi vào đông lần đầu (16 ảnh khoảng 1,2 MB), mùa khác không tốn.
   */
  private applySnow(n: BNode) {
    if (!n.snow) {
      if (!this.winter || !n.def.snow || n.snowLoading) return;
      n.snowLoading = true;
      const gen = this.gen;
      void load(n.def.snow).then(t => {
        if (!t || gen !== this.gen || this.dead || !n.sprite) return;
        const snow = new Sprite(t);
        snow.anchor.copyFrom(n.sprite.anchor);
        snow.setSize(n.sprite.width, n.sprite.height);
        snow.tint = n.sprite.tint;
        n.root.addChildAt(snow, n.root.getChildIndex(n.sprite) + 1);
        n.snow = snow;
        this.applySnow(n);
        this.dirty = true;
      });
      return;
    }
    n.snow.visible = this.winter;
    if (n.sprite) n.sprite.visible = !this.winter;
  }

  /** Dựng lại toàn cảnh theo layout hiện tại (lần đầu và khi đổi bề rộng bản đồ). */
  private async build() {
    const gen = ++this.gen;
    const { map } = this.opts;
    const { mapW, mapH } = this.layoutNow;
    this.clearWorld();
    this.world.x = this.layoutNow.left;

    // Mặt đất: tấm nối dọc cùng bề rộng, chiều cao theo tỉ lệ ảnh.
    const texs = await Promise.all(map.tiles.map(load));
    if (gen !== this.gen || this.dead) return;
    let y = 0;
    for (const t of texs) {
      if (!t) continue;
      const s = new Sprite(t);
      const h = (t.height * mapW) / t.width;
      s.position.set(0, y);
      s.setSize(mapW, h);
      this.groundLayer.addChild(s);
      this.tiles.push({ s, top: y, bottom: y + h });
      y += h;
    }
    // Mảnh trên mặt đất: khung là vùng w x h (phần trăm bản đồ) nên at đổi sang px rồi chia theo khung.
    for (const g of map.ground ?? []) {
      const fw = (g.w * mapW) / 100, fh = ((g.h ?? g.w) * mapH) / 100;
      const p = await makePart({ ...g, at: [(g.at[0] * mapW) / 100 / fw, (g.at[1] * mapH) / 100 / fh], w: 1, h: fh / fw }, { w: fw, h: fh, ax: 0, ay: 0 });
      if (!p) continue;
      (g.kind === 'glow' ? this.glowLayer : this.groundLayer).addChild(p.view);
      this.groundParts.push(p);
    }
    this.dirty = true;

    // Công trình: tải ảnh song song, dựng theo thứ tự có ảnh.
    const scaffoldTex = await load(map.scaffold);
    const mistTexs = (await Promise.all((map.mist?.images ?? (map.mist?.image ? [map.mist.image] : [])).map(load))).filter((t): t is Texture => !!t);
    const ids = Object.keys(map.buildings) as BuildingId[];
    await Promise.all(ids.map(async (id, i) => {
      const node = await this.buildNode(id, scaffoldTex, mistTexs, i);
      if (!node || gen !== this.gen || this.dead) return;
      this.nodes.set(id, node);
      this.applyState(node, this.entries.get(id));
      this.applySnow(node);
      this.lastTop = Number.NaN;
    }));
    if (gen !== this.gen || this.dead) return;
    this.lastTop = Number.NaN;
    void this.loadGuards(gen);
  }

  private async buildNode(id: BuildingId, scaffoldTex: Texture | null, mistTexs: Texture[], index: number): Promise<BNode | null> {
    const { map } = this.opts;
    const { mapW, mapH } = this.layoutNow;
    const def = map.buildings[id]!;
    const box = buildingBox(map, id);
    if (!box) return null;
    // Công trình không có ảnh (rương treo máy là DOM) không có gì để vẽ.
    const tex = await load(def.art);
    if (!tex) return null;
    const w = (box.w * mapW) / 100;
    const h = (w * tex.height) / tex.width;
    const frame: Frame = { w, h, ax: box.anchor[0], ay: box.anchor[1] };
    const footX = ((box.x + box.w * box.anchor[0]) * mapW) / 100;
    const footY = ((box.y * mapH) / 100) + h * box.anchor[1];

    const root = new Container();
    root.position.set(footX, footY);
    root.zIndex = footY;
    const shadow = new Sprite(shadowTex());
    shadow.anchor.set(0.5);
    shadow.setSize(w * 0.95, w * 0.22);
    shadow.position.set(footX + w * 0.04, footY - w * 0.02);
    this.shadowLayer.addChild(shadow);

    const sprite = new Sprite(tex);
    sprite.anchor.set(box.anchor[0], box.anchor[1]);
    sprite.setSize(w, h);
    const flash = new Sprite(tex);
    flash.anchor.set(box.anchor[0], box.anchor[1]);
    flash.setSize(w, h);
    flash.blendMode = 'add';
    flash.alpha = 0;
    flash.visible = false;
    const parts: Part[] = [], glows: Part[] = [];
    for (const pd of def.parts ?? []) {
      const p = await makePart(pd, frame);
      if (p) (pd.kind === 'glow' ? glows : parts).push(p);
    }
    for (const p of parts.filter(p => p.behind)) root.addChild(p.view);
    root.addChild(sprite);
    for (const p of parts.filter(p => !p.behind)) root.addChild(p.view);
    root.addChild(flash);
    this.buildingLayer.addChild(root);
    const glowHolder = new Container();
    glowHolder.position.set(footX, footY);
    for (const g of glows) glowHolder.addChild(g.view);
    this.glowLayer.addChild(glowHolder);

    let scaffold: Sprite | null = null;
    if (scaffoldTex) {
      scaffold = new Sprite(scaffoldTex);
      scaffold.anchor.set(0.5, 0.96);
      const sw = w * 0.92;
      scaffold.setSize(sw, (sw * scaffoldTex.height) / scaffoldTex.width);
      scaffold.position.set((0.5 - box.anchor[0]) * w, 0);
      root.addChild(scaffold);
    }

    // Sương phong ấn: chồng các đám lệch lên xuống quanh tâm hộp ảnh, bề rộng max(mist.w, w x fit).
    const mists: Sprite[] = [];
    const m = map.mist;
    if (mistTexs.length) {
      const mw = (Math.max(m?.w ?? 0, box.w * (m?.fit ?? 1.3)) * mapW) / 100;
      const stack = Math.max(1, m?.stack ?? 1);
      // Tâm hơi thấp hơn giữa ảnh: sương ôm thân và bệ, nóc và giàn tre còn ló ra cho biết là công trình đang dựng.
      const cx = footX + (0.5 - box.anchor[0]) * w, cy = footY - h * box.anchor[1] + h * 0.62;
      for (let k = 0; k < stack; k++) {
        const t = mistTexs[(index + k) % mistTexs.length]!;
        const s = new Sprite(t);
        s.anchor.set(0.5);
        s.setSize(mw, (mw * t.height) / t.width);
        const dy = stack > 1 ? ((k / (stack - 1)) * 2 - 1) * 0.17 * s.height : 0;
        s.position.set(cx, cy + dy);
        (s as Sprite & { home?: [number, number, number] }).home = [cx, cy + dy, s.scale.x];
        this.mistLayer.addChild(s);
        mists.push(s);
      }
    }

    const top = footY - h * box.anchor[1] - h * 0.3;
    const bottom = footY + h * (1 - box.anchor[1]) + 10;
    return {
      id, def, root, sprite, flash, shadow, parts, glows, glowHolder, scaffold, mists, mistPh: rnd(0, Math.PI * 2), snow: null, snowLoading: false, guard: null,
      sparkle: null, frame, top: Math.min(top, ...mists.map(s => s.y - s.height / 2)), bottom: Math.max(bottom, ...mists.map(s => s.y + s.height / 2)),
      open: true, dot: false, visible: true
    };
  }

  /**
   * Người gác: chỉ cần rig (ensureRigs nạp atlas ảnh, dùng được ở mọi renderer), không dựng app trận. Tướng chưa có art thì bỏ,
   * hỏi hasArt trước createPuppet vì hình nộm chỉ có sau khi app trận khởi tạo (loadRigs nướng bằng renderer trận).
   */
  private async loadGuards(gen: number) {
    const want = [...this.nodes.values()].filter(n => n.def.guard);
    if (!want.length) return;
    const { createPuppet, ensureRigs, hasArt } = await import('../../../battle/puppet/rigs');
    await ensureRigs(want.map(n => n.def.guard!.hero));
    if (gen !== this.gen || this.dead) return;
    for (const n of want) {
      const g = n.def.guard!;
      if (!hasArt(g.hero)) continue;
      const { puppet } = createPuppet(g.hero);
      const h = n.frame.w * (g.size ?? 0.42);
      const s = h / puppet.rigHeight;
      puppet.scale.set((g.face ?? 1) * s, s);
      puppet.position.set((g.at[0] - n.frame.ax) * n.frame.w, (g.at[1] - n.frame.ay) * n.frame.h);
      puppet.randomizePhase();
      puppet.setBase('idle');
      puppet.play('idle');
      puppet.update(0);
      n.root.addChild(puppet);
      if (n.flash) n.root.addChild(n.flash);
      n.guard = { puppet, wait: rnd(4, 12) };
      puppet.visible = n.open;
    }
    this.dirty = true;
  }

  private applyState(n: BNode, e: SceneEntry | undefined) {
    const open = e?.open ?? true;
    const dot = !!e?.dot && open;
    n.open = open;
    if (n.sprite) n.sprite.tint = open ? 0xffffff : LOCK_TINT;
    if (n.snow) n.snow.tint = open ? 0xffffff : LOCK_TINT;
    for (const p of n.parts) p.view.visible = open;
    n.glowHolder.visible = open && n.visible;
    if (n.scaffold) { n.scaffold.visible = !open; n.scaffold.alpha = 1; n.scaffold.rotation = 0; }
    for (const s of n.mists) { s.visible = !open; s.alpha = MIST_ALPHA; }
    if (n.guard) n.guard.puppet.visible = open;
    if (dot !== n.dot) {
      n.dot = dot;
      if (n.sparkle) { n.sparkle.destroy(); n.sparkle = null; }
      if (dot) {
        const top = n.def.bubble ?? [0.5, 0.08];
        n.sparkle = makeSparkle((top[0] - n.frame.ax) * n.frame.w, (top[1] - n.frame.ay) * n.frame.h + n.frame.h * 0.1, n.frame.w * 0.6);
        n.root.addChild(n.sparkle.view);
      }
    }
    this.dirty = true;
  }

  /** Cập nhật trạng thái mở, chấm đỏ. Công trình đang diễn mở khóa giữ nguyên tới khi diễn xong. */
  setEntries(list: SceneEntry[]) {
    for (const e of list) {
      const old = this.entries.get(e.id);
      this.entries.set(e.id, e);
      const n = this.nodes.get(e.id);
      if (!n || (old && old.open === e.open && !!old.dot === !!e.dot)) continue;
      if (this.busy.has(e.id)) continue;
      this.applyState(n, e);
    }
  }

  private busy = new Set<BuildingId>();

  private play(a: Anim) { this.anims.push(a); this.dirty = true; }

  /** Chạm công trình: phóng 104% và sáng lên 0,12 giây rồi về. */
  press(id: BuildingId) {
    const n = this.nodes.get(id);
    if (!n?.sprite || this.still) return;
    const base = n.root.scale.x;
    if (n.flash) n.flash.visible = true;
    this.play({
      t: 0, dur: 0.3,
      step: k => {
        const up = k < 0.4 ? smooth(k / 0.4) : 1 - smooth((k - 0.4) / 0.6);
        n.root.scale.set(base * (1 + 0.04 * up));
        if (n.flash) n.flash.alpha = 0.32 * up;
      },
      done: () => { n.root.scale.set(base); if (n.flash) { n.flash.alpha = 0; n.flash.visible = false; } }
    });
  }

  /** Mở khóa: giàn tre đổ, sương tan, công trình nảy 92% lên 100%, bụi tỏa ở chân, đèn bật. ms là thời gian sương tan. */
  unlock(id: BuildingId, ms = 1500) {
    const n = this.nodes.get(id);
    if (!n) return;
    const done = () => { this.busy.delete(id); this.applyState(n, { ...(this.entries.get(id) ?? { id }), open: true }); };
    if (this.still) { done(); return; }
    this.busy.add(id);
    n.open = false;
    for (const p of n.parts) p.view.visible = false;
    if (n.guard) n.guard.puppet.visible = false;
    n.glowHolder.visible = false;
    const sc = n.scaffold;
    if (sc) sc.visible = true;
    for (const s of n.mists) s.visible = true;
    const clear = ms / 1000;
    this.play({
      t: 0, dur: clear,
      step: k => {
        const e = smooth(k);
        for (const s of n.mists) {
          const home = (s as Sprite & { home?: [number, number, number] }).home!;
          s.alpha = MIST_ALPHA * (1 - e);
          s.scale.set(home[2] * (1 + 0.45 * e));
          s.position.set(home[0], home[1] - s.height * 0.12 * e);
        }
        if (sc) {
          const f = Math.min(1, k / 0.45);
          sc.rotation = 0.28 * f * f;
          sc.y = n.frame.h * 0.1 * f * f;
          sc.alpha = 1 - smooth(f);
        }
      },
      done: () => { for (const s of n.mists) s.visible = false; if (sc) sc.visible = false; }
    });
    const base = n.root.scale.x;
    const t0 = clear * 0.3;
    this.play({
      t: -t0, dur: 0.55,
      step: k => {
        if (k <= 0) return;
        const tint = k < 0.2 ? LOCK_TINT : 0xffffff;
        if (n.sprite) n.sprite.tint = tint;
        if (n.snow) n.snow.tint = tint;
        n.root.scale.set(base * (0.92 + 0.08 * easeOutBack(k)));
      },
      done: () => { n.root.scale.set(base); done(); }
    });
    this.dust(n, t0);
  }

  /** Bụi tỏa ở chân công trình: các đốm mềm màu đất nở ra hai bên rồi mờ. */
  private dust(n: BNode, delay: number) {
    const puffs: { s: Sprite; vx: number; vy: number }[] = [];
    const size = n.frame.w * 0.22;
    for (let i = 0; i < 9; i++) {
      const s = new Sprite(softTex());
      s.anchor.set(0.5);
      s.tint = 0xd9d6c6;
      s.alpha = 0;
      s.position.set(n.root.x, n.root.y);
      this.fxLayer.addChild(s);
      const a = (i / 9) * Math.PI + rnd(-0.2, 0.2);
      puffs.push({ s, vx: -Math.cos(a) * n.frame.w * 0.55, vy: -Math.sin(a) * n.frame.w * 0.12 });
    }
    this.play({
      t: -delay, dur: 0.9,
      step: k => {
        if (k <= 0) return;
        const e = 1 - (1 - k) * (1 - k);
        for (const p of puffs) {
          p.s.position.set(n.root.x + p.vx * e, n.root.y + p.vy * e);
          p.s.scale.set((size / 64) * (0.5 + e));
          p.s.alpha = 0.7 * (1 - k);
        }
      },
      done: () => { for (const p of puffs) p.s.destroy(); }
    });
  }

  /** Đổi cỡ khung nhìn hoặc bản đồ. Bề rộng bản đồ đổi thì dựng lại cảnh. */
  resize(l: Layout) {
    const old = this.layoutNow;
    this.layoutNow = l;
    if (!this.app?.renderer) return;
    if (old.viewW !== l.viewW || old.viewH !== l.viewH) {
      this.app.renderer.resize(Math.max(1, l.viewW), Math.max(1, l.viewH));
      this.amb?.resize(l.viewW, l.viewH);
    }
    this.lastTop = Number.NaN;
    if (Math.abs(old.mapW - l.mapW) > 0.5 || Math.abs(old.mapH - l.mapH) > 0.5) void this.build();
    else this.world.x = l.left;
    this.dirty = true;
  }

  private frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const t0 = performance.now();
    const top = this.opts.scrollTop();
    if (top !== this.lastTop) {
      this.lastTop = top;
      this.world.y = this.layoutNow.padTop - top;
      this.opts.onScroll(top);
      this.cull(top);
      this.dirty = true;
    }
    if (this.anims.length) {
      for (let i = this.anims.length - 1; i >= 0; i--) {
        const a = this.anims[i]!;
        a.t += dt;
        a.step(Math.min(1, Math.max(0, a.t / a.dur)), a.t);
        if (a.t >= a.dur) { this.anims.splice(i, 1); a.done?.(); }
      }
      this.dirty = true;
    }
    if (Math.abs(this.env.night - this.nightTarget) > 0.001) {
      this.env.night += Math.sign(this.nightTarget - this.env.night) * Math.min(Math.abs(this.nightTarget - this.env.night), dt / 3);
      this.dirty = true;
    }
    if (!this.still) {
      this.time += dt;
      const t = this.time;
      for (const p of this.groundParts) if (p.view.visible) p.update(dt, t, this.env);
      for (const n of this.nodes.values()) {
        if (!n.visible) continue;
        if (n.open) {
          for (const p of n.parts) p.update(dt, t, this.env);
          if (n.sparkle) n.sparkle.update(dt, t, this.env);
          if (n.guard) this.guardStep(n.guard, dt);
        } else if (!this.busy.has(n.id)) {
          // Sương phong ấn trôi qua lại rất chậm, các đám lệch pha.
          n.mists.forEach((s, k) => {
            const home = (s as Sprite & { home?: [number, number, number] }).home!;
            const ph = t / 9 * Math.PI * 2 + n.mistPh + k * 2.1;
            s.x = home[0] + Math.sin(ph) * s.width * 0.03;
            s.scale.set(home[2] * (1 + 0.02 * (1 + Math.sin(ph * 0.7))));
          });
        }
        for (const g of n.glows) g.update(dt, t, this.env);
      }
      this.amb?.update(dt);
      this.dirty = true;
    } else {
      for (const n of this.nodes.values()) for (const g of n.glows) g.update(0, this.time, this.env);
    }
    if (this.dirty) {
      this.dirty = false;
      this.app.render();
      this.frames.push(performance.now() - t0);
      if (this.frames.length > 600) this.frames.splice(0, 300);
    }
  };

  private guardStep(g: GuardNode, dt: number) {
    g.puppet.update(dt);
    if ((g.wait -= dt) <= 0) {
      g.wait = rnd(8, 15);
      g.puppet.play(GUARD_ANIMS[Math.floor(Math.random() * GUARD_ANIMS.length)]!);
    }
  }

  private cull(top: number) {
    const { viewH, padTop } = this.layoutNow;
    const y0 = top - padTop - CULL_MARGIN, y1 = top - padTop + viewH + CULL_MARGIN;
    for (const t of this.tiles) t.s.visible = t.bottom > y0 && t.top < y1;
    for (const n of this.nodes.values()) {
      const v = n.bottom > y0 && n.top < y1;
      n.visible = v;
      n.root.visible = v;
      n.shadow.visible = v;
      for (const s of n.mists) s.renderable = v;
      n.glowHolder.visible = v && n.open;
    }
    for (const p of this.groundParts) {
      const y = p.view.y;
      p.view.visible = y > y0 - 200 && y < y1 + 200;
    }
  }

  /** Thời gian mỗi khung vẽ (ms, cập nhật và gửi lệnh vẽ, không gồm GPU) để đo. */
  stats() {
    const s = [...this.frames].sort((a, b) => a - b);
    if (!s.length) return { avg: 0, p95: 0, frames: 0 };
    return { avg: s.reduce((a, b) => a + b, 0) / s.length, p95: s[Math.floor(s.length * 0.95)]!, frames: s.length };
  }

  private clearWorld() {
    for (const p of this.groundParts) p.destroy();
    this.groundParts = [];
    for (const n of this.nodes.values()) {
      for (const p of [...n.parts, ...n.glows]) p.destroy();
      n.sparkle?.destroy();
      n.guard?.puppet.destroy({ children: true });
    }
    this.nodes.clear();
    this.tiles = [];
    this.anims = [];
    this.busy.clear();
    for (const l of [this.groundLayer, this.shadowLayer, this.buildingLayer, this.mistLayer, this.glowLayer, this.fxLayer]) {
      for (const c of l.removeChildren()) c.destroy({ children: true });
    }
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.cancelGrade();
    this.unsub.forEach(f => f());
    if (!this.app?.renderer) return;
    this.clearWorld();
    this.amb?.destroy();
    // Pixi 8.22 xả texture khi nhóm này còn trỏ vào nên báo lỗi BindGroup, gỡ nhóm trước thì hết.
    this.grade.groups[0]?.destroy();
    this.app.destroy(KEEP_GLOBALS, { children: true });
  }
}
