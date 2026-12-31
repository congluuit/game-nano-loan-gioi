// Dịch dữ liệu chiêu (Effect của @nxt/sim) ra câu tiếng Việt cho bảng chi tiết chiêu ở màn Tướng chi tiết. Số lấy thẳng từ
// dữ liệu nên đổi cân bằng là chữ đổi theo. Tên trạng thái để trong ngoặc vuông ([Choáng]) để giao diện tô màu và giải nghĩa
// ở cuối bảng (STATUS_GLOSSARY). Giây của buff tính theo hiệp ROUND_SEC, choáng câm theo CC_SEC_PER_TURN như sim.
import { CC_SEC_PER_TURN, ROUND_SEC } from '@nxt/sim';
import type { Effect, PassiveEffect, StatKey, TargetRule } from '@nxt/sim';
import { content, STAT_NAMES } from '@nxt/data';

const TARGET: Record<TargetRule, string> = {
  front: 'địch phía trước', back: 'địch hàng sau', frontRow: 'cả hàng trước của địch', backRow: 'cả hàng sau của địch',
  column: 'một cột địch', allEnemies: 'toàn bộ địch', lowestHpEnemy: 'địch ít máu nhất', random1: 'một địch ngẫu nhiên',
  random2: '2 địch ngẫu nhiên', random3: '3 địch ngẫu nhiên', self: 'bản thân', allAllies: 'cả đội', lowestHpAlly: 'đồng đội ít máu nhất',
  prev: 'các mục tiêu đó', nearest3: '3 địch gần nhất', highestAtkEnemy: 'địch có Công cao nhất', lastAttacker: 'kẻ vừa đánh mình',
  enemyColumn: 'các địch cùng cột', allyColumn: 'đồng đội cùng cột', allyRow: 'đồng đội cùng hàng', allyBehind: 'đồng đội đứng ngay sau',
  lowestHpAllies3: '3 đồng đội ít máu nhất', lowestHpAllies2: '2 đồng đội ít máu nhất', highestAtkEnemies2: '2 địch có Công cao nhất',
  highestHpEnemy: 'địch nhiều máu nhất', highestAtkAllies2: '2 đồng minh Công cao nhất', lowRarityAllies: 'đồng minh bậc R, SR',
  allyFrontRow: 'đồng đội hàng trước', enemyAttackingLowestAlly: 'địch đang đánh đồng đội ít máu nhất'
};

/** Giải nghĩa trạng thái, theo tên hiện trong ngoặc vuông. */
export const STATUS_GLOSSARY: Record<string, string> = {
  'Choáng': 'Đứng im, không đánh, không tung chiêu.',
  'Câm lặng': 'Không tung được tuyệt kỹ, vẫn đánh thường.',
  'Khiêu khích': 'Chỉ được đánh người gây khiêu khích.',
  'Mê hoặc': 'Quay sang đánh đồng đội của chính mình.',
  'Thiêu': 'Mất máu mỗi giây, bỏ qua Thủ. Giải trừ được.',
  'Độc': 'Mất máu mỗi giây, bỏ qua Thủ. Giải trừ được.',
  'Chậm': 'Chạy và ra đòn chậm đi.',
  'Khiên': 'Hút sát thương thay máu tới khi vỡ hoặc hết giờ.',
  'Hút máu': 'Hồi máu theo một phần sát thương gây ra.',
  'Ghi tên': 'Nhận thêm sát thương từ mọi nguồn.',
  'Miễn thương': 'Không nhận sát thương.',
  'Phản đòn': 'Trả lại một phần sát thương nhận vào cho kẻ đánh.',
  'Giảm thương': 'Nhận ít sát thương hơn.',
  'Ẩn thân': 'Địch không chọn làm mục tiêu được.',
  'Miễn khống chế': 'Không bị choáng, câm lặng, mê hoặc, khiêu khích, chậm.',
  'Cường hóa': 'Đòn kế tiếp mạnh hơn, hết sau một đòn.',
  'Bù nhìn': 'Đứng hút đòn của địch như khiêu khích, vỡ thì nổ.',
  'Hồi sinh': 'Đứng dậy với một phần máu sau khi gục.',
  'Dấu Người Xem': 'Dấu của Giáo Chủ, nổ ra sát thương khi giáo chủ tung chiêu kế.'
};

const STATUS_NAME: Record<string, string> = {
  immune: 'Miễn thương', reflect: 'Phản đòn', reduce: 'Giảm thương', stealth: 'Ẩn thân', ccImmune: 'Miễn khống chế', empower: 'Cường hóa'
};

