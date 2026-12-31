// Trang thử Hợp Kích (chỉ chạy ở dev server): BattleView thật, đội có cặp (5 sao, cấp lv) bật
// TeamInput.combo gặp chính nó tắt cờ, nên cặp chắc chắn tới lượt Hợp Kích. Chạy sim trước một lần để biết giây Hợp Kích đầu tiên
// (cut-in ComboCutin, phần extra timeline combo_<id>), rồi chạy trận thật ở tốc độ đã chọn.
// Query: c=<id cặp> (mặc định cặp đầu), lv=<cấp> (mặc định 80), fit=1 (sân lấp cửa sổ, ẩn bảng để chụp 390x844).
// window.__combo: build(id), first (giây Hợp Kích đầu tiên theo sim), view.
import gsap from 'gsap';
import type { Application } from 'pixi.js';
import { comboList, content } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { getApp } from '../battle/host';
import { BattleView } from '../battle/BattleView';

const q = new URLSearchParams(location.search);
const LV = Number(q.get('lv') ?? 80);
if (q.get('fit') === '1') document.body.classList.add('fit');

const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();

/** Ba tướng đệm cố định (không thuộc cặp nào), như bộ đo combo-balance. */
const inCombo = new Set(comboList.flatMap(c => c.heroes));
const FILLERS = (['warrior', 'control', 'support'] as const).map(role =>
  Object.values(content.heroes).find(h => h.rarity === 'SSR' && h.role === role && !h.monster && !inCombo.has(h.id))!.id);

function teamOf(ids: readonly string[]): UnitInput[] {
  const front = [1, 0, 2], mid = [4, 3, 5], back = [7, 6, 8];
  const used = new Set<number>();
  return ids.map(heroId => {
    const def = content.heroes[heroId]!;
    const rows = def.role === 'assassin' ? [mid, front, back] : ['tank', 'warrior'].includes(def.role) ? [front, mid, back] : [back, mid, front];
    const cell = rows.flat().find(c => !used.has(c))!;
    used.add(cell);
    return { heroId, cell, level: LV, star: 5, awakened: true };
  });
}

let view: BattleView | null = null;
let current = q.get('c') ?? comboList[0]!.id;
let first: number | null = null;
let speed = 1;

function inputFor(id: string, seed: number): BattleInput {
  const def = comboList.find(c => c.id === id)!;
  const units = teamOf([...def.heroes, ...FILLERS]);
  return { seed, left: { units, combo: true }, right: { units } };
}

/** Seed đầu tiên mà sim có Hợp Kích trước giây 40, cùng giây đó. */
function pickSeed(id: string): { seed: number; at: number | null } {
  for (let seed = 1; seed < 40; seed++) {
    const log = simulateBattle(inputFor(id, seed), content);
    const e = log.events.find(x => x.t === 'attack' && x.combo);
    if (e && e.time < 40) return { seed, at: e.time };
  }
  return { seed: 1, at: null };
}

function build(id = current) {
  current = id;
  gsap.ticker.tick();
  for (const t of gsap.globalTimeline.getChildren(true, true, true)) t.kill();
  view?.destroy();
  const { seed, at } = pickSeed(id);
  first = at;
  const v = new BattleView(app, inputFor(id, seed), content, { onEnd: () => { if (view === v) render(); } });
  view = v;
  v.setSpeed(speed);
  void v.run();
  render();
}

function render() {
  const def = comboList.find(c => c.id === current)!;
  hud.textContent = `${def.name}\n${def.heroes.map(h => content.heroes[h]?.name).join(' + ')}\nHợp Kích đầu ở giây ${first === null ? 'không có' : first.toFixed(1)}`;
  panel.innerHTML = '';
  const h = document.createElement('h1');
  h.textContent = 'Hợp Kích';
  panel.append(h);
  const note = document.createElement('div');
  note.className = 'note';
  note.textContent = `Đội có cặp, cấp ${LV}, 5 sao, bật Hợp Kích gặp chính nó tắt Hợp Kích. Đệm: ${FILLERS.map(f => content.heroes[f]?.name).join(', ')}.`;
  panel.append(note);
  const sp = document.createElement('div');
  sp.className = 'row';
  for (const s of [0.5, 1, 2]) {
    const b = document.createElement('button');
    b.textContent = `x${s}`;
    if (s === speed) b.className = 'on';
    b.onclick = () => { speed = s; view?.setSpeed(s); render(); };
    sp.append(b);
  }
  const again = document.createElement('button');
  again.textContent = 'Chạy lại';
  again.onclick = () => build();
  sp.append(again);
  panel.append(sp);
  const list = document.createElement('div');
  list.className = 'row';
  for (const c of comboList) {
    const b = document.createElement('button');
    b.textContent = c.name;
    if (c.id === current) b.className = 'on';
    b.onclick = () => build(c.id);
    list.append(b);
  }
  panel.append(list);
}

build();
(window as unknown as { __combo: unknown }).__combo = { build, get first() { return first; }, get view() { return view; } };
