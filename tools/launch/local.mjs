// Một bấm chạy cục bộ trọn bộ. chay-local.bat ở gốc repo gọi file này.
//   node tools/launch/local.mjs [--game-port 5190] [--api-port 8787] [--admin] [--admin-port 5300] [--no-open] [--state <thư mục>]
// Việc làm: cài phụ thuộc nếu thiếu, tạo apps/api/.dev.vars nếu thiếu (AUTH_SECRET, ADMIN_DEV_TOKEN ngẫu nhiên), áp migration D1
// cục bộ, đẩy nội dung game vào KV cục bộ, chạy wrangler dev (API) và vite (game, admin nếu có --admin), đợi lên rồi mở trình
// duyệt. Cổng bị chiếm thì lấy cổng trống kế tiếp; API nhận origin của game qua wrangler dev --var ALLOWED_ORIGINS, game trỏ API
// bằng VITE_API_URL. Ctrl+C tắt hết tiến trình con. Chi tiết
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  ADMIN_DIR, API_DIR, GAME_DIR, IS_WIN, NODE, ROOT, bold, cyan, ensureDeps, fail, findPort, gray, green, killTree, openBrowser,
  parseArgs, pnpm, printFailure, quote, run, step, waitHttp, wrangler, wranglerBin, yellow
} from './lib.mjs';

const HELP = `Chạy cục bộ NANO Loạn Giới (game, API, admin tùy chọn).

  node tools/launch/local.mjs [tham số]     (hoặc bấm đúp chay-local.bat)

  --game-port <n>   cổng game, mặc định 5190 (bận thì lấy cổng kế tiếp)
  --api-port <n>    cổng API wrangler dev, mặc định 8787
  --admin           chạy thêm trang admin
  --admin-port <n>  cổng admin, mặc định 5300
  --no-open         không mở trình duyệt
  --state <dir>     thư mục dữ liệu cục bộ của wrangler (D1, KV, R2, Durable Object), mặc định apps/api/.wrangler/state
  --skip-setup      bỏ qua migration và đẩy nội dung (khởi động nhanh hơn khi đã chạy trước đó)
`;

const args = parseArgs(process.argv.slice(2), {
  gamePort: { type: 'int', default: 5190 },
  apiPort: { type: 'int', default: 8787 },
  admin: { type: 'bool', default: false },
  adminPort: { type: 'int', default: 5300 },
  noOpen: { type: 'bool', default: false },
  state: { type: 'string', default: '' },
  skipSetup: { type: 'bool', default: false }
});

const children = [];
let stopping = false;

function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  console.log(yellow('\nĐang tắt các tiến trình con...'));
  for (const c of children) killTree(c.proc);
  console.log(green('Đã tắt hết.'));
  process.exit(code);
}

