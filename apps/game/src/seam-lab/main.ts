// Dò thủng mảnh (công cụ dev): soát tự động mọi rig, tìm khung animation mà con rối cắt ghép bị hở, thủng hoặc rời mảnh.
// Mỗi rig, mỗi animation cần soát: lấy mẫu cách nhau 1/30 giây (cộng mốc hit và beats), seek tới đó, vẽ con rối cao 160 điểm
// ảnh vào RenderTexture rồi đọc điểm ảnh. Ba phép đo, so với tư thế nghỉ (idle tại t = 0) của chính rig đó:
//   lỗ thủng: loang từ viền qua vùng trong suốt, phần trong suốt không loang tới là lỗ kín; lỗ lớn nhất quá ngưỡng thì cờ.
//   rời mảnh: đếm mảng liền khối (8 hướng) trên 30 điểm ảnh; nhiều hơn lúc nghỉ là có mảnh trôi khỏi thân.
//   lệch khớp: gốc xương con so với chỗ gắn của nó trên xương cha lúc nghỉ (đo bằng boneMatrix); mảnh lật riêng so với cha
//     (định thức đổi dấu) thì đo tâm ảnh lệch.
// Không dùng ticker: tab nền không chạy requestAnimationFrame, vòng soát nhả khung bằng MessageChannel và tự gọi
// renderer.render vào RenderTexture.
// Mở: /src/seam-lab/index.html?hero=lu_bo,quan_vu&auto=1 ; chạy xong gán window.__seamResult, window.__seamDone.
import { Application, Container, Matrix, RenderTexture } from 'pixi.js';
import { content, skinDef } from '@nxt/data';
import type { SkillDef } from '@nxt/sim';
import { createPuppet, ensureRigs, loadRigs } from '../battle/puppet/rigs';
import { ANIMS, idleOf } from '../battle/puppet/anims';
import { animFor, skillVfx } from '../battle/vfx/library';
import { assetUrl } from '../assets/url';
import type { Puppet } from '../battle/puppet/Puppet';
import type { AnimDef, AnimName, BoneName, RigDef } from '../battle/puppet/types';

type Kind = 'lo_thung' | 'roi_manh' | 'lech_khop';
type Group = 'core' | 'own' | 'all';

/** Một dòng kết quả: khung nặng nhất của một cặp (rig, animation, loại lỗi). */
interface SeamFlag {
  hero: string;
  anim: string;
  /** Thời điểm (giây) của khung nặng nhất. */
  t: number;
  kind: Kind;
  /** Số đo chính: điểm ảnh (lỗ thủng, rời mảnh) hoặc phần trăm chiều cao rig (lệch khớp). */
  value: number;
  unit: 'px' | '%';
  detail: string;
  /** Mức nặng: số đo chia ngưỡng (khoảng 1 là vừa chạm ngưỡng). */
  sev: number;
  /** Số khung bị cờ và quãng thời gian của chúng. */
  frames: number;
  tFrom: number;
  tTo: number;
}

const ALL = ANIMS as Record<string, AnimDef>;
const CORE = ['idle', 'run', 'hit', 'die', 'victory', 'slash', 'chop', 'thrust', 'smash', 'cast', 'shoot', 'bless', 'spin_slash', 'twirl', 'leap_strike', 'dash_strike']
  .filter(n => n in ALL);
const MELEE_ROLES = new Set(['tank', 'warrior', 'assassin']);

const RIG_PX = 160;
const RT_W = 640, RT_H = 600, GX = 320, GY = 430;
const ALPHA = 40;
const STEP = 1 / 30;
const HOLE_MIN = 40, HOLE_X = 3;
const PIECE_MIN = 30;
const JOINT_FRAC = 0.02;
/** |sx| của root dưới mức này là đang xoay người (giả quay): bỏ qua phép đo rời mảnh. */
const TURN_SX = 0.45;
/** Lỗ có tâm cách một khớp dưới số điểm ảnh này thì ghi là ở khớp đó (lỗi ghép thật hay nằm ở khớp). */
const NEAR_JOINT = 12;
const THUMB = 240;

const BONE_VI: Record<BoneName, string> = {
  root: 'gốc', backLeg: 'chân sau', frontLeg: 'chân trước', torso: 'thân', head: 'đầu', backArm: 'bắp tay sau',
  backFore: 'cẳng tay sau', frontArm: 'bắp tay trước', frontFore: 'cẳng tay trước', weapon: 'vũ khí', frontCap: 'chỏm vai'
};
/** Tên chỗ gốc của xương (khớp nối với cha). */
const JOINT_VI: Partial<Record<BoneName, string>> = {
  torso: 'eo', head: 'cổ', frontArm: 'vai trước', backArm: 'vai sau', frontFore: 'khuỷu trước', backFore: 'khuỷu sau',
  frontLeg: 'hông trước', backLeg: 'hông sau', weapon: 'tay cầm', frontCap: 'chỏm vai'
};
const KIND_VI: Record<Kind, string> = { lo_thung: 'Lỗ thủng', roi_manh: 'Rời mảnh', lech_khop: 'Lệch khớp' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);

