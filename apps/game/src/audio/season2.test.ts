// Soát tiếng Mùa 2: bảng chiêu và pha trỏ đúng chiêu, quái có thật; âm sinh ra sạch; BattleSfx tự phát tiếng riêng
// trong trận sim thật chương 15 (Bản Cập Nhật 2 đổi pha) và chọn nhạc trận theo chương; nhạc "Tất Niên Lăng Tiêu" đúng nhạc cụ;
// hàm lễ Ông Táo, Gỡ Quảng Cáo gọi đúng âm.
import { describe, expect, it } from 'vitest';
import { Battle, TICK } from '@nxt/sim';
import type { SimEvent, UnitInput } from '@nxt/sim';
import { CHAPTERS, content, stageDef } from '@nxt/data';
import { generate } from './gen';
import { SR } from './dsp';
import { SOUND_IDS, SOUNDS } from './sounds';
import type { SoundId, SoundMeta } from './sounds';
import { BattleSfx } from './battleSfx';
import type { AudioEngine } from './engine';
import { audio } from './engine';
import { SONGS } from './music';
import {
  adStuntSfx, BATTLE_TRACKS, battleTrack, ongTaoSfx, PHASE_SOUND, phaseVoice, SEASON2_CHAPTER_MUSIC, SKILL_SOUND
} from './season2';

const NEW_HEROES = ['hang_nga', 'than_cong_bao', 'thai_bach_kim_tinh', 'ong_tao', 'dai_hiep_doi_no'];
const NEW_MONSTERS = ['ban_cap_nhat_2', 'nien_thu', 'ong_gia_tuyet_nhai', 'thien_binh_tang_ca', 'thien_tuong_cham_cong', 'thong_bao_cap_nhat'];

function fakeEngine() {
  const calls: string[] = [];
  const music: (string | null)[] = [];
  const e = {
    play: (id: string) => { calls.push(id); return true; },
    music: (id: string | null) => { music.push(id); },
    setMusicIntensity() {}, setTime() {}, duckMusic() {}, stopAll() {}
  };
  return { engine: e as unknown as AudioEngine, calls, music };
}

/** Mọi id chiêu của một tướng hay quái, kể cả chiêu đổi theo pha boss. */
function skillIds(heroId: string): string[] {
  const h = content.heroes[heroId]!;
  const ids = [h.basic.id, h.ultimate?.id, h.transcend?.id];
  for (const p of h.phases ?? []) ids.push(p.basic?.id, p.ultimate?.id);
  return ids.filter((x): x is string => !!x);
}

