// Xưởng động tác (công cụ dev): soát và sửa khóa animation của con rối cắt ghép, kiểu timeline của Godot, Unity nhưng gọn.
// Khung xem Pixi một con rối to; timeline mỗi hàng một cặp xương.kênh, chấm là khóa; đồ thị giá trị theo thời gian của hàng
// đang chọn; bóng mờ khung trước sau; đường đi mũi vũ khí; công tắc từng cờ chuyển động (motion.ts); chép khóa ra đoạn
// TypeScript đúng cách viết của anims.ts. Mọi sửa chỉ sống trong bộ nhớ (sửa thẳng object trong ANIMS), không ghi file.
// Có hoàn tác, làm lại (100 bước) và chọn nhiều khóa (Shift+bấm, kéo khung chọn) để dời, xóa, nhân giá trị cả nhóm.
// Mở: /src/anim-lab/index.html?hero=quan_vu&anim=quan_vu_crescent
import { Application, Container, Graphics } from 'pixi.js';
import { createPuppet, ensureRigs, loadRigs } from '../battle/puppet/rigs';
import { ANIMS } from '../battle/puppet/anims';
import { hermite, motionFlags, resmoothAnim } from '../battle/puppet/motion';
import type { Puppet } from '../battle/puppet/Puppet';
import type { AnimDef, AnimName, BoneName, Channel, Key } from '../battle/puppet/types';

type Ease = NonNullable<Key['ease']>;
type TopTrack = 'grip2' | 'nock' | 'pull';
interface Row { label: string; keys: Key[] }
/** Vị trí một khóa: nhãn hàng và chỉ số trong hàng (khóa sau hoàn tác là object mới nên phải nhớ theo vị trí). */
type Loc = [string, number];
/** Một bước hoàn tác: bản sao sâu mọi hàng khóa (bỏ m0, m1) cùng vùng chọn lúc đó. */
interface Snap { tracks: Array<[string, Key[]]>; sel: Loc[]; primary: Loc | null; selRow: string }
interface TDrag { mode: 't'; key: Key; t0: number; orig: Map<Key, number>; snap: Snap; moved: boolean }
interface VDrag { mode: 'v'; key: Key; snap: Snap; moved: boolean }
interface Box { x0: number; y0: number; x1: number; y1: number; add: boolean; active: boolean }

const ALL = ANIMS as Record<string, AnimDef>;
const FRAME = 1 / 60;
const ONION_DT = 0.05;
const VW = 760, VH = 440, GROUND_Y = 400, GROUND_X = 360, RIG_PX = 300;
const LABEL_W = 150, ROW_H = 20, PAD_R = 14, DOT_R = 4.5;
const CURVE_H = 200, CURVE_SAMPLES = 200;
const UNDO_MAX = 100;
/** Cờ chỉ được con rối đọc lúc dựng (constructor của Puppet): đổi thì phải dựng lại con rối. */
const BUILD_FLAGS = new Set(['warp', 'cover', 'faces']);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// Trạng thái
const params = new URLSearchParams(location.search);
let hero = params.get('hero') || 'lu_bo';
let animName = params.get('anim') && ALL[params.get('anim')!] ? params.get('anim')! : 'slash';
let def: AnimDef = ALL[animName]!;
let playing = false;
let speed = 1;
let rows: Row[] = [];
let selRow = '';
/** Khóa chính: khóa mà ô t, v, ease đang sửa. Luôn nằm trong selKeys nếu khác null. */
let selKey: Key | null = null;
/** Mọi khóa đang chọn, có thể trải nhiều hàng. */
const selKeys = new Set<Key>();
const undoStack: Snap[] = [];
const redoStack: Snap[] = [];

function setUrl() {
  const q = new URLSearchParams(location.search);
  q.set('hero', hero);
  q.set('anim', animName);
  history.replaceState(null, '', `${location.pathname}?${q.toString()}`);
}

// Lấy mẫu (giống Puppet.sample, để vẽ đồ thị và lấy giá trị khóa thêm mới)
function ease(e: Key['ease'], u: number) {
  switch (e) {
    case 'linear': return u;
    case 'in': return u * u;
    case 'out': return 1 - (1 - u) * (1 - u);
    case 'step': return u >= 1 ? 1 : 0;
    default: return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  }
}

function sample(keys: Key[], t: number): number {
  if (!keys.length) return 0;
  if (t <= keys[0]!.t) return keys[0]!.v;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (t <= b.t) {
      const a = keys[i - 1]!;
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      if (b.m0 !== undefined && motionFlags.smooth) return hermite(a, b, u);
      return a.v + (b.v - a.v) * ease(b.ease, u);
    }
  }
  return keys[keys.length - 1]!.v;
}

// Hàng của timeline
function buildRows() {
  rows = [];
  for (const top of ['grip2', 'nock', 'pull'] as TopTrack[]) {
    const keys = def[top];
    if (keys?.length) rows.push({ label: top, keys });
  }
  for (const [bone, chans] of Object.entries(def.bones) as Array<[BoneName, Partial<Record<Channel, Key[]>> | undefined]>) {
    if (!chans) continue;
    for (const [ch, keys] of Object.entries(chans) as Array<[Channel, Key[] | undefined]>) {
      if (keys?.length) rows.push({ label: `${bone}.${ch}`, keys });
    }
  }
  if (!rows.some(r => r.label === selRow)) selRow = '';
  for (const k of [...selKeys]) if (!rowOfKey(k)) selKeys.delete(k);
  if (selKey && !selKeys.has(selKey)) selKey = null;
}

