// Hàm dùng chung cho local.mjs và deploy.mjs. Chỉ dùng thư viện có sẵn của Node 20 trở lên.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { get as httpsGet } from 'node:https';
import { createConnection, createServer } from 'node:net';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..');
export const API_DIR = join(ROOT, 'apps', 'api');
export const GAME_DIR = join(ROOT, 'apps', 'game');
export const ADMIN_DIR = join(ROOT, 'apps', 'admin');
export const IS_WIN = process.platform === 'win32';

/** Thư mục file tạm: ổ E của máy dev chính nếu có, máy khác dùng node_modules/.cache của repo (đã ignore). */
export function tmpDir(name) {
  const base = join(ROOT, 'node_modules', '.cache', 'nxt-launch');
  return join(base, name);
}

const C = process.stdout.isTTY && !process.env['NO_COLOR'];
const paint = (code, s) => (C ? `\x1b[${code}m${s}\x1b[0m` : s);
export const bold = s => paint('1', s);
export const green = s => paint('32', s);
export const yellow = s => paint('33', s);
export const red = s => paint('31', s);
export const cyan = s => paint('36', s);
export const gray = s => paint('90', s);

export function step(n, total, text) {
  console.log(`\n${bold(cyan(`[${n}/${total}]`))} ${bold(text)}`);
}

/** Lỗi có kèm cách sửa; main bắt và in gọn rồi thoát mã 1. */
export class StepError extends Error {
  constructor(message, fix) {
    super(message);
    this.fix = fix;
  }
}

export function fail(message, fix) {
  throw new StepError(message, fix);
}

export function printFailure(e) {
  console.error(`\n${red(bold('LỖI:'))} ${e instanceof Error ? e.message : String(e)}`);
  if (e instanceof StepError && e.fix) {
    console.error(yellow('Cách sửa:'));
    for (const line of String(e.fix).split('\n')) console.error(`  ${line}`);
  } else if (e instanceof Error && e.stack && !(e instanceof StepError)) {
    console.error(gray(e.stack));
  }
}

