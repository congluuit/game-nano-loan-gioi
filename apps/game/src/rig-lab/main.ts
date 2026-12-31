// Trình chỉnh rig (bước "Chỉnh bằng tay trên trình duyệt"). Ý tưởng trình chỉnh học từ spine-animation-ai
// (chọn mảnh, kéo, phím mũi tên dời 1 px, đổi thứ tự lớp, xuất bản sửa thành JSON); code tự viết vì repo đó dùng license
// PolyForm Noncommercial, cấm dùng thương mại.
// Dữ liệu do tools/rig/editor_export.py ghi ở art/work/<id>/editor/ (ảnh mảnh đã cắt sát, hình mẫu, fit.json rút gọn).
// Trang chỉ đọc qua Vite (/@fs, chỉ chạy ở server dev) và xuất một bản vá rig-map.json:
//   "fit": { "<mảnh>": { "matrix": [[a, b, tx], [c, d, ty]] } }   đặt nguyên khối thân, đầu, vũ khí, chân (khóa mới, fit_reference.py)
//   "fit": { "hand" | "shoulder" | "elbow" | "back_shoulder": [x, y] }   ghim khớp tay cầm vũ khí, vai tay buông (khóa có sẵn)
//   "fit": { "backArm": { "elbow_at": [x, y], "tip_at": [x, y] } }       ghim tay buông bằng hai mốc (khóa có sẵn)
//   "draw": [...]                                                       ép thứ tự vẽ (khóa có sẵn)
// Giá trị null nghĩa là bỏ khóa đó khỏi rig-map. Áp bằng tools/rig/editor_apply.py rồi chạy lại fit_reference.py, build_rig.py.
// Tay là kết quả giải IK trong Python nên trang không tính lại tay khi dời ghim; chạy lại fit_reference.py rồi Nạp lại để xem.
import anchorUrl from '../../../../tools/rig/editor_export.py?url';

type M = [[number, number, number], [number, number, number]];
type P = [number, number];
interface Fit {
  part: string;
  matrix: M;
  method?: string;
  rows?: [number, number];
  joint?: P;
  tip?: P;
  hand?: P;
  front?: boolean;
}
interface EditorData {
  hero: string;
  ref: { file: string; w: number; h: number; feet?: P };
  images: Record<string, { file: string; w: number; h: number }>;
  parts: Record<string, Fit>;
  draw: string[];
  drawForced: boolean;
  rigmap: { fit: Record<string, unknown>; two_hand?: boolean; grip?: number };
  whole: string[];
  arms: string[];
}
interface PinDef {
  key: string;          // khóa trong "fit": "hand" hoặc "backArm.elbow_at"
  label: string;
  color: string;
  def: P | undefined;   // vị trí hiện tại theo fit.json
  forced: P | undefined; // giá trị đang ép trong rig-map
}
interface Saved {
  moved: Record<string, M>;
  matrixRemoved: string[];
  pins: Record<string, P>;
  pinRemoved: string[];
  draw: string[] | null;
  drawAuto: boolean;
}

const ROOT = anchorUrl.replace(/tools\/rig\/editor_export\.py.*$/, '');
const WORK = `${ROOT}art/work/`;
const MARGIN = 80;
const PIN_R = 7;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv');
const ctx = cv.getContext('2d')!;

let data: EditorData | null = null;
let refImg: HTMLImageElement | null = null;
const imgs: Record<string, HTMLImageElement> = {};
const alphas: Record<string, ImageData> = {};
let cur: Record<string, M> = {};
let moved = new Set<string>();
let matrixRemoved = new Set<string>();
let pinDefs: PinDef[] = [];
let pinVals: Record<string, P> = {};
let pinMoved = new Set<string>();
let pinRemoved = new Set<string>();
let draw: string[] = [];
let drawChanged = false;
let drawAuto = false;
let selected: string | null = null;
let zoom = 1;