/** Số kiểu Việt: 0,5 thay cho 0.5, bỏ số 0 thừa. */
const num = (v: number) => (Math.round(v * 100) / 100).toLocaleString('vi-VN');
const pct = (v: number) => `${num(v * 100)}%`;
const sec = (s: number) => `${num(s)} giây`;
const statName = (s: StatKey) => STAT_NAMES[s] ?? s;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Một hiệu ứng thành một câu. */
export function effectText(e: Effect): string {
  switch (e.kind) {
    case 'damage': {
      let s = `Gây sát thương bằng ${pct(e.mult)} Công lên ${TARGET[e.target]}`;
      if (e.hits && e.hits > 1) s += `, đánh ${e.hits} lần`;
      if (e.crit) s += ', chắc chắn chí mạng';
      if (e.ignoreDef) s += `, bỏ qua ${pct(e.ignoreDef)} Thủ`;
      if (e.statScale) s += `, cộng thêm ${pct(e.statScale.k)} ${statName(e.statScale.stat)} của bản thân`;
      if (e.missingHpBonus) s += `, mạnh thêm tới ${pct(e.missingHpBonus)} theo máu đã mất của mục tiêu`;
      if (e.selfMissingHpBonus) s += `, mạnh thêm tới ${pct(e.selfMissingHpBonus)} theo máu đã mất của bản thân`;
      if (e.vsControlled) s += `, thêm ${pct(e.vsControlled)} lên mục tiêu đang bị khống chế`;
      if (e.scalePerRound) s += `, mỗi hiệp sau mạnh thêm ${pct(e.scalePerRound)}`;
      if (e.lifesteal) s += `, hồi máu bằng ${pct(e.lifesteal)} sát thương gây ra`;
      if (e.knockback) s += ', hất văng mục tiêu';
      return s + '.';
    }
    case 'heal': {
      let s = e.pctMaxHp ? `Hồi ${pct(e.pctMaxHp)} máu tối đa cho ${TARGET[e.target]}` : `Hồi máu bằng ${pct(e.mult)} Công cho ${TARGET[e.target]}`;
      if (e.fromDealt) s += `, cộng thêm ${pct(e.fromDealt)} sát thương vừa gây`;
      if (e.pctMissingHp) s += `, cộng thêm ${pct(e.pctMissingHp)} máu đã mất của mỗi người`;
      return s + '.';
    }
    case 'buff':
      return `${cap(TARGET[e.target])} ${e.value >= 0 ? 'tăng' : 'giảm'} ${pct(Math.abs(e.value))} ${statName(e.stat)} trong ${sec(e.turns * ROUND_SEC)}.`;
    case 'control':
      return `${e.chance >= 1 ? 'Gây' : `${pct(e.chance)} tỷ lệ gây`} [${e.status === 'stun' ? 'Choáng' : 'Câm lặng'}] ${sec(e.turns * CC_SEC_PER_TURN)} lên ${TARGET[e.target]}.`;
    case 'rage':
      return e.value >= 0 ? `${cap(TARGET[e.target])} nhận ${num(e.value)} nộ.` : `${cap(TARGET[e.target])} mất ${num(-e.value)} nộ.`;
    case 'shield': {
      const whose = e.ofTarget ? ' của mỗi người' : '';
      const size = e.perHit ? `${pct(e.perHit)} máu tối đa cho mỗi địch vừa trúng đòn`
        : e.pctMaxHp ? `${pct(e.pctMaxHp)} máu tối đa${whose}` : `${pct(e.mult ?? 1)} Công`;
      return `${cap(TARGET[e.target])} nhận [Khiên] bằng ${size} trong ${sec(e.seconds)}.`;
    }
    case 'taunt':
      return `[Khiêu khích] ${TARGET[e.target]} trong ${sec(e.seconds)}.`;
    case 'charm':
      return `${e.chance !== undefined && e.chance < 1 ? `${pct(e.chance)} tỷ lệ ` : ''}[Mê hoặc] ${TARGET[e.target]} trong ${sec(e.seconds)}.`;
    case 'dot':
      return `[${e.dot === 'burn' ? 'Thiêu' : 'Độc'}] ${TARGET[e.target]}: mỗi giây mất ${pct(e.pct)} Công của người tung, trong ${sec(e.seconds)}.`;
    case 'slow':
      return `[Chậm] ${TARGET[e.target]} ${pct(e.pct)} trong ${sec(e.seconds)}.`;
    case 'lifesteal':
      return `${cap(TARGET[e.target])} được [Hút máu] ${pct(e.pct)} trong ${sec(e.seconds)}.`;
    case 'rageDrain':
      return `Trừ ${num(e.value)} nộ của ${TARGET[e.target]}${e.steal ? ', chuyển sang bản thân' : ''}.`;
    case 'dispel':
      return e.what === 'debuff'
        ? `Xóa ${e.count ? `tối đa ${e.count} ` : ''}trạng thái xấu của ${TARGET[e.target]}.`
        : `Xóa ${e.count ? `tối đa ${e.count} ` : ''}trạng thái tốt và buff của ${TARGET[e.target]}.`;
    case 'markTarget':
      return `[Ghi tên] ${TARGET[e.target]}: nhận thêm ${pct(e.pct)} sát thương trong ${sec(e.seconds)}.`;
    case 'status': {
      const name = STATUS_NAME[e.status] ?? e.status;
      const v = e.value !== undefined ? (e.status === 'empower' ? ` x${num(e.value)}` : ` ${pct(e.value)}`) : '';
      return `${cap(TARGET[e.target])} nhận [${name}]${v} trong ${sec(e.seconds)}.`;
    }
    case 'selfDamage':
      return `Tự mất ${pct(e.pct)} máu hiện tại (không chết vì cái này).`;
    case 'swap':
      return `Đổi chỗ ${TARGET[e.target]}.`;
    case 'decoy':
      return `Dựng [Bù nhìn] có ${pct(e.hpPct)} máu tối đa trong ${sec(e.seconds)}${e.stun ? `, vỡ thì nổ gây [Choáng] ${sec(e.stun)}` : ''}.`;
    case 'summon':
      if (e.clone) return `Gọi bản sao ${content.heroes[e.heroId]?.name ?? e.heroId} có ${e.statPct ? pct(e.statPct) : 'đủ'} chỉ số, biết tung tuyệt kỹ${e.rage ? `, vào sân sẵn ${num(e.rage)} nộ` : ''}, đánh cùng trong ${sec(e.seconds)}.`;
      return `Gọi ${e.count && e.count > 1 ? `${e.count} ` : ''}${content.heroes[e.heroId]?.name ?? e.heroId} ra đánh cùng trong ${sec(e.seconds)}${e.statPct ? ` với ${pct(e.statPct)} chỉ số` : ''}.`;
    case 'dashBack':
      return 'Lùi về chỗ đứng cũ.';
    case 'multiRevive':
      return `[Hồi sinh] tối đa ${e.count} đồng đội đã gục với ${pct(e.hpPct)} máu${e.once ? ', một lần mỗi trận' : ''}.`;
    case 'knock':
      return e.distance >= 0 ? `Hất văng ${TARGET[e.target]} ra xa.` : `Kéo ${TARGET[e.target]} lại gần.`;
    case 'chainDamage':
      return `Gây sát thương bằng ${pct(e.mult)} Công lên ${TARGET[e.target]}, rồi lan sang tối đa ${e.jumps} địch đứng gần${e.growth ? `, mỗi bước lan mạnh thêm ${pct(e.growth)}` : ''}.`;
    case 'copyLastUlt':
      return `Chép tuyệt kỹ địch vừa tung gần nhất rồi tung lại với ${pct(e.mult)} sức${e.fallback ? `; chưa ai tung thì dùng tuyệt kỹ của ${content.heroes[e.fallback]?.name ?? e.fallback}` : ''}.`;
    case 'brand':
      return `Gắn [Dấu Người Xem] lên ${TARGET[e.target]} trong ${sec(e.seconds)}.`;
    case 'detonateBrands':
      return `Nổ mọi [Dấu Người Xem] đang gắn, mỗi địch mang dấu nhận sát thương bằng ${pct(e.mult)} Công.`;
    case 'stealBuff':
      return `Lấy ${e.count && e.count > 1 ? `tối đa ${e.count}` : 'một'} hiệu ứng có lợi của ${TARGET[e.target]} về mình.`;
    case 'pull':
      return `Kéo ${TARGET[e.target]} lên hàng trước.`;
    // Mùa 2 (kit-that):
    case 'channel': {
      const first = e.first ?? e.every;
      return `${e.count} nhịp, nhịp đầu sau ${sec(first)}, rồi cứ ${sec(e.every)} một nhịp: ${e.effects.map(x => { const t = effectText(x).replace(/\.$/, ''); return t.charAt(0).toLowerCase() + t.slice(1); }).join('; ')}.`;
    }
    case 'ledger':
      return `Ghi sổ mọi sát thương đội ta nhận trong ${sec(e.seconds)}, hết giờ trả ${pct(e.pct)} số đó thành sát thương chia đều lên địch.`;
    case 'dashThrough':
      return `Lướt xuyên qua ${TARGET[e.target]} tới sau lưng hàng sau của địch, các địch trên đường lướt là mục tiêu của hiệu ứng sau.`;
  }
}