/** Bọc đối số có khoảng trắng hay ký tự đặc biệt của shell để chạy qua shell (cmd trên Windows, sh nơi khác). */
export function quote(a) {
  const s = String(a);
  if (s === '') return '""';
  if (!/[\s"&|<>^()%!;']/.test(s)) return s;
  return IS_WIN ? `"${s.replace(/"/g, '""')}"` : `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Node đang chạy script này, đã bọc nháy (đường dẫn thường có khoảng trắng: C:\Program Files\nodejs). */
export const NODE = quote(process.execPath);

let pnpmCmd = null;
/** Lệnh gọi pnpm: pnpm có sẵn, không thì qua corepack (đi kèm Node). */
export function pnpm() {
  if (pnpmCmd) return pnpmCmd;
  for (const cand of ['pnpm', 'corepack pnpm']) {
    const r = spawnSync(`${cand} --version`, { shell: true, encoding: 'utf8', cwd: ROOT });
    if (r.status === 0) return (pnpmCmd = cand);
  }
  fail('Không tìm thấy pnpm.', 'Cài Node 22 trở lên (https://nodejs.org), rồi chạy một lần:\n  corepack enable\nhoặc\n  npm install -g pnpm');
}

/** Chạy lệnh, in thẳng ra màn hình. Trả mã thoát. */
export function run(cmd, args = [], opts = {}) {
  const line = [cmd, ...args.map(quote)].join(' ');
  if (!opts.quiet) console.log(gray(`> ${line}`));
  const r = spawnSync(line, {
    shell: true,
    stdio: opts.capture ? ['inherit', 'pipe', 'pipe'] : opts.stdin === 'ignore' ? ['ignore', 'inherit', 'inherit'] : 'inherit',
    cwd: opts.cwd ?? ROOT,
    env: { ...process.env, ...(opts.env ?? {}) },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** Như run nhưng lỗi thì ném StepError với cách sửa. */
export function must(cmd, args, opts, fix) {
  const r = run(cmd, args, opts);
  if (r.status !== 0) {
    if (opts?.capture) {
      if (r.stdout.trim()) console.error(r.stdout.trim());
      if (r.stderr.trim()) console.error(r.stderr.trim());
    }
    fail(`Lệnh lỗi (mã ${r.status}): ${[cmd, ...args].join(' ')}`, fix);
  }
  return r;
}

const requireFromApi = createRequire(join(API_DIR, 'package.json'));
/** Đường dẫn bin của wrangler trong apps/api (gọi bằng node, không qua pnpm, chạy được ở thư mục bất kỳ). */
export function wranglerBin() {
  try {
    const pkg = requireFromApi.resolve('wrangler/package.json');
    return join(pkg, '..', 'bin', 'wrangler.js');
  } catch {
    fail('Chưa cài wrangler trong apps/api.', 'Chạy ở thư mục gốc repo:\n  pnpm install');
  }
}

/** Chạy wrangler (cwd mặc định apps/api). */
export function wrangler(args, opts = {}) {
  return run(NODE, [wranglerBin(), ...args], { cwd: API_DIR, ...opts });
}

/** Đã cài phụ thuộc đủ để chạy chưa. */
export function depsInstalled() {
  return existsSync(join(ROOT, 'node_modules', '.modules.yaml'))
    && existsSync(join(API_DIR, 'node_modules', 'wrangler'))
    && existsSync(join(GAME_DIR, 'node_modules', 'vite'))
    && existsSync(join(ADMIN_DIR, 'node_modules', 'vite'))
    && existsSync(join(ROOT, 'node_modules', 'tsx'));
}

export function ensureDeps() {
  if (depsInstalled()) {
    console.log(green('Phụ thuộc đã cài.'));
    return;
  }
  console.log('Chưa cài phụ thuộc, chạy pnpm install (lần đầu mất vài phút).');
  must(pnpm(), ['install'], { cwd: ROOT }, 'Kiểm tra mạng rồi chạy lại. Lỗi lockfile thì chạy tay:\n  pnpm install');
}

/** Cổng có trống không: thử nghe trên mọi địa chỉ và thử kết nối localhost (IPv4, IPv6). */
export async function portFree(port) {
  const canListen = host => new Promise(res => {
    const s = createServer();
    // Máy tắt IPv6 thì '::' không nghe được: không tính là cổng bận.
    s.once('error', err => res(['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes(err?.code)));
    s.listen({ port, host, exclusive: true }, () => s.close(() => res(true)));
  });
  const answers = host => new Promise(res => {
    const c = createConnection({ port, host });
    const done = v => { c.destroy(); res(v); };
    c.setTimeout(400, () => done(false));
    c.once('connect', () => done(true));
    c.once('error', () => done(false));
  });
  if (await answers('127.0.0.1') || await answers('::1')) return false;
  return (await canListen('0.0.0.0')) && (await canListen('127.0.0.1')) && (await canListen('::'));
}

/** Cổng trống đầu tiên từ start trở lên, bỏ các cổng trong taken. */
export async function findPort(start, taken = new Set(), span = 100) {
  for (let p = start; p < start + span; p++) {
    if (taken.has(p)) continue;
    if (await portFree(p)) return p;
  }
  fail(`Không tìm được cổng trống từ ${start} tới ${start + span - 1}.`, 'Tắt bớt chương trình đang dùng cổng hoặc chọn cổng khác bằng tham số --game-port, --api-port.');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Hỏi bản ghi A qua DNS over HTTPS của Cloudflare. */
async function dohLookup(host) {
  const r = await fetch(`https://1.1.1.1/dns-query?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' } });
  const j = await r.json();
  return j.Answer?.find(a => a.type === 1)?.data ?? null;
}

/** GET https qua một IP cho trước, giữ tên miền cho SNI và Host. */
function httpsGetVia(url, ip, timeoutMs) {
  return new Promise((resolveP, reject) => {
    const req = httpsGet(url, {
      timeout: timeoutMs,
      lookup: (_h, o, cb) => (o && o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4))
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', d => { body += d; });
      res.on('end', () => resolveP({ status: res.statusCode ?? 0, text: body }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

let dohNoted = false;
/**
 * GET một URL, trả { status, text, viaDoh }. DNS của máy (router, nhà mạng) có thể còn nhớ "không có tên miền" vài chục phút
 * sau khi tên miền vừa tạo: khi đó hỏi IP qua 1.1.1.1 rồi gọi thẳng IP.
 */
export async function httpGet(url, timeoutMs = 8000) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(url, { signal: ctl.signal, redirect: 'manual' });
    clearTimeout(t);
    return { status: r.status, text: await r.text(), viaDoh: false };
  } catch (e) {
    const code = e?.cause?.code;
    const u = new URL(url);
    if (u.protocol !== 'https:' || (code !== 'ENOTFOUND' && code !== 'EAI_AGAIN')) throw e;
    const ip = await dohLookup(u.hostname);
    if (!ip) throw e;
    if (!dohNoted) {
      dohNoted = true;
      console.log(yellow(`  DNS của máy chưa thấy ${u.hostname} (còn nhớ kết quả cũ), kiểm qua 1.1.1.1 (${ip}). Trình duyệt máy này có thể chưa mở được ngay: chạy ipconfig /flushdns hoặc đợi 30 phút, hoặc đổi DNS sang 1.1.1.1.`));
    }
    return { ...(await httpsGetVia(url, ip, timeoutMs)), viaDoh: true };
  }
}

/** Đợi URL trả mã 2xx hoặc 3xx, hết giờ thì trả false. */
export async function waitHttp(url, timeoutMs, isAlive = () => true) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (!isAlive()) return false;
    try {
      const r = await httpGet(url, 5000);
      if (r.status < 400) return true;
    } catch { /* chưa lên */ }
    await sleep(1000);
  }
  return false;
}

export function openBrowser(url) {
  const cmd = IS_WIN ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  spawn(cmd, { shell: true, stdio: 'ignore', detached: true }).unref();
}

/** Tắt cả cây tiến trình (Windows cần taskkill /T vì tiến trình con chạy qua cmd). */
export function killTree(child) {
  if (!child || child.exitCode !== null || child.pid === undefined) return;
  if (IS_WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* đã tắt */ } }
  }
}

/** Đọc tham số dạng --ten gia-tri, --ten=gia-tri, --co. */
export function parseArgs(argv, spec) {
  const out = {};
  for (const [k, v] of Object.entries(spec)) out[k] = v.default;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { out.help = true; continue; }
    if (!a.startsWith('--')) fail(`Tham số lạ: ${a}`, 'Chạy kèm --help để xem tham số.');
    let [name, val] = a.slice(2).split(/=(.*)/s, 2);
    const key = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const def = spec[key];
    if (!def) fail(`Tham số lạ: ${a}`, 'Chạy kèm --help để xem tham số.');
    if (def.type === 'bool') { out[key] = val === undefined ? true : val !== 'false' && val !== '0'; continue; }
    if (val === undefined) val = argv[++i];
    if (val === undefined) fail(`Thiếu giá trị cho ${a}`, 'Chạy kèm --help để xem tham số.');
    out[key] = def.type === 'int' ? Number.parseInt(val, 10) : val;
    if (def.type === 'int' && !Number.isFinite(out[key])) fail(`${a} phải là số`, 'Chạy kèm --help để xem tham số.');
  }
  return out;
}
