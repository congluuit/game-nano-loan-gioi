// Chụp mọi màn ở 390x844 và 360x740 rồi so với bộ ảnh chuẩn trước đó.
//   pnpm screens chụp và so với<cỡ>/<màn>.jpg, in phần trăm khác từng màn
//   pnpm screens --update              chụp và ghi đè bộ chuẩn (sau khi đã xem diff và chấp nhận thay đổi)
//   pnpm screens --only home,settings  chỉ vài màn (tên như tên file ảnh)
//   pnpm screens --size 390x844        chỉ một cỡ
//   pnpm screens --base http://localhost:5290   dùng server đang chạy thay cho vite riêng
//   pnpm screens --headed              mở cửa sổ trình duyệt để xem
//   pnpm screens --threshold 0.5       phần trăm điểm ảnh khác tối đa vẫn tính là đạt (mặc định 0,5)
//   pnpm screens --live-time dùng giờ thật (mặc định đóng băng Date ở 10:00 giờ Việt Nam cho đồng hồ đếm ngược ổn định)
// Không có --base thì script mở vite riêng ở cổng 5292 (apps/game, strictPort), chụp xong thì tắt.
// Mỗi cỡ một context mới: vào /?skip=title, dựng save bằng lệnh dev (bỏ tutorial, qua ải 300, mở mọi tướng, đội chiến dịch cấp
// tối đa 5 sao mặc đồ tốt nhất; xem scripts/screens/shots.ts), tải lại trang, rồi mở lần lượt từng màn bằng window.__game.
// Danh sách màn lấy từ kiểu Screen trong store.ts cộng màn con (Tinh Anh, tướng thứ hai, popup thưởng, lịch đăng nhập, kết quả trận).
// Lỗi console, lỗi trang và phản hồi HTTP từ 400 trở lên được gom theo từng màn và in ở cuối.
// Ảnh chuẩn: JPG chất lượng 80, dpr 1, animation CSS tắt khi chụp, Math.random gieo cố định. Ảnh mới và ảnh diff (điểm khác
// tô đỏ) nằm ở node_modules/.cache/nxt-screens (current và diff); chụp hỏng thì ảnh lúc hỏng ở fail.
// Màn tĩnh chụp trên trang Date đóng băng; trận và kết quả trận chụp trên trang thứ hai có đồng hồ trôi (trận đứng yên khi Date
// đóng băng), Pixi chạy thật nên trận luôn lệch và chỉ in số. Nhà (người đi lại) ngưỡng 5%, Cửa hàng (câu thoại ngẫu nhiên) 2%.
// Thoát mã 1 khi có màn khác quá ngưỡng hoặc chụp hỏng; lỗi console chỉ in, không làm hỏng lần chạy.
// playwright-core không nằm trong package.json: tìm trong node_modules, biến NXT_PLAYWRIGHT (thư mục chứa node_modules/playwright-core),
// cài bằng `pnpm add -Dw playwright-core`. Trình duyệt là Chrome hoặc Edge đã cài.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffImages } from './screens/diff';
import { game, SEED_RANDOM, SETUP, shotList, type Page, type Shot } from './screens/shots';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'media/screens');
const TMP = join(ROOT, 'node_modules/.cache/nxt-screens');
const PORT = 5292;
const SIZES = [{ w: 390, h: 844 }, { w: 360, h: 740 }];
const FROZEN = '2026-11-04T10:00:00+07:00';

function args(): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2);
    out[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
  }
  return out;
}
const opt = args();
const UPDATE = !!opt.update;
const THRESHOLD = opt.threshold && opt.threshold !== true ? Number(opt.threshold) : 0.5;
const ONLY = typeof opt.only === 'string' ? new Set(opt.only.split(',').map(s => s.trim())) : null;
const sizes = typeof opt.size === 'string' ? SIZES.filter(s => `${s.w}x${s.h}` === opt.size) : SIZES;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function loadPlaywright(): Any {
  const dirs = [ROOT, process.env.NXT_PLAYWRIGHT].filter(Boolean) as string[];
  for (const d of dirs) {
    try { return createRequire(join(d, 'noop.js'))('playwright-core'); } catch { /* thử chỗ tiếp theo */ }
  }
  throw new Error('Không tìm thấy playwright-core. Cài vào thư mục tạm: npm i playwright-core (xem đầu file).');
}

function browserPath(): string {
  const list = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
  ];
  const p = list.find(existsSync);
  if (!p) throw new Error('Không thấy Chrome hay Edge đã cài.');
  return p;
}

async function alive(url: string): Promise<boolean> {
  try { return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; }
}