/** Chạy một tiến trình nền, mỗi dòng ra có tiền tố tên. Thoát bất ngờ thì tắt hết. */
function launch(name, color, cmd, cmdArgs, opts) {
  const line = [cmd, ...cmdArgs.map(quote)].join(' ');
  console.log(gray(`[${name}] > ${line}`));
  const proc = spawn(line, {
    shell: true,
    cwd: opts.cwd,
    env: { ...process.env, FORCE_COLOR: '1', ...(opts.env ?? {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !IS_WIN
  });
  const tag = color(`[${name}]`);
  const pipe = stream => {
    let buf = '';
    stream.setEncoding('utf8');
    stream.on('data', d => {
      buf += d;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const l of lines) if (l.trim()) console.log(`${tag} ${l}`);
    });
  };
  pipe(proc.stdout);
  pipe(proc.stderr);
  const entry = { name, proc, alive: true };
  proc.on('exit', code => {
    entry.alive = false;
    if (stopping) return;
    console.error(`${tag} ${yellow(`đã dừng (mã ${code}). Tắt các tiến trình còn lại.`)}`);
    stopAll(code || 1);
  });
  children.push(entry);
  return entry;
}

/** .dev.vars của API: thiếu thì tạo từ .dev.vars.example với khóa ngẫu nhiên. Có rồi thì giữ nguyên. */
function ensureDevVars() {
  const path = join(API_DIR, '.dev.vars');
  if (existsSync(path)) {
    const text = readFileSync(path, 'utf8');
    console.log(green('apps/api/.dev.vars đã có, giữ nguyên.'));
    if (!/^\s*ADMIN_DEV_TOKEN\s*=/m.test(text) && args.admin) {
      console.log(yellow('  .dev.vars chưa có ADMIN_DEV_TOKEN: trang admin cục bộ sẽ không đăng nhập được. Thêm một dòng ADMIN_DEV_TOKEN=<chuỗi bất kỳ>.'));
    }
    return;
  }
  const examplePath = join(API_DIR, '.dev.vars.example');
  const example = existsSync(examplePath) ? readFileSync(examplePath, 'utf8').replace(/^\uFEFF/, '') : 'AUTH_SECRET=\n';
  const secret = randomBytes(32).toString('hex');
  let text = /^AUTH_SECRET=.*$/m.test(example) ? example.replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET=${secret}`) : `${example.trimEnd()}\nAUTH_SECRET=${secret}\n`;
  if (!/^ADMIN_DEV_TOKEN=/m.test(text)) text = `${text.trimEnd()}\nADMIN_DEV_TOKEN=${randomBytes(12).toString('hex')}\n`;
  writeFileSync(path, text);
  console.log(green('Đã tạo apps/api/.dev.vars (AUTH_SECRET, ADMIN_DEV_TOKEN ngẫu nhiên, không commit).'));
}

function persistArgs(statePath) {
  return statePath ? ['--persist-to', statePath] : [];
}

async function main() {
  if (args.help) {
    console.log(HELP);
    return;
  }
  const statePath = args.state ? resolve(ROOT, args.state) : '';
  const TOTAL = 6;

  step(1, TOTAL, 'Kiểm tra phụ thuộc');
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor < 20) fail(`Node ${process.versions.node} quá cũ.`, 'Cài Node 22 trở lên từ https://nodejs.org rồi chạy lại.');
  ensureDeps();
  wranglerBin();

  step(2, TOTAL, 'Biến môi trường của API');
  ensureDevVars();

  step(3, TOTAL, 'Chọn cổng');
  const taken = new Set();
  const gamePort = await findPort(args.gamePort, taken);
  taken.add(gamePort);
  const apiPort = await findPort(args.apiPort, taken);
  taken.add(apiPort);
  const inspectorPort = await findPort(9229, taken);
  taken.add(inspectorPort);
  const adminPort = args.admin ? await findPort(args.adminPort, taken) : 0;
  const note = (want, got) => (want === got ? '' : yellow(` (cổng ${want} đang bận, đổi sang ${got})`));
  console.log(`game  ${gamePort}${note(args.gamePort, gamePort)}`);
  console.log(`api   ${apiPort}${note(args.apiPort, apiPort)}`);
  if (args.admin) console.log(`admin ${adminPort}${note(args.adminPort, adminPort)}`);

  if (args.skipSetup) {
    step(4, TOTAL, 'Bỏ qua migration (--skip-setup)');
    step(5, TOTAL, 'Bỏ qua đẩy nội dung (--skip-setup)');
  } else {
    step(4, TOTAL, 'Áp migration D1 cục bộ');
    const mig = wrangler(['d1', 'migrations', 'apply', 'nxt-dev', '--local', ...persistArgs(statePath)], { env: { CI: '1' }, stdin: 'ignore' });
    if (mig.status !== 0) {
      fail('Áp migration D1 cục bộ lỗi.', 'Xem lỗi phía trên. Dữ liệu cục bộ hỏng thì xóa thư mục apps/api/.wrangler/state (mất dữ liệu thử) rồi chạy lại.');
    }

    step(5, TOTAL, 'Đẩy nội dung game vào KV cục bộ');
    const pub = run(pnpm(), ['exec', 'tsx', 'scripts/publish-content.ts', '--local', ...persistArgs(statePath)], { cwd: ROOT });
    if (pub.status !== 0) fail('Đẩy nội dung vào KV cục bộ lỗi.', 'Chạy tay để xem lỗi:\n  pnpm publish-content --local');
  }

  step(6, TOTAL, 'Chạy server');
  const gameOrigins = [`http://localhost:${gamePort}`, `http://127.0.0.1:${gamePort}`, 'https://localhost', 'capacitor://localhost'];
  const apiUrl = `http://localhost:${apiPort}`;
  const api = launch('api', cyan, NODE, [
    wranglerBin(), 'dev', '--port', String(apiPort), '--inspector-port', String(inspectorPort),
    '--var', `ALLOWED_ORIGINS:${gameOrigins.join(',')}`,
    '--var', `PUBLIC_API_URL:${apiUrl}`,
    ...(args.admin ? ['--var', `ADMIN_ORIGINS:http://localhost:${adminPort}`] : []),
    ...persistArgs(statePath)
  ], { cwd: API_DIR });
  const game = launch('game', green, pnpm(), ['exec', 'vite', '--host', '--port', String(gamePort), '--strictPort'], {
    cwd: GAME_DIR,
    env: { VITE_API_URL: apiUrl }
  });
  const admin = args.admin
    ? launch('admin', yellow, pnpm(), ['exec', 'vite', '--port', String(adminPort), '--strictPort'], { cwd: ADMIN_DIR, env: { ADMIN_API_PROXY: apiUrl, VITE_GAME_URL: `http://localhost:${gamePort}` } })
    : null;

  const ok = await waitHttp(`${apiUrl}/v1/health`, 120_000, () => api.alive);
  if (!ok) {
    stopAll(1);
    return;
  }
  const gameUrl = `http://localhost:${gamePort}/`;
  const gameOk = await waitHttp(gameUrl, 120_000, () => game.alive);
  if (!gameOk) {
    stopAll(1);
    return;
  }
  if (admin) await waitHttp(`http://localhost:${adminPort}/`, 60_000, () => admin.alive);

  console.log(`\n${bold(green('Đã chạy xong.'))}`);
  console.log(`  Game:  ${bold(gameUrl)}`);
  console.log(`  API:   ${bold(`${apiUrl}/v1/health`)}`);
  if (admin) console.log(`  Admin: ${bold(`http://localhost:${adminPort}/`)} (đăng nhập bằng ADMIN_DEV_TOKEN trong apps/api/.dev.vars)`);
  console.log(gray('  Bấm Ctrl+C để tắt hết.\n'));
  if (!args.noOpen) openBrowser(gameUrl);
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
process.on('SIGHUP', () => stopAll(0));
process.on('exit', () => {
  for (const c of children) killTree(c.proc);
});

main().catch(e => {
  printFailure(e);
  stopAll(1);
});
