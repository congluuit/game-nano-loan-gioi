#!/usr/bin/env node
// Người chơi ảo từ dòng lệnh. Gọi route admin /v1/admin/virtual* của API (mặc định wrangler dev http://localhost:8787).
// Không cần gói ngoài, chạy bằng Node 18 trở lên (fetch có sẵn).
//   pnpm virtual:seed --count 50 --guilds 4 [--day 7] [--batch abc] [--stage 120]   tạo lô (tự chia request theo maxBatch)
//   pnpm virtual:seed --clear                                                         xóa hết người ảo
//   pnpm virtual:seed --check                                                         dò rác còn sót
//   pnpm virtual:seed --chat 10                                                       mọi người ảo nói 10 lượt trong chat bang
//   Thêm --api <url> để đổi máy chủ, --token <chuỗi> hoặc biến ADMIN_DEV_TOKEN (thiếu cả hai thì đọc apps/api/.dev.vars).
// Gộp được nhiều việc một lần, chạy theo thứ tự: xóa, tạo, chat, dò rác.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const USAGE = `Cách dùng: pnpm virtual:seed [việc] [tùy chọn]
  --count <n>     tạo n người ảo (chia nhiều request nếu quá maxBatch)
  --guilds <n>    lập n bang ảo, chia đều người vào (đi kèm --count)
  --day <n>       mức tiến độ theo ngày chơi (mặc định 7)
  --stage <n>     đè ải đã qua
  --batch <mã>    mã lô (chữ thường, số, 1 đến 12 ký tự)
  --friend <mã>   cả lô gửi lời mời kết bạn tới người chơi thật có mã (hay id) này
  --clear         xóa hết người ảo
  --check         dò rác còn sót trong D1, KV, bảng xếp hạng, bang
  --chat <n>      mọi người ảo nói n lượt trong chat bang
  --api <url>     địa chỉ API (mặc định http://localhost:8787)
  --token <t>     ADMIN_DEV_TOKEN (hoặc biến môi trường ADMIN_DEV_TOKEN)`;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else out[key] = true;
  }
  return out;
}

function intArg(args, key, lo, hi) {
  if (args[key] === undefined) return undefined;
  const n = Number(args[key]);
  if (!Number.isInteger(n) || n < lo || n > hi) fail(`--${key} phải là số nguyên từ ${lo} tới ${hi}`);
  return n;
}

function fail(msg) {
  console.error(`Lỗi: ${msg}`);
  process.exit(1);
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function devVarsToken() {
  try {
    const text = readFileSync(resolve(ROOT, 'apps/api/.dev.vars'), 'utf8');
    const m = /^\s*ADMIN_DEV_TOKEN\s*=\s*"?([^"\r\n]+)"?/m.exec(text);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

const args = parseArgs(process.argv.slice(2));
if (args.help || args.h) {
  console.log(USAGE);
  process.exit(0);
}

const API = String(args.api && args.api !== true ? args.api : 'http://localhost:8787').replace(/\/+$/, '');
const TOKEN = String(args.token && args.token !== true ? args.token : process.env.ADMIN_DEV_TOKEN || devVarsToken());
const data = readJson(resolve(ROOT, 'packages/data/src/virtual.json')) ?? {};
const MAX_BATCH = Number(data.maxBatch) || 200;
const MAX_TOTAL = Number(data.maxTotal) || 1000;

const count = intArg(args, 'count', 1, MAX_TOTAL);
const guilds = intArg(args, 'guilds', 0, 50);
const day = intArg(args, 'day', 1, 365);
const stage = intArg(args, 'stage', 1, 100_000);
const chat = intArg(args, 'chat', 1, 100);
const batch = args.batch === undefined ? undefined : String(args.batch);
const friendTo = args.friend && args.friend !== true ? String(args.friend).trim() : '';
if (batch !== undefined && !/^[a-z0-9]{1,12}$/.test(batch)) fail('--batch chỉ gồm chữ thường, số, 1 đến 12 ký tự');
if (!count && !args.clear && !args.check && !chat) {
  console.log(USAGE);
  process.exit(1);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function call(method, path, body) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (TOKEN) headers['x-admin-token'] = TOKEN;
  let res;
  try {
    res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new HttpError(0, `không gọi được ${API} (${e instanceof Error ? e.message : e}). API đã chạy chưa? (pnpm --filter @nxt/api dev)`);
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) throw new HttpError(res.status, (json && typeof json.error === 'string' && json.error) || text.slice(0, 200) || res.statusText);
  return json;
}

function explain(e) {
  if (!(e instanceof HttpError)) return e instanceof Error ? e.message : String(e);
  if (e.status === 403) return `máy chủ từ chối (403): ${e.message}. Người chơi ảo chỉ chạy ở dev, staging với VIRTUAL_PLAYERS = "1" (apps/api/wrangler.toml hoặc .dev.vars).`;
  if (e.status === 401) return `sai hoặc thiếu token (401): ${e.message}. Đặt ADMIN_DEV_TOKEN hoặc --token.`;
  if (e.status === 0) return e.message;
  return `HTTP ${e.status}: ${e.message}`;
}

const fmt = n => Number(n).toLocaleString('vi-VN');

async function main() {
  console.log(`API ${API}${TOKEN ? '' : ' (chưa có token, chỉ chạy được khi API sau Access hoặc không đòi token)'}`);
  const head = await call('GET', '/v1/admin/virtual');
  if (!head.allowed) fail(`máy chủ chưa bật người chơi ảo: ${head.reason || 'không rõ lý do'}. Đặt VIRTUAL_PLAYERS = "1" ở dev hoặc staging.`);
  console.log(`Hiện có ${fmt(head.total)} người ảo, ${head.batches.length} lô.`);

  if (args.clear) {
    const r = await call('DELETE', '/v1/admin/virtual');
    console.log(`Xóa hết: ${fmt(r.deleted)} người, giải tán ${r.guildsDissolved} bang ảo, trao bang chủ ${r.guildsHandedOver} bang.`);
    for (const f of r.failed) console.log(`  lỗi ${f.id ?? 'chung'}: ${f.error}`);
  }

  if (count) {
    let left = count;
    let lot = batch;
    let guildIds = [];
    let made = 0;
    let failed = 0;
    let part = 0;
    while (left > 0) {
      const n = Math.min(left, MAX_BATCH);
      part++;
      const body = { count: n };
      if (day) body.day = day;
      if (stage) body.stage = stage;
      if (lot) body.batch = lot;
      if (friendTo) body.friendTo = friendTo;
      // Lần đầu lập bang ảo; các lần sau chia tiếp vào đúng các bang đó.
      if (guilds && part === 1) body.guilds = guilds;
      else if (guildIds.length) body.guildIds = guildIds;
      const r = await call('POST', '/v1/admin/virtual', body);
      lot = r.batch;
      if (part === 1) guildIds = r.guilds;
      made += r.created.length;
      failed += r.failed.length;
      for (const f of r.failed.slice(0, 5)) console.log(`  lỗi ${f.id ?? 'chung'}: ${f.error}`);
      if (r.failed.length > 5) console.log(`  và ${r.failed.length - 5} lỗi khác`);
      left -= n;
      if (count > MAX_BATCH) console.log(`  phần ${part}: tạo ${r.created.length} trên ${n}`);
    }
    console.log(`Tạo lô ${lot}: ${fmt(made)} người${failed ? `, lỗi ${failed}` : ''}${guildIds.length ? `, ${guildIds.length} bang ảo (${guildIds.join(', ')})` : ''}.`);
  }

  if (chat) {
    let done = 0;
    let failed = 0;
    for (let i = 1; i <= chat; i++) {
      const r = await call('POST', '/v1/admin/virtual/action', { action: 'chat', target: { all: true } });
      done += r.done;
      failed += r.failed.length;
      const note = r.notes.length ? ` (${r.notes.join('; ')})` : '';
      console.log(`  lượt ${i}: ${r.done} người nói${r.failed.length ? `, ${r.failed.length} lỗi` : ''}${note}`);
    }
    console.log(`Chat: ${chat} lượt, ${fmt(done)} câu${failed ? `, ${fmt(failed)} lỗi (thường là người chưa vào bang)` : ''}.`);
  }

  if (args.check) {
    const r = await call('GET', '/v1/admin/virtual/check');
    if (r.leftovers.length === 0) console.log('Dò rác: sạch.');
    else {
      console.log(`Dò rác: còn ${r.leftovers.length} chỗ sót`);
      for (const l of r.leftovers) console.log(`  ${l}`);
    }
  }

  const tail = await call('GET', '/v1/admin/virtual');
  console.log(`Xong. Còn ${fmt(tail.total)} người ảo, ${tail.batches.length} lô.`);
}

main().catch(e => fail(explain(e)));
