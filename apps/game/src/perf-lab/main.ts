// Trang đo hiệu năng (http://localhost:5296/perf.html, cấu hình "p25-perf"): ba cảnh của ngân sách
// quy tắc mục 11, chạy bằng đúng code của game (getApp, BattleView có đạo diễn và nền chương, CardReveal),
// HUD luôn bật (battle/perf.ts). Công cụ tools/perf/run.mjs mở trang này dưới Chrome headless có bóp CPU, gọi
// window.__perfLab.run() rồi đọc kết quả.
// Query:
//   scene=battle|defense|gacha   cảnh (mặc định battle)
//     battle   trận 5v5 thật (preset "lat-keo": ải 19, 10 tướng có rig, nhiều tuyệt kỹ có dải
//              chân dung, bloom, zoom blur, shockwave). Cột "tuyệt kỹ" là các khung có filter toàn màn hình đang bật.
//     defense  Giữ Cổng ác mộng, sóng dồn sát nhau (every) để từ giây 20 tới 40 trên sân 17 đến 26 đơn vị (5 tướng, còn lại
//              là quái). Cột "đông" là các khung có từ 16 đơn vị trở lên. Mặc định dừng đo ở giây 45 (max).
//     gacha    chiêu mộ 10 thẻ có 2 SSR (cut-in), bay vào, Lật Hết, chờ cut-in tự tắt.
//   q=high|auto|low    chất lượng trận (mặc định high: không tự hạ, đo đúng chi phí gốc; auto như game)
//   speed=1|2|3        tốc độ trận (mặc định 1)
//   seed=N             hạt giống trận (battle mặc định 24 như preset, defense 7)
//   every=3.5          defense: giây giữa hai sóng (game thật 12)
//   lv=36              defense: cấp tướng ta
//   max=120            giây đo tối đa (defense mặc định 45)
//   team=a,b,c foe=x,y  battle: đội ta, đội địch tùy chọn thay preset (heroId cách nhau dấu phẩy); foe trống thì giữ địch preset
//   star=10 lv=40 tc=3  battle với team=: sao, cấp, bậc Siêu Việt của đội ta (tc 0 là chưa Siêu Việt; UR có tc là Thiên Mệnh)
//   auto=1             tự chạy khi nạp xong (mở tay trên điện thoại)
//   warm=0             không làm nóng shader, không tải sẵn texture lúc dựng trận (để so trước và sau)
//   filters=0          tắt filter toàn màn hình (bloom, zoom blur, shockwave) để đo phần chúng tốn
//   fixes=0            tắt mọi bản sửa của perf-pass (đo bản trước trên cùng bản build)
//   depth=0            ghi zIndex = y mỗi khung như cũ
//   icons=0            icon trạng thái vẽ bằng Graphics như cũ
//   ultfont=0          cài font tên chiêu cho mọi tướng lúc dựng trận như cũ
//   bones=0            mảnh rối đặt bằng setFromMatrix như cũ (không ghi thẳng ma trận cục bộ)
//   groups=0           không tách lớp hiệu ứng, lớp tướng thành render group riêng
// window.__perfLab: state, run(), probe() (đếm đơn vị trên sân bằng sim không vẽ).
import gsap from 'gsap';
import { content, gateBattle, stageDef } from '@nxt/data';
import { Battle } from '@nxt/sim';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { UPDATE_PRIORITY } from 'pixi.js';
import type { Application } from 'pixi.js';
import { getApp, loadBattleBg } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { perfFlags, setBattlePrefs, startPerf } from '../battle/perf';
import type { PerfHandle, Quality } from '../battle/perf';
import { BattleDirector } from '../battle/director';
import { loadGateArt } from '../battle/Gate';
import { loadGateDebris } from '../battle/vfx/gateArt';
import { audio } from '../audio';
import { CardReveal } from '../summon/CardReveal';
import type { RevealCard } from '../summon/CardReveal';
import { splashManifest } from '../summon/assets';
import { preloadHeroes } from '../assets/preload';
import * as rigs from '../battle/puppet/rigs';