describe('tiếng Mùa 2', () => {
  it('bảng chiêu trỏ tới chiêu có thật của 5 tướng, 6 quái; đủ đòn thường mỗi tướng và quái', () => {
    const owners = new Map<string, string>();
    for (const id of [...NEW_HEROES, ...NEW_MONSTERS]) for (const s of skillIds(id)) owners.set(s, id);
    for (const [skill, v] of Object.entries(SKILL_SOUND)) {
      expect(owners.has(skill), skill).toBe(true);
      for (const id of [v.cast, v.hit]) if (id) expect(SOUNDS[id]?.group, `${skill} ${id}`).toBe('s2');
    }
    // Mỗi tướng mới có tiếng riêng ở đòn thường và mọi chiêu lớn; quái có ít nhất một chiêu có tiếng.
    for (const h of NEW_HEROES) for (const s of skillIds(h)) expect(SKILL_SOUND[s], s).toBeDefined();
    for (const m of NEW_MONSTERS) expect(skillIds(m).some(s => SKILL_SOUND[s]), m).toBe(true);
  });

  it('bảng pha khớp số pha của quái, Bản Cập Nhật 2 mỗi pha một tiếng khác nhau', () => {
    for (const [id, list] of Object.entries(PHASE_SOUND)) {
      const def = content.heroes[id]!;
      expect(def, id).toBeDefined();
      const phases = (def.phases?.length ?? 0) + 1; // pha 0 là pha mở màn
      expect(list.length, id).toBeLessThanOrEqual(phases);
      for (const v of list) if (v) expect(SOUNDS[v.id].group, v.id).toBe('s2');
    }
    const bcn = PHASE_SOUND.ban_cap_nhat_2!;
    expect(content.heroes.ban_cap_nhat_2!.startPhase).toBeDefined();
    expect(bcn.length).toBe(content.heroes.ban_cap_nhat_2!.phases!.length + 1);
    expect(new Set(bcn.map(v => v!.id)).size).toBe(bcn.length);
    expect(phaseVoice('ban_cap_nhat_2', 3)!.id).toBe('s2_bcn2_p3');
    expect(phaseVoice('nien_thu', 0)).toBeUndefined();
    expect(phaseVoice('lu_bo', 1)).toBeUndefined();
    expect(phaseVoice(undefined, 1)).toBeUndefined();
  });

  it('âm sinh ra sạch, độ dài vừa phải; tiếng đòn thường ngắn, tiếng lớn không quá 3,2 giây', () => {
    const ids = SOUND_IDS.filter(id => SOUNDS[id].group === 's2' || SOUNDS[id].group === 's2le' || id === 'inst_chap' || id === 'inst_kenbau');
    expect(ids.length).toBe(39);
    const basics = new Set(['s2_hng_lantern', 's2_tcb_whisk', 's2_tbk_tap', 's2_otao_pot', 's2_dhdn_abacus', 's2_dhdn_knock', 's2_ttcc_beep', 's2_tbcn_pop', 's2_bcn2_dl']);
    for (const id of ids) {
      for (const buf of generate(id).data) {
        let peak = 0;
        for (const x of buf) {
          expect(Number.isFinite(x), id).toBe(true);
          peak = Math.max(peak, Math.abs(x));
        }
        expect(peak, id).toBeGreaterThan(0.05);
        expect(peak, id).toBeLessThan(1);
        const sec = buf.length / SR;
        expect(sec, id).toBeLessThan(basics.has(id) ? 1.4 : 3.6);
      }
    }
    // Lớp chồng lên đòn đánh nhỏ hơn âm trúng chung; tiếng giao diện không theo tốc độ trận.
    for (const id of basics) expect(SOUNDS[id as SoundId].db, id).toBeLessThanOrEqual(-12);
    for (const id of SOUND_IDS.filter(i => SOUNDS[i].group === 's2le')) {
      expect((SOUNDS[id] as SoundMeta).follow, id).toBeUndefined();
      expect(SOUNDS[id].pri, id).toBeLessThan(9);
    }
    for (const id of SOUND_IDS.filter(i => SOUNDS[i].group === 's2')) expect((SOUNDS[id] as SoundMeta).follow, id).toBe('sim');
  }, 60_000);

  it('nhạc "Tất Niên Lăng Tiêu": có trống lân, chập chõa, kèn bầu; nốt giữ vừa mẫu; chương 11 tới 15 đề xuất tatnien', () => {
    const song = SONGS.tatnien;
    for (const n of ['inst_taiko', 'inst_chap', 'inst_kenbau', 'inst_bass', 'inst_kick'] as SoundId[]) expect(song.needs, n).toContain(n);
    expect(song.needs).not.toContain('inst_crackle');
    expect(60 / song.stepSec / 4).toBeGreaterThanOrEqual(120);
    const len = generate('inst_kenbau').data[0]!.length / SR;
    for (const sec of song.sections) for (const step of sec) for (const n of step) {
      if (n.inst !== 'inst_kenbau') continue;
      // Nốt giữ không dài hơn mẫu đã đổi cao độ.
      expect(n.steps * song.stepSec, 'kèn bầu').toBeLessThan(len / n.rate);
    }
    expect(BATTLE_TRACKS).toContain('tatnien');
    expect(battleTrack('tatnien')).toBe('tatnien');
    expect(battleTrack('battle')).toBe('battle');
    expect(battleTrack('home')).toBe('battle');
    expect(battleTrack('khong_co')).toBe('battle');
    expect(battleTrack(undefined)).toBe('battle');
    for (const ch of [11, 12, 13, 14, 15]) {
      expect(SEASON2_CHAPTER_MUSIC[ch]).toBe('tatnien');
      expect(CHAPTERS[ch - 1]!.id).toBe(ch);
    }
  });
});

