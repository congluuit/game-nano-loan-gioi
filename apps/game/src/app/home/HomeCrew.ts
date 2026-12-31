// Tướng đội hình đi dạo trên bản đồ màn Nhà bằng con rối.
// API cho ui-home-map:
//   const crew = mountHomeCrew(host, heroIds, opts?)   // host: phần tử bản đồ cỡ toàn tranh (cao = rộng x aspect), position khác static
//   crew.destroy()                                      // gỡ canvas, ticker, listener; gọi khi rời màn Nhà
//   opts.paths   đường đi theo phần trăm (x theo bề rộng, y theo chiều cao toàn bản đồ); bỏ trống thì đọc khóa `paths`
//                của /ui/home/map.json, không có nữa thì vòng quanh quảng trường (spots.idle hoặc giữa ngang, startY).
//   opts.onTap   chạm tướng; mặc định mở Xếp trận đội chiến dịch (openFormation()).
//   opts.size    chiều cao con rối theo phần trăm bề rộng bản đồ (mặc định 14).
// Tắt (trả handle rỗng) khi settings.quality là low, settings.reduceMotion hoặc prefers-reduced-motion; đổi cài đặt giữa chừng
// thì tự gỡ hoặc dựng lại. Dừng vẽ khi tab ẩn hoặc vùng tướng ra khỏi khung nhìn.
// Sống: mỗi 8 đến 15 giây một tướng dừng lại diễn một cảm xúc ngắn (cúi chào, mừng,
// tạo dáng, khóc, cầu, gầm...) bằng anim rig sẵn có; khoảng ba lần một là tung chiêu nhỏ (cast, slash, summon, stomp) kèm vòng
// mực thu nhỏ vẽ bằng code ở mốc chạm. Bóng chat của người chơi khác nổi trên đầu một tướng 3 giây, thưa (20 đến 35 giây một
// lần), không trùng tướng đang nói câu thoại. Câu lấy từ homeChatLine của net/chat.ts: tin Thế Giới thật gần đây khi
// có server và đã mở chat, không thì câu giả fakeChat của @nxt/data (tên bot Đấu trường).
// Nói qua lại (đề xuất 2): mỗi 20 đến 40 giây, khi hai tướng rảnh đi tới cạnh nhau, cả hai
// dừng, quay mặt vào nhau, người hỏi nói trước, người đáp sau 1,2 giây, mỗi bóng giữ 2,5 giây (câu ở story/homeBanter.ts,
// cặp riêng theo tướng ưu tiên). Bóng người bên trái chìa sang trái, người bên phải chìa sang phải để không đè nhau, kẹp
// trong bề rộng bản đồ; cặp nào mà bóng sẽ đè HUD, nút Chính tuyến, ghim công trình (AVOID) thì bỏ, đợi cặp khác. Chạm con
// rối thì nó nói một câu (chạm lần nữa khi bóng còn hiện thì mở Xếp trận như cũ), chạm bóng thì nói câu khác. Nhún khi nói.
// Cách vẽ: một Application Pixi riêng nền trong suốt, canvas chỉ phủ hộp bao các đường đi (không phủ cả bản đồ dài) và không
// nhận chạm; vùng chạm từng tướng và bóng thoại là phần tử DOM dời bằng transform. Không dùng Application chung của trận vì
// rương treo máy (IdleCrew) mượn canvas đó trong popup. Chỉ nạp rig (ensureRigs, atlas ảnh dùng được ở mọi renderer), không
// dựng app trận; tướng chưa có art (hình nộm) bị bỏ qua: hình nộm nướng bằng renderer trận, nằm trong context WebGL kia.
// Không có texture nướng riêng: mất context WebGL thì Pixi tự nạp lại atlas, ticker vẽ lại ở khung sau.
// Chưa gộp vào canvas của HomeScene: lớp này nằm trong host bản đồ của ui-home-map, xen giữa các lớp DOM (biển tên, vùng chạm,
// bóng thoại) nên gộp phải đổi thứ tự lớp của cả màn Nhà.
import { Application, Container, Graphics, Ticker } from 'pixi.js';
import { createPuppet, ensureRigs, hasArt, rigFor } from '../../battle/puppet/rigs';
import { skinOf } from '@nxt/core';
import { skinArtId } from '../../skins/art';
import type { Puppet } from '../../battle/puppet/Puppet';
import type { AnimName } from '../../battle/puppet/anims';
import { ANIMS } from '../../battle/puppet/anims';
import { nextBark } from '../../story/barks';
import { nextTapLine, pickBanter } from '../../story/homeBanter';
import type { BarkKind } from '../../story/types';
import { useGame } from '../store';
import { homeChatLine } from '../../net/chat';
import { homeMotionOff, mountHomeFx, watchHomeMotion } from './HomeFx';
import './home-fx.css';
import { assetUrl } from '../../assets/url';

export interface HomeCrewHandle {
  destroy(): void;
  /** Thời gian mỗi khung (cập nhật con rối và vẽ, ms) từ lúc gắn: trung bình, p95, số khung. Dùng để đo, không dùng cho logic. */
  stats(): { avg: number; p95: number; frames: number };
  /** Đo đồng bộ n khung (cập nhật, vẽ, chờ GPU xong bằng gl.finish) rồi trả stats(); dùng khi khung nhìn ẩn, rAF không chạy. */
  bench(n?: number): { avg: number; p95: number; frames: number };
}

