// Trang dev chế độ trận (http://localhost:5207/modes.html, cấu hình "p3-client"): dựng trận Giữ Cổng 10 sóng,
// Săn Boss 3 pha và trận có đủ trạng thái, diễn bằng đúng BattleView của game (cùng đường xử lý sự kiện như trận thật).
// Sim đã có thì chạy trận thật; phần sim chưa cài (sim-modes còn làm) thì trang tự phát sự
// kiện giả qua chính lớp Battle (BattleView.labInject: Battle.spawn, emit) để xem hình. Tự nhận bằng cách chạy thử trận
// không vẽ rồi xem có sự kiện mới (status, spawn, swap, wave, phase) không.
// Query:
//   scene=defense|boss|status   cảnh (mặc định status)
//   fake=auto|1|0               sự kiện giả: tự nhận, luôn bật, luôn tắt (mặc định auto)
//   speed=1|2|3                 tốc độ trận
//   seed=N                      hạt giống
//   rage=0|1                    cảnh trạng thái: nộ gần đầy từ đầu để tuyệt kỹ (và trạng thái) tới sớm (mặc định 1)
//   fit=1                       sân lấp cả cửa sổ, ẩn bảng (chụp ảnh 390x844)
// window.__modes: view, state, build(scene), skipTo(giây) để chụp đúng khoảnh khắc.
import { content } from '@nxt/data';
import { FIELD, simulateBattle } from '@nxt/sim';
import type { Battle, BattleInput, Hit, SimEvent, SimUnit, StatusKind, UnitInput, Wave } from '@nxt/sim';
import type { Application } from 'pixi.js';
import { getApp } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { startPerf } from '../battle/perf';
import { audio } from '../audio';

type Scene = 'defense' | 'boss' | 'status';
type Feature = 'status' | 'movement' | 'modes';

const q = new URLSearchParams(location.search);
const state = {
  scene: (['defense', 'boss', 'status'].includes(q.get('scene') ?? '') ? q.get('scene') : 'status') as Scene,
  fake: (q.get('fake') ?? 'auto') as 'auto' | '1' | '0',
  speed: Math.max(1, Math.min(3, Number(q.get('speed') ?? 1) || 1)),
  seed: Number(q.get('seed') ?? 7) || 7,
  rage: q.get('rage') !== '0',
  /** Cấp đội ta, cấp quái sóng đầu (mỗi sóng +2), cấp boss. Mặc định chọn để Cổng mất máu mà vẫn giữ được, boss qua đủ 3 pha. */
  heroLv: Number(q.get('heroLv') ?? 0) || 0,
  waveLv: Number(q.get('waveLv') ?? 0) || 0,
  bossLv: Number(q.get('bossLv') ?? 0) || 0
};
const fit = q.get('fit') === '1';
if (fit) document.body.classList.add('fit');

const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

audio.init();
const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();

// Đội hình và trận thử

const u = (heroId: string, cell: number, level: number, star = 3, extra: Partial<UnitInput> = {}): UnitInput => ({ heroId, cell, level, star, ...extra });
/** Bỏ tướng chưa có trong dữ liệu (roster đang được các task khác thêm) để trang không vỡ. */
const have = (list: UnitInput[]) => list.filter(x => content.heroes[x.heroId]);

/** Đội ta dùng tướng đã dựng rig. */
const RIG_TEAM = (lv: number) => have([
  u('lu_bo', 0, lv, 4), u('tru_bat_gioi', 1, lv, 4), u('thanh_giong', 2, lv, 4), u('chu_du', 6, lv, 4), u('luu_bi', 8, lv, 4)
]);

