// Nạp rig của các tướng đã có art (public/rigs/manifest.json) và dựng hình nộm cho tướng chưa có art.
// Hình nộm: các mảnh trắng viền đen, tô màu bằng tint theo tướng; mọi hình nộm dùng chung một bộ texture.
// Lúc nạp, mỗi atlas được đọc điểm ảnh một lần để (1) dò mũi vũ khí cho vệt sáng, (2) dựng bản bóng trắng nửa độ phân
// giải cho chớp trúng đòn. Không cần sửa rig.json hay công cụ rig.
// Trang phục: rig của skin nằm ở public/rigs/<skinId>/ cùng tên xương với rig gốc, nạp và cache theo id rig như một
// tướng riêng (ensureRigs nhận cả id skin). createPuppet(heroId, artId) dùng rig của artId (skinArtId), chưa có thì rig gốc
// của tướng, không có nữa mới là hình nộm. Mũi vũ khí, bóng trắng đọc theo atlas của chính rig đang dùng.
// glowParts dựng mảnh mờ cho hào quang lần đầu một con rối cần sáng (HeroGlow), cache theo id rig.
// Trả rig: mỗi con rối giữ một tham chiếu tới rig của nó (createPuppet tăng, puppet.destroy giảm; con rối bị bỏ
// mà không destroy thì FinalizationRegistry giảm khi trình dọn rác thu). Rig không còn con rối nào vào hàng chờ; ensureRigs xong
// mà hàng chờ quá KEEP_IDLE_RIGS thì trả rig cũ nhất: Assets.unload atlas, hủy bóng trắng và mảnh mờ. Rig còn con rối sống, rig
// vừa xin trong RECENT_MS (nơi gọi ensureRigs rồi mới dựng con rối) không bao giờ bị trả. Trang thử giữ hết như cũ.
import { Assets, BlurFilter, CanvasSource, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Renderer, Spritesheet } from 'pixi.js';
import { Puppet } from './Puppet';
import { idleOf } from './anims';
import type { PuppetExtras } from './Puppet';
import type { RigDef } from './types';
import { rigIdOf } from './rigAlias';
import { assetUrl } from '../../assets/url';
import { isGamePage } from '../../assets/battleArt';
import { RefLru } from '../../assets/refLru';

/** sil: bóng trắng đặc của từng mảnh để làm mảnh mờ (rig art: bóng chớp trắng flashFrame; hình nộm: bản vẽ lại toàn trắng). */
interface LoadedRig {
  id: string; rig: RigDef; frame: (name: string) => Texture; hasArt: boolean; extras: PuppetExtras; sil?: (name: string) => Texture;
  /** Url atlas đã Assets.load (để trả), và hàm hủy bóng trắng. Hình nộm không có. */
  url?: string; dispose?: () => void;
}

const loaded = new Map<string, LoadedRig>();
/** Rig của từng con rối (createPuppet ghi), để glowParts biết làm mảnh mờ theo atlas nào. */
const puppetRig = new WeakMap<Puppet, LoadedRig>();
/** Renderer của app trận (loadRigs ghi), để dựng mảnh mờ lười. */
let rendererRef: Renderer | null = null;
const pending = new Map<string, Promise<void>>();
let mannequin: LoadedRig | null = null;
let available: Promise<Set<string>> | null = null;
/** Tướng đã biết là không có art (không trong manifest, hoặc rig hỏng): dùng hình nộm, không thử nạp lại. */
const settledNoArt = new Set<string>();

/**
 * Số rig art không còn con rối nào dùng được giữ lại (LRU). Mỗi atlas 512x1024 khoảng 2 MB GPU, cộng bóng trắng nửa độ phân
 * giải và mảnh mờ: 24 rig rảnh là đủ cho đội hình hai bên, màn Tướng, Triệu hồi lướt qua lại mà không nạp lại liên tục.
 */