const params = new URLSearchParams(location.search);
const storeKey = (id: string) => `nxt-rig-lab:${id}`;
function loadSaved(id: string): Saved | null {
  try { const s = localStorage.getItem(storeKey(id)); return s ? JSON.parse(s) as Saved : null; } catch { return null; }
}
function save() {
  if (!data) return;
  const s: Saved = {
    moved: Object.fromEntries([...moved].map(b => [b, cur[b]!])),
    matrixRemoved: [...matrixRemoved],
    pins: Object.fromEntries([...pinMoved].map(k => [k, pinVals[k]!])),
    pinRemoved: [...pinRemoved],
    draw: drawChanged ? draw : null,
    drawAuto
  };
  try { localStorage.setItem(storeKey(data.hero), JSON.stringify(s)); } catch { /* bộ nhớ trình duyệt bị chặn: chỉ mất phần nhớ tạm */ }
}

// Toán ma trận (đồng dạng: co giãn đều, xoay, dời; quy ước như decompose của fit_reference.py)
const apply = (m: M, p: P): P => [m[0][0] * p[0] + m[0][1] * p[1] + m[0][2], m[1][0] * p[0] + m[1][1] * p[1] + m[1][2]];
function invApply(m: M, p: P): P {
  const [[a, b, tx], [c, d, ty]] = m;
  const det = a * d - b * c;
  const x = p[0] - tx, y = p[1] - ty;
  return [(d * x - b * y) / det, (-c * x + a * y) / det];
}
const angleOf = (m: M) => (Math.atan2(m[1][0], m[0][0]) * 180) / Math.PI;
const scaleOf = (m: M) => Math.hypot(m[0][0], m[1][0]);
function center(bone: string): P {
  const im = data!.images[data!.parts[bone]!.part]!;
  return apply(cur[bone]!, [im.w / 2, im.h / 2]);
}
function setSim(bone: string, cx: number, cy: number, angleDeg: number, s: number) {
  const im = data!.images[data!.parts[bone]!.part]!;
  const t = (angleDeg * Math.PI) / 180;
  const a = s * Math.cos(t), c = s * Math.sin(t), b = -c, d = a;
  const px = im.w / 2, py = im.h / 2;
  cur[bone] = [[a, b, cx - (a * px + b * py)], [c, d, cy - (c * px + d * py)]];
  moved.add(bone);
  matrixRemoved.delete(bone);
}
const same = (a: M, b: M) => a.every((r, i) => r.every((v, j) => Math.abs(v - b[i]![j]!) < 1e-6));
const clone = (m: M): M => [[...m[0]], [...m[1]]] as M;
const r2 = (v: number) => Math.round(v * 100) / 100;

// Nạp
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error(`không tải được ${url}`));
    im.src = url;
  });
}

async function loadIndex(): Promise<string[]> {
  try {
    const r = await fetch(`${WORK}_editor_index.json?t=${Date.now()}`);
    if (!r.ok) return [];
    return (await r.json()) as string[];
  } catch { return []; }
}

async function loadHero(id: string) {
  const base = `${WORK}${id}/editor/`;
  const bust = `?t=${Date.now()}`;
  const r = await fetch(`${base}editor.json${bust}`);
  if (!r.ok) throw new Error(`chưa có ${id}: chạy python tools/rig/editor_export.py ${id}`);
  const d = (await r.json()) as EditorData;
  refImg = await loadImage(`${base}${d.ref.file}${bust}`);
  for (const k of Object.keys(imgs)) delete imgs[k];
  for (const k of Object.keys(alphas)) delete alphas[k];
  await Promise.all(Object.entries(d.images).map(async ([name, im]) => {
    const el = await loadImage(`${base}${im.file}${bust}`);
    imgs[name] = el;
    const off = document.createElement('canvas');
    off.width = im.w; off.height = im.h;
    const o = off.getContext('2d')!;
    o.drawImage(el, 0, 0);
    alphas[name] = o.getImageData(0, 0, im.w, im.h);
  }));
  data = d;
  cur = Object.fromEntries(Object.entries(d.parts).map(([b, f]) => [b, clone(f.matrix)]));
  moved = new Set(); matrixRemoved = new Set(); pinMoved = new Set(); pinRemoved = new Set();
  draw = d.draw.length ? [...d.draw] : autoDraw(d);
  drawChanged = false; drawAuto = false; selected = null;
  buildPins(d);
  const s = loadSaved(id);
  if (s) {
    for (const [b, m] of Object.entries(s.moved)) if (cur[b]) { cur[b] = m; moved.add(b); }
    for (const b of s.matrixRemoved) matrixRemoved.add(b);
    for (const [k, p] of Object.entries(s.pins)) if (pinVals[k]) { pinVals[k] = p; pinMoved.add(k); }
    for (const k of s.pinRemoved) pinRemoved.add(k);
    if (s.draw) { draw = s.draw; drawChanged = true; }
    drawAuto = s.drawAuto;
  }
  params.set('id', id);
  history.replaceState(null, '', `?${params}`);
  layout();
  refreshPanels();
}