// Nhả khung không cần rAF
function yieldFrame(): Promise<void> {
  return new Promise(res => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); res(); };
    ch.port2.postMessage(0);
  });
}

// Phân tích điểm ảnh
interface Comp { id: number; area: number; cx: number; cy: number }
interface Shot {
  /** Khung cắt quanh con rối (lề 1 điểm ảnh) trong RenderTexture. */
  x0: number; y0: number; w: number; h: number;
  src: Uint8ClampedArray; srcW: number;
  solid: Uint8Array;
  holeLab: Int32Array; holes: Comp[];
  pieceLab: Int32Array; pieces: Comp[];
}

let stack = new Int32Array(0);

/** Gán nhãn thành phần liên thông cho các điểm thỏa pred (lab 0 là chưa gán); trả danh sách thành phần. */
function label(w: number, h: number, pred: (i: number) => boolean, lab: Int32Array, conn8: boolean, start = 1): Comp[] {
  const n = w * h;
  if (stack.length < n) stack = new Int32Array(n);
  const out: Comp[] = [];
  let id = start;
  for (let s = 0; s < n; s++) {
    if (lab[s] !== 0 || !pred(s)) continue;
    let sp = 0, area = 0, sx = 0, sy = 0;
    stack[sp++] = s; lab[s] = id;
    while (sp) {
      const i = stack[--sp]!;
      const x = i % w, y = (i - x) / w;
      area++; sx += x; sy += y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (!conn8 && dx && dy) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (lab[j] === 0 && pred(j)) { lab[j] = id; stack[sp++] = j; }
        }
      }
    }
    out.push({ id, area, cx: sx / area, cy: sy / area });
    id++;
  }
  return out;
}

function analyze(px: Uint8ClampedArray, W: number, H: number): Shot | null {
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W * 4 + 3;
    for (let x = 0; x < W; x++) {
      if (px[row + x * 4]! > ALPHA) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const x0 = Math.max(0, minX - 1), y0 = Math.max(0, minY - 1);
  const w = Math.min(W - 1, maxX + 1) - x0 + 1, h = Math.min(H - 1, maxY + 1) - y0 + 1;
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) solid[y * w + x] = px[((y + y0) * W + x + x0) * 4 + 3]! > ALPHA ? 1 : 0;
  // Lỗ thủng: loang từ viền khung cắt qua vùng trong suốt (4 hướng, đánh dấu -1), phần trong suốt còn lại là lỗ kín.
  const holeLab = new Int32Array(w * h);
  const empty = (i: number) => solid[i] === 0;
  const outside: number[] = [];
  for (let x = 0; x < w; x++) { outside.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y++) { outside.push(y * w, y * w + w - 1); }
  if (stack.length < w * h) stack = new Int32Array(w * h);
  for (const s of outside) {
    if (holeLab[s] !== 0 || !empty(s)) continue;
    let sp = 0;
    stack[sp++] = s; holeLab[s] = -1;
    while (sp) {
      const i = stack[--sp]!;
      const x = i % w;
      if (x > 0 && holeLab[i - 1] === 0 && empty(i - 1)) { holeLab[i - 1] = -1; stack[sp++] = i - 1; }
      if (x < w - 1 && holeLab[i + 1] === 0 && empty(i + 1)) { holeLab[i + 1] = -1; stack[sp++] = i + 1; }
      if (i >= w && holeLab[i - w] === 0 && empty(i - w)) { holeLab[i - w] = -1; stack[sp++] = i - w; }
      if (i + w < w * h && holeLab[i + w] === 0 && empty(i + w)) { holeLab[i + w] = -1; stack[sp++] = i + w; }
    }
  }
  const holes = label(w, h, empty, holeLab, false);
  const pieceLab = new Int32Array(w * h);
  const pieces = label(w, h, i => solid[i] === 1, pieceLab, true);
  return { x0, y0, w, h, src: px, srcW: W, solid, holeLab, holes, pieceLab, pieces };
}

const maxHole = (s: Shot) => s.holes.reduce<Comp | null>((m, c) => (!m || c.area > m.area ? c : m), null);
const bigPieces = (s: Shot) => s.pieces.filter(c => c.area > PIECE_MIN).sort((a, b) => b.area - a.area);

// Dữ liệu tướng
let manifestIds: string[] = [];

async function readManifest(): Promise<string[]> {
  const r = await fetch(assetUrl('/rigs/manifest.json'));
  const ids = r.ok ? ((await r.json()) as unknown) : [];
  return Array.isArray(ids) ? (ids as string[]) : [];
}

