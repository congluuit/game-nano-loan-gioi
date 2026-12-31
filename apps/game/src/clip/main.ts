// Trang quay clip (dev, http://localhost:5190/clip.html): chạy một trận thật (sim @nxt/sim, BattleView như trong game,
// có tuyệt kỹ, VFX, bóng thoại, tiếng) ở khung dọc 720x1280 rồi quay bằng ClipRecorder (cùng bộ quay với nút Lưu Clip
// trong game, battle/director/Recorder.ts): không HUD, không Rạp, chỉ trận.
// Query:
//   stage=N        ải địch (stageDef), mặc định 10
//   team=a,b,...   đội ta, mỗi tướng "heroId[:sao[:cấp[:ô]]]"; thiếu ô thì xếp theo vai như ải địch
//   star, lv       sao và cấp mặc định cho đội ta (mặc định theo ải)
//   foe=a,b,...    thay tướng thường của địch (cùng cú pháp team, sao và cấp mặc định theo ải); boss của ải giữ nguyên.
//                  Dùng để clip chỉ có tướng đã dựng rig, không lộ rối mẫu.
//   seed=...       số hoặc chuỗi (băm bằng hashSeed), mặc định 1
//   speed=1|2|3    tốc độ trận
//   rec=1          tự quay khi bấm Chạy (công cụ gọi window.__clip.start(true))
//   fps=30|60      khung mỗi giây của clip, mặc định 30 như trong game; 60 cho clip quảng bá
//   wm=0           bỏ watermark góc
//   fit=1          lấp cả cửa sổ như màn trận (đo hiệu năng trên khung điện thoại giả lập)
//   debug=1        HUD FPS, p95, draw call (perf.ts); HUD là DOM nên không lọt vào clip
//   scan=K         chạy sim không vẽ cho seed 1..K, in bảng để chọn trận đẹp (window.__clip.scan)
import { captionsData, content, stageDef } from '@nxt/data';
import { Battle, hashSeed } from '@nxt/sim';
import type { BattleInput, BattleLog, UnitInput } from '@nxt/sim';
import { getApp } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { startPerf } from '../battle/perf';
import type { PerfHandle } from '../battle/perf';
import { audio } from '../audio';
import { ClipRecorder } from '../battle/director';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };

const stageN = num('stage', 10);
const stage = stageDef(stageN);
const speed = Math.max(1, Math.min(3, Math.round(num('speed', 1))));
const fit = q.get('fit') === '1';
const fps = num('fps', 30) >= 45 ? 60 : 30;
if (fit) document.body.classList.add('fit');

const statusEl = document.getElementById('status')!;
const noteEl = document.getElementById('note')!;
const stageEl = document.getElementById('stage')!;
const hudEl = document.getElementById('hud')!;
const playBtn = document.getElementById('play') as HTMLButtonElement;
const recBtn = document.getElementById('rec') as HTMLButtonElement;

const FRONT = new Set(['tank', 'warrior']);
const MID = new Set(['assassin', 'control']);

/** Đội ta từ query. Ô trống xếp theo vai: tiền tuyến 0 đến 2, giữa 3 đến 5, hậu 6 đến 8 (giống stages.ts). */
function parseTeam(spec: string, star: number, level: number, taken: number[] = []): UnitInput[] {
  const free = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (const c of taken) free.delete(c);
  const rows = spec.split(',').map(s => s.trim()).filter(Boolean).map(s => {
    const [heroId = '', st, lv, cell] = s.split(':');
    if (!content.heroes[heroId]) throw new Error(`Không có tướng "${heroId}"`);
    const c = cell !== undefined && cell !== '' ? Number(cell) : -1;
    if (c >= 0) free.delete(c);
    return { heroId, star: st ? Number(st) : star, level: lv ? Number(lv) : level, cell: c };
  });
  for (const r of rows) {
    if (r.cell >= 0) continue;
    const role = content.heroes[r.heroId]!.role;
    const prefer = FRONT.has(role) ? [1, 0, 2, 4, 3, 5] : MID.has(role) ? [4, 3, 5, 1, 0, 2] : [7, 6, 8, 4, 3, 5];
    const c = prefer.find(x => free.has(x)) ?? [...free][0]!;
    free.delete(c);
    r.cell = c;
  }
  return rows;
}

function seedOf(raw: string | null): number {
  if (raw === null || raw === '') return 1;
  const n = Number(raw);
  return Number.isFinite(n) ? n >>> 0 : hashSeed('clip', raw);
}

