// Một bấm deploy. deploy.bat ở gốc repo gọi file này.
//   node tools/launch/deploy.mjs              production: https://game.example.com (Worker nxt-api-prod phục vụ game và API)
//   node tools/launch/deploy.mjs --staging    staging: https://staging.example.com (Worker nxt-api-staging phục vụ game và API
//                                            ), admin nxt-admin-staging
// Thứ tự: phụ thuộc và cây làm việc sạch, đăng nhập wrangler, typecheck, test, build game (production), sao lưu D1 khi có migration
// mới rồi áp migration --remote, secret còn thiếu (AUTH_SECRET
// ngẫu nhiên, cặp VAPID), đẩy nội dung game lên KV, wrangler deploy, deploy admin (Pages), gọi /v1/health rồi mở trang.
// Bước nào lỗi thì dừng và in cách sửa. Không ghi secret vào repo: secret đi qua file tạm ngoài repo rồi xóa ngay. Chi tiết:
import { randomBytes, webcrypto } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  ADMIN_DIR, API_DIR, GAME_DIR, NODE, ROOT, bold, cyan, ensureDeps, fail, gray, green, httpGet, must, openBrowser, parseArgs, pnpm,
  printFailure, run, step, tmpDir, waitHttp, wrangler, wranglerBin, yellow
} from './lib.mjs';

const HELP = `Deploy NANO Loạn Giới lên Cloudflare.

  node tools/launch/deploy.mjs [tham số]     (hoặc bấm đúp deploy.bat)

  --staging          deploy staging thay vì production
  --skip-typecheck   bỏ bước pnpm -r typecheck
  --skip-tests       bỏ bước pnpm -r test
  --skip-backup      không sao lưu D1 trước khi áp migration mới
  --skip-build       dùng apps/game/dist có sẵn (phải là bản build cho đúng môi trường)
  --skip-admin       không deploy trang admin
  --no-open          không mở trình duyệt khi xong
  --allow-dirty      vẫn deploy khi cây làm việc còn file chưa commit (kể cả migration)
`;

const args = parseArgs(process.argv.slice(2), {
  staging: { type: 'bool', default: false },
  skipTypecheck: { type: 'bool', default: false },
  skipTests: { type: 'bool', default: false },
  skipBackup: { type: 'bool', default: false },
  skipBuild: { type: 'bool', default: false },
  skipAdmin: { type: 'bool', default: false },
  noOpen: { type: 'bool', default: false },
  allowDirty: { type: 'bool', default: false }
});

const TARGETS = {
  production: {
    env: 'production',
    worker: 'nxt-api-prod',
    d1: 'nxt-prod',
    url: 'https://game.example.com',
    serveGame: true,
    adminProject: 'nxt-admin',
    adminUrl: 'https://admin.example.com'
  },
  staging: {
    env: 'staging',
    worker: 'nxt-api-staging',
    d1: 'nxt-staging',
    url: 'https://staging.example.com',
    serveGame: true,
    adminProject: 'nxt-admin-staging',
    adminUrl: 'https://nxt-admin-staging.pages.dev'
  }
};

/** Giới hạn Workers Static Assets (gói Workers Paid): 100 000 file mỗi bản, mỗi file tối đa 25 MiB. Gói Free 20 000 file. */
const ASSET_MAX_FILES = 20_000;
const ASSET_MAX_BYTES = 25 * 1024 * 1024;

/** Cache cho Workers Static Assets: file có hash trong tên giữ một năm, service worker và trang luôn hỏi lại. */
const HEADERS_FILE = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/sw.js
  Cache-Control: no-cache
/workbox-*.js
  Cache-Control: public, max-age=31536000, immutable
/push-sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/
  Cache-Control: no-cache