type Scene = 'battle' | 'defense' | 'gacha';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
const scene: Scene = (['battle', 'defense', 'gacha'] as const).find(s => s === q.get('scene')) ?? 'battle';
const quality: Quality = (['high', 'auto', 'low'] as const).find(s => s === q.get('q')) ?? 'high';
const speed = Math.max(1, Math.min(3, Math.round(num('speed', 1))));
setBattlePrefs({ quality, skipCutin: false });
// fixes=0 tắt mọi bản sửa của perf-pass (bản "trước" trên cùng bản build), từng cờ riêng tắt một bản sửa.
const fixOn = (k: string) => q.get('fixes') !== '0' && q.get(k) !== '0';
perfFlags.warmFilters = perfFlags.warmTextures = fixOn('warm');
perfFlags.renderGroups = fixOn('groups');
perfFlags.directBones = fixOn('bones');
perfFlags.lazyDepth = fixOn('depth');
perfFlags.bakeIcons = fixOn('icons');
perfFlags.ultFontBattle = fixOn('ultfont');
perfFlags.noFilters = q.get('filters') === '0';

const stageEl = document.getElementById('stage')!;
const hudEl = document.getElementById('hud')!;
const statusEl = document.getElementById('status')!;
if (q.get('shot') === '1') document.body.classList.add('shot');

// Đội hình

const FRONT = new Set(['tank', 'warrior']);
const MID = new Set(['assassin', 'control']);

/** Đội từ chuỗi "heroId,heroId", xếp ô theo vai như clip/main.ts. */
function team(spec: string, star: number, level: number, taken: number[] = []): UnitInput[] {
  const free = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (const c of taken) free.delete(c);
  return spec.split(',').filter(id => content.heroes[id]).map(heroId => {
    const role = content.heroes[heroId]!.role;
    const prefer = FRONT.has(role) ? [1, 0, 2, 4, 3, 5] : MID.has(role) ? [4, 3, 5, 1, 0, 2] : [7, 6, 8, 4, 3, 5];
    const cell = prefer.find(x => free.has(x)) ?? [...free][0]!;
    free.delete(cell);
    return { heroId, star, level, cell };
  });
}

/** Preset "lat-keo": ải 19, đội ta và địch đều là tướng đã dựng rig. */
const LAT_KEO = { stage: 19, team: 'thanh_giong,tru_bat_gioi,chu_du,luu_bi,gia_cat_luong', foe: 'lu_bo,tao_thao,duong_tang,thanh_giong,chu_du', star: 2, lv: 9, seed: 24 };

function battleInput(): { input: BattleInput; bg: string } {
  const st = stageDef(LAT_KEO.stage);
  const bosses = st.team.units.filter(u => u.boss);
  const custom = q.get('team');
  const tc = num('tc', 0);
  const left = custom
    ? team(custom, num('star', 10), num('lv', 40)).map(u => (tc > 0 ? { ...u, transcend: tc } : u))
    : team(LAT_KEO.team, LAT_KEO.star, LAT_KEO.lv);
  const foe = q.get('foe');
  if (custom && foe) {
    return { input: { seed: num('seed', LAT_KEO.seed), left: { units: left }, right: { units: team(foe, st.enemyStar, num('foelv', 46)) } }, bg: st.chapter.bg };
  }
  return {
    input: {
      seed: num('seed', LAT_KEO.seed),
      left: { units: left },
      right: { units: [...bosses, ...team(LAT_KEO.foe, st.enemyStar, st.enemyLevel, bosses.map(b => b.cell))] }
    },
    bg: st.chapter.bg
  };
}

/** Giữ Cổng ác mộng ải 60, sóng thật của gate.json nhưng dồn sát (every giây) cho sân đông như sóng cuối. */
function defenseInput(): { input: BattleInput; bg: string } {
  const def = gateBattle('nightmare', 60, 0)!;
  const every = num('every', 3.5);
  const waves = def.waves.map((w, i) => ({ ...w, at: 2 + i * every }));
  const lv = num('lv', 36);
  return {
    input: {
      seed: num('seed', 7), mode: 'defense', gate: { hp: def.gate.hp * 3 }, waves, maxTime: 2 + waves.length * every + 30,
      left: { units: team('lu_bo,tru_bat_gioi,thanh_giong,chu_du,luu_bi', 4, lv) }, right: { units: [] }
    },
    bg: def.bg
  };
}

