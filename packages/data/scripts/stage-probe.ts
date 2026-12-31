// Soi một ải với một đội mẫu: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/stage-probe.ts <ải> <ngày mẫu> [seeds] [cấp cuối chương].
// In đội địch, rồi từng trận: thắng thua, thời gian, máu còn lại hai phe. Dùng khi một ải mốc lệch hẳn đường cong.
import { hashSeed, simulateBattle } from '@nxt/sim';
import { campaign, content, stageDef, stageChapterId } from '../src';
import { CHAPTER_REFS, NEWBIE_REFS, sampleTeam } from './campaign-lib';

declare const console: { log(...a: unknown[]): void };

export function main(args: string[]): number {
  const stage = Number(args[0] ?? 1);
  // Ngày mẫu tìm trong NEWBIE_REFS (người mới, chuẩn đường cong chiến dịch) trước, rồi CHAPTER_REFS (mẫu ba SSR cũ).
  const day = Number(args[1] ?? 1);
  const smp = NEWBIE_REFS.find(s => s.day === day) ?? CHAPTER_REFS.find(s => s.day === day) ?? NEWBIE_REFS[0]!;
  const seeds = Number(args[2] ?? 5);
  // Tham số thứ tư: cấp cuối chương tạm thay enemy.level[1] (không ghi file).
  if (args[3]) campaign.chapters[stageChapterId(stage) - 1]!.enemy.level[1] = Number(args[3]);
  const s = stageDef(stage);
  console.log(`ải ${s.label}: ${s.team.units.map(u => `${u.name ?? u.heroId} c${u.level} ${u.star}s ô${u.cell}${u.boss ? ' boss' : ''}`).join(', ')}`);
  const team = sampleTeam(smp);
  for (let i = 0; i < seeds; i++) {
    const log = simulateBattle({ seed: hashSeed('mau', stage, i), left: { units: team }, right: s.team, ...(s.modifiers ? { modifiers: s.modifiers } : {}) }, content);
    console.log(`hạt ${i}: ${log.winner === 0 ? 'THẮNG' : log.winner === 1 ? 'thua' : 'hòa'} ${log.duration.toFixed(1)} giây, máu cuối ${JSON.stringify(log.finalHp)}`);
  }
  return 0;
}
