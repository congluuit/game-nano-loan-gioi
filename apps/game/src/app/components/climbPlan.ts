// Phần thuần của Tháp tự leo (climbPlan.ts), components/TowerClimb.tsx dùng:
//   clashFromLog(log): rút hai đội và hai đòn (mỗi bên một, số sát thương thật của trận) từ BattleLog để sân rút gọn diễn.
//     Bên thắng ra đòn sau cùng cho nhịp "kết liễu"; bên nào chưa kịp đánh trúng ai thì không có đòn của bên đó.
//   rulesKey(rules): khóa so luật tầng, để dừng khi tầng kế có luật khác tầng vừa qua (tầng 11 bắt buộc Trường Xà Trận).
//   streakLine(streak, seed) và lossLine(seed): câu thoại hài theo mốc thắng liền (STREAK_MARKS, rồi mỗi 10 tầng), thua thì
//     một câu tự ái. Người nói: một tướng trong đội hoặc Thực Tập Sinh (speaker 'tts' bắt buộc ở câu ghi sẵn).
//   mergeReward(a, b): cộng dồn thưởng các tầng để hiện một lần khi dừng.
import type { Reward } from '@nxt/data';
import type { BattleLog, LineupRule } from '@nxt/sim';
import type { ClashScript, ClashStrike, ClashUnit } from '../../battle/clash/ClashStage';

/** Tối đa số tướng mỗi bên đứng trên sân rút gọn. */
export const CLASH_MAX = 6;

export interface ClashPlan { left: ClashUnit[]; right: ClashUnit[]; script: ClashScript; win: boolean }

export function clashFromLog(log: BattleLog): ClashPlan {
  const units = log.units.filter(u => !u.spawn);
  const left = units.filter(u => u.side === 0).slice(0, CLASH_MAX);
  const right = units.filter(u => u.side === 1).slice(0, CLASH_MAX);
  const index = new Map<string, { side: 0 | 1; i: number }>();
  left.forEach((u, i) => index.set(u.uid, { side: 0, i }));
  right.forEach((u, i) => index.set(u.uid, { side: 1, i }));
  const first: [ClashStrike | null, ClashStrike | null] = [null, null];
  for (const e of log.events) {
    if (e.t !== 'impact') continue;
    const a = index.get(e.actor);
    if (!a || first[a.side]) continue;
    for (const h of e.hits) {
      if (h.kind !== 'damage' || h.amount <= 0) continue;
      const tg = index.get(h.target);
      if (!tg || tg.side === a.side) continue;
      first[a.side] = { side: a.side, actor: a.i, target: tg.i, amount: h.amount, crit: h.crit };
      break;
    }
    if (first[0] && first[1]) break;
  }
  const win = log.winner === 0;
  const order = win ? [first[1], first[0]] : [first[0], first[1]];
  return {
    left: left.map(u => ({ heroId: u.heroId, cell: u.cell, boss: u.boss })),
    right: right.map(u => ({ heroId: u.heroId, cell: u.cell, boss: u.boss })),
    script: { strikes: order.filter((s): s is ClashStrike => !!s), winner: log.winner },
    win
  };
}

export const rulesKey = (rules: readonly LineupRule[]) => JSON.stringify(rules);

export function mergeReward(a: Reward, b: Reward): Reward {
  const out = a.map(r => ({ ...r }));
  for (const r of b) {
    const hit = out.find(x => x.item === r.item);
    if (hit) hit.qty += r.qty;
    else out.push({ ...r });
  }
  return out;
}

/** Một câu thoại; speaker 'tts' là Thực Tập Sinh, bỏ trống là một tướng trong đội. */
export interface ClimbLine { text: string; speaker?: 'tts' }

/** Mốc thắng liền có câu thoại; sau mốc cuối thì mỗi 10 tầng một câu. */
export const STREAK_MARKS = [3, 5, 10, 20] as const;

export const STREAK_LINES: readonly ClimbLine[] = [
  { text: 'Chán luôn, game là dễ.' },
  { text: 'Sếp ơi, tầng này ai xây mà mỏng vậy?' },
  { text: 'Leo kiểu này chiều nay chạm mây.' },
  { text: 'Đánh xong còn kịp về ăn cơm, sếp.' },
  { text: 'Quái tầng này chưa ăn sáng hay sao ấy.' },
  { text: 'Sếp cứ ngồi uống trà, để em lo.' },
  { text: 'Thang máy hỏng thì leo bộ, có sao đâu.' },
  { text: 'Thắng nhiều quá, em hơi ngại.' },
  { text: 'Ai bảo tháp khó? Ra đây nói lại.' },
  { text: 'Em thề là chưa dùng hết sức đâu sếp.' },
  { text: 'Leo mỏi chân chứ không mỏi tay.' },
  { text: 'Đề nghị sếp tính lương theo tầng.' },
  { text: 'Em ghi biên bản: lại thắng, lại dễ.', speaker: 'tts' },
  { text: 'Báo cáo sếp, đội mình leo nhanh hơn thang máy.', speaker: 'tts' }
];

export const LOSS_LINES: readonly ClimbLine[] = [
  { text: 'Tại sàn trơn chứ em không có yếu.' },
  { text: 'Hôm nay em chưa khởi động, sếp ạ.' },
  { text: 'Em nhường đó, cho tầng này vui chút.' },
  { text: 'Sếp nâng cấp cho em rồi mình tính tiếp.' },
  { text: 'Báo cáo sếp: đội mình đang dỗi.', speaker: 'tts' }
];

/** Có nói ở chuỗi thắng streak không. */
export function isStreakMark(streak: number): boolean {
  const last = STREAK_MARKS[STREAK_MARKS.length - 1]!;
  return (STREAK_MARKS as readonly number[]).includes(streak) || (streak > last && streak % 10 === 0);
}

const pick = <T,>(list: readonly T[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length]!;

/** Câu cho chuỗi thắng streak, null khi không phải mốc. seed đổi câu giữa các lần (tầng, giờ). */
export function streakLine(streak: number, seed: number): ClimbLine | null {
  return isStreakMark(streak) ? pick(STREAK_LINES, seed + streak) : null;
}

export function lossLine(seed: number): ClimbLine {
  return pick(LOSS_LINES, seed);
}
