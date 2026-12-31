// Hàm khởi tạo mini game "Quảng cáo láo" rút chốt. Gắn vào bất kỳ phần tử nào: trang minigame.html (playable ad độc
// lập) gọi với mode 'playable', game chính gọi qua component MiniGame.tsx với mode 'game'. Cách gắn
import { Application, Container, Graphics } from 'pixi.js';
import type { Puppet } from '../battle/puppet/Puppet';
import { buildAtlas } from './art';
import type { FrameName } from './art';
import { FRAME_W, FRAME_X, PinGame, VIEW_H, VIEW_W } from './game';
import type { GameEvent, PinState } from './game';
import { HERO_NAMES, loadHeroPuppet } from './hero';
import type { MiniHeroId } from './hero';
import { LEVELS } from './levels';
import { KIND } from './physics';
import type { WorldEvent } from './physics';
import { defaultLines, UI_TEXT } from './text';
import type { MiniLines } from './text';
import type { LevelDef, LevelResult } from './types';
import { MiniUI } from './ui';
import { LevelView } from './view';
import type { Texture } from 'pixi.js';

export type { LevelDef, LevelResult, MiniHeroId, MiniLines };
export { LEVELS };

export interface MiniGameOptions {
  /** 'playable': có nút kêu gọi tải game; 'game': chế độ trong game, có nút thoát. Mặc định 'game'. */
  mode?: 'game' | 'playable';
  hero?: MiniHeroId;
  /** Màn bắt đầu (từ 0). */
  level?: number;
  levels?: LevelDef[];
  /** Thư mục rối tướng, mặc định '/rigs/'. */
  rigBase?: string;
  /** Cảnh "quảng cáo chơi dở" ở màn đầu: lần đầu, luôn luôn, hoặc không. Mặc định 'first'. */
  adDemo?: 'first' | 'always' | 'never';
  lines?: Partial<MiniLines>;
  /** Hiện số FPS ở góc (đo hiệu năng). */
  fps?: boolean;
  /** Khung có sự kiện (rút chốt, vàng về, dung nham gặp nước...). Đọc ngay trong lúc gọi, mảng bị dọn sau khung. Game dùng để phát tiếng. */
  onEvents?: (game: readonly GameEvent[], world: readonly WorldEvent[]) => void;
  onResult?: (r: LevelResult) => void;
  /** Hết màn cuối. */
  onComplete?: (results: LevelResult[]) => void;
  /** Nút kêu gọi ở chế độ playable. Mặc định thử mraid.open, rồi tới trang chủ. */
  onCta?: () => void;
  onExit?: () => void;
  /**
   * Cảnh "quảng cáo chơi dở" vừa xong và quyền chơi đã về tay người chơi (sau câu chen ngang cuối của tướng).
   * Gọi đúng một lần; màn không có cảnh này thì không gọi. Tutorial dùng để nối bước kế tiếp.
   */
  onDemoEnd?: () => void;
  /** Chỉ chơi đúng màn `level`: thắng không có nút sang màn sau. Dùng cho tutorial. */
  single?: boolean;
}

export interface MiniGameHandle {
  readonly app: Application;
  goto(index: number): void;
  restart(): void;
  destroy(): void;
}

const STORE_KEY = 'nxt.minigame.v1';
const STEP = 1 / 60;

interface Saved { demoSeen?: boolean; stars?: Record<string, number> }

function load(): Saved {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Saved; } catch { return {}; }
}
function save(s: Saved) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* chế độ riêng tư: bỏ qua */ }
}

type Phase =
  | { k: 'play' }
  | { k: 'demo'; step: number; t: number; pin: PinState | null }
  | { k: 'demoWait'; t: number }
  | { k: 'interrupt'; line: number }
  | { k: 'end'; t: number; shown: boolean };