export const KEEP_IDLE_RIGS = 24;
/** Rig vừa xin qua ensureRigs trong khoảng này (mili giây) không bị trả: nơi gọi thường chờ nạp xong rồi mới dựng con rối. */
const RECENT_MS = 15000;
const book = new RefLru();
const asked = new Map<string, number>();
const finalizer = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry<string>(id => book.release(id));

/** Danh sách tướng có rig (public/rigs/manifest.json), đọc một lần. */
function manifest(): Promise<Set<string>> {
  available ??= fetch(assetUrl('/rigs/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((ids: unknown) => new Set(Array.isArray(ids) ? (ids as string[]) : []))
    .catch(() => new Set<string>()); // không có manifest thì dùng hình nộm cho tất cả
  return available;
}

/**
 * Gọi một lần khi khởi tạo app: dựng hình nộm, đọc manifest. ids 'all' (mặc định) nạp mọi rig; mảng thì chỉ
 * nạp các tướng đó, phần còn lại nạp lười qua ensureRigs (getApp không kéo cả 6 MB rig ở màn đầu).
 */
export async function loadRigs(renderer: Renderer, opts: { ids?: string[] | 'all' } = {}) {
  rendererRef = renderer;
  mannequin ??= buildMannequin(renderer);
  warmGlowBlur(renderer);
  const ids = opts.ids ?? 'all';
  await ensureRigs(ids === 'all' ? [...(await manifest())] : ids);
}


/**
 * Nạp rig của các tướng (theo rigIdOf) còn thiếu, chạy song song, gọi lại nhiều lần an toàn. Gọi trước createPuppet (preloadHeroes
 * ở src/assets/preload.ts gọi hàm này trước trận). Tướng không có trong manifest thì bỏ qua (createPuppet trả hình nộm).
 * Id skin (khóa art, skins/art.ts skinArtId) nạp như id tướng; skin chưa có rig thì bỏ qua, createPuppet rơi về rig gốc.
 * Xong thì trả rig rảnh cũ nhất nếu quá KEEP_IDLE_RIGS (evict false: lưới an toàn giữa trận của createPuppet, không trả gì).
 */
export async function ensureRigs(heroIds: Iterable<string>, evict = true): Promise<void> {
  const have = await manifest();
  const jobs: Promise<void>[] = [];
  const now = Date.now();
  for (const heroId of heroIds) {
    const id = rigIdOf(heroId);
    asked.set(id, now);
    book.touch(id);
    if (loaded.has(id)) continue;
    if (!have.has(id)) { settledNoArt.add(id); continue; }
    let p = pending.get(id);
    if (!p) { p = loadOne(id).finally(() => pending.delete(id)); pending.set(id, p); }
    jobs.push(p);
  }
  await Promise.all(jobs);
  if (evict) evictRigs();
}

/** Trả rig rảnh cũ nhất khi hàng chờ quá KEEP_IDLE_RIGS (chỉ trang game). */
function evictRigs() {
  if (!isGamePage()) return;
  const now = Date.now(), protect = new Set<string>(pending.keys());
  for (const [id, t] of asked) {
    if (now - t < RECENT_MS) protect.add(id);
    else asked.delete(id);
  }
  for (const id of book.victims(KEEP_IDLE_RIGS, protect)) dropRig(id);
}

function dropRig(id: string) {
  const r = loaded.get(id);
  // Lưới an toàn: rig còn con rối sống thì không bao giờ trả (victims đã lọc, kiểm lại cho chắc).
  if (book.count(id) > 0) return;
  book.delete(id);
  if (!r) return;
  loaded.delete(id);
  const rt = glowRt.get(id);
  glowRt.delete(id);
  glowCache.delete(id);
  rt?.destroy(true);
  r.dispose?.();
  if (r.url) void Assets.unload(r.url).catch(() => undefined);
}

/** Số rig art đang nạp, số rig rảnh (trang thử, đo bộ nhớ). */
export function rigStats() { return { loaded: loaded.size, idle: book.idle() }; }

async function loadOne(id: string): Promise<void> {
  const base = `/rigs/${id}/`;
  try {
    const rig = (await (await fetch(assetUrl(base + 'rig.json'))).json()) as RigDef;
    // Mọi atlas đặt tên mảnh giống nhau (head, torso...): thêm tiền tố theo tướng để cache Pixi không báo trùng khóa.
    const url = assetUrl(base + (rig.atlas ?? 'atlas.json'));
    const sheet = (await Assets.load({ src: url, data: { cachePrefix: `${id}/` } })) as Spritesheet;
    const { extras, dispose } = analyzeAtlas(sheet, rig);
    loaded.set(id, { id, rig, frame: n => sheet.textures[n]!, hasArt: true, extras, sil: extras.flashFrame, url, dispose });
    book.add(id);
  } catch (err) {
    // Một rig hỏng (đang dựng dở, thiếu ảnh) chỉ làm tướng đó dùng hình nộm, không làm hỏng cả trận.
    console.warn(`rig ${id} không nạp được, dùng hình nộm`, err);
    settledNoArt.add(id);
  }
}

/**
 * Đọc atlas một lần: mũi vũ khí và bản bóng trắng (nửa độ phân giải, cùng tọa độ frame nhờ resolution 0,5). dispose hủy bóng
 * trắng (canvas và texture của nó) khi trả rig.
 */
function analyzeAtlas(sheet: Spritesheet, rig: RigDef): { extras: PuppetExtras; dispose?: () => void } {
  const src = sheet.textureSource;
  const img = src.resource as CanvasImageSource | undefined;
  if (!img || typeof document === 'undefined') return { extras: {} };
  const extras: PuppetExtras = {};
  const pixels = (t: Texture) => {
    const f = t.frame, c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(f.width)); c.height = Math.max(1, Math.round(f.height));
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const r = src.resolution;
    g.drawImage(img, f.x * r, f.y * r, f.width * r, f.height * r, 0, 0, c.width, c.height);
    return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
  };
  const wFrame = rig.bones.find(b => b.name === 'weapon')?.frame;
  const wt = wFrame ? sheet.textures[wFrame] : undefined;
  if (wt) {
    const { w, h, data } = pixels(wt);
    // Mũi: hàng đầu tiên có điểm đặc, lấy trung bình x của vài hàng trên cùng để không lệch theo một sợi tua.
    let sx = 0, n = 0, top = -1;
    for (let y = 0; y < h && (top < 0 || y < top + 4); y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3]! > 128) { if (top < 0) top = y; sx += x; n++; }
      }
    }
    if (n) extras.weaponTip = [sx / n, top];
  }
  // Tâm nắm đấm tay sau (đích IK khi nắm cán hai tay): trọng tâm phần ảnh cách khuỷu từ 70% khoảng xa nhất trở ra.
  const bDef = rig.bones.find(b => b.name === 'backFore');
  const bt = bDef?.frame ? sheet.textures[bDef.frame] : undefined;
  if (bDef && bt) {
    const { w, h, data } = pixels(bt);
    const [px, py] = bDef.pivot;
    let far = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3]! > 128) far = Math.max(far, Math.hypot(x - px, y - py));
    }
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3]! > 128 && Math.hypot(x - px, y - py) >= far * 0.7) { sx += x; sy += y; n++; }
    }
    if (n) extras.backHand = [sx / n, sy / n];
  }
  const W = Math.max(1, Math.round(src.pixelWidth / 2)), H = Math.max(1, Math.round(src.pixelHeight / 2));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, W, H);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const white = new CanvasSource({ resource: c, resolution: src.resolution * (W / src.pixelWidth) });
  const cache = new Map<string, Texture>();
  extras.flashFrame = name => {
    let t = cache.get(name);
    if (!t) {
      const o = sheet.textures[name]!;
      t = new Texture({ source: white, frame: o.frame.clone(), orig: o.orig.clone(), trim: o.trim?.clone(), rotate: o.rotate });
      cache.set(name, t);
    }
    return t;
  };
  const dispose = () => {
    for (const t of cache.values()) t.destroy(false);
    cache.clear();
    white.destroy();
    // Safari giữ bộ nhớ của canvas tới khi trình dọn rác thu: thu nhỏ về 0 để trả ngay.
    c.width = c.height = 0;
  };
  return { extras, dispose };
}

