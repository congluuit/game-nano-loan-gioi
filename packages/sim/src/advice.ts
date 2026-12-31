// Lời khuyên vị trí cho màn Xếp trận, bám đúng luật trận hỗn chiến: hàng trước hút đòn,
// đánh xa chỉ bắn trong tầm, cận chiến hàng sau giữ hậu, sát thủ nhảy vào tướng đánh xa đứng sâu nhất.
// Có luật đội hình (Tháp Thiên Thư) thì mỗi luật vi phạm thành một lời khuyên warn đứng đầu danh sách.
// Chế độ defense (Giữ Cổng) có nhánh riêng gateAdvice: đỡ đòn che Cổng, đánh xa sát Cổng, cột hở,
// thiếu sát thương diện rộng. Nhánh này gắn id cho từng lời khuyên; chế độ khác giữ y kết quả cũ (không có id).
import { HOLD_MAX, isMelee } from './battle';
import { checkLineup } from './battle/rules';
import { colOf, rowOf } from './formation';
import type { BattleMode, Content, HeroDef, LineupRule, TargetRule, UnitInput, Wave } from './types';

export interface LineupAdvice {
  /** warn: đội hình đang yếu vì vị trí. tip: gợi ý, không sai. good: đội hình đúng bài. */
  level: 'warn' | 'tip' | 'good';
  text: string;
  /** Ô liên quan để màn Xếp trận tô viền. */
  cells: number[];
  /** Loại lời khuyên (chỉ nhánh defense có, xem GateAdviceId), để UI chọn icon hay thay câu theo kịch bản. */
  id?: GateAdviceId;
}

/** Loại lời khuyên của nhánh defense. */
export type GateAdviceId =
  | 'gate.noGuard' | 'gate.guardBack' | 'gate.rangedFront' | 'gate.rangedMid' | 'gate.openColumn' | 'gate.noAoe' | 'gate.good';

export interface AdviceOptions {
  /** Không ghi hay khác 'defense' thì lời khuyên như trận thường. */
  mode?: BattleMode;
  /** Chế độ defense: sóng sẽ gặp, để biết sóng có đông không. Không ghi thì coi là đông. */
  waves?: readonly Wave[];
}

/** Sóng có từ chừng này quái trở lên là đông: đội nên có sát thương diện rộng. */
export const GATE_CROWD = 4;
const AREA_TARGETS: ReadonlySet<TargetRule> = new Set<TargetRule>([
  'frontRow', 'backRow', 'column', 'allEnemies', 'nearest3', 'random2', 'random3', 'enemyColumn', 'highestAtkEnemies2'
]);

/** Tướng có đòn thường hay tuyệt kỹ gây sát thương (hay đốt, độc) lên nhiều địch một lúc. */
export function hasAreaDamage(def: HeroDef): boolean {
  return [def.basic, def.ultimate].some(s => s?.effects.some(e => (e.kind === 'damage' || e.kind === 'dot') && AREA_TARGETS.has(e.target)));
}

interface Placed { u: UnitInput; def: HeroDef; row: number; melee: boolean }

const names = (xs: Placed[]) => xs.map(x => x.def.name).join(', ');
const ROW_NAMES = ['trước', 'giữa', 'sau'];
const cellName = (cell: number) => `hàng ${ROW_NAMES[rowOf(cell)]} cột ${(cell % 3) + 1}`;

/** Tướng def có bị luật r cấm không (banRole, banFaction, onlyFaction). */
export function ruleBans(r: LineupRule, def: HeroDef): boolean {
  return (r.kind === 'banRole' && def.role === r.role) || (r.kind === 'banFaction' && def.faction === r.faction)
    || (r.kind === 'onlyFaction' && def.faction !== r.faction);
}

/** Ô còn thiếu của hình gần đủ nhất trong trận pháp id (rỗng nếu đã bật hoặc trận pháp không có). */
export function formationMissing(id: string, cells: readonly number[], content: Content): number[] {
  const f = content.formations.find(x => x.id === id);
  if (!f) return [];
  const occupied = new Set(cells);
  let best: number[] | null = null;
  for (const sh of f.shapes) {
    const miss = sh.filter(c => !occupied.has(c));
    if (!best || miss.length < best.length) best = miss;
  }
  return best ?? [];
}

/** Mỗi luật vi phạm một lời khuyên warn, câu theo checkLineup, ô trỏ tướng phạm luật hoặc ô trận pháp còn thiếu. */
function ruleAdvice(placed: Placed[], team: readonly UnitInput[], content: Content, rules: readonly LineupRule[]): LineupAdvice[] {
  const out: LineupAdvice[] = [];
  for (const r of rules) {
    const err = checkLineup(team, [r], content)[0];
    if (!err) continue;
    if (r.kind === 'requireFormation') {
      const miss = formationMissing(r.id, team.map(u => u.cell), content);
      const hint = miss.length ? ` Cần thêm tướng ở ${miss.map(cellName).join(', ')}.` : '';
      out.push({ level: 'warn', text: err + hint, cells: miss });
    } else if (r.kind === 'maxHeroes') {
      out.push({ level: 'warn', text: `${err} Gỡ bớt ${team.length - r.n} tướng.`, cells: [] });
    } else {
      out.push({ level: 'warn', text: err, cells: placed.filter(x => ruleBans(r, x.def)).map(x => x.u.cell) });
    }
  }
  return out;
}