function autoDraw(d: EditorData): string[] {
  const order = ['backLeg', 'frontLeg', 'backArm', 'backFore', 'torso', 'head', 'frontArm', 'weapon', 'frontFore'];
  return order.filter(b => d.parts[b]);
}

function buildPins(d: EditorData) {
  const f = d.parts, rf = d.rigmap.fit as Record<string, unknown>;
  const pt = (v: unknown): P | undefined => (Array.isArray(v) && v.length === 2 ? [Number(v[0]), Number(v[1])] : undefined);
  const sub = (bone: string, k: string) => pt((rf[bone] as Record<string, unknown> | undefined)?.[k]);
  const hasWeapon = !!d.images.weapon;
  const defs: PinDef[] = [];
  if (hasWeapon) {
    defs.push({ key: 'hand', label: 'Bàn tay trên cán', color: '#e05a4a', def: f.weapon?.hand, forced: pt(rf.hand) });
    defs.push({ key: 'shoulder', label: 'Vai tay cầm vũ khí', color: '#f2f2f2', def: f.frontArm?.joint, forced: pt(rf.shoulder) });
    defs.push({ key: 'elbow', label: 'Khuỷu tay cầm vũ khí', color: '#c9c9c9', def: f.frontFore?.joint, forced: pt(rf.elbow) });
  }
  defs.push({ key: 'back_shoulder', label: 'Vai tay buông', color: '#8ec3e6', def: f.backArm?.joint, forced: pt(rf.back_shoulder) });
  const free: [string, string][] = hasWeapon ? [['backArm', 'backFore']] : [['backArm', 'backFore'], ['frontArm', 'frontFore']];
  for (const [up, fore] of free) {
    const name = up === 'backArm' ? 'tay buông' : 'tay phải';
    defs.push({ key: `${up}.elbow_at`, label: `Khuỷu ${name} (ghim)`, color: '#7fd1a8', def: f[fore]?.joint, forced: sub(up, 'elbow_at') });
    defs.push({ key: `${up}.tip_at`, label: `Mút nắm đấm ${name} (ghim)`, color: '#e8c35a', def: f[fore]?.tip, forced: sub(up, 'tip_at') });
  }
  pinDefs = defs.filter(p => p.def || p.forced);
  pinVals = Object.fromEntries(pinDefs.map(p => [p.key, [...(p.forced ?? p.def)!] as P]));
}

// Vẽ
function layout() {
  if (!data) return;
  const zsel = $<HTMLSelectElement>('zoom').value;
  const W = data.ref.w + MARGIN * 2, H = data.ref.h + MARGIN * 2;
  if (zsel === 'fit') {
    const st = $('stage');
    // Khung chưa có kích thước (lúc trang vừa dựng) thì giữ 0,5 để không ra cỡ âm.
    const fitZoom = Math.min((st.clientWidth - 24) / W, (st.clientHeight - 24) / H);
    zoom = fitZoom > 0.05 ? fitZoom : 0.5;
  } else zoom = Number(zsel);
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(W * zoom * dpr); cv.height = Math.round(H * zoom * dpr);
  cv.style.width = `${Math.round(W * zoom)}px`; cv.style.height = `${Math.round(H * zoom)}px`;
  render();
}