`;

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push({ path: p, size: st.size });
  }
  return out;
}

const mb = n => `${(n / 1024 / 1024).toFixed(1)} MB`;

function checkDist(dist) {
  if (!existsSync(join(dist, 'index.html'))) fail(`Không thấy ${dist}/index.html.`, 'Build lại game: bỏ --skip-build.');
  const files = walk(dist).filter(f => !/[\\/](_headers|_redirects|\.assetsignore)$/.test(f.path));
  const total = files.reduce((s, f) => s + f.size, 0);
  const big = files.filter(f => f.size > ASSET_MAX_BYTES);
  const largest = files.reduce((a, f) => (f.size > a.size ? f : a), { path: '', size: 0 });
  console.log(`dist: ${files.length} file, tổng ${mb(total)}, lớn nhất ${relative(dist, largest.path)} ${mb(largest.size)}`);
  if (files.length > ASSET_MAX_FILES) {
    fail(`dist có ${files.length} file, quá giới hạn ${ASSET_MAX_FILES} file của Workers Static Assets.`, 'Đưa bớt tài nguyên lên R2 (KIEN_THUC.md chương 6) hoặc bỏ trang thử khỏi build.');
  }
  if (big.length) {
    fail(`Có file quá 25 MiB: ${big.map(f => relative(dist, f.path)).join(', ')}`, 'Nén nhỏ file đó hoặc đưa lên R2 (KIEN_THUC.md chương 6).');
  }
  if (!readFileSync(join(dist, 'index.html'), 'utf8').includes('<div id="root"')) {
    console.log(yellow('Cảnh báo: index.html không có <div id="root">, kiểm tra lại bản build.'));
  }
}

/** Ghi giá trị một biến trong khối [env.<env>.vars] của apps/api/wrangler.toml (giữ nguyên phần còn lại và kiểu xuống dòng). */
function setTomlVar(env, key, value) {
  const path = join(API_DIR, 'wrangler.toml');
  const text = readFileSync(path, 'utf8');
  const header = `[env.${env}.vars]`;
  const start = text.indexOf(header);
  if (start < 0) fail(`Không thấy ${header} trong apps/api/wrangler.toml.`, 'Thêm khối đó theo KIEN_THUC.md chương 6.');
  const nextRel = text.slice(start + header.length).search(/\r?\n\[/);
  const end = nextRel < 0 ? text.length : start + header.length + nextRel;
  const block = text.slice(start, end);
  const re = new RegExp(`^${key}\\s*=\\s*".*"`, 'm');
  if (!re.test(block)) fail(`Khối ${header} chưa có dòng ${key}.`, `Thêm dòng ${key} = "" vào khối đó rồi chạy lại.`);
  writeFileSync(path, text.slice(0, start) + block.replace(re, `${key} = "${value}"`) + text.slice(end));
}

function getTomlVar(env, key) {
  const text = readFileSync(join(API_DIR, 'wrangler.toml'), 'utf8');
  const start = text.indexOf(`[env.${env}.vars]`);
  if (start < 0) return '';
  const rest = text.slice(start);
  const nextRel = rest.slice(1).search(/\n\[/);
  const block = nextRel < 0 ? rest : rest.slice(0, nextRel + 1);
  return new RegExp(`^${key}\\s*=\\s*"(.*)"`, 'm').exec(block)?.[1] ?? '';
}

async function genVapid() {
  const { subtle } = webcrypto;
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  const jwk = await subtle.exportKey('jwk', kp.privateKey);
  const pub = Buffer.from(raw).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { publicKey: pub, privateKey: jwk.d };
}

/** Tên secret đang có của Worker. Worker chưa từng deploy thì trả rỗng. */
function listSecrets(target) {
  const r = wrangler(['secret', 'list', '--env', target.env, '--format', 'json'], { capture: true, quiet: true });
  if (r.status !== 0) {
    const msg = `${r.stdout}\n${r.stderr}`;
    if (/not.?found|does not exist|10007/i.test(msg)) return new Set();
    console.error(msg.trim());
    fail('Không đọc được danh sách secret.', 'Kiểm tra mạng và quyền đăng nhập wrangler (npx wrangler whoami trong apps/api).');
  }
  const start = r.stdout.indexOf('[');
  try {
    return new Set(JSON.parse(r.stdout.slice(start)).map(s => s.name));
  } catch {
    fail('Không hiểu kết quả wrangler secret list.', `Chạy tay trong apps/api:\n  npx wrangler secret list --env ${target.env}`);
  }
}

function ensureLogin() {
  const who = wrangler(['whoami'], { capture: true, quiet: true });
  const text = `${who.stdout}\n${who.stderr}`;
  if (who.status !== 0 || /not authenticated|You are not logged in/i.test(text)) {
    console.log(yellow('wrangler chưa đăng nhập, mở trình duyệt để đăng nhập Cloudflare.'));
    must(NODE, [wranglerBin(), 'login'], { cwd: API_DIR }, 'Đăng nhập thất bại. Chạy tay trong apps/api:\n  npx wrangler login');
    const again = wrangler(['whoami'], { capture: true, quiet: true });
    if (again.status !== 0 || /not authenticated/i.test(again.stdout + again.stderr)) {
      fail('Vẫn chưa đăng nhập được wrangler.', 'Chạy tay trong apps/api:\n  npx wrangler login\nhoặc đặt biến CLOUDFLARE_API_TOKEN.');
    }
    return again.stdout;
  }
  return who.stdout;
}

/** Commit đang deploy: SHA ngắn, thêm "-dirty" khi cây làm việc còn file chưa commit. Không có git thì trả 'unknown'. */
function buildSha(dirty) {
  const r = run('git', ['rev-parse', '--short=8', 'HEAD'], { capture: true, quiet: true });
  const sha = r.status === 0 ? r.stdout.trim() : '';
  return sha ? `${sha}${dirty ? '-dirty' : ''}` : 'unknown';
}

/** Số migration D1 chưa áp lên remote. Không đọc được thì trả -1 (coi như có, để vẫn sao lưu). */
function pendingMigrations(target) {
  const r = wrangler(['d1', 'migrations', 'list', target.d1, '--env', target.env, '--remote'], { capture: true, quiet: true, env: { CI: '1' } });
  if (r.status !== 0) return -1;
  if (/No migrations to apply/i.test(r.stdout)) return 0;
  return (r.stdout.match(/\b\d{4}_[\w-]+\.sql\b/g) ?? []).length || -1;
}

/** Xuất D1 ra file SQL ngoài repo trước khi áp migration mới (migration đã áp thì không tự lùi được). Trả đường dẫn file. */
function backupD1(target) {
  const dir = existsSync('E:\\') ? 'E:\\backup\\nxt' : tmpDir('d1-backup');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const out = join(dir, `${target.d1}-${stamp}.sql`);
  must(NODE, [wranglerBin(), 'd1', 'export', target.d1, '--env', target.env, '--remote', '--output', out],
    { cwd: API_DIR, env: { CI: '1' }, stdin: 'ignore' },
    `Sao lưu D1 lỗi nên chưa áp migration. Chạy tay để xem lỗi:\n  npx wrangler d1 export ${target.d1} --env ${target.env} --remote --output ${out}\nChắc chắn không cần sao lưu thì thêm --skip-backup.`);
  return out;
}

/** Tên các hàng đợi chết (dead_letter_queue) khai trong khối [env.<env>] của wrangler.toml. */
function deadLetterQueues(env) {
  const text = readFileSync(join(API_DIR, 'wrangler.toml'), 'utf8');
  const names = new Set();
  const re = /^dead_letter_queue\s*=\s*"([^"]+)"/gm;
  const suffix = env === 'production' ? 'prod' : env;
  for (let m; (m = re.exec(text));) if (m[1].includes(`-${suffix}-`)) names.add(m[1]);
  return [...names];
}

/** Tạo hàng đợi chết còn thiếu: wrangler deploy lỗi khi consumer trỏ tới hàng đợi chưa có. Đã có thì bỏ qua. */
function ensureQueues(target) {
  for (const name of deadLetterQueues(target.env)) {
    const r = wrangler(['queues', 'create', name], { capture: true, quiet: true, env: { CI: '1' } });
    const msg = `${r.stdout}\n${r.stderr}`;
    if (r.status === 0) console.log(green(`Đã tạo hàng đợi ${name}.`));
    else if (/already (exists|taken)|11009/i.test(msg)) console.log(green(`Hàng đợi ${name} đã có.`));
    else {
      console.error(msg.trim());
      fail(`Không tạo được hàng đợi ${name}.`, `Chạy tay trong apps/api:\n  npx wrangler queues create ${name}`);
    }
  }
}

async function main() {
  if (args.help) {
    console.log(HELP);
    return;
  }
  const target = args.staging ? TARGETS.staging : TARGETS.production;
  const TOTAL = 11;
  console.log(bold(`Deploy ${target.env.toUpperCase()}: ${target.url}`));

  step(1, TOTAL, 'Kiểm tra phụ thuộc');
  ensureDeps();

  // Cây làm việc phải sạch: file chưa commit (của session khác đang sửa dở) sẽ bị build và đưa lên, và bản đang chạy không còn
  // ứng với commit nào để rollback. Migration D1 đã áp lên remote thì không chạy lại khi file đổi nên càng phải commit trước.
  const dirty = run('git', ['status', '--porcelain'], { capture: true, quiet: true });
  const isDirty = dirty.status === 0 && !!dirty.stdout.trim();
  if (isDirty && !args.allowDirty) {
    console.log(dirty.stdout.trimEnd().split('\n').slice(0, 30).join('\n'));
    fail('Cây làm việc còn file chưa commit (danh sách trên, tối đa 30 dòng). Deploy sẽ đưa cả phần đang sửa dở lên máy chủ.',
      'Commit hoặc cất (git stash) rồi deploy, tốt nhất là deploy từ một worktree sạch. Chắc chắn thì thêm --allow-dirty.');
  }
  const sha = buildSha(isDirty);
  console.log(`Commit: ${bold(sha)}`);

  step(2, TOTAL, 'Đăng nhập Cloudflare (wrangler)');
  const who = ensureLogin();
  const email = /associated with the email (\S+)/.exec(who)?.[1];
  console.log(green(`Đã đăng nhập${email ? ` (${email.replace(/\.$/, '')})` : ''}.`));

  step(3, TOTAL, 'Typecheck toàn repo');
  if (args.skipTypecheck) console.log(yellow('Bỏ qua (--skip-typecheck).'));
  else must(pnpm(), ['-r', 'typecheck'], { cwd: ROOT }, 'Sửa lỗi kiểu phía trên rồi chạy lại. Gấp thì thêm --skip-typecheck (không khuyên).');

  step(4, TOTAL, 'Test toàn repo');
  if (args.skipTests) console.log(yellow('Bỏ qua (--skip-tests).'));
  else must(pnpm(), ['-r', '--workspace-concurrency=1', '--if-present', 'test'], { cwd: ROOT },
    'Sửa test hỏng phía trên rồi chạy lại. Test chỉ quá giờ vì máy đang bận thì chạy lại là qua. Gấp thì thêm --skip-tests (không khuyên).');

  step(5, TOTAL, 'Build game');
  const dist = join(GAME_DIR, 'dist');
  if (!target.serveGame) console.log(gray('Staging không phục vụ game từ Worker, bỏ qua.'));
  else if (args.skipBuild) {
    console.log(yellow('Dùng dist có sẵn (--skip-build).'));
    checkDist(dist);
  } else {
    must(pnpm(), ['--filter', '@nxt/game', 'build'], {
      cwd: ROOT,
      // Tài nguyên phục vụ cùng origin từ Worker nên không dùng VITE_ASSET_BASE (R2).
      // Bản giả (mua cấp tại máy, quảng cáo giả) chỉ khi server tin cờ máy; cổng web chỉ khi server có PAY_GATEWAY
      // (apps/game/src/platform/policy.ts). Production hiện là nút nạp khóa "Sắp mở", không có nút x2 quảng cáo.
      env: {
        VITE_API_URL: target.url, VITE_ASSET_BASE: '', NODE_ENV: 'production', VITE_BUILD_SHA: sha,
        // Trang thử (vfx, summon, minigame) chỉ có ở staging: production không build (vite.config.ts LAB_PAGES).
        VITE_LABS: args.staging ? '1' : '',
        VITE_ALLOW_FAKE_PAY: getTomlVar(target.env, 'TRUST_CLIENT_FLAGS') === '1' ? '1' : '0',
        VITE_PAY_WEB: getTomlVar(target.env, 'PAY_GATEWAY') ? '1' : '0'
      }
    }, 'Xem lỗi build phía trên. Chạy tay để thử:\n  pnpm --filter @nxt/game build');
    checkDist(dist);
  }
  if (target.serveGame) writeFileSync(join(dist, '_headers'), HEADERS_FILE);

  step(6, TOTAL, `Áp migration D1 ${target.d1} (remote)`);
  const pending = pendingMigrations(target);
  let backupPath = '';
  if (pending === 0) console.log(green('Không có migration mới, không cần sao lưu.'));
  else if (args.skipBackup) console.log(yellow('Có migration mới nhưng bỏ sao lưu (--skip-backup).'));
  else {
    console.log(pending > 0 ? `Có ${pending} migration mới: sao lưu D1 trước khi áp.` : 'Không đọc được danh sách migration: sao lưu D1 cho chắc.');
    backupPath = backupD1(target);
    console.log(green(`Đã sao lưu: ${backupPath}`));
    console.log(gray(`Mốc Time Travel (khôi phục về trước lúc áp): ${new Date().toISOString()}`));
  }
  must(NODE, [wranglerBin(), 'd1', 'migrations', 'apply', target.d1, '--env', target.env, '--remote'],
    { cwd: API_DIR, env: { CI: '1' }, stdin: 'ignore' },
    `Xem lỗi phía trên. Migration lỗi giữa chừng thì sửa file SQL rồi chạy lại; xem bảng đã áp:\n  npx wrangler d1 migrations list ${target.d1} --env ${target.env} --remote`);

  step(7, TOTAL, 'Secret còn thiếu');
  const have = listSecrets(target);
  const secrets = {};
  if (!have.has('AUTH_SECRET')) {
    secrets.AUTH_SECRET = randomBytes(32).toString('hex');
    console.log('AUTH_SECRET chưa có: sinh ngẫu nhiên, đặt cùng lần deploy này.');
  } else console.log(green('AUTH_SECRET đã có.'));
  const vapidPub = getTomlVar(target.env, 'VAPID_PUBLIC_KEY');
  if (!have.has('VAPID_PRIVATE_KEY') || !vapidPub) {
    const kp = await genVapid();
    secrets.VAPID_PRIVATE_KEY = kp.privateKey;
    setTomlVar(target.env, 'VAPID_PUBLIC_KEY', kp.publicKey);
    console.log(`Sinh cặp VAPID mới: khóa công khai ghi vào [env.${target.env}.vars] VAPID_PUBLIC_KEY (nhớ commit apps/api/wrangler.toml).`);
  } else console.log(green('VAPID đã có.'));
  for (const s of ['GOOGLE_CLIENT_SECRET', 'APPLE_PRIVATE_KEY', 'ZALO_APP_SECRET', 'FCM_SERVICE_ACCOUNT', 'REVENUECAT_WEBHOOK_AUTH', 'CF_ANALYTICS_TOKEN']) {
    if (!have.has(s)) console.log(gray(`  chưa có ${s} (tự đặt khi cần, KIEN_THUC.md chương 6)`));
  }

  step(8, TOTAL, `Đẩy nội dung game lên KV (${target.env})`);
  must(pnpm(), ['exec', 'tsx', 'scripts/publish-content.ts', '--env', target.env], { cwd: ROOT },
    `Chạy tay để xem lỗi:\n  pnpm publish-content --env ${target.env}`);

  step(9, TOTAL, `wrangler deploy --env ${target.env}`);
  ensureQueues(target);
  if (target.env === 'production' && !getTomlVar('production', 'SUPER_ADMINS')) {
    console.log(yellow('Cảnh báo: SUPER_ADMINS của production đang rỗng, chưa ai xóa người chơi, gộp hay xóa sạch máy chủ, xóa nhật ký được từ Admin.'));
    console.log(yellow('  Điền email đăng nhập Access vào [env.production.vars] SUPER_ADMINS của apps/api/wrangler.toml khi cần các thao tác đó.'));
  }
  let secretsPath = '';
  try {
    if (Object.keys(secrets).length) {
      const dir = tmpDir('secrets');
      mkdirSync(dir, { recursive: true });
      secretsPath = join(dir, `${target.env}-${Date.now()}.json`);
      writeFileSync(secretsPath, JSON.stringify(secrets), { mode: 0o600 });
    }
    // BUILD_SHA: /v1/health trả lại để biết máy chủ đang chạy commit nào.
    must(NODE, [wranglerBin(), 'deploy', '--env', target.env, '--var', `BUILD_SHA:${sha}`, ...(secretsPath ? ['--secrets-file', secretsPath] : [])],
      { cwd: API_DIR, stdin: 'ignore' },
      target.serveGame
        ? `Xem lỗi phía trên. Hay gặp:\n- tên miền đã có bản ghi DNS (A, CNAME) trùng ${new URL(target.url).host}: xóa bản ghi đó trên dashboard (DNS của example.com) rồi chạy lại;\n- tài khoản wrangler không chứa zone example.com: npx wrangler login bằng đúng tài khoản.`
        : 'Xem lỗi phía trên rồi chạy lại.');
  } finally {
    if (secretsPath) rmSync(secretsPath, { force: true });
  }

  step(10, TOTAL, `Deploy admin (Pages ${target.adminProject})`);
  if (args.skipAdmin) console.log(yellow('Bỏ qua (--skip-admin).'));
  else if (target.env === 'staging') {
    // Admin staging giữ cấu hình riêng (apps/admin, script deploy:staging); tab Công cụ test trỏ game staging.
    must(pnpm(), ['--filter', '@nxt/admin', 'deploy:staging'], { cwd: ROOT, stdin: 'ignore', env: { VITE_GAME_URL: target.url, VITE_LABS: '1' } },
      'Chạy tay để xem lỗi:\n  pnpm --filter @nxt/admin deploy:staging');
  } else {
    // VITE_GAME_URL: tab Công cụ test của admin tự điền server game là bản vừa deploy (game cùng origin với API).
    must(pnpm(), ['--filter', '@nxt/admin', 'build'], { cwd: ROOT, env: { VITE_GAME_URL: target.url } }, 'Chạy tay để xem lỗi:\n  pnpm --filter @nxt/admin build');
    const list = wrangler(['pages', 'project', 'list'], { capture: true, quiet: true });
    if (list.status !== 0) fail('Không đọc được danh sách Pages project.', 'Chạy tay trong apps/api:\n  npx wrangler pages project list');
    if (!new RegExp(`\\b${target.adminProject}\\b(?!-)`).test(list.stdout)) {
      // wrangler 4.15x chuyển "pages project create" sang tạo Worker (đọc wrangler.toml ở thư mục đang đứng). --force giữ project
      // Pages cổ điển (admin dùng Pages Functions), chạy ở thư mục trống để không đọc nhầm cấu hình nào.
      const empty = tmpDir('empty');
      mkdirSync(empty, { recursive: true });
      must(NODE, [wranglerBin(), 'pages', 'project', 'create', target.adminProject, '--production-branch', 'main', '--force'],
        { cwd: empty, stdin: 'ignore' }, `Tạo tay ở một thư mục trống:\n  npx wrangler pages project create ${target.adminProject} --production-branch main --force`);
    }
    // Thư mục tạm có wrangler.toml của production (tools/launch/admin-production.toml), dist và functions của admin.
    const stage = tmpDir('admin-production');
    rmSync(stage, { recursive: true, force: true });
    mkdirSync(stage, { recursive: true });
    cpSync(join(ROOT, 'tools', 'launch', 'admin-production.toml'), join(stage, 'wrangler.toml'));
    cpSync(join(ADMIN_DIR, 'dist'), join(stage, 'dist'), { recursive: true });
    cpSync(join(ADMIN_DIR, 'functions'), join(stage, 'functions'), { recursive: true });
    must(NODE, [wranglerBin(), 'pages', 'deploy', 'dist', '--project-name', target.adminProject, '--branch', 'main', '--commit-dirty=true'],
      { cwd: stage, stdin: 'ignore' }, `Xem lỗi phía trên. Thư mục tạm: ${stage}`);
  }

  step(11, TOTAL, 'Kiểm tra sau deploy');
  const health = `${target.url}/v1/health`;
  console.log(`Gọi ${health} (tên miền mới có thể mất vài phút để có chứng chỉ HTTPS)`);
  const ok = await waitHttp(health, 5 * 60_000);
  if (!ok) {
    fail(`${health} chưa trả 200 sau 5 phút.`, `Mở thử trong trình duyệt sau ít phút. Xem log Worker:\n  cd apps/api\n  npx wrangler tail --env ${target.env}`);
  }
  const res = await httpGet(health);
  console.log(green(`health ${res.status}: ${res.text}`));
  if (!res.text.includes(sha)) console.log(yellow(`Cảnh báo: /v1/health chưa báo commit ${sha}. Bản mới có thể chưa lan hết, gọi lại sau ít phút.`));
  if (target.serveGame) {
    const page = await httpGet(`${target.url}/`);
    if (page.status !== 200 || !page.text.includes('<div id="root"')) fail(`Trang ${target.url}/ trả ${page.status}, không giống trang game.`, 'Kiểm tra assets trong [env.production] của apps/api/wrangler.toml và apps/game/dist.');
    console.log(green(`Trang game ${page.status}, ${page.text.length} byte.`));
  }

  console.log(`\n${bold(green('Deploy xong.'))}`);
  console.log(`  Game và API: ${bold(target.serveGame ? target.url : `${target.url}/v1/health`)}`);
  if (!args.skipAdmin) console.log(`  Admin:       ${bold(target.adminUrl)}`);
  console.log(`  Commit:      ${bold(sha)}`);
  if (backupPath) console.log(`  Sao lưu D1:  ${backupPath}`);
  console.log(`  Rollback:    ${cyan(`cd apps/api && npx wrangler rollback --env ${target.env}`)}`);
  if (secrets.VAPID_PRIVATE_KEY) console.log(yellow('  Nhớ commit apps/api/wrangler.toml (khóa VAPID công khai mới).'));
  if (!args.noOpen) openBrowser(target.serveGame ? `${target.url}/` : health);
}

main().catch(e => {
  printFailure(e);
  process.exit(1);
});