/** Điểm theo phần trăm: [x, y] hoặc { x, y }. */
export type HomePoint = [number, number] | { x: number; y: number };
/** Một đường đi: mảng điểm, hoặc { pts, loop } (loop: nối điểm cuối về điểm đầu). Mảng có điểm cuối trùng điểm đầu cũng là vòng. */
export type HomePath = HomePoint[] | { pts: HomePoint[]; loop?: boolean };

export interface HomeCrewOpts {
  paths?: HomePath[];
  onTap?: (heroId: string) => void;
  size?: number;
  /** Tâm dải đường tướng đi (phần trăm chiều cao); mặc định spots.idle.y của map.json (quảng trường), không có thì startY. */
  focusY?: number;
  /** Bề cao dải đường quanh tâm (phần trăm chiều cao), mặc định 18: bản đồ dài nên chỉ giữ đoạn đường gần quảng trường (y 55 đến 73 theo tranh hiện tại, tránh dải sương y 49 đến 55). */
  band?: number;
}

const MAX_HEROES = 5;
const MIN_HEROES = 3;
/** Động tác khi đứng nghỉ, xen giữa idle. */
const REST_ANIMS: AnimName[] = ['eat', 'fan', 'point', 'drink', 'pray', 'play', 'pose', 'bow'];
const BARK_KINDS: BarkKind[] = ['enter', 'win', 'upgrade'];
/** Cảm xúc ngắn diễn định kỳ và chiêu nhỏ (có vòng mực ở mốc chạm). */
const EMOTES: AnimName[] = ['bow', 'victory', 'pose', 'cry', 'pray', 'roar', 'drink', 'fan', 'point', 'play'];
const SKILLS: AnimName[] = ['cast', 'slash', 'summon', 'stomp'];
/** Thời gian vòng mực chiêu nhỏ (giây). */
const BURST_T = 0.55;
/** Chạy chậm cho ra dáng đi bộ: tốc độ hoạt ảnh run và tốc độ đi theo chiều cao con rối mỗi giây. */
const WALK_ANIM_SPEED = 0.55;
const WALK_SPEED = 0.55;

interface Seg { ax: number; ay: number; bx: number; by: number; len: number }
interface Track { segs: Seg[]; len: number; loop: boolean }

interface Walker {
  id: string;
  puppet: Puppet;
  shadow: Graphics;
  hit: HTMLButtonElement;
  track: Track;
  /** Quãng đã đi trên track (px). */
  pos: number;
  dir: 1 | -1;
  face: 1 | -1;
  /** Còn đứng nghỉ bao lâu (giây); 0 là đang đi. */
  rest: number;
  /** Còn đi bao lâu thì dừng nghỉ. */
  walkLeft: number;
  x: number;
  y: number;
  /** Còn bao lâu tới mốc chạm của chiêu nhỏ đang diễn (giây); âm là không có. */
  fxIn: number;
  /** Bóng thoại riêng (nói qua lại, câu khi chạm). */
  say: HTMLDivElement;
  sayText: string;
  /** Còn bao lâu thì bóng hiện (giây); âm là không chờ. */
  sayIn: number;
  /** Bóng còn hiện bao lâu; 0 là tắt. */
  sayLeft: number;
  /** Bóng chìa về phía nào so với đầu: -1 trái, 0 giữa, 1 phải. */
  sayAlign: -1 | 0 | 1;
  /** Bóng đặt cạnh đầu thay vì trên đầu. */
  saySide: boolean;
  /** Đẩy bóng lên thêm (px) khi đè bóng người kia. */
  sayLift: number;
  sayW: number;
  sayH: number;
  /** Thời gian nhún còn lại (giây). */
  bob: number;
}

interface Burst { g: Graphics; x: number; y: number; t: number; face: 1 | -1 }

/** Thời gian bóng nói qua lại: giữ mỗi bóng, độ trễ người đáp, nhịp nhún (giây). */
const SAY_HOLD = 2.5;
const REPLY_DELAY = 1.2;
const BOB_T = 0.5;
/** Phần tử bóng thoại không được đè chút nào (HUD nổi trên bản đồ, icon ưu đãi, nút Chính tuyến, rương, thanh bên, thanh đáy). */
const AVOID = '.home-hud button, .home-main, .home-offers, .hb-chest, .home-rail-tab, .nav-tab';
/** Biển tên công trình nằm khắp bản đồ: chỉ chặn khi bóng che quá phần này của biển. */
const AVOID_SOFT = '.hb-label';
const SOFT_MAX = 0.3;

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

function pt(p: HomePoint): [number, number] {
  return Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y];
}

function normPaths(paths: HomePath[]): { pts: [number, number][]; loop: boolean }[] {
  const out: { pts: [number, number][]; loop: boolean }[] = [];
  for (const p of paths) {
    const raw = Array.isArray(p) ? p : p.pts;
    const pts = (raw ?? []).map(pt).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
    if (pts.length < 2) continue;
    let loop = !Array.isArray(p) && !!p.loop;
    const a = pts[0]!, b = pts[pts.length - 1]!;
    if (a[0] === b[0] && a[1] === b[1]) { pts.pop(); loop = true; }
    out.push({ pts, loop });
  }
  return out;
}

/** Vòng elip quanh quảng trường làm đường tạm (tọa độ phần trăm, bản đồ cao gấp aspect lần bề rộng). */
function plazaRing(cx: number, cy: number, aspect: number): HomePath {
  const pts: [number, number][] = [];
  const rx = 22, ry = (22 / aspect) * 0.45;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return { pts, loop: true };
}

interface MapJson { paths?: HomePath[]; aspect?: number; startY?: number; tiles?: string[]; spots?: Record<string, { x: number; y: number }> }