const rowOf = (label: string) => rows.find(r => r.label === label);
const rowOfKey = (k: Key) => rows.find(r => r.keys.includes(k));

// Vùng chọn
function clearSel() { selKeys.clear(); selKey = null; }
function selectOnly(k: Key) { selKeys.clear(); selKeys.add(k); selKey = k; }
function toggleSel(k: Key) {
  if (selKeys.has(k)) {
    selKeys.delete(k);
    if (selKey === k) selKey = selKeys.values().next().value ?? null;
  } else {
    selKeys.add(k);
    selKey = k;
  }
}

// Hoàn tác, làm lại
const cleanKey = (k: Key): Key => (k.ease ? { t: k.t, v: k.v, ease: k.ease } : { t: k.t, v: k.v });

function locOf(k: Key): Loc | null {
  const r = rowOfKey(k);
  return r ? [r.label, r.keys.indexOf(k)] : null;
}

function snapshot(): Snap {
  return {
    tracks: rows.map(r => [r.label, r.keys.map(cleanKey)] as [string, Key[]]),
    sel: [...selKeys].map(locOf).filter((l): l is Loc => !!l),
    primary: selKey ? locOf(selKey) : null,
    selRow,
  };
}

function pushSnap(s: Snap) {
  undoStack.push(s);
  if (undoStack.length > UNDO_MAX) undoStack.shift();
  redoStack.length = 0;
  refreshUndoBtns();
}
const pushUndo = () => pushSnap(snapshot());

function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  refreshUndoBtns();
}

function restore(s: Snap) {
  // Thay nội dung mảng khóa tại chỗ: con rối và hàng timeline giữ tham chiếu tới chính các mảng này.
  for (const [label, keys] of s.tracks) {
    const r = rowOf(label);
    if (!r) continue;
    r.keys.length = 0;
    r.keys.push(...keys.map(cleanKey));
  }
  const at = ([label, i]: Loc) => rowOf(label)?.keys[i];
  clearSel();
  for (const l of s.sel) { const k = at(l); if (k) selKeys.add(k); }
  selKey = (s.primary && at(s.primary)) || null;
  if (selKey) selKeys.add(selKey);
  selRow = s.selRow;
  afterEdit(true);
}

function undo() {
  const s = undoStack.pop();
  if (!s) { msg.textContent = 'Không còn bước nào để hoàn tác.'; return; }
  redoStack.push(snapshot());
  restore(s);
  msg.textContent = '';
  refreshUndoBtns();
}

function redo() {
  const s = redoStack.pop();
  if (!s) { msg.textContent = 'Không còn bước nào để làm lại.'; return; }
  undoStack.push(snapshot());
  restore(s);
  msg.textContent = '';
  refreshUndoBtns();
}

// Pixi
const app = new Application();
await app.init({ width: VW, height: VH, background: '#14181b', antialias: true });
$('view').appendChild(app.canvas);
await loadRigs(app.renderer, { ids: [hero] });

const ground = new Graphics();
ground.moveTo(0, GROUND_Y).lineTo(VW, GROUND_Y).stroke({ color: 0x4b5a63, width: 2 });
for (let x = 0; x < VW; x += 40) ground.moveTo(x, GROUND_Y).lineTo(x - 14, GROUND_Y + 14).stroke({ color: 0x2c353b, width: 1 });
const layer = new Container();
layer.position.set(GROUND_X, GROUND_Y);
const onionLayer = new Container();
onionLayer.alpha = 0.25;
const pathG = new Graphics();
app.stage.addChild(ground, layer);

let main!: Puppet;
let onionA!: Puppet;
let onionB!: Puppet;
let probe!: Puppet;

function playExact(p: Puppet) {
  // Animation có alts: mỗi lần play chạy kiểu kế tiếp, gọi lại cho tới khi đúng tên đang soát.
  const n = (def.alts?.length ?? 0) + 1;
  for (let i = 0; i < n; i++) {
    p.play(animName as AnimName);
    if (p.current === animName) break;
  }
}

/** Dựng con rối chính và các con rối phụ (bóng mờ, dò đường đi mũi vũ khí), hủy bộ cũ nếu có. */
function buildPuppets() {
  for (const c of [...layer.removeChildren(), ...onionLayer.removeChildren()]) if (c !== onionLayer && c !== pathG) c.destroy({ children: true });
  // Lần dựng đầu chưa có con rối phụ nào.
  if (probe as Puppet | undefined) probe.destroy({ children: true });
  main = createPuppet(hero).puppet;
  onionA = createPuppet(hero).puppet;
  onionB = createPuppet(hero).puppet;
  probe = createPuppet(hero).puppet;
  onionLayer.addChild(onionA, onionB);
  layer.addChild(onionLayer, main, pathG);
  applyZoom();
}

