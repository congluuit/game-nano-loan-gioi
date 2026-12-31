import type { Content, Effect, PassiveEffect, PhaseModifier, SkillDef, StatKey } from './types';
import { MODIFIER_KINDS } from './types';
import { PET_EFFECTS, PET_TARGETS } from './battle/pet';

/**
 * Lỗi của một dãy hiệu ứng (chiêu hoặc nội tại). where là tiền tố của câu báo lỗi. appended: dãy nối sau hiệu ứng của chiêu
 * (skillMod), 'prev' ở hiệu ứng đầu là mục tiêu của hiệu ứng cuối của chiêu nên hợp lệ.
 */
export function validateEffects(where: string, effects: readonly Effect[], c: Content, appended = false): string[] {
  const errs: string[] = [];
  effects.forEach((e: Effect, i) => {
    if (i === 0 && !appended && 'target' in e && e.target === 'prev') errs.push(`${where} dùng 'prev' ở hiệu ứng đầu`);
    if (e.kind === 'damage' && e.mult <= 0) errs.push(`${where} hệ số sát thương phải dương`);
    if (e.kind === 'control' && (e.chance <= 0 || e.chance > 1)) errs.push(`${where} tỷ lệ khống chế sai`);
    if (e.kind === 'charm' && e.chance !== undefined && (e.chance <= 0 || e.chance > 1)) errs.push(`${where} tỷ lệ mê hoặc sai`);
    if ('seconds' in e && !(e.seconds > 0)) errs.push(`${where} ${e.kind} cần seconds dương`);
    if ((e.kind === 'dot' || e.kind === 'slow' || e.kind === 'lifesteal' || e.kind === 'markTarget') && !(e.pct > 0)) errs.push(`${where} ${e.kind} cần pct dương`);
    if (e.kind === 'shield' && !(e.mult! > 0 || e.pctMaxHp! > 0 || e.perHit! > 0)) errs.push(`${where} khiên cần mult, pctMaxHp hoặc perHit`);
    // Khiên theo số địch trúng không quá 20% máu tối đa mỗi địch.
    if (e.kind === 'shield' && e.perHit !== undefined && !(e.perHit > 0 && e.perHit <= 0.2)) errs.push(`${where} khiên perHit cần trong (0, 0,2]`);
    if (e.kind === 'summon' && !c.heroes[e.heroId]) errs.push(`${where} triệu hồi tướng lạ ${e.heroId}`);
    if (e.kind === 'decoy' && !(e.hpPct > 0)) errs.push(`${where} bù nhìn cần hpPct dương`);
    if (e.kind === 'multiRevive' && !(e.count >= 1 && e.hpPct > 0)) errs.push(`${where} hồi sinh cần count, hpPct`);
    if (e.kind === 'damage' && e.perFoe !== undefined && !(e.perFoe > 0 && e.perFoe <= 0.5)) errs.push(`${where} perFoe cần trong (0, 0,5]`);
    if (e.kind === 'chainDamage') {
      if (!(e.mult > 0)) errs.push(`${where} chainDamage cần mult dương`);
      if (!(Number.isInteger(e.jumps) && e.jumps >= 1 && e.jumps <= 8)) errs.push(`${where} chainDamage cần jumps nguyên từ 1 tới 8`);
      if (e.growth !== undefined && !(e.growth >= 0 && e.growth <= 1)) errs.push(`${where} chainDamage cần growth trong [0, 1]`);
      if (e.radius !== undefined && !(e.radius > 0)) errs.push(`${where} chainDamage cần radius dương`);
    }
    if (e.kind === 'copyLastUlt') {
      if (!(e.mult > 0 && e.mult <= 2)) errs.push(`${where} copyLastUlt cần mult trong (0, 2]`);
      if (e.fallback !== undefined && !c.heroes[e.fallback]?.ultimate) errs.push(`${where} copyLastUlt fallback ${e.fallback} không có tuyệt kỹ`);
    }
    if (e.kind === 'detonateBrands' && !(e.mult > 0)) errs.push(`${where} detonateBrands cần mult dương`);
    if (e.kind === 'stealBuff' && e.count !== undefined && !(Number.isInteger(e.count) && e.count >= 1)) errs.push(`${where} stealBuff cần count nguyên dương`);
    if (e.kind === 'pull' && e.distance !== undefined && !(e.distance > 0)) errs.push(`${where} pull cần distance dương`);
    // Mùa 2 (kit-that).
    if (e.kind === 'heal' && e.pctMissingHp !== undefined && !(e.pctMissingHp > 0 && e.pctMissingHp <= 0.5)) errs.push(`${where} pctMissingHp cần trong (0, 0,5]`);
    if (e.kind === 'channel') {
      if (!(e.every >= 0.2 && e.every <= 10)) errs.push(`${where} channel cần every trong [0,2, 10]`);
      if (!(Number.isInteger(e.count) && e.count >= 1 && e.count <= 20)) errs.push(`${where} channel cần count nguyên từ 1 tới 20`);
      if (e.first !== undefined && !(e.first >= 0 && e.first <= 10)) errs.push(`${where} channel cần first trong [0, 10]`);
      if (!e.effects.length) errs.push(`${where} channel không có hiệu ứng`);
      if (e.effects.some(x => x.kind === 'channel' || x.kind === 'ledger')) errs.push(`${where} channel không lồng channel, ledger`);
      errs.push(...validateEffects(`${where} channel`, e.effects, c));
    }
    if (e.kind === 'ledger' && !(e.pct > 0 && e.pct <= 1)) errs.push(`${where} ledger cần pct trong (0, 1]`);
    // Nhóm kit.
    if (e.kind === 'damage' && e.beat !== undefined && !(e.beat > 0 && e.beat <= 1)) errs.push(`${where} damage beat cần trong (0, 1]`);
    if (e.kind === 'summon' && e.rage !== undefined && !(e.rage >= 0 && e.rage <= 100)) errs.push(`${where} summon rage cần trong [0, 100]`);
    if (e.kind === 'dashThrough') {
      if (e.beyond !== undefined && !(e.beyond >= 0 && e.beyond <= 300)) errs.push(`${where} dashThrough beyond cần trong [0, 300]`);
      if (e.width !== undefined && !(e.width > 0 && e.width <= 200)) errs.push(`${where} dashThrough width cần trong (0, 200]`);
      if (e.target === 'prev' || e.target === 'self') errs.push(`${where} dashThrough cần luật mục tiêu là địch`);
    }
  });
  return errs;
}

