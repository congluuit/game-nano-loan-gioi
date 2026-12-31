// Chụp dải tư thế của một Linh Thú từ VFX Lab (tab Động tác) bằng Chrome headless: nghỉ, xuất hiện, lấy đà, nhả chiêu, ra đòn,
// dư chấn, thắng, thua, vui; bước khung đúng 1/60 giây qua __lab.step nên ảnh tất định. Dùng để soát từng con và làm ảnh docs.
//   node tools/pet/pose_strip.mjs --pet coc_vang --out [--url http://localhost:5190]
//     [--bones] [--frames "win:40,win:60"] (thêm khung tùy ý: động tác:số khung sau khi gọi)
// Cần dev server đang chạy và playwright-core.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
  if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return a;
}, []));
const pet = args.pet;
if (!pet) { console.error('thiếu --pet <id>'); process.exit(1); }
const out = resolve(args.out ?? `node_modules/.cache/pet-strips/${pet}.png`);
const base = args.url ?? 'http://localhost:5190';

function loadPw() {
  for (const dir of [process.cwd()]) {
    try { return createRequire(resolve(dir, 'x.js'))('playwright-core'); } catch { /* chỗ tiếp */ }
  }
  console.error('không tìm thấy playwright-core'); process.exit(1);
}
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => existsSync(p));

const pw = loadPw();
const browser = await pw.chromium.launch({ executablePath: chrome, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on('pageerror', e => console.error('[trang]', e.message));
await page.goto(`${base}/vfx.html?mode=pet&pet=${pet}&tab=anim`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__pet && window.__lab, null, { timeout: 60000 });

const extra = String(args.frames ?? '').split(',').filter(Boolean).map(s => s.split(':'));
const url = await page.evaluate(async ({ bones, extra }) => {
  const app = __lab.app;
  const P = window.__pet;
  __lab.pause(true);
  P.big.showBones(!!bones);
  __lab.step(80);
  const g = P.big.root.getBounds();
  const R = g.rectangle.constructor;
  const fr = new R(Math.round(g.x - 80), Math.round(g.y - 150), Math.round(g.width + 160), Math.round(g.height + 175));
  const shots = [];
  const grab = n => shots.push([n, app.renderer.extract.canvas({ target: app.stage, frame: fr })]);
  const at = (anim, frames, label) => { P.play(anim); __lab.step(frames); grab(label); };
  grab('Nghỉ');
  __lab.step(45); grab('Nghỉ, 0,75 giây sau');
  at('enter', 12, 'Xuất hiện 0,2 giây');
  __lab.step(14); grab('Xuất hiện 0,43 giây');
  P.play('idle'); __lab.step(60);
  P.play('cast'); __lab.step(22); grab('Lấy đà');
  __lab.step(14); grab('Nhả chiêu (đúng windup)');
  __lab.step(6); grab('Ra đòn');
  __lab.step(18); grab('Dư chấn');
  at('win', 18, 'Thắng 0,3 giây');
  __lab.step(16); grab('Thắng 0,57 giây');
  __lab.step(16); grab('Thắng 0,83 giây');
  at('lose', 50, 'Thua');
  at('happy', 9, 'Vui 0,15 giây');
  __lab.step(9); grab('Vui 0,3 giây');
  for (const [a, f] of extra) at(a, Number(f), `${a} ${(Number(f) / 60).toFixed(2)} giây`);
  P.play('idle');
  const cols = 4, w = fr.width, h = fr.height;
  const c = document.createElement('canvas');
  c.width = cols * w; c.height = Math.ceil(shots.length / cols) * (h + 34);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#17151f'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.font = '24px sans-serif'; ctx.fillStyle = '#d8d2c0';
  shots.forEach(([n, s], i) => { const x = (i % cols) * w, y = ((i / cols) | 0) * (h + 34); ctx.drawImage(s, x, y + 34); ctx.fillText(n, x + 12, y + 26); });
  return c.toDataURL('image/png');
}, { bones: !!args.bones, extra });
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
console.log('ghi', out);
await browser.close();