/** Dựng lại mọi con rối (sau khi đổi cờ chỉ đọc lúc dựng như warp, cover), chạy lại animation và giữ thời điểm đang xem. */
function rebuildPuppets() {
  const t = now();
  buildPuppets();
  for (const p of [main, onionA, onionB, probe]) playExact(p);
  main.seek(wrapT(t));
  refreshAll();
}

/** Con rối cao RIG_PX ở 100%; vũ khí dài quay vòng (Quan Vũ) thì thu nhỏ để thấy trọn đường đi mũi vũ khí. */
function applyZoom() {
  const z = Number(($<HTMLSelectElement>('zoom')).value) || 1;
  layer.scale.set((RIG_PX * z) / main.rigHeight);
}

function restartAnim() {
  for (const p of [main, onionA, onionB, probe]) playExact(p);
  main.seek(0);
  buildRows();
  refreshAll();
}

// Thời gian
const now = () => main.animTime;

function wrapT(t: number) {
  const d = def.duration;
  if (def.loop) return ((t % d) + d) % d;
  return Math.max(0, Math.min(d, t));
}

function seekTo(t: number) {
  if (main.current !== animName) playExact(main);
  main.seek(wrapT(t));
  refreshFrame();
}

function setPlaying(on: boolean) {
  // Đang đứng ở khung cuối mà bấm Chạy thì chạy lại từ đầu.
  if (on && !playing && main.animTime >= def.duration - 2e-3) seekTo(0);
  playing = on;
  playBtn.textContent = on ? 'Dừng' : 'Chạy';
  playBtn.classList.toggle('on', on);
}

app.ticker.add(tk => {
  if (!playing) return;
  const dt = Math.min(0.05, tk.deltaMS / 1000) * speed;
  if (main.current !== animName) { playExact(main); main.seek(0); }
  const d = def.duration;
  if (main.animTime + dt >= d) {
    if (!loopChk.checked) { main.seek(d); setPlaying(false); refreshFrame(); return; }
    if (!def.loop) {
      // Animation không lặp: chạy lại từ đầu, không để con rối tự về idle.
      const rest = main.animTime + dt - d;
      playExact(main); main.seek(0);
      if (rest > 0) main.update(rest);
      refreshFrame();
      return;
    }
  }
  main.update(dt);
  refreshFrame();
});

// Bóng mờ, đường đi mũi vũ khí
function updateOnion() {
  onionLayer.visible = onionChk.checked;
  if (!onionChk.checked) return;
  const t = now();
  for (const [p, dt] of [[onionA, -ONION_DT], [onionB, ONION_DT]] as Array<[Puppet, number]>) {
    if (p.current !== animName) playExact(p);
    p.seek(wrapT(t + dt));
  }
}

function drawPath() {
  pathG.clear();
  if (!pathChk.checked || !probe.hasWeapon) return;
  playExact(probe);
  const s = 1 / layer.scale.x;
  const pt = { x: 0, y: 0 };
  const n = Math.max(1, Math.ceil(def.duration / FRAME));
  for (let i = 0; i <= n; i++) {
    probe.seek(Math.min(def.duration, i * FRAME));
    probe.weaponPoint(1, pt);
    if (i === 0) pathG.moveTo(pt.x, pt.y); else pathG.lineTo(pt.x, pt.y);
  }
  pathG.stroke({ color: 0x7fe0ff, width: 2 * s, alpha: 0.85 });
  for (const b of def.beats ?? []) {
    probe.seek(b);
    probe.weaponPoint(1, pt);
    pathG.circle(pt.x, pt.y, 4 * s).fill({ color: 0x7fe0ff });
  }
  if (def.hit !== undefined) {
    probe.seek(def.hit);
    probe.weaponPoint(1, pt);
    pathG.circle(pt.x, pt.y, 7 * s).fill({ color: 0xffd23f }).stroke({ color: 0x14181b, width: 2 * s });
  }
}

// DOM
const heroIn = $<HTMLInputElement>('hero');
const filterIn = $<HTMLInputElement>('filter');
const animSel = $<HTMLSelectElement>('anim');
const info = $('info');
const playBtn = $<HTMLButtonElement>('play');
const timeIn = $<HTMLInputElement>('time');
const tLabel = $('tlabel');
const loopChk = $<HTMLInputElement>('loop');
const speedIn = $<HTMLInputElement>('speed');
const sLabel = $('slabel');
const onionChk = $<HTMLInputElement>('onion');
const pathChk = $<HTMLInputElement>('path');
const keyInfo = $('keyInfo');
const keyCtl = $('keyCtl');
const kt = $<HTMLInputElement>('kt');
const kv = $<HTMLInputElement>('kv');
const ke = $<HTMLSelectElement>('ke');
const groupCtl = $('groupCtl');
const groupInfo = $('groupInfo');
const shiftIn = $<HTMLInputElement>('shiftT');
const mulIn = $<HTMLInputElement>('mulV');
const undoBtn = $<HTMLButtonElement>('undo');
const redoBtn = $<HTMLButtonElement>('redo');
const msg = $('msg');
const out = $('out');
const tl = $<HTMLCanvasElement>('tl');
const curve = $<HTMLCanvasElement>('curve');
const curveNote = $('curveNote');

