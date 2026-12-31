// Trang soát animation (chỉ dùng khi phát triển). Hai chế độ, chọn trên thanh điều khiển (mọi lựa chọn nằm trong URL):
//   grid: mỗi hàng một tướng, mỗi cột một thời điểm. Vẽ tĩnh một lần nên chụp được cả khi tab bị ẩn (rAF không chạy).
//     Mốc chạm (hit) được tô vàng.
//     pairs=<tướng>:<animation>,... mỗi hàng một cặp riêng (thay cho anim và heroes): soát nhiều chiêu của một tướng, hoặc
//     nhiều tướng mỗi người một chiêu, trên một tờ. Mỗi hàng tự chia mốc theo hit của animation đó.
//   live: mỗi ô một tướng chạy lặp animation ở tốc độ chọn, có vệt vũ khí (WeaponTrail như trong trận) và bóng mờ đuổi
//     theo (Afterimage) để soát kênh spin, xoay người, lướt. at=<giây> hoặc at=hit dừng mọi ô ở một thời điểm.
import { Application, Container, Graphics, Text } from 'pixi.js';
import { createPuppet, loadRigs } from '../battle/puppet/rigs';
import { ANIMS } from '../battle/puppet/anims';
import { PLANNED_CORE_ANIMS } from '../battle/puppet/animKit';
import { motionFlags } from '../battle/puppet/motion';
import { Afterimage } from '../battle/puppet/Puppet';
import type { Puppet } from '../battle/puppet/Puppet';
import type { AnimDef, AnimName } from '../battle/puppet/types';
import { DEFAULT_TRAIL, WeaponTrail } from '../battle/vfx/WeaponTrail';

const ALL_RIGS = 'lu_bo,tru_bat_gioi,thanh_giong,chu_du,gia_cat_luong,luu_bi,tao_thao,chu_cuoi,ton_ngo_khong,duong_tang,__dummy__';
const params = new URLSearchParams(location.search);
const anim = (params.get('anim') ?? 'slash') as AnimName;
const heroes = (params.get('heroes') ?? 'lu_bo,tru_bat_gioi,thanh_giong,chu_du').split(',').filter(Boolean);
const mode = params.get('mode') === 'live' ? 'live' : 'grid';
const speed = Number(params.get('speed') ?? 1);
const trailOn = params.get('trail') !== '0';
const ghostOn = params.get('ghost') === '1';
const trailAll = params.get('win') === 'all';
const atParam = params.get('at');
const COLS = Number(params.get('cols') ?? (mode === 'live' ? 6 : 7));
const CELL_W = Number(params.get('cw') ?? 230), CELL_H = Number(params.get('ch') ?? 250), H = Number(params.get('h') ?? 170);

const def: AnimDef = ANIMS[anim];

// Thanh điều khiển
const bar = document.getElementById('bar')!;
const go = (over: Record<string, string | number>) => {
  const q = new URLSearchParams(location.search);
  for (const [key, v] of Object.entries(over)) { if (v === '') q.delete(key); else q.set(key, String(v)); }
  location.search = q.toString();
};
const ctl = document.createElement('div');
ctl.className = 'ctl';
const sel = document.createElement('select');
const core = document.createElement('optgroup'); core.label = 'Bộ lõi';
const rest = document.createElement('optgroup'); rest.label = 'Khác';
for (const name of Object.keys(ANIMS)) {
  const o = document.createElement('option');
  o.value = name; o.textContent = name; o.selected = name === anim;
  (name in PLANNED_CORE_ANIMS ? core : rest).appendChild(o);
}
sel.append(core, rest);
sel.onchange = () => go({ anim: sel.value, at: '' });
const heroIn = document.createElement('input');
heroIn.value = heroes.join(','); heroIn.size = 40; heroIn.title = 'Danh sách id tướng, cách nhau dấu phẩy; __dummy__ là hình nộm';
heroIn.onchange = () => go({ heroes: heroIn.value.replace(/\s+/g, '') });
const allBtn = button('10 rig và hình nộm', () => go({ heroes: ALL_RIGS }));
const spd = document.createElement('select');
for (const v of [0.1, 0.25, 0.5, 1, 1.5, 2]) {
  const o = document.createElement('option'); o.value = String(v); o.textContent = `tốc độ ${v}`; o.selected = v === speed; spd.appendChild(o);
}
spd.onchange = () => go({ speed: spd.value });
const gridBtn = button('Lưới khung', () => go({ mode: 'grid', at: '' }), mode === 'grid');
const liveBtn = button('Chạy', () => go({ mode: 'live', at: '' }), mode === 'live' && !atParam);
const hitBtn = button('Dừng ở khung chạm', () => go({ mode: 'live', at: 'hit' }), mode === 'live' && atParam === 'hit');
const trailBtn = button(trailOn ? 'Vệt: bật' : 'Vệt: tắt', () => go({ trail: trailOn ? 0 : '' }), trailOn);
const winBtn = button(trailAll ? 'Vệt cả đòn' : 'Vệt quanh mốc chạm', () => go({ win: trailAll ? '' : 'all' }), trailAll);
const ghostBtn = button(ghostOn ? 'Bóng mờ: bật' : 'Bóng mờ: tắt', () => go({ ghost: ghostOn ? '' : 1 }), ghostOn);
const info = document.createElement('span');
info.className = 'info';
info.textContent = `${anim}: dài ${def.duration}s, mốc chạm ${def.hit ?? 'không'}${anim in PLANNED_CORE_ANIMS ? `. ${PLANNED_CORE_ANIMS[anim]}` : ''}`;
ctl.append(sel, heroIn, allBtn, spd, gridBtn, liveBtn, hitBtn, trailBtn, winBtn, ghostBtn, info);
bar.appendChild(ctl);

