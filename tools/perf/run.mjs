// Bộ đo hiệu năng 3 cảnh: trận 5v5 có tuyệt kỹ, Giữ Cổng đông, gacha 10 thẻ.
// Mở trang apps/game/perf.html bằng Chrome (hoặc Edge) đã cài, giả lập điện thoại 390x844, bóp CPU bằng CDP
// Emulation.setCPUThrottlingRate, gọi window.__perfLab.run() rồi in bảng: FPS trung bình, p50, p95, p99, khung dài nhất,
// số khung trên 20 ms, draw call trung bình và lớn nhất, hạt (particle) đỉnh, đơn vị trên sân, heap.
// Cần dev server đang chạy: `pnpm --filter @nxt/game dev`.
//   node tools/perf/run.mjs                               3 cảnh, CPU 4x và 6x, dpr 2 và 3
//   node tools/perf/run.mjs --scenes battle --cpu 4 --dpr 3 --repeat 3
//   node tools/perf/run.mjs --quality auto                chất lượng Tự động như game (mặc định high: đo chi phí gốc)
//   node tools/perf/run.mjs --json perf-out/after.json --md perf-out/after.md
//   node tools/perf/run.mjs --dist perf-out/after   đo bản build (pnpm --filter @nxt/game exec vite build
//                                                         --config ../../tools/perf/vite.perf.config.mts, PERF_OUT đặt thư mục)
//   node tools/perf/run.mjs --scenes battle --cpu 4 --dpr 2 --profile perf-out/prof [--pfrom 0 --pto 3]
//                                                         ghi hồ sơ CPU (cả đoạn đo, hoặc từ giây pfrom tới pto)
//   node tools/perf/run.mjs --shots --tag after chụp 3 cảnh ở các mốc cố định (so sánh hình trước và sau)
//   node tools/perf/run.mjs --cdp http://localhost:9222 --url http://localhost:5296 --scenes battle
//                                                         đo trên Chrome có sẵn qua remote debugging (máy Android thật
//                                                         hay emulator), không bóp CPU
// Tùy chọn chung: --url http://localhost:5296  --browser chrome|edge  --headed  --speed 1  --extra "warm=0" (thêm vào query)
// playwright-core không nằm trong package.json của dự án: script tìm nó trong node_modules, rồi ở biến NXT_PLAYWRIGHT
// (thư mục chứa node_modules/playwright-core).
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function args() {
  const out = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2);
    const v = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
    out[k] = v;
  }
  return out;
}
const opt = args();
let BASE = String(opt.url ?? 'http://localhost:5296').replace(/\/$/, '');
const list = (v, d) => String(v ?? d).split(',').map(s => s.trim()).filter(Boolean);
const SCENES = list(opt.scenes, 'battle,defense,gacha');
const CPUS = list(opt.cpu, '4,6').map(Number);
const DPRS = list(opt.dpr, '2,3').map(Number);
const REPEAT = Math.max(1, Number(opt.repeat ?? 1));
const QUALITY = String(opt.quality ?? 'high');
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

async function loadPlaywright() {
  const tries = ['playwright-core'];
  const extra = [process.env.NXT_PLAYWRIGHT].filter(Boolean);
  for (const d of extra) tries.push(pathToFileURL(join(d, 'node_modules/playwright-core/index.mjs')).href);
  for (const t of tries) {
    try { return await import(t); } catch { /* thử chỗ tiếp theo */ }
  }
  throw new Error('Không tìm thấy playwright-core. Cài vào thư mục tạm: npm i playwright-core (xem đầu file).');
}

function browserPath() {
  const want = String(opt.browser ?? 'chrome');
  const paths = {
    chrome: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'],
    edge: ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe']
  };
  const order = want === 'edge' ? [...paths.edge, ...paths.chrome] : [...paths.chrome, ...paths.edge];
  const p = order.find(existsSync);
  if (!p) throw new Error('Không thấy Chrome hay Edge đã cài.');
  return p;
}

async function launch(pw) {
  if (opt.cdp) return pw.chromium.connectOverCDP(String(opt.cdp));
  return pw.chromium.launch({
    executablePath: browserPath(),
    headless: !opt.headed,
    // Âm thanh chạy không cần chạm; WebGL chạy GPU thật (ANGLE D3D11) thay cho phần mềm; heap đọc số chính xác.
    args: ['--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11',
      '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding']
  });
}