heroIn.value = hero;

function fillAnims() {
  const f = filterIn.value.trim().toLowerCase();
  animSel.innerHTML = '';
  const names = Object.keys(ALL).filter(n => !f || n.toLowerCase().includes(f) || n === animName);
  for (const n of names) {
    const o = document.createElement('option');
    o.value = n; o.textContent = n; o.selected = n === animName;
    animSel.appendChild(o);
  }
}
fillAnims();
filterIn.oninput = fillAnims;
animSel.onchange = () => {
  animName = animSel.value;
  def = ALL[animName]!;
  selRow = ''; clearSel();
  clearHistory();
  setUrl();
  restartAnim();
};
heroIn.onchange = async () => {
  const id = heroIn.value.trim();
  if (!id) return;
  hero = id;
  clearHistory();
  setUrl();
  await ensureRigs([hero]);
  buildPuppets();
  restartAnim();
};

playBtn.onclick = () => setPlaying(!playing);
$('back').onclick = () => { setPlaying(false); seekTo(now() - FRAME); };
$('fwd').onclick = () => { setPlaying(false); seekTo(now() + FRAME); };
timeIn.oninput = () => { setPlaying(false); seekTo(Number(timeIn.value)); };
speedIn.oninput = () => { speed = Number(speedIn.value); sLabel.textContent = `${speed}x`; };
onionChk.onchange = () => updateOnion();
pathChk.onchange = () => drawPath();
$<HTMLSelectElement>('zoom').onchange = () => { applyZoom(); drawPath(); };
undoBtn.onclick = undo;
redoBtn.onclick = redo;

window.addEventListener('keydown', e => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && e.code === 'KeyY') { e.preventDefault(); redo(); }
  else if (e.code === 'Delete') { e.preventDefault(); deleteSelected(); }
  else if (e.code === 'Space') { e.preventDefault(); setPlaying(!playing); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); setPlaying(false); seekTo(now() - FRAME); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); setPlaying(false); seekTo(now() + FRAME); }
});

// Cờ chuyển động: liệt kê động mọi cờ boolean của motionFlags.
const flagsBox = $('flags');
const flags = motionFlags as unknown as Record<string, unknown>;
for (const name of Object.keys(flags)) {
  if (typeof flags[name] !== 'boolean') continue;
  const lab = document.createElement('label');
  lab.className = 'chk';
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = flags[name] as boolean;
  c.onchange = () => {
    flags[name] = c.checked;
    if (BUILD_FLAGS.has(name)) { rebuildPuppets(); return; }
    if (!playing) seekTo(now());
    drawPath();
    drawCurve();
  };
  lab.append(c, ` ${name}${BUILD_FLAGS.has(name) ? ' (dựng lại con rối)' : ''}`);
  flagsBox.appendChild(lab);
}

// Sửa khóa
function afterEdit(rebuild = false) {
  resmoothAnim(def);
  if (rebuild) buildRows();
  if (!playing) seekTo(now());
  drawPath();
  refreshKeyPanel();
  drawTimeline();
  drawCurve();
  out.textContent = exportTs();
}

kt.onchange = () => {
  const v = Number(kt.value);
  if (!selKey || !Number.isFinite(v)) return;
  pushUndo();
  selKey.t = Math.max(0, Math.min(def.duration, v));
  afterEdit();
};
kv.onchange = () => {
  const v = Number(kv.value);
  if (!selKey || !Number.isFinite(v)) return;
  pushUndo();
  selKey.v = v;
  afterEdit();
};
ke.onchange = () => {
  if (!selKey) return;
  pushUndo();
  selKey.ease = ke.value as Ease;
  afterEdit();
};

$('addKey').onclick = () => {
  msg.textContent = '';
  const row = rowOf(selRow);
  if (!row) { msg.textContent = 'Chọn một hàng trên timeline trước.'; return; }
  const t = Math.round(now() * 1000) / 1000;
  const same = row.keys.find(k => Math.abs(k.t - t) < 1e-3);
  if (same) { selectOnly(same); msg.textContent = 'Đã có khóa ở thời điểm này, chọn khóa đó.'; refreshKeyPanel(); drawTimeline(); drawCurve(); return; }
  const v = Math.round(sample(row.keys, t) * 1000) / 1000;
  const key: Key = { t, v, ease: 'inOut' };
  pushUndo();
  row.keys.push(key);
  selectOnly(key);
  afterEdit();
};

/** Xóa mọi khóa đang chọn; hàng nào bị chọn hết khóa thì bỏ qua (không để hàng trống). */
function deleteSelected() {
  msg.textContent = '';
  if (!selKeys.size) { msg.textContent = 'Chưa chọn khóa nào.'; return; }
  const plan: Array<[Row, Key[]]> = [];
  let skipped = 0;
  for (const r of rows) {
    const del = r.keys.filter(k => selKeys.has(k));
    if (!del.length) continue;
    if (del.length >= r.keys.length) { skipped++; continue; }
    plan.push([r, del]);
  }
  if (!plan.length) { msg.textContent = 'Không xóa khóa cuối cùng của một hàng.'; return; }
  pushUndo();
  for (const [r, del] of plan) for (const k of del) r.keys.splice(r.keys.indexOf(k), 1);
  clearSel();
  if (skipped) msg.textContent = `Giữ lại ${skipped} hàng vì sẽ không còn khóa nào.`;
  afterEdit();
}
$('delKey').onclick = deleteSelected;