describe('BattleSfx với nội dung Mùa 2', () => {
  it('trận sim thật chương 15: 5 tướng mới kêu tiếng riêng, Bản Cập Nhật 2 có tiếng pha mở màn, nhạc theo hooks', () => {
    const left: UnitInput[] = [
      { heroId: 'ong_tao', level: 160, cell: 0, star: 9 },
      { heroId: 'dai_hiep_doi_no', level: 160, cell: 1, star: 9 },
      { heroId: 'than_cong_bao', level: 160, cell: 4, star: 9 },
      { heroId: 'thai_bach_kim_tinh', level: 160, cell: 6, star: 9 },
      { heroId: 'hang_nga', level: 160, cell: 8, star: 9 }
    ];
    const stage = stageDef(450);
    expect(stage.team.units.some(u => u.heroId === 'ban_cap_nhat_2')).toBe(true);
    const { engine, calls, music } = fakeEngine();
    const battle = new Battle({ seed: 51, left: { units: left }, right: stage.team, modifiers: stage.modifiers }, content);
    const sfx = new BattleSfx(content, battle, engine, { music: 'tatnien' });
    expect(music).toEqual(['tatnien']);
    let n = 0;
    while (!battle.done && n++ < 40000) {
      for (const e of battle.step()) sfx.event(e);
      sfx.update(TICK, 1);
    }
    for (const id of ['s2_bcn2_p0', 's2_hng_lantern', 's2_tcb_whisk', 's2_tbk_tap', 's2_otao_pot', 's2_dhdn_abacus', 's2_dhdn_knock', 's2_bcn2_dl']) {
      expect(calls, id).toContain(id);
    }
    expect(calls).toContain('finisher');
  });

  it('sự kiện pha của boss Mùa 2 ra tiếng riêng thay boss_phase, quái thường vẫn boss_phase', () => {
    const units = [
      { uid: 'b', x: 300, melee: true, def: { id: 'ban_cap_nhat_2' } },
      { uid: 'n', x: 300, melee: true, def: { id: 'nien_thu' } },
      { uid: 'o', x: 300, melee: true, def: { id: 'lu_bo' } }
    ];
    const { engine, calls } = fakeEngine();
    const sfx = new BattleSfx(content, { units }, engine);
    const ev = (unit: string, phase: number): SimEvent => ({ t: 'phase', time: 0, unit, phase });
    for (let p = 0; p <= 3; p++) sfx.event(ev('b', p));
    expect(calls).toEqual(['s2_bcn2_p0', 's2_bcn2_p1', 's2_bcn2_p2', 's2_bcn2_p3']);
    calls.length = 0;
    sfx.event(ev('n', 1));
    expect(calls).toEqual(['s2_nien_drum', 'boss_phase']);
    calls.length = 0;
    sfx.event(ev('o', 1));
    expect(calls).toEqual(['boss_phase']);
    // Săn Boss: tiếng pha do bossSfx, BattleSfx im.
    const boss = fakeEngine();
    new BattleSfx(content, { units, mode: 'boss' }, boss.engine).event(ev('b', 1));
    expect(boss.calls).toEqual([]);
  });

  it('tiếng riêng lúc ra đòn thay tiếng niệm chung, tiếng lúc chạm phát một lần cho cả chiêu', () => {
    const units = [{ uid: 'a', x: 100, melee: false, def: { id: 'thai_bach_kim_tinh' } }, { uid: 't1', x: 400, melee: true }, { uid: 't2', x: 420, melee: true }];
    const { engine, calls } = fakeEngine();
    const sfx = new BattleSfx(content, { units }, engine);
    sfx.event({ t: 'attack', time: 0, actor: 'a', skill: 'tbk_basic', ult: false, target: 't1', windup: 0.3 });
    expect(calls).toEqual(['s2_tbk_tap']);
    calls.length = 0;
    sfx.event({ t: 'attack', time: 0, actor: 'a', skill: 'tbk_ult', ult: true, target: null, windup: 0.5 });
    expect(calls).toEqual(['s2_tbk_letter']);
    calls.length = 0;
    sfx.event({ t: 'impact', time: 0, actor: 'a', skill: 'tbk_ult', ult: true, hits: [{ target: 't1', kind: 'buff' }, { target: 't2', kind: 'buff' }] } as unknown as SimEvent);
    expect(calls.filter(c => c === 's2_tbk_stamp').length).toBe(1);
    // Chiêu không có trong bảng: như cũ.
    calls.length = 0;
    sfx.event({ t: 'attack', time: 0, actor: 'a', skill: 'glu_basic', ult: false, target: 't1', windup: 0.3 });
    expect(calls.every(c => !c.startsWith('s2_'))).toBe(true);
  });

  it('không truyền nhạc thì phát "battle" như trước', () => {
    const { engine, music } = fakeEngine();
    new BattleSfx(content, { units: [] }, engine);
    expect(music).toEqual(['battle']);
  });
});

describe('lễ Ông Táo và Gỡ Quảng Cáo', () => {
  it('mọi hàm gọi đúng âm, mốc lớn hạ nhạc', () => {
    const calls: string[] = [];
    const ducks: number[] = [];
    const real = audio.play.bind(audio), duck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = (db: number) => { ducks.push(db); };
    try {
      ongTaoSfx.open(); ongTaoSfx.coin(); ongTaoSfx.page(); ongTaoSfx.send();
      adStuntSfx.popup(); adStuntSfx.later(); adStuntSfx.tear(); adStuntSfx.clear();
    } finally { audio.play = real; audio.duckMusic = duck; }
    expect(calls).toEqual(['s2_ot_open', 's2_ot_coin', 's2_ot_page', 's2_ot_send', 's2_ad_popup', 's2_ad_later', 's2_ad_tear', 's2_ad_clear']);
    expect(ducks).toEqual([-6, -8]);
    const le = SOUND_IDS.filter(id => SOUNDS[id].group === 's2le');
    expect([...le].sort()).toEqual([...calls].sort());
  });
});
