// Chạy một script TypeScript của gói data qua máy chủ Vite mà vitest mang sẵn (không thêm tsx hay vite-node).
// Cách dùng: node scripts/run.mjs scripts/balance.ts [tham số...]. Script xuất hàm main(args) để chạy.
import { createViteServer } from 'vitest/node';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [file, ...args] = process.argv.slice(2);
if (!file) {
  console.error('Thiếu đường dẫn script, ví dụ: node scripts/run.mjs scripts/balance.ts');
  process.exit(1);
}

const server = await createViteServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] }
});
let code = 0;
try {
  const id = '/' + path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
  const mod = await server.ssrLoadModule(id);
  if (typeof mod.main !== 'function') throw new Error(`${file} không xuất hàm main`);
  code = (await mod.main(args)) ?? 0;
} catch (e) {
  console.error(e);
  code = 1;
} finally {
  await server.close();
}
process.exit(code);