/** 10 sóng quái quảng cáo, sóng 5 và 10 có quái đầu đàn. Cột theo cell % 3, hàng theo ô (ô 6..8 ở mép trên). */
function defenseWaves(): Wave[] {
  const mob = ['linh_quang_cao_bien', 'linh_quang_cao_chot', 'linh_quang_cao_loa', 'bot_dem_tim'];
  const waves: Wave[] = [];
  for (let i = 0; i < 10; i++) {
    const lv = (state.waveLv || 32) + i * 2;
    const n = 2 + (i % 3);
    const units: UnitInput[] = [];
    for (let k = 0; k < n; k++) units.push(u(mob[(i + k) % mob.length]!, [7, 6, 8, 4][k]!, lv, 2));
    if (i === 4 || i === 9) units.push(u(i === 4 ? 'xe_keo_nguoc' : 'yeu_quai_giat_lag', 4, lv + 4, 3, { boss: true }));
    waves.push({ at: 1 + i * 6.5, units: have(units) });
  }
  return waves;
}

function inputFor(scene: Scene): BattleInput {
  if (scene === 'defense') {
    return { seed: state.seed, mode: 'defense', gate: { hp: 26000 }, waves: defenseWaves(), left: { units: RIG_TEAM(state.heroLv || 17) }, right: { units: [] } };
  }
  if (scene === 'boss') {
    return { seed: state.seed, mode: 'boss', maxTime: 60, left: { units: RIG_TEAM(state.heroLv || 30) }, right: { units: have([u('chan_tinh', 4, state.bossLv || 80, 3, { boss: true })]) } };
  }
  // Trạng thái: tướng mới có khiêu khích, khiên, mê hoặc, thiêu, hồi sinh, chậm (ta) và miễn thương, ghi tên, bù nhìn,
  // đổi chỗ, triệu hồi, ẩn thân (địch).
  return {
    seed: state.seed,
    left: { units: have([u('sa_tang', 1, 30), u('dieu_thuyen', 4, 30), u('tam', 6, 30), u('hong_hai_nhi', 7, 30), u('thuy_tinh', 8, 30)]) },
    right: { units: have([u('thoi_thien', 1, 30), u('bach_cot_tinh', 3, 30), u('tu_ma_y', 4, 30), u('ngo_dung', 5, 30), u('khuong_tu_nha', 7, 30), u('thang_dem_nguoi', 6, 30)]) }
  };
}

/** Sim đã phát được loại sự kiện nào (chạy thử không vẽ). */
function probe(input: BattleInput): Record<Feature, boolean> {
  const has = new Set<string>();
  try {
    for (const e of simulateBattle(input, content).events) has.add(e.t);
  } catch (err) {
    console.warn('Chạy thử sim lỗi, dùng sự kiện giả', err);
  }
  return { status: has.has('status'), movement: has.has('spawn') || has.has('swap'), modes: has.has('wave') || has.has('phase') };
}

// Sự kiện giả (khi sim chưa cài)

/** Vòng trạng thái giả theo thứ tự, xen tướng ta và địch. */
const FAKE_CYCLE: Array<{ kind: StatusKind; foe: boolean; sec: number }> = [
  { kind: 'shield', foe: false, sec: 5 }, { kind: 'burn', foe: true, sec: 4 }, { kind: 'taunt', foe: true, sec: 3 },
  { kind: 'mark', foe: true, sec: 5 }, { kind: 'poison', foe: true, sec: 5 }, { kind: 'stealth', foe: false, sec: 3 },
  { kind: 'charm', foe: true, sec: 3 }, { kind: 'slow', foe: true, sec: 4 }, { kind: 'immune', foe: false, sec: 3 },
  { kind: 'reduce', foe: false, sec: 4 }, { kind: 'reflect', foe: true, sec: 4 }, { kind: 'ccImmune', foe: false, sec: 4 },
  { kind: 'empower', foe: false, sec: 3 }, { kind: 'lifesteal', foe: false, sec: 4 }
];

interface Dot { unit: SimUnit; kind: 'burn' | 'poison'; until: number; next: number; src: SimUnit }

class FakeDirector {
  private next = 0.6;
  private step = 0;
  private dots: Dot[] = [];
  private extraAt = 3;

  constructor(private view: BattleView, private want: Record<Feature, boolean>) {}

