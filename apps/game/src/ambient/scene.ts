// Mùa và giờ hiện tại của game: ambientScene của @nxt/data theo gameNow (đồng hồ dev tới được) và
// settings.homeSeason (ghim mùa). watchScene(cb) gọi cb mỗi khi mùa, giờ hay bộ hạt đổi (kiểm mỗi 20 giây và khi đổi cài đặt).
// Bản dev: window.__ambient.force('winter', 'night') ghim mùa và giờ để thử, force() bỏ ghim; window.__ambient.scene() xem cảnh.
import { ambientScene } from '@nxt/data';
import type { AmbientScene, SeasonId, TimeOfDay } from '@nxt/data';
import { gameNow, useGame } from '../app/store';

let devSeason: SeasonId | undefined;
let devTod: TimeOfDay | undefined;
const devListeners = new Set<() => void>();

export function currentScene(): AmbientScene {
  const pin = devSeason ?? useGame.getState().state.settings.homeSeason;
  return ambientScene(gameNow(), pin, devTod);
}

const keyOf = (s: AmbientScene) => `${s.season}|${s.tod}|${s.particles.map(p => `${p.kind}${p.count}`).join(',')}`;

export function watchScene(cb: (s: AmbientScene) => void, everyMs = 20_000): () => void {
  let last = keyOf(currentScene());
  const check = () => {
    const s = currentScene();
    const k = keyOf(s);
    if (k !== last) { last = k; cb(s); }
  };
  const unsub = useGame.subscribe((a, b) => { if (a.state.settings !== b.state.settings) check(); });
  const t = window.setInterval(check, everyMs);
  devListeners.add(check);
  return () => { unsub(); clearInterval(t); devListeners.delete(check); };
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __ambient: unknown }).__ambient = {
    force(season?: SeasonId, tod?: TimeOfDay) {
      devSeason = season;
      devTod = tod;
      devListeners.forEach(f => f());
      return currentScene();
    },
    scene: currentScene
  };
}
