// Tiếng riêng hai skin Mùa 2 (skinS2.ts, sprite public/audio/skin/skin-s2.wav).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { content, skinData } from '@nxt/data';
import { BattleSfx } from './battleSfx';
import { audio } from './engine';
import type { AudioEngine } from './engine';
import { isSkinS2, preloadSkinS2Sfx, SKIN_S2_IDS, SKIN_S2_SPRITE, skinS2SoundId, skinSkillSfx } from './skinS2';
import type { SkinSkillKind } from './skinS2';

const KINDS: SkinSkillKind[] = ['basic', 'ult', 'tc'];

function fakeEngine() {
  const calls: string[] = [];
  const e = {
    play: (id: string) => { calls.push(id); return true; },
    music() {}, setMusicIntensity() {}, setTime() {}, duckMusic() {}, stopAll() {}
  };
  return { engine: e as unknown as AudioEngine, calls };
}

describe('tiếng skin Mùa 2', () => {
  it('hai skin có trong skins.json đúng tướng', () => {
    const heroOf = Object.fromEntries(skinData.skins.map(s => [s.id, s.heroId]));
    expect(heroOf.chu_du_phao_hoa).toBe('chu_du');
    expect(heroOf.nhi_lang_than_mua_lan).toBe('nhi_lang_than');
  });

  it('sprite đủ ba âm mỗi skin, không chồng nhau, nằm trong file wav', () => {
    const wav = readFileSync(fileURLToPath(new URL('../../public/audio/skin/skin-s2.wav', import.meta.url)));
    const sr = wav.readUInt32LE(24);
    const seconds = wav.readUInt32LE(40) / 2 / sr;
    const spans = SKIN_S2_IDS.flatMap(s => KINDS.map(k => SKIN_S2_SPRITE[s][k])).sort((a, b) => a.at - b.at);
    for (let i = 0; i < spans.length; i++) {
      expect(spans[i]!.dur).toBeGreaterThan(0.3);
      expect(spans[i]!.at + spans[i]!.dur).toBeLessThanOrEqual(seconds + 1e-3);
      if (i) expect(spans[i]!.at).toBeGreaterThanOrEqual(spans[i - 1]!.at + spans[i - 1]!.dur);
    }
    const ids = SKIN_S2_IDS.flatMap(s => KINDS.map(k => skinS2SoundId(s, k)));
    expect(new Set(ids).size).toBe(6);
    // Đòn thường nhỏ hơn tuyệt kỹ, Siêu Việt to nhất hoặc bằng.
    for (const s of SKIN_S2_IDS) {
      expect(SKIN_S2_SPRITE[s].basic.db).toBeLessThan(SKIN_S2_SPRITE[s].ult.db);
      expect(SKIN_S2_SPRITE[s].ult.db).toBeLessThanOrEqual(SKIN_S2_SPRITE[s].tc.db);
    }
  });

  it('skin khác, không mặc thì không phát gì', () => {
    const { engine, calls } = fakeEngine();
    expect(isSkinS2('lu_bo_chu_re')).toBe(false);
    expect(skinSkillSfx('lu_bo_chu_re', 'ult', {}, engine)).toBe(false);
    expect(skinSkillSfx(null, 'basic', {}, engine)).toBe(false);
    expect(calls).toEqual([]);
  });

  it('BattleSfx phát lớp tiếng skin theo đòn thường, tuyệt kỹ, Siêu Việt; Hợp Kích và tướng không mặc thì không', async () => {
    const spy = vi.spyOn(audio, 'loadSprite').mockResolvedValue(undefined);
    expect(await preloadSkinS2Sfx()).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const units = [
      { uid: 'c', x: 100, melee: false, def: { id: 'chu_du' } },
      { uid: 'n', x: 140, melee: true, def: { id: 'nhi_lang_than' } },
      { uid: 'g', x: 180, melee: false, def: { id: 'chu_du' } },
      { uid: 'e', x: 500, melee: true }
    ];
    const skins: Record<string, string> = { c: 'chu_du_phao_hoa', n: 'nhi_lang_than_mua_lan' };
    const { engine, calls } = fakeEngine();
    const sfx = new BattleSfx(content, { units }, engine, { skinOf: uid => skins[uid] });
    const atk = (actor: string, ult: boolean, tc = false, combo?: string) =>
      sfx.event({ t: 'attack', time: 0, actor, skill: 'x', ult, target: 'e', windup: 0.3, tc, combo });
    atk('c', false); atk('c', true); atk('c', true, true);
    atk('n', false); atk('n', true); atk('n', true, true);
    atk('g', true); atk('c', true, false, 'hk');
    expect(calls.filter(id => id.startsWith('sk2_'))).toEqual([
      'sk2_cdph_basic', 'sk2_cdph_ult', 'sk2_cdph_tc', 'sk2_nltml_basic', 'sk2_nltml_ult', 'sk2_nltml_tc'
    ]);
    spy.mockRestore();
  });
});
