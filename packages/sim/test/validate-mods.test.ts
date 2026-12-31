// Ghép: kiểm dữ liệu luật boss đổi giữa trận (BossPhase.modifiers, HeroDef.startModifiers) trong validateContent.
import { describe, expect, it } from 'vitest';
import { MODIFIER_KINDS, validateContent, validatePhaseModifier } from '../src';
import type { Content, Effect, HeroDef, PhaseModifier, SkillDef } from '../src';

const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });
const boss = (over: Partial<HeroDef>): HeroDef => ({
  id: 'boss', name: 'boss', title: '', faction: 'quai', role: 'tank', rarity: 'SR', tint: '#ffffff', quote: '', monster: true,
  base: { hp: 9000, atk: 380, def: 200, spd: 90, crit: 0.1, dodge: 0.05, rageGain: 1 },
  basic: skill('boss_b', [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill('boss_u', [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});
const contentOf = (h: HeroDef): Content => ({
  heroes: { boss: h },
  factions: { quai: { id: 'quai', name: 'Quái', color: '#888888', beats: 'quai' } },
  formations: [],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
    starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
    rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
    transcendMult: [1, 1.12],
    levelStatRate: 0.085,
    critPerStar: 0.005,
    dodgePerStar: 0.005,
    awakenStatRate: 0.1
  }
});

// Kit kiểu Bản Cập Nhật 2: đủ dạng hợp lệ.
const GOOD: HeroDef = boss({
  startModifiers: [{ kind: 'ultLock', side: 0, until: 6 }],
  startPhase: { name: 'Đang Tải 99%' },
  phases: [
    { hpBelow: 0.75, modifiers: [{ kind: 'ultPower', side: 0, pct: -0.25, duration: 12 }] },
    { hpBelow: 0.5, modifiers: [{ kind: 'hazard', every: 3, pct: 0.02 }, { kind: 'escalate', side: 1, every: 4, stat: 'atk', value: 0.04 }] },
    { hpBelow: 0.25, clearModifiers: true, modifiers: [{ kind: 'noHeal', duration: 8 }] }
  ]
});

describe('validatePhaseModifier', () => {
  it('mọi loại luật đúng dạng không lỗi', () => {
    const ok: PhaseModifier[] = [
      { kind: 'stat', side: 1, stat: 'atk', value: 0.2, duration: 10 },
      { kind: 'noHeal' },
      { kind: 'ragePulse', side: 1, every: 5, value: 20 },
      { kind: 'slowZone', x: 0.5, y: 0.5, r: 0.2, pct: 0.3 },
      { kind: 'rowSlow', side: 0, row: 2, pct: 0.25 },
      { kind: 'ultPower', side: 0, pct: -0.3 },
      { kind: 'thorns', side: 1, pct: 0.2 },
      { kind: 'escalate', side: 1, every: 4, stat: 'def', value: -0.05 },
      { kind: 'hazard', side: 0, every: 3, pct: 0.02 },
      { kind: 'ultLock', side: 0, until: 5 }
    ];
    expect(ok.map(m => m.kind).sort()).toEqual([...MODIFIER_KINDS].sort());
    for (const m of ok) expect(validatePhaseModifier('x', m)).toEqual([]);
  });

  it('bắt kind lạ, side sai, duration không dương, số hỏng', () => {
    const errs = (m: unknown) => validatePhaseModifier('x', m as PhaseModifier).join('\n');
    expect(errs({ kind: 'teleport' })).toContain('luật lạ teleport');
    expect(errs({ kind: 'stat', side: 2, stat: 'atk', value: 0.2 })).toContain('side 0 hoặc 1');
    expect(errs({ kind: 'ultLock', until: 5 })).toContain('side 0 hoặc 1');
    expect(errs({ kind: 'noHeal', duration: 0 })).toContain('duration dương');
    expect(errs({ kind: 'noHeal', duration: -3 })).toContain('duration dương');
    expect(errs({ kind: 'noHeal', duration: Number.NaN })).toContain('duration dương');
    expect(errs({ kind: 'hazard', every: 0, pct: 0.02 })).toContain('every dương');
    expect(errs({ kind: 'hazard', every: 3, pct: 1.5 })).toContain('pct trong (0, 1)');
    expect(errs({ kind: 'ultPower', side: 0, pct: -1 })).toContain('pct trong (-1, 3]');
    expect(errs({ kind: 'stat', side: 0, stat: 'mana', value: 0.1 })).toContain('chỉ số lạ mana');
    expect(errs({ kind: 'escalate', side: 1, every: 4, stat: 'atk', value: Number.POSITIVE_INFINITY })).toContain('value khác 0');
    expect(errs({ kind: 'ultLock', side: 0, until: 0 })).toContain('until dương');
    expect(errs({ kind: 'slowZone', x: 'a', y: 0.5, r: 0.2, pct: 0.3 })).toContain('slowZone');
  });
});

describe('validateContent kiểm luật boss đổi giữa trận', () => {
  it('kit kiểu Bản Cập Nhật 2 hợp lệ', () => {
    expect(validateContent(contentOf(GOOD))).toEqual([]);
  });

  it('báo lỗi ở startModifiers và modifiers từng pha, kèm vị trí', () => {
    const bad = boss({
      startModifiers: [{ kind: 'ultLock', side: 0, until: 6 }, { kind: 'ultLock', side: 3 as 0, until: 6 }],
      phases: [
        { hpBelow: 0.6, modifiers: [{ kind: 'noHeal', duration: 0 }] },
        { hpBelow: 0.3, clearModifiers: 'yes' as unknown as boolean, modifiers: [{ kind: 'bogus' } as unknown as PhaseModifier] }
      ]
    });
    const errs = validateContent(contentOf(bad));
    expect(errs).toContain('boss: startModifiers[1]: ultLock cần side 0 hoặc 1');
    expect(errs).toContain('boss: pha 1 modifiers[0]: noHeal cần duration dương');
    expect(errs).toContain('boss: pha 2 modifiers[0]: luật lạ bogus');
    expect(errs).toContain('boss: pha 2 clearModifiers phải là true hoặc false');
    expect(errs).toHaveLength(4);
  });
});