export function hasArt(heroId: string) { return loaded.has(rigIdOf(heroId)); }

/** Id rig sẽ dùng cho tướng với khóa art (skin): rig skin đã nạp, không thì rig gốc (kể cả khi gốc chưa nạp, để nạp lười). */
export function rigFor(heroId: string, artId?: string): string {
  if (artId && artId !== heroId) {
    const sid = rigIdOf(artId);
    if (loaded.has(sid)) return sid;
  }
  return rigIdOf(heroId);
}

/**
 * Con rối của tướng. artId (skinArtId khi đang mặc skin): rig skin nếu đã nạp, chưa có thì rig gốc, không có nữa thì hình nộm.
 * Tướng không mặc gọi như cũ (artId bỏ trống hoặc bằng heroId), không đổi gì.
 */
export function createPuppet(heroId: string, artId?: string): { puppet: Puppet; hasArt: boolean } {
  const skin = artId && artId !== heroId ? rigIdOf(artId) : null;
  // Lưới an toàn cho skin: manifest có rig skin mà chưa nạp thì nạp nền, lần dựng sau có hình skin; lần này dùng rig gốc.
  if (skin && !loaded.has(skin) && !settledNoArt.has(skin)) void ensureRigs([skin], false);
  const id = rigFor(heroId, artId);
  mannequin ??= rendererRef ? buildMannequin(rendererRef) : null;
  const r = loaded.get(id) ?? mannequin!;
  // Lưới an toàn: nơi gọi quên ensureRigs thì lần này là hình nộm, rig nạp nền để lần dựng sau có art.
  if (!loaded.has(id) && !settledNoArt.has(id)) void ensureRigs([id], false);
  const puppet = new Puppet(r.rig, r.frame, r.extras);
  puppetRig.set(puppet, r);
  if (r.hasArt) holdRig(puppet, r.id);
  // Idle riêng theo tướng (anims.ts HERO_IDLES); tướng không khai giữ idle chung, không đổi gì.
  const idle = idleOf(heroId);
  if (idle !== 'idle') puppet.setIdle(idle);
  return { puppet, hasArt: r.hasArt };
}