function visibleDraw(): string[] {
  if (!data) return [];
  const showArms = $<HTMLInputElement>('showArms').checked;
  const list = draw.filter(b => data!.parts[b]);
  for (const b of Object.keys(data.parts)) if (!list.includes(b)) list.push(b);
  return list.filter(b => showArms || !data!.arms.includes(b));
}

function drawPart(bone: string) {
  const f = data!.parts[bone]!, im = imgs[f.part], info = data!.images[f.part];
  if (!im || !info) return;
  const m = cur[bone]!;
  ctx.save();
  ctx.transform(m[0][0], m[1][0], m[0][1], m[1][1], m[0][2], m[1][2]);
  if (f.rows) {
    const r0 = Math.max(0, Math.round(f.rows[0])), r1 = Math.min(info.h, Math.round(f.rows[1]));
    if (r1 > r0) ctx.drawImage(im, 0, r0, info.w, r1 - r0, 0, r0, info.w, r1 - r0);
  } else ctx.drawImage(im, 0, 0);
  ctx.restore();
}

function render() {
  if (!data || !refImg) return;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = $<HTMLSelectElement>('bg').value;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * zoom * MARGIN, dpr * zoom * MARGIN);
  const mode = $<HTMLSelectElement>('mode').value;
  const refAlpha = Number($<HTMLInputElement>('refAlpha').value) / 100;
  // Khung hình mẫu.
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 1 / zoom;
  ctx.strokeRect(0, 0, data.ref.w, data.ref.h);
  if (mode === 'ref') {
    ctx.drawImage(refImg, 0, 0);
  } else if (mode === 'diff') {
    ctx.drawImage(refImg, 0, 0);
    ctx.globalCompositeOperation = 'difference';
    for (const b of visibleDraw()) drawPart(b);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    for (const b of visibleDraw()) drawPart(b);
    if (mode === 'over' && refAlpha > 0) {
      ctx.globalAlpha = refAlpha;
      ctx.drawImage(refImg, 0, 0);
      ctx.globalAlpha = 1;
    }
  }
  if (selected && $<HTMLInputElement>('showOutline').checked) outline(selected);
  if ($<HTMLInputElement>('showPins').checked) drawPins();
}

