// Chuỗi động tác của tướng SSR và UR: tuyệt kỹ và chiêu Siêu Việt (Thiên Mệnh với UR) mỗi chiêu một chuỗi
// riêng của tướng, nhiều nhịp, khớp đà của sim, đuôi vừa khoảng trống trước đòn kế tiếp, kết thúc về tư thế nghỉ. Trang phục
// có khóa anim riêng cho hai chiêu này cũng phải trỏ tới chuỗi.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { heroes } from '@nxt/data';
import { DEFAULT_CAST, isMelee } from '@nxt/sim';
import type { AnimDef } from './types';
import { ANIMS, type AnimName } from './anims';
import tamquoc from '../vfx/skills/tamquoc.json';
import thanma from '../vfx/skills/thanma.json';
import luongson from '../vfx/skills/luongson.json';
import giangho from '../vfx/skills/giangho.json';
import datviet from '../vfx/skills/datviet.json';

type SkillFile = { skills: Record<string, { anim?: string }> };
const VFX: Record<string, { anim?: string }> = Object.assign(
  {}, ...[tamquoc, thanma, luongson, giangho, datviet].map(f => (f as unknown as SkillFile).skills)
);

/** Đà của sim chưa ghi cast (packages/sim/src/battle/constants.ts DEFAULT_CAST.ult). */
const DEFAULT_ULT_CAST = 0.5;
/** Phần trước hit chạy nhanh hơn thật tối đa chừng này (hit / cast). */
const PRE_SPEED = [0.85, 1.6] as const;
/** Đuôi sau hit (giây thật): đủ chỗ cho nhịp sau, không quá khoảng trống trước đòn kế tiếp. */
const TAIL = { min: 0.55, ult: 1.2, tc: 1.05 } as const;
/** Số nhát phụ tối thiểu (AnimDef.beats, ngoài hit). */
const MIN_BEATS = { SSR: 1, UR: 2 } as const;

const animOf = (s: { id: string; anim?: string }): string | undefined => {
  const v = VFX[s.id]?.anim;
  if (v && v in ANIMS) return v;
  return s.anim;
};

interface Row { hero: string; rarity: 'SSR' | 'UR'; kind: 'ult' | 'tc'; skill: string; cast: number; anim: string }
const rows: Row[] = [];
/** Đòn thường của tướng SSR, UR: ba kiểu luân phiên. */
interface BasicRow { hero: string; skill: string; cast: number; anim: string }
const basics: BasicRow[] = [];
const usedBy = new Map<string, Set<string>>();
for (const h of Object.values(heroes)) {
  for (const s of [h.basic, h.ultimate, h.transcend, ...(h.phases ?? []).flatMap(p => [p.basic, p.ultimate])]) {
    const a = s && animOf(s);
    if (a) (usedBy.get(a) ?? usedBy.set(a, new Set()).get(a)!).add(h.id);
  }
  if (h.monster || (h.rarity !== 'SSR' && h.rarity !== 'UR')) continue;
  basics.push({ hero: h.id, skill: h.basic.id, cast: h.basic.cast ?? (isMelee(h) ? DEFAULT_CAST.melee : DEFAULT_CAST.ranged), anim: animOf(h.basic) ?? '' });
  for (const [kind, s] of [['ult', h.ultimate], ['tc', h.transcend]] as const) {
    if (!s) continue;
    rows.push({ hero: h.id, rarity: h.rarity, kind, skill: s.id, cast: s.cast ?? DEFAULT_ULT_CAST, anim: animOf(s) ?? '' });
  }
}

/** Giá trị nghỉ của một kênh (khóa cuối phải về đây; rot, spin về bội của 360). */
function restOk(chan: string, v: number): boolean {
  if (chan === 'sx' || chan === 'sy') return Math.abs(v - 1) < 1e-6;
  if (chan === 'rot' || chan === 'spin') return Math.abs(((v % 360) + 360) % 360) < 1e-6 || Math.abs((((v % 360) + 360) % 360) - 360) < 1e-6;
  if (chan === 'bend') return true;   // khóa cuối của bend bị thay bằng độ gập lúc nghỉ của tướng
  return Math.abs(v) < 1e-6;
}

