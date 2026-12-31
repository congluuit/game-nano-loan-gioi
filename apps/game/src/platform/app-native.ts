// Vỏ native: ẩn splash khi game vẽ xong khung đầu, thanh trạng thái, nút Back Android,
// deep link nxt:// và App Links https. Cách build, ký, iOS
// Gọi một lần trong main.tsx, sau createRoot(...).render(<App />):
//   void initNativeApp();                          tự chờ #root có nội dung rồi 2 khung hình mới ẩn splash
//   void initNativeApp({ firstFrame: promise });   hoặc đưa tín hiệu riêng (ví dụ màn tải vẽ xong); markFirstFrame() cũng được
// Trên web hàm trả về ngay, không làm gì.
// Nút Back (Android), theo thứ tự:
//   1. Hộp hỏi thoát đang mở thì đóng (ở lại game).
//   2. Bộ xử lý riêng đăng ký bằng onBack(fn), mới nhất trước; fn trả true là đã xử lý.
//   3. Lớp phủ trên cùng (popup, hộp thoại, tấm đáy, thoại cốt truyện): bấm nút có data-back, aria-label "Đóng" hoặc chữ
//      Đóng, Hủy, Thôi, Để sau, Bỏ qua, Về, Quay lại; không có nút thì chạm vào nền mờ (veil) như người chơi chạm ra ngoài.
//      Popup chặn (nhận thưởng, mở khóa) không có nút nào ở trên thì Back không làm gì. Cổng Điều khoản thì hỏi thoát.
//   4. Màn Nhà, màn chào: hỏi thoát. Trong trận: bấm Tạm dừng. Màn khác: bấm nút Về của màn (giữ đúng màn đích và âm),
//      không thấy nút thì về Nhà.
// Deep link (appUrlOpen lúc app đang chạy, getLaunchUrl lúc mở lạnh), parseDeepLink:
//   nxt://<màn>, nxt://open/<màn>, https://<APP_LINK_HOSTS>/<màn>   mở màn trong LINK_SCREENS (mail, shop, events...)
//   có ?oauth= hoặc ?oauth_error= (OAuth quay về), ?pay= (thanh toán web quay về)   tải lại trang game kèm tham số đó để
//     net/account.ts handleOAuthReturn (hoặc màn Nạp) xử lý như trên web. OAuth trên native: startOAuth đặt returnTo là
//     nxt://open/account (NATIVE_OAUTH_RETURN), trang provider mở ở trình duyệt hệ thống (Capacitor tự chuyển mọi điều hướng ra
//     tên miền lạ sang trình duyệt ngoài), server chuyển hướng về nxt://open/account?oauth=<ticket> và link đó vào đây.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { Screen } from '../app/store';

/** Scheme riêng của game (AndroidManifest.xml, ios/App/App/Info.plist CFBundleURLSchemes). */
export const DEEP_LINK_SCHEME = 'nxt';
/**
 * Tên miền App Links (Android) và Universal Links (iOS): production. Đổi thì sửa cả
 * android/app/src/main/res/values/strings.xml (app_link_host) và ios/App/App/App.entitlements. Hai file xác minh
 * (assetlinks.json, apple-app-site-association) ở apps/game/public/.well-known.
 */
export const APP_LINK_HOSTS = ['game.example.com'];
/** Màn mở được bằng deep link. Màn cần tham số (trận, chi tiết tướng) không có ở đây. */
export const LINK_SCREENS: readonly Screen[] = [
  'home', 'mail', 'events', 'shop', 'topup', 'pass', 'quests', 'summon', 'heroes', 'campaign', 'tower', 'dungeons', 'arena',
  'boss', 'gate', 'expedition', 'guild', 'profile', 'settings', 'account'
];
/** Tham số quay về của luồng chuyển trang (OAuth, thanh toán web): có thì tải lại trang game kèm tham số. */
const RELOAD_PARAMS = ['oauth', 'oauth_error', 'pay'];

export type DeepLink =
  | { kind: 'screen'; screen: Screen }
  | { kind: 'reload'; search: string }
  | { kind: 'open' };

