// Người chơi ảo đối chiếu bot không nạp: virtualState mỗi mức ngày tới 30 không vượt cái bot f2p làm được
// cùng số ngày ở phó bản, Tinh Anh, Thăng UR, Siêu Việt, và lực chiến đội nằm trong khoảng lực bot f2p ngày đó (nới 25 phần trăm vì ải
// của mức là trung vị nhiều hồ sơ, bot từng seed lệch nhau). Chạy bot 30 ngày hai seed nên chậm (khoảng 30 giây).
import { describe, expect, it } from 'vitest';
import { virtualData } from '@nxt/data';
import { arenaPower, defaultContent, virtualState } from '../../src';
import type { PlayerState } from '../../src';
import { simulateDays } from './bot';

const NOW = Date.UTC(2026, 10, 5, 3, 0, 0);
const content = defaultContent();
const DAYS = virtualData.levels.map(l => l.day).filter(d => d <= 30);
const BOT_SEEDS = [1, 2];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

interface Snap { power: number; dungeons: Record<string, number>; won: number; three: number; ascended: number; transcend: number }

const snap = (s: PlayerState): Snap => ({
  power: arenaPower(s, content),
  dungeons: Object.fromEntries(Object.entries(s.dungeons).map(([k, v]) => [k, v.topTier])),
  won: Object.keys(s.campaign.eliteStars).length,
  three: Object.values(s.campaign.eliteStars).filter(n => n >= 3).length,
  ascended: Object.values(s.heroes).filter(h => h.ascended).length,
  transcend: Math.max(0, ...Object.values(s.heroes).map(h => h.transcend))
});

describe('người ảo so với bot không nạp', () => {
  it('mỗi mức tới ngày 30: tiến trình không vượt bot f2p, lực chiến trong khoảng bot', () => {
    const bot: Record<number, Snap[]> = {};
    for (const seed of BOT_SEEDS) {
      simulateDays({ profile: 'f2p', days: 30, seed, onDay: (d, s) => { if (DAYS.includes(d)) (bot[d] ??= []).push(snap(s)); } });
    }
    const lines: string[] = [];
    for (const day of DAYS) {
      const b = bot[day]!;
      const vs = SEEDS.map(seed => snap(virtualState({ day, seed, name: 'Ảo', batch: 'lo1' }, NOW, content)));
      const bp = b.map(x => x.power);
      const avg = Math.round(vs.reduce((a, v) => a + v.power, 0) / vs.length);
      lines.push(`ngày ${day}: ảo trung bình ${avg} (thấp ${Math.min(...vs.map(v => v.power))}, cao ${Math.max(...vs.map(v => v.power))}), bot f2p ${bp.join(', ')}`);
      expect(avg, `ngày ${day}`).toBeGreaterThanOrEqual(Math.min(...bp) * 0.75);
      expect(avg, `ngày ${day}`).toBeLessThanOrEqual(Math.max(...bp) * 1.25);
      for (const v of vs) {
        for (const [id, top] of Object.entries(v.dungeons)) {
          expect(top, `ngày ${day} phó bản ${id}`).toBeLessThanOrEqual(Math.max(...b.map(x => x.dungeons[id] ?? 0)));
        }
        expect(v.won, `ngày ${day} Tinh Anh thắng`).toBeLessThanOrEqual(Math.max(...b.map(x => x.won)));
        expect(v.three, `ngày ${day} Tinh Anh 3 sao`).toBeLessThanOrEqual(Math.max(...b.map(x => x.three)));
        expect(v.ascended, `ngày ${day} Thăng UR`).toBeLessThanOrEqual(Math.max(...b.map(x => x.ascended)));
        expect(v.transcend, `ngày ${day} Siêu Việt`).toBeLessThanOrEqual(Math.max(...b.map(x => x.transcend)));
      }
    }
    (globalThis as unknown as { console: { log: (s: string) => void } }).console.log(lines.join('\n'));
  }, 180_000);
});