export const effectsText = (effects: readonly Effect[]) => effects.map(effectText);

/** Mọi tên trạng thái trong ngoặc vuông của các câu, theo thứ tự gặp, không trùng. */
export function statusesIn(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const l of lines) for (const m of l.matchAll(/\[([^\]]+)\]/g)) if (!out.includes(m[1]!)) out.push(m[1]!);
  return out.filter(s => s in STATUS_GLOSSARY);
}

/** Câu cho nội tại có hiệu ứng (mô tả viết tay vẫn đứng trước). Kiểu chỉ số thường thì một câu, kiểu kích hoạt thì điều kiện cộng hiệu ứng. */
export function passiveText(p: PassiveEffect): string[] {
  const head = (when: string, effects: readonly Effect[]) => effects.map((e, i) => (i === 0 ? `${when}: ${effectText(e)}` : effectText(e)));
  switch (p.kind) {
    case 'onKill': return head('Mỗi khi hạ một địch', p.effects);
    case 'onDodge': return head('Mỗi khi né được đòn', p.effects);
    case 'onHit': {
      const when = p.every && p.every > 1 ? `Cứ đòn đánh trúng thứ ${p.every}` : 'Khi đánh trúng';
      return head(p.chance !== undefined && p.chance < 1 ? `${when} (${pct(p.chance)} tỷ lệ)` : when, p.effects);
    }
    case 'onHurt': return head('Khi bị đánh', p.effects);
    case 'everyNSeconds': return head(p.chance !== undefined && p.chance < 1 ? `Cứ ${sec(p.seconds)} (${pct(p.chance)} tỷ lệ)` : `Cứ ${sec(p.seconds)}`, p.effects);
    case 'allyKillStack': return head(`Mỗi khi đồng đội hạ một địch${p.max ? ` (tối đa ${p.max} lần)` : ''}`, p.effects);
    case 'evadeFirstUlt': return [`Né chắc ${p.count && p.count > 1 ? `${p.count} tuyệt kỹ` : 'tuyệt kỹ'} đầu tiên của địch đánh trúng mình.`];
    case 'delayedStart': return [`${sec(p.seconds)} đầu trận không ra đòn, nhận ít đi ${pct(p.reduce)} sát thương.`];
    case 'targetedLast': return [`${sec(p.seconds)} đầu trận địch nhắm tướng này sau cùng.`];
    case 'lowRageBonus': return [`Gây thêm ${pct(p.value)} sát thương lên địch dưới ${num(p.below)} nộ.`];
    case 'focusFireBonus': return [`Cả đội đánh chung một mục tiêu thì gây thêm ${pct(p.value)} sát thương.`];
    case 'firstUltSooner': {
      const out: string[] = [];
      if (p.ultSeconds) out.push(`Cả đội tung tuyệt kỹ lần đầu sớm ${sec(p.ultSeconds)}.`);
      if (p.rage) out.push(`Cả đội vào trận được ${num(p.rage)} nộ.`);
      if (p.seconds) out.push(`Chiêu Thiên Mệnh lần đầu sớm ${sec(p.seconds)}.`);
      return out;
    }
    case 'extraAttack': {
      const when = p.every && p.every > 1 ? `Đòn thường trúng thứ ${p.every}` : 'Đòn thường trúng';
      return [`${when}${p.chance < 1 ? ` có ${pct(p.chance)} tỷ lệ` : ''} đánh thêm một đòn thường nữa.`];
    }
    case 'battleStart': return head('Vào trận', p.effects);
    case 'lowHp': return head(`Khi máu dưới ${pct(p.below)}`, p.effects);
    case 'reviveOnce': return [`[Hồi sinh] một lần mỗi trận với ${pct(p.hpPct)} máu.`];
    case 'multiRevive': return [`[Hồi sinh] ${p.times} lần mỗi trận.`];
    // Mùa 2 (kit-that):
    case 'healPower': {
      const when = [p.after !== undefined ? `từ giây ${num(p.after)}` : '', p.below !== undefined ? `lên đồng minh dưới ${pct(p.below)} máu` : ''].filter(Boolean).join(', ');
      return [`Hồi máu gây ra mạnh thêm ${pct(p.value)}${when ? ` ${when}` : ''}.`];
    }
    case 'onFoeCharmed': return head(`Mỗi khi một địch bị [Mê hoặc]${p.max ? ` (tối đa ${p.max} lần)` : ''}`, p.effects);
    case 'charmedKillRage': return [`Đồng minh hạ địch đang bị [Mê hoặc] thì nhận ${num(p.value)} nộ.`];
    case 'silenceImmune': return ['Không bị [Câm lặng].'];
    case 'onDeath': return head('Lần đầu gục', p.effects);
    case 'onAllyDeath': return head(`Mỗi khi một đồng đội gục${p.max ? ` (tối đa ${p.max} lần)` : ''}`, p.effects);
    case 'critTakenReduce': return [`Nhận ít đi ${pct(p.value)} sát thương chí mạng.`];
    default: return [];
  }
}