function endsAtRest(a: AnimDef): string[] {
  const bad: string[] = [];
  const check = (label: string, chan: string, keys: { t: number; v: number }[] | undefined) => {
    if (!keys?.length) return;
    if (keys[0]!.t !== 0) bad.push(`${label} khóa đầu không ở 0`);
    for (let i = 1; i < keys.length; i++) if (keys[i]!.t < keys[i - 1]!.t) bad.push(`${label} khóa lùi thời gian ở ${keys[i]!.t}`);
    const last = keys[keys.length - 1]!;
    if (last.t > a.duration + 1e-6) bad.push(`${label} khóa cuối ${last.t} quá duration ${a.duration}`);
    if (!restOk(chan, last.v)) bad.push(`${label} không về nghỉ (${last.v})`);
  };
  for (const [bone, ch] of Object.entries(a.bones)) for (const [chan, keys] of Object.entries(ch ?? {})) check(`${bone}.${chan}`, chan, keys);
  check('grip2', 'grip2', a.grip2);
  check('nock', 'nock', a.nock);
  check('pull', 'pull', a.pull);
  return bad;
}

describe('chuỗi động tác SSR, UR', () => {
  it('có đủ hai chiêu cho mọi tướng SSR, UR (không tính quái)', () => {
    expect(rows.length).toBeGreaterThanOrEqual(70);
  });

  it.each(rows.map(r => [`${r.hero} ${r.kind}`, r] as const))('%s là chuỗi riêng, khớp đà, đủ nhịp, về nghỉ', (_, r) => {
    const a = ANIMS[r.anim as AnimName] as AnimDef | undefined;
    expect(a, `${r.skill}: anim ${r.anim} không có trong ANIMS`).toBeDefined();
    if (!a) return;
    expect(a.chain, `${r.anim}: thiếu chain: true`).toBe(true);
    expect(a.loop).toBe(false);
    expect(a.hit, `${r.anim}: thiếu hit`).toBeDefined();
    const hit = a.hit!;
    // Riêng của tướng: không tướng nào khác (kể cả quái) dùng chung animation này.
    const users = [...(usedBy.get(r.anim) ?? [])].filter(id => id !== r.hero);
    expect(users, `${r.anim} dùng chung với ${users.join(', ')}`).toEqual([]);
    const ratio = hit / r.cast;
    expect(ratio, `${r.anim}: hit ${hit} so với cast ${r.cast}`).toBeGreaterThanOrEqual(PRE_SPEED[0]);
    expect(ratio, `${r.anim}: hit ${hit} so với cast ${r.cast}`).toBeLessThanOrEqual(PRE_SPEED[1]);
    const tail = a.duration - hit;
    expect(tail, `${r.anim}: đuôi ${tail.toFixed(2)} giây`).toBeGreaterThanOrEqual(TAIL.min);
    expect(tail, `${r.anim}: đuôi ${tail.toFixed(2)} giây`).toBeLessThanOrEqual(TAIL[r.kind] + 1e-6);
    const beats = a.beats ?? [];
    expect(beats.length, `${r.anim}: cần ít nhất ${MIN_BEATS[r.rarity]} nhát phụ`).toBeGreaterThanOrEqual(MIN_BEATS[r.rarity]);
    for (let i = 0; i < beats.length; i++) {
      expect(beats[i]!, `${r.anim}: nhịp ${i}`).toBeGreaterThan(0);
      expect(beats[i]!, `${r.anim}: nhịp ${i}`).toBeLessThan(a.duration);
      expect(Math.abs(beats[i]! - hit), `${r.anim}: nhịp ${i} trùng hit`).toBeGreaterThan(0.05);
      if (i) expect(beats[i]!, `${r.anim}: nhịp không tăng dần`).toBeGreaterThan(beats[i - 1]!);
    }
    expect(endsAtRest(a), r.anim).toEqual([]);
  });

  it('tuyệt kỹ và chiêu Siêu Việt của một tướng là hai chuỗi khác nhau', () => {
    const by = new Map<string, Row[]>();
    for (const r of rows) (by.get(r.hero) ?? by.set(r.hero, []).get(r.hero)!).push(r);
    for (const [hero, rs] of by) if (rs.length === 2) expect(rs[0]!.anim, hero).not.toBe(rs[1]!.anim);
  });

  it('trang phục ghi anim cho tuyệt kỹ, Siêu Việt thì cũng là chuỗi', () => {
    const own = new Map(rows.map(r => [r.skill, r]));
    const dir = fileURLToPath(new URL('../vfx/skills/skins/', import.meta.url));
    for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
      const d = JSON.parse(readFileSync(dir + f, 'utf8')) as SkillFile;
      for (const [key, s] of Object.entries(d.skills ?? {})) {
        const r = own.get(key.split('@')[0]!);
        if (!r || !s.anim) continue;
        expect((ANIMS[s.anim as AnimName] as AnimDef | undefined)?.chain, `${f} ${key}: anim ${s.anim}`).toBe(true);
      }
    }
  });
});