/** Animation riêng của rig: theo dữ liệu chiêu (animFor như trận), kiểu phụ (alts), idle riêng, và mọi tên bắt đầu bằng id. */
function ownAnims(rigId: string): string[] {
  const skin = content.heroes[rigId] ? undefined : skinDef(rigId);
  const heroId = skin?.heroId ?? rigId;
  const h = content.heroes[heroId];
  const set = new Set<string>();
  const add = (n?: string) => {
    if (!n || !(n in ALL)) return;
    set.add(n);
    for (const a of ALL[n]!.alts ?? []) if (a in ALL) set.add(a);
  };
  if (h) {
    const melee = h.range ? h.range === 'melee' : MELEE_ROLES.has(h.role);
    const skills: SkillDef[] = [h.basic, h.ultimate, h.transcend, ...(h.phases ?? []).flatMap(p => [p.basic, p.ultimate])]
      .filter((s): s is SkillDef => !!s);
    for (const sk of skills) {
      add(animFor(sk, melee));
      if (skin) add(skillVfx(`${sk.id}@${skin.id}`)?.anim);
    }
    // Siêu Việt chưa có dữ liệu chiêu: VFX Lab tra khóa <id tuyệt kỹ bỏ _ult>_tc.
    if ((h.rarity === 'SSR' || h.rarity === 'UR') && h.ultimate && !h.transcend) add(skillVfx(h.ultimate.id.replace(/_ult$/, '_tc'))?.anim);
  }
  for (const n of Object.keys(ALL)) if (n.startsWith(`${heroId}_`) || n.startsWith(`${rigId}_`)) add(n);
  const idle = idleOf(heroId);
  if (idle !== 'idle') add(idle);
  return [...set].filter(n => !CORE.includes(n));
}

function animsFor(rigId: string, group: Group): string[] {
  if (group === 'core') return [...CORE];
  if (group === 'own') return ownAnims(rigId);
  return [...CORE, ...ownAnims(rigId)];
}

// Pixi
const app = new Application();
await app.init({ width: 8, height: 8, preference: 'webgl', antialias: false, autoStart: false, backgroundAlpha: 0 });
app.ticker.stop();
await loadRigs(app.renderer, { ids: [] });
const rt = RenderTexture.create({ width: RT_W, height: RT_H, resolution: 1 });
const stage = new Container();

/** Vẽ sân khấu (chỉ một con rối) vào RenderTexture, đọc điểm ảnh và phân tích. */
function shoot(): Shot | null {
  app.renderer.render({ container: stage, target: rt, clear: true, clearColor: [0, 0, 0, 0] });
  const { pixels, width, height } = app.renderer.extract.pixels(rt);
  return analyze(pixels, width, height);
}

/** Chạy đúng tên animation (animation có alts: mỗi lần play chạy kiểu kế tiếp, gọi lại tới khi trúng). */
function playExact(p: Puppet, name: string): boolean {
  const want = name === 'idle' ? p.idleAnim : name;
  const n = (ALL[want]?.alts?.length ?? 0) + 2;
  for (let i = 0; i < n; i++) {
    p.play(name as AnimName);
    if (p.current === want) return true;
  }
  return false;
}

function sampleTimes(def: AnimDef): number[] {
  const d = def.duration;
  const ts: number[] = [];
  for (let t = 0; t < d - 1e-4; t += STEP) ts.push(Math.round(t * 1000) / 1000);
  if (!def.loop) ts.push(Math.max(0, d - 1e-3));
  if (def.hit !== undefined) ts.push(def.hit);
  for (const b of def.beats ?? []) ts.push(b);
  return [...new Set(ts.filter(t => t >= 0 && t <= d))].sort((a, b) => a - b);
}

// Soát một rig
interface Worst {
  flag: SeamFlag; shot: Shot;
  mark: (g: CanvasRenderingContext2D, k: number) => void;
  overlay: (i: number) => boolean;
  /** Chi tiết thêm từ bản đồ mảnh (owners), tính một lần cho khung nặng nhất sau khi seek lại tới đó. */
  refine?: () => string;
}
interface Ctx { rig: RigDef; p: Puppet; S: number; alphas: Array<BoneAlpha | null> }

/** Điểm trong hệ con rối sang điểm ảnh của khung cắt. */
function toShot(c: Ctx, s: Shot, x: number, y: number): [number, number] {
  return [GX + x * c.S - s.x0, GY + y * c.S - s.y0];
}

/** Kênh alpha của ảnh mảnh từng xương (đọc từ atlas một lần mỗi rig). */
interface BoneAlpha { w: number; h: number; ox: number; oy: number; a: Uint8Array }

