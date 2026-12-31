// Pha boss: máu xuống dưới mốc hpBelow của HeroDef.phases thì đổi chiêu (u.skills), cộng chỉ số,
// cộng nộ, phát sự kiện phase. Mỗi mốc một lần, xét theo thứ tự hpBelow giảm dần; pha chỉ đi tới, hồi máu không lùi pha.
//   - Chiêu: pha có basic, ultimate thì thay chiêu đang dùng; không có thì giữ chiêu của pha trước.
//   - bonus cộng dồn qua các pha, cộng thẳng vào base (không bị xua tan như buff). Bonus hp là hồi phần đó của máu tối đa
//     (bỏ qua khi có noHeal), không đổi máu tối đa.
//   -: modifiers, clearModifiers của pha đổi luật trận (modifiers.ts phaseModifiers, sự kiện rules ngay sau phase).
//   - Một đòn làm máu tụt qua nhiều mốc thì đi lần lượt từng pha tới pha sâu nhất, mỗi pha một sự kiện. Sự kiện phase phát
//     ngay lúc trúng đòn nên đứng trước impact của đòn đó (cùng time); nộ và hồi máu của pha nằm trong hits của impact đó.
import { applyBonuses } from '../formation';
import type { BossPhase, Hit, SimEvent } from '../types';
import type { Battle } from './core';
import type { SimUnit } from './state';
import { healAllowed, phaseModifiers } from './modifiers';

/** u vừa mất máu và còn sống. */
export function checkPhase(b: Battle, u: SimUnit, hits: Hit[]) {
  const phases = u.def.phases;
  if (!phases?.length || !u.alive || u.phase >= phases.length) return;
  const order = phases.length > 1 ? [...phases].sort((a, c) => c.hpBelow - a.hpBelow) : phases;
  const r = u.hp / u.maxHp;
  while (u.phase < order.length && r < order[u.phase]!.hpBelow) enterPhase(b, u, order[u.phase]!, hits);
}

function enterPhase(b: Battle, u: SimUnit, ph: BossPhase, hits: Hit[]) {
  u.phase++;
  if (ph.basic || ph.ultimate) u.skills = { basic: ph.basic ?? u.skills.basic, ultimate: ph.ultimate ?? u.skills.ultimate, transcend: u.skills.transcend };
  const e: Extract<SimEvent, { t: 'phase' }> = { t: 'phase', time: b.time, unit: u.uid, phase: u.phase };
  if (ph.name) e.name = ph.name;
  if (ph.line) e.line = ph.line;
  b.emit(e);
  // Luật của pha (gỡ luật cũ nếu clearModifiers, rồi thêm) ngay sau sự kiện phase, trước bonus và nộ của pha.
  if (ph.clearModifiers || ph.modifiers?.length) phaseModifiers(b, u, ph.modifiers, !!ph.clearModifiers);
  const stats = ph.bonus?.filter(x => x.stat !== 'hp') ?? [];
  if (stats.length) u.base = applyBonuses(u.base, stats);
  const heal = ph.bonus?.reduce((s, x) => (x.stat === 'hp' ? s + x.value : s), 0) ?? 0;
  if (heal > 0 && healAllowed(b)) {
    const amount = Math.min(Math.round(u.maxHp * heal), u.maxHp - u.hp);
    u.hp += amount;
    hits.push({ target: u.uid, kind: 'heal', amount, hp: u.hp });
  }
  if (ph.rage) {
    b.addRage(u, ph.rage);
    hits.push({ target: u.uid, kind: 'rage', value: ph.rage, rage: Math.round(u.rage) });
  }
}
