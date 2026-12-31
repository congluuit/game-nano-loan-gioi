// battleHeroIds gom cả đơn vị được triệu hồi giữa trận (dữ liệu thật), để rig nạp trước trận.
import { describe, expect, it } from 'vitest';
import { content } from '@nxt/data';
import { battleHeroIds } from './preload';

const team = (...ids: string[]) => ({ units: ids.map(heroId => ({ heroId })) });

describe('battleHeroIds', () => {
  it('gom hai đội và sóng quái', () => {
    expect(battleHeroIds({ left: team('lu_bo'), right: team('lu_bo'), waves: [team('gia_cat_luong')] }).sort())
      .toEqual(['gia_cat_luong', 'lu_bo']);
  });

  it('đội có tướng triệu hồi thì có id đơn vị triệu hồi', () => {
    const callers = Object.values(content.heroes).filter(h => h.id !== 'bot_dem_tim' && JSON.stringify(h).includes('"heroId":"bot_dem_tim"'));
    expect(callers.length).toBeGreaterThan(0);
    for (const h of callers) {
      expect(battleHeroIds({ left: team(), right: team(h.id) })).toContain('bot_dem_tim');
      expect(battleHeroIds({ left: team(), right: team(), waves: [team(h.id)] })).toContain('bot_dem_tim');
    }
  });

  it('mọi hiệu ứng summon trong dữ liệu đều trỏ tới tướng có thật', () => {
    const all = Object.keys(content.heroes);
    const ids = battleHeroIds({ left: team(...all), right: team() });
    for (const id of ids) expect(content.heroes[id]).toBeTruthy();
  });
});