/** Dời t của cả nhóm đi dt, giữ khoảng cách giữa các khóa và không cho vượt 0, duration. Trả về độ dời thật. */
function clampShift(orig: Map<Key, number>, dt: number) {
  const ts = [...orig.values()];
  return Math.max(-Math.min(...ts), Math.min(def.duration - Math.max(...ts), dt));
}
function shiftGroup(orig: Map<Key, number>, dt: number) {
  const d = clampShift(orig, dt);
  for (const [k, t0] of orig) k.t = Math.max(0, Math.min(def.duration, round(t0 + d)));
  return d;
}

$('applyShift').onclick = () => {
  msg.textContent = '';
  const dt = Number(shiftIn.value);
  if (!selKeys.size || !Number.isFinite(dt) || dt === 0) return;
  const orig = new Map([...selKeys].map(k => [k, k.t] as [Key, number]));
  if (Math.abs(clampShift(orig, dt)) < 1e-6) { msg.textContent = 'Nhóm đã chạm mốc 0 hoặc cuối animation, không dời thêm được.'; return; }
  pushUndo();
  const d = shiftGroup(orig, dt);
  if (Math.abs(d - dt) > 1e-6) msg.textContent = `Chỉ dời được ${round(d)} giây để không vượt khỏi 0 và ${def.duration} giây.`;
  afterEdit();
};

$('applyMul').onclick = () => {
  msg.textContent = '';
  const f = Number(mulIn.value);
  if (!selKeys.size || !Number.isFinite(f)) return;
  pushUndo();
  for (const k of selKeys) k.v = round(k.v * f);
  afterEdit();
};

function refreshUndoBtns() {
  undoBtn.disabled = !undoStack.length;
  redoBtn.disabled = !redoStack.length;
  undoBtn.title = `${undoStack.length} bước`;
  redoBtn.title = `${redoStack.length} bước`;
}

function refreshKeyPanel() {
  const row = rowOf(selRow);
  const n = selKeys.size;
  groupCtl.hidden = n < 1;
  if (n) {
    const nRows = new Set([...selKeys].map(k => rowOfKey(k)?.label)).size;
    groupInfo.textContent = n > 1 ? `Đang chọn ${n} khóa trên ${nRows} hàng.` : 'Đang chọn 1 khóa.';
  }
  if (!row && !selKey) { keyInfo.textContent = 'Chưa chọn hàng nào.'; keyCtl.hidden = true; return; }
  if (!selKey) { keyInfo.textContent = `Hàng ${row!.label}, ${row!.keys.length} khóa. Chưa chọn khóa.`; keyCtl.hidden = true; return; }
  const kr = rowOfKey(selKey)!;
  const i = kr.keys.indexOf(selKey);
  keyInfo.textContent = `Hàng ${kr.label}, khóa ${i + 1} trên ${kr.keys.length}.${n > 1 ? ' Ô t, v, ease chỉ sửa khóa này.' : ''}`;
  keyCtl.hidden = false;
  if (document.activeElement !== kt) kt.value = String(round(selKey.t));
  if (document.activeElement !== kv) kv.value = String(round(selKey.v));
  ke.value = selKey.ease ?? 'inOut';
}

// Timeline
function fitCanvas(c: HTMLCanvasElement, h: number) {
  const dpr = window.devicePixelRatio || 1;
  const w = c.parentElement!.clientWidth;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    c.style.height = `${h}px`;
  }
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w };
}

const tlX = (t: number, w: number) => LABEL_W + (t / def.duration) * (w - LABEL_W - PAD_R);
const tlT = (x: number, w: number) => ((x - LABEL_W) / (w - LABEL_W - PAD_R)) * def.duration;
const rowY = (i: number) => 18 + i * ROW_H + ROW_H / 2;

let drag: TDrag | VDrag | null = null;
let scrub = false;
let box: Box | null = null;

