// Một Application Pixi duy nhất cho cả app, tạo lười lần đầu vào trận và giữ lại giữa các trận
// (tạo lại context WebGL mỗi trận vừa chậm vừa dễ rò bộ nhớ trên iOS).
// Ở trang game, ticker không tự chạy: chỉ chạy khi có nơi giữ app (acquireApp) hoặc canvas đang gắn và lọt khung nhìn, và tab
// đang hiện. Canvas gỡ khỏi trang thì thôi vẽ, không đốt pin suốt phiên (xem gateTicker).
import { Application, Assets, BitmapFont, GlobalResourceRegistry, Texture, UPDATE_PRIORITY } from 'pixi.js';
import { loadRigs, resetBakedRigTextures } from './puppet/rigs';
import { CHAPTERS, content } from '@nxt/data';
import { HERO_BARKS, skinBarkText } from '../story/barks';
import { loadDragonArt } from './vfx/Dragon';
import { loadVfxV2 } from './vfx/material/tex';
import { vfxTexts, vfxTextures } from './vfx/library';
import { PAL, css } from './palette';
import { loadStatusSheet, resetBakedStatusIcons } from './StatusIcons';
import { assetUrl } from '../assets/url';
import { isGamePage, onBattleArt, startBattleArt } from '../assets/battleArt';

let appPromise: Promise<Application> | null = null;

export const FONT_NUM = 'nxt-num';
/** Số bay trong trận: bút lông Protest Riot, viền mực dày, bóng nhẹ. Font trắng, tô bằng tint. */
export const FONT_FLOAT = 'nxt-float';
export const FONT_UI = 'nxt-ui';
export const FONT_BANNER = 'nxt-banner';
/** Chữ trong bóng thoại tướng: trắng không viền, tô tối bằng tint trên nền bóng sáng. */
export const FONT_BARK = 'nxt-bark';
/** Câu thoại tuyệt kỹ dưới cut-in: trắng viền tối, đọc được trên dải màu. */
export const FONT_QUOTE = 'nxt-quote';

/** Chữ cố định của băng chữ (ModeBanner: Sóng, pha). */
const BANNER_TEXT = 'Sóng cuối Pha pha cuối/';

const STATIC_TEXT = 'Nghìn Triệu Tỷ Hiệp 0123456789 +-%.,!?: Né Kháng Choáng Câm lặng Hồi sinh Bạo kích nộ Công Thủ Tốc Chí mạng Hồi Máu Cho ăn cơm trước đã CHIẾN THẮNG THẤT BẠI Vạn';

function charsOf(...texts: string[]): string {
  const set = new Set<string>();
  for (const t of texts) for (const ch of t) set.add(ch);
  for (const ch of STATIC_TEXT) set.add(ch);
  // Cả chữ hoa và chữ thường cho phần chữ có dấu.
  for (const ch of [...set]) { set.add(ch.toUpperCase()); set.add(ch.toLowerCase()); }
  return [...set].join('');
}

/** Font giao diện: Baloo 2, khai báo @font-face trong app/styles.css và vfx.html, file ở /ui/fonts/. */
const FAMILY = '"Baloo 2", system-ui, sans-serif';

/**
 * BitmapFont vẽ chữ bằng canvas 2D nên font phải nạp xong trước khi cài. Truyền mẫu chữ để trình duyệt tải đủ các phần
 * unicode-range (Latin, Latin mở rộng, tiếng Việt). Không có font (trang thiếu @font-face, mạng chậm) thì sau 2,5 giây
 * dùng font hệ thống, không chặn vào trận.
 */
async function loadUiFont(sample: string) {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return;
  const loads = Promise.all([fonts.load(`800 32px "Baloo 2"`, sample), fonts.load(`700 32px "Baloo 2"`, sample)]).catch(() => undefined);
  await Promise.race([loads, new Promise(r => setTimeout(r, 2500))]);
}

/** Bút lông cho số bay. Trang có @font-face (app/styles.css) thì dùng luôn; trang thiếu (vfx.html, lab) thì tự khai
 *  từ cùng các tệp ở /ui/fonts/ để BitmapFont không rơi về font hệ thống. */
