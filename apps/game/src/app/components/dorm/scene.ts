// Tướng ở sân Khu Tập Thể: một canvas Pixi trong suốt nằm trong dải cuộn ngang, phủ đúng phần sân. Người có ca đứng ở trạm làm việc,
// xong ca thì ngồi hay ngủ gật chờ thu; người rảnh đi lại, ngồi, ăn. Chạm thì nghe một câu, trong bóng thoại có nút Tặng quà.
// Ticker chỉ chạy khi tab hiện; tướng ngoài khung nhìn không tính, không vẽ. Tắt chuyển động thì vẽ một khung đứng yên.
import { Application, Container, Ticker } from 'pixi.js';
import type { DormCrew } from '@nxt/core';
import { content } from '@nxt/data';
import type { DormStationId } from '@nxt/data';
import { createPuppet, ensureRigs, hasArt, rigFor } from '../../../battle/puppet/rigs';
import { t } from '../../../i18n';
import { skinArtId } from '../../../skins/art';
import { homeMotionOff, watchHomeMotion } from '../../home/HomeFx';
import { uiSfx } from '../kit';
import { DormActor, loadProps } from './actor';
import type { Pose } from './actor';
import { STATION_X } from './layout';

/** seat: chỗ ngồi cạnh bàn cờ hay quán trà đá, x và y theo tỉ lệ cảnh, side là phía của ghế (-1 trái, 1 phải), size là cỡ món (YARD_SIZE). */
export interface CrewMember extends DormCrew { seat?: { x: number; y: number; side: 1 | -1; size: number; pose: 'dorm_sit' | 'dorm_meal' } }
export interface DormSceneOpts {
  line: (id: string, st: DormStationId | undefined) => string;
  /** Thiếu là chỉ xem: bóng thoại không có nút Tặng quà. */
  onGift?: (id: string) => void;
  /** Đã dựng xong người, n là số tướng trên sân. */
  onReady: (n: number) => void;
}
export interface DormSceneHandle {
  setCrew: (crew: readonly CrewMember[]) => void;
  /** Thời gian tính và vẽ một khung (mili giây) của tối đa 600 khung gần nhất. */
  stats: () => { avg: number; p95: number; frames: number; crew: number };
  /** Vẽ một khung đủ mọi tướng rồi đưa canvas cho paint. paint phải chép xong ngay: hết lượt này trình duyệt xóa khung WebGL. */
  shot: (paint: (canvas: HTMLCanvasElement) => void) => void;
  destroy: () => void;
}

const WORK_Y = 0.8;
/** Người rảnh đi phía trước mọi nội thất (layout.ts). */
const LANES = [0.94, 0.93, 0.98, 0.95, 0.92, 0.96];
/** Ghế cách tâm bàn, px. */
const SEAT_GAP = 60;
const WORK: Record<DormStationId, [Pose, Pose]> = { bep: ['dorm_sweep', 'dorm_meal'], vuon: ['dorm_water', 'dorm_sweep'], san: ['dorm_lift', 'dorm_lift'] };
const DONE: [Pose, Pose] = ['dorm_sit', 'dorm_doze'];
const RESTS: Pose[] = ['dorm_sit', 'dorm_meal', 'dorm_doze', 'idle', 'dorm_sweep'];
const SAY_SECONDS = 5;

interface Body extends CrewMember {
  actor: DormActor;
  hit: HTMLButtonElement;
  x: number;
  y: number;
  /** Còn nghỉ, còn đi bao lâu (giây); chỉ dùng cho người rảnh. */
  rest: number;
  walk: number;
}

