// Trang thử luật biến đổi trên sân (http://localhost:5190/src/vfx-lab/modifiers.html, chỉ chạy ở dev server).
// Dựng trận thật bằng đúng BattleView của game với một luật (hoặc luật của một chương Tinh Anh), bảng luật đầu trận bật
// sẵn. Sim chưa phát pulse của luật có nhịp (thorns, escalate, hazard) thì trang tự phát sự kiện giả qua chính lớp Battle
// (BattleView.labInject) để xem hình; tự nhận bằng cách chạy thử trận không vẽ.
// Query:
//   kind=<loại luật>|ch<N>     luật thử (mặc định thorns); ch7 là luật chương 7 của elite.json
//   fake=auto|1|0              sự kiện giả: tự nhận, luôn bật, luôn tắt
//   rules=0                    tắt bảng luật đầu trận
//   reduced=1                  giảm chuyển động (data-reduced-motion trên khung sân)
//   speed=1|2|3, seed=N
//   fit=1                      sân lấp cả cửa sổ, ẩn bảng (chụp ảnh 390x844)
//   kind=boss:<heroId>: trận thật với boss có pha đổi luật (mặc định ban_cap_nhat_2), nút Tới pha N hạ máu boss
//                              xuống ngay dưới mốc pha để đòn trúng kế tiếp đổi pha (luật, VFX chuyển pha, câu pha như trận thật)
// window.__mods: view, state, build(kind), skipTo(giây), step(khung, ms), capture(nguồn pulse hoặc 'ult', sau giây, khung thêm, phe), stats() cho script soát (chạy được cả khi khung ẩn).
import { content, eliteData, modifierText } from '@nxt/data';
import { MODIFIER_KINDS, simulateBattle } from '@nxt/sim';
import type { Battle, BattleInput, Hit, Modifier, SimUnit, UnitInput } from '@nxt/sim';
import gsap from 'gsap';
import type { Application } from 'pixi.js';
import { getApp } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import { startPerf } from '../battle/perf';
import { audio } from '../audio';

type Kind = Modifier['kind'];
type Pick = Kind | `ch${number}` | `boss:${string}`;
/** Boss có pha đổi luật thử được ở trang này. */
const PHASE_BOSSES = ['ban_cap_nhat_2', 'nien_thu', 'ong_gia_tuyet_nhai'];
const PULSED: readonly Kind[] = ['thorns', 'escalate', 'hazard'];