/** Đọc deep link. null khi không phải link của game (scheme hay tên miền lạ). 'open' là link đúng nhưng không trỏ màn nào. */
export function parseDeepLink(raw: string): DeepLink | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const scheme = u.protocol.replace(/:$/, '').toLowerCase();
  let parts: string[];
  if (scheme === DEEP_LINK_SCHEME) {
    // nxt://mail thì "mail" là host; nxt://open/mail thì host là "open".
    parts = [u.hostname, ...u.pathname.split('/')].filter(Boolean);
    if (parts[0] === 'open') parts.shift();
  } else if (scheme === 'https' && APP_LINK_HOSTS.includes(u.hostname.toLowerCase())) {
    parts = u.pathname.split('/').filter(Boolean);
    if (parts[0] === 'open') parts.shift();
  } else {
    return null;
  }
  const keep = new URLSearchParams();
  for (const k of RELOAD_PARAMS) {
    const v = u.searchParams.get(k);
    if (v !== null) keep.set(k, v);
  }
  if ([...keep.keys()].length) return { kind: 'reload', search: `?${keep.toString()}` };
  const name = (parts[0] ?? '').toLowerCase();
  const screen = LINK_SCREENS.find(s => s === name);
  return screen ? { kind: 'screen', screen } : { kind: 'open' };
}

export interface NativeAppOptions {
  /** Màn đang mở (store.screen). Mặc định đọc useGame của app/store. */
  screen?: () => Screen;
  /** Chuyển màn (store.go). Mặc định useGame.getState().go. */
  go?: (screen: Screen) => void;
  /** Tín hiệu game vẽ xong khung đầu. Mặc định chờ #root có nội dung rồi 2 khung hình. */
  firstFrame?: Promise<unknown>;
}

/** Lớp ảnh splash native của Android (android/app/src/main/java/vn/nanoxeptran/game/NxtSplashPlugin.java). */
interface NxtSplashPlugin { hide(opts?: { fadeMs?: number }): Promise<void> }
const NxtSplash = registerPlugin<NxtSplashPlugin>('NxtSplash');

/** Ẩn splash chậm nhất sau từng này ms kể cả khi chưa có tín hiệu khung đầu (không bao giờ kẹt ở splash). */
const SPLASH_MAX_MS = 12000;
const SPLASH_FADE_MS = 280;

let started = false;
let frameSignal: (() => void) | null = null;
const backHandlers: Array<() => boolean> = [];
const listeners: PluginListenerHandle[] = [];

/** Game báo đã vẽ xong khung đầu (gọi được trước hoặc sau initNativeApp, gọi nhiều lần không sao). */
export function markFirstFrame(): void {
  firstFrameMarked = true;
  frameSignal?.();
}
let firstFrameMarked = false;

/**
 * Đăng ký xử lý nút Back riêng (ví dụ màn đang kéo thả, trận đang chọn mục tiêu). fn trả true là đã xử lý, Back dừng ở đó.
 * Trả hàm gỡ. Trên web không bao giờ được gọi.
 */
export function onBack(fn: () => boolean): () => void {
  backHandlers.push(fn);
  return () => {
    const i = backHandlers.lastIndexOf(fn);
    if (i >= 0) backHandlers.splice(i, 1);
  };
}

export async function initNativeApp(opts: NativeAppOptions = {}): Promise<void> {
  if (!Capacitor.isNativePlatform() || started) return;
  started = true;
  const platform = Capacitor.getPlatform();
  const nav = await makeNav(opts);

  void hideSplashWhenReady(opts.firstFrame, platform);
  void setupStatusBar();

  const { App } = await import('@capacitor/app');
  listeners.push(await App.addListener('backButton', () => { void handleBack(nav); }));
  listeners.push(await App.addListener('appUrlOpen', e => openLink(e.url, nav)));
  // Thanh trạng thái hiện lại sau khi người chơi kéo xuống hay quay lại từ app khác: ẩn lại khi app trở lại.
  listeners.push(await App.addListener('resume', () => { void setupStatusBar(); }));
  const launch = await App.getLaunchUrl().catch(() => undefined);
  if (launch?.url) openLink(launch.url, nav, true);
}

interface Nav { screen: () => Screen; go: (s: Screen) => void }

let webBackStarted = false;

/**
 * Phím Escape trên web: lùi như nút Back Android (handleBack: đóng lớp phủ trên cùng, trận thì Tạm dừng, màn khác
 * bấm Về) nhưng ở Nhà, màn chào, cổng Điều khoản thì không làm gì. Popup tự bắt Escape gọi e.preventDefault() nên bộ chung bỏ
 * qua (chạy sau một nhịp để các bộ riêng kịp chạy). Đang gõ trong ô nhập chữ thì không lùi. Vỏ native dùng nút Back, không gắn.
 * Gọi một lần trong main.tsx.
 */