async function gpuName(page) {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'không rõ';
  });
}

async function openLab(browser, scene, dpr, extra = {}, base = BASE) {
  const remote = !!opt.cdp;
  const ctx = remote ? browser.contexts()[0] : await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, userAgent: MOBILE_UA
  });
  // Cắt websocket HMR của Vite: session khác sửa file là trang tải lại giữa lúc đo. Playwright giả kết nối im lặng.
  await ctx.routeWebSocket(/.*/, () => {});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    const t = m.text();
    if (m.type() === 'error' && !t.startsWith('Failed to load resource')) errors.push(t);
    // Cảnh báo Pixi lúc hủy trận (texture còn gắn shader) cũng tính là lỗi cần sửa.
    else if (m.type() === 'warning' && /BindGroup|destroyed while/.test(t)) errors.push(t);
  });
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  // --extra "warm=0&every=4": tham số thêm cho perf.html (tắt từng bản sửa để so trước và sau, đổi cảnh).
  const more = Object.fromEntries(new URLSearchParams(opt.extra ? String(opt.extra) : ''));
  const p = new URLSearchParams({ scene, q: QUALITY, speed: String(opt.speed ?? 1), ...more, ...extra });
  await page.goto(`${base}/perf.html?${p}`);
  try {
    await page.waitForFunction(() => window.__perfLab?.state.phase === 'ready', null, { timeout: 120_000 });
  } catch (e) {
    console.log(`  trang ${base} không sẵn sàng: ${errors.slice(0, 5).join(' | ') || 'không có lỗi trang'}`);
    throw e;
  }
  // Một cú chạm để bộ âm thanh tạo AudioContext như người chơi thật.
  const vp = page.viewportSize() ?? { width: 390, height: 844 };
  await page.mouse.click(vp.width - 4, vp.height - 4).catch(() => {});
  return { ctx, page, errors, close: () => (remote ? page.close() : ctx.close()) };
}

async function measure(browser, scene, cpu, dpr, build = BUILDS[0]) {
  const { page, errors, close } = await openLab(browser, scene, dpr, build.query, build.base);
  const gpu = await gpuName(page);
  if (!opt.cdp) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  }
  let prof = null;
  if (opt.profile) {
    prof = await page.context().newCDPSession(page);
    await prof.send('Profiler.enable');
    await prof.send('Profiler.setSamplingInterval', { interval: 200 });
  }
  // Hồ sơ CPU chỉ trong khung giờ đo: --pfrom, --pto (giây tính từ lúc bắt đầu ghi khung), mặc định cả đoạn đo.
  const done = page.evaluate(() => window.__perfLab.run());
  let profile = null;
  if (prof) {
    await page.waitForFunction(() => window.__perfLab.state.phase === 'running', null, { timeout: 120_000, polling: 20 });
    if (opt.pfrom) await page.waitForTimeout(Number(opt.pfrom) * 1000);
    await prof.send('Profiler.start');
    if (opt.pto) await page.waitForTimeout((Number(opt.pto) - Number(opt.pfrom ?? 0)) * 1000);
    else await page.waitForFunction(() => window.__perfLab.state.phase !== 'running', null, { timeout: 300_000, polling: 100 });
    ({ profile } = await prof.send('Profiler.stop'));
  }
  const res = await done;
  if (prof) {
    const file = resolve(String(opt.profile).replace(/(\.cpuprofile)?$/, `-${scene}-${cpu}x-dpr${dpr}.cpuprofile`));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(profile));
    console.log(`  hồ sơ CPU ${file} (mở bằng DevTools tab Performance, hoặc node tools/perf/top.mjs <file>)`);
  }
  await close();
  return { build: build.label, scene, cpu: opt.cdp ? 'máy' : cpu, dpr, gpu, errors, ...res };
}

const f1 = x => (x === undefined || x === null ? '' : String(x).replace('.', ','));
const SCENE_NAME = { battle: 'Trận 5v5', defense: 'Giữ Cổng', gacha: 'Gacha 10 thẻ' };