/** Mở vite riêng ở cổng PORT, chờ trả 200. */
async function startVite(): Promise<{ base: string; proc: ChildProcess }> {
  const base = `http://localhost:${PORT}`;
  if (await alive(base)) throw new Error(`Cổng ${PORT} đang có server khác. Tắt nó hoặc chạy với --base ${base}.`);
  const cwd = join(ROOT, 'apps/game');
  const bin = join(cwd, 'node_modules/vite/bin/vite.js');
  const proc = spawn(process.execPath, [bin, '--port', String(PORT), '--strictPort'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout?.on('data', d => { log += String(d); });
  proc.stderr?.on('data', d => { log += String(d); });
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    if (proc.exitCode !== null) throw new Error(`vite thoát sớm:\n${log}`);
    if (await alive(base)) return { base, proc };
    await new Promise(r => setTimeout(r, 400));
  }
  proc.kill();
  throw new Error(`vite không lên sau 60 giây:\n${log}`);
}

interface Row { size: string; name: string; status: string; pct?: number; errors: string[]; tight?: string[] }

/** Nút bộ GameButtons có chữ phải xuống dòng hoặc co dưới 80% cỡ gốc: nên viết chữ ngắn lại hoặc nới
 *  khung. Chữ chạm hai đầu tấm hay lệch tâm cũng báo. Chỉ báo, không làm hỏng lần chạy. */
const TIGHT = `[...document.querySelectorAll('.gb .gb-txt')].flatMap(t => {
  const b = t.closest('.gb'); const r = b.getBoundingClientRect();
  if (!r.width || getComputedStyle(b).visibility === 'hidden') return [];
  const base = parseFloat(getComputedStyle(t.parentElement).fontSize), cur = parseFloat(getComputedStyle(t).fontSize);
  const why = [];
  if (t.classList.contains('is-wrap')) why.push('xuống dòng');
  else if (cur < base * 0.8) why.push('co ' + Math.round(cur / base * 100) + '%');
  const inn = b.querySelector('.gb-in').getBoundingClientRect();
  const off = Math.abs((inn.left + inn.right) / 2 - (r.left + r.right) / 2);
  if (off > 3) why.push('lệch tâm ' + Math.round(off) + 'px');
  return why.length ? [JSON.stringify(t.textContent) + ' (' + why.join(', ') + ')'] : [];
})`;

/** Chờ màn ổn định: font, ảnh, hai khung hình, dải lực chiến tắt, popup mở khóa đóng bằng Để sau. */
async function settle(page: Any): Promise<void> {
  await page.evaluate(`(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 5000); })));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  })()`);
  for (let i = 0; i < 12; i++) {
    const later = page.getByTestId('unlock-later');
    if (!(await later.isVisible().catch(() => false))) break;
    await later.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(700);
  }
  await page.waitForFunction(`!document.querySelector('[data-testid="power-toast"]')`, null, { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(900);
}

async function runSize(browser: Any, base: string, size: { w: number; h: number }, shots: Shot[], rows: Row[]): Promise<void> {
  const tag = `${size.w}x${size.h}`;
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'vi-VN' });
  // Cắt websocket HMR của Vite: session khác sửa file thì trang không tải lại giữa lúc chụp.
  await ctx.routeWebSocket(/.*/, () => {});
  await ctx.addInitScript(SEED_RANDOM);
  let bucket: string[] = [];
  // frozen: Date đứng yên ở FROZEN. Không frozen: đồng hồ giả bắt đầu từ FROZEN rồi trôi như thật, để save dựng ở trang
  // đóng băng không nằm ở tương lai so với trang trận (lệch giờ làm trận đứng ở time 0).
  const open = async (frozen: boolean): Promise<Any> => {
    const p = await ctx.newPage();
    if (!opt['live-time']) await (frozen ? p.clock.setFixedTime(new Date(FROZEN)) : p.clock.install({ time: new Date(FROZEN) }));
    p.on('pageerror', (e: Error) => bucket.push(`pageerror: ${e.message}`));
    p.on('console', (m: Any) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) bucket.push(m.text()); });
    p.on('response', (r: Any) => { if (r.status() >= 400) bucket.push(`${r.status()} ${r.url()}`); });
    await p.goto(`${base}/?skip=title`);
    await p.waitForFunction('!!window.__game', null, { timeout: 90_000 }).catch(() => {
      // Thường là session khác đang sửa dở làm lỗi biên dịch: in lỗi trang để biết chờ ai.
      throw new Error(`Trang không có window.__game sau 90 giây. Lỗi trang:\n  ${[...new Set(bucket)].slice(0, 8).join('\n  ') || '(không có)'}`);
    });
    return p;
  };

  const first = await open(!opt['live-time']);
  const setup = await game(first as Page, SETUP) as { bad: string[]; team: string[]; heroes: number };
  console.log(`[${tag}] save: đội ${setup.team.join(', ')}; ${setup.heroes} tướng${setup.bad.length ? `; lệnh bị từ chối: ${setup.bad.join('; ')}` : ''}`);
  await first.waitForTimeout(500);
  await first.reload();
  await first.waitForFunction('!!window.__game', null, { timeout: 90_000 });
  await settle(first);
  if (bucket.length) rows.push({ size: tag, name: '(dựng save)', status: 'lỗi console', errors: bucket });
  bucket = [];

  // Trang so ảnh làm trang game thành tab nền (không vẽ khung, rAF dừng): kéo trang game lên trước mỗi màn.
  // Màn live chạy trên trang thứ hai giờ thật, cùng localStorage nên cùng save; mở sau khi xong các màn tĩnh.
  const cmp = UPDATE ? null : await ctx.newPage();
  let livePage: Any = opt['live-time'] ? first : null;
  for (const s of [...shots.filter(x => !x.live), ...shots.filter(x => x.live)]) {
    if (s.live && !livePage) { await first.close(); livePage = await open(false); }
    const page = s.live ? livePage : first;
    const file = join(OUT, tag, `${s.name}.jpg`);
    const row: Row = { size: tag, name: s.name, status: '', errors: [] };
    try {
      await page.bringToFront();
      await s.run(page as Page);
      await settle(page);
      row.tight = await page.evaluate(TIGHT).catch(() => []) as string[];
      const buf: Buffer = await page.screenshot({ type: 'jpeg', quality: 80, animations: 'disabled', caret: 'hide' });
      if (UPDATE) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, buf);
        row.status = 'đã ghi';
      } else {
        const cur = join(TMP, 'current', tag, `${s.name}.jpg`);
        mkdirSync(dirname(cur), { recursive: true });
        writeFileSync(cur, buf);
        if (!existsSync(file)) row.status = 'chưa có bản chuẩn';
        else {
          const d = await diffImages(cmp as Page, readFileSync(file), file, buf, cur);
          row.pct = d.pct;
          if (d.png) {
            const out = join(TMP, 'diff', tag, `${s.name}.png`);
            mkdirSync(dirname(out), { recursive: true });
            writeFileSync(out, Buffer.from(d.png, 'base64'));
          }
          const tol = Math.max(s.tolerance ?? 0, THRESHOLD);
          row.status = !d.png && d.pct === 100 ? `khác cỡ ${d.size}` : d.pct > tol ? 'KHÁC' : d.pct > THRESHOLD ? `đạt (màn động, ngưỡng ${tol}%)` : 'đạt';
        }
      }
    } catch (e) {
      row.status = `HỎNG: ${(e as Error).message.split('\n')[0]}`;
      const fail = join(TMP, 'fail', tag, `${s.name}.jpg`);
      mkdirSync(dirname(fail), { recursive: true });
      await page.screenshot({ path: fail, type: 'jpeg', quality: 80, timeout: 10_000 }).catch(() => {});
    }
    row.errors = bucket;
    bucket = [];
    rows.push(row);
    console.log(`[${tag}] ${s.name.padEnd(16)} ${row.status}${row.pct !== undefined ? ` ${row.pct.toFixed(2)}%` : ''}${row.errors.length ? ` (${row.errors.length} lỗi console)` : ''}${row.tight?.length ? ` (${row.tight.length} nút chật)` : ''}`);
  }
  await ctx.close();
}