const q = new URLSearchParams(location.search);
const state = {
  pick: (q.get('kind') ?? 'thorns') as Pick,
  fake: (q.get('fake') ?? 'auto') as 'auto' | '1' | '0',
  rules: q.get('rules') !== '0',
  reduced: q.get('reduced') === '1',
  speed: Math.max(1, Math.min(3, Number(q.get('speed') ?? 1) || 1)),
  seed: Number(q.get('seed') ?? 11) || 11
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

/** Luật mẫu mỗi loại, số lấy gần elite.json nhưng nhịp ngắn hơn để thấy nhanh. */
const SAMPLE: Record<Kind, Modifier> = {
  stat: { kind: 'stat', side: 1, stat: 'spd', value: 0.3 },
  noHeal: { kind: 'noHeal' },
  ragePulse: { kind: 'ragePulse', side: 1, every: 5, value: 20 },
  slowZone: { kind: 'slowZone', x: 360, y: 680, r: 150, pct: 0.4 },
  rowSlow: { kind: 'rowSlow', side: 0, row: 2, pct: 0.3 },
  ultPower: { kind: 'ultPower', side: 0, pct: -0.3 },
  thorns: { kind: 'thorns', side: 1, pct: 0.2 },
  escalate: { kind: 'escalate', side: 1, every: 5, stat: 'atk', value: 0.1 },
  hazard: { kind: 'hazard', every: 4, pct: 0.05 },
  ultLock: { kind: 'ultLock', side: 0, until: 10 }
};
const KIND_LABEL: Record<Kind, string> = Object.fromEntries(MODIFIER_KINDS.map(k => [k, modifierText(SAMPLE[k]).name])) as Record<Kind, string>;

function modsOf(p: Pick): Modifier[] {
  if (p.startsWith('boss:')) return [];
  if (p.startsWith('ch')) return eliteData.chapters.find(c => c.chapter === Number(p.slice(2)))?.modifiers ?? [];
  return [SAMPLE[p as Kind]];
}

const u = (heroId: string, cell: number, level: number, star = 3): UnitInput => ({ heroId, cell, level, star });
const have = (list: UnitInput[]) => list.filter(x => content.heroes[x.heroId]);

function inputFor(p: Pick): BattleInput {
  // Boss pha đổi luật đứng giữa đội quái Mùa 2, đội ta cấp cao để đi hết các pha trong một phút.
  if (p.startsWith('boss:')) {
    return {
      seed: state.seed,
      maxTime: 90,
      left: { units: have([u('lu_bo', 0, 150, 5), u('tru_bat_gioi', 1, 150, 5), u('thanh_giong', 2, 150, 5), u('chu_du', 6, 150, 5), u('luu_bi', 8, 150, 5)]) },
      right: { units: have([u(p.slice(5), 4, 150, 5), u('thien_binh_tang_ca', 0, 120), u('thien_tuong_cham_cong', 7, 120), u('thong_bao_cap_nhat', 2, 120)]) }
    };
  }
  // Đội ta có hai tướng hàng sau (ô 6, 8) cho Vùng Quảng Cáo; địch đủ cận chiến để có người lao vào vùng chậm.
  return {
    seed: state.seed,
    maxTime: 60,
    left: { units: have([u('lu_bo', 0, 30, 4), u('tru_bat_gioi', 1, 30, 4), u('thanh_giong', 2, 30, 4), u('chu_du', 6, 30, 4), u('luu_bi', 8, 30, 4)]) },
    right: { units: have([u('vo_tong', 0, 30), u('quan_vu', 1, 30), u('truong_phi', 2, 30), u('gia_cat_luong', 7, 30), u('dieu_thuyen', 4, 30)]) },
    modifiers: modsOf(p)
  };
}

/** Sim đã phát pulse của luật nào (chạy thử không vẽ). */
function probe(input: BattleInput): Set<string> {
  const has = new Set<string>();
  try {
    for (const e of simulateBattle(input, content).events) if (e.t === 'pulse') has.add(e.source);
  } catch (err) {
    console.warn('Chạy thử sim lỗi, dùng sự kiện giả', err);
  }
  return has;
}

// Sự kiện giả (khi sim chưa cài luật có nhịp)

class FakePulses {
  private nextAt = new Map<number, number>();
  private thornsAt = 1.2;

  constructor(private view: BattleView, private mods: Modifier[]) {
    mods.forEach((m, i) => { if (m.kind === 'escalate' || m.kind === 'hazard') this.nextAt.set(i, m.every); });
  }

  tick() {
    const b = this.view.battle;
    if (b.done) return;
    const now = b.time;
    this.mods.forEach((m, i) => {
      if (m.kind === 'thorns' && now >= this.thornsAt) {
        this.thornsAt = now + 0.9;
        this.view.labInject(bb => this.thorns(bb, m));
      }
      if (m.kind !== 'escalate' && m.kind !== 'hazard') return;
      const at = this.nextAt.get(i)!;
      if (now < at) return;
      this.nextAt.set(i, at + m.every);
      this.view.labInject(bb => (m.kind === 'escalate' ? this.escalate(bb, m) : this.hazard(bb, m)));
    });
  }

  private real(b: Battle, side?: 0 | 1) {
    return b.units.filter(x => x.alive && !x.temp && !x.gate && (side === undefined || x.side === side));
  }

  private dmg(x: SimUnit, amount: number): Hit {
    x.hp = Math.max(1, x.hp - amount);
    return { target: x.uid, kind: 'damage', amount, crit: false, counter: false, hp: x.hp, rage: Math.round(x.rage), died: false, revived: false };
  }

  private thorns(b: Battle, m: Extract<Modifier, { kind: 'thorns' }>) {
    // Kẻ đánh phe kia đang có mục tiêu thuộc phe phản đòn: phản một ít máu.
    const atk = this.real(b, m.side === 0 ? 1 : 0).filter(x => x.target && x.target.side === m.side);
    const a = atk[Math.floor(b.time * 7) % Math.max(1, atk.length)];
    if (!a) return;
    b.emit({ t: 'pulse', time: b.time, source: 'thorns', hits: [this.dmg(a, Math.round(a.maxHp * 0.03))] });
  }

  private escalate(b: Battle, m: Extract<Modifier, { kind: 'escalate' }>) {
    const hits: Hit[] = this.real(b, m.side).map(x => ({ target: x.uid, kind: 'buff', stat: m.stat, value: m.value, turns: 0 }));
    if (hits.length) b.emit({ t: 'pulse', time: b.time, source: 'escalate', hits });
  }

  private hazard(b: Battle, m: Extract<Modifier, { kind: 'hazard' }>) {
    const hits = this.real(b, m.side).map(x => this.dmg(x, Math.round(x.maxHp * m.pct)));
    if (hits.length) b.emit({ t: 'pulse', time: b.time, source: 'hazard', hits });
  }
}

// Dựng trận

let view: BattleView | null = null;
let realPulses = new Set<string>();
let fakeOn = false;
let hudTime = 0;
let result = '';

function build(p: Pick = state.pick) {
  state.pick = p;
  // Xả tween lười của GSAP trước khi hủy trận cũ (tween còn chờ ghi y vào Container đã hủy).
  if (view) gsap.updateRoot(gsapClock >= 0 ? gsapClock : gsap.ticker.time);
  view?.destroy();
  if (state.reduced) stageEl.setAttribute('data-reduced-motion', ''); else stageEl.removeAttribute('data-reduced-motion');
  const input = inputFor(p);
  realPulses = probe(input);
  const mods = input.modifiers ?? [];
  const missing = mods.some(m => PULSED.includes(m.kind) && !realPulses.has(m.kind));
  fakeOn = state.fake === '1' || (state.fake === 'auto' && missing);
  result = '';
  const v = new BattleView(app, input, content, {
    rules: state.rules,
    onTime: s => { hudTime = s; },
    onEnd: l => { result = `${l.winner === 0 ? 'Ta thắng' : 'Ta thua'}, ${l.duration.toFixed(1)} giây`; renderPanel(); }
  });
  view = v;
  v.setSpeed(state.speed);
  // Nộ gần đầy để thấy khóa tuyệt kỹ rung, Nerf tuyệt kỹ sớm.
  if (mods.some(m => m.kind === 'ultLock' || m.kind === 'ultPower')) for (const x of v.battle.units) x.rage = 80;
  const fake = fakeOn ? new FakePulses(v, mods) : null;
  v.labAfterStep = () => fake?.tick();
  void v.run();
  (window as unknown as { __battle?: BattleView }).__battle = v;
  renderPanel();
}

/** Đồng hồ GSAP tự đẩy khi tua (khung ẩn thì rAF và ticker GSAP đứng, mở màn chờ delayedCall sẽ kẹt). */
let gsapClock = -1;

/** Một khung giả ms mili giây: GSAP rồi BattleView (sim, hạt, bảng luật), rồi vẽ. */
function frame(ms: number) {
  const v = view;
  if (!v) return;
  if (gsapClock < 0) { gsap.ticker.lagSmoothing(0); gsapClock = gsap.ticker.time; }
  gsapClock += ms / 1000;
  gsap.updateRoot(gsapClock);
  (v as unknown as { tick: (x: { deltaMS: number }) => void }).tick({ deltaMS: ms });
  app.render();
}

/** Tua tới giây t của sim mà vẫn diễn sự kiện (chụp đúng khoảnh khắc, chạy cả khi khung ẩn). */
function skipTo(t: number) {
  const v = view;
  if (!v) return;
  const b = v.battle;
  let last = b.time, still = 0;
  while (b.time < t && !b.done && still < 400) {
    frame(50);
    still = b.time === last ? still + 1 : 0;
    last = b.time;
  }
}

/** Chạy n khung giả (giữ hình đứng giữa hiệu ứng để chụp). */
function step(n = 1, ms = 16) { for (let i = 0; i < n; i++) frame(ms); }

/**
 * Chạy từng khung 16 ms tới khi sim phát sự kiện khớp (pulse có source, hoặc 'ult' là tuyệt kỹ của phe side) sau giây after,
 * rồi chạy thêm extra khung: dừng hình đúng lúc hiệu ứng của luật đang hiện để chụp. Trả thời điểm sự kiện (null nếu hết trận).
 */
function capture(what: string, after = 0, extra = 3, side?: 0 | 1) {
  const v = view;
  if (!v) return null;
  const b = v.battle;
  for (let i = 0; i < 6000 && !b.done; i++) {
    const n = b.events.length;
    frame(16);
    if (b.time < after) continue;
    const hit = b.events.slice(n).find(e => (what === 'ult'
      ? e.t === 'attack' && e.ult && (side === undefined || v.battle.units.find(x => x.uid === e.actor)?.side === side)
      : e.t === 'pulse' && e.source === what));
    if (hit) { step(extra); return hit.time; }
  }
  return null;
}

/** Hạ máu boss xuống ngay dưới mốc pha n (1 là phases[0]) để đòn trúng kế tiếp đổi pha. */
function toPhase(n: number) {
  const v = view;
  if (!v || !state.pick.startsWith('boss:')) return;
  const id = state.pick.slice(5);
  const boss = v.battle.units.find(x => x.def.id === id && x.alive);
  const ph = content.heroes[id]?.phases?.[n - 1];
  if (!boss || !ph) return;
  boss.hp = Math.max(1, Math.min(boss.hp, Math.floor(boss.maxHp * (ph.hpBelow - 0.005))));
}

// Bảng điều khiển

function h(tag: string, attrs: Record<string, string> = {}, ...kids: Array<Node | string>) {
  const el = document.createElement(tag);
  for (const [k, val] of Object.entries(attrs)) el.setAttribute(k, val);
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
  const mods = modsOf(state.pick);
  panel.append(
    h('h1', {}, 'Luật biến đổi trên sân'),
    h('h2', {}, 'Từng luật'),
    h('div', { class: 'row' }, ...MODIFIER_KINDS.map(k => button(KIND_LABEL[k], state.pick === k, () => build(k)))),
    h('h2', {}, 'Luật chương Tinh Anh'),
    h('div', { class: 'row' }, ...eliteData.chapters.map(c => button(`Ch ${c.chapter}`, state.pick === `ch${c.chapter}`, () => build(`ch${c.chapter}`)))),
    h('h2', {}, 'Boss pha đổi luật'),
    h('div', { class: 'row' }, ...PHASE_BOSSES.filter(id => content.heroes[id]).map(id => button(content.heroes[id]!.name, state.pick === `boss:${id}`, () => build(`boss:${id}`)))),
    ...(state.pick.startsWith('boss:') ? [h('div', { class: 'row' }, ...(content.heroes[state.pick.slice(5)]?.phases ?? []).map((ph, i) => button(`Tới pha ${i + 2}: ${ph.name}`, false, () => toPhase(i + 1))))] : []),
    h('h2', {}, 'Trận'),
    h('div', { class: 'row' },
      ...[1, 2, 3].map(s => button(`x${s}`, state.speed === s, () => { state.speed = s; view?.setSpeed(s); renderPanel(); })),
      button('Chạy lại', false, () => build()),
      button('Bỏ qua', false, () => view?.skip())),
    h('div', { class: 'row' },
      button('Bảng luật đầu trận', state.rules, () => { state.rules = !state.rules; build(); }),
      button('Giảm chuyển động', state.reduced, () => { state.reduced = !state.reduced; build(); })),
    h('div', { class: 'row' },
      button('Giả: tự nhận', state.fake === 'auto', () => { state.fake = 'auto'; build(); }),
      button('Luôn giả', state.fake === '1', () => { state.fake = '1'; build(); }),
      button('Không giả', state.fake === '0', () => { state.fake = '0'; build(); })),
    h('div', { class: 'row' }, h('span', { class: `tag ${fakeOn ? 'fake' : 'real'}` }, fakeOn ? 'pulse: giả' : `pulse sim: ${[...realPulses].join(', ') || 'không có'}`)),
    h('h2', {}, 'Đang áp'),
    ...mods.map(m => { const t = modifierText(m); return h('p', { class: 'note' }, `${t.name}: ${t.desc}`); }),
    h('p', { class: 'note' }, result || 'Đang đánh...'),
    h('p', { class: 'note' }, 'Vùng Chậm: vòng xanh mờ, ai đứng trong có dấu dưới chân. Vùng Quảng Cáo: dấu xanh dưới chân hàng bị chậm, rơi vệt khi chạy. Bảo Trì: ổ khóa cạnh thanh máu, rung khi nộ đầy, vỡ lúc hết giờ khóa. Nerf, Buff tuyệt kỹ: nhãn và mũi tên khi tung. Phản Đòn: tia cam từ người bị đánh về kẻ đánh. Lạm Phát: mũi tên hồng đi lên, nhãn có số lần cộng dồn. Sân Độc: chớp xanh độc trên nửa sân, bọt dưới chân.')
  );
}

const stats = () => {
  if (!view) return null;
  return { ...view.labStats(), mods: view.mods.stats(), time: view.battle.time };
};

if (!fit) startPerf(app, hud, {
  force: true,
  extra: () => {
    const s = stats();
    if (!s) return '';
    return `luật ${state.pick}  t ${s.time.toFixed(1)}  còn ${hudTime}s\nhạt ${s.particles}  sprite ${s.sprites}  tween ${s.tweens}  dấu ${s.mods.marks}  khóa ${s.mods.locks}`;
  }
});

Object.assign(window, { __mods: { get view() { return view; }, state, build, skipTo, step, capture, stats, toPhase } });
build();