/** Con rối giữ rig tới khi destroy (hay tới khi bị thu nếu bị bỏ mà không destroy). */
function holdRig(puppet: Puppet, id: string) {
  book.retain(id);
  const token = {};
  finalizer?.register(puppet, id, token);
  puppet.once('destroyed', () => { finalizer?.unregister(token); book.release(id); });
}

/**
 * Bỏ các texture dựng bằng generateTexture (hình nộm, mảnh mờ hào quang): sau khi WebGL mất và có lại context, nội dung của
 * chúng mất theo. Lần dùng sau tự dựng lại (createPuppet dựng hình nộm mới, glowParts dựng mảnh mờ mới). Không hủy bản cũ vì con
 * rối đang sống có thể còn trỏ tới; chúng tự thôi dùng khi con rối được dựng lại.
 */
export function resetBakedRigTextures(): void {
  if (rendererRef) mannequin = null;
  glowCache.clear();
  glowRt.clear();
}

// Hình nộm

function buildMannequin(renderer: Renderer): LoadedRig {
  const OUT = 7;
  // Vẽ mọi mảnh vào một Graphics, mỗi mảnh một ô riêng, rồi tạo một texture duy nhất (atlas tự làm).
  // ink: màu viền và nét chi tiết; vẽ lần hai với ink trắng ra bóng trắng đặc (sil) cho mảnh mờ hào quang.
  const parts: Record<string, { x: number; y: number; w: number; h: number; draw: (g: Graphics, x: number, y: number, ink: number) => void }> = {
    head: { x: 0, y: 0, w: 170, h: 160, draw: (g, x, y, ink) => { g.roundRect(x + 8, y + 8, 154, 144, 64).fill(0xffffff).stroke({ color: ink, width: OUT }); g.circle(x + 118, y + 70, 12).fill(ink); g.roundRect(x + 92, y + 108, 46, 10, 5).fill(ink); } },
    torso: { x: 180, y: 0, w: 170, h: 170, draw: (g, x, y, ink) => { g.roundRect(x + 8, y + 8, 154, 154, 42).fill(0xffffff).stroke({ color: ink, width: OUT }); g.rect(x + 12, y + 110, 146, 16).fill(ink); } },
    upper: { x: 360, y: 0, w: 74, h: 84, draw: (g, x, y, ink) => { g.roundRect(x + 8, y + 8, 58, 68, 28).fill(0xffffff).stroke({ color: ink, width: OUT }); } },
    fore: { x: 360, y: 90, w: 74, h: 84, draw: (g, x, y, ink) => { g.roundRect(x + 10, y + 6, 54, 56, 24).fill(0xffffff).stroke({ color: ink, width: OUT }); g.circle(x + 37, y + 60, 20).fill(0xffffff).stroke({ color: ink, width: OUT }); } },
    leg: { x: 444, y: 0, w: 84, h: 130, draw: (g, x, y, ink) => { g.roundRect(x + 8, y + 8, 68, 114, 24).fill(0xffffff).stroke({ color: ink, width: OUT }); } },
    weapon: { x: 538, y: 0, w: 46, h: 330, draw: (g, x, y, ink) => { g.roundRect(x + 14, y + 60, 18, 262, 8).fill(0xffffff).stroke({ color: ink, width: 5 }); g.poly([x + 23, y + 6, x + 40, y + 66, x + 6, y + 66]).fill(0xffffff).stroke({ color: ink, width: 5 }); } }
  };
  const bake = (ink: number) => {
    const g = new Graphics();
    for (const p of Object.values(parts)) p.draw(g, p.x, p.y, ink);
    const tex = renderer.generateTexture({ target: g, resolution: 1, frame: new Rectangle(0, 0, 590, 335) });
    g.destroy();
    const out: Record<string, Texture> = {};
    for (const [name, p] of Object.entries(parts)) out[name] = new Texture({ source: tex.source, frame: new Rectangle(p.x, p.y, p.w, p.h) });
    return out;
  };
  const frames = bake(0x111111);
  // Bóng trắng chỉ dựng khi có tướng hình nộm cần sáng (glowParts gọi), không tốn gì ở trận thường.
  let white: Record<string, Texture> | null = null;
  const sil = (name: string) => (white ??= bake(0xffffff))[name]!;

  // Bộ xương hình nộm theo đúng mẫu chibi: đầu to bằng thân, tay chân ngắn.
  const rig: RigDef = {
    id: 'mannequin',
    height: 430,
    bones: [
      { name: 'root', parent: null, pivot: [0, 0], pos: [0, 0] },
      { name: 'backLeg', parent: 'root', frame: 'leg', pivot: [42, 16], pos: [-26, -112] },
      { name: 'frontLeg', parent: 'root', frame: 'leg', pivot: [42, 16], pos: [24, -112] },
      { name: 'torso', parent: 'root', frame: 'torso', pivot: [85, 150], pos: [0, -100] },
      { name: 'backArm', parent: 'torso', frame: 'upper', pivot: [37, 22], pos: [-52, -118] },
      { name: 'backFore', parent: 'backArm', frame: 'fore', pivot: [37, 12], pos: [0, 50] },
      { name: 'head', parent: 'torso', frame: 'head', pivot: [85, 150], pos: [6, -128] },
      { name: 'frontArm', parent: 'torso', frame: 'upper', pivot: [37, 22], pos: [50, -112] },
      { name: 'frontFore', parent: 'frontArm', frame: 'fore', pivot: [37, 12], pos: [0, 50] },
      { name: 'weapon', parent: 'frontFore', frame: 'weapon', pivot: [23, 220], pos: [0, 48] }
    ],
    draw: ['backLeg', 'backArm', 'backFore', 'frontLeg', 'torso', 'head', 'frontArm', 'weapon', 'frontFore']
  };
  return { id: '__mannequin__', rig, frame: n => frames[n]!, hasArt: false, extras: { weaponTip: [23, 6], backHand: [37, 60] }, sil };
}