export async function createMiniGame(host: HTMLElement, opts: MiniGameOptions = {}): Promise<MiniGameHandle> {
  const mode = opts.mode ?? 'game';
  const heroId = opts.hero ?? 'lu_bo';
  const levels = opts.levels ?? LEVELS;
  const lines: MiniLines = { ...defaultLines(heroId), ...opts.lines };
  const saved = load();

  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.style.overflow = 'hidden';
  host.style.touchAction = 'none';

  const app = new Application();
  await app.init({
    resizeTo: host,
    background: '#0b0f1a',
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    preference: 'webgl'
  });
  app.stage.eventMode = 'none';
  const canvas = app.canvas;
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';
  host.appendChild(canvas);

  const bg = new Graphics();
  const world = new Container();
  app.stage.addChild(bg, world);
  const tex: Record<FrameName, Texture> = buildAtlas(app.renderer);
  const puppet: Puppet | null = await loadHeroPuppet(heroId, opts.rigBase ?? '/rigs/');

  const ui = new MiniUI(host, { exit: mode === 'game' && !!opts.onExit, fps: !!opts.fps });
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;top:0;height:0;padding-top:env(safe-area-inset-top);visibility:hidden';
  host.appendChild(probe);

  let scale = 1, offX = 0, offY = 0;
  const layout = () => {
    const w = host.clientWidth, h = host.clientHeight;
    scale = Math.min(w / FRAME_W, h / VIEW_H);
    // offX là vị trí màn hình của x = 0 trong thế giới (khung hiển thị bắt đầu từ FRAME_X).
    offX = (w - FRAME_W * scale) / 2 - FRAME_X * scale;
    offY = (h - VIEW_H * scale) / 2;
    world.scale.set(scale);
    world.position.set(offX, offY);
    bg.clear().rect(0, 0, w, h).fill(0x0b0f1a);
    // Viền neon mờ hai bên khi màn hình rộng hơn khung chơi.
    const left = offX + FRAME_X * scale;
    if (left > 4) bg.rect(left - 2, 0, 2, h).fill({ color: 0x8b6bff, alpha: 0.25 }).rect(left + FRAME_W * scale, 0, 2, h).fill({ color: 0x8b6bff, alpha: 0.25 });
    ui.layout(scale, left, offY, probe.offsetHeight);
  };
  const ro = new ResizeObserver(layout);
  ro.observe(host);
  layout();

  let index = Math.max(0, Math.min(levels.length - 1, opts.level ?? 0));
  let game!: PinGame;
  let view: LevelView | null = null;
  let phase: Phase = { k: 'play' };
  let acc = 0;
  const results: LevelResult[] = [];

  const start = (i: number, demo: boolean) => {
    index = i;
    if (view) {
      if (puppet) { puppet.parent?.removeChild(puppet); puppet.play('idle'); }
      view.destroy({ children: true });
    }
    game = new PinGame(levels[i]!, i);
    view = new LevelView(game, tex, puppet);
    world.addChild(view);
    acc = 0;
    drag = null;
    ui.panel(null);
    ui.bubble(null);
    ui.setLevel(opts.single ? UI_TEXT.levelSingle(i + 1) : UI_TEXT.level(i + 1, levels.length), game.goalKind === KIND.troop ? UI_TEXT.goalTroop : UI_TEXT.goalGold);
    ui.setGoal(0, game.level.goal.count);
    const lv = levels[i]!;
    if (demo && lv.adDemo?.length) {
      phase = { k: 'demo', step: 0, t: 0, pin: null };
      ui.setHud(false);
      ui.hideToast();
      ui.ad(true, lines.adHeadline, lines.adSub);
    } else {
      phase = { k: 'play' };
      ui.setHud(true);
      ui.ad(false);
      ui.toast(lv.title, lv.hint ?? '');
    }
  };

  const showDemo = (i: number) => {
    const ad = opts.adDemo ?? 'first';
    return (i === 0 || !!opts.single) && (ad === 'always' || (ad === 'first' && !saved.demoSeen));
  };

  // Nhập liệu: kéo chốt theo trục của nó, chạm nhanh là rút luôn

  let drag: { pin: PinState; id: number; sx: number; sy: number; t: number; moved: number } | null = null;
  const toWorld = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - offX) / scale, y: (e.clientY - r.top - offY) / scale };
  };
  const onDown = (e: PointerEvent) => {
    if (phase.k === 'interrupt') { advanceInterrupt(); return; }
    if (phase.k !== 'play' || game.status !== 'play' || drag) return;
    const p = toWorld(e);
    const pin = view!.pinAt(p.x, p.y);
    if (!pin) return;
    // Một số webview quảng cáo ném lỗi khi bắt con trỏ; kéo vẫn chạy vì canvas phủ kín vùng chơi.
    try { canvas.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    drag = { pin, id: e.pointerId, sx: p.x, sy: p.y, t: performance.now(), moved: 0 };
    e.preventDefault();
  };
  const onMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = toWorld(e);
    const amount = (p.x - drag.sx) * drag.pin.dx + (p.y - drag.sy) * drag.pin.dy;
    drag.moved = Math.max(drag.moved, Math.hypot(p.x - drag.sx, p.y - drag.sy));
    if (amount > 2) game.drag(drag.pin, amount);
  };
  const onUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (d.moved < 10 && performance.now() - d.t < 400) game.pullOut(d.pin);
    else game.release(d.pin);
    if (view && view.hintPin === d.pin.id && d.pin.mode !== 'in') view.hintPin = null;
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  const onUiDown = (e: PointerEvent) => { if (phase.k === 'interrupt') { e.preventDefault(); advanceInterrupt(); } };
  ui.root.addEventListener('pointerdown', onUiDown);

  ui.restartBtn.addEventListener('click', () => start(index, false));
  ui.hintBtn.addEventListener('click', () => {
    if (!view || phase.k !== 'play') return;
    const next = game.level.solution.find(id => game.pin(id)?.mode !== 'out' && !game.pulled.includes(id));
    view.hintPin = next ?? null;
  });
  ui.exitBtn?.addEventListener('click', () => opts.onExit?.());

  const cta = () => {
    if (opts.onCta) return opts.onCta();
    const w = window as unknown as { mraid?: { open(u: string): void }; openAppStore?: () => void };
    if (w.openAppStore) w.openAppStore();
    else if (w.mraid) w.mraid.open(location.origin + '/');
    else location.href = '/';
  };

  // Cảnh quảng cáo chơi dở rồi tướng chen vào

  const advanceInterrupt = () => {
    if (phase.k !== 'interrupt') return;
    phase.line++;
    if (phase.line < lines.interrupt.length) { sayLine(phase.line); return; }
    saved.demoSeen = true;
    save(saved);
    ui.dim(false);
    start(index, false);
    ui.toast(lines.realPlay, levels[index]!.hint ?? '', 3);
    opts.onDemoEnd?.();
  };
  const sayLine = (i: number) => {
    const h = view!.heroHead();
    ui.bubble(lines.interrupt[i]!, h.x - FRAME_X, h.y - 8, HERO_NAMES[heroId]);
  };

  const runDemo = (dt: number) => {
    if (phase.k === 'demo') {
      const ids = game.level.adDemo!;
      phase.t += dt;
      const pin = phase.pin ?? game.pin(ids[phase.step]!)!;
      phase.pin = pin;
      const h = view!.handlePos(pin);
      const from = { x: VIEW_W * 0.75, y: VIEW_H * 0.82 };
      const t = phase.t;
      if (t < 0.9) {
        const u = easeInOut(Math.min(1, t / 0.9));
        view!.showHand(from.x + (h.x - from.x) * u, from.y + (h.y - from.y) * u, false);
      } else if (t < 1.15) view!.showHand(h.x, h.y, true);
      else if (t < 1.65) {
        const u = (t - 1.15) / 0.5;
        game.drag(pin, u * pin.len * 0.5);
        const hp = view!.handlePos(pin);
        view!.showHand(hp.x, hp.y, true);
      } else {
        game.release(pin);
        view!.hand.visible = false;
        if (phase.step + 1 < ids.length) phase = { k: 'demo', step: phase.step + 1, t: 0, pin: null };
        else phase = { k: 'demoWait', t: 0 };
      }
    } else if (phase.k === 'demoWait') {
      phase.t += dt;
      // Dừng hình khi dung nham sắp chạm tướng (hoặc hết giờ chờ).
      const w = game.world, hero = game.hero;
      let near = Infinity;
      for (let i = 0; i < w.n; i++) {
        if (w.alive[i] && w.kind[i] === KIND.lava) near = Math.min(near, Math.hypot(w.x[i]! - hero.x, w.y[i]! - hero.y));
      }
      if (near < 120 || phase.t > 1.6 || !hero.alive) {
        phase = { k: 'interrupt', line: 0 };
        ui.ad(false);
        ui.dim(true);
        puppet?.play('hit');
        sayLine(0);
      }
    }
  };

  // Vòng lặp

  const frame = (dt: number) => {
    if (!view) return;
    if (phase.k === 'demo' || phase.k === 'demoWait') runDemo(dt);
    if (phase.k !== 'interrupt') {
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 3) { game.update(STEP); acc -= STEP; steps++; }
      if (steps === 3) acc = 0;
      if (game.events.length || game.world.events.length) opts.onEvents?.(game.events, game.world.events);
      view.update(dt);
    } else if (puppet) puppet.update(dt);
    game.events.length = 0;
    ui.setGoal(game.collected, game.level.goal.count);

    if (phase.k === 'play' && game.status !== 'play') phase = { k: 'end', t: 0, shown: false };
    if (phase.k === 'end' && !phase.shown) {
      phase.t += dt;
      if (phase.t > (game.status === 'won' ? 1.1 : 1.4)) { phase.shown = true; showResult(); }
    }
  };

  // Đo hiệu năng (?fps=1): số khung mỗi giây và thời gian CPU của mô phỏng cộng cập nhật hình, trung bình và lớn nhất.
  let fpsT = 0, fpsN = 0, workSum = 0, workMax = 0;
  const tick = () => {
    const t0 = performance.now();
    frame(Math.min(app.ticker.deltaMS / 1000, 0.1));
    if (!opts.fps) return;
    const ms = performance.now() - t0;
    workSum += ms; workMax = Math.max(workMax, ms);
    fpsT += app.ticker.deltaMS; fpsN++;
    if (fpsT > 500) {
      ui.fps(`${Math.round((fpsN * 1000) / fpsT)} fps, cpu ${(workSum / fpsN).toFixed(1)}/${workMax.toFixed(1)} ms`);
      fpsT = 0; fpsN = 0; workSum = 0; workMax = 0;
    }
  };
  app.ticker.add(tick);

  const showResult = () => {
    const r = game.result();
    results[index] = r;
    if (r.won) {
      saved.stars = { ...saved.stars, [r.levelId]: Math.max(r.stars, saved.stars?.[r.levelId] ?? 0) };
      save(saved);
    }
    opts.onResult?.(r);
    const last = index + 1 >= levels.length;
    const exitBtn = mode === 'game' && opts.onExit ? [{ label: UI_TEXT.exit, onClick: () => opts.onExit?.() }] : [];
    const ctaBtn = mode === 'playable' ? { label: UI_TEXT.cta, sub: UI_TEXT.ctaSub, onClick: cta } : undefined;
    if (r.won && opts.single) {
      opts.onComplete?.([r]);
      const msg = lines.win[Math.floor(Math.random() * lines.win.length)]!;
      ui.panel({
        title: UI_TEXT.won, text: msg, stars: r.stars,
        buttons: [{ label: UI_TEXT.restart, kind: 'ghost', onClick: () => start(index, false) }, ...exitBtn],
        cta: ctaBtn
      });
    } else if (r.won && last) {
      opts.onComplete?.(results.filter(Boolean));
      ui.panel({
        title: UI_TEXT.allDone, text: UI_TEXT.allDoneSub, stars: r.stars,
        buttons: [{ label: UI_TEXT.restart, kind: 'ghost', onClick: () => start(0, false) }, ...exitBtn],
        cta: ctaBtn
      });
    } else if (r.won) {
      const msg = lines.win[Math.floor(Math.random() * lines.win.length)]!;
      ui.panel({
        title: UI_TEXT.won, text: `${msg} ${game.goalKind === KIND.troop ? UI_TEXT.goalTroop : UI_TEXT.goalGold}: ${r.collected}/${r.goal}.`, stars: r.stars,
        buttons: [{ label: UI_TEXT.restart, kind: 'ghost', onClick: () => start(index, false) }, { label: UI_TEXT.next, onClick: () => start(index + 1, false) }],
        cta: ctaBtn
      });
    } else {
      ui.panel({
        title: UI_TEXT.lost, text: lines.lose[r.reason ?? 'stuck'], lose: true,
        buttons: [{ label: UI_TEXT.hint, kind: 'alt', onClick: () => { start(index, false); view!.hintPin = game.level.solution[0] ?? null; } }, { label: UI_TEXT.restart, onClick: () => start(index, false) }],
        cta: ctaBtn
      });
    }
  };

  start(index, showDemo(index));

  return {
    app,
    goto: i => start(Math.max(0, Math.min(levels.length - 1, i)), false),
    restart: () => start(index, false),
    destroy: () => {
      ro.disconnect();
      app.ticker.remove(tick);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      ui.destroy();
      probe.remove();
      app.destroy({ removeView: true }, { children: true });
    }
  };
}

function easeInOut(u: number) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }
