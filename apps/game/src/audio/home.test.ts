// Soát tiếng màn Nhà Sơn Thủy, màn chào, Bảng thông báo (home.ts) và hai bài nhạc mới: kế hoạch thuần, mức to cân với tiếng UI,
// ghim mỗi công trình một nốt ngũ cung, nhạc không trống và đủ nhạc cụ, setVolumes đọc đúng Settings của save.
import { describe, expect, it, vi } from 'vitest';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS, GEN_ORDER } from './sounds';
import type { SoundId } from './sounds';
import { audio } from './engine';
import { SR } from './dsp';
import { SONGS } from './music';
import {
  HOME_DUCK, HOME_PLANS, homePlan, homeSfx, musicForScreen, noticeSfx, PIN_STEPS, pinPlan, titleSfx
} from './home';
import type { HomeCue } from './home';

const lens = new Map<SoundId, number>();
const len = (id: SoundId) => {
  if (!lens.has(id)) lens.set(id, generate(id).data[0]!.length / SR);
  return lens.get(id)!;
};
const DRUMS: SoundId[] = ['inst_kick', 'inst_snare', 'inst_clap', 'inst_hat', 'inst_ohat', 'inst_taiko', 'inst_bass', 'inst_crackle'];

describe('tiếng màn Nhà, màn chào, Bảng thông báo', () => {
  it('ghim: mỗi công trình một nốt ngũ cung cố định, không quá 9 nửa cung', () => {
    expect(pinPlan()).toEqual([{ id: 'hm_pin', rate: 1, at: 0 }]);
    expect(pinPlan('chieu_mo')).toEqual(pinPlan('chieu_mo'));
    const ids = ['campaign', 'summon', 'heroes', 'shop', 'dungeon', 'tower', 'arena', 'gate', 'boss', 'expedition', 'mail', 'quests'];
    const rates = new Set(ids.map(id => pinPlan(id)[0]!.rate));
    expect(rates.size).toBeGreaterThanOrEqual(3);
    const allowed = PIN_STEPS.map(n => 2 ** (n / 12));
    for (const r of rates) {
      expect(allowed.some(a => Math.abs(a - r) < 1e-9)).toBe(true);
      expect(r).toBeLessThanOrEqual(2 ** (9 / 12) + 1e-9);
    }
  });

  it('tiếng ngắn gọn, sương tan và Vào game dài nhất mà vẫn dưới 3,1 giây (tính cả đuôi vang)', () => {
    expect(len('hm_pin')).toBeLessThan(0.9);
    expect(len('hm_locked')).toBeLessThan(1.1);
    expect(len('nt_tab')).toBeLessThan(0.5);
    expect(len('nt_open')).toBeLessThan(1.3);
    expect(len('nt_close')).toBeLessThan(0.8);
    expect(len('hm_unlock_pop')).toBeLessThan(1.5);
    expect(len('tt_tap')).toBeLessThan(2.1);
    expect(len('hm_mist')).toBeLessThan(3.1);
    expect(len('tt_start')).toBeLessThan(3);
    // Kế hoạch trả bản sao.
    homePlan('pin')[0]!.at = 9;
    expect(HOME_PLANS.pin[0]!.at).toBe(0);
    // Hạ nhạc nông, Vào game sâu nhất.
    for (const d of Object.values(HOME_DUCK)) expect(d![0]).toBeGreaterThanOrEqual(-4);
    expect(HOME_DUCK.titleStart![0]).toBeLessThanOrEqual(HOME_DUCK.unlock![0]);
  });

  it('mức to cân với tiếng UI, tiếng chạm lặp nhỏ hơn tiếng mốc, không tự hạ nhạc', () => {
    const group = SOUND_IDS.filter(i => SOUNDS[i].group === 'home');
    for (const id of group) {
      const m = SOUNDS[id];
      expect(m.db, id).toBeGreaterThanOrEqual(SOUNDS.ui_click.db);
      expect(m.db, id).toBeLessThanOrEqual(SOUNDS.ui_reward.db + 1);
      expect(m.pri, id).toBeLessThan(9);
      expect('follow' in m ? m.follow : undefined, id).toBeUndefined();
    }
    expect(SOUNDS.hm_pin.db).toBeLessThan(SOUNDS.hm_mist.db);
    expect(SOUNDS.nt_tab.db).toBeLessThan(SOUNDS.nt_open.db);
    // Màn chào mở đầu tiên: nhạc cụ và tiếng màn chào sinh ngay sau âm giao diện.
    const first = GEN_ORDER.indexOf('hit_slash');
    for (const id of [...SONGS.title.needs, ...SONGS.home.needs, 'tt_tap', 'tt_start', 'nt_open'] as SoundId[]) {
      expect(GEN_ORDER.indexOf(id), id).toBeLessThan(first);
    }
  });

  it('nhạc màn Nhà và màn chào: không trống, đủ nhạc cụ, chậm, nốt ngân không vượt mẫu', () => {
    for (const t of ['home', 'title'] as const) {
      const song = SONGS[t];
      for (const n of song.needs) {
        expect(SOUNDS[n].group, `${t} ${n}`).toBe('inst');
        expect(DRUMS, `${t} ${n}`).not.toContain(n);
      }
      expect(song.needs).toContain('inst_sao');
      expect(song.needs).toContain('inst_chime');
      expect(song.needs).toContain('inst_drone');
      expect(song.bed?.inst).toBe('inst_wind');
      expect(song.stepSec * 4).toBeGreaterThan(60 / 70);
      // Nốt giữ (nền ngân, sáo) không dài hơn mẫu đã đổi cao độ quá nửa giây.
      for (const sec of song.sections) for (const notes of sec) for (const n of notes) {
        if (!n.steps) continue;
        const sample = len(n.inst) / n.rate;
        expect(n.steps * song.stepSec, `${t} ${n.inst} ${n.rate}`).toBeLessThan(sample + 0.5);
      }
    }
    expect(musicForScreen('title')).toBe('title');
    expect(musicForScreen('home')).toBe('home');
    expect(musicForScreen('shop')).toBe('home');
    expect(musicForScreen('battle')).toBeNull();
  });

  it('setVolumes đọc Settings 0..1 của save: 1 là mức phối gốc, 0 là tắt', () => {
    const before = { ...audio.settings };
    try {
      audio.setVolumes(1, 1);
      expect(audio.settings).toMatchObject({ music: true, sfx: true, musicVol: 0.6, sfxVol: 0.9 });
      audio.setVolumes(0.5, 0);
      expect(audio.settings.music).toBe(true);
      expect(audio.settings.musicVol).toBeCloseTo(0.3);
      expect(audio.settings.sfx).toBe(false);
      expect(audio.settings.sfxVol).toBeCloseTo(0.9);
      audio.setVolumes(0, 2);
      expect(audio.settings.music).toBe(false);
      expect(audio.settings.sfxVol).toBeCloseTo(0.9);
      // Không đổi thì không báo người nghe.
      const fn = vi.fn();
      const off = audio.subscribe(fn);
      audio.setVolumes(0, 1);
      off();
      expect(fn).not.toHaveBeenCalled();
    } finally { audio.setSettings(before); }
  });

  it('đủ id, mọi hàm trỏ tới âm có thật đúng thứ tự, hạ nhạc đúng chỗ', () => {
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'home').sort()).toEqual(
      ['hm_pin', 'hm_locked', 'hm_unlock_pop', 'hm_mist', 'nt_open', 'nt_close', 'nt_tab', 'tt_tap', 'tt_start'].sort()
    );
    for (const c of Object.keys(HOME_PLANS) as HomeCue[]) for (const s of homePlan(c)) expect(SOUNDS[s.id], s.id).toBeDefined();
    const calls: string[] = [];
    const ducks: number[] = [];
    const real = audio.play.bind(audio), realDuck = audio.duckMusic.bind(audio);
    audio.play = ((id: string) => { calls.push(id); return true; }) as typeof audio.play;
    audio.duckMusic = (db: number) => { ducks.push(db); };
    try {
      homeSfx.pin('summon'); homeSfx.locked(); homeSfx.unlockPopup(); homeSfx.unlock();
      titleSfx.tap(); titleSfx.start();
      noticeSfx.open(); noticeSfx.tab(); noticeSfx.close();
    } finally { audio.play = real; audio.duckMusic = realDuck; }
    expect(calls).toEqual(['hm_pin', 'hm_locked', 'hm_unlock_pop', 'hm_mist', 'tt_tap', 'tt_start', 'nt_open', 'nt_tab', 'nt_close']);
    expect(ducks).toEqual([-2, -3, -4]);
  });
});
