// Hàm xem cho màn Xếp trận và màn kết quả: khắc hệ giữa hai đội, tiến độ thưởng phe, lời khuyên
// khi thua dựa trên log trận. Chỉ đọc, không đổi trận nên không ảnh hưởng SIM_VERSION.
import { COUNTER_MULT } from './battle/constants';
import { activeSynergies } from './formation';
import type { ActiveSynergy } from './formation';
import type { BattleLog, Content, SimEvent, UnitInput } from './types';

/** Mức khắc hệ (tỉ lệ sát thương cộng thêm khi đánh phe mình khắc), để UI ghi số. */
export const COUNTER_BONUS = Math.round((COUNTER_MULT - 1) * 100) / 100;

export interface CounterMark {
  heroId: string;
  cell: number;
  /** heroId địch mà tướng này khắc (đánh đau hơn). */
  beats: string[];
  /** heroId địch khắc tướng này (bị đánh đau hơn). */
  beatenBy: string[];
}

export interface CounterReport {
  marks: CounterMark[];
  /** Số cặp (ta, địch) ta khắc, và số cặp địch khắc ta. */
  edge: number;
  risk: number;
  /** Một câu tóm tắt cho màn Xếp trận, rỗng khi không có địch hay không ai khắc ai. */
  summary: string;
}

const factionOf = (c: Content, heroId: string) => {
  const f = c.heroes[heroId]?.faction;
  return f && c.factions[f] ? f : null;
};

/** Khắc hệ giữa đội ta và đội địch đã biết (theo phe trong content.factions; quái phe lạ, Cổng không tính). */
export function counterReport(team: readonly UnitInput[], enemy: readonly UnitInput[], content: Content): CounterReport {
  const marks: CounterMark[] = team.map(u => {
    const f = factionOf(content, u.heroId);
    const beats: string[] = [], beatenBy: string[] = [];
    if (f) for (const e of enemy) {
      const ef = factionOf(content, e.heroId);
      if (!ef) continue;
      if (content.factions[f]!.beats === ef) beats.push(e.heroId);
      if (content.factions[ef]!.beats === f) beatenBy.push(e.heroId);
    }
    return { heroId: u.heroId, cell: u.cell, beats, beatenBy };
  });
  const edge = marks.reduce((s, m) => s + m.beats.length, 0);
  const risk = marks.reduce((s, m) => s + m.beatenBy.length, 0);
  const pct = Math.round(COUNTER_BONUS * 100);
  const hit = marks.filter(m => m.beats.length).length, hurt = marks.filter(m => m.beatenBy.length).length;
  let summary = '';
  if (enemy.length && (hit || hurt)) {
    const parts: string[] = [];
    if (hit) parts.push(`${hit} tướng ta khắc địch`);
    if (hurt) parts.push(`${hurt} tướng ta bị địch khắc`);
    summary = `${parts.join(', ')}. Khắc thì sát thương thêm ${pct}%, bị khắc thì nhận thêm ${pct}%.`;
  } else if (enemy.length && team.length) {
    summary = 'Không ai khắc ai. Phe nào khắc phe đội địch thì đánh đau hơn.';
  }
  return { marks, edge, risk, summary };
}

export interface SynergyRow {
  /** id phe, hoặc 'mixed' (Liên Quân). */
  faction: string;
  name: string;
  desc: string;
  /** Số tướng phe đó trên sân (Liên Quân: số phe khác nhau). */
  count: number;
  /** Mốc đang bật (0 là chưa). */
  active: number;
  /** Mốc kế tiếp chưa đạt (0 là đã đạt mốc cao nhất). */
  next: number;
  tiers: ReadonlyArray<{ n: number; bonus: ReadonlyArray<{ stat: string; value: number }> }>;
}

/**
 * Bảng thưởng phe cho popup màn Xếp trận: mỗi phe một dòng (phe có người trên sân trước, nhiều người trước), Liên Quân cuối.
 * Rỗng khi content không có thưởng phe.
 */