/** Đơn vị đang sống trên sân (bỏ Cổng), không cấp phát. */
function aliveOf(b: Battle) {
  let n = 0;
  for (const u of b.units) if (u.alive && !u.gate) n++;
  return n;
}

/** Chạy sim không vẽ, đếm đơn vị trên sân theo từng giây: để chọn every và lv sao cho sân có khoảng 18 đơn vị. */
function probe() {
  const { input } = scene === 'defense' ? defenseInput() : battleInput();
  const b = new Battle(input, content);
  const perSec: number[] = [];
  let next = 0;
  while (!b.done) {
    b.step();
    if (b.time >= next) { perSec.push(aliveOf(b)); next += 1; }
  }
  return { duration: Math.round(b.time * 10) / 10, winner: b.winner, peak: Math.max(...perSec), perSec };
}

// Ghi từng khung

/** Một khung: thời gian khung, draw call, hạt sống, đơn vị trên sân, có filter toàn màn hình (cửa sổ tuyệt kỹ). */
interface Rec { ms: Float32Array; js: Float32Array; gpu: Float32Array; draws: Uint16Array; parts: Uint16Array; units: Uint8Array; ult: Uint8Array; n: number }
const CAP = 20000;
const CROWD = 16;
const rec: Rec = { ms: new Float32Array(CAP), js: new Float32Array(CAP), gpu: new Float32Array(CAP), draws: new Uint16Array(CAP), parts: new Uint16Array(CAP), units: new Uint8Array(CAP), ult: new Uint8Array(CAP), n: 0 };

interface Stat { frames: number; fps: number; p50: number; p95: number; p99: number; max: number; slow: number; drawAvg: number; drawMax: number }
function stat(sel: (i: number) => boolean): Stat | null {
  const v: number[] = [];
  let d = 0, dm = 0, total = 0, slow = 0;
  for (let i = 0; i < rec.n; i++) {
    if (!sel(i)) continue;
    const ms = rec.ms[i]!;
    v.push(ms); total += ms; d += rec.draws[i]!; dm = Math.max(dm, rec.draws[i]!);
    if (ms > 20) slow++;
  }
  if (!v.length) return null;
  v.sort((a, b) => a - b);
  const at = (p: number) => v[Math.min(v.length - 1, Math.floor(v.length * p))]!;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    frames: v.length, fps: r1((v.length * 1000) / total), p50: r1(at(0.5)), p95: r1(at(0.95)), p99: r1(at(0.99)), max: r1(v[v.length - 1]!),
    slow, drawAvg: r1(d / v.length), drawMax: dm
  };
}

export interface LabResult {
  scene: Scene;
  quality: Quality;
  seconds: number;
  all: Stat | null;
  /** Chỉ các khung có filter toàn màn hình bật (cửa sổ tuyệt kỹ, cut-in SSR). */
  ult: Stat | null;
  /** Chỉ các khung có từ CROWD đơn vị trên sân trở lên (Giữ Cổng đông). */
  crowd: Stat | null;
  particlesPeak: number;
  particlesAvg: number;
  dropped: number;
  unitsPeak: number;
  unitsAvg: number;
  heapPeakMB: number;
  heapEndMB: number;
  tweensPeak: number;
  resolution: number;
  canvas: string;
  /** Bậc tự hạ của chất lượng Tự động lúc hết (0 là chưa hạ). */
  level: number;
  /** 8 khung dài nhất: giây từ lúc bắt đầu đo, ms, draw call, hạt, có filter toàn màn hình. */
  worst: Array<{ at: number; ms: number; js: number; render: number; draws: number; parts: number; ult: boolean }>;
  /** Thời gian JS trung bình mỗi khung: update (ticker trước render) và render (dựng lệnh vẽ của Pixi), ms. */
  jsAvg: number;
  renderAvg: number;
  jsP95: number;
  renderP95: number;
  /** Công việc JS mỗi khung (update cộng render): p50, p95, p99. Ít phụ thuộc lịch của hệ điều hành hơn thời gian khung. */
  workP50: number;
  workP95: number;
  workP99: number;
  detail?: string;
}