function boneAlphas(c: Ctx): Array<BoneAlpha | null> {
  return c.rig.bones.map(b => {
    const tex = c.p.boneTexture(b.name);
    const img = tex?.source.resource as CanvasImageSource | undefined;
    if (!tex || !img || tex.rotate) return null;
    const f = tex.frame, r = tex.source.resolution;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(f.width)); cv.height = Math.max(1, Math.round(f.height));
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, f.x * r, f.y * r, f.width * r, f.height * r, 0, 0, cv.width, cv.height);
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    const a = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]!;
    return { w: cv.width, h: cv.height, ox: tex.trim?.x ?? 0, oy: tex.trim?.y ?? 0, a };
  });
}

/**
 * Mảnh nào phủ từng điểm ảnh của khung cắt (bit thứ i là xương thứ i của rig): chiếu ngược điểm ảnh vào ảnh mảnh theo ma trận
 * xương (tư thế đang dựng) và đọc alpha. Bỏ qua phần uốn của lưới biến dạng (cổ tay, gối, tóc), đủ để gọi tên mảnh. Chỉ tính
 * cho các điểm ảnh idx (viền lỗ, mảng tách), không cả khung.
 */
function owners(c: Ctx, s: Shot, idx: number[]): Map<number, number> {
  const out = new Map<number, number>();
  const pt = { x: 0, y: 0 }, q = { x: 0, y: 0 };
  c.rig.bones.forEach((b, bi) => {
    const al = c.alphas[bi], wm = c.p.boneMatrix(b.name);
    if (!al || !wm) return;
    const m = wm.clone().append(new Matrix(1, 0, 0, 1, -b.pivot[0], -b.pivot[1]));
    for (const i of idx) {
      const x = i % s.w, y = (i - x) / s.w;
      pt.x = (x + s.x0 + 0.5 - GX) / c.S; pt.y = (y + s.y0 + 0.5 - GY) / c.S;
      m.applyInverse(pt, q);
      const u = Math.floor(q.x - al.ox), v = Math.floor(q.y - al.oy);
      if (u < 0 || v < 0 || u >= al.w || v >= al.h) continue;
      if (al.a[v * al.w + u]! > ALPHA) out.set(i, (out.get(i) ?? 0) | (1 << bi));
    }
  });
  return out;
}

/** Tỉ lệ điểm ảnh của từng mảnh trong idx (một điểm có thể thuộc nhiều mảnh chồng nhau), nhiều trước. */
function boneShares(c: Ctx, s: Shot, idx: number[]): Array<[BoneName, number]> {
  const own = owners(c, s, idx);
  const n = new Array<number>(c.rig.bones.length).fill(0);
  let total = 0;
  for (const m of own.values()) {
    if (!m) continue;
    total++;
    for (let b = 0; b < n.length; b++) if (m & (1 << b)) n[b]!++;
  }
  if (!total) return [];
  return n.map((v, b) => [c.rig.bones[b]!.name, v / total] as [BoneName, number]).filter(([, f]) => f > 0).sort((a, b) => b[1] - a[1]);
}

const shareText = (sh: Array<[BoneName, number]>) =>
  sh.filter(([, f]) => f >= 0.15).map(([b, f]) => `${BONE_VI[b]} ${Math.round(f * 100)}%`).join(', ') || 'không rõ';

/** Điểm ảnh đặc nằm sát (4 hướng) lỗ có nhãn id. */
function rimOf(s: Shot, id: number): number[] {
  const out = new Set<number>();
  const n = s.w * s.h;
  for (let i = 0; i < n; i++) {
    if (s.holeLab[i] !== id) continue;
    const x = i % s.w;
    if (x > 0 && s.solid[i - 1]) out.add(i - 1);
    if (x < s.w - 1 && s.solid[i + 1]) out.add(i + 1);
    if (i >= s.w && s.solid[i - s.w]) out.add(i - s.w);
    if (i + s.w < n && s.solid[i + s.w]) out.add(i + s.w);
  }
  return [...out];
}

/**
 * Lỗ lớn nhất không phải lỗ sẵn trong ảnh một mảnh (khe giữa lông trĩ và đầu, vòng tay cầm): viền lỗ mà một mảnh chiếm từ
 * INTRINSIC trở lên là lỗ của art, không do ghép. Dùng tư thế đang dựng.
 */
const INTRINSIC = 0.85;
function seamHole(c: Ctx, s: Shot, min: number): { hole: Comp; shares: Array<[BoneName, number]> } | null {
  const cands = s.holes.filter(h => h.area > min).sort((a, b) => b.area - a.area);
  for (const h of cands.slice(0, 6)) {
    const shares = boneShares(c, s, rimOf(s, h.id));
    if (shares.length && shares[0]![1] >= INTRINSIC && (shares[1]?.[1] ?? 0) < 0.3) continue;
    return { hole: h, shares };
  }
  return null;
}