export function mountDormScene(world: HTMLElement, scroller: HTMLElement, opts: DormSceneOpts): DormSceneHandle {
  const app = new Application();
  const stage = new Container();
  stage.sortableChildren = true;
  const bodies: Body[] = [];
  const times: number[] = [];
  const ticker = new Ticker();
  let dead = false, built = false, still = homeMotionOff(), W = 1, H = 1, top = 0, heroH = 90, turn = 0;
  let speaker: Body | null = null, sayLeft = 0;

  const bubble = document.createElement('div');
  bubble.className = 'dm-say';
  bubble.hidden = true;
  const words = document.createElement('span');
  words.setAttribute('role', 'status');
  const gift = document.createElement('button');
  gift.type = 'button';
  gift.className = 'dm-say-gift';
  gift.textContent = t('dorm.ui.gift');
  gift.dataset.testid = 'dorm-gift';
  gift.addEventListener('click', () => { if (speaker) { uiSfx(); opts.onGift?.(speaker.id); hush(); } });
  bubble.append(words, ...(opts.onGift ? [gift] : []));

  const hush = () => { speaker = null; bubble.hidden = true; };
  const talk = (b: Body) => {
    uiSfx();
    words.textContent = opts.line(b.id, b.st);
    bubble.hidden = false;
    speaker = b;
    sayLeft = SAY_SECONDS;
    placeSay();
    if (still) draw(0);
  };
  const placeSay = () => {
    if (!speaker) return;
    const w = bubble.offsetWidth, left = Math.max(6, Math.min(W - w - 6, speaker.x - w / 2));
    bubble.style.transform = `translate(${left}px, ${speaker.y - heroH * 1.12 - bubble.offsetHeight}px)`;
    bubble.style.setProperty('--tail', `${speaker.x - left}px`);
  };

  /** Chỗ đứng ở trạm: hai người hai bên, quay mặt vào nhau. */
  const post = (b: Body) => {
    if (b.st) {
      const side = b.slot % 2 ? 1 : -1;
      b.x = STATION_X[b.st] * W + side * heroH * 0.75;
      b.y = WORK_Y * H + (b.slot % 2) * 5;
      b.actor.turn(side < 0 ? 1 : -1);
    } else if (b.seat) {
      b.x = b.seat.x * W + b.seat.side * SEAT_GAP * b.seat.size;
      b.y = b.seat.y * H;
      b.actor.turn(b.seat.side < 0 ? 1 : -1);
    } else {
      if (b.x < 0) b.x = W * (0.12 + 0.76 * ((b.slot * 0.37 + 0.35) % 1));
      b.y = LANES[b.slot % LANES.length]! * H;
    }
  };
  const settle = (b: Body) => {
    b.actor.setPose(b.st ? (b.done ? DONE : WORK[b.st])[b.slot % 2]! : b.seat ? b.seat.pose : still ? RESTS[b.slot % 3]! : 'run', b.slot * 0.7);
  };

  const stroll = (b: Body, dt: number) => {
    if (b.rest > 0) {
      if (speaker === b) return;
      if ((b.rest -= dt) <= 0) { b.walk = 3 + Math.random() * 5; if (Math.random() < 0.4) b.actor.turn(b.actor.facing === 1 ? -1 : 1); b.actor.setPose('run'); }
      return;
    }
    const pad = heroH * 0.6;
    b.x += b.actor.facing * heroH * 0.5 * dt;
    if (b.x < pad || b.x > W - pad) { b.x = Math.max(pad, Math.min(W - pad, b.x)); b.actor.turn(b.x <= pad ? 1 : -1); }
    if ((b.walk -= dt) <= 0) {
      b.rest = 5 + Math.random() * 6;
      b.actor.setPose(RESTS[turn++ % RESTS.length]!);
    }
  };

  const place = (b: Body) => { b.actor.view.position.set(b.x, b.y - top); b.actor.view.zIndex = b.y; };
  const draw = (dt: number) => {
    const from = scroller.scrollLeft - heroH, to = from + scroller.clientWidth + heroH * 2;
    for (const b of bodies) {
      if (!b.st && !b.seat && !still) stroll(b, dt);
      const seen = b.x > from && b.x < to, v = b.actor.view;
      v.renderable = seen;
      if (!seen) continue;
      if (dt) b.actor.update(dt);
      place(b);
      b.hit.style.transform = `translate(${b.x - heroH * 0.4}px, ${b.y - heroH}px)`;
    }
    if (speaker) {
      if (dt && (sayLeft -= dt) <= 0) hush();
      else placeSay();
    }
    app.render();
  };

  const layout = () => {
    W = world.clientWidth || 1;
    H = world.clientHeight || 1;
    heroH = Math.max(76, Math.min(124, H * 0.195));
    top = Math.floor(WORK_Y * H - heroH * 1.35);
    app.renderer.resize(W, H - top);
    app.canvas.style.top = `${top}px`;
    for (const b of bodies) {
      const s = heroH / b.actor.puppet.rigHeight;
      b.actor.view.scale.set(b.actor.facing * s, s);
      b.hit.style.width = `${heroH * 0.8}px`;
      b.hit.style.height = `${heroH}px`;
      post(b);
    }
    draw(0);
  };

  ticker.add(tk => {
    const t0 = performance.now();
    draw(Math.min(0.05, tk.deltaMS / 1000));
    times.push(performance.now() - t0);
    if (times.length > 600) times.shift();
  });
  const sync = () => { if (!still && !document.hidden) ticker.start(); else ticker.stop(); };
  const onScroll = () => { if (still) draw(0); };

  const remove = (b: Body) => {
    if (speaker === b) hush();
    b.actor.destroy();
    b.hit.remove();
    bodies.splice(bodies.indexOf(b), 1);
  };
  const add = (m: CrewMember) => {
    const { puppet } = createPuppet(m.id, art(m));
    puppet.randomizePhase();
    const hit = document.createElement('button');
    hit.type = 'button';
    hit.className = 'dm-hit';
    hit.dataset.testid = `dorm-hero-${m.id}`;
    const b: Body = { ...m, actor: new DormActor(puppet), hit, x: -1, y: 0, rest: 0, walk: 1 + m.slot };
    hit.setAttribute('aria-label', content.heroes[m.id]?.name ?? m.id);
    hit.addEventListener('click', () => talk(b));
    world.append(hit);
    stage.addChild(b.actor.view);
    if (m.slot % 2) b.actor.turn(-1);
    bodies.push(b);
    return b;
  };

  const art = (m: CrewMember) => skinArtId(m.id, m.skin);
  let wanted: readonly CrewMember[] = [];
  let job = 0;
  const apply = async () => {
    const my = ++job;
    await Promise.all([ready, loadProps(), ensureRigs(wanted.flatMap(m => [m.id, art(m)]))]);
    if (dead || my !== job) return;
    for (const b of [...bodies]) if (!wanted.some(m => m.id === b.id)) remove(b);
    for (const m of wanted) {
      if (!hasArt(rigFor(m.id, art(m)))) continue;
      const old = bodies.find(b => b.id === m.id);
      if (old && old.st === m.st && old.slot === m.slot && old.done === m.done && old.seat?.x === m.seat?.x && old.seat?.side === m.seat?.side) continue;
      const b = old ?? add(m);
      Object.assign(b, { st: m.st, slot: m.slot, done: m.done, seat: m.seat, rest: 0, walk: 2 + m.slot });
      settle(b);
    }
    layout();
    sync();
    opts.onReady(bodies.length);
  };

  const ready = app.init({
    backgroundAlpha: 0, antialias: false, resolution: Math.min(window.devicePixelRatio || 1, 1.5), autoDensity: true, autoStart: false,
    preference: 'webgl', powerPreference: 'low-power', width: 8, height: 8
  }).then(() => {
    if (dead) { app.destroy({ removeView: true }, { children: true }); return; }
    built = true;
    app.ticker.stop();
    app.stage.addChild(stage);
    app.canvas.className = 'dm-canvas';
    world.append(app.canvas, bubble);
  });

  const ro = new ResizeObserver(() => { if (bodies.length) layout(); });
  ro.observe(world);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', sync);
  const unwatch = watchHomeMotion(off => { still = off; for (const b of bodies) settle(b); if (bodies.length) draw(0); sync(); });

  return {
    setCrew(crew) { wanted = crew; void apply(); },
    stats() {
      const s = [...times].sort((a, b) => a - b), n = s.length;
      return { avg: n ? s.reduce((a, b) => a + b, 0) / n : 0, p95: n ? s[Math.floor(n * 0.95)]! : 0, frames: n, crew: bodies.length };
    },
    shot(paint) {
      if (!built) return;
      for (const b of bodies) { b.actor.view.renderable = true; place(b); }
      app.render();
      paint(app.canvas);
      draw(0);
    },
    destroy() {
      dead = true;
      unwatch();
      ticker.destroy();
      ro.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', sync);
      for (const b of [...bodies]) remove(b);
      bubble.remove();
      if (built) app.destroy({ removeView: true }, { children: true });
    }
  };
}