  /** Gọi sau mỗi bước sim. */
  tick() {
    const b = this.view.battle;
    const now = b.time;
    if (b.done) return;
    if (this.want.status && now >= this.next) {
      this.next = now + 0.8;
      this.view.labInject(bb => this.addStatus(bb));
    }
    if (this.want.status && now >= this.extraAt) {
      this.extraAt = now + 2.4;
      this.view.labInject(bb => this.extra(bb));
    }
    for (const d of this.dots) {
      if (now < d.next || now > d.until || !d.unit.alive) continue;
      d.next += 1;
      this.view.labInject(bb => {
        const amount = Math.min(Math.round(d.unit.maxHp * 0.025), d.unit.hp - 1);
        if (amount <= 0) return;
        d.unit.hp -= amount;
        const hit: Hit = { target: d.unit.uid, kind: 'damage', amount, crit: false, counter: false, hp: d.unit.hp, rage: Math.round(d.unit.rage), died: false, revived: false, dot: d.kind };
        bb.emit({ t: 'impact', time: bb.time, actor: d.src.uid, skill: d.kind === 'burn' ? 'dot_burn' : 'dot_poison', ult: false, hits: [hit] });
      });
    }
    this.dots = this.dots.filter(d => d.until > now);
  }

  private pick(b: Battle, side: 0 | 1): SimUnit | null {
    const list = b.units.filter(x => x.alive && x.side === side && !x.temp && !x.gate);
    return list.length ? list[(this.step * 7 + 3) % list.length]! : null;
  }

  private addStatus(b: Battle) {
    const c = FAKE_CYCLE[this.step % FAKE_CYCLE.length]!;
    this.step++;
    const t = this.pick(b, c.foe ? 1 : 0);
    const src = this.pick(b, c.foe ? 0 : 1);
    if (!t || !src) return;
    const until = b.time + c.sec;
    const value = c.kind === 'shield' ? Math.round(t.maxHp * 0.3) : c.kind === 'slow' ? 0.3 : c.kind === 'mark' ? 0.2 : 0;
    const e: Extract<SimEvent, { t: 'status' }> = { t: 'status', time: b.time, unit: t.uid, status: c.kind, until, src: src.uid };
    if (value) e.value = value;
    b.emit(e);
    if (c.kind === 'shield') {
      b.emit({ t: 'pulse', time: b.time, source: 'fake', hits: [{ target: t.uid, kind: 'shield', amount: value, shield: value }] });
    }
    if (c.kind === 'burn' || c.kind === 'poison') this.dots.push({ unit: t, kind: c.kind, until, next: b.time + 1, src });
  }

  /** Hit lẻ: khiên hút, mất nộ, giải trừ, miễn, choáng (đặt thẳng vào sim để biểu tượng đọc từ sim). */
  private extra(b: Battle) {
    const ally = this.pick(b, 0), foe = this.pick(b, 1);
    const hits: Hit[] = [];
    if (ally) {
      hits.push({ target: ally.uid, kind: 'damage', amount: 0, crit: false, counter: false, hp: ally.hp, rage: Math.round(ally.rage), died: false, revived: false, absorbed: Math.round(ally.maxHp * 0.08) });
      hits.push({ target: ally.uid, kind: 'immune' });
    }
    if (foe) {
      foe.rage = Math.max(0, foe.rage - 25);
      hits.push({ target: foe.uid, kind: 'drain', value: 25, rage: Math.round(foe.rage) });
      foe.stunUntil = Math.max(foe.stunUntil, b.time + 1.6);
      hits.push({ target: foe.uid, kind: 'control', status: 'stun', turns: 1, duration: 1.6, until: foe.stunUntil });
    }
    const dirty = b.units.find(x => x.alive && x.side === 0 && x.statuses.length === 0);
    if (dirty && this.step % 3 === 0) hits.push({ target: dirty.uid, kind: 'dispel', removed: ['burn', 'poison', 'slow'] });
    if (hits.length) b.emit({ t: 'pulse', time: b.time, source: 'fake', hits });
  }
}