function outline(bone: string) {
  const f = data!.parts[bone]!, info = data!.images[f.part]!;
  const r0 = f.rows ? f.rows[0] : 0, r1 = f.rows ? f.rows[1] : info.h;
  const m = cur[bone]!;
  const q = [[0, r0], [info.w, r0], [info.w, r1], [0, r1]].map(p => apply(m, p as P));
  ctx.save();
  ctx.setLineDash([6 / zoom, 4 / zoom]);
  ctx.strokeStyle = moved.has(bone) ? '#e2a35c' : '#7fb8a4';
  ctx.lineWidth = 2 / zoom;
  ctx.beginPath();
  q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  ctx.stroke();
  const c = center(bone);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(c[0], c[1], 3 / zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPins() {
  ctx.save();
  ctx.font = `${12 / zoom}px system-ui, sans-serif`;
  for (const p of pinDefs) {
    const v = pinVals[p.key]!;
    const on = (pinMoved.has(p.key) || !!p.forced) && !pinRemoved.has(p.key);
    ctx.beginPath();
    ctx.arc(v[0], v[1], PIN_R / zoom, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = on ? 1 : 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = (on ? 2.5 : 1.5) / zoom;
    ctx.strokeStyle = on ? '#e2a35c' : '#111';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3 / zoom;
    const tx = v[0] + (PIN_R + 3) / zoom, ty = v[1] - (PIN_R + 2) / zoom;
    ctx.strokeText(p.label, tx, ty);
    ctx.fillText(p.label, tx, ty);
  }
  ctx.restore();
}

// Bảng bên
function refreshPanels() {
  refreshSel();
  refreshPins();
  refreshDraw();
  refreshPatch();
  save();
}

function refreshSel() {
  const box = $('sel'), ctl = $('selCtl');
  if (!data || !selected) { box.textContent = 'Bấm vào một mảnh trên hình.'; ctl.hidden = true; return; }
  const f = data.parts[selected]!;
  const whole = data.whole.includes(selected);
  box.textContent = `${selected} (mảnh ${f.part}), dò bằng ${f.method ?? 'không rõ'}${moved.has(selected) ? ', đã dời tay' : ''}${whole ? '' : '. Tay: chỉnh bằng ghim'}`;
  ctl.hidden = !whole;
  if (whole) {
    const c = center(selected), m = cur[selected]!;
    $<HTMLInputElement>('fx').value = String(r2(c[0]));
    $<HTMLInputElement>('fy').value = String(r2(c[1]));
    $<HTMLInputElement>('fa').value = String(r2(angleOf(m)));
    $<HTMLInputElement>('fs').value = String(Math.round(scaleOf(m) * 10000) / 10000);
  }
}

function refreshPins() {
  const box = $('pins');
  box.innerHTML = '';
  if (!pinDefs.length) { box.innerHTML = '<div class="muted">Tướng này không có khớp để ghim.</div>'; return; }
  for (const p of pinDefs) {
    const v = pinVals[p.key]!;
    const on = (pinMoved.has(p.key) || !!p.forced) && !pinRemoved.has(p.key);
    const row = document.createElement('div');
    row.className = `pin${on ? ' forced' : ''}`;
    row.innerHTML = `<span class="dot" style="background:${p.color}"></span><span class="name"></span><span class="val">${Math.round(v[0])}, ${Math.round(v[1])}</span>`;
    row.querySelector('.name')!.textContent = p.label + (on ? ' (ép)' : '');
    if (on) {
      const b = document.createElement('button');
      b.textContent = 'Bỏ ép';
      b.onclick = () => {
        pinMoved.delete(p.key);
        if (p.forced) pinRemoved.add(p.key);
        pinVals[p.key] = [...(p.def ?? p.forced)!] as P;
        render(); refreshPanels();
      };
      row.append(b);
    }
    box.append(row);
  }
}

function refreshDraw() {
  const ol = $('draw');
  ol.innerHTML = '';
  draw.forEach((b, i) => {
    const li = document.createElement('li');
    if (b === selected) li.className = 'sel';
    const name = document.createElement('span');
    name.textContent = b;
    name.onclick = () => { selected = data?.parts[b] ? b : null; render(); refreshPanels(); };
    const up = document.createElement('button'); up.textContent = 'Lên';
    const dn = document.createElement('button'); dn.textContent = 'Xuống';
    up.disabled = i === draw.length - 1; dn.disabled = i === 0;
    up.onclick = () => moveDraw(i, 1);
    dn.onclick = () => moveDraw(i, -1);
    li.append(name, dn, up);
    ol.append(li);
  });
}

function moveDraw(i: number, dir: number) {
  const j = i + dir;
  if (j < 0 || j >= draw.length) return;
  [draw[i], draw[j]] = [draw[j]!, draw[i]!];
  drawChanged = true; drawAuto = false;
  render(); refreshPanels();
}

function buildPatch(): Record<string, unknown> {
  const fit: Record<string, unknown> = {};
  const sub = (bone: string) => (fit[bone] ??= {}) as Record<string, unknown>;
  for (const b of moved) {
    const m = cur[b]!;
    if (same(m, data!.parts[b]!.matrix) && !matrixRemoved.has(b)) continue;
    sub(b).matrix = m.map(r => r.map(v => Math.round(v * 100000) / 100000));
  }
  for (const b of matrixRemoved) sub(b).matrix = null;
  const pinned = new Map<string, Set<string>>();   // tay ghim hai mốc: dời một mốc thì ghi cả hai
  for (const k of pinMoved) {
    const v = pinVals[k]!.map(r2) as P;
    if (k.includes('.')) {
      const [up] = k.split('.') as [string, string];
      if (!pinned.has(up)) pinned.set(up, new Set());
      pinned.get(up)!.add(k);
    } else fit[k] = v;
  }
  for (const up of pinned.keys()) {
    for (const k of [`${up}.elbow_at`, `${up}.tip_at`]) {
      const v = pinVals[k];
      if (v) sub(up)[k.split('.')[1]!] = v.map(r2);
    }
  }
  for (const k of pinRemoved) {
    if (pinMoved.has(k)) continue;
    if (k.includes('.')) { const [up, kk] = k.split('.') as [string, string]; sub(up)[kk] = null; }
    else fit[k] = null;
  }
  const patch: Record<string, unknown> = {};
  if (Object.keys(fit).length) patch.fit = fit;
  if (drawChanged) patch.draw = draw;
  else if (drawAuto && data!.drawForced) patch.draw = null;
  return patch;
}

function refreshPatch() {
  if (!data) return;
  const patch = buildPatch();
  const empty = !Object.keys(patch).length;
  $('patch').textContent = empty ? 'Chưa sửa gì.' : JSON.stringify(patch, null, 1);
  const id = data.hero;
  $('cmds').textContent = [
    `python tools/rig/editor_apply.py ${id} <file tải về>`,
    `python tools/rig/fit_reference.py ${id}`,
    `python tools/rig/build_rig.py ${id}`,
    `python tools/rig/editor_export.py ${id}`,
    'rồi bấm Nạp lại, soát compare.png, poses.png, seams.png'
  ].join('\n');
}

// Chuột, phím
function toRef(ev: PointerEvent): P {
  const r = cv.getBoundingClientRect();
  return [(ev.clientX - r.left) / zoom - MARGIN, (ev.clientY - r.top) / zoom - MARGIN];
}

function hitPin(p: P): string | null {
  if (!$<HTMLInputElement>('showPins').checked) return null;
  for (const d of pinDefs) {
    const v = pinVals[d.key]!;
    if (Math.hypot(v[0] - p[0], v[1] - p[1]) <= (PIN_R + 3) / zoom) return d.key;
  }
  return null;
}

function hitPart(p: P): string | null {
  const list = visibleDraw();
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i]!, f = data!.parts[b]!, a = alphas[f.part], info = data!.images[f.part];
    if (!a || !info) continue;
    const [u, v] = invApply(cur[b]!, p);
    const x = Math.floor(u), y = Math.floor(v);
    if (x < 0 || y < 0 || x >= info.w || y >= info.h) continue;
    if (f.rows && (y < f.rows[0] || y >= f.rows[1])) continue;
    if (a.data[(y * info.w + x) * 4 + 3]! > 40) return b;
  }
  return null;
}

let drag: { kind: 'pin' | 'part'; key: string; last: P } | null = null;

cv.addEventListener('pointerdown', ev => {
  if (!data) return;
  const p = toRef(ev);
  const pin = hitPin(p);
  if (pin) { drag = { kind: 'pin', key: pin, last: p }; cv.setPointerCapture(ev.pointerId); return; }
  const b = hitPart(p);
  selected = b;
  if (b && data.whole.includes(b)) { drag = { kind: 'part', key: b, last: p }; cv.setPointerCapture(ev.pointerId); }
  render(); refreshPanels();
});
cv.addEventListener('pointermove', ev => {
  if (!drag || !data) return;
  const p = toRef(ev);
  const dx = p[0] - drag.last[0], dy = p[1] - drag.last[1];
  drag.last = p;
  if (drag.kind === 'pin') {
    const v = pinVals[drag.key]!;
    pinVals[drag.key] = [v[0] + dx, v[1] + dy];
    pinMoved.add(drag.key); pinRemoved.delete(drag.key);
  } else {
    const m = cur[drag.key]!;
    m[0][2] += dx; m[1][2] += dy;
    moved.add(drag.key); matrixRemoved.delete(drag.key);
  }
  render();
});
const endDrag = () => { if (drag) { drag = null; refreshPanels(); } };
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);