export async function initWebBack(opts: NativeAppOptions = {}): Promise<void> {
  if (Capacitor.isNativePlatform() || webBackStarted || typeof window === 'undefined') return;
  webBackStarted = true;
  const nav = await makeNav(opts);
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.repeat || e.isComposing) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    window.setTimeout(() => { if (!e.defaultPrevented) void handleBack(nav, true); }, 0);
  });
}

async function makeNav(opts: NativeAppOptions): Promise<Nav> {
  if (opts.screen && opts.go) return { screen: opts.screen, go: opts.go };
  const { useGame } = await import('../app/store');
  return {
    screen: opts.screen ?? (() => useGame.getState().screen),
    go: opts.go ?? (s => useGame.getState().go(s))
  };
}

// Splash

async function hideSplashWhenReady(signal: Promise<unknown> | undefined, platform: string): Promise<void> {
  const ready = new Promise<void>(resolve => {
    frameSignal = resolve;
    if (firstFrameMarked) resolve();
  });
  const fallback = new Promise<void>(resolve => setTimeout(resolve, SPLASH_MAX_MS));
  const auto = signal ? signal.then(() => undefined, () => undefined) : rootPainted();
  await Promise.race([ready, auto, fallback]);
  if (platform === 'android') await NxtSplash.hide({ fadeMs: SPLASH_FADE_MS }).catch(() => {});
  const { SplashScreen } = await import('@capacitor/splash-screen');
  await SplashScreen.hide({ fadeOutDuration: SPLASH_FADE_MS }).catch(() => {});
}

/** Chờ tranh màn chào tối đa từng này ms (splash là chính tranh đó, tắt lúc tranh đã lên thì không thấy giật). */
const TITLE_ART_WAIT_MS = 2500;

/**
 * #root có phần tử con (React đã vẽ); nếu đang ở màn chào thì chờ thêm tranh nền (lớp has-art của Title.tsx); rồi 2 khung
 * hình để trình duyệt kịp tô lên màn.
 */
function rootPainted(): Promise<void> {
  return new Promise(resolve => {
    const root = document.getElementById('root');
    const done = () => requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    if (!root) { done(); return; }
    let finished = false;
    let timer = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      mo.disconnect();
      clearTimeout(timer);
      done();
    };
    const check = () => {
      if (finished || root.childElementCount === 0) return;
      const title = root.querySelector('[data-testid="title"]');
      if (!title || title.classList.contains('has-art')) { finish(); return; }
      // Màn chào đã có mà tranh chưa tải xong (thiếu file, máy chậm): không giữ splash quá lâu.
      if (!timer) timer = window.setTimeout(finish, TITLE_ART_WAIT_MS);
    };
    const mo = new MutationObserver(check);
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    check();
  });
}

// Thanh trạng thái

async function setupStatusBar(): Promise<void> {
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Dark });
    // Game toàn màn hình: ẩn thanh trạng thái. Android kéo từ mép trên thì hiện tạm rồi tự ẩn (MainActivity đặt hành vi này).
    await StatusBar.hide();
  } catch {
    // Máy không hỗ trợ (Android 15 bỏ vài API): bỏ qua, game vẫn chừa vùng an toàn bằng env(safe-area-inset-*).
  }
}

// Deep link

const LAUNCH_KEY = 'nxt-launch-links';
let lastLink = { url: '', at: 0 };

function openLink(url: string, nav: Nav, launch = false): void {
  // getLaunchUrl trả mãi link đã mở lạnh app, kể cả sau khi trang tải lại (link quay về OAuth, đổi tài khoản). Nhớ mọi link
  // đã xử lý trong phiên WebView này để link mở lạnh không chạy lại sau mỗi lần tải lại: không tải lại mãi, và lần tải lại vì
  // ?oauth= không bị link mở lạnh cũ (ví dụ /open/shop) kéo khỏi màn Tài khoản. Phải ghi trước bước chặn trùng vì lúc mở lạnh
  // appUrlOpen có thể tới trước getLaunchUrl.
  const handled = handledLinks();
  if (launch && handled.includes(url)) return;
  if (!handled.includes(url)) sessionSet(LAUNCH_KEY, JSON.stringify([...handled, url].slice(-20)));
  // Android có thể báo cùng link hai lần (getLaunchUrl và appUrlOpen) lúc mở lạnh.
  const now = Date.now();
  if (url === lastLink.url && now - lastLink.at < 3000) return;
  lastLink = { url, at: now };
  const link = parseDeepLink(url);
  if (!link) return;
  if (link.kind === 'reload') {
    if (location.search === link.search) return;
    location.replace(`${location.origin}/${link.search}`);
    return;
  }
  if (link.kind === 'screen' && nav.screen() !== link.screen) {
    closeExitDialog();
    nav.go(link.screen);
  }
}