const state: { phase: 'loading' | 'ready' | 'running' | 'done' | 'error'; error?: string; result?: LabResult } = { phase: 'loading' };
const heapMB = () => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const setStatus = (s: string) => { statusEl.textContent = s; };

audio.init();
const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();

let perf: PerfHandle | null = null;
let heapPeak = 0, tweensPeak = 0, sampleAcc = 0;
let probeFrame: (() => { parts: number; units: number; ult: boolean }) | null = null;

function startRecording() {
  rec.n = 0; heapPeak = 0; tweensPeak = 0; sampleAcc = 0; renderMs = 0;
  perf?.reset();
}

// Đồng hồ trong khung: mốc đầu ticker (ưu tiên cao nhất), mốc trước render (thấp, trước lượt render của Application ở LOW),
// và bọc renderer.render để đo riêng phần dựng lệnh vẽ. Khung dài mà js và render nhỏ là chờ GPU, GC hay trình duyệt.
let frameStart = 0, jsMs = 0, renderMs = 0;
app.ticker.add(() => { frameStart = performance.now(); }, null, UPDATE_PRIORITY.INTERACTION + 1);
app.ticker.add(() => { jsMs = performance.now() - frameStart; }, null, UPDATE_PRIORITY.LOW + 1);
{
  const r = app.renderer as unknown as { render: (...a: unknown[]) => unknown };
  const orig = r.render.bind(r);
  r.render = (...a: unknown[]) => { const t = performance.now(); const out = orig(...a); renderMs += performance.now() - t; return out; };
}

/** Chạy sau tick của perf.ts (cùng mức ưu tiên, thêm sau) nên lastDraws là draw call của khung vừa vẽ; jsMs, renderMs
 *  là của khung trước (render chạy sau mọi ticker thường). */
app.ticker.add(t => {
  if (state.phase !== 'running' || !probeFrame || rec.n >= CAP) return;
  const i = rec.n++;
  const f = probeFrame();
  rec.ms[i] = t.deltaMS;
  rec.js[i] = jsMs; rec.gpu[i] = renderMs; renderMs = 0;
  rec.draws[i] = perf?.lastDraws() ?? 0;
  rec.parts[i] = f.parts;
  rec.units[i] = f.units;
  rec.ult[i] = f.ult ? 1 : 0;
  sampleAcc += t.deltaMS;
  if (sampleAcc >= 250) {
    sampleAcc = 0;
    heapPeak = Math.max(heapPeak, heapMB());
    tweensPeak = Math.max(tweensPeak, gsap.globalTimeline.getChildren(true, true, false).length);
  }
});

const avgOf = (a: Float32Array) => { let t = 0; for (let i = 0; i < rec.n; i++) t += a[i]!; return rec.n ? t / rec.n : 0; };
const p95Of = (a: Float32Array) => { const v = Array.from(a.subarray(0, rec.n)).sort((x, y) => x - y); return v.length ? v[Math.floor(v.length * 0.95)]! : 0; };

function work(p: number) {
  const v: number[] = [];
  for (let i = 0; i < rec.n; i++) v.push(rec.js[i]! + rec.gpu[i]!);
  v.sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))]! : 0;
}