const BRUSH = 'Protest Riot';
/** Bút lông khô cho chữ từ 32 px (băng chữ, như lớp brush-xl của giao diện). Chỉ có hai phần latin và vietnamese: chữ
 *  latin mở rộng hiếm gặp rơi về Protest Riot trong chuỗi font. */
const BRUSH_XL = 'Protest Revolution';
const VI_RANGE = 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB';
const LATIN_RANGE = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC';
const BRUSH_FILES: Array<[string, string, string]> = [
  [BRUSH, 'protestriot-latin.woff2', LATIN_RANGE],
  [BRUSH, 'protestriot-latin-ext.woff2', 'U+0100-02BA, U+1E00-1E9F, U+1EF2-1EFF'],
  [BRUSH, 'protestriot-vietnamese.woff2', VI_RANGE],
  [BRUSH_XL, 'protestrevolution-latin.woff2', LATIN_RANGE],
  [BRUSH_XL, 'protestrevolution-vietnamese.woff2', VI_RANGE]
];

async function loadBrushFont(sample: string) {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return;
  const declared = new Set<string>();
  fonts.forEach(f => { declared.add(f.family.replace(/"/g, '')); });
  if (typeof FontFace !== 'undefined') {
    for (const [family, file, range] of BRUSH_FILES) {
      if (!declared.has(family)) fonts.add(new FontFace(family, `url(${assetUrl(`/ui/fonts/${file}`)}) format("woff2")`, { unicodeRange: range }));
    }
  }
  const load = Promise.all([fonts.load(`400 32px "${BRUSH}"`, sample), fonts.load(`400 72px "${BRUSH_XL}"`, sample)]).catch(() => undefined);
  await Promise.race([load, new Promise(r => setTimeout(r, 2500))]);
}

/**
 * App dùng chung sống suốt trang nên không được để ai xả bộ đệm dùng chung của Pixi. destroy(true) (hay releaseGlobalResources)
 * của một renderer khác (cảnh Nhà, minigame, trang thử) gọi GlobalResourceRegistry.release(): Pixi 8.22 hủy mọi Batch trong
 * bể batch dùng chung, kể cả Batch renderer trận đang giữ (bể không gỡ phần tử đã lấy ra). Lần begin() sau trả các Batch
 * đã hủy về bể, khung kế Batcher.break đọc textures null và ném "Cannot read properties of null (reading 'clear')" từ
 * ParticleContainerPipe hay BatcherPipe, vòng vẽ chết từ trận sau. Chặn release khi app chung đã tạo; bộ nhớ bể nhỏ, giữ lại
 * không hại.
 */
function keepGlobalPools() {
  const reg = GlobalResourceRegistry as { release(): void };
  reg.release = () => {
    if (import.meta.env.DEV) console.warn('Bỏ qua GlobalResourceRegistry.release(): app trận dùng chung còn sống (battle/host.ts). Hủy renderer bằng destroy({ removeView: true }), đừng destroy(true).');
  };
}

export interface Textures {
  glow: Texture;
  ring: Texture;
  slash: Texture;
  shadow: Texture;
  bg: Texture;
}

let textures: Textures | null = null;
export const tex = () => textures!;

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return Texture.from(c);
}

function makeTextures(): Textures {
  const glow = canvasTexture(64, 64, g => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
  const ring = canvasTexture(128, 128, g => {
    g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 8;
    g.shadowColor = 'white'; g.shadowBlur = 10;
    g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  });
  const slash = canvasTexture(256, 96, g => {
    // Vệt chém hình lưỡi liềm, đậm ở giữa, mờ hai đầu.
    const lg = g.createLinearGradient(0, 0, 256, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,1)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, 60); g.quadraticCurveTo(128, -10, 256, 60); g.quadraticCurveTo(128, 20, 0, 60);
    g.fill();
  });
  const shadow = canvasTexture(128, 48, g => {
    const r = g.createRadialGradient(64, 24, 0, 64, 24, 64);
    r.addColorStop(0, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.setTransform(1, 0, 0, 0.375, 0, 0); g.fillStyle = r; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  });
  // Nền dự phòng tông Sơn Thủy: sương lam ở trên, đá mực lam xám ở giữa. Không ghép ô lưới nữa,
  // vòng ô đứng là lớp riêng của BattleView (stage/Stage.ts makeGrid) để mờ đi khi trận bắt đầu.
  const bg = canvasTexture(720, 1280, g => {
    const lg = g.createLinearGradient(0, 0, 0, 1280);
    lg.addColorStop(0, '#8fa8a2'); lg.addColorStop(0.18, '#4f6a65'); lg.addColorStop(0.5, '#32443f'); lg.addColorStop(1, '#162020');
    g.fillStyle = lg; g.fillRect(0, 0, 720, 1280);
    const mist = g.createRadialGradient(360, 675, 20, 360, 675, 440);
    mist.addColorStop(0, 'rgba(238,241,234,0.08)'); mist.addColorStop(1, 'rgba(238,241,234,0)');
    g.fillStyle = mist; g.fillRect(0, 230, 720, 900);
  });
  return { glow, ring, slash, shadow, bg };
}

/** Nền ảnh theo chương (bg/chNN.webp) theo đường dẫn. Giữ vài nền gần nhất giữa các trận. */
const chapterBgs = new Map<string, Promise<Texture | null>>();
const readyBgs = new Map<string, Texture>();
const KEEP_BGS = 3;

/**
 * Nạp nền trận từ ảnh (đường dẫn tương đối như "bg/ch01.webp") rồi vẽ ảnh vào một canvas 720x1280, để nền vẫn là
 * một sprite một texture như nền vẽ bằng code (không thêm draw call). Gọi trước khi dựng BattleView để không chớp nền.
 * Lỗi nạp thì trả null, BattleView dùng nền vẽ bằng code.
 */
export function loadBattleBg(src?: string): Promise<Texture | null> {
  if (!src) return Promise.resolve(null);
  let p = chapterBgs.get(src);
  if (!p) {
    const url = assetUrl(src);
    p = Assets.load<Texture>(url).then(t => {
      const img = t.source.resource as CanvasImageSource;
      const out = canvasTexture(720, 1280, g => { g.drawImage(img, 0, 0, 720, 1280); });
      // Ảnh gốc đã chép vào canvas: trả bộ nhớ của bản Assets.
      void Assets.unload(url);
      readyBgs.set(src, out);
      // Mỗi nền 720x1280 tốn khoảng 3,7 MB GPU: bỏ nền cũ nhất (không phải nền vừa nạp) khi quá KEEP_BGS.
      for (const [k, old] of readyBgs) {
        if (readyBgs.size <= KEEP_BGS) break;
        if (k === src) continue;
        readyBgs.delete(k); chapterBgs.delete(k); old.destroy(true);
      }
      return out;
    }).catch(e => { console.warn('Không nạp được nền trận', src, e); chapterBgs.delete(src); return null; });
    chapterBgs.set(src, p);
  }
  return p;
}

/** Nền đã nạp xong (loadBattleBg) theo đường dẫn, chưa có hoặc lỗi thì nền vẽ bằng code. */
export function battleBg(src?: string): Texture {
  return (src && readyBgs.get(src)) || tex().bg;
}

// Nhịp vẽ của app chung

/** Số nơi đang giữ app (acquireApp), đếm cả trước khi app tạo xong. */
let holders = 0;
/** Ý của nơi gọi ticker.start() hay ticker.stop() (bảng tạm dừng của trận, sân Đối đầu khi giảm chuyển động). */
let wanted = true;
/** Canvas lọt khung nhìn (IntersectionObserver): lưới an toàn cho nơi gắn canvas mà chưa gọi acquireApp. */
let canvasShown = false;
/** Tính lại chạy hay dừng; null khi chưa có app hoặc trang thử (ticker chạy như cũ). */
let syncTicker: (() => void) | null = null;
/** Nhả rồi mới dừng sau chừng này (ms): BattleView hủy filter sau hai khung, chuyển màn giữ lại ngay thì không dừng rồi chạy. */
const RELEASE_MS = 400;

/**
 * Giữ app chung cho tới khi gọi hàm trả về (gọi nhiều lần không sao). Ai gắn app.canvas hay cần app.ticker chạy (trận, HeroIdle,
 * IdleCrew, sân Đối đầu, sân xem trước) gọi khi dựng, nhả khi gỡ. Chỉ cần renderer để nướng texture thì không cần giữ:
 * generateTexture, extract chạy được khi ticker dừng.
 */
export function acquireApp(): () => void {
  holders++;
  syncTicker?.();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holders--;
    setTimeout(() => syncTicker?.(), RELEASE_MS);
  };
}

/** Nơi gọi ticker.stop() có muốn ticker chạy không (khác ticker.started: ticker còn dừng khi không ai giữ hay tab ẩn). */
export function tickerWanted(app: Application): boolean {
  return syncTicker ? wanted : app.ticker.started;
}

/**
 * Chạy ticker khi nơi gọi muốn (start, stop của ticker thành ý muốn), tab hiện, và có người giữ hoặc canvas đang gắn, lọt
 * khung nhìn. Nơi gắn canvas cũ chưa gọi acquireApp (thẻ triệu hồi, Linh Thú, trang phục, đấu bạn, xem lại) vẫn chạy nhờ
 * IntersectionObserver; canvas bị gỡ mà observer không báo thì lần soát mỗi giây trong ticker dừng nó.
 */
function gateTicker(app: Application) {
  const t = app.ticker;
  const start = t.start.bind(t), stop = t.stop.bind(t);
  const sync = () => {
    const shown = canvasShown && app.canvas.isConnected;
    if (wanted && !document.hidden && (holders > 0 || shown)) start();
    else stop();
  };
  t.start = () => { wanted = true; sync(); };
  t.stop = () => { wanted = false; sync(); };
  syncTicker = sync;
  document.addEventListener('visibilitychange', sync);
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver(es => { canvasShown = es[es.length - 1]!.isIntersecting; sync(); }).observe(app.canvas);
  } else canvasShown = true;
  let idle = 0;
  t.add(() => { if ((idle += t.deltaMS) >= 1000) { idle = 0; sync(); } }, null, UPDATE_PRIORITY.UTILITY);
  sync();
}

// Mất context WebGL

const restoreHooks = new Set<() => void>();

/**
 * Đăng ký việc dọn khi context WebGL của app chung về lại (iOS ra nền lâu, GPU reset). Pixi tự nạp lại texture từ ảnh và canvas,
 * còn texture nướng bằng generateTexture về thành rỗng: nơi giữ cache loại đó xóa cache ở đây để lần sau nướng lại. Trả hàm gỡ.
 * Gọi lúc chạy (trong loadRigs chẳng hạn), không gọi ở đầu module import ngược host.ts: host.ts import rigs.ts nên Set này
 * chưa khởi tạo khi rigs.ts chạy phần đầu module.
 */
export function onContextRestored(fn: () => void): () => void {
  restoreHooks.add(fn);
  return () => { restoreHooks.delete(fn); };
}

function watchContext(app: Application) {
  // Pixi gắn listener của nó lúc init (GlContextSystem) nên chạy trước: texture đã dựng lại xong khi tới đây.
  app.canvas.addEventListener('webglcontextrestored', () => {
    resetBakedStatusIcons();
    resetBakedRigTextures();
    for (const fn of restoreHooks) fn();
  });
}

export function getApp(): Promise<Application> {
  if (appPromise) return appPromise;
  appPromise = (async () => {
    keepGlobalPools();
    const app = new Application();
    const game = isGamePage();
    await app.init({
      background: css(PAL.ink),
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      // Trang game: ticker do gateTicker bật tắt. Trang thử (vfx, perf) chạy luôn như trước.
      autoStart: !game,
      preference: 'webgl',
      powerPreference: 'high-performance'
    });
    if (game) gateTicker(app);
    watchContext(app);
    // Ảnh đầu đạn riêng (tex trong dữ liệu VFX) nạp sẵn cùng rig; thiếu ảnh thì đạn vẽ bằng code.
    // Rig nạp lười theo tướng (ensureRigs); ảnh rồng và ảnh đạn tex nạp khi sắp vào trận (src/assets/battleArt.ts).
    await loadRigs(app.renderer, { ids: game ? [] : 'all' });
    onBattleArt(() => Promise.allSettled([loadDragonArt(), loadVfxV2(), ...vfxTextures().map(p => Assets.load(assetUrl(p)))]));
    // Trang thử (vfx, perf) không qua preloadHeroes: nạp ngay và chờ như trước.
    if (!game) await startBattleArt();

    const heroNames = Object.values(content.heroes).map(h => h.name).join('');
    const bossNames = CHAPTERS.map(c => c.boss.name).join('');
    const ultNames = Object.values(content.heroes).map(h => (h.ultimate?.name ?? '') + h.basic.name).join('');
    const subs = Object.values(content.heroes).map(h => h.ultimate?.sub ?? '').join('');
    const stroke = { color: css(PAL.outline), width: 6, join: 'round' as const };
    // Câu thoại trong trận (vào trận, tuyệt kỹ, bị hạ, thắng) lấy từ story/barks.ts.
    // Trang phục: câu trong trận của skin (skinBark) cũng vào phông.
    const barks = Object.values(HERO_BARKS).flatMap(b => [...b.enter, ...b.ult, ...b.down, ...b.win]).join('') + skinBarkText();
    const quotes = Object.values(HERO_BARKS).flatMap(b => b.ult).join('');
    // Sheet icon trạng thái nạp cùng phông để lần nướng atlas đầu (BattleView) đã có hình (StatusIcons.ts).
    await Promise.all([loadUiFont(charsOf(heroNames, bossNames, subs, ultNames, barks)), loadBrushFont(charsOf()), loadStatusSheet()]);
    BitmapFont.install({ name: FONT_NUM, style: { fontFamily: FAMILY, fontSize: 44, fontWeight: '800', fill: '#ffffff', stroke }, chars: charsOf(), resolution: 2, padding: 4 });
    // Viền mực dày (khoảng 1/5 cỡ chữ) và bóng đổ thẳng xuống: đọc được cả trên nền trận sáng lẫn tối.
    BitmapFont.install({
      name: FONT_FLOAT,
      style: {
        fontFamily: `"${BRUSH}", ${FAMILY}`, fontSize: 48, fill: '#ffffff', stroke: { color: css(PAL.outline), width: 9, join: 'round' },
        dropShadow: { color: css(PAL.outline), alpha: 0.45, distance: 3, angle: Math.PI / 2, blur: 0 }, letterSpacing: 1
      },
      chars: charsOf(), resolution: 2, padding: 6
    });
    BitmapFont.install({ name: FONT_UI, style: { fontFamily: FAMILY, fontSize: 28, fontWeight: '800', fill: '#ffffff', stroke: { ...stroke, width: 5 } }, chars: charsOf(heroNames, bossNames, subs), resolution: 2, padding: 4 });
    BitmapFont.install({ name: FONT_BARK, style: { fontFamily: FAMILY, fontSize: 24, fontWeight: '700', fill: '#ffffff' }, chars: charsOf(barks), resolution: 2, padding: 2 });
    BitmapFont.install({ name: FONT_QUOTE, style: { fontFamily: FAMILY, fontSize: 24, fontWeight: '800', fill: '#ffffff', stroke: { ...stroke, width: 5 } }, chars: charsOf(quotes), resolution: 2, padding: 3 });
    // Băng chữ (tên chiêu nhỏ, Sóng, tên pha): bút lông khô Protest Revolution như lớp title-brush brush-xl (cỡ từ 32), ngà
    // viền mực. Chữ thiếu trong Revolution rơi về Protest Riot rồi Baloo theo chuỗi font lúc vẽ canvas.
    BitmapFont.install({ name: FONT_BANNER, style: { fontFamily: `"${BRUSH_XL}", "${BRUSH}", ${FAMILY}`, fontSize: 72, fill: css(PAL.cream), stroke: { color: css(PAL.outline), width: 10, join: 'round' }, letterSpacing: 1 }, chars: charsOf(ultNames, vfxTexts(), BANNER_TEXT), resolution: 1.5, padding: 8 });
    textures = makeTextures();
    return app;
  })();
  // Khởi tạo lỗi (mất GPU, WebView cũ) thì bỏ promise hỏng để lần gọi sau thử lại, không treo mọi trận tới khi tải lại trang.
  appPromise.catch(() => { appPromise = null; });
  return appPromise;
}