/** Khớp gần nhất với một điểm của khung cắt (gốc mọi xương trừ root). */
function nearestJoint(c: Ctx, s: Shot, x: number, y: number): { name: BoneName; d: number } | null {
  let best: { name: BoneName; d: number } | null = null;
  for (const b of c.rig.bones) {
    if (!b.parent) continue;
    const m = c.p.boneMatrix(b.name);
    if (!m) continue;
    const [jx, jy] = toShot(c, s, m.tx, m.ty);
    const d = Math.hypot(jx - x, jy - y);
    if (!best || d < best.d) best = { name: b.name, d };
  }
  return best;
}

interface JointRest { child: BoneName; parent: BoneName; lx: number; ly: number; det: number; cx: number; cy: number }

function localOf(p: Puppet, child: BoneName, parent: BoneName): Matrix | null {
  const cw = p.boneMatrix(child), pw = p.boneMatrix(parent);
  if (!cw || !pw) return null;
  return pw.clone().invert().append(cw);
}

async function scanRig(rigId: string, group: Group, onFlag: (f: SeamFlag, thumb: string) => void, stopped: () => boolean): Promise<{ frames: number; ms: number; note: string }> {
  const t0 = performance.now();
  await ensureRigs([rigId]);
  const rig = (await (await fetch(assetUrl(`/rigs/${rigId}/rig.json`))).json()) as RigDef;
  const { puppet: p, hasArt } = createPuppet(rigId);
  if (!hasArt) { p.destroy({ children: true }); return { frames: 0, ms: 0, note: 'không nạp được rig' }; }
  const S = RIG_PX / p.rigHeight;
  p.scale.set(S);
  p.position.set(GX, GY);
  stage.addChild(p);
  const c: Ctx = { rig, p, S, alphas: [] };
  c.alphas = boneAlphas(c);
  const H = p.rigHeight;

  // Nền: idle tại t = 0.
  playExact(p, 'idle');
  p.seek(0);
  const base = shoot();
  const baseHole = base ? seamHole(c, base, 0)?.hole.area ?? 0 : 0;
  const basePieces = base ? bigPieces(base).length : 1;
  const rest: JointRest[] = [];
  for (const b of rig.bones) {
    if (!b.parent || b.parent === 'root' || b.name === 'weapon') continue;
    const L = localOf(p, b.name, b.parent);
    const tex = p.boneTexture(b.name);
    if (!L) continue;
    rest.push({
      child: b.name, parent: b.parent, lx: L.tx, ly: L.ty, det: Math.sign(L.a * L.d - L.b * L.c),
      cx: tex ? tex.orig.width / 2 - b.pivot[0] : 0, cy: tex ? tex.orig.height / 2 - b.pivot[1] : 0
    });
  }

  let frames = 0;
  let lastYield = performance.now();
  for (const name of animsFor(rigId, group)) {
    if (stopped()) break;
    if (!playExact(p, name)) continue;
    const def = ALL[p.current]!;
    const worst = new Map<Kind, Worst>();
    const note = (kind: Kind, t: number, value: number, unit: 'px' | '%', sev: number, detail: string, shot: Shot,
      overlay: (i: number) => boolean, mark: (g: CanvasRenderingContext2D, k: number) => void, refine?: () => string) => {
      const w = worst.get(kind);
      if (!w) {
        worst.set(kind, { flag: { hero: rigId, anim: name, t, kind, value, unit, detail, sev, frames: 1, tFrom: t, tTo: t }, shot, overlay, mark, refine });
        return;
      }
      w.flag.frames++;
      w.flag.tTo = t;
      if (sev > w.flag.sev) Object.assign(w, { flag: { ...w.flag, t, value, detail, sev }, shot, overlay, mark, refine });
    };
    for (const t of sampleTimes(def)) {
      if (stopped()) break;
      p.seek(t);
      frames++;
      const s = shoot();
      if (s) {
        // B. lỗ thủng
        const sh = maxHole(s) && seamHole(c, s, Math.max(HOLE_MIN, HOLE_X * baseHole));
        if (sh) {
          const hole = sh.hole;
          const j = nearestJoint(c, s, hole.cx, hole.cy);
          const near = j && j.d <= NEAR_JOINT ? j : null;
          const id = hole.id;
          // Xếp loại lỗ: khe giữa hai mảnh cha con ngay ở khớp của chúng là nghi lỗi ghép (nặng gấp đôi); vòng kín có vũ khí
          // làm viền (cán vắt ngang người) thường là hình tự nhiên (nhẹ một nửa).
          const share = (b: BoneName) => sh.shares.find(([n]) => n === b)?.[1] ?? 0;
          const parentOf = near ? rig.bones.find(b => b.name === near.name)?.parent : null;
          const seam = !!near && !!parentOf && share(near.name) >= 0.15 && share(parentOf) >= 0.15;
          const loop = share('weapon') >= 0.2;
          const tag = loop ? 'vòng kín quanh vũ khí' : seam ? 'nghi khe ghép' : 'vòng kín';
          const detail = `${tag}; ${near ? `ở ${JOINT_VI[near.name] ?? near.name}` : 'không ở khớp'}; viền lỗ: ${shareText(sh.shares)}; nền ${baseHole} px`;
          const sev = (hole.area / HOLE_MIN) * (loop ? 0.5 : seam ? 2 : near ? 1.2 : 1);
          note('lo_thung', t, hole.area, 'px', sev, detail, s, i => s.holeLab[i] === id, (g, k) => {
            g.beginPath(); g.arc(hole.cx * k, hole.cy * k, Math.max(5, Math.sqrt(hole.area) * k), 0, Math.PI * 2); g.stroke();
          });
        }
        // C. rời mảnh (bỏ qua khi đang xoay người)
        const root = p.boneMatrix('root');
        const turning = !!root && Math.hypot(root.a, root.b) < TURN_SX;
        const big = bigPieces(s);
        if (!turning && big.length > basePieces) {
          const extra = big.slice(basePieces);
          const area = extra.reduce((a, x) => a + x.area, 0);
          const ids = new Set(extra.map(x => x.id));
          const detail = `${big.length} mảng so với ${basePieces} lúc nghỉ`;
          note('roi_manh', t, area, 'px', area / PIECE_MIN, detail, s, i => ids.has(s.pieceLab[i]!), (g, k) => {
            for (const x of extra) { g.beginPath(); g.arc(x.cx * k, x.cy * k, Math.max(5, Math.sqrt(x.area) * k * 0.7), 0, Math.PI * 2); g.stroke(); }
          }, () => {
            const idx: number[] = [];
            for (let i = 0; i < s.pieceLab.length; i++) if (ids.has(s.pieceLab[i]!)) idx.push(i);
            return `mảng tách gồm: ${shareText(boneShares(c, s, idx))}`;
          });
        }
      }
      // D. lệch khớp (đo trên ma trận xương, không cần điểm ảnh)
      let jw: { frac: number; detail: string; ex: number; ey: number; ax: number; ay: number } | null = null;
      for (const r of rest) {
        const pw = p.boneMatrix(r.parent), cw = p.boneMatrix(r.child);
        if (!pw || !cw) continue;
        const ex = pw.a * r.lx + pw.c * r.ly + pw.tx, ey = pw.b * r.lx + pw.d * r.ly + pw.ty;
        const scale = Math.sqrt(Math.abs(pw.a * pw.d - pw.b * pw.c)) || 1;
        let frac = Math.hypot(cw.tx - ex, cw.ty - ey) / scale / H;
        // Tay sau nắm cán hai tay (grip2): Puppet.solveBackHand cố ý dời vai sau về phía cán (SHOULDER_REACH), ghi rõ để soát.
        const reach = r.child === 'backArm' && !!def.grip2?.some(k => k.v > 0);
        let detail = `${JOINT_VI[r.child] ?? r.child}: gốc ${BONE_VI[r.child]} trôi khỏi ${BONE_VI[r.parent]}${reach ? ' (động tác nắm cán hai tay, có thể do vai với của IK)' : ''}`;
        let ax = cw.tx, ay = cw.ty, bx = ex, by = ey;
        const L = localOf(p, r.child, r.parent);
        if (L && Math.sign(L.a * L.d - L.b * L.c) !== r.det) {
          // Mảnh lật riêng so với cha: tâm ảnh lệch bao nhiêu so với lúc nghỉ (tính trong hệ cha).
          const ccx = L.a * r.cx + L.c * r.cy + L.tx, ccy = L.b * r.cx + L.d * r.cy + L.ty;
          const rcx = r.lx + r.cx, rcy = r.ly + r.cy;
          const f2 = Math.hypot(ccx - rcx, ccy - rcy) / H;
          if (f2 > frac) {
            frac = f2;
            detail = `${BONE_VI[r.child]} lật riêng so với ${BONE_VI[r.parent]}, tâm ảnh lệch`;
            ax = pw.a * ccx + pw.c * ccy + pw.tx; ay = pw.b * ccx + pw.d * ccy + pw.ty;
            bx = pw.a * rcx + pw.c * rcy + pw.tx; by = pw.b * rcx + pw.d * rcy + pw.ty;
          }
        }
        if (frac > JOINT_FRAC && (!jw || frac > jw.frac)) jw = { frac, detail, ex: bx, ey: by, ax, ay };
      }
      if (jw && s) {
        const j = jw;
        note('lech_khop', t, Math.round(j.frac * 1000) / 10, '%', j.frac / JOINT_FRAC, j.detail, s, () => false, (g, k) => {
          const [ex, ey] = toShot(c, s, j.ex, j.ey), [ax, ay] = toShot(c, s, j.ax, j.ay);
          g.beginPath(); g.arc(ex * k, ey * k, 4, 0, Math.PI * 2); g.stroke();
          g.beginPath(); g.moveTo(ex * k, ey * k); g.lineTo(ax * k, ay * k); g.stroke();
          g.beginPath(); g.arc(ax * k, ay * k, 2.5, 0, Math.PI * 2); g.fill();
        });
      }
      if (performance.now() - lastYield > 30) { await yieldFrame(); lastYield = performance.now(); }
    }
    for (const w of worst.values()) {
      // Khung nặng nhất: vẽ riêng từng mảnh để biết mảnh nào quanh lỗ, mảnh nào bị tách.
      if (w.refine) { p.seek(w.flag.t); w.flag.detail += `; ${w.refine()}`; }
      onFlag(w.flag, thumbnail(w));
    }
  }
  stage.removeChild(p);
  p.destroy({ children: true });
  return { frames, ms: performance.now() - t0, note: `nền: lỗ ${baseHole} px, ${basePieces} mảng` };
}

// Ảnh thu nhỏ
const work = document.createElement('canvas');

function thumbnail(w: Worst, size = THUMB): string {
  const s = w.shot;
  work.width = s.w; work.height = s.h;
  const g = work.getContext('2d')!;
  const img = g.createImageData(s.w, s.h);
  const d = img.data;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const i = y * s.w + x, si = ((y + s.y0) * s.srcW + x + s.x0) * 4, o = i * 4;
      const a = s.src[si + 3]! / 255;
      // Nền tối, điểm ảnh đã nhân alpha sẵn (RenderTexture của Pixi) nên cộng thẳng lên nền.
      let r = s.src[si]! + 20 * (1 - a), gg = s.src[si + 1]! + 24 * (1 - a), b = s.src[si + 2]! + 28 * (1 - a);
      // Lỗ (vốn trong suốt) tô đậm; mảng tách chỉ phủ nhẹ để còn thấy hình mảnh.
      if (w.overlay(i)) { const f = w.flag.kind === 'roi_manh' ? 0.45 : 0.8; r = (1 - f) * r + f * 255; gg = (1 - f) * gg + f * 30; b = (1 - f) * b + f * 30; }
      d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const k = Math.min(1, size / Math.max(s.w, s.h));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(s.w * k)); out.height = Math.max(1, Math.round(s.h * k));
  const og = out.getContext('2d')!;
  og.drawImage(work, 0, 0, out.width, out.height);
  og.strokeStyle = '#ff3b30'; og.fillStyle = '#ff3b30'; og.lineWidth = 1.5;
  w.mark(og, k);
  return out.toDataURL('image/png');
}