// Mảnh mờ cho hào quang

/** Mảnh mờ của một rig: texture trắng đã làm mờ của từng frame (có lề GLOW_PAD, defaultAnchor giữ gốc frame gốc). */
export interface GlowParts {
  /** Texture mảnh mờ theo tên frame của atlas rig (null nếu frame không có). */
  tex(frame: string): Texture | null;
  /** Rig hình nộm (tướng chưa có art): hào quang vũ khí bỏ qua. */
  mannequin: boolean;
  /** Mili giây dựng (trang thử, số đo). */
  ms: number;
  /** Texture gốc chứa mọi mảnh (rigs.ts hủy khi trả rig). */
  rt?: Texture;
}

/** Độ phân giải dựng mảnh mờ (phần của cỡ atlas): mờ sẵn mềm nên 1/4 là đủ, bộ nhớ nhỏ. */
export const GLOW_RES = 0.25;
/**
 * Nở bóng trước khi mờ (đơn vị rig): mỗi mảnh vẽ thêm 8 bản lệch quanh nó ngần này, nên viền sáng đặc dày ra rồi mới mềm dần.
 * Chỉ mờ thì mép bóng còn nửa độ đậm và tắt rất nhanh: ở cỡ trận (rig cao 460 vẽ cao 109 logic) viền gần như không thấy.
 */