function finish(detail = ''): LabResult {
  let pSum = 0, pPeak = 0, uSum = 0, uPeak = 0;
  for (let i = 0; i < rec.n; i++) { pSum += rec.parts[i]!; pPeak = Math.max(pPeak, rec.parts[i]!); uSum += rec.units[i]!; uPeak = Math.max(uPeak, rec.units[i]!); }
  let total = 0;
  for (let i = 0; i < rec.n; i++) total += rec.ms[i]!;
  const s = perf!.summary();
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const idx = Array.from({ length: rec.n }, (_, i) => i).sort((a, b) => rec.ms[b]! - rec.ms[a]!).slice(0, 8);
  let acc = 0;
  const atOf: number[] = [];
  for (let i = 0; i < rec.n; i++) { acc += rec.ms[i]!; atOf.push(acc); }
  const worst = idx.map(i => ({ at: r1(atOf[i]! / 1000), ms: r1(rec.ms[i]!), js: r1(rec.js[i]!), render: r1(rec.gpu[i]!), draws: rec.draws[i]!, parts: rec.parts[i]!, ult: rec.ult[i] === 1 }));
  return {
    scene, quality, seconds: r1(total / 1000), all: stat(() => true), ult: stat(i => rec.ult[i] === 1), crowd: stat(i => rec.units[i]! >= CROWD),
    particlesPeak: pPeak, particlesAvg: r1(rec.n ? pSum / rec.n : 0), dropped: 0,
    unitsPeak: uPeak, unitsAvg: r1(rec.n ? uSum / rec.n : 0),
    heapPeakMB: r1(heapPeak), heapEndMB: r1(heapMB()), tweensPeak,
    resolution: app.renderer.resolution, canvas: `${app.canvas.width}x${app.canvas.height}`, level: s.level, worst,
    jsAvg: r1(avgOf(rec.js)), renderAvg: r1(avgOf(rec.gpu)), jsP95: r1(p95Of(rec.js)), renderP95: r1(p95Of(rec.gpu)),
    workP50: r1(work(0.5)), workP95: r1(work(0.95)), workP99: r1(work(0.99)), detail
  };
}

// Cảnh trận (battle, defense)

/**
 * Nạp rig của mọi tướng trong trận trước khi dựng, như màn trận của game (rig nạp lười theo tướng qua
 * preloadHeroes). Có ensureRigs trong rigs.ts thì gọi luôn, để trang đo không đo nhầm lúc rig còn đang nạp giữa trận.
 */
async function loadHeroes(ids: string[]) {
  await preloadHeroes(ids);
  const ensure = (rigs as unknown as { ensureRigs?: (ids: string[]) => Promise<void> }).ensureRigs;
  if (ensure) await ensure(ids);
}

async function runBattle(): Promise<LabResult> {
  const { input, bg } = scene === 'defense' ? defenseInput() : battleInput();
  const ids = [...input.left.units, ...input.right.units, ...(input.waves ?? []).flatMap(w => w.units)].map(u => u.heroId);
  await loadHeroes([...new Set(ids)]);
  await Promise.all([loadBattleBg(bg), scene === 'defense' ? loadGateArt() : null, scene === 'defense' ? loadGateDebris() : null, Promise.race([audio.preload(), sleep(8000)])]);
  let ended = false;
  const dir = new BattleDirector({ theater: false, camera: false, caption: { mode: scene === 'defense' ? 'gate' : 'campaign' }, seed: input.seed });
  const v = new BattleView(app, input, content, {
    bg, director: dir, ...(scene === 'defense' ? { mode: 'defense' as const } : {}),
    onEnd: () => { ended = true; }
  });
  v.setSpeed(speed);
  (window as unknown as { __battle?: BattleView }).__battle = v;
  probeFrame = () => {
    const st = v.labStats();
    return { parts: st.particles, units: aliveOf(v.battle), ult: st.filters.bloom || st.filters.zoom || st.filters.shock };
  };
  void v.run();
  // Bỏ khung dựng trận (nạp, biên dịch shader của khung đầu): đo từ giây thứ nhất.
  await sleep(1000);
  startRecording();
  state.phase = 'running';
  const limit = performance.now() + num('max', scene === 'defense' ? 45 : 120) * 1000;
  while (!ended && performance.now() < limit) await sleep(100);
  await sleep(600);
  state.phase = 'done';
  const st = v.labStats();
  const res = finish(`trận ${v.battle.time.toFixed(1)} s, ${v.battle.winner === 0 ? 'ta thắng' : v.battle.winner === 1 ? 'địch thắng' : 'chưa xong'}`);
  res.dropped = st.dropped;
  probeFrame = null;
  // Rời trận như màn trận của game: hủy BattleView, chờ vài khung để bắt cảnh báo Pixi lúc hủy (BindGroup, tween trỏ vào
  // hình đã hủy; tools/perf/run.mjs ghi lại cảnh báo của trang).
  v.destroy();
  await sleep(500);
  return res;
}

// Cảnh gacha