/**
 * Lỗi của một nội tại. where là tiền tố (id tướng, hoặc id bộ trang bị khi kiểm nội tại bộ 4 món), dùng chung cho
 * validateContent và kiểm tra trang bị bên @nxt/data.
 */
export function validatePassive(where: string, p: PassiveEffect, c: Content): string[] {
  const errs: string[] = [];
  if ('effects' in p && p.kind !== 'skillMod') {
    if (!p.effects.length) errs.push(`${where}: nội tại ${p.kind} không có hiệu ứng`);
    errs.push(...validateEffects(`${where}: nội tại ${p.kind}`, p.effects, c));
  }
  // Bảo Vật: sửa chiêu cần ít nhất một trong mult, knockback, effects; hệ số dương.
  if (p.kind === 'skillMod') {
    if (p.mult === undefined && p.knockback === undefined && !p.effects?.length) errs.push(`${where}: skillMod không sửa gì`);
    if (p.mult !== undefined && !(p.mult > 0)) errs.push(`${where}: skillMod cần mult dương`);
    if (p.knockback !== undefined && !(p.knockback > 0)) errs.push(`${where}: skillMod cần knockback dương`);
    if (p.effects?.length) errs.push(...validateEffects(`${where}: skillMod`, p.effects, c, true));
  }
  if (p.kind === 'everyNSeconds' && !(p.seconds > 0)) errs.push(`${where}: everyNSeconds cần seconds dương`);
  if (p.kind === 'everyNSeconds' && p.chance !== undefined && !(p.chance > 0 && p.chance <= 1)) errs.push(`${where}: everyNSeconds cần chance trong (0, 1]`);
  if (p.kind === 'onHit' && p.every !== undefined && !(Number.isInteger(p.every) && p.every >= 2)) errs.push(`${where}: onHit cần every nguyên từ 2`);
  const bonusOk = (bs: readonly { value: number }[]) => bs.length > 0 && bs.every(x => Number.isFinite(x.value) && x.value !== 0 && Math.abs(x.value) <= 1);
  if (p.kind === 'delayedStart') {
    if (!(p.seconds > 0 && p.seconds <= 20)) errs.push(`${where}: delayedStart cần seconds trong (0, 20]`);
    if (!(p.reduce >= 0 && p.reduce < 1)) errs.push(`${where}: delayedStart cần reduce trong [0, 1)`);
    if (!bonusOk(p.bonus)) errs.push(`${where}: delayedStart cần bonus khác 0, tối đa 100%`);
  }
  if (p.kind === 'factionAllyStat') {
    if (p.faction !== undefined && !c.factions[p.faction]) errs.push(`${where}: factionAllyStat phe lạ ${p.faction}`);
    if (!bonusOk(p.bonus)) errs.push(`${where}: factionAllyStat cần bonus khác 0, tối đa 100%`);
  }
  if (p.kind === 'withAlly') {
    if (!c.heroes[p.heroId]) errs.push(`${where}: withAlly tướng lạ ${p.heroId}`);
    if (!bonusOk(p.bonus)) errs.push(`${where}: withAlly cần bonus khác 0, tối đa 100%`);
  }
  if (p.kind === 'allyKillStack' && p.max !== undefined && !(Number.isInteger(p.max) && p.max >= 1)) errs.push(`${where}: allyKillStack cần max nguyên dương`);
  if (p.kind === 'evadeFirstUlt' && p.count !== undefined && !(Number.isInteger(p.count) && p.count >= 1 && p.count <= 3)) errs.push(`${where}: evadeFirstUlt cần count từ 1 tới 3`);
  if (p.kind === 'lowRageBonus' && !(p.below > 0 && p.below <= 100 && p.value > 0 && p.value <= 1)) errs.push(`${where}: lowRageBonus cần below trong (0, 100], value trong (0, 1]`);
  if (p.kind === 'targetedLast' && !(p.seconds > 0 && p.seconds <= 30)) errs.push(`${where}: targetedLast cần seconds trong (0, 30]`);
  if (p.kind === 'rowBonus') {
    if (!p.rows.length) errs.push(`${where}: rowBonus không có hàng nào`);
    for (const r of p.rows) {
      if (![0, 1, 2].includes(r.row)) errs.push(`${where}: rowBonus hàng ${r.row} sai`);
      if (!bonusOk(r.bonus)) errs.push(`${where}: rowBonus cần bonus khác 0, tối đa 100%`);
      if (r.minAllies !== undefined && !(Number.isInteger(r.minAllies) && r.minAllies >= 1 && r.minAllies <= 2)) errs.push(`${where}: rowBonus minAllies cần 1 hoặc 2`);
    }
  }
  if (p.kind === 'focusFireBonus' && !(p.value > 0 && p.value <= 0.5)) errs.push(`${where}: focusFireBonus cần value trong (0, 0,5]`);
  if (p.kind === 'firstUltSooner') {
    const us = p.ultSeconds ?? 0;
    if (!(p.seconds >= 0 && p.seconds <= 6 && p.rage >= 0 && p.rage <= 50 && us >= 0 && us <= 6 && p.seconds + p.rage + us > 0)) {
      errs.push(`${where}: firstUltSooner cần seconds 0 tới 6, rage 0 tới 50, ultSeconds 0 tới 6`);
    }
  }
  if (p.kind === 'lowHp' && !(p.below > 0 && p.below < 1)) errs.push(`${where}: lowHp cần below trong (0, 1)`);
  if (p.kind === 'multiRevive' && !(p.times >= 1 && p.hpPct.length > 0 && p.hpPct.every(x => x > 0))) errs.push(`${where}: multiRevive cần times >= 1 và hpPct dương`);
  if (p.kind === 'columnAllyDamageShare' && !(p.pct > 0 && p.pct < 1)) errs.push(`${where}: columnAllyDamageShare cần pct trong (0, 1)`);
  // Bộ trang bị: chí mạng nhân thêm tối đa gấp đôi nữa, đòn thêm là xác suất.
  if (p.kind === 'critDamage' && !(p.value > 0 && p.value <= 1)) errs.push(`${where}: critDamage cần value trong (0, 1]`);
  if (p.kind === 'extraAttack' && !(p.chance > 0 && p.chance <= 1)) errs.push(`${where}: extraAttack cần chance trong (0, 1]`);
  // Mùa 2 (kit-that).
  if (p.kind === 'healPower') {
    if (!(p.value > 0 && p.value <= 1)) errs.push(`${where}: healPower cần value trong (0, 1]`);
    if (p.after !== undefined && !(p.after >= 0)) errs.push(`${where}: healPower cần after không âm`);
    if (p.below !== undefined && !(p.below > 0 && p.below < 1)) errs.push(`${where}: healPower cần below trong (0, 1)`);
  }
  if (p.kind === 'onFoeCharmed' && p.max !== undefined && !(Number.isInteger(p.max) && p.max >= 1)) errs.push(`${where}: onFoeCharmed cần max nguyên dương`);
  if (p.kind === 'charmedKillRage' && !(p.value > 0 && p.value <= 100)) errs.push(`${where}: charmedKillRage cần value trong (0, 100]`);
  if (p.kind === 'rampAtk' && p.perTarget && p.skipFirst) errs.push(`${where}: rampAtk perTarget không dùng cùng skipFirst`);
  if (p.kind === 'extraAttack' && p.every !== undefined && !(Number.isInteger(p.every) && p.every >= 2 && p.every <= 10)) errs.push(`${where}: extraAttack cần every nguyên từ 2 tới 10`);
  // Nhóm kit.
  if (p.kind === 'onAllyDeath' && p.max !== undefined && !(Number.isInteger(p.max) && p.max >= 1)) errs.push(`${where}: onAllyDeath cần max nguyên dương`);
  if (p.kind === 'critTakenReduce' && !(p.value > 0 && p.value <= 0.9)) errs.push(`${where}: critTakenReduce cần value trong (0, 0,9]`);
  if (p.kind === 'allyStat' && p.tag !== undefined && !p.tag) errs.push(`${where}: allyStat tag rỗng`);
  return errs;
}

