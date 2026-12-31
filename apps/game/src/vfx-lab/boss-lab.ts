// Trang thử hiệu ứng Săn Boss (http://localhost:5235/src/vfx-lab/boss.html, chỉ chạy ở dev server).
// Dựng BattleView chế độ boss như màn trận thật (bố cục, cỡ boss, nền của boss do vẽ) với BossFx của nó.
// Hai cách chạy:
//   - Sân thử: sim đứng yên, bấm từng hiệu ứng của BossFx (xuất hiện, pha, nổi điên, quầng, đòn lớn, trúng đòn, 5 tướng đánh
//     dồn, boss gục) và tuyệt kỹ của boss (đường labCast, chạy timeline thật trong skills/monsters.json).
//   - Trận thật: chạy sim 60 giây với đội 5 tướng có rig và boss đã chọn (máu đặt để đi qua đủ pha).
// Query: boss=<id>, fight=1 (vào trận thật ngay), fit=1 (sân lấp cửa sổ, ẩn bảng), lv=<cấp đội>.
// window.__bossfx: play(tên), fight(), reset(), step(khung, ms), stats(), boss(id); tên là appear, phase, rage, aura, slam,
// hit, big, storm, kill, ult, ult2, clear. Khung trình duyệt ẩn thì rAF dừng: step tự đẩy ticker của Pixi và GSAP.
import gsap from 'gsap';
import type { Application } from 'pixi.js';
import { bossBattle, bossData, content } from '@nxt/data';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { getApp, loadBattleBg } from '../battle/host';
import { BattleView } from '../battle/BattleView';
import type { BossBody, BossFx, Pt } from '../battle/vfx/BossFx';
import { bossInkLayers } from '../battle/vfx/custom/monsters';

const BOSSES = ['yeu_quai_giat_lag', 'thang_dem_nguoi', 'dai_bang_tinh', 'chan_tinh', 'ho_canh_duong_cuong', 'xe_keo_nguoc', 'chot_rut'] as const;

const q = new URLSearchParams(location.search);
const state = {
  boss: (BOSSES as readonly string[]).includes(q.get('boss') ?? '') ? q.get('boss')! : BOSSES[0] as string,
  fight: q.get('fight') === '1',
  lv: Number(q.get('lv') ?? 0) || 40,
  speed: 1,
  aura: false
};
const fit = q.get('fit') === '1';
if (fit) document.body.classList.add('fit');

const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();
gsap.ticker.lagSmoothing(0);