function button(text: string, onClick: () => void, on = false) {
  const b = document.createElement('button');
  b.textContent = text; b.onclick = onClick;
  if (on) b.className = 'on';
  return b;
}

// Vẽ
// Mốc của lưới: chia đều theo số cột, mốc chạm thế vào ô gần nhất. ?t=0,0.2,hit,beats tự chọn mốc (chữ hit là mốc chạm, beats
// là mọi nhát phụ của chuỗi động tác); nhiều mốc hơn số cột thì xuống dòng.
let times = Array.from({ length: COLS }, (_, i) => (def.duration * i) / (COLS - 1));
if (def.hit !== undefined) times[Math.min(COLS - 2, Math.round((def.hit / def.duration) * (COLS - 1)))] = def.hit;
const tList = params.get('t');
if (tList) times = tList.split(',').flatMap(x => x === 'hit' ? [def.hit ?? 0] : x === 'beats' ? def.beats ?? [] : [Number(x)])
  .filter(x => Number.isFinite(x)).sort((a, b) => a - b);
const lines = Math.ceil(times.length / COLS);
const pairs = (params.get('pairs') ?? '').split(',').map(x => x.split(':') as [string, AnimName]).filter(([id, a]) => id && a in ANIMS);
const rows = pairs.length ? pairs.length : mode === 'grid' ? heroes.length * lines : Math.ceil(heroes.length / COLS);
const cols = mode === 'grid' ? COLS : Math.min(COLS, heroes.length);
const app = new Application();
// preserveDrawingBuffer: cảnh đứng hình (lưới, at=) vẫn chụp được khi trình duyệt ghép lại trang mà không vẽ khung mới.
await app.init({ width: CELL_W * cols, height: CELL_H * rows, background: '#2b2357', antialias: true, preserveDrawingBuffer: true });
document.getElementById('app')!.appendChild(app.canvas);
await loadRigs(app.renderer);

const puppets: Puppet[] = [];
// Nền và nhãn ở lớp dưới, con rối ở lớp trên: vũ khí thò sang ô bên cạnh không bị nền ô đó đè mất.
const under = new Container();
const ghosts = new Container();
const over = new Container();
const trails = new Container();
app.stage.addChild(under, ghosts, over, trails);

function cell(col: number, row: number, id: string, text: string, isHit: boolean) {
  const c = new Container();
  c.position.set(col * CELL_W, row * CELL_H);
  const bg = new Graphics().rect(2, 2, CELL_W - 4, CELL_H - 4).fill(isHit ? 0x4a3d12 : 0x241c48);
  const label = new Text({ text, style: { fill: '#ffffff', fontSize: 12 } });
  label.position.set(6, 4);
  c.addChild(bg, label);
  under.addChild(c);
  const top = new Container();
  top.position.copyFrom(c.position);
  const { puppet } = createPuppet(id);
  const s = H / puppet.rigHeight;
  puppet.scale.set(s);
  puppet.position.set(CELL_W * 0.45, CELL_H - 18);
  top.addChild(puppet);
  over.addChild(top);
  puppets.push(puppet);
  return { top, puppet };
}