const MOD_STATS: readonly StatKey[] = ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'];

/**
 * Lỗi của một luật boss thêm giữa trận (BossPhase.modifiers, HeroDef.startModifiers). kind thuộc MODIFIER_KINDS, side là 0
 * hoặc 1 (hazard được bỏ trống là cả hai phe), duration nếu có thì dương, mọi số hữu hạn và trong khoảng như luật trận gốc.
 */
export function validatePhaseModifier(where: string, m: PhaseModifier): string[] {
  const kind = (m as { kind: unknown }).kind;
  if (!MODIFIER_KINDS.includes(kind as PhaseModifier['kind'])) return [`${where}: luật lạ ${String(kind)}`];
  const errs: string[] = [];
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const sideOk = (s: unknown, optional = false) => (optional && s === undefined) || s === 0 || s === 1;
  const frac = (v: unknown) => num(v) && v > 0 && v < 1;
  const bad = (what: string) => errs.push(`${where}: ${m.kind} ${what}`);
  if (m.duration !== undefined && !(num(m.duration) && m.duration > 0)) bad('cần duration dương');
  switch (m.kind) {
    case 'stat':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (!MOD_STATS.includes(m.stat)) bad(`chỉ số lạ ${String(m.stat)}`);
      if (!(num(m.value) && m.value !== 0 && Math.abs(m.value) <= 3)) bad('cần value khác 0, tối đa 3');
      break;
    case 'noHeal': break;
    case 'ragePulse':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (!(num(m.every) && m.every > 0) || !(num(m.value) && m.value > 0)) bad('cần every, value dương');
      break;
    case 'slowZone':
      if (!num(m.x) || !num(m.y) || !(num(m.r) && m.r > 0) || !frac(m.pct)) bad('cần x, y, r dương, pct trong (0, 1)');
      break;
    case 'rowSlow':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (![0, 1, 2].includes(m.row) || !frac(m.pct)) bad('cần row 0 tới 2, pct trong (0, 1)');
      break;
    case 'ultPower':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (!(num(m.pct) && m.pct > -1 && m.pct !== 0 && m.pct <= 3)) bad('cần pct trong (-1, 3], khác 0');
      break;
    case 'thorns':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (!(num(m.pct) && m.pct > 0 && m.pct <= 1)) bad('cần pct trong (0, 1]');
      break;
    case 'escalate':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (!MOD_STATS.includes(m.stat)) bad(`chỉ số lạ ${String(m.stat)}`);
      if (!(num(m.every) && m.every > 0) || !(num(m.value) && m.value !== 0)) bad('cần every dương, value khác 0');
      break;
    case 'hazard':
      if (!sideOk(m.side, true)) bad('cần side 0, 1 hoặc bỏ trống');
      if (!(num(m.every) && m.every > 0) || !frac(m.pct)) bad('cần every dương, pct trong (0, 1)');
      break;
    case 'ultLock':
      if (!sideOk(m.side)) bad('cần side 0 hoặc 1');
      if (!(num(m.until) && m.until > 0)) bad('cần until dương');
      break;
  }
  return errs;
}