async function main(): Promise<void> {
  const shots = shotList(join(ROOT, 'apps/game/src/app/store.ts')).filter(s => !ONLY || ONLY.has(s.name));
  if (!shots.length) throw new Error('Không có màn nào khớp --only');
  if (!sizes.length) throw new Error(`--size phải là một trong ${SIZES.map(s => `${s.w}x${s.h}`).join(', ')}`);
  const pw = loadPlaywright();
  let vite: { base: string; proc: ChildProcess } | null = null;
  const stop = () => { vite?.proc.kill(); };
  process.on('SIGINT', () => { stop(); process.exit(130); });
  try {
    const base = typeof opt.base === 'string' ? opt.base.replace(/\/$/, '') : (vite = await startVite()).base;
    console.log(`Server ${base}, ${shots.length} màn x ${sizes.length} cỡ, ${UPDATE ? 'ghi bộ chuẩn' : 'so với bộ chuẩn'}`);
    const browser = await pw.chromium.launch({
      executablePath: browserPath(),
      headless: !opt.headed,
      args: ['--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']
    });
    const rows: Row[] = [];
    try {
      for (const size of sizes) await runSize(browser, base, size, shots, rows);
    } finally {
      await browser.close();
    }

    const tight = rows.filter(r => r.tight?.length);
    if (tight.length) {
      console.log('\nNút chật (viết chữ ngắn lại hoặc nới khung):');
      for (const r of tight) console.log(`  [${r.size}] ${r.name}: ${[...new Set(r.tight)].join('; ')}`);
    } else console.log('\nKhông nút nào chật.');
    const noisy = rows.filter(r => r.errors.length);
    if (noisy.length) {
      console.log('\nLỗi console theo màn:');
      for (const r of noisy) {
        console.log(`  [${r.size}] ${r.name}`);
        for (const e of [...new Set(r.errors)].slice(0, 6)) console.log(`    ${e.slice(0, 300)}`);
      }
    } else console.log('\nKhông màn nào có lỗi console.');
    const bad = rows.filter(r => r.status === 'KHÁC' || r.status.startsWith('HỎNG') || r.status.startsWith('khác cỡ'));
    if (!UPDATE) {
      console.log(bad.length
        ? `\n${bad.length} màn khác quá ${THRESHOLD}% hoặc hỏng. Ảnh diff ở ${TMP}/diff; đúng ý thì chạy lại với --update.`
        : '\nMọi màn đạt.');
    } else console.log(`\nĐã ghi bộ chuẩn vào ${OUT}`);
    if (bad.length) process.exitCode = 1;
  } finally {
    stop();
  }
}

main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
