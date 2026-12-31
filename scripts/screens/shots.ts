// Danh sách màn cần chụp và save dựng sẵn cho scripts/screenshots.ts.
// Màn chính lấy thẳng từ kiểu Screen trong apps/game/src/app/store.ts (thêm màn mới vào store là tự có ảnh); OPEN ghi hàm mở
// riêng của màn nào cần (openArena làm mới đối thủ, openTower giữ tab), còn lại dùng go(). EXTRA là màn con và popup.
// Mọi đoạn chạy trong trang là chuỗi, không truyền hàm: tsx dịch kèm keepNames nên hàm truyền qua page.evaluate mang theo
// lời gọi __name mà trang không có.
import { readFileSync } from 'node:fs';

/** Phần Page của playwright-core mà script dùng (playwright-core nạp động, không có kiểu trong repo). */
export interface Page {
  evaluate(expr: string): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  waitForFunction(expr: string, arg?: unknown, opts?: { timeout?: number; polling?: number }): Promise<unknown>;
  getByTestId(id: string): { isVisible(): Promise<boolean>; click(opts?: { timeout?: number }): Promise<void> };
}

export interface Shot {
  name: string;
  /** Mở màn; xong thì script chờ ổn định rồi chụp. */
  run: (p: Page) => Promise<void>;
  /** Phần trăm điểm ảnh khác tối đa vẫn coi là đạt (trận Pixi chạy thật nên lệch nhiều, chỉ in để xem). */
  tolerance?: number;
  /** Chạy trên trang giờ thật: trận tính bước theo Date nên đứng yên khi Date bị đóng băng. */
  live?: boolean;
}

/** Chạy một đoạn với g = __game.getState() trong trang. */
export function game(p: Page, body: string): Promise<unknown> {
  return p.evaluate(`(async () => { const g = window.__game.getState(); ${body} })()`);
}

/** Đóng popup thưởng, lịch đăng nhập, về Nhà: mỗi màn bắt đầu từ cùng một chỗ. */
export const RESET = 'g.clearReward(); g.setLoginOpen(false); g.setDevOpen(false); g.go("home");';

const FIRST_HERO = '(g.state.lineups.campaign.find(s => s && s.heroId) || {}).heroId || Object.keys(g.state.heroes)[0]';

/** Save: bỏ tutorial, qua ải 300, mở mọi tướng, đội chiến dịch cấp tối đa 5 sao, mặc đồ tốt nhất. Trả về lệnh bị từ chối. */
export const SETUP = `
  const bad = [];
  const d = cmd => { const r = g.dispatch(cmd); if (r && r.ok === false) bad.push(cmd.kind + ': ' + (r.error || r.reason || 'từ chối')); return r; };
  // Cổng Điều khoản che mọi màn khi chưa đồng ý bản hiện hành: đồng ý bằng năm sinh mẫu. Bản số không đọc được từ
  // trang nên thử dần tới khi lệnh nhận (sai bản thì reducer từ chối, không đổi state).
  for (let v = 1; v <= 50; v++) { const r = g.dispatch({ kind: 'accept_legal', version: v, birthYear: 2000 }); if (!r || r.ok !== false) break; }
  d({ kind: 'set_tutorial_step', step: null, done: true });
  d({ kind: 'dev_set_cleared', stage: 300 });
  d({ kind: 'dev_unlock_all_heroes' });
  d({ kind: 'dev_grant', reward: [
    { item: 'vang', qty: 50000000 }, { item: 'kinhnghiem', qty: 50000000 }, { item: 'da_dotpha', qty: 5000 },
    { item: 'kimcuong', qty: 20000 }, { item: 'manh_ssr', qty: 2000 }, { item: 'manh_sr', qty: 2000 }, { item: 'manh_r', qty: 2000 },
    { item: 'da_cuonghoa', qty: 2000 }
  ] });
  const team = g.state.lineups.campaign.map(s => s && s.heroId).filter(Boolean);
  for (const heroId of team) {
    d({ kind: 'dev_set_hero_extra', heroId, star: 5 });
    // Lên cấp tới mốc đột phá, đột phá, lặp tới trần sao (lệnh bị từ chối ở đây là hết đường lên, không ghi).
    for (let i = 0; i < 30; i++) {
      const a = g.dispatch({ kind: 'level_up_max', heroId });
      const b = g.dispatch({ kind: 'breakthrough', heroId });
      if (a && a.ok === false && b && b.ok === false) break;
    }
  }
  d({ kind: 'dev_grant_equip', count: 40 });
  for (const heroId of team) d({ kind: 'equip_best', heroId });
  // Hướng dẫn theo tính năng không theo tutorialDone: đánh dấu đã xem mọi guide, nạp danh sách qua vite.
  try {
    const m = await import('/src/story/tutorialGuides.ts');
    for (const id of [m.GUIDE_INIT, ...m.GUIDES.map(x => m.guideSeenId(x.id))]) d({ kind: 'mark_seen', id });
  } catch (e) { bad.push('tutorialGuides: ' + e.message); }
  // Bảng Phong Thần tự hiện một lần mỗi ngày game khi vào Nhà: đánh dấu đã hiện để ảnh Nhà không bị popup che.
  try {
    const p = await import('/src/app/components/PhongThan.tsx');
    p.markPhongThanShown();
  } catch (e) { bad.push('phongThan: ' + e.message); }
  return { bad, team, heroes: Object.keys(window.__game.getState().state.heroes).length };
`;

