// Trang chạy riêng minigame.html: playable ad độc lập. Tham số URL: ?hero=thanh_giong, ?level=3, ?demo=always|never,
// ?fps=1 (hiện FPS), ?mode=game (bỏ nút kêu gọi tải), ?single=1 (chỉ một màn, như tutorial).
import { createMiniGame } from './index';
import type { MiniHeroId } from './hero';

const q = new URLSearchParams(location.search);
const heroes: MiniHeroId[] = ['lu_bo', 'tru_bat_gioi', 'thanh_giong'];
const hero = heroes.find(h => h === q.get('hero')) ?? 'lu_bo';
const demo = q.get('demo');

void createMiniGame(document.getElementById('app')!, {
  mode: q.get('mode') === 'game' ? 'game' : 'playable',
  hero,
  level: Math.max(0, Number(q.get('level') ?? 1) - 1) || 0,
  adDemo: demo === 'always' || demo === 'never' ? demo : 'first',
  rigBase: import.meta.env.BASE_URL + 'rigs/',
  fps: q.has('fps'),
  single: q.has('single'),
  onDemoEnd: () => console.info('[minigame] hết cảnh quảng cáo chơi dở')
}).then(() => document.getElementById('boot')?.remove());