function rowsMd(rows) {
  const head = '| Bản | Cảnh | CPU | dpr | Canvas | Khung | FPS TB | p50 | p95 | p99 | Dài nhất | Trên 20 ms | p95 tuyệt kỹ | p95 đông | JS p95 | Draw TB / max | Hạt đỉnh | Đơn vị TB / đỉnh | Heap đỉnh |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|';
  const body = rows.map(r => {
    const a = r.all ?? {};
    return `| ${r.build || 'dev'} | ${SCENE_NAME[r.scene] ?? r.scene} | ${r.cpu}x | ${r.dpr} | ${r.canvas} | ${a.frames} | ${f1(a.fps)} | ${f1(a.p50)} | ${f1(a.p95)} | ${f1(a.p99)} | ${f1(a.max)} | ${a.slow} | ${r.ult ? `${f1(r.ult.p95)} (${r.ult.frames})` : ''} | ${r.crowd ? `${f1(r.crowd.p95)} (${r.crowd.frames})` : ''} | ${f1(r.workP95)} | ${f1(a.drawAvg)} / ${a.drawMax} | ${r.particlesPeak} | ${r.scene === 'gacha' ? '' : `${f1(r.unitsAvg)} / ${r.unitsPeak}`} | ${Math.round(r.heapPeakMB)} MB |`;
  });
  return [head, ...body].join('\n');
}

/** Chụp từng cảnh ở mốc cố định (không bóp CPU, dpr 2): so hình trước và sau khi tối ưu. Hạt dùng Math.random nên không
 *  trùng từng điểm ảnh, so bằng mắt bố cục, độ sáng, filter, chữ. */
async function shots(browser) {
  const dir = resolve(String(opt.shots));
  mkdirSync(dir, { recursive: true });
  const tag = String(opt.tag ?? 'now');
  // Mốc theo giây sim (battle, defense) hoặc theo pha (gacha).
  const plan = [
    { scene: 'battle', marks: [3, 9, 15] },
    { scene: 'defense', marks: [26] },
    { scene: 'gacha', marks: ['pick', 'cut'] }
  ].filter(p => SCENES.includes(p.scene));
  for (const p of plan) {
    const { page, errors, close } = await openLab(browser, p.scene, 2, { ...BUILDS[0].query, shot: '1' }, BUILDS[0].base);
    // HUD và dòng trạng thái không vào ảnh (startPerf đặt display trực tiếp nên cần !important).
    await page.addStyleTag({ content: '#hud, #status { display: none !important; }' });
    await page.evaluate(() => { void window.__perfLab.run(); });
    for (const m of p.marks) {
      if (typeof m === 'number') {
        await page.waitForFunction(t => (window.__battle?.battle.time ?? 0) >= t, m, { timeout: 120_000, polling: 16 });
        await page.evaluate(() => window.__battle.setPaused(true));
        await page.waitForTimeout(150);
      } else {
        await page.waitForFunction(ph => {
          const r = document.querySelector('#stage');
          const rv = window.__perfLab.reveal;
          return r && rv && (ph === 'pick' ? rv.phase === 'pick' : rv.cutActive && rv.now - rv.cutShownAt > 0.8);
        }, m, { timeout: 60_000, polling: 16 });
      }
      const file = join(dir, `phase-25-perf-${p.scene}-${m}-${tag}.png`);
      await page.screenshot({ path: file });
      console.log(`  ảnh ${file}`);
      if (typeof m === 'number') await page.evaluate(() => window.__battle.setPaused(false));
    }
    if (errors.length) console.log(`  lỗi trang ${p.scene}: ${errors.slice(0, 5).join(' | ')}`);
    await close();
  }
}

/**
 * --dist <thư mục>: phục vụ bản build của tools/perf/vite.perf.config.mts bằng server tĩnh tại chỗ (cổng --port, mặc định
 * 5297), đo bản production đóng băng thay cho dev server. Không cần cấu hình launch.json.
 */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