/**
 * Lời khuyên xếp trận. enemy: đội địch đã biết (trận thường). rules: luật đội hình. opts.mode 'defense' thì dùng nhánh Giữ Cổng
 * (enemy bỏ qua, quái tới theo opts.waves).
 */
export function lineupAdvice(
  team: readonly UnitInput[], content: Content, enemy: readonly UnitInput[] = [], rules: readonly LineupRule[] = [],
  opts: AdviceOptions = {}
): LineupAdvice[] {
  const placed: Placed[] = team.flatMap(u => {
    const def = content.heroes[u.heroId];
    return def ? [{ u, def, row: rowOf(u.cell), melee: isMelee(def) }] : [];
  });
  if (!placed.length) return [];
  const out: LineupAdvice[] = ruleAdvice(placed, team, content, rules);
  if (opts.mode === 'defense') return gateAdvice(placed, opts.waves, out);
  const fighters = placed.filter(x => x.melee && x.def.role !== 'assassin');
  const ranged = placed.filter(x => !x.melee);

  const frontRanged = ranged.filter(x => x.row === 0);
  if (frontRanged.length) {
    const canSwap = fighters.some(x => x.row > 0);
    out.push({
      level: canSwap ? 'warn' : 'tip',
      text: canSwap
        ? `${names(frontRanged)} đánh xa mà đứng hàng trước: cận chiến địch lao vào đánh trước. Đổi chỗ với tướng cận chiến.`
        : `${names(frontRanged)} đứng hàng trước sẽ chịu đòn đầu tiên. Đội chưa có cận chiến để che.`,
      cells: frontRanged.map(x => x.u.cell)
    });
  }

  const tanksBack = placed.filter(x => x.def.role === 'tank' && x.row > 0);
  if (tanksBack.length) {
    out.push({
      level: 'warn',
      text: `${names(tanksBack)} là đỡ đòn mà không đứng hàng trước nên không hút được đòn cho đồng đội.`,
      cells: tanksBack.map(x => x.u.cell)
    });
  }

  const holders = fighters.filter(x => x.row === 2 && x.def.role !== 'tank' && placed.some(a => a.row < 2));
  if (holders.length) {
    out.push({
      level: frontRanged.length ? 'warn' : 'tip',
      text: `${names(holders)} đứng hàng sau sẽ giữ hậu: đứng chờ tới ${HOLD_MAX} giây, đánh địch lẻn tới gần, người cùng cột phía trước ngã thì lên thay. Hợp để chặn sát thủ, phí nếu hàng trên là đánh xa.`,
      cells: holders.map(x => x.u.cell)
    });
  }

  const assassins = enemy.flatMap(u => {
    const def = content.heroes[u.heroId];
    return def && def.role === 'assassin' ? [def.name] : [];
  });
  if (assassins.length && ranged.length) {
    // Sát thủ chọn tướng đánh xa sâu nhất lúc nhảy (giây 0,6). Người cùng hàng thì tùy lúc đó ai lùi hơn, nên nêu cả hàng.
    const deepRow = Math.max(...ranged.map(x => x.row));
    const targets = ranged.filter(x => x.row === deepRow);
    const guarded = placed.some(x => x.melee && x.row === 2);
    out.push({
      level: 'tip',
      text: `Địch có sát thủ (${assassins.join(', ')}): đầu trận chúng nhảy vào tướng đánh xa đứng sâu nhất của ta (${names(targets)}).`
        + (guarded ? '' : ' Đặt một cận chiến ở hàng sau để giữ hậu.'),
      cells: targets.map(x => x.u.cell)
    });
  }

  if (!out.some(a => a.level === 'warn') && fighters.some(x => x.row === 0) && ranged.every(x => x.row > 0)) {
    out.unshift({ level: 'good', text: 'Đúng bài: cận chiến đứng trước hút đòn, đánh xa đứng sau được che.', cells: [] });
  }
  return out;
}

const COL_NAME = (c: number) => `cột ${c + 1}`;

/**
 * Nhánh Giữ Cổng (waves.ts): quái sinh ở mép trên theo cột rồi đi thẳng tới Cổng giữa mép dưới, chỉ quay sang đánh tướng ta
 * đứng chắn trong BLOCK_RADIUS (đỡ đòn hút xa hơn TAUNT_BONUS). Vậy hàng trước (gần quái) phải là người chịu đòn, đánh xa
 * đứng hàng sau sát Cổng để bắn quái đang đánh Cổng mà vẫn có người che, cột nào không ai đứng thì quái đi lọt.
 * out: lời khuyên luật đội hình đã có, nối thêm vào sau.
 */