// Dựng trận

let view: BattleView | null = null;
let features: Record<Feature, boolean> = { status: false, movement: false, modes: false };
let fakeOn: Record<Feature, boolean> = { status: false, movement: false, modes: false };
const log: string[] = [];

function build(scene: Scene = state.scene) {
  state.scene = scene;
  view?.destroy();
  const input = inputFor(scene);
  features = probe(input);
  const force = state.fake === '1', never = state.fake === '0';
  fakeOn = {
    status: scene === 'status' && !never && (force || !features.status),
    movement: false,
    modes: false
  };
  if (scene !== 'status' && !features.modes && !never) {
    console.warn('Sim chưa có chế độ defense, boss: trận sẽ chạy như campaign. Xem git log của sim-modes.');
  }
  log.length = 0;
  const v = new BattleView(app, input, content, {
    onTime: s => { hudTime = s; },
    onEnd: l => { pushLog(`Kết thúc: ${l.winner === 0 ? 'ta thắng' : 'ta thua'}, ${l.duration.toFixed(1)} giây ${l.score ? JSON.stringify(l.score) : ''}`); renderPanel(); }
  });
  view = v;
  v.setSpeed(state.speed);
  if (scene === 'status' && state.rage) {
    // Nộ gần đầy để tuyệt kỹ (nơi phần lớn trạng thái đến) tới trong vài giây đầu.
    for (const x of v.battle.units) x.rage = 85 + (x.index % 4) * 4;
  }
  const director = fakeOn.status ? new FakeDirector(v, fakeOn) : null;
  // Ghi sự kiện mới vào bảng (bỏ attack, impact, shoot cho đỡ rối).
  const seen = v.battle.events.length;
  let idx = seen;
  v.labAfterStep = () => {
    director?.tick();
    const ev = v.battle.events;
    for (; idx < ev.length; idx++) {
      const e = ev[idx]!;
      if (e.t === 'attack' || e.t === 'shoot' || e.t === 'impact' || e.t === 'dash' || e.t === 'knockback' || e.t === 'regen') continue;
      pushLog(describe(e));
    }
  };
  void v.run();
  (window as unknown as { __battle?: BattleView }).__battle = v;
  renderPanel();
}

function describe(e: SimEvent): string {
  const t = e.time.toFixed(2).padStart(6);
  switch (e.t) {
    case 'status': return `${t} status ${e.unit} ${e.status} tới ${e.until.toFixed(1)}${e.value ? ` (${+e.value.toFixed(2)})` : ''}`;
    case 'spawn': return `${t} spawn ${e.unit.uid} ${e.unit.spawn ?? ''} ${e.unit.name}`;
    case 'despawn': return `${t} despawn ${e.unit} ${e.reason}`;
    case 'swap': return `${t} swap ${e.a} ${e.b}`;
    case 'phase': return `${t} phase ${e.unit} ${e.phase} ${e.name ?? ''}`;
    case 'wave': return `${t} wave ${e.index}/${e.total}`;
    case 'pulse': return `${t} pulse ${e.source} ${e.hits.map(h => `${h.target}:${h.kind}`).join(' ')}`;
    default: return `${t} ${e.t}`;
  }
}

function pushLog(s: string) {
  log.push(s);
  if (log.length > 200) log.splice(0, log.length - 200);
  const el = document.getElementById('log');
  if (el) { el.textContent = log.join('\n'); el.scrollTop = el.scrollHeight; }
}

/** Tua nhanh tới giây t của sim mà vẫn diễn sự kiện (để chụp đúng khoảnh khắc). */
function skipTo(t: number) {
  const v = view;
  if (!v) return;
  const b = v.battle;
  const tick = (v as unknown as { tick: (x: { deltaMS: number }) => void }).tick;
  // Mở màn chưa xong thì sim chưa chạy: dừng khi thời gian sim đứng yên quá lâu.
  let last = b.time, still = 0;
  while (b.time < t && !b.done && still < 400) {
    tick({ deltaMS: 50 });
    still = b.time === last ? still + 1 : 0;
    last = b.time;
  }
}

