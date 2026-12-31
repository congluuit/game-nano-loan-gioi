// Soát tiếng và nhạc Bang chiến: âm gw_* sinh sạch, sao cao dần, đủ 3 sao có chiêng, nhạc "Trống Thành".
import { describe, expect, it } from 'vitest';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import { STAR_GAP, starPlan, starsPlan } from './guildwar';
import { musicForScreen } from './home';
import { SONGS } from './music';

describe('tiếng Bang chiến', () => {
  it('đủ năm âm nhóm guildwar, sinh ra không câm, không vượt đỉnh', () => {
    const ids = SOUND_IDS.filter(id => SOUNDS[id].group === 'guildwar').sort();
    expect(ids).toEqual(['gw_drum', 'gw_lose', 'gw_star', 'gw_star_full', 'gw_win']);
    for (const id of ids) {
      for (const buf of generate(id).data) {
        let peak = 0;
        for (const x of buf) {
          expect(Number.isFinite(x), id).toBe(true);
          peak = Math.max(peak, Math.abs(x));
        }
        expect(peak, id).toBeGreaterThan(0.05);
        expect(peak, id).toBeLessThanOrEqual(1);
      }
    }
  }, 30_000); // sinh âm nặng: chạy cùng cả bộ test lúc máy bận quá 5 giây mặc định

  it('sao nối nhau, cao dần, đủ 3 sao thêm chiêng', () => {
    expect(starsPlan(0)).toEqual([]);
    expect(starsPlan(1).map(s => s.id)).toEqual(['gw_star']);
    const p = starsPlan(3, 0.1);
    expect(p.map(s => s.id)).toEqual(['gw_star', 'gw_star', 'gw_star', 'gw_star_full']);
    expect(p.slice(0, 3).map(s => s.at)).toEqual([0.1, 0.1 + STAR_GAP, 0.1 + 2 * STAR_GAP]);
    for (let i = 1; i < 3; i++) expect(p[i]!.rate).toBeGreaterThan(p[i - 1]!.rate);
    expect(starsPlan(9)).toEqual(starsPlan(3));
    expect(starPlan(0)).toEqual(starPlan(1));
    expect(starPlan(2)[0]!.rate).toBe(starsPlan(2)[1]!.rate);
  });

  it('màn guild_war phát nhạc Trống Thành, chỉ dùng nhạc cụ có sẵn', () => {
    expect(musicForScreen('guild_war')).toBe('guildwar');
    expect(musicForScreen('maze')).toBe('maze');
    const song = SONGS.guildwar;
    expect(song.sections.length).toBe(2);
    for (const id of song.needs) expect(SOUNDS[id].group).toBe('inst');
  });
});