/**
 * Ảnh một khung không tô (script ngoài, soát tay một cờ): window.__seamFrame('lu_bo', 'slash', 0.3) trả data URL, con rối cao
 * 160 điểm ảnh, nền tối.
 */
async function frameImage(rigId: string, anim: string, t: number): Promise<string> {
  await ensureRigs([rigId]);
  const { puppet: p } = createPuppet(rigId);
  p.scale.set(RIG_PX / p.rigHeight);
  p.position.set(GX, GY);
  stage.addChild(p);
  playExact(p, anim);
  p.seek(t);
  const s = shoot();
  stage.removeChild(p);
  p.destroy({ children: true });
  if (!s) return '';
  return thumbnail({ flag: {} as SeamFlag, shot: s, overlay: () => false, mark: () => {} }, 1000);
}
(window as unknown as Record<string, unknown>)['__seamFrame'] = frameImage;

// Giao diện
const results: SeamFlag[] = [];
const thumbs = new Map<SeamFlag, string>();
let stopFlag = false;
let running = false;

const runBtn = $<HTMLButtonElement>('run'), stopBtn = $<HTMLButtonElement>('stop'), copyBtn = $<HTMLButtonElement>('copy');
const heroIn = $<HTMLInputElement>('hero'), groupSel = $<HTMLSelectElement>('group');
heroIn.value = params.get('hero') ?? '';
const g0 = params.get('group');
if (g0 === 'core' || g0 === 'own' || g0 === 'all') groupSel.value = g0;
const kindOn = () => new Set([...document.querySelectorAll<HTMLInputElement>('.filters input')].filter(i => i.checked).map(i => i.dataset['kind']));

const fmt = (n: number, d = 2) => n.toFixed(d).replace('.', ',');