// Đếm draw call
let draws = 0;
{
  const gl = (app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
  if (gl) for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
    const orig = (gl[name] as (...a: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { draws++; orig(...a); };
  }
}
const meter = { frames: 0, sum: 0, max: 0, last: 0, partPeak: 0 };
app.ticker.add(() => {
  meter.last = draws; draws = 0;
  meter.frames++; meter.sum += meter.last; meter.max = Math.max(meter.max, meter.last);
}, undefined, -100);

// Trận

/** Đội ta: 5 tướng đã có rig (bỏ tướng chưa có dữ liệu). */
function team(lv: number): UnitInput[] {
  const pick: Array<[string, number]> = [['lu_bo', 0], ['tru_bat_gioi', 1], ['thanh_giong', 2], ['chu_du', 6], ['luu_bi', 8]];
  return pick.filter(([id]) => content.heroes[id]).map(([heroId, cell]) => ({ heroId, cell, level: lv, star: 4 }));
}

let view: BattleView | null = null;
let bossUid = '';
let heroUids: string[] = [];

function inputFor(): BattleInput {
  // Máu boss đủ để đội lv 40 bào qua mọi pha trong khoảng 40 đến 60 giây (chỉ để xem hiệu ứng, không phải số dò của data-boss).
  const stage = 60;
  const maxHp = state.fight ? 900000 : 2e6;
  const def = bossBattle(state.boss, stage, maxHp)!;
  return {
    seed: 7, mode: 'boss', maxTime: def.maxTime,
    left: { units: team(state.lv) }, right: { units: [def.unit] },
    ...(def.modifiers.length ? { modifiers: def.modifiers } : {})
  };
}

async function build() {
  view?.destroy();
  view = null;
  const input = inputFor();
  // Đường dẫn nền trong bosses.json tương đối với gốc trang ("bg/ch02.webp"); trang thử nằm ở /src/vfx-lab nên thêm "/".
  const raw = bossData.bosses.find(b => b.id === state.boss)?.bg;
  const bg = raw ? `/${raw.replace(/^\//, '')}` : undefined;
  await loadBattleBg(bg);
  const v = new BattleView(app, input, content, { mode: 'boss', bg, onEnd: () => { if (view === v) renderHud(); } });
  view = v;
  v.setSpeed(state.speed);
  const units = v.labUnits();
  bossUid = units.find(u => u.side === 1)?.uid ?? '';
  heroUids = units.filter(u => u.side === 0).map(u => u.uid);
  state.aura = false;
  if (state.fight) void v.run();
  renderPanel();
}

function fxOf(): BossFx | null { return view?.bossFx ?? null; }

function bossView() { return view?.labUnits().find(u => u.uid === bossUid)?.view ?? null; }

/** Thân boss theo con rối đang đứng (lab tự tính; trận thật do BattleView truyền). */
const body: BossBody = { x: 0, y: 0, r: 0 };
function bossBody(): BossBody {
  const b = bossView();
  if (b) { body.x = b.root.x; body.y = b.root.y; body.r = Math.max(40, b.height * 0.3); }
  return body;
}
app.ticker.add(() => { if (state.aura) bossBody(); });

function heroFeet(): Pt[] {
  return (view?.labUnits() ?? []).filter(u => u.side === 0 && u.view.alive).map(u => ({ x: u.view.root.x, y: u.view.root.y }));
}

function hitPoint(): Pt {
  const b = bossBody();
  return { x: b.x + (Math.random() - 0.5) * b.r * 1.2, y: b.y - b.r * (0.7 + Math.random() * 1.6) };
}

/** 5 tướng đánh dồn trong 3 giây: mỗi tướng một đòn mỗi 0,25 đến 0,55 giây, 15% chí mạng (thử giới hạn tần suất). */
let storm = 0;
const stormNext = [0, 0, 0, 0, 0];
app.ticker.add(t => {
  if (storm <= 0 || !fxOf()) return;
  const dt = t.deltaMS / 1000;
  storm -= dt;
  for (let i = 0; i < 5; i++) {
    stormNext[i]! -= dt;
    if (stormNext[i]! <= 0) {
      stormNext[i] = 0.25 + Math.random() * 0.3;
      fxOf()!.hit(hitPoint(), Math.random() < 0.15);
    }
  }
});

function ultOf(phase2: boolean): string | null {
  const h = content.heroes[state.boss];
  if (!h) return null;
  if (!phase2) return h.ultimate?.id ?? null;
  for (const p of h.phases ?? []) if (p.ultimate) return p.ultimate.id;
  return null;
}

function play(name: string) {
  const f = fxOf();
  if (!view) return;
  if (name === 'ult' || name === 'ult2') {
    const id = ultOf(name === 'ult2');
    // Đường labCast của BattleView: attack, impact như sim phát, nên timeline của chiêu và BossFx.slam chạy như trận thật.
    if (id) view.labCast(bossUid, id, heroUids, { ult: true });
    return;
  }
  if (!f) return;
  const b = bossBody();
  switch (name) {
    case 'appear': f.appear(b); break;
    case 'phase': f.phase(b, 1, false); break;
    case 'rage': f.phase(b, 2, true); state.aura = true; break;
    case 'aura': state.aura = !state.aura; f.aura(state.aura, b); break;
    case 'slam': f.slam(b, heroFeet()); break;
    case 'hit': f.hit(hitPoint(), false); break;
    case 'big': f.hit(hitPoint(), true); break;
    case 'storm': storm = 3; break;
    case 'kill': f.kill(b); state.aura = false; break;
    case 'clear': f.clear(); state.aura = false; break;
  }
  renderPanel();
}
// Bảng

function button(label: string, on: boolean, fn: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  if (on) b.className = 'on';
  b.onclick = fn;
  return b;
}

function row(...els: HTMLElement[]) {
  const d = document.createElement('div');
  d.className = 'row';
  d.append(...els);
  return d;
}

function h2(t: string) { const e = document.createElement('h2'); e.textContent = t; return e; }

function renderPanel() {
  if (fit) return;
  panel.innerHTML = '';
  const h1 = document.createElement('h1');
  h1.textContent = 'Săn Boss: hiệu ứng';
  panel.append(h1);
  panel.append(h2('Boss'));
  panel.append(row(...BOSSES.map(id => button(content.heroes[id]?.name ?? id, state.boss === id, () => { state.boss = id; void build(); }))));
  panel.append(h2('Cách chạy'));
  panel.append(row(
    button('Sân thử', !state.fight, () => { state.fight = false; void build(); }),
    button('Trận thật 60 giây', state.fight, () => { state.fight = true; void build(); }),
    ...[1, 2, 3].map(s => button(`x${s}`, state.speed === s, () => { state.speed = s; view?.setSpeed(s); renderPanel(); }))
  ));
  if (!state.fight) {
    panel.append(h2('BossFx'));
    panel.append(row(
      button('Xuất hiện', false, () => play('appear')),
      button('Chuyển pha', false, () => play('phase')),
      button('Pha cuối nổi điên', false, () => play('rage')),
      button(state.aura ? 'Tắt quầng' : 'Bật quầng', state.aura, () => play('aura'))
    ));
    panel.append(row(
      button('Đòn lớn (sóng chấn)', false, () => play('slam')),
      button('Trúng thường', false, () => play('hit')),
      button('Trúng lớn', false, () => play('big')),
      button('5 tướng đánh 3 giây', false, () => play('storm')),
      button('Boss gục', false, () => play('kill')),
      button('Xóa', false, () => play('clear'))
    ));
    panel.append(h2('Tuyệt kỹ của boss'));
    const h = content.heroes[state.boss];
    const u2 = (h?.phases ?? []).find(p => p.ultimate)?.ultimate;
    panel.append(row(
      button(h?.ultimate?.name ?? 'Tuyệt kỹ', false, () => play('ult')),
      ...(u2 ? [button(`${u2.name} (pha sau)`, false, () => play('ult2'))] : [])
    ));
  }
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Lớp BossFx: under dưới đơn vị, over trên đơn vị, chung một texture canvas. Số draw call ở góc trái là của cả khung.';
  panel.append(note);
}

function renderHud() {
  const s = view?.fx.stats();
  const b = fxOf()?.stats();
  const avg = meter.frames ? (meter.sum / meter.frames).toFixed(1) : '0';
  if (s) meter.partPeak = Math.max(meter.partPeak, s.particles);
  const sim = view?.battle;
  hud.textContent = [
    `draw ${meter.last} (tb ${avg}, max ${meter.max})`,
    `hạt ${s?.particles ?? 0} (đỉnh ${meter.partPeak}, cắt ${s?.dropped ?? 0})`,
    b ? `boss: đất ${b.ground} thân ${b.top} bay ${b.flyers} chấn ${b.runners} quầng ${b.aura ? 'bật' : 'tắt'}` : 'BossFx: chưa có (BattleView chưa tạo)',
    b ? `trúng ${b.hits}/${b.hitCalls}` : '',
    sim ? `giây ${sim.time.toFixed(1)}${sim.done ? ' xong' : ''}` : ''
  ].join('\n');
}
app.ticker.add(renderHud);

// Điều khiển từ ngoài (soát khi khung ẩn)

let fakeNow = 0;
(window as unknown as Record<string, unknown>)['__bossfx'] = {
  play,
  view: () => view,
  fight: () => { state.fight = true; void build(); },
  reset: () => { meter.frames = 0; meter.sum = 0; meter.max = 0; meter.partPeak = 0; },
  boss: (id: string) => { state.boss = id; void build(); },
  /** Đẩy n khung ms mili giây (Pixi ticker và GSAP), cho khung trình duyệt ẩn. */
  step: (n: number, ms = 16) => {
    for (let i = 0; i < n; i++) {
      fakeNow = (fakeNow || performance.now()) + ms;
      gsap.ticker.tick();
      app.ticker.update(fakeNow);
    }
    return { draws: meter.last, max: meter.max, avg: meter.frames ? meter.sum / meter.frames : 0, peak: meter.partPeak, fx: fxOf()?.stats(), stage: view?.fx.stats(), time: view?.battle.time };
  },
  /**
   * Chạy n khung theo đồng hồ thật (GSAP tính thời gian theo đồng hồ thật nên mở màn, cut-in của trận chỉ chạy khi thời gian
   * thật trôi): nhường luồng bằng MessageChannel (không bị kìm như setTimeout khi khung ẩn) tới khi đủ ms rồi đẩy một khung.
   */
  realStep: async (n: number, ms = 16) => {
    const ch = new MessageChannel();
    const tick = () => new Promise<void>(r => { ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
    let last = performance.now();
    for (let i = 0; i < n; i++) {
      while (performance.now() - last < ms) await tick();
      last = performance.now();
      gsap.ticker.tick();
      app.ticker.update(last);
      fakeNow = last;
    }
    return { draws: meter.last, max: meter.max, avg: meter.frames ? meter.sum / meter.frames : 0, peak: meter.partPeak, fx: fxOf()?.stats(), stage: view?.fx.stats(), time: view?.battle.time };
  },
  /** Đếm draw call của một lần vẽ khung hiện tại: cả khung, khi ẩn lớp BossFx, khi ẩn cả lớp mực tuyệt kỹ boss. */
  measure: () => {
    const f = fxOf();
    if (!view || !f) return null;
    const count = () => { draws = 0; app.renderer.render(app.stage); const d = draws; draws = 0; return d; };
    const all = count();
    f.under.visible = false; f.over.visible = false;
    const noFx = count();
    const ink = bossInkLayers(view.fx) ?? [];
    for (const c of ink) c.visible = false;
    const noInk = count();
    for (const c of ink) c.visible = true;
    f.under.visible = true; f.over.visible = true;
    return { all, bossFx: all - noFx, ink: noFx - noInk, rest: noInk };
  },
  /** Vẽ khung hiện tại ra ảnh đè lên canvas (khung ẩn không trình bày canvas WebGL nên ảnh chụp màn hình bị cũ); off bỏ ảnh. */
  snap: (off = false) => {
    let img = document.getElementById('snap') as HTMLImageElement | null;
    if (off) { img?.remove(); return; }
    app.renderer.render(app.stage);
    const url = (app.canvas as HTMLCanvasElement).toDataURL('image/png');
    if (!img) {
      img = document.createElement('img');
      img.id = 'snap';
      img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none';
      stageEl.append(img);
    }
    img.src = url;
  },
  stats: () => ({ draws: meter.last, max: meter.max, avg: meter.frames ? meter.sum / meter.frames : 0, peak: meter.partPeak, fx: fxOf()?.stats(), stage: view?.fx.stats(), time: view?.battle.time })
};

await build();