/** Kiểm tra dữ liệu nội dung. Trả về danh sách lỗi, rỗng nghĩa là hợp lệ. */
export function validateContent(c: Content): string[] {
  const errs: string[] = [];
  const skillIds = new Set<string>();
  const checkEffects = (where: string, effects: readonly Effect[]) => { errs.push(...validateEffects(where, effects, c)); };
  const checkSkill = (heroId: string, s: SkillDef) => {
    if (skillIds.has(s.id)) errs.push(`${heroId}: trùng id chiêu ${s.id}`);
    skillIds.add(s.id);
    if (!s.effects.length) errs.push(`${heroId}: chiêu ${s.id} không có hiệu ứng`);
    if (!/^#[0-9a-fA-F]{6}$/.test(s.color)) errs.push(`${heroId}: màu ${s.color} sai định dạng`);
    checkEffects(`${heroId}: ${s.id}`, s.effects);
    if (s.upgrade?.effects) checkEffects(`${heroId}: ${s.id} (nâng cấp)`, s.upgrade.effects);
  };
  const checkPassive = (heroId: string, p: PassiveEffect) => { errs.push(...validatePassive(heroId, p, c)); };
  for (const [id, h] of Object.entries(c.heroes)) {
    if (h.id !== id) errs.push(`Khóa ${id} khác id ${h.id}`);
    if (!c.factions[h.faction]) errs.push(`${id}: phe ${h.faction} không tồn tại`);
    if (h.base.hp <= 0 || h.base.atk <= 0) errs.push(`${id}: chỉ số cơ bản phải dương`);
    checkSkill(id, h.basic);
    if (h.ultimate) checkSkill(id, h.ultimate);
    // Kỹ năng theo bậc: tướng gacha R không có tuyệt kỹ, SR và SSR phải có. Quái, boss tùy dữ liệu.
    if (!h.monster && h.rarity === 'R' && h.ultimate) errs.push(`${id}: tướng R không có tuyệt kỹ`);
    if (!h.monster && h.rarity !== 'R' && !h.ultimate) errs.push(`${id}: tướng ${h.rarity} cần tuyệt kỹ`);
    // Chiêu Siêu Việt: tướng gacha SSR có. UR bắt buộc có, gọi là Chiêu Thiên Mệnh, dùng từ 1 sao.
    if (!h.monster && h.rarity === 'UR' && !h.transcend) errs.push(`${id}: tướng UR cần Chiêu Thiên Mệnh (trường transcend)`);
    if (h.transcend) {
      checkSkill(id, h.transcend);
      if (h.monster || (h.rarity !== 'SSR' && h.rarity !== 'UR')) errs.push(`${id}: chỉ tướng SSR, UR có chiêu Siêu Việt`);
      if (h.transcend.cooldown !== undefined && !(h.transcend.cooldown > 0)) errs.push(`${id}: chiêu Siêu Việt cần cooldown dương`);
      for (const p of h.transcend.passives ?? []) checkPassive(`${id} (Siêu Việt)`, p);
    }
    for (const p of [h.passive.effect, ...(h.passive.extra ?? []), ...(h.passive.awakened ? [h.passive.awakened.effect] : [])]) checkPassive(id, p);
    // Luật boss thêm lúc vào trận và khi vào pha (đổi luật giữa trận).
    (h.startModifiers ?? []).forEach((m, i) => errs.push(...validatePhaseModifier(`${id}: startModifiers[${i}]`, m)));
    let lastBelow = 1;
    for (const [pi, ph] of (h.phases ?? []).entries()) {
      if (!(ph.hpBelow > 0 && ph.hpBelow < lastBelow)) errs.push(`${id}: pha boss cần hpBelow giảm dần trong (0, 1)`);
      lastBelow = ph.hpBelow;
      (ph.modifiers ?? []).forEach((m, i) => errs.push(...validatePhaseModifier(`${id}: pha ${pi + 1} modifiers[${i}]`, m)));
      if (ph.clearModifiers !== undefined && typeof ph.clearModifiers !== 'boolean') errs.push(`${id}: pha ${pi + 1} clearModifiers phải là true hoặc false`);
      if (ph.basic) checkSkill(id, ph.basic);
      if (ph.ultimate) checkSkill(id, ph.ultimate);
    }
  }
  for (const f of Object.values(c.factions)) if (!c.factions[f.beats]) errs.push(`Phe ${f.id} khắc phe không tồn tại ${f.beats}`);
  // Thưởng phe: mốc tăng dần trong 2.5, bonus khác 0 và không quá 30% mỗi dòng.
  if (c.synergy) {
    const tiersOk = (where: string, tiers: readonly { n: number; bonus: readonly { value: number }[] }[]) => {
      if (!tiers.length) errs.push(`${where}: cần ít nhất một mốc`);
      tiers.forEach((t, i) => {
        if (!Number.isInteger(t.n) || t.n < 2 || t.n > 5) errs.push(`${where}: mốc ${t.n} cần trong 2..5`);
        if (i > 0 && t.n <= tiers[i - 1]!.n) errs.push(`${where}: mốc cần tăng dần`);
        if (!t.bonus.length || t.bonus.some(b => !Number.isFinite(b.value) || b.value === 0 || Math.abs(b.value) > 0.3)) errs.push(`${where}: mốc ${t.n} bonus cần khác 0, tối đa 30%`);
      });
    };
    for (const [f, d] of Object.entries(c.synergy.factions)) {
      if (!c.factions[f]) errs.push(`Thưởng phe có phe lạ ${f}`);
      tiersOk(`Thưởng phe ${f}`, d.tiers);
    }
    tiersOk('Liên Quân', c.synergy.mixed.tiers);
  }
  for (const f of c.formations) {
    for (const s of f.shapes) if (s.some(x => x < 0 || x > 8)) errs.push(`Trận pháp ${f.id} có ô ngoài lưới`);
    if (f.shapes.some(s => s.length > 5)) errs.push(`Trận pháp ${f.id} cần quá 5 tướng`);
  }
  for (const b of c.bonds) for (const h of b.heroes) if (!c.heroes[h]) errs.push(`Duyên ${b.id} có tướng lạ ${h}`);
  for (const b of c.bonds) if (b.healTaken !== undefined && !(b.healTaken > 0 && b.healTaken <= 0.5)) errs.push(`Duyên ${b.id} healTaken cần trong (0, 0,5]`);
  // Hợp Kích.
  if (c.combos) {
    const r = c.combos.rules;
    if (!(r.partnerRage > 0 && r.partnerRage <= 100)) errs.push('Hợp Kích: partnerRage cần trong (0, 100]');
    if (!(Number.isInteger(r.maxPerBattle) && r.maxPerBattle >= 1)) errs.push('Hợp Kích: maxPerBattle cần nguyên dương');
    if (!(r.mult >= 1 && r.mult <= 2)) errs.push('Hợp Kích: mult cần trong [1, 2]');
    const ids = new Set<string>();
    for (const k of c.combos.list) {
      const where = `Hợp Kích ${k.id}`;
      if (ids.has(k.id)) errs.push(`${where}: trùng id`);
      ids.add(k.id);
      if (skillIds.has(k.id)) errs.push(`${where}: trùng id với chiêu tướng`);
      if (k.heroes.length !== 2 || k.heroes[0] === k.heroes[1]) errs.push(`${where}: cần hai tướng khác nhau`);
      for (const h of k.heroes) {
        const d = c.heroes[h];
        if (!d) { errs.push(`${where}: tướng lạ ${h}`); continue; }
        if (!d.ultimate) errs.push(`${where}: ${h} không có tuyệt kỹ`);
        if (d.monster || (d.rarity !== 'SSR' && d.rarity !== 'UR')) errs.push(`${where}: ${h} cần bậc SSR hoặc UR`);
      }
      if (k.mult !== undefined && !(k.mult >= 1 && k.mult <= 2)) errs.push(`${where}: mult cần trong [1, 2]`);
      if (!/^#[0-9a-fA-F]{6}$/.test(k.color)) errs.push(`${where}: màu ${k.color} sai định dạng`);
      if (k.extra) {
        if (!k.extra.length) errs.push(`${where}: extra rỗng`);
        checkEffects(`${where} extra`, k.extra);
        const bad = k.extra.find(e => e.kind === 'summon' || e.kind === 'decoy' || e.kind === 'multiRevive' || e.kind === 'copyLastUlt');
        if (bad) errs.push(`${where}: extra không dùng ${bad.kind}`);
      }
    }
  }
  // Linh Thú.
  if (c.pets) errs.push(...validatePets(c, skillIds));
  return errs;
}

const STAT_KEYS: ReadonlySet<StatKey> = new Set<StatKey>(['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain']);

/**
 * Lỗi của dữ liệu Linh Thú: tăng trưởng, chiêu (nhịp, luật mục tiêu và loại hiệu ứng Linh Thú dùng được, xem battle/pet.ts),
 * nâng cấp và hào quang theo sao. usedIds: id chiêu tướng đã có (id chiêu Linh Thú không được trùng).
 */
export function validatePets(c: Content, usedIds: ReadonlySet<string> = new Set()): string[] {
  const errs: string[] = [];
  const g = c.petGrowth;
  if (!g) errs.push('Linh Thú: thiếu petGrowth');
  else {
    if (!(g.levelRate >= 0)) errs.push('Linh Thú: petGrowth.levelRate cần không âm');
    if (!g.starMult.length || g.starMult.some(x => !(x > 0))) errs.push('Linh Thú: petGrowth.starMult cần các hệ số dương');
  }
  const maxStar = g?.starMult.length ?? 5;
  const ids = new Set<string>();
  const checkEffects = (where: string, effects: readonly Effect[]) => {
    if (!effects.length) errs.push(`${where} không có hiệu ứng`);
    errs.push(...validateEffects(where, effects, c));
    for (const e of effects) {
      if (!PET_EFFECTS.has(e.kind)) errs.push(`${where} Linh Thú không dùng được ${e.kind}`);
      if ('target' in e && !PET_TARGETS.has(e.target)) errs.push(`${where} Linh Thú không dùng được luật mục tiêu ${e.target}`);
      if (e.kind === 'damage' && (e.lifesteal || e.selfMissingHpBonus || e.statScale)) errs.push(`${where} sát thương Linh Thú không dùng lifesteal, selfMissingHpBonus, statScale`);
      if (e.kind === 'shield' && (e.pctMaxHp || e.perHit) && !e.ofTarget) errs.push(`${where} khiên Linh Thú theo máu cần ofTarget`);
      if (e.kind === 'rageDrain' && e.steal) errs.push(`${where} Linh Thú không cướp nộ`);
    }
  };
  for (const [id, p] of Object.entries(c.pets ?? {})) {
    const where = `Linh Thú ${id}`;
    if (p.id !== id) errs.push(`${where}: khóa khác id ${p.id}`);
    if (!c.factions[p.faction]) errs.push(`${where}: phe ${p.faction} không tồn tại`);
    if (!(p.atk > 0)) errs.push(`${where}: atk cần dương`);
    if (!/^#[0-9a-fA-F]{6}$/.test(p.tint)) errs.push(`${where}: tint ${p.tint} sai định dạng`);
    const s = p.skill;
    if (ids.has(s.id) || usedIds.has(s.id)) errs.push(`${where}: trùng id chiêu ${s.id}`);
    ids.add(s.id);
    if (!/^#[0-9a-fA-F]{6}$/.test(s.color)) errs.push(`${where}: màu ${s.color} sai định dạng`);
    if (!(s.cooldown > 0)) errs.push(`${where}: cooldown cần dương`);
    if (!(s.first >= 0)) errs.push(`${where}: first cần không âm`);
    if (s.cast !== undefined && !(s.cast >= 0)) errs.push(`${where}: cast cần không âm`);
    if (s.cooldown > 0 && (s.cast ?? 0) >= s.cooldown) errs.push(`${where}: cast cần ngắn hơn cooldown`);
    checkEffects(`${where}: ${s.id}`, s.effects);
    let last = 0;
    for (const up of p.upgrades ?? []) {
      if (!(Number.isInteger(up.star) && up.star >= 2 && up.star <= maxStar)) errs.push(`${where}: nâng cấp ở sao ${up.star} sai`);
      if (up.star <= last) errs.push(`${where}: nâng cấp cần sao tăng dần`);
      last = up.star;
      if (up.mult === undefined && !up.effects) errs.push(`${where}: nâng cấp sao ${up.star} không sửa gì`);
      if (up.mult !== undefined && !(up.mult > 0)) errs.push(`${where}: nâng cấp sao ${up.star} cần mult dương`);
      if (up.effects) checkEffects(`${where}: ${s.id} (sao ${up.star})`, up.effects);
    }
    last = 0;
    for (const a of p.aura ?? []) {
      if (!(Number.isInteger(a.star) && a.star >= 1 && a.star <= maxStar)) errs.push(`${where}: hào quang ở sao ${a.star} sai`);
      if (a.star <= last) errs.push(`${where}: hào quang cần sao tăng dần`);
      last = a.star;
      if (!a.bonus.length) errs.push(`${where}: hào quang sao ${a.star} rỗng`);
      for (const x of a.bonus) {
        if (!STAT_KEYS.has(x.stat)) errs.push(`${where}: hào quang chỉ số lạ ${x.stat}`);
        if (!(Number.isFinite(x.value) && x.value !== 0 && Math.abs(x.value) <= 0.5)) errs.push(`${where}: hào quang ${x.stat} cần khác 0, tối đa 50%`);
      }
    }
  }
  return errs;
}