function drawTimeline() {
  const h = Math.max(1, rows.length) * ROW_H + 18;
  const { g, w } = fitCanvas(tl, h);
  g.clearRect(0, 0, w, h);
  g.font = '11px system-ui, sans-serif';
  g.textBaseline = 'middle';
  // Thước thời gian.
  g.fillStyle = '#9aa3a8';
  const step = def.duration > 2 ? 0.5 : 0.1;
  for (let t = 0; t <= def.duration + 1e-6; t += step) {
    const x = tlX(t, w);
    g.fillRect(x, 12, 1, 6);
    g.fillText(t.toFixed(1), x + 2, 7);
  }
  rows.forEach((r, i) => {
    const y = 18 + i * ROW_H;
    g.fillStyle = r.label === selRow ? '#2d3a40' : i % 2 ? '#171c20' : '#1b2125';
    g.fillRect(0, y, w, ROW_H);
    g.fillStyle = r.label === selRow ? '#7fb8a4' : '#e6e2d8';
    g.fillText(r.label, 6, y + ROW_H / 2);
  });
  const top = 18, bottom = h;
  // Vạch mảnh ở từng nhịp phụ, vạch vàng ở mốc chạm.
  g.fillStyle = 'rgba(127, 224, 255, 0.45)';
  for (const b of def.beats ?? []) g.fillRect(tlX(b, w), top, 1, bottom - top);
  if (def.hit !== undefined) { g.fillStyle = '#ffd23f'; g.fillRect(tlX(def.hit, w) - 1, top, 2, bottom - top); }
  rows.forEach((r, i) => {
    const y = rowY(i);
    for (const k of r.keys) {
      const x = tlX(k.t, w), sel = selKeys.has(k), prim = k === selKey;
      g.fillStyle = sel ? '#e2a35c' : '#cfd8dc';
      const rr = prim ? DOT_R + 1.5 : sel ? DOT_R + 0.5 : DOT_R;
      g.beginPath();
      if (k.ease === 'step') g.rect(x - rr, y - rr, rr * 2, rr * 2);
      else g.arc(x, y, rr, 0, Math.PI * 2);
      g.fill();
    }
  });
  g.fillStyle = '#ff6b6b';
  g.fillRect(tlX(now(), w) - 0.5, 0, 1.5, bottom);
  if (box?.active) {
    const x = Math.min(box.x0, box.x1), y = Math.min(box.y0, box.y1);
    g.fillStyle = 'rgba(127, 184, 164, 0.15)';
    g.fillRect(x, y, Math.abs(box.x1 - box.x0), Math.abs(box.y1 - box.y0));
    g.strokeStyle = '#7fb8a4';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, Math.abs(box.x1 - box.x0), Math.abs(box.y1 - box.y0));
  }
}

function hitDot(x: number, y: number, w: number): { row: Row; key: Key | null } | null {
  const i = Math.floor((y - 18) / ROW_H);
  const row = rows[i];
  if (!row) return null;
  const cy = rowY(i);
  let best: Key | null = null, bd = DOT_R + 4;
  for (const k of row.keys) {
    const d = Math.hypot(tlX(k.t, w) - x, cy - y);
    if (d <= bd) { bd = d; best = k; }
  }
  return { row, key: best };
}

/** Bắt đầu kéo ngang: dời cả nhóm đang chọn nếu khóa bấm nằm trong nhóm, không thì chỉ khóa đó. */
function startTDrag(key: Key, x: number, w: number) {
  const group = selKeys.has(key) ? [...selKeys] : [key];
  drag = { mode: 't', key, t0: tlT(x, w), orig: new Map(group.map(k => [k, k.t] as [Key, number])), snap: snapshot(), moved: false };
}

tl.addEventListener('pointerdown', e => {
  const rect = tl.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top, w = rect.width;
  msg.textContent = '';
  if (y < 18) { setPlaying(false); seekTo(tlT(x, w)); scrub = true; tl.setPointerCapture(e.pointerId); return; }
  const hit = hitDot(x, y, w);
  if (hit) selRow = hit.row.label;
  if (hit?.key) {
    if (e.shiftKey) toggleSel(hit.key);
    else {
      if (!selKeys.has(hit.key)) selectOnly(hit.key);
      selKey = hit.key;
      startTDrag(hit.key, x, w);
    }
  } else if (x >= LABEL_W) {
    // Chỗ trống: bấm thì nhảy tới thời điểm đó, kéo thì vẽ khung chọn.
    setPlaying(false); seekTo(tlT(x, w));
    box = { x0: x, y0: y, x1: x, y1: y, add: e.shiftKey, active: false };
  } else if (hit && !e.shiftKey) clearSel();
  tl.setPointerCapture(e.pointerId);
  refreshKeyPanel(); drawTimeline(); drawCurve();
});

tl.addEventListener('pointermove', e => {
  const rect = tl.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top, w = rect.width;
  if (drag?.mode === 't') {
    const dt = tlT(x, w) - drag.t0;
    if (!drag.moved && Math.abs(clampShift(drag.orig, dt)) < 1e-4) return;
    if (!drag.moved) { pushSnap(drag.snap); drag.moved = true; }
    shiftGroup(drag.orig, dt);
    afterEdit();
  } else if (box) {
    box.x1 = x; box.y1 = y;
    if (!box.active && Math.hypot(box.x1 - box.x0, box.y1 - box.y0) > 4) box.active = true;
    if (box.active) drawTimeline();
  } else if (scrub) seekTo(tlT(x, w));
});

function finishBox(w: number) {
  if (!box) return;
  const b = box;
  box = null;
  if (!b.active) {
    if (!b.add) clearSel();
    refreshKeyPanel(); drawTimeline(); drawCurve();
    return;
  }
  const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
  if (!b.add) clearSel();
  rows.forEach((r, i) => {
    const y = rowY(i);
    if (y < y0 - DOT_R || y > y1 + DOT_R) return;
    for (const k of r.keys) {
      const x = tlX(k.t, w);
      if (x >= x0 - DOT_R && x <= x1 + DOT_R) selKeys.add(k);
    }
  });
  if (!selKey || !selKeys.has(selKey)) selKey = selKeys.values().next().value ?? null;
  if (selKey) selRow = rowOfKey(selKey)!.label;
  refreshKeyPanel(); drawTimeline(); drawCurve();
}

