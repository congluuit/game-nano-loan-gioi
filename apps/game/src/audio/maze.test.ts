// Soát tiếng và nhạc Mê Cung: âm mz_* sinh sạch, kế hoạch tiếng theo loại ô, số thẻ và độ hiếm, nhạc "Lối Rẽ".
import { describe, expect, it } from 'vitest';
import type { MazeNodeKind } from '@nxt/data';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import { cardsPlan, CARD_GAP, OPEN_STEP, openPlan, relicPlan } from './maze';
import { musicForScreen } from './home';
import { SONGS } from './music';

const KINDS: MazeNodeKind[] = ['battle', 'elite', 'boss', 'chest', 'spring', 'merchant', 'relic', 'camp', 'event'];

describe('tiếng Mê Cung', () => {
  it('đủ sáu âm nhóm maze, sinh ra không câm, không vượt đỉnh', () => {
    const ids = SOUND_IDS.filter(id => SOUNDS[id].group === 'maze').sort();
    expect(ids).toEqual(['mz_card', 'mz_chest', 'mz_open', 'mz_relic', 'mz_relic_rare', 'mz_spring']);
    for (const id of ids) {
      for (const buf of generate(id).data) {
        let peak = 0;
        for (const x of buf) peak = Math.max(peak, Math.abs(x));
        expect(peak, id).toBeGreaterThan(0.05);
        expect(peak, id).toBeLessThanOrEqual(1);
      }
    }
  });

  it('mở ô: mỗi loại một cao độ, trận thấp hơn ô thưởng', () => {
    for (const k of KINDS) expect(openPlan(k)[0]!.id).toBe('mz_open');
    expect(new Set(KINDS.map(k => OPEN_STEP[k])).size).toBe(KINDS.length);
    expect(openPlan('boss')[0]!.rate).toBeLessThan(openPlan('battle')[0]!.rate);
    expect(openPlan('battle')[0]!.rate).toBeLessThan(openPlan('relic')[0]!.rate);
  });

  it('thẻ lật nối nhau, cao dần, giới hạn 6', () => {
    const p = cardsPlan(3, 0.2);
    expect(p.map(s => s.at)).toEqual([0.2, 0.2 + CARD_GAP, 0.2 + 2 * CARD_GAP]);
    for (let i = 1; i < p.length; i++) expect(p[i]!.rate).toBeGreaterThan(p[i - 1]!.rate);
    expect(cardsPlan(99).length).toBe(6);
    expect(cardsPlan(-1).length).toBe(0);
  });

  it('di vật bậc 3 thêm chiêng, bậc lạ về khoảng 1..3', () => {
    expect(relicPlan(1).map(s => s.id)).toEqual(['mz_relic']);
    expect(relicPlan(3).map(s => s.id)).toEqual(['mz_relic', 'mz_relic_rare']);
    expect(relicPlan(2)[0]!.rate).toBeGreaterThan(relicPlan(1)[0]!.rate);
    expect(relicPlan(0)).toEqual(relicPlan(1));
    expect(relicPlan(9)).toEqual(relicPlan(3));
  });

  it('màn maze phát nhạc Lối Rẽ, chỉ dùng nhạc cụ có sẵn', () => {
    expect(musicForScreen('maze')).toBe('maze');
    const song = SONGS.maze;
    expect(song.sections.length).toBe(2);
    for (const id of song.needs) expect(SOUNDS[id].group).toBe('inst');
  });
});