async function loadMap(): Promise<{ paths: HomePath[]; focusY: number; map: MapJson }> {
  let m: MapJson = {};
  try { m = (await (await fetch(assetUrl('/ui/home/map.json'))).json()) as MapJson; } catch { /* dùng đường tạm */ }
  const c = m.spots?.idle;
  const focusY = c?.y ?? m.startY ?? 50;
  const paths = m.paths?.length ? m.paths : [plazaRing(c?.x ?? 50, focusY + 3, m.aspect || 1.6)];
  return { paths, focusY, map: m };
}

/**
 * Cắt đường mở theo dải y [lo, hi] (phần trăm), giữ đoạn liền dài nhất. Đường vòng giữ nguyên nếu có điểm trong dải.
 * Đoạn quá ngắn (dưới minLen phần trăm, đo theo bề rộng với y nhân aspect) bị bỏ.
 */
function clipBand(t: { pts: [number, number][]; loop: boolean }, lo: number, hi: number, aspect: number, minLen: number) {
  if (t.loop) return t.pts.some(([, y]) => y >= lo && y <= hi) ? t : null;
  const pieces: [number, number][][] = [];
  let cur: [number, number][] = [];
  const inside = (y: number) => y >= lo && y <= hi;
  const cut = (a: [number, number], b: [number, number], y: number): [number, number] => {
    const k = (y - a[1]) / (b[1] - a[1]);
    return [a[0] + (b[0] - a[0]) * k, y];
  };
  for (let i = 0; i < t.pts.length; i++) {
    const p = t.pts[i]!, prev = t.pts[i - 1];
    if (inside(p[1])) {
      if (prev && !inside(prev[1])) cur.push(cut(prev, p, prev[1] < lo ? lo : hi));
      cur.push(p);
    } else if (prev && inside(prev[1])) {
      cur.push(cut(prev, p, p[1] < lo ? lo : hi));
      pieces.push(cur); cur = [];
    }
  }
  if (cur.length) pieces.push(cur);
  const len = (ps: [number, number][]) => ps.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - ps[i - 1]![0], (p[1] - ps[i - 1]![1]) * aspect) : 0), 0);
  let best: [number, number][] | null = null, bestLen = minLen;
  for (const ps of pieces) { const l = len(ps); if (ps.length >= 2 && l >= bestLen) { best = ps; bestLen = l; } }
  return best ? { pts: best, loop: false } : null;
}

function heroesOfLineup(): string[] {
  return useGame.getState().state.lineups.campaign.map(s => s.heroId);
}

export function mountHomeCrew(host: HTMLElement, heroes: string[], opts: HomeCrewOpts = {}): HomeCrewHandle {
  let inner: Inner | null = null;
  const times: number[] = [];
  const start = () => { if (!inner) inner = mountInner(host, heroes, opts, times); };
  const stop = () => { inner?.destroy(); inner = null; };
  if (!homeMotionOff()) start();
  const unwatch = watchHomeMotion(off => (off ? stop() : start()));
  return {
    destroy() { unwatch(); stop(); },
    bench(n = 300) { times.length = 0; inner?.bench(n); return this.stats(); },
    stats() {
      if (!times.length) return { avg: 0, p95: 0, frames: 0 };
      const s = [...times].sort((a, b) => a - b);
      return { avg: s.reduce((a, b) => a + b, 0) / s.length, p95: s[Math.floor(s.length * 0.95)]!, frames: s.length };
    }
  };
}

// Bản dev: thử từ console trên bất kỳ màn nào (window.__homeLife.demo() gắn bản đồ thử phủ màn hình, gọi lần nữa để gỡ).
if (import.meta.env.DEV && typeof window !== 'undefined') {
  let demo: { destroy(): void } | null = null;
  (window as unknown as { __homeLife: unknown }).__homeLife = {
    mountHomeCrew,
    demo(heroes: string[] = []) {
      if (demo) { demo.destroy(); demo = null; return 'off'; }
      const scroller = document.createElement('div');
      scroller.style.cssText = 'position:fixed;inset:0;z-index:9999;overflow-y:auto;background:linear-gradient(var(--color-paper),var(--color-paper-3) 55%,var(--color-panel-3))';
      const map = document.createElement('div');
      map.style.cssText = 'position:relative;width:100%;aspect-ratio:1/1.6';
      scroller.appendChild(map);
      document.body.appendChild(scroller);
      // Có tranh của art-home-map thì dựng đúng tỉ lệ và các tấm nền để thấy tướng đi trên đường thật.
      void loadMap().then(({ focusY, map: m }) => {
        if (m.aspect) map.style.aspectRatio = `1/${m.aspect}`;
        for (const src of m.tiles ?? []) {
          const img = document.createElement('img');
          img.src = assetUrl(src);
          img.style.cssText = 'display:block;width:100%;pointer-events:none';
          map.appendChild(img);
        }
        requestAnimationFrame(() => { scroller.scrollTop = (map.clientHeight * focusY) / 100 - innerHeight / 2; });
      });

      const crew = mountHomeCrew(map, heroes, { onTap: id => console.log('chạm tướng', id) });
      const fx = mountHomeFx(map);
      const h = { destroy() { crew.destroy(); fx.destroy(); scroller.remove(); }, stats: () => crew.stats(), bench: (n?: number) => crew.bench(n) };
      demo = h;
      (window as unknown as { __homeLifeDemo: unknown }).__homeLifeDemo = h;
      return 'on';
    }
  };
}

interface Inner { destroy(): void; bench(n: number): void }