function gateAdvice(placed: Placed[], waves: readonly Wave[] | undefined, out: LineupAdvice[]): LineupAdvice[] {
  const fighters = placed.filter(x => x.melee && x.def.role !== 'assassin');
  const ranged = placed.filter(x => !x.melee);
  const taken = new Set(placed.map(x => x.u.cell));

  if (!fighters.length) {
    out.push({
      id: 'gate.noGuard', level: 'warn',
      text: 'Đội không có tướng cận chiến nào để chặn: quái đi thẳng tới đánh Cổng. Thêm ít nhất một đỡ đòn hay chiến binh.',
      cells: []
    });
  }

  // Đỡ đòn không đứng trước, chiến binh đứng hàng giữa: chưa chắn được quái sớm. Chiến binh hàng sau thì không nhắc vì nó
  // giữ hậu ngay trước Cổng (holding), đánh quái lọt tới Cổng; sim cho thấy chỗ đó không kém hàng trước.
  const frontFighters = fighters.filter(x => x.row === 0).length;
  const guardsBack = frontFighters < 3 ? fighters.filter(x => x.row > 0 && (x.def.role === 'tank' || x.row === 1)) : [];
  if (guardsBack.length) {
    out.push({
      id: 'gate.guardBack', level: guardsBack.some(x => x.def.role === 'tank') ? 'warn' : 'tip',
      text: `${names(guardsBack)} đứng sau nên quái gặp người khác trước. Đưa lên hàng trước để chắn quái và che Cổng.`,
      cells: guardsBack.map(x => x.u.cell)
    });
  }

  // Đánh xa hàng trước bắn được sớm nên không sai hẳn (sim không kém), chỉ nhắc khi có cận chiến đứng sau để đổi.
  const frontRanged = ranged.filter(x => x.row === 0);
  const swapWith = fighters.filter(x => x.row > 0);
  if (frontRanged.length && swapWith.length) {
    out.push({
      id: 'gate.rangedFront', level: 'tip',
      text: `${names(frontRanged)} đánh xa mà đứng hàng trước nên chịu đòn quái đầu tiên. Đổi chỗ với ${names(swapWith)}, về hàng sau sát Cổng.`,
      cells: [...frontRanged.map(x => x.u.cell), ...swapWith.map(x => x.u.cell)]
    });
  }

  // Hàng giữa xa quái hơn hàng trước mà cũng xa Cổng hơn hàng sau: đánh xa đứng đó không bắn sớm được, cũng không đỡ được Cổng.
  const freeBack = [6, 7, 8].filter(c => !taken.has(c));
  const midRanged = ranged.filter(x => x.row === 1);
  if (midRanged.length) {
    out.push({
      id: 'gate.rangedMid', level: freeBack.length ? 'warn' : 'tip',
      text: freeBack.length
        ? `${names(midRanged)} đứng hàng giữa: chưa bắn sớm được mà cũng không ở sát Cổng. Lùi về hàng sau sát Cổng.`
        : `${names(midRanged)} đứng hàng giữa thì kém hơn hàng sau sát Cổng. Hàng sau đã kín, có thể đổi chỗ với người hàng sau.`,
      cells: [...midRanged.map(x => x.u.cell), ...freeBack]
    });
  }

  // Cột hở: không có tướng nào (trừ sát thủ, chúng nhảy đi) đứng trong cột. Tô ô hàng trước của cột đó.
  const blockers = placed.filter(x => x.def.role !== 'assassin');
  const open = [0, 1, 2].filter(c => !blockers.some(x => colOf(x.u.cell) === c));
  if (open.length && blockers.length) {
    out.push({
      id: 'gate.openColumn', level: 'warn',
      text: `${open.map(COL_NAME).join(', ')} không có ai chặn: quái sinh ở đó đi thẳng tới Cổng. Đặt một tướng cận chiến vào hàng trước ${open.length > 1 ? 'các cột này' : 'cột này'}.`,
      cells: open
    });
  }

  const crowded = !waves || waves.some(w => w.units.length >= GATE_CROWD);
  if (crowded && !placed.some(x => hasAreaDamage(x.def))) {
    out.push({
      id: 'gate.noAoe', level: 'warn',
      text: 'Đội không có ai đánh lan: sóng đông thì quái dồn tới Cổng nhanh hơn tốc độ hạ từng con. Thêm tướng có chiêu đánh cả hàng, cả cột hay nhiều địch.',
      cells: []
    });
  }

  if (!out.some(a => a.level === 'warn') && fighters.some(x => x.row === 0) && ranged.every(x => x.row > 0)) {
    out.unshift({ id: 'gate.good', level: 'good', text: 'Đúng bài giữ Cổng: cận chiến đứng trước chắn quái, đánh xa đứng sau sát Cổng.', cells: [] });
  }
  return out;
}