let renderQueued = false;
function renderTable() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => {
    renderQueued = false;
    const on = kindOn();
    const tb = $('rows');
    tb.textContent = '';
    const sorted = [...results].sort((a, b) => b.sev - a.sev);
    for (const f of sorted) {
      if (!on.has(f.kind)) continue;
      const tr = document.createElement('tr');
      const cells: Array<[string, string]> = [
        [fmt(f.sev, 1), 'sev'], [f.hero, ''], [f.anim, ''], [`${fmt(f.t)} giây`, 'num'], [KIND_VI[f.kind], `k-${f.kind}`],
        [f.unit === 'px' ? `${f.value} px` : `${fmt(f.value, 1)}%`, 'num'], [f.detail, 'muted'],
        [f.frames > 1 ? `${f.frames} (${fmt(f.tFrom)} tới ${fmt(f.tTo)})` : '1', 'num']
      ];
      for (const [txt, cls] of cells) { const td = document.createElement('td'); td.textContent = txt; if (cls) td.className = cls; tr.appendChild(td); }
      const td = document.createElement('td');
      const src = thumbs.get(f);
      if (src) { const im = document.createElement('img'); im.src = src; td.appendChild(im); }
      tr.appendChild(td);
      tr.title = 'Mở Xưởng động tác ở tab mới';
      tr.onclick = () => window.open(`/src/anim-lab/index.html?hero=${encodeURIComponent(f.hero)}&anim=${encodeURIComponent(f.anim)}`, '_blank');
      tb.appendChild(tr);
    }
  }, 50);
}
for (const i of document.querySelectorAll<HTMLInputElement>('.filters input')) i.onchange = renderTable;

function summary(extra = '') {
  const by = (k: Kind) => results.filter(r => r.kind === k).length;
  const heroes = new Set(results.map(r => r.hero)).size;
  $('summary').innerHTML = '';
  const el = $('summary');
  el.append(`${results.length} dòng ở ${heroes} rig. `);
  for (const k of ['lo_thung', 'roi_manh', 'lech_khop'] as Kind[]) {
    const b = document.createElement('b'); b.textContent = `${KIND_VI[k]}: ${by(k)}`; el.append(b, '. ');
  }
  if (extra) el.append(extra);
}

async function runAll() {
  if (running) return;
  running = true; stopFlag = false;
  results.length = 0; thumbs.clear();
  (window as unknown as Record<string, unknown>)['__seamDone'] = false;
  runBtn.disabled = true; stopBtn.disabled = false; copyBtn.disabled = true;
  renderTable();
  const want = heroIn.value.split(',').map(s => s.trim()).filter(Boolean);
  const ids = want.length ? want.filter(id => manifestIds.includes(id)) : manifestIds;
  const missing = want.filter(id => !manifestIds.includes(id));
  const group = groupSel.value as Group;
  const times: number[] = [];
  const failed: Array<{ id: string; why: string }> = [];
  let frames = 0;
  for (let i = 0; i < ids.length && !stopFlag; i++) {
    const id = ids[i]!;
    $('status').textContent = `Đang soát ${id} (${i + 1}/${ids.length})`;
    $('bar').style.width = `${(i / ids.length) * 100}%`;
    await yieldFrame();
    // Lỗi giữa chừng không được để con rối kẹt lại trên sân khấu (sẽ vẽ chồng vào rig sau).
    const before = new Set(stage.children);
    try {
      const r = await scanRig(id, group, (f, th) => { results.push(f); thumbs.set(f, th); renderTable(); }, () => stopFlag);
      if (r.frames) { times.push(r.ms); frames += r.frames; } else failed.push({ id, why: r.note });
    } catch (err) {
      console.warn(`soát ${id} lỗi`, err);
      failed.push({ id, why: String(err) });
    }
    for (const ch of [...stage.children]) if (!before.has(ch)) { stage.removeChild(ch); ch.destroy({ children: true }); }
    summary();
  }
  $('bar').style.width = stopFlag ? $('bar').style.width : '100%';
  const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length / 1000 : 0;
  const msg = `${stopFlag ? 'Đã dừng. ' : 'Xong. '}${times.length} rig, ${frames} khung, trung bình ${fmt(avg, 1)} giây một rig.`
    + `${missing.length ? ` Không có rig: ${missing.join(', ')}.` : ''}${failed.length ? ` Lỗi: ${failed.map(f => f.id).join(', ')}.` : ''}`;
  $('status').textContent = msg;
  summary();
  const w = window as unknown as Record<string, unknown>;
  w['__seamResult'] = [...results].sort((a, b) => b.sev - a.sev);
  w['__seamStats'] = { rigs: times.length, frames, avgSecPerRig: avg, missing, failed, stopped: stopFlag };
  w['__seamDone'] = true;
  running = false;
  runBtn.disabled = false; stopBtn.disabled = true; copyBtn.disabled = !results.length;
}

runBtn.onclick = () => void runAll();
stopBtn.onclick = () => { stopFlag = true; };
copyBtn.onclick = async () => {
  const json = JSON.stringify([...results].sort((a, b) => b.sev - a.sev), null, 1);
  try { await navigator.clipboard.writeText(json); $('status').textContent = `Đã chép ${results.length} dòng.`; }
  catch { $('status').textContent = 'Không chép được (trình duyệt chặn bộ nhớ tạm).'; }
};

manifestIds = await readManifest();
$('status').textContent = `${manifestIds.length} rig trong manifest; ${CORE.length} động tác lõi.`;
if (params.get('auto') === '1') void runAll();