tl.addEventListener('pointerup', () => {
  // Bấm (không kéo) vào một khóa thuộc nhóm thì thu vùng chọn về riêng khóa đó.
  if (drag?.mode === 't' && !drag.moved && selKeys.size > 1) { selectOnly(drag.key); refreshKeyPanel(); drawTimeline(); drawCurve(); }
  finishBox(tl.getBoundingClientRect().width);
  endDrag();
});
tl.addEventListener('pointercancel', () => { box = null; endDrag(); drawTimeline(); });
function endDrag() { drag = null; scrub = false; }

// Đồ thị
let curveRange = { lo: 0, hi: 1 };
const cX = (t: number, w: number) => 40 + (t / def.duration) * (w - 40 - PAD_R);
const cT = (x: number, w: number) => ((x - 40) / (w - 40 - PAD_R)) * def.duration;
const cY = (v: number) => 12 + (1 - (v - curveRange.lo) / (curveRange.hi - curveRange.lo || 1)) * (CURVE_H - 24);
const cV = (y: number) => curveRange.lo + (1 - (y - 12) / (CURVE_H - 24)) * (curveRange.hi - curveRange.lo || 1);
/** Kênh bend: con rối thay khóa đầu và khóa cuối bằng độ gập lúc nghỉ của chính tướng (sampleRest trong Puppet.ts). */
const isBend = (row: Row | undefined) => !!row && row.label.endsWith('.bend');

function drawCurve() {
  const { g, w } = fitCanvas(curve, CURVE_H);
  g.clearRect(0, 0, w, CURVE_H);
  g.font = '11px system-ui, sans-serif';
  g.textBaseline = 'middle';
  const row = rowOf(selRow);
  const bend = isBend(row);
  curveNote.hidden = !bend;
  if (!row) {
    g.fillStyle = '#9aa3a8';
    g.fillText('Chọn một hàng trên timeline để xem đồ thị giá trị theo thời gian.', 12, CURVE_H / 2);
    return;
  }
  const pts: number[] = [];
  for (let i = 0; i <= CURVE_SAMPLES; i++) pts.push(sample(row.keys, (def.duration * i) / CURVE_SAMPLES));
  // Khi đang kéo giá trị thì giữ thang cũ, không thì chấm chạy theo con trỏ rất khó chỉnh.
  if (!drag || drag.mode !== 'v') {
    let lo = Math.min(...pts, ...row.keys.map(k => k.v)), hi = Math.max(...pts, ...row.keys.map(k => k.v));
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.1;
    curveRange = { lo: lo - pad, hi: hi + pad };
  }
  // Lưới: đường 0 và nhãn hai đầu thang.
  g.fillStyle = '#9aa3a8';
  g.fillText(round(curveRange.hi).toString(), 4, 12);
  g.fillText(round(curveRange.lo).toString(), 4, CURVE_H - 12);
  if (curveRange.lo < 0 && curveRange.hi > 0) { g.fillStyle = '#36404a'; g.fillRect(40, cY(0), w - 40 - PAD_R, 1); }
  g.fillStyle = 'rgba(127, 224, 255, 0.45)';
  for (const b of def.beats ?? []) g.fillRect(cX(b, w), 0, 1, CURVE_H);
  if (def.hit !== undefined) { g.fillStyle = '#ffd23f'; g.fillRect(cX(def.hit, w) - 1, 0, 2, CURVE_H); }
  g.strokeStyle = '#7fb8a4';
  g.lineWidth = 2;
  g.beginPath();
  pts.forEach((v, i) => {
    const x = cX((def.duration * i) / CURVE_SAMPLES, w), y = cY(v);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  });
  g.stroke();
  const last = row.keys.length - 1;
  row.keys.forEach((k, i) => {
    const sel = selKeys.has(k), color = sel ? '#e2a35c' : '#e6e2d8', r = k === selKey ? 6 : sel ? 5 : 4.5;
    g.beginPath();
    g.arc(cX(k.t, w), cY(k.v), r, 0, Math.PI * 2);
    if (bend && (i === 0 || i === last)) {
      // Chấm rỗng: giá trị này không được dùng, con rối lấy độ gập lúc nghỉ của tướng.
      g.fillStyle = '#11151a';
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 1.5;
      g.stroke();
    } else {
      g.fillStyle = color;
      g.fill();
    }
  });
  g.fillStyle = '#ff6b6b';
  g.fillRect(cX(now(), w) - 0.5, 0, 1.5, CURVE_H);
  g.fillStyle = '#e6e2d8';
  g.fillText(`${row.label} = ${round(sample(row.keys, now()))}`, 48, 10);
}