/** Hàm mở riêng của màn (tên hàm trong store); màn không có ở đây dùng go(screen). */
const OPEN: Record<string, string> = {
  formation: 'g.openFormation(null)', hero_detail: `g.openHero(${FIRST_HERO})`, equipment: 'g.openEquipment(null)',
  campaign: 'g.openCampaign(null)', shop: 'g.openShop()', dungeons: 'g.openDungeons()', tower: 'g.openTower()',
  puzzle: 'g.openPuzzle()', gate: 'g.openGate()', boss: 'g.openBoss()', arena: 'g.openArena()', expedition: 'g.openExpedition()',
  resonance: 'g.openResonance()', events: 'g.openEvents()', pass: 'g.openPass()', topup: 'g.openTopup()',
  profile: 'g.openProfile()', settings: 'g.openSettings()'
};

/** Đọc các id màn trong kiểu Screen của store. */
export function screenIds(storeFile: string): string[] {
  const src = readFileSync(storeFile, 'utf8');
  const m = /export type Screen\s*=([\s\S]*?);/.exec(src);
  if (!m) throw new Error(`Không thấy kiểu Screen trong ${storeFile}`);
  return [...m[1].matchAll(/'([a-z_]+)'/g)].map(x => x[1]);
}

/** Bấm Bỏ qua thoại cho tới khi điều kiện trong trang đúng. */
async function until(p: Page, cond: string, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await p.evaluate(cond).catch(() => false)) return;
    const skip = p.getByTestId('dialogue-skip');
    if (await skip.isVisible().catch(() => false)) await skip.click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(300);
  }
  const where = await p.evaluate(`JSON.stringify({ screen: window.__game.getState().screen, battle: !!window.__battle, time: window.__battle && window.__battle.battle && window.__battle.battle.time, hidden: document.hidden })`).catch(() => '?');
  throw new Error(`Hết giờ chờ: ${cond} ${where}`);
}

const BATTLE_ON = '!!window.__battle && window.__battle.battle.time > 0';

async function openBattle(p: Page): Promise<void> {
  await game(p, `${RESET} g.startBattle(30);`);
  await until(p, BATTLE_ON, 60_000);
  await p.waitForTimeout(1500);
}

/**
 * Gieo Math.random cố định (mulberry32) trước mọi script của trang: dev_grant_equip, chiêu mộ, người đi trên bản đồ Nhà
 * ra cùng một kết quả mỗi lần chạy. Mỗi lần tải trang gieo lại từ đầu.
 */
export const SEED_RANDOM = `(() => {
  let a = 0x5eed1830;
  Math.random = () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
})();`;

function plain(name: string): Shot {
  if (name === 'battle') return { name, run: openBattle, tolerance: 100, live: true };
  // Người trên bản đồ Nhà đi theo thời gian khung hình (Pixi), vị trí lệch vài điểm ảnh giữa các lần chạy.
  if (name === 'home') return { name, run: p => game(p, `${RESET}`).then(() => {}), tolerance: 5 };
  // Câu thoại chủ quán bốc ngẫu nhiên; số lần gọi Math.random trước đó phụ thuộc khung hình nên gieo cố định không giữ được câu.
  if (name === 'shop') return { name, run: p => game(p, `${RESET} ${OPEN[name]};`).then(() => {}), tolerance: 2 };
  return { name, run: p => game(p, `${RESET} ${OPEN[name] ?? `g.go(${JSON.stringify(name)})`};`).then(() => {}) };
}

/** Màn con và popup không có id Screen riêng. */
const EXTRA: Shot[] = [
  { name: 'campaign_elite', run: p => game(p, `${RESET} g.openElite(1);`).then(() => {}) },
  { name: 'heroes_detail_2', run: p => game(p, `${RESET} g.openHero(Object.keys(g.state.heroes).filter(h => h !== ${FIRST_HERO})[0]);`).then(() => {}) },
  {
    name: 'reward_popup',
    run: p => game(p, `${RESET} g.showReward([{ item: 'vang', qty: 125000 }, { item: 'kimcuong', qty: 300 }, { item: 'kinhnghiem', qty: 48000 }, { item: 'da_dotpha', qty: 12 }, { item: 'manh_ssr', qty: 5 }]);`).then(() => {})
  },
  { name: 'login_calendar', run: p => game(p, `${RESET} g.setLoginOpen(true);`).then(() => {}) },
  {
    name: 'battle_result',
    tolerance: 100,
    live: true,
    run: async p => {
      await openBattle(p);
      await p.evaluate('window.__battle.skip()');
      await until(p, `!!document.querySelector('[data-testid="result"][data-ready="true"]')`, 60_000);
      await p.waitForTimeout(800);
    }
  }
];

export function shotList(storeFile: string): Shot[] {
  return [...screenIds(storeFile).map(plain), ...EXTRA];
}