function serveDist(dir, port) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); } catch { res.writeHead(404).end(); return; }
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  // Cổng có thể đã bị tiến trình khác nghe ở [::1] (Vite): nghe '::' vẫn thành công còn localhost lại vào tiến trình kia. Nghe 127.0.0.1
  // và báo lỗi thay vì đo nhầm trang của server khác.
  return new Promise((r, j) => { server.once('error', j); server.listen(port, '127.0.0.1', () => r(server)); });
}
// --dist A,B: nhiều bản build (mỗi bản có thể kèm query riêng: "E:/.../before?warm=0,E:/.../after") (ví dụ trước và sau), mỗi bản một cổng; các lượt đo chạy xen kẽ A, B, A, B để tải máy trôi
// (session khác, emulator) chia đều cho hai bản. Nhãn bản lấy từ tên thư mục.
const servers = [];
const BUILDS = [];
if (opt.dist) {
  const dirs = String(opt.dist).split(',').map(s => s.trim()).filter(Boolean);
  for (let i = 0; i < dirs.length; i++) {
    const port = Number(opt.port ?? 5390) + i;
    const [dir, qs = ''] = dirs[i].split('?');
    servers.push(await serveDist(dir, port));
    const label = resolve(dir).split(/[\\/]/).pop();
    BUILDS.push({ label: qs ? `${label}?${qs}` : label, base: `http://127.0.0.1:${port}`, query: Object.fromEntries(new URLSearchParams(qs)) });
    console.log(`Phục vụ ${resolve(dir)}${qs ? `?${qs}` : ''} (${label}) tại http://127.0.0.1:${port}`);
  }
} else BUILDS.push({ label: '', base: BASE, query: {} });

const pw = await loadPlaywright();
const browser = await launch(pw);
try {
  if (opt.shots) {
    await shots(browser);
  } else {
    const rows = [];
    for (const scene of SCENES) for (const cpu of opt.cdp ? [1] : CPUS) for (const dpr of opt.cdp ? [0] : DPRS) for (let k = 0; k < REPEAT; k++) for (const build of BUILDS) {
      const r = await measure(browser, scene, cpu, dpr, build);
      rows.push(r);
      const a = r.all ?? {};
      console.log(`${build.label ? `[${build.label}] ` : ''}${scene} CPU ${r.cpu}x dpr ${dpr} ${r.canvas}: FPS ${a.fps}, p50 ${a.p50}, p95 ${a.p95}, p99 ${a.p99}, max ${a.max} ms, trên 20 ms ${a.slow}/${a.frames}` +
        `${r.ult ? `, tuyệt kỹ p95 ${r.ult.p95} (${r.ult.frames} khung)` : ''}${r.crowd ? `, đông p95 ${r.crowd.p95} (${r.crowd.frames} khung)` : ''}` +
        `, draw ${a.drawAvg}/${a.drawMax}, hạt đỉnh ${r.particlesPeak}, đơn vị ${r.unitsAvg}/${r.unitsPeak}, heap ${r.heapPeakMB} MB, ${r.detail}` +
        `${r.errors.length ? `, LỖI ${r.errors.length}: ${r.errors.slice(0, 3).join(' | ')}` : ''}`);
      console.log(`  JS mỗi khung: update TB ${r.jsAvg} p95 ${r.jsP95} ms, render TB ${r.renderAvg} p95 ${r.renderP95} ms, cộng lại p50 ${r.workP50} p95 ${r.workP95} p99 ${r.workP99} ms`);
      if (r.worst?.length) console.log(`  khung dài nhất: ${r.worst.map(w => `${w.ms} ms@${w.at}s (u${w.js} r${w.render})${w.ult ? ' tk' : ''} d${w.draws} h${w.parts}`).join(', ')}`);
    }
    console.log(`\nGPU: ${rows[0]?.gpu}\n`);
    // Lặp nhiều lần (--repeat): bảng giữ lần có p95 khung ở giữa của mỗi tổ hợp (trung vị), JSON giữ hết.
    const groups = new Map();
    for (const r of rows) { const k = `${r.build}|${r.scene}|${r.cpu}|${r.dpr}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    const picked = [...groups.values()].map(g => { const s = [...g].sort((a, b) => (a.all?.p95 ?? 0) - (b.all?.p95 ?? 0)); const m = s[Math.floor((s.length - 1) / 2)]; return { ...m, runs: g.length, p95s: g.map(x => x.all?.p95) }; });
    if (REPEAT > 1) for (const m of picked) console.log(`${m.build ? `[${m.build}] ` : ''}${m.scene} CPU ${m.cpu}x dpr ${m.dpr}: p95 các lần ${m.p95s.join(', ')} ms, lấy ${m.all?.p95}`);
    const md = rowsMd(picked);
    console.log(md);
    if (opt.json) { mkdirSync(dirname(resolve(String(opt.json))), { recursive: true }); writeFileSync(resolve(String(opt.json)), JSON.stringify(rows, null, 2)); }
    if (opt.md) { mkdirSync(dirname(resolve(String(opt.md))), { recursive: true }); writeFileSync(resolve(String(opt.md)), md + '\n'); }
  }
} finally {
  await browser.close();
  for (const s of servers) s.close();
}