export const GLOW_DILATE = 16;
/** Bán kính mờ theo đơn vị rig (atlas): 26 đơn vị là chừng 6 logic px ở cỡ trận. */
export const GLOW_BLUR = 26;
/** Lề mỗi mảnh (đơn vị rig): đủ rộng để vệt nở và mờ không tràn sang mảnh bên cạnh trong atlas mờ. */
export const GLOW_PAD = 84;
/** Bề ngang tối đa một hàng khi xếp mảnh vào atlas mờ (đơn vị rig). */
const GLOW_ROW = 1400;

const glowCache = new Map<string, GlowParts | null>();
/** Texture gốc của mảnh mờ theo id rig (để hủy khi trả rig). */
const glowRt = new Map<string, Texture>();

/** Bộ lọc mờ dùng chung cho mọi lần dựng mảnh mờ (cùng shader, biên dịch một lần). */
let glowBlur: BlurFilter | null = null;
const blurFilter = () => (glowBlur ??= new BlurFilter({ strength: GLOW_BLUR * GLOW_RES, quality: 4, kernelSize: 9 }));
let blurWarm = false;
/**
 * Làm nóng shader mờ lúc khởi tạo app (màn tải): lần dựng mảnh mờ đầu tiên trong phiên phải biên dịch shader, đo 20 đến 100 ms
 * trên máy dev, rơi vào khung đầu trận. Vẽ nháp một ô 8x8 qua đúng bộ lọc đó.
 */
function warmGlowBlur(renderer: Renderer) {
  if (blurWarm) return;
  blurWarm = true;
  try {
    const inner = new Container();
    const s = new Sprite(Texture.WHITE);
    s.width = s.height = 8;
    inner.addChild(s);
    inner.filters = [blurFilter()];
    const outer = new Container();
    outer.addChild(inner);
    // Texture nháp 2x2 điểm ảnh giữ lại: hủy ngay khi còn gắn với shader thì Pixi cảnh báo bind group.
    renderer.generateTexture({ target: outer, frame: new Rectangle(0, 0, 8, 8), resolution: GLOW_RES, antialias: false });
    inner.filters = null;
    outer.destroy({ children: true });
  } catch { /* không làm nóng được thì lần dựng đầu tự biên dịch */ }
}
/** Lần dựng mảnh mờ gần nhất (performance.now): mỗi khung tối đa một rig, trận 10 tướng sáng không dồn cả 10 vào khung đầu. */
let lastBake = -1e9;
/** Hai lần dựng cách nhau ít nhất ngần này mili giây (gọi trong cùng khung thì lần sau chờ khung kế). */
const GLOW_BAKE_GAP = 6;