const DEFAULT_TEAM = 'chu_du,lu_bo,tru_bat_gioi,gia_cat_luong,luu_bi';
const team = parseTeam(q.get('team') ?? DEFAULT_TEAM, num('star', stage.enemyStar + 1), num('lv', stage.enemyLevel + 2));
const bosses = stage.team.units.filter(u => u.boss);
const foe = q.get('foe');
const right = foe
  ? { units: [...bosses, ...parseTeam(foe, stage.enemyStar, stage.enemyLevel, bosses.map(b => b.cell))] }
  : stage.team;
const inputFor = (seed: number): BattleInput => ({ seed, left: { units: team }, right });
const baseInput = inputFor(seedOf(q.get('seed')));

// Dò seed: sim không vẽ, tìm trận đẹp

interface ScanRow {
  seed: number;
  win: boolean;
  duration: number;
  /** Số tuyệt kỹ mỗi tướng phe ta đã tung, theo heroId. */
  ults: Record<string, number>;
  /** Khoảng cách máu thấp nhất (phần máu phe ta trừ phe địch), âm nghĩa là có lúc bị dẫn. */
  worst: number;
  /** Lúc bị dẫn nặng nhất (giây). */
  worstAt: number;
  /** Lần cuối phe ta còn bị dẫn máu (giây): gần cuối trận mà vẫn thắng là lật kèo phút chót. */
  lastBehind: number;
  /** Phần máu còn lại của phe ta lúc hết trận. */
  left: number;
  alive: number;
}

function hpFrac(b: Battle, side: 0 | 1) {
  let hp = 0, max = 0;
  for (const u of b.units) if (u.side === side) { hp += Math.max(0, u.hp); max += u.maxHp; }
  return max > 0 ? hp / max : 0;
}

function scanOne(seed: number): ScanRow {
  const b = new Battle(inputFor(seed), content);
  const ults: Record<string, number> = {};
  const heroOf = new Map(b.units.map(u => [u.uid, u] as const));
  let worst = 1, worstAt = 0, lastBehind = 0;
  while (!b.done) {
    for (const e of b.step()) {
      if (e.t === 'attack' && e.ult) {
        const u = heroOf.get(e.actor);
        if (u && u.side === 0) ults[u.def.id] = (ults[u.def.id] ?? 0) + 1;
      }
    }
    const d = hpFrac(b, 0) - hpFrac(b, 1);
    if (d < worst) { worst = d; worstAt = b.time; }
    if (d < 0) lastBehind = b.time;
  }
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    seed, win: b.winner === 0, duration: r2(b.time), ults, worst: r2(worst), worstAt: r2(worstAt), lastBehind: r2(lastBehind),
    left: r2(hpFrac(b, 0)), alive: b.units.filter(u => u.side === 0 && u.alive).length
  };
}

function scan(k: number): ScanRow[] {
  const rows: ScanRow[] = [];
  for (let s = 1; s <= k; s++) rows.push(scanOne(s));
  return rows;
}

// Chạy và quay

type Phase = 'loading' | 'ready' | 'playing' | 'saving' | 'done' | 'error';
interface ClipState {
  phase: Phase;
  error?: string;
  mime?: string;
  bytes?: number;
  seconds?: number;
  audio?: boolean;
  log?: Pick<BattleLog, 'winner' | 'duration' | 'seed'>;
  perf?: ReturnType<PerfHandle['summary']>;
}

const state: ClipState = { phase: 'loading' };
let blob: Blob | null = null;
let view: BattleView | null = null;
let perf: PerfHandle | null = null;

function setPhase(p: Phase, msg: string) {
  state.phase = p;
  statusEl.textContent = msg;
}

