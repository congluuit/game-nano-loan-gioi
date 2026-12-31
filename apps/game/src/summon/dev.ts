// Trang dev soát lật thẻ (apps/game/summon.html): các ca 1 thẻ, 10 thẻ có SSR, 10 thẻ toàn R, 10 thẻ có trùng, mở đóng
// 20 lần để soát rò bộ nhớ, HUD FPS và draw call. Điều khiển từ script: window.__summon.
import gsap from 'gsap';
import { content } from '@nxt/data';
import type { Rarity } from '@nxt/sim';
import { getApp } from '../battle/host';
import { startPerf } from '../battle/perf';
import { CardReveal } from './CardReveal';
import type { RevealCard } from './CardReveal';
import { splashManifest } from './assets';

const host = document.getElementById('reveal')!;
const hud = document.getElementById('hud')!;
const panel = document.getElementById('panel')!;

const heroes = Object.values(content.heroes).filter(h => !h.monster);
const pool = (r: Rarity) => heroes.filter(h => h.rarity === r).map(h => h.id);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
const SHARDS: Record<Rarity, number> = { R: 10, SR: 20, SSR: 30, UR: 50 };

function card(heroId: string, isNew = true, featured = false): RevealCard {
  const rarity = content.heroes[heroId]!.rarity;
  return { heroId, rarity, isNew, shards: isNew ? 0 : SHARDS[rarity], featured };
}

let splash = new Set<string>();

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

const CASES: Record<string, () => RevealCard[]> = {
  one: () => [card(select.value, true, select.value === 'na_tra')],
  ssr10: () => {
    const ssr = pool('SSR');
    const withArt = ssr.filter(id => splash.has(id)), noArt = ssr.filter(id => !splash.has(id));
    const list = [
      card(pick(withArt.length ? withArt : ssr), true, true),
      card(pick(noArt.length ? noArt : ssr)),
      ...shuffle(pool('SR')).slice(0, 2).map(id => card(id)),
      ...shuffle(pool('R')).slice(0, 6).map(id => card(id))
    ];
    return shuffle(list);
  },
  // Một UR thật giữa mười thẻ (thẻ cháy, cut-in chữ UR).
  ur10: () => shuffle([
    card(pick(pool('UR')), true, true),
    ...shuffle(pool('SSR')).slice(0, 1).map(id => card(id)),
    ...shuffle(pool('SR')).slice(0, 2).map(id => card(id)),
    ...shuffle(pool('R')).slice(0, 6).map(id => card(id))
  ]),
  r10: () => Array.from({ length: 10 }, () => card(pick(pool('R')), Math.random() < 0.3)),
  dupe10: () => {
    const r = shuffle(pool('R')), sr = shuffle(pool('SR')), ssr = shuffle(pool('SSR'));
    return shuffle([
      card(r[0]!, true), card(r[0]!, false), card(r[1]!, false), card(r[1]!, false), card(r[2]!, false),
      card(r[3]!, true), card(sr[0]!, false), card(sr[1]!, true), card(ssr[0]!, false), card(r[4]!, false)
    ]);
  }
};

let logEl: HTMLElement;
let select: HTMLSelectElement;
const log = (s: string) => { logEl.textContent = `${new Date().toLocaleTimeString()}  ${s}\n` + logEl.textContent!.slice(0, 2000); };

let reveal = new CardReveal(host, { onDone: () => log('onDone') });

async function run(name: keyof typeof CASES) {
  const cards = CASES[name]!();
  log(`${name}: ${cards.map(c => `${c.heroId}(${c.rarity}${c.isNew ? ', mới' : `, +${c.shards}`})`).join(' ')}`);
  await reveal.play(cards);
  log(`${name}: play đã resolve`);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
const mb = (b: number) => (b / 1048576).toFixed(1);

/** Mở đóng n lần (mỗi lần một CardReveal mới, 10 thẻ có SSR, Lật Hết rồi destroy giữa chừng), so heap trước và sau. */
async function stress(n = 20) {
  reveal.destroy();
  const app = await getApp();
  await sleep(300);
  const before = heap();
  for (let i = 0; i < n; i++) {
    const r = new CardReveal(host, { onDone: () => undefined });
    const p = r.play(CASES.ssr10!());
    await sleep(900);
    r.revealAll();
    await sleep(900);
    r.destroy();
    await p;
  }
  await sleep(1500);
  const after = heap();
  const tweens = gsap.globalTimeline.getChildren(true, true, true).length;
  const msg = `mở đóng ${n} lần: heap ${mb(before)} MB -> ${mb(after)} MB (${after >= before ? '+' : ''}${mb(after - before)}), ` +
    `stage còn ${app.stage.children.length} con, tween còn ${tweens}, canvas trong host: ${app.canvas.parentElement === host}`;
  log(msg);
  reveal = new CardReveal(host, { onDone: () => log('onDone') });
  return { before, after, stage: app.stage.children.length, tweens };
}

// Bảng điều khiển

function boot() {
  panel.innerHTML = `
    <h1>Lật thẻ chiêu mộ</h1>
    <p class="note">Màn giả lập 390x844. Chạm thẻ để lật, Lật Hết để lật cả lượt, chạm sau khi lật hết để đóng.</p>
    <h2>Ca</h2>
    <div class="row"><select id="hero"></select><button data-case="one" class="go">1 thẻ</button></div>
    <div class="row">
      <button data-case="ssr10" class="go">10 thẻ có SSR</button>
      <button data-case="ur10">10 thẻ có UR</button>
      <button data-case="r10">10 thẻ toàn R</button>
      <button data-case="dupe10">10 thẻ có trùng</button>
    </div>
    <h2>Điều khiển</h2>
    <div class="row"><button id="all">Lật Hết (gọi revealAll)</button><button id="stress">Mở đóng 20 lần</button></div>
    <h2>Nhật ký</h2>
    <div id="log"></div>
  `;
  logEl = document.getElementById('log')!;
  select = document.getElementById('hero') as HTMLSelectElement;
  for (const r of ['UR', 'SSR', 'SR', 'R'] as const) {
    const g = document.createElement('optgroup');
    g.label = r;
    for (const id of pool(r)) {
      const o = document.createElement('option');
      o.value = id; o.textContent = `${content.heroes[id]!.name} (${id})`;
      g.appendChild(o);
    }
    select.appendChild(g);
  }
  select.value = 'lu_bo';
  for (const b of panel.querySelectorAll<HTMLButtonElement>('button[data-case]')) b.onclick = () => void run(b.dataset.case as keyof typeof CASES);
  (document.getElementById('all') as HTMLButtonElement).onclick = () => reveal.revealAll();
  (document.getElementById('stress') as HTMLButtonElement).onclick = () => void stress(20);

  void splashManifest().then(s => { splash = s; });
  void getApp().then(app => startPerf(app, hud, {
    force: true,
    extra: () => `tween ${gsap.globalTimeline.getChildren(true, true, false).length}  stage ${app.stage.children.length}`
  }));

  (window as unknown as { __summon: unknown }).__summon = {
    run, stress, gsap, CardReveal, host, revealAll: () => reveal.revealAll(), get reveal() { return reveal; }
  };
}

// Nhiều session sửa file dùng chung trên server chung (atlas, barks, audio...) làm Vite tải lại cả trang giữa lúc soát.
// Trang tự nhận cập nhật; lần chạy lại của module không dựng lại bảng và CardReveal (bản đang chạy giữ mã cũ),
// muốn chạy mã mới thì tự tải lại trang.
const hot = import.meta.hot;
if (!hot?.data['booted']) {
  boot();
  if (hot) hot.data['booted'] = true;
}
hot?.accept();