/** 10 thẻ cố định: 2 SSR (một có tranh ngầu nếu có), 2 SR, 6 R, có thẻ trùng. Thứ tự cố định để mọi lần đo như nhau. */
async function gachaCards(): Promise<RevealCard[]> {
  const heroes = Object.values(content.heroes).filter(h => !h.monster).sort((a, b) => a.id.localeCompare(b.id));
  const pool = (r: string) => heroes.filter(h => h.rarity === r).map(h => h.id);
  const art = await splashManifest().catch(() => new Set<string>());
  const ssr = pool('SSR');
  const ssrArt = ssr.filter(id => art.has(id));
  const a = ssrArt[0] ?? ssr[0]!, b = ssr.find(id => id !== a)!;
  const sr = pool('SR'), r = pool('R');
  const card = (heroId: string, isNew: boolean, featured = false): RevealCard =>
    ({ heroId, rarity: content.heroes[heroId]!.rarity as RevealCard['rarity'], isNew, shards: isNew ? 0 : 10, featured });
  return [card(r[0]!, true), card(r[1]!, false), card(sr[0]!, true), card(r[2]!, true), card(a, true, true),
    card(r[3]!, false), card(r[0]!, false), card(sr[1]!, false), card(b, true), card(r[4]!, true)];
}

async function runGacha(): Promise<LabResult> {
  await Promise.all([CardReveal.preload(), Promise.race([audio.preload(), sleep(8000)])]);
  const cards = await gachaCards();
  await loadHeroes(cards.map(c => c.heroId));
  const reveal = new CardReveal(stageEl, { onDone: () => undefined });
  const peek = reveal as unknown as { phase: string; fxLayer: { children: unknown[] }; root: { filters: unknown } };
  api.reveal = reveal;
  probeFrame = () => ({ parts: peek.fxLayer.children.length, units: 0, ult: !!peek.root.filters });
  startRecording();
  state.phase = 'running';
  const t0 = performance.now();
  void reveal.play(cards);
  // Thẻ bay vào xong (phase pick) thì bấm Lật Hết như người chơi, rồi chờ cut-in SSR tự tắt tới khi lật xong cả lượt.
  while (peek.phase !== 'pick' && performance.now() - t0 < 15000) await sleep(50);
  await sleep(500);
  reveal.revealAll();
  while (peek.phase !== 'done' && performance.now() - t0 < 40000) await sleep(100);
  await sleep(800);
  state.phase = 'done';
  const res = finish(`lượt ${((performance.now() - t0) / 1000).toFixed(1)} s, thẻ ${cards.map(c => `${c.heroId}:${c.rarity}`).join(' ')}`);
  probeFrame = null;
  reveal.destroy();
  return res;
}

// Điều khiển

async function run(): Promise<LabResult> {
  if (state.phase === 'running') throw new Error('Đang chạy');
  delete state.error; delete state.result;
  setStatus(`Đang đo cảnh ${scene}`);
  try {
    perf?.stop();
    perf = startPerf(app, hudEl, {
      force: true,
      extra: () => {
        const f = probeFrame?.();
        return f ? `hạt ${f.parts}  đơn vị ${f.units}  ${f.ult ? 'tuyệt kỹ' : ''}` : '';
      }
    });
    const res = scene === 'gacha' ? await runGacha() : await runBattle();
    state.result = res;
    const a = res.all;
    setStatus(`Xong ${scene}: FPS ${a?.fps}, p95 ${a?.p95} ms, draw TB ${a?.drawAvg} max ${a?.drawMax}, hạt đỉnh ${res.particlesPeak}, đơn vị đỉnh ${res.unitsPeak}, heap ${res.heapPeakMB} MB\n${res.detail ?? ''}`);
    return res;
  } catch (e) {
    state.phase = 'error';
    state.error = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e);
    setStatus(`Lỗi: ${state.error}`);
    throw e;
  }
}

const api = { state, run, probe, scene, app, reveal: null as unknown };
(window as unknown as { __perfLab: typeof api }).__perfLab = api;

state.phase = 'ready';
setStatus(`Sẵn sàng: cảnh ${scene}, chất lượng ${quality}, x${speed}. `);
const btn = document.createElement('button');
btn.textContent = 'Chạy đo';
btn.onclick = () => { btn.disabled = true; void run().finally(() => { btn.disabled = false; }); };
statusEl.appendChild(btn);
if (q.get('auto') === '1') void run();