// Bảng điều khiển

let hudTime = 0;

function h(tag: string, attrs: Record<string, string> = {}, ...kids: Array<Node | string>) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of kids) el.append(c);
  return el;
}

function button(text: string, on: boolean, act: () => void) {
  const b = h('button', on ? { class: 'on' } : {}, text);
  b.addEventListener('click', act);
  return b;
}

function renderPanel() {
  panel.innerHTML = '';
  const tag = (name: string, real: boolean, fake: boolean) =>
    h('span', { class: `tag ${fake ? 'fake' : 'real'}` }, `${name}: ${fake ? 'giả' : real ? 'sim thật' : 'chưa có'}`);
  panel.append(
    h('h1', {}, 'Chế độ trận'),
    h('div', { class: 'row' },
      button('Giữ Cổng', state.scene === 'defense', () => build('defense')),
      button('Boss 3 pha', state.scene === 'boss', () => build('boss')),
      button('Trạng thái', state.scene === 'status', () => build('status'))),
    h('div', { class: 'row' },
      ...[1, 2, 3].map(s => button(`x${s}`, state.speed === s, () => { state.speed = s; view?.setSpeed(s); renderPanel(); })),
      button('Chạy lại', false, () => build()),
      button('Bỏ qua', false, () => view?.skip())),
    h('div', { class: 'row' },
      button('Sự kiện giả: tự nhận', state.fake === 'auto', () => { state.fake = 'auto'; build(); }),
      button('Luôn giả', state.fake === '1', () => { state.fake = '1'; build(); }),
      button('Không giả', state.fake === '0', () => { state.fake = '0'; build(); })),
    h('div', { class: 'row' },
      tag('Trạng thái', features.status, fakeOn.status), tag('Di chuyển', features.movement, fakeOn.movement), tag('Chế độ', features.modes, fakeOn.modes)),
    h('p', { class: 'note' }, 'Giữ Cổng: 10 sóng quái quảng cáo, Cổng ở mép dưới có thanh máu riêng. Boss: Chằn Tinh 3 pha, trận 60 giây. Trạng thái: tướng mới có khiên, khiêu khích, mê hoặc, thiêu, chậm, ghi tên, ẩn thân, miễn thương, bù nhìn, đổi chỗ, triệu hồi; sim chưa có trạng thái thì trang phát sự kiện giả.'),
    h('h2', {}, 'Sự kiện mới'),
    h('div', { id: 'log' }, log.join('\n'))
  );
}

// fit=1 để chụp ảnh: không HUD đo.
if (!fit) startPerf(app, hud, {
  force: true,
  extra: () => {
    if (!view) return '';
    const b = view.battle;
    const s = view.labStats();
    return `cảnh ${state.scene}  t ${b.time.toFixed(1)}  còn ${hudTime}s  đơn vị ${b.units.filter(x => x.alive).length}/${b.units.length}\n` +
      `hạt ${s.particles}  sprite ${s.sprites}  tween ${s.tweens}`;
  }
});

/** Chạy không vẽ để chỉnh cấp: bên thắng, thời lượng, điểm, mốc pha và sóng. */
function score(scene: Scene = state.scene, levels: Partial<Pick<typeof state, 'heroLv' | 'waveLv' | 'bossLv' | 'seed'>> = {}) {
  const keep = { ...state };
  Object.assign(state, levels);
  try {
    const l = simulateBattle(inputFor(scene), content);
    const marks = l.events.filter(e => e.t === 'phase' || e.t === 'wave').map(e => `${e.t}@${e.time.toFixed(1)}`);
    return { winner: l.winner, duration: l.duration, score: l.score, marks };
  } finally { Object.assign(state, keep); }
}

Object.assign(window, { __modes: { get view() { return view; }, state, build, skipTo, score, field: FIELD } });
build();