function mountInner(host: HTMLElement, heroIds: string[], opts: HomeCrewOpts, times: number[]): Inner {
  let dead = false;
  let cleanup: (() => void) | null = null;
  let bench: ((n: number) => void) | null = null;
  const layer = document.createElement('div');
  layer.className = 'hl-crew';
  host.appendChild(layer);

  void (async () => {
    const loaded = await loadMap();
    if (dead) return;
    const paths = opts.paths ?? loaded.paths;
    const focus = opts.focusY ?? (opts.paths ? 50 : loaded.focusY);
    const half = (opts.band ?? 18) / 2;
    const aspect = host.clientWidth ? host.clientHeight / host.clientWidth : loaded.map.aspect || 1.6;
    let tracks0 = normPaths(paths).map(t => clipBand(t, focus - half, focus + half, aspect, 10)).filter(t => !!t);
    // Dải quá hẹp so với đường (không đoạn nào lọt) thì dùng nguyên các đường.
    if (!tracks0.length) tracks0 = normPaths(paths);
    if (!tracks0.length) return;

    // Đội truyền vào (hoặc đội chiến dịch) trước, thiếu thì bù tướng sở hữu để luôn có ít nhất 3 người; bỏ tướng chưa có art.
    const main = heroIds.length ? heroIds : heroesOfLineup();
    const owned = Object.keys(useGame.getState().state.heroes);
    const wanted = [...new Set([...main, ...owned])];
    // Rig nạp lười: chỉ nạp vài tướng đầu danh sách, đủ chọn MAX_HEROES người có art.
    // Tướng đang mặc trang phục thì đi lại bằng rối skin (nạp kèm; thiếu rig skin thì createPuppet rơi về rig gốc).
    const st = useGame.getState().state;
    const art = (id: string) => skinArtId(id, skinOf(st, id));
    const head = wanted.slice(0, MAX_HEROES + 1);
    await ensureRigs([...head, ...head.map(art).filter(a => !head.includes(a))]);
    if (dead) return;
    const picked: { id: string; puppet: Puppet }[] = [];
    for (const id of wanted) {
      if (picked.length >= MAX_HEROES || (picked.length >= MIN_HEROES && !main.includes(id))) break;
      // Hỏi trước khi dựng: chưa có app trận thì chưa có hình nộm để createPuppet rơi về.
      if (!hasArt(rigFor(id, art(id)))) continue;
      picked.push({ id, puppet: createPuppet(id, art(id)).puppet });
    }
    if (!picked.length) return;

    const app = new Application();
    await app.init({
      backgroundAlpha: 0,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 1.5),
      autoDensity: true,
      autoStart: false,
      preference: 'webgl',
      powerPreference: 'low-power',
      width: 8,
      height: 8
    });
    if (dead) { app.destroy({ removeView: true }, { children: true }); for (const p of picked) p.puppet.destroy({ children: true }); return; }
    app.ticker.stop();
    const canvas = app.canvas;
    canvas.className = 'hl-crew-canvas';
    layer.appendChild(canvas);

    const world = new Container();
    world.sortableChildren = true;
    app.stage.addChild(world);

    const bubble = document.createElement('div');
    bubble.className = 'hl-bark';
    layer.appendChild(bubble);

    const onTap = opts.onTap ?? (() => useGame.getState().openFormation());
    const walkers: Walker[] = picked.map(({ id, puppet }, i) => {
      puppet.randomizePhase();
      puppet.setBase('run');
      puppet.play('run', WALK_ANIM_SPEED);
      const shadow = new Graphics().ellipse(0, 0, 100, 24).fill({ color: 0x0e1413, alpha: 0.28 });
      world.addChild(shadow, puppet);
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'hl-hit';
      hit.dataset.testid = `home-crew-${id}`;
      hit.setAttribute('aria-label', 'Nói chuyện, chạm lần nữa để xếp trận');
      layer.appendChild(hit);
      const say = document.createElement('div');
      say.className = 'hl-banter';
      say.dataset.testid = `home-banter-${id}`;
      layer.appendChild(say);
      const w: Walker = {
        id, puppet, shadow, hit,
        track: { segs: [], len: 0, loop: true },
        pos: 0, dir: i % 2 ? -1 : 1, face: 1,
        rest: i * 0.8, walkLeft: 3 + Math.random() * 4, x: 0, y: 0, fxIn: -1,
        say, sayText: '', sayIn: -1, sayLeft: 0, sayAlign: 0, saySide: false, sayLift: 0, sayW: 0, sayH: 0, bob: 0
      };
      // Chạm con rối: nói một câu; bóng đang hiện (vừa nói) thì mở Xếp trận như trước. Chạm bóng: nói câu khác.
      hit.addEventListener('click', e => {
        e.stopPropagation();
        if (w.sayLeft > 0.3) onTap(id);
        else tapTalk(w);
      });
      say.addEventListener('click', e => { e.stopPropagation(); tapTalk(w); });
      return w;
    });

    // Hộp canvas theo px của host, tính lại khi host đổi cỡ.
    let box = { x: 0, y: 0, w: 1, h: 1 };
    let heroH = 40;
    let hostW = host.clientWidth || 360;
    const layout = () => {
      const W = host.clientWidth, H = host.clientHeight;
      if (!W || !H) return;
      hostW = W;
      heroH = (W * (opts.size ?? 14)) / 100;
      const tracks: Track[] = tracks0.map(t => {
        const P = t.pts.map(([x, y]) => [(x / 100) * W, (y / 100) * H] as const);
        const segs: Seg[] = [];
        const n = t.loop ? P.length : P.length - 1;
        for (let i = 0; i < n; i++) {
          const a = P[i]!, b = P[(i + 1) % P.length]!;
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (len > 0.5) segs.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], len });
        }
        return { segs, len: segs.reduce((s, g) => s + g.len, 0), loop: t.loop };
      }).filter(t => t.len > 0).sort((a, b) => b.len - a.len);
      if (!tracks.length) return;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of tracks) for (const s of t.segs) {
        x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx);
        y0 = Math.min(y0, s.ay, s.by); y1 = Math.max(y1, s.ay, s.by);
      }
      // Chừa đầu con rối phía trên và nửa thân hai bên.
      x0 = Math.max(0, x0 - heroH * 0.8); x1 = Math.min(W, x1 + heroH * 0.8);
      y0 = Math.max(0, y0 - heroH * 1.15); y1 = Math.min(H, y1 + heroH * 0.25);
      box = { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
      canvas.style.transform = `translate(${box.x}px, ${box.y}px)`;
      app.renderer.resize(box.w, box.h);
      walkers.forEach((w, i) => {
        const old = w.track;
        w.track = tracks[i % tracks.length]!;
        // Lần đầu rải tướng đều trên đường; đổi cỡ thì giữ tỉ lệ quãng đã đi.
        w.pos = old.len ? (w.pos / old.len) * w.track.len : (w.track.len * i) / walkers.length + (i >= tracks.length ? w.track.len / (2 * walkers.length) : 0);
        const s = heroH / w.puppet.rigHeight;
        w.puppet.scale.set(w.face * s, s);
        w.shadow.scale.set(s * 1.05);
        w.hit.style.width = `${heroH * 0.75}px`;
        w.hit.style.height = `${heroH}px`;
      });
    };

    const at = (t: Track, d: number): [number, number, number] => {
      if (t.loop) d = ((d % t.len) + t.len) % t.len;
      else d = Math.max(0, Math.min(t.len, d));
      for (const s of t.segs) {
        if (d <= s.len) { const k = d / s.len; return [s.ax + (s.bx - s.ax) * k, s.ay + (s.by - s.ay) * k, s.bx - s.ax]; }
        d -= s.len;
      }
      const s = t.segs[t.segs.length - 1];
      if (!s) return [0, 0, 0];
      return [s.bx, s.by, s.bx - s.ax];
    };

    const chat = document.createElement('div');
    chat.className = 'hl-chat';
    chat.dataset.testid = 'home-chat';
    const chatName = document.createElement('b');
    const chatLine = document.createElement('span');
    chat.append(chatName, chatLine);
    layer.appendChild(chat);
    let chatWho: Walker | null = null;
    let chatLeft = 0;
    let chatWait = 10 + Math.random() * 8;
    let emoteWait = 3 + Math.random() * 4;
    const bursts: Burst[] = [];

    /** Vòng mực chiêu nhỏ: vòng tròn nở ra, sáu nét mực tỏa, nhạt dần. Cỡ theo con rối. */
    const drawBurst = (b: Burst) => {
      const k = Math.min(1, b.t / BURST_T);
      const e = 1 - (1 - k) * (1 - k);
      const r = heroH * (0.1 + 0.32 * e);
      const a = 1 - k;
      const g = b.g.clear();
      g.circle(0, 0, r).stroke({ width: Math.max(1.5, heroH * 0.035 * (1 - k * 0.6)), color: 0x1c2624, alpha: 0.75 * a });
      g.circle(0, 0, r * 0.82).stroke({ width: Math.max(1, heroH * 0.02), color: 0x8fb8ad, alpha: 0.7 * a });
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + 0.3;
        const r0 = r * 1.05, r1 = r * (1.25 + 0.25 * (i % 2));
        g.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0 * 0.7).lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1 * 0.7);
      }
      g.stroke({ width: Math.max(1, heroH * 0.025), color: 0x1c2624, alpha: 0.6 * a });
      g.position.set(b.x - box.x, b.y - box.y);
    };

    let barkWho: Walker | null = null;
    let barkLeft = 0;
    let barkWait = 4 + Math.random() * 4;

    // Nói qua lại
    const still = () => !!useGame.getState().state.settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const talking = (w: Walker) => w.sayIn >= 0 || w.sayLeft > 0;
    /** Cặp đang nói qua lại; null khi rảnh. */
    let banter: { a: Walker; b: Walker; left: number } | null = null;
    /** Cặp đầu sớm hơn để vào Nhà là thấy, sau đó 20 đến 40 giây một cặp. */
    let banterWait = 9 + Math.random() * 6;
    /** Đã dò cặp đứng gần bao lâu (giây) kể từ lúc hết giờ chờ; 0 là không dò. */
    let seeking = 0;
    const SEEK_MAX = 20;

    const sayAt = (w: Walker, text: string, delay: number, align: -1 | 0 | 1, side = false) => {
      w.sayText = text;
      w.sayIn = delay;
      w.sayAlign = align;
      w.saySide = side && align !== 0;
      w.sayLift = 0;
    };
    const PAD = 4, SIDE_MIN = 92;
    /** Bề rộng còn chỗ cho bóng đặt cạnh đầu (kiểu side) về phía align. */
    const sideRoom = (w: Walker, align: -1 | 1) => (align < 0 ? w.x - heroH * 0.28 - PAD : hostW - w.x - heroH * 0.28 - PAD);
    /**
     * Hộp bóng (px trong host) theo đầu con rối. Kiểu trên đầu: chìa về phía align, kẹp trong bề rộng bản đồ, đuôi chỉ đúng
     * đầu. Kiểu cạnh đầu (khi trên đầu bị HUD hay rương che): nằm ngoài phía align, thấp hơn, đuôi ở góc trong.
     */
    const boxAt = (w: Walker, align: -1 | 0 | 1, side: boolean, wid: number, hei: number, lift = 0) => {
      const head = w.x;
      if (side && align !== 0) {
        const gap = heroH * 0.28;
        let left = align < 0 ? head - gap - wid : head + gap;
        left = Math.max(PAD, Math.min(hostW - wid - PAD, left));
        return { left, top: w.y - heroH * 0.62 - hei, tail: align < 0 ? wid - 12 : 12 };
      }
      const tailIn = 16;
      let left = align < 0 ? head - wid + tailIn : align > 0 ? head - tailIn : head - wid / 2;
      left = Math.max(PAD, Math.min(hostW - wid - PAD, left));
      const tail = Math.max(10, Math.min(wid - 10, head - left));
      return { left, top: w.y - heroH * 1.05 - lift - hei, tail };
    };
    const sayBox = (w: Walker) => boxAt(w, w.sayAlign, w.saySide, w.sayW, w.sayH, w.sayLift);
    const placeSay = (w: Walker) => {
      const b = sayBox(w);
      // Dời bằng thuộc tính translate (áp ngoài cùng), không dùng transform: scale lúc bật áp trước transform sẽ co cả phần dời.
      w.say.style.translate = `${b.left}px ${b.top}px`;
      w.say.style.setProperty('--tail', `${b.tail}px`);
    };
    const showSay = (w: Walker) => {
      w.say.textContent = w.sayText;
      w.say.style.maxWidth = w.saySide ? `${Math.max(SIDE_MIN, Math.min(160, sideRoom(w, w.sayAlign as -1 | 1)))}px` : '';
      w.sayW = w.say.offsetWidth;
      w.sayH = w.say.offsetHeight;
      // Người đáp: bóng đè bóng người hỏi (bị kẹp ở mép) thì nâng lên trên.
      if (!w.saySide && banter && w === banter.b && talking(banter.a)) {
        const p = sayBox(banter.a), q = sayBox(w);
        if (q.left < p.left + banter.a.sayW && p.left < q.left + w.sayW) w.sayLift = banter.a.sayH + 4;
      }
      placeSay(w);
      w.say.classList.add('hl-banter-on');
      w.sayLeft = SAY_HOLD + Math.max(0, w.sayText.length - 30) * 0.04;
      w.bob = still() ? 0 : BOB_T;
    };
    const faceTo = (w: Walker, x: number) => {
      const f = (x >= w.x ? 1 : -1) as 1 | -1;
      if (f !== w.face) { w.face = f; w.puppet.scale.x = f * Math.abs(w.puppet.scale.x); }
    };
    const halt = (w: Walker, t: number) => {
      if (w.rest <= 0) { w.puppet.setBase('idle'); w.puppet.play('idle'); }
      w.rest = Math.max(w.rest, t);
    };
    const tapTalk = (w: Walker) => {
      const bark = Math.random() < 0.5 ? nextBark(w.id, pick(BARK_KINDS)) : undefined;
      const line = bark && bark.length <= 46 ? bark : nextTapLine();
      if (w === barkWho) { bubble.classList.remove('hl-bark-on'); barkWho = null; barkWait = 6; }
      if (w === chatWho) { chat.classList.remove('hl-chat-on'); chatWho = null; chatWait = 12; }
      halt(w, SAY_HOLD + 0.6);
      sayAt(w, line, 0, 0);
    };
    /**
     * Bóng ước lượng của cặp l (bên trái), r (bên phải) theo kiểu đặt (side: cạnh đầu) có đè phần tử AVOID không, có lọt
     * khung nhìn không. Bóng cạnh đầu cần đủ chỗ ngang (SIDE_MIN).
     */
    const pairBlocked = (l: Walker, r: Walker, side: boolean) => {
      const hr = host.getBoundingClientRect();
      const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
      for (const [w, align] of [[l, -1], [r, 1]] as const) {
        const room = sideRoom(w, align);
        if (side && room < SIDE_MIN) return true;
        const wid = side ? Math.min(160, room) : Math.min(160, hostW * 0.44);
        const hei = side && wid < 130 ? 58 : 46;
        const b = boxAt(w, align, side, wid, hei);
        boxes.push({ x0: hr.left + b.left, y0: hr.top + b.top, x1: hr.left + b.left + wid, y1: hr.top + b.top + hei });
      }
      for (const b of boxes) if (b.y0 < 0 || b.y1 + heroH * 1.1 > innerHeight) return true;
      const hit = (sel: string, max: number) => {
        for (const el of document.querySelectorAll<HTMLElement>(sel)) {
          const e = el.getBoundingClientRect();
          if (!e.width || !e.height) continue;
          for (const b of boxes) {
            const ix = Math.min(b.x1, e.right) - Math.max(b.x0, e.left), iy = Math.min(b.y1, e.bottom) - Math.max(b.y0, e.top);
            if (ix > 0 && iy > 0 && ix * iy > max * e.width * e.height) return true;
          }
        }
        return false;
      };
      return hit(AVOID, 0) || hit(AVOID_SOFT, SOFT_MAX);
    };
    /** Hai tướng rảnh đứng gần nhau (đủ xa để không chồng hình), cặp gần nhất trước. */
    const findPair = (): [Walker, Walker, boolean] | null => {
      let best: [Walker, Walker, boolean] | null = null, bestD = Infinity;
      // Không chồng bóng: đợi câu đơn, bóng chat và câu chạm đang hiện tan hết.
      if (barkWho || chatWho || walkers.some(talking)) return null;
      const free = walkers.filter(w => w.fxIn < 0);
      for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
        const a = free[i]!, b = free[j]!;
        const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
        // Bóng cạnh đầu kém hơn bóng trên đầu: tính như xa thêm một thân.
        if (dx < heroH * 0.85 || dx > heroH * 2.8 || dy > heroH * 0.8 || dx >= bestD) continue;
        const [l, r] = a.x < b.x ? [a, b] : [b, a];
        if (!pairBlocked(l, r, false)) { best = [l, r, false]; bestD = dx; }
        else if (dx + heroH < bestD && !pairBlocked(l, r, true)) { best = [l, r, true]; bestD = dx + heroH; }
      }
      return best;
    };
    const startBanter = (l: Walker, r: Walker, side = false) => {
      const pk = pickBanter(l.id, r.id);
      const first = pk.first === l.id ? l : r, second = first === l ? r : l;
      const total = REPLY_DELAY + SAY_HOLD + 0.6;
      for (const w of [l, r]) { halt(w, total + 0.4); faceTo(w, (w === l ? r : l).x); }
      banter = { a: first, b: second, left: total };
      sayAt(first, pk.ask, 0, first === l ? -1 : 1, side);
      sayAt(second, pk.reply, REPLY_DELAY, second === l ? -1 : 1, side);
    };
    const stepBanter = (dt: number) => {
      if (banter) {
        banter.left -= dt;
        if (banter.left <= 0) { banter = null; banterWait = 20 + Math.random() * 20; }
      } else if ((banterWait -= dt) <= 0) {
        // Hết giờ chờ thì dò cặp mỗi khung; dò quá SEEK_MAX giây không có thì bỏ lượt này, để câu đơn và chat chạy lại.
        // Dò thưa (mỗi 0,4 giây) vì pairBlocked đọc hộp DOM, buộc trình duyệt tính lại bố cục.
        const tick = Math.floor(seeking / 0.4) !== Math.floor((seeking + dt) / 0.4) || seeking === 0;
        seeking += dt;
        const pair = tick ? findPair() : null;
        if (pair) { seeking = 0; startBanter(...pair); }
        else if (seeking > SEEK_MAX) { seeking = 0; banterWait = 10 + Math.random() * 10; }
      }
    };
    const stepSay = (w: Walker, dt: number) => {
      if (w.sayIn >= 0 && (w.sayIn -= dt) < 0) { w.sayIn = -1; showSay(w); }
      if (w.sayLeft > 0) {
        w.sayLeft -= dt;
        if (w.sayLeft <= 0) { w.sayLeft = 0; w.say.classList.remove('hl-banter-on'); }
        else placeSay(w);
      }
    };
    // Bản dev: __homeBanter() cho cặp đang đứng gần nói ngay (trả tên hai tướng, rỗng nếu chưa có cặp); 'force' lấy hai
    // tướng bên trái nhất dù xa nhau.
    if (import.meta.env.DEV) (window as unknown as { __homeBanter: unknown }).__homeBanter = (mode?: 'force') => {
      if (walkers.length < 2 || banter) return '';
      const s = [...walkers].sort((a, b) => a.x - b.x);
      const p = findPair() ?? (mode === 'force' ? ([s[0]!, s[1]!, false] as [Walker, Walker, boolean]) : null);
      if (!p) return '';
      startBanter(...p);
      return `${p[0].id} ${p[1].id}${p[2] ? ' side' : ''}`;
    };

    const step = (dt: number) => {
      const speed = heroH * WALK_SPEED;
      for (const w of walkers) {
        const p = w.puppet;
        if (w.rest > 0) {
          w.rest -= dt;
          if (w.rest <= 0) {
            w.walkLeft = 4 + Math.random() * 6;
            if (!w.track.loop && Math.random() < 0.35) w.dir = w.dir === 1 ? -1 : 1;
            p.setBase('run');
            p.play('run', WALK_ANIM_SPEED);
          }
        } else {
          w.pos += w.dir * speed * dt;
          if (!w.track.loop && (w.pos <= 0 || w.pos >= w.track.len)) {
            w.pos = Math.max(0, Math.min(w.track.len, w.pos));
            w.dir = w.dir === 1 ? -1 : 1;
          }
          w.walkLeft -= dt;
          if (w.walkLeft <= 0) {
            w.rest = 2 + Math.random() * 3.5;
            p.setBase('idle');
            if (Math.random() < 0.5) p.play(REST_ANIMS[Math.floor(Math.random() * REST_ANIMS.length)]!);
          }
        }
        const [x, y, dx] = at(w.track, w.pos);
        w.x = x; w.y = y;
        // Quay mặt theo hướng đi (chỉ khi đang đi, bỏ qua đoạn gần như thẳng đứng để không lật liên tục).
        if (w.rest <= 0 && Math.abs(dx) > 1) {
          const f = (Math.sign(dx) * w.dir) as 1 | -1;
          if (f !== w.face) { w.face = f; p.scale.x = f * Math.abs(p.scale.x); }
        }
        p.update(dt);
        const lx = x - box.x, ly = y - box.y;
        // Nhún khi nói: hai nhịp nhỏ, nhỏ dần.
        let hop = 0;
        if (w.bob > 0) {
          w.bob = Math.max(0, w.bob - dt);
          const k = 1 - w.bob / BOB_T;
          hop = Math.abs(Math.sin(k * Math.PI * 2)) * heroH * 0.05 * (1 - k * 0.5);
        }
        p.position.set(lx, ly - hop);
        w.shadow.position.set(lx, ly);
        p.zIndex = ly;
        w.shadow.zIndex = ly - 10000;
        w.hit.style.transform = `translate(${x - heroH * 0.375}px, ${y - heroH}px)`;
      }

      // Diễn cảm xúc hoặc chiêu nhỏ: một tướng mỗi 8 đến 15 giây, dừng đi trong lúc diễn.
      if ((emoteWait -= dt) <= 0) {
        emoteWait = 8 + Math.random() * 7;
        const idle = walkers.filter(x => !talking(x));
        const w = pick(idle.length ? idle : walkers);
        const skill = Math.random() < 0.3;
        const anim = pick(skill ? SKILLS : EMOTES);
        const def = ANIMS[anim];
        w.rest = Math.max(w.rest, def.duration + 1.4);
        w.puppet.setBase('idle');
        w.puppet.play(anim);
        w.fxIn = skill ? (def.hit ?? def.duration * 0.5) : -1;
      }
      for (const w of walkers) {
        if (w.fxIn < 0 || (w.fxIn -= dt) > 0) continue;
        w.fxIn = -1;
        const g = new Graphics();
        g.zIndex = 1e6;
        world.addChild(g);
        bursts.push({ g, x: w.x + w.face * heroH * 0.38, y: w.y - heroH * 0.42, t: 0, face: w.face });
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i]!;
        b.t += dt;
        if (b.t >= BURST_T) { b.g.destroy(); bursts.splice(i, 1); continue; }
        drawBurst(b);
      }

      stepBanter(dt);
      for (const w of walkers) stepSay(w, dt);

      // Bóng chat người chơi khác: thưa, 3 giây, không đè tướng đang nói.
      if (chatWho) {
        chatLeft -= dt;
        chat.style.transform = `translate(${chatWho.x}px, ${chatWho.y - heroH * 1.05}px) translate(-50%, -100%)`;
        if (chatLeft <= 0) { chat.classList.remove('hl-chat-on'); chatWho = null; chatWait = 20 + Math.random() * 15; }
      } else if (banter || seeking > 0) {
        chatWait = Math.max(chatWait, 3);
      } else if ((chatWait -= dt) <= 0) {
        const free = walkers.filter(w => w !== barkWho && !talking(w));
        if (free.length) {
          chatWho = pick(free);
          chatLeft = 3;
          const c = homeChatLine();
          chatName.textContent = `${c.name}: `;
          chatLine.textContent = c.line;
          chat.classList.add('hl-chat-on');
        } else chatWait = 3;
      }

      // Bóng thoại: mỗi lúc chỉ một tướng nói, chọn tướng đang đứng nghỉ nếu có.
      if (barkWho) {
        barkLeft -= dt;
        bubble.style.transform = `translate(${barkWho.x}px, ${barkWho.y - heroH * 1.05}px) translate(-50%, -100%)`;
        if (barkLeft <= 0) { bubble.classList.remove('hl-bark-on'); barkWho = null; barkWait = 7 + Math.random() * 7; }
      } else if (banter || seeking > 0) {
        // Đang nói qua lại hoặc đang chờ cặp đứng gần: câu đơn nhường.
        barkWait = Math.max(barkWait, 2);
      } else if ((barkWait -= dt) <= 0) {
        const pool = walkers.filter(w => w !== chatWho && !talking(w));
        const resting = pool.filter(w => w.rest > 1.2);
        const from = resting.length ? resting : pool.length ? pool : walkers;
        const who = from[Math.floor(Math.random() * from.length)]!;
        const line = nextBark(who.id, BARK_KINDS[Math.floor(Math.random() * BARK_KINDS.length)]!);
        if (line) {
          barkWho = who;
          barkLeft = 3.2 + line.length * 0.03;
          bubble.textContent = line;
          bubble.classList.add('hl-bark-on');
        } else barkWait = 3;
      }
    };

    const frame = (dt: number, finish = false) => {
      const t0 = performance.now();
      step(dt);
      app.render();
      if (finish) (app.renderer as unknown as { gl?: WebGLRenderingContext }).gl?.finish();
      times.push(performance.now() - t0);
      if (times.length > 600) times.shift();
    };
    const ticker = new Ticker();
    ticker.add(t => frame(Math.min(0.05, t.deltaMS / 1000)));
    bench = n => { for (let i = 0; i < n; i++) frame(1 / 60, true); };
    // Bản dev: chạy đồng bộ sec giây (khi khung nhìn ẩn, rAF không chạy), dùng cùng __homeBanter để soát bóng thoại.
    if (import.meta.env.DEV) (window as unknown as { __homeStep: unknown }).__homeStep = (sec: number) => { for (let i = 0; i < sec * 30; i++) frame(1 / 30); };

    // Chỉ chạy khi tab hiện và hộp tướng đang trong khung nhìn.
    let onScreen = true;
    const sync = () => {
      if (!document.hidden && onScreen) { if (!ticker.started) ticker.start(); }
      else if (ticker.started) ticker.stop();
    };
    const io = new IntersectionObserver(es => { onScreen = es.some(e => e.isIntersecting); sync(); });
    io.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    const ro = new ResizeObserver(() => layout());
    ro.observe(host);
    layout();
    sync();

    cleanup = () => {
      ticker.destroy();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', sync);
      if (import.meta.env.DEV) {
        delete (window as unknown as { __homeBanter?: unknown }).__homeBanter;
        delete (window as unknown as { __homeStep?: unknown }).__homeStep;
      }
      app.destroy({ removeView: true }, { children: true });
    };
  })();

  return {
    bench: n => bench?.(n),
    destroy() {
      dead = true;
      bench = null;
      cleanup?.();
      cleanup = null;
      layer.remove();
    }
  };
}