/** Đòn thường: phần trước hit chạy nhanh hơn thật tối đa chừng này; cả đòn (giây thật) không dài hơn khoảng giữa hai đòn. */
const BASIC_PRE = [0.85, 2.2] as const;
const BASIC_REAL_MAX = 0.95;

describe('đòn thường SSR, UR ba kiểu', () => {
  it('đủ tướng', () => { expect(basics.length).toBeGreaterThanOrEqual(39); });

  it.each(basics.map(b => [b.hero, b] as const))('%s có ba kiểu riêng, khớp đà, về nghỉ', (_, b) => {
    const a = ANIMS[b.anim as AnimName] as AnimDef | undefined;
    expect(a, `${b.skill}: anim ${b.anim} không có trong ANIMS`).toBeDefined();
    if (!a) return;
    const users = [...(usedBy.get(b.anim) ?? [])].filter(id => id !== b.hero);
    expect(users, `${b.anim} dùng chung với ${users.join(', ')}`).toEqual([]);
    expect(a.alts?.length, `${b.anim}: cần đúng 2 kiểu phụ (alts)`).toBe(2);
    const names = [b.anim, ...(a.alts ?? [])];
    expect(new Set(names).size, `${b.anim}: ba kiểu phải khác tên`).toBe(3);
    for (const n of names) {
      const v = ANIMS[n as AnimName] as AnimDef | undefined;
      expect(v, `${n} không có trong ANIMS`).toBeDefined();
      if (!v) continue;
      if (n !== b.anim) {
        expect(v.alts, `${n}: kiểu phụ không khai alts`).toBeUndefined();
        expect([...(usedBy.get(n) ?? [])], `${n}: kiểu phụ không gán thẳng cho chiêu nào`).toEqual([]);
      }
      expect(v.chain, `${n}: đòn thường không phải chuỗi`).toBeFalsy();
      expect(v.loop).toBe(false);
      expect(v.hit, `${n}: thiếu hit`).toBeDefined();
      const ratio = v.hit! / b.cast;
      expect(ratio, `${n}: hit ${v.hit} so với cast ${b.cast}`).toBeGreaterThanOrEqual(BASIC_PRE[0]);
      expect(ratio, `${n}: hit ${v.hit} so với cast ${b.cast}`).toBeLessThanOrEqual(BASIC_PRE[1]);
      const real = v.duration * b.cast / v.hit!;
      expect(real, `${n}: dài ${real.toFixed(2)} giây thật`).toBeLessThanOrEqual(BASIC_REAL_MAX);
      expect(endsAtRest(v), n).toEqual([]);
    }
  });

  it('trang phục ghi anim cho đòn thường thì cũng là bộ ba kiểu', () => {
    const own = new Map(basics.map(b => [b.skill, b]));
    const dir = fileURLToPath(new URL('../vfx/skills/skins/', import.meta.url));
    for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
      const d = JSON.parse(readFileSync(dir + f, 'utf8')) as SkillFile;
      for (const [key, s] of Object.entries(d.skills ?? {})) {
        if (!own.has(key.split('@')[0]!) || !s.anim) continue;
        expect((ANIMS[s.anim as AnimName] as AnimDef | undefined)?.alts?.length, `${f} ${key}: anim ${s.anim}`).toBe(2);
      }
    }
  });
});
