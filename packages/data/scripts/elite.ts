// In bảng cân bằng Phó bản tinh anh: pnpm --filter @nxt/data elite [--seeds N] [--days] [--proof] [--shards] [--week W].
//   Mặc định: từng ải với mẫu tham chiếu của chương (CHAPTER_REFS, người vừa qua trọn chương), rồi bảng theo ngày.
//   --days: chỉ bảng theo ngày (mẫu ngày N đánh Tinh Anh mọi chương đã qua, trung bình 3 ải).
//   --proof: mẫu sớm nhất đạt đủ 3 sao ở từng ải (threeStarProof).
//   --shards: lý do số mảnh (shardPlan) và lịch tuần W (mặc định tuần 0 đến 2).
// Quy ước đội mẫu, mục tiêu tỷ lệ thắng, lý do lịch mảnh ở đầu scripts/elite-lib.ts.
import { ELITE_IDS, eliteStage } from '../src';
import { CHAPTER_REFS } from './campaign-lib';
import { dayEliteTable, formatDayRow, refOf, shardPlan, stageLine, threeStarProof, weekShards } from './elite-lib';

declare const console: { log(...a: unknown[]): void };

export function main(args: string[]): number {
  const num = (flag: string, def: number) => {
    const i = args.indexOf(flag);
    return i >= 0 ? Number(args[i + 1]) : def;
  };
  const seeds = num('--seeds', 20);
  const only = ['--days', '--proof', '--shards'].filter(f => args.includes(f));
  const want = (f: string) => only.length === 0 || only.includes(f);

  if (only.length === 0) {
    console.log(`Từng ải, mẫu tham chiếu của chương (${seeds} hạt giống):`);
    for (const id of ELITE_IDS) {
      const full = eliteStage(id)!;
      const s = refOf(full.chapter);
      console.log(`  ngày ${s.day} ${stageLine(full, s, seeds).line}`);
    }
  }
  if (want('--days')) {
    console.log(`Theo ngày (mẫu ngày N đánh mọi chương đã qua, trung bình 3 ải, ${seeds} hạt giống):`);
    for (const r of dayEliteTable(seeds, CHAPTER_REFS)) console.log(`  ${formatDayRow(r)}`);
  }
  if (args.includes('--proof')) {
    console.log('3 sao: mẫu sớm nhất đạt đủ 3 điều kiện:');
    for (const id of ELITE_IDS) {
      const p = threeStarProof(eliteStage(id)!);
      console.log(`  ${id}: ${p ? `ngày ${p.sample.day} (${p.sample.note}), hạt giống ${p.seed}` : 'không mẫu nào đạt'}`);
    }
  }
  if (args.includes('--shards')) {
    console.log('Mảnh mỗi lần thắng (3 vé mỗi ngày dồn vào một tướng):');
    for (const l of shardPlan()) console.log(`  ${l}`);
    const w = args.includes('--week') ? [num('--week', 0)] : [0, 1, 2];
    for (const week of w) {
      const m = weekShards(week);
      console.log(`  tuần ${week}: ${Object.entries(m).map(([id, h]) => `${id} ${h}`).join(', ')}`);
    }
  }
  return 0;
}