const app = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();
audio.init();

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function start(record: boolean, input: BattleInput = baseInput) {
  if (state.phase === 'playing' || state.phase === 'saving') return;
  view?.destroy(); view = null;
  perf?.stop(); perf = null;
  blob = null;
  delete state.error; delete state.log; delete state.perf;
  playBtn.disabled = recBtn.disabled = true;
  // Âm thanh sinh trong worker: chờ xong để tiếng đầu trận không hụt. Chưa mở khóa (chưa có cú bấm) thì quay không tiếng.
  await Promise.race([audio.preload(), sleep(8000)]);
  let ended = false;
  const v = new BattleView(app, input, content, { onEnd: log => { ended = true; state.log = { winner: log.winner, duration: log.duration, seed: log.seed }; } });
  view = v;
  v.setSpeed(speed);
  perf = startPerf(app, hudEl);
  (window as unknown as { __battle?: BattleView }).__battle = v;

  let rec: ClipRecorder | null = null;
  const t0 = performance.now();
  if (record) {
    const as = audio.captureStream();
    state.audio = !!as && audio.running;
    rec = new ClipRecorder({
      app, frame: () => null, audio: as, watermark: q.get('wm') === '0' ? '' : captionsData.watermark,
      name: `clip-${stage.label}-s${input.seed}`, fps
    });
    rec.start();
    state.mime = rec.mimeType;
  }
  setPhase('playing', `Đang ${record ? 'quay' : 'chạy'} ải ${stage.label}, seed ${input.seed}, x${speed}${record ? `, ${state.mime}` : ''}`);
  void v.run();
  while (!ended) await sleep(100);
  // Giữ thêm một nhịp cho tướng thắng nhảy ăn mừng và câu thoại thắng.
  await sleep(1200 / speed);
  state.perf = perf.summary();
  let name = '';
  if (rec) {
    setPhase('saving', 'Đang đóng file...');
    try {
      const file = await rec.stop();
      blob = file.blob;
      name = file.name;
      state.bytes = blob.size;
    } catch (e) {
      state.error = e instanceof Error ? e.message : String(e);
      setPhase('error', `Lỗi quay: ${state.error}`);
      playBtn.disabled = recBtn.disabled = false;
      return;
    }
  }
  state.seconds = Math.round((performance.now() - t0) / 100) / 10;
  // delete ở đầu hàm làm TypeScript tưởng state.log luôn rỗng; onEnd gán lại trong callback.
  const fin = state.log as ClipState['log'];
  const win = fin?.winner === 0 ? 'thắng' : 'thua';
  setPhase('done', `Xong: ${win}, trận ${fin?.duration.toFixed(1)} s, quay ${state.seconds} s` +
    (blob ? `, ${(blob.size / 1048576).toFixed(1)} MB` : '') + `\nFPS ${state.perf.fps}, p95 ${state.perf.p95} ms`);
  playBtn.disabled = recBtn.disabled = false;
  if (blob && q.get('rec') !== '1') {
    // Bấm tay trên trang thì tải file về luôn; công cụ thì tự lấy qua window.__clip.data().
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
  }
}

/** File vừa quay dưới dạng base64, để Playwright lấy ra (evaluate trả chuỗi). */
async function data(): Promise<string | null> {
  if (!blob) return null;
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

playBtn.onclick = () => void start(false);
recBtn.onclick = () => void start(true);

const api = {
  state,
  start: (record = true, seed?: number) => start(record, seed === undefined ? baseInput : inputFor(seed)),
  data,
  scan,
  audioRunning: () => audio.running,
  audioReady: () => audio.stats.ready >= audio.stats.total
};
(window as unknown as { __clip: typeof api }).__clip = api;

const names = team.map(u => `${content.heroes[u.heroId]!.name} ${u.star} sao cấp ${u.level} ô ${u.cell}`).join('\n  ');
const foes = right.units.map(u => `${u.name ?? content.heroes[u.heroId]!.name} ô ${u.cell}`).join(', ');
noteEl.textContent = `Ải ${stage.label} (${stage.chapter.name}), địch cấp ${stage.enemyLevel}: ${foes}\nĐội ta:\n  ${names}\nBấm một lần vào trang để mở khóa âm thanh trước khi quay.`;

if (q.has('scan')) {
  const rows = scan(Math.max(1, Math.min(2000, num('scan', 100))));
  const lines = rows.map(r => `${String(r.seed).padStart(4)} ${r.win ? 'T' : 'B'} ${r.duration.toFixed(1).padStart(5)}s gap ${r.worst.toFixed(2).padStart(5)}@${r.worstAt.toFixed(0).padStart(2)} còn ${r.left.toFixed(2)} (${r.alive}) ${Object.entries(r.ults).map(([k, n]) => `${k}x${n}`).join(' ')}`);
  noteEl.textContent += '\n\nDò seed:\n' + lines.join('\n');
}
setPhase('ready', `Sẵn sàng: ải ${stage.label}, seed ${baseInput.seed}, x${speed}`);