/** Mốc của một hàng pairs: hai mốc lấy đà, hit, rồi chia đều phần sau; nhát phụ thế vào ô gần nhất. */
function pairTimes(a: typeof def): number[] {
  const hit = a.hit ?? a.duration / 2, pre = Math.max(2, Math.round(COLS * 0.4));
  const ts = Array.from({ length: COLS }, (_, i) => (i <= pre ? (hit * i) / pre : hit + ((a.duration - hit) * (i - pre)) / (COLS - pre)));
  for (const b of a.beats ?? []) {
    let j = 1;
    for (let i = 1; i < COLS; i++) if (i !== pre && Math.abs(ts[i]! - b) < Math.abs(ts[j]! - b)) j = i;
    if (j !== pre) ts[j] = b;
  }
  return ts;
}

if (pairs.length) {
  motionFlags.spring = false;
  motionFlags.smear = false;
  pairs.forEach(([id, name], row) => {
    const a = ANIMS[name];
    pairTimes(a).forEach((t, i) => {
      const { puppet } = cell(i, row, id, `${i ? '' : `${name} `}${t.toFixed(2)}${a.beats?.includes(t) ? ' nhịp' : ''}`, t === a.hit);
      // Animation có alts thì play tự luân phiên: gọi tới khi đúng tên.
      for (let n = 0; n < 4; n++) { puppet.play(name); if (puppet.current === name) break; }
      puppet.seek(t);
    });
  });
  app.render();
} else if (mode === 'grid') {
  // Mỗi ô nhảy thẳng tới một thời điểm: lò xo và vệt nhòe cần lịch sử từng khung nên tắt, chỉ còn nội suy spline.
  motionFlags.spring = false;
  motionFlags.smear = false;
  heroes.forEach((id, row) => {
    times.forEach((t, i) => {
      const isHit = def.hit !== undefined && Math.abs(t - def.hit) < 1e-6;
      const beat = def.beats?.some(b => Math.abs(t - b) < 1e-6) ? ' nhịp' : '';
      const { puppet } = cell(i % COLS, row * lines + Math.floor(i / COLS), id, `${id} t=${t.toFixed(2)}${beat}`, isHit);
      puppet.play(anim);
      // Không gọi update với t >= duration: animation không lặp sẽ tự về idle.
      puppet.update(Math.min(t, def.duration - 1e-4));
    });
  });
  app.render();
} else {
  const at = atParam === 'hit' ? def.hit ?? 0 : atParam !== null ? Number(atParam) : null;
  const style = { ...DEFAULT_TRAIL, color: '#7fe0ff', core: '#ffffff', life: 0.22, window: trailAll ? [0, 99] as [number, number] : DEFAULT_TRAIL.window };
  const units = heroes.map((id, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const { top, puppet } = cell(col, row, id, id, false);
    const src = {
      puppet,
      toWorld(px: number, py: number, out: { x: number; y: number }) {
        out.x = top.x + puppet.x + puppet.scale.x * px;
        out.y = top.y + puppet.y + puppet.scale.y * py;
        return out;
      }
    };
    const trail = new WeaponTrail(trails, src);
    trail.style(style);
    if (!trailOn) trail.clear();
    const ghost = new Afterimage(puppet, ghosts, 8);
    const place = { x: top.x + puppet.x, y: top.y + puppet.y, sx: puppet.scale.x, sy: puppet.scale.y, z: 0 };
    return { puppet, trail, ghost, place, wait: 0 };
  });
  const start = (u: typeof units[number]) => {
    u.puppet.play(anim);
    u.trail.clear();
    if (ghostOn) u.ghost.start({ count: 6, interval: 0.05, alpha: 0.55, color: '#8fd8ff', life: 0.3 });
  };
  units.forEach(start);
  if (at !== null) {
    // Chạy từng khung 1/60 giây tới thời điểm at để vệt vũ khí và bóng mờ có đủ lịch sử như lúc chạy thật, rồi đứng hình.
    const end = Math.min(at, def.duration - 1e-4), step = 1 / 60;
    for (let t = 0; t < end - 1e-6; t += step) {
      const dt = Math.min(step, end - t);
      for (const u of units) {
        u.puppet.update(dt);
        if (trailOn) u.trail.update(dt);
        u.ghost.update(dt, u.place);
      }
    }
    app.render();
  } else {
    app.ticker.add(tk => {
      const dt = Math.min(0.05, tk.deltaMS / 1000) * speed;
      for (const u of units) {
        if (u.puppet.current !== anim && !def.loop) {
          // Chạy xong: nghỉ một nhịp rồi chạy lại.
          u.wait += dt;
          if (u.wait > 0.35) { u.wait = 0; start(u); }
        }
        u.puppet.update(dt);
        if (trailOn) u.trail.update(dt);
        u.ghost.update(dt, u.place);
      }
    });
  }
}
Object.assign(window, { __ready: true, __puppets: puppets });