export function synergyRows(team: readonly UnitInput[], content: Content): SynergyRow[] {
  const syn = content.synergy;
  if (!syn) return [];
  const on: ActiveSynergy[] = activeSynergies(team, content);
  const counts = new Map<string, number>();
  for (const u of team) {
    const f = factionOf(content, u.heroId);
    if (f) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const rows: SynergyRow[] = Object.keys(content.factions).flatMap(f => {
    const d = syn.factions[f];
    if (!d) return [];
    const count = counts.get(f) ?? 0;
    const active = on.find(s => s.faction === f)?.n ?? 0;
    const next = d.tiers.find(t => t.n > count)?.n ?? 0;
    return [{ faction: f, name: d.name, desc: d.desc, count, active, next, tiers: d.tiers }];
  });
  rows.sort((a, b) => b.count - a.count);
  const mixedCount = counts.size;
  rows.push({
    faction: 'mixed', name: syn.mixed.name, desc: syn.mixed.desc, count: mixedCount,
    active: on.find(s => s.faction === 'mixed')?.n ?? 0, next: syn.mixed.tiers.find(t => t.n > mixedCount)?.n ?? 0, tiers: syn.mixed.tiers
  });
  return rows;
}

// Lời khuyên khi thua (mục 7)

export type DefeatTipId = 'firstFall' | 'topThreat' | 'counter' | 'timeout' | 'lowDamage';

export interface DefeatTip {
  id: DefeatTipId;
  text: string;
  /** heroId liên quan (tướng ta hay địch) để UI vẽ chân dung. */
  heroId?: string;
}

/**
 * Lời khuyên sau trận thua, đọc từ log (không chạy lại trận). Gọi ở màn kết quả khi log.winner === 1:
 *   const tips = defeatAdvice(log, content);  // tối đa 3 câu, câu quan trọng trước
 * Phe ta là side 0. Đơn vị tạm (triệu hồi, bù nhìn, Cổng) bị bỏ qua. maxTime: giới hạn giây của trận (để nhận ra thua do hết giờ).
 */
export function defeatAdvice(log: BattleLog, content: Content, maxTime?: number): DefeatTip[] {
  if (log.winner !== 1) return [];
  const real = log.units.filter(u => !u.spawn || u.spawn === 'wave');
  const byUid = new Map(real.map(u => [u.uid, u]));
  const name = (uid: string) => byUid.get(uid)?.name ?? content.heroes[byUid.get(uid)?.heroId ?? '']?.name ?? uid;
  const tips: DefeatTip[] = [];

  // Ai của ta ngã đầu tiên, lúc mấy giây.
  let first: { uid: string; time: number } | null = null;
  for (const e of log.events) {
    const hits = (e as Extract<SimEvent, { hits: unknown }>).hits;
    if (!Array.isArray(hits)) continue;
    for (const h of hits) {
      if (h.kind !== 'damage' || !h.died || h.revived) continue;
      const u = byUid.get(h.target);
      if (u && u.side === 0) { first = { uid: h.target, time: e.time }; break; }
    }
    if (first) break;
  }
  const allies = real.filter(u => u.side === 0);
  const foes = real.filter(u => u.side === 1);
  if (first) {
    const u = byUid.get(first.uid)!;
    const def = content.heroes[u.heroId];
    const sec = Math.max(1, Math.round(first.time));
    const fix = def?.role === 'tank'
      ? 'Nâng máu, thủ cho tướng này hoặc thêm người hồi máu, tạo khiên.'
      : def && (def.role === 'mage' || def.role === 'support' || def.role === 'healer' || def.role === 'control')
        ? 'Lùi tướng này về hàng sau, đặt một đỡ đòn đứng che phía trước.'
        : 'Thêm một đỡ đòn đứng trước để chia đòn, hoặc nâng trang bị cho tướng này.';
    tips.push({ id: 'firstFall', heroId: u.heroId, text: `${name(first.uid)} ngã đầu tiên ở giây ${sec}. ${fix}` });
  }

  // Địch gây nhiều sát thương nhất.
  const top = [...foes].sort((a, b) => (log.damageDealt[b.uid] ?? 0) - (log.damageDealt[a.uid] ?? 0))[0];
  const foeTotal = foes.reduce((s, u) => s + (log.damageDealt[u.uid] ?? 0), 0);
  if (top && foeTotal > 0) {
    const share = Math.round(((log.damageDealt[top.uid] ?? 0) / foeTotal) * 100);
    const tf = factionOf(content, top.heroId);
    const counterF = tf ? Object.values(content.factions).find(f => f.beats === tf) : undefined;
    const how = counterF ? ` Tướng phe ${counterF.name} khắc ${content.factions[tf!]!.name}, đánh nó đau hơn.` : '';
    tips.push({ id: 'topThreat', heroId: top.heroId, text: `${name(top.uid)} gây ${share}% sát thương phía địch.${how}` });
  }

  // Bị khắc nhiều hơn khắc.
  const team = allies.map(u => ({ heroId: u.heroId, cell: u.cell, level: u.level }));
  const enemy = foes.map(u => ({ heroId: u.heroId, cell: u.cell, level: u.level }));
  const cr = counterReport(team, enemy, content);
  if (cr.risk > cr.edge && cr.risk >= 2) {
    tips.push({ id: 'counter', text: `Đội địch khắc ${cr.marks.filter(m => m.beatenBy.length).length} tướng của ta. Thử đổi sang tướng phe khắc lại đội địch.` });
  }

  // Thua vì hết giờ: địch còn máu, đội ta thiếu sát thương.
  const timeout = maxTime !== undefined && log.duration >= maxTime - 0.05 && allies.some(u => (log.finalHp[u.uid] ?? 0) > 0);
  if (timeout) {
    tips.push({ id: 'timeout', text: 'Hết giờ mà chưa hạ hết địch. Đội cần thêm sát thương: đổi bớt người hồi máu, hỗ trợ lấy tướng đánh mạnh.' });
  } else {
    const ours = allies.reduce((s, u) => s + (log.damageDealt[u.uid] ?? 0), 0);
    const foeHp = foes.reduce((s, u) => s + u.maxHp, 0);
    if (foeHp > 0 && ours < foeHp * 0.4) {
      tips.push({ id: 'lowDamage', text: `Đội ta mới gây được ${Math.round((ours / foeHp) * 100)}% tổng máu địch. Lên cấp, sao cho tướng gây sát thương chính trước.` });
    }
  }
  return tips.slice(0, 3);
}