window.addEventListener('keydown', ev => {
  if (!data || !selected || !data.whole.includes(selected)) return;
  const tag = (ev.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const big = ev.shiftKey;
  const c = center(selected), m = cur[selected]!;
  let a = angleOf(m), s = scaleOf(m), x = c[0], y = c[1];
  const step = big ? 10 : 1;
  switch (ev.key) {
    case 'ArrowLeft': x -= step; break;
    case 'ArrowRight': x += step; break;
    case 'ArrowUp': y -= step; break;
    case 'ArrowDown': y += step; break;
    case 'q': case 'Q': a -= big ? 5 : 0.5; break;
    case 'e': case 'E': a += big ? 5 : 0.5; break;
    case 'z': case 'Z': s *= big ? 0.95 : 0.995; break;
    case 'x': case 'X': s *= big ? 1.05 : 1.005; break;
    default: return;
  }
  ev.preventDefault();
  setSim(selected, x, y, a, s);
  render(); refreshPanels();
});

for (const id of ['fx', 'fy', 'fa', 'fs']) {
  $<HTMLInputElement>(id).addEventListener('change', () => {
    if (!selected) return;
    const n = (k: string) => Number($<HTMLInputElement>(k).value);
    if ([n('fx'), n('fy'), n('fa'), n('fs')].some(v => !Number.isFinite(v)) || n('fs') <= 0) { refreshSel(); return; }
    setSim(selected, n('fx'), n('fy'), n('fa'), n('fs'));
    render(); refreshPanels();
  });
}

$('resetPart').onclick = () => {
  if (!data || !selected) return;
  cur[selected] = clone(data.parts[selected]!.matrix);
  moved.delete(selected);
  // Mảnh đang được ép bằng "matrix" trong rig-map: về vị trí dò nghĩa là bỏ khóa đó, chạy lại fit_reference.py để dò lại.
  const forced = (data.rigmap.fit[selected] as Record<string, unknown> | undefined)?.matrix;
  if (forced) matrixRemoved.add(selected);
  render(); refreshPanels();
};

$('drawAuto').onclick = () => {
  if (!data) return;
  draw = data.draw.length && !data.drawForced ? [...data.draw] : autoDraw(data);
  drawChanged = false; drawAuto = true;
  render(); refreshPanels();
};

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(buildPatch(), null, 1)); $('copy').textContent = 'Đã chép'; } catch { $('copy').textContent = 'Không chép được'; }
  setTimeout(() => { $('copy').textContent = 'Chép'; }, 1500);
};
$('download').onclick = () => {
  if (!data) return;
  const blob = new Blob([JSON.stringify(buildPatch(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${data.hero}.rig-edit.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('clear').onclick = () => {
  if (!data) return;
  try { localStorage.removeItem(storeKey(data.hero)); } catch { /* bỏ qua */ }
  void loadHero(data.hero);
};

for (const id of ['mode', 'refAlpha', 'bg', 'showArms', 'showPins', 'showOutline']) $(id).addEventListener('input', () => render());
$('zoom').addEventListener('change', layout);
window.addEventListener('resize', () => { if ($<HTMLSelectElement>('zoom').value === 'fit') layout(); });
$('reload').onclick = () => { if (data) void loadHero(data.hero).catch(showError); };
$<HTMLSelectElement>('hero').addEventListener('change', ev => { void loadHero((ev.target as HTMLSelectElement).value).catch(showError); });

function showError(e: unknown) {
  $('sel').textContent = e instanceof Error ? e.message : String(e);
}

async function boot() {
  const ids = await loadIndex();
  const want = params.get('id') ?? ids[0];
  const sel = $<HTMLSelectElement>('hero');
  const all = want && !ids.includes(want) ? [want, ...ids] : ids;
  sel.innerHTML = all.map(id => `<option value="${id}">${id}</option>`).join('');
  if (!want) { showError(new Error('Chưa xuất tướng nào: chạy python tools/rig/editor_export.py <id>')); return; }
  sel.value = want;
  await loadHero(want).catch(showError);
}
void boot();

// Cho công cụ kiểm thử đọc trạng thái.
(window as unknown as { __rigLab: unknown }).__rigLab = { patch: () => (data ? buildPatch() : null), get hero() { return data?.hero; } };