curve.addEventListener('pointerdown', e => {
  const row = rowOf(selRow);
  if (!row) return;
  const rect = curve.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top, w = rect.width;
  let best: Key | null = null, bd = 9;
  for (const k of row.keys) {
    const d = Math.hypot(cX(k.t, w) - x, cY(k.v) - y);
    if (d <= bd) { bd = d; best = k; }
  }
  if (best) {
    if (e.shiftKey) toggleSel(best);
    else {
      if (!selKeys.has(best)) selectOnly(best);
      selKey = best;
      drag = { mode: 'v', key: best, snap: snapshot(), moved: false };
    }
    refreshKeyPanel(); drawTimeline();
  } else { setPlaying(false); seekTo(cT(x, w)); scrub = true; }
  curve.setPointerCapture(e.pointerId);
  drawCurve();
});
curve.addEventListener('pointermove', e => {
  const rect = curve.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top, w = rect.width;
  if (drag?.mode === 'v') {
    const v = round(cV(y));
    if (!drag.moved && v === drag.key.v) return;
    if (!drag.moved) { pushSnap(drag.snap); drag.moved = true; }
    drag.key.v = v;
    afterEdit();
  } else if (scrub) seekTo(cT(x, w));
});
curve.addEventListener('pointerup', () => { endDrag(); drawCurve(); });
curve.addEventListener('pointercancel', endDrag);
window.addEventListener('resize', () => { drawTimeline(); drawCurve(); });

// Xuất
function round(v: number) { return Math.round(v * 1000) / 1000; }
const num = (v: number) => String(round(v));
const keyTs = (k: Key) => (k.ease && k.ease !== 'inOut' ? `k(${num(k.t)}, ${num(k.v)}, '${k.ease}')` : `k(${num(k.t)}, ${num(k.v)})`);
const keysTs = (keys: Key[]) => `[${keys.map(keyTs).join(', ')}]`;
const strs = (a: string[]) => `[${a.map(s => `'${s}'`).join(', ')}]`;

function exportTs(): string {
  const d = def;
  const name = /^[A-Za-z_$][\w$]*$/.test(animName) ? animName : `'${animName}'`;
  const head = [`duration: ${num(d.duration)}`, `loop: ${d.loop}`];
  if (d.hit !== undefined) head.push(`hit: ${num(d.hit)}`);
  if (d.chain) head.push('chain: true');
  if (d.like) head.push(`like: '${d.like}'`);
  const L = [`${name}: {`, `  ${head.join(', ')},`];
  if (d.lag) L.push(`  lag: { ${Object.entries(d.lag).map(([b, v]) => `${b}: ${num(v ?? 0)}`).join(', ')} },`);
  if (d.beats?.length) L.push(`  beats: [${d.beats.map(num).join(', ')}],`);
  if (d.alts?.length) L.push(`  alts: ${strs(d.alts)},`);
  for (const top of ['grip2', 'nock', 'pull'] as TopTrack[]) {
    const keys = d[top];
    if (keys?.length) L.push(`  ${top}: ${keysTs(keys)},`);
  }
  L.push('  bones: {');
  const bones = Object.entries(d.bones).filter(([, c]) => c && Object.keys(c).length);
  bones.forEach(([bone, chans], i) => {
    const parts = Object.entries(chans!).filter(([, k]) => k?.length).map(([ch, k]) => `${ch}: ${keysTs(k!)}`);
    L.push(`    ${bone}: { ${parts.join(', ')} }${i < bones.length - 1 ? ',' : ''}`);
  });
  L.push('  }', '},');
  return L.join('\n');
}

$('copy').onclick = async () => {
  const text = exportTs();
  out.textContent = text;
  try {
    await navigator.clipboard.writeText(text);
    msg.textContent = 'Đã chép đoạn khóa vào bộ nhớ tạm.';
  } catch {
    msg.textContent = 'Trình duyệt không cho chép, hãy bôi đen đoạn bên dưới.';
  }
};

// Cập nhật giao diện
function refreshFrame() {
  const t = now();
  timeIn.value = String(t);
  tLabel.textContent = `${t.toFixed(3)} / ${def.duration}s`;
  updateOnion();
  drawTimeline();
  drawCurve();
}

function refreshAll() {
  const extra = [def.loop ? 'lặp' : 'một lần', def.hit !== undefined ? `chạm ${def.hit}s` : 'không có mốc chạm'];
  if (def.chain) extra.push('chuỗi động tác');
  if (def.beats?.length) extra.push(`${def.beats.length} nhịp phụ`);
  if (def.alts?.length) extra.push(`kiểu phụ ${def.alts.join(', ')}`);
  if (def.like) extra.push(`giống ${def.like}`);
  info.textContent = `${animName}: dài ${def.duration}s, ${extra.join(', ')}. ${rows.length} hàng khóa.`;
  timeIn.max = String(def.duration);
  refreshKeyPanel();
  refreshUndoBtns();
  drawPath();
  refreshFrame();
  out.textContent = exportTs();
}

buildPuppets();
setUrl();
restartAnim();
Object.assign(window, {
  __ready: true,
  __animLab: {
    get puppet() { return main; },
    get def() { return def; },
    get selected() { return selKeys.size; },
    get undoDepth() { return undoStack.length; },
    get redoDepth() { return redoStack.length; },
  },
});
