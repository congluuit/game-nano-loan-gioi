// Kiểm tra mọi màn rút chốt không cần trình duyệt: lời giải phải thắng, cảnh quảng cáo phải thua, liệt kê mọi thứ tự
// rút khác cũng thắng để người thiết kế màn biết màn có dễ quá không. Chạy trong apps/game:
//   node src/minigame/check-levels.mjs        (mọi màn)
//   node src/minigame/check-levels.mjs 03     (một màn)
// Dùng vite ssrLoadModule để đọc thẳng TypeScript và import.meta.glob như trong game.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(fileURLToPath(import.meta.url), '../../..');
const { createServer } = await import(pathToFileURL(resolve(root, 'node_modules/vite/dist/node/index.js')).href);
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
let failed = 0;
try {
  const { LEVELS } = await server.ssrLoadModule('/src/minigame/levels/index.ts');
  const { simulate, allOrders } = await server.ssrLoadModule('/src/minigame/simulate.ts');
  const only = process.argv[2];
  for (const lv of LEVELS) {
    if (only && lv.id !== only) continue;
    const sol = simulate(lv, lv.solution);
    if (!sol.won) failed++;
    console.log(`Màn ${lv.id} ${lv.title}: lời giải [${lv.solution}] ${sol.won ? 'thắng' : 'THUA (' + sol.reason + ')'} ${sol.collected}/${sol.goal}, ${sol.stars} sao`);
    if (lv.adDemo) {
      const d = simulate(lv, lv.adDemo);
      if (d.won) failed++;
      console.log(`  quảng cáo [${lv.adDemo}] ${d.won ? 'THẮNG, phải thua mới đúng kịch bản' : 'thua (' + d.reason + ')'}`);
    }
    const wins = allOrders(lv.pins.map(p => p.id)).filter(o => simulate(lv, o, 15).won).map(o => o.join('>'));
    console.log(`  các thứ tự thắng: ${wins.join(', ') || 'không có'}`);
  }
} finally {
  await server.close();
}
process.exit(failed ? 1 : 0);