/**
 * Mảnh mờ của rig đang dùng cho con rối này, dựng lần đầu gọi (một lần cho mỗi id rig, cả skin): mọi mảnh trắng xếp kệ vào một
 * container có BlurFilter, generateTexture ở GLOW_RES, mỗi mảnh một khung con. Filter chỉ chạy lúc này, không chạy mỗi khung
 * (glow của từng tướng bằng sprite add). Mọi mảnh mờ của một rig chung một texture nên một hào quang gộp một batch.
 * null khi không làm được (chưa có renderer, rig không có bóng trắng); undefined khi khung này đã dựng một rig khác, gọi lại ở
 * khung sau (HeroGlow tự gọi lại mỗi khung tới khi có).
 */
export function glowParts(p: Puppet): GlowParts | null | undefined {
  const r = puppetRig.get(p);
  if (!r) return null;
  if (glowCache.has(r.id)) return glowCache.get(r.id)!;
  if (!rendererRef) return null;
  const now = performance.now();
  if (now - lastBake < GLOW_BAKE_GAP) return undefined;
  const made = bakeGlow(r);
  lastBake = performance.now();
  glowCache.set(r.id, made);
  if (made?.rt) glowRt.set(r.id, made.rt);
  return made;
}

/** Số rig đã có mảnh mờ (trang thử). */
export function glowCacheSize() { return [...glowCache.values()].filter(Boolean).length; }

function bakeGlow(r: LoadedRig): GlowParts | null {
  const renderer = rendererRef;
  if (!renderer || !r.sil) return null;
  const t0 = performance.now();
  const names = [...new Set(r.rig.bones.map(b => b.frame).filter((f): f is string => !!f))];
  const pad = GLOW_PAD;
  const inner = new Container();
  const cells = new Map<string, Rectangle>();
  let x = 0, y = 0, row = 0, W = 0;
  for (const name of names) {
    const src = r.sil(name);
    if (!src) continue;
    const w = Math.ceil(src.orig.width) + pad * 2, h = Math.ceil(src.orig.height) + pad * 2;
    if (x > 0 && x + w > GLOW_ROW) { x = 0; y += row; row = 0; }
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2, d = k === 8 ? 0 : GLOW_DILATE;
      const s = new Sprite(src);
      s.position.set(x + pad + Math.cos(a) * d, y + pad + Math.sin(a) * d);
      inner.addChild(s);
    }
    cells.set(name, new Rectangle(x, y, w, h));
    x += w; row = Math.max(row, h); W = Math.max(W, x);
  }
  const H = y + row;
  if (!cells.size) { inner.destroy(); return null; }
  // Mờ tính theo điểm ảnh của texture lọc (ở GLOW_RES), nên đổi bán kính đơn vị rig sang điểm ảnh.
  inner.filters = [blurFilter()];
  const outer = new Container();
  outer.addChild(inner);
  const rt = renderer.generateTexture({ target: outer, frame: new Rectangle(0, 0, W, H), resolution: GLOW_RES, antialias: false });
  inner.filters = null;
  outer.destroy({ children: true });
  const out = new Map<string, Texture>();
  for (const [name, c] of cells) {
    out.set(name, new Texture({ source: rt.source, frame: c, defaultAnchor: { x: pad / c.width, y: pad / c.height }, label: `glow:${r.id}/${name}` }));
  }
  return { tex: name => out.get(name) ?? null, mannequin: !r.hasArt, ms: performance.now() - t0, rt };
}