function handledLinks(): string[] {
  try {
    const v: unknown = JSON.parse(sessionGet(LAUNCH_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function sessionGet(k: string): string | null {
  try { return sessionStorage.getItem(k); } catch { return null; }
}
function sessionSet(k: string, v: string): void {
  try { sessionStorage.setItem(k, v); } catch { /* bỏ qua */ }
}

// Nút Back

/** Lớp phủ: nền mờ của Modal và các popup, hộp thoại, tấm đáy, thoại cốt truyện. */
const LAYER_SELECTOR = [
  '[data-back-layer]', '[role="dialog"]', '.modal-veil', '.itd-veil', '.ft-backdrop', '.eq-sheet-backdrop', '.dev-backdrop',
  '.avs-veil', '.lb-team-veil', '.story-overlay', '.nxt-exit-veil'
].join(',');
/** Lớp chạm ra ngoài là đóng (onClick của chính nền mờ). */
const VEIL_SELECTOR = '.modal-veil, .itd-veil, .ft-backdrop, .eq-sheet-backdrop, .dev-backdrop, .avs-veil, .lb-team-veil';
const CLOSE_WORDS = ['Đóng', 'Hủy', 'Thôi', 'Để sau', 'Bỏ qua', 'Về', 'Quay lại', 'Ở lại'];
const SCREEN_BACK_WORDS = ['Về', 'Quay lại'];

/** web: phím Escape trên trình duyệt (initWebBack), không hỏi thoát ở Nhà, màn chào, cổng Điều khoản. */
async function handleBack(nav: Nav, web = false): Promise<void> {
  if (closeExitDialog()) return;
  for (let i = backHandlers.length - 1; i >= 0; i--) {
    try { if (backHandlers[i]!()) return; } catch { /* bộ xử lý lỗi thì bỏ qua, xét tiếp */ }
  }
  const layers = topLayers();
  if (layers.length) {
    if (layers.some(l => l.matches('[data-testid="legal-gate"]'))) { if (!web) askExit(); return; }
    for (const layer of layers) {
      const btn = closeButton(layer);
      if (btn) { btn.click(); return; }
    }
    const veil = layers.find(l => l.matches(VEIL_SELECTOR));
    if (veil) veil.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    // Popup chặn không có nút đóng: nuốt Back, không lùi màn bên dưới.
    return;
  }
  const screen = nav.screen();
  if (screen === 'home' || screen === 'title') { if (!web) askExit(); return; }
  if (screen === 'battle') {
    const pause = visible(document.querySelector<HTMLElement>('[data-testid="pause"]'));
    const back = pause ?? findButton(document.body, SCREEN_BACK_WORDS);
    back?.click();
    return;
  }
  const back = visible(document.querySelector<HTMLElement>('[data-back]')) ?? findButton(document.body, SCREEN_BACK_WORDS);
  if (back) back.click();
  else nav.go('home');
}

/** Các lớp phủ chồng lên nhau ở trên cùng, trong ra ngoài. Lấy theo phần tử ở giữa màn, không có thì lớp cuối trong DOM. */
function topLayers(): HTMLElement[] {
  const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  const chain: HTMLElement[] = [];
  for (let el = hit instanceof HTMLElement ? hit : null; el; el = el.parentElement) {
    if (el.matches(LAYER_SELECTOR) || fullOverlay(el)) chain.push(el);
  }
  if (chain.length) return chain;
  const all = [...document.querySelectorAll<HTMLElement>(LAYER_SELECTOR)].filter(el => visible(el));
  const last = all[all.length - 1];
  return last ? [last] : [];
}

/**
 * Lớp phủ không có lớp hay role riêng (quảng cáo hướng dẫn, màn lễ, lật thẻ): định vị absolute hoặc fixed, z-index từ
 * OVERLAY_Z trở lên, phủ gần kín màn.
 */
const OVERLAY_Z = 20;
function fullOverlay(el: HTMLElement): boolean {
  if (el === document.body || el === document.documentElement) return false;
  const st = getComputedStyle(el);
  if (st.position !== 'absolute' && st.position !== 'fixed') return false;
  // Lớp chỉ để vẽ (số lực chiến bay, hiệu ứng) không nhận chạm thì không tính.
  if (st.pointerEvents === 'none') return false;
  const z = Number.parseInt(st.zIndex, 10);
  if (!(z >= OVERLAY_Z)) return false;
  const r = el.getBoundingClientRect();
  return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9;
}

function closeButton(layer: HTMLElement): HTMLElement | null {
  const marked = [...layer.querySelectorAll<HTMLElement>('[data-back], [aria-label="Đóng"]')].find(el => visible(el));
  return marked ?? findButton(layer, CLOSE_WORDS);
}

function findButton(scope: HTMLElement, words: readonly string[]): HTMLElement | null {
  const buttons = [...scope.querySelectorAll<HTMLElement>('button, [role="button"]')];
  for (const w of words) {
    const b = buttons.find(el => !(el as HTMLButtonElement).disabled && (el.textContent ?? '').trim() === w && visible(el));
    if (b) return b;
  }
  return null;
}

function visible<T extends HTMLElement>(el: T | null): T | null {
  if (!el || !el.isConnected) return null;
  if (el.getClientRects().length === 0) return null;
  const st = getComputedStyle(el);
  return st.visibility === 'hidden' || st.opacity === '0' ? null : el;
}

// Hỏi thoát

let exitVeil: HTMLDivElement | null = null;

function closeExitDialog(): boolean {
  if (!exitVeil) return false;
  exitVeil.remove();
  exitVeil = null;
  return true;
}

/** Hộp hỏi thoát theo khung lụa của game (lớp silk, btn-* ở styles.css), không dùng confirm() của WebView. */
function askExit(): void {
  if (exitVeil) return;
  const veil = document.createElement('div');
  veil.className = 'modal-veil nxt-exit-veil';
  veil.dataset.testid = 'native-exit';
  Object.assign(veil.style, {
    position: 'fixed', inset: '0', zIndex: '2147483000', display: 'grid', placeItems: 'center', padding: '0 16px'
  });
  const box = document.createElement('div');
  box.className = 'silk animate-pop-in';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  Object.assign(box.style, { width: '100%', maxWidth: '22rem' });
  const title = document.createElement('div');
  title.className = 'silk-title';
  title.textContent = 'Rời Thiên Thư?';
  const body = document.createElement('div');
  body.className = 'text-[15px] leading-snug';
  body.textContent = 'Tướng vẫn treo máy nhặt vàng trong lúc bạn đi vắng. Thoát thật nhé?';
  const row = document.createElement('div');
  row.className = 'mt-3 flex gap-2';
  // Hộp thoại dựng bằng DOM (ngoài React) nên tự lắp cấu trúc nút của GameButtons: Mộc Bài cho Ở lại, Ấn Chiến bản trơn cho
  // Thoát (xác nhận rời game giữ son như các xác nhận nguy hiểm khác).
  const gbButton = (cls: string, text: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `gb ${cls} flex-1`;
    const face = document.createElement('span');
    face.className = 'gb-face';
    const inner = document.createElement('span');
    inner.className = 'gb-in';
    inner.textContent = text;
    b.append(face, inner);
    return b;
  };
  const stay = gbButton('gb-moc', 'Ở lại');
  stay.dataset.back = '';
  stay.onclick = e => { e.stopPropagation(); closeExitDialog(); };
  const quit = gbButton('gb-an gb-plain', 'Thoát');
  quit.onclick = e => {
    e.stopPropagation();
    closeExitDialog();
    void import('@capacitor/app').then(({ App }) => App.exitApp());
  };
  row.append(stay, quit);
  box.append(title, body, row);
  box.onclick = e => e.stopPropagation();
  veil.onclick = () => closeExitDialog();
  veil.append(box);
  document.body.append(veil);
  exitVeil = veil;
}

/** Gỡ hết bộ nghe (test, hot reload). */
export async function disposeNativeApp(): Promise<void> {
  await Promise.all(listeners.splice(0).map(l => l.remove()));
  started = false;
}
