// Dò đường cong chiến dịch: pnpm --filter @nxt/data exec node scripts/run.mjs scripts/campaign-tune.ts [--seeds N] [--boss-seeds N] [--only 1,3] [--boss-only].
// --boss-only giữ enemy.bonus và boss nhỏ như chapters.json, chỉ dò lại boss chương (tinh chỉnh với bossSeeds lớn).
// Mặc định dò chương 2 trở đi; chương 1 có bảng opening chỉnh tay nên chỉ dò khi ghi --only 1.
// Cấp và sao địch của chương giữ như chapters.json (đường cong mượt theo cấp người chơi dự kiến). Với từng chương theo thứ
// tự, dùng đội tham chiếu NEWBIE_REFS (người mới không nạp vừa qua hết chương, scripts/campaign-lib.ts) của chương đó:
//   1. enemy.bonus (một số cho cả chương, bù độ mạnh yếu của pool tướng chương đó): ải thường khó nhất của chương (mọi ải
//      không phải boss) vẫn thắng ít nhất NORMAL_TARGET. Lấy ải khó nhất chứ không lấy trung bình vì kết quả từng ải gần như
//      0 hoặc 100% tùy đội hình ngẫu nhiên; trung bình 85% nghĩa là vài ải không thắng nổi và người chơi kẹt giữa chương;
//   2. boss nhỏ ải 10, 20: bonus riêng cao nhất (không quá 0) mà đội vẫn thắng ít nhất MINI_TARGET (boss nhỏ không là bức
//      tường cao hơn boss chương với đội cuối chương);
//   3. boss chương: bonus riêng để đội thắng ải 30 khoảng BOSS_TARGET (boss có cơ chế riêng nên mỗi con một số).
// Các bước đều chia đôi (tỷ lệ thắng giảm khi bonus tăng); ải thường đo seeds hạt giống trận, boss đo bossSeeds, chia đều cho
// bốn đội người mới của refTeams (đội mẫu và ba kiểu NEWBIE_VARIANTS), tỷ lệ thắng là trung bình bốn đội.
// In kết quả và JSON để chép vào chapters.json (enemy.bonus, boss.bonus, miniBosses[].bonus); không ghi file.
import { campaign, stageNumber } from '../src';
import { NEWBIE_REFS, refTeams, winRateAll } from './campaign-lib';

declare const console: { log(...a: unknown[]): void };

const NORMAL_TARGET = 0.6;
const MINI_TARGET = 0.9;
const BOSS_TARGET = 0.7;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function main(args: string[]): number {
  let seeds = 8, bossSeeds = 32;
  let only: number[] | null = null, bossOnly = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--seeds') seeds = Number(args[++i]);
    else if (args[i] === '--boss-seeds') bossSeeds = Number(args[++i]);
    else if (args[i] === '--only') only = args[++i]!.split(',').map(Number);
    else if (args[i] === '--boss-only') bossOnly = true;
  }
  const normals = Array.from({ length: campaign.stagesPerChapter }, (_, i) => i + 1).filter(i => i % campaign.bossEvery !== 0);
  const out: Record<number, { bonus: number; boss: number; minis: number[] }> = {};
  for (const ch of campaign.chapters) {
    // Chương 1 chỉnh tay theo bảng opening (luồng người mới); chỉ dò khi --only gọi tên.
    if (only ? !only.includes(ch.id) : ch.id === 1) continue;
    const ref = NEWBIE_REFS[ch.id - 1]!;
    const teams = refTeams(ref);
    const at = (idx: number, n = seeds) => winRateAll(teams, stageNumber(ch.id, idx), n);
    // Ải thường khó nhất, dừng sớm khi đã có ải dưới ngưỡng.
    const worst = () => {
      let min = 1;
      for (const i of normals) { min = Math.min(min, at(i)); if (min < NORMAL_TARGET) break; }
      return min;
    };
    // Chia đôi trên [lo, hi]: set(x) đặt số, ok() đúng khi đội còn đạt ngưỡng; trả số lớn nhất còn đạt.
    const bisect = (lo: number, hi: number, set: (x: number) => void, ok: () => boolean) => {
      for (let k = 0; k < 11; k++) {
        const mid = (lo + hi) / 2;
        set(round3(mid));
        if (ok()) lo = mid; else hi = mid;
      }
      set(round3(lo));
      return round3(lo);
    };
    const bonus = bossOnly ? ch.enemy.bonus ?? 0 : bisect(-0.45, 2.5, x => { ch.enemy.bonus = x; }, () => worst() >= NORMAL_TARGET);
    const normalRate = worst();
    const minis = bossOnly ? ch.miniBosses.map(m => m.bonus ?? 0) : ch.miniBosses.map((m, k) => {
      const idx = (k + 1) * campaign.bossEvery;
      m.bonus = 0;
      return at(idx, bossSeeds) >= MINI_TARGET ? 0 : bisect(-0.45, 0, x => { m.bonus = x; }, () => at(idx, bossSeeds) >= MINI_TARGET);
    });
    const boss = bisect(-0.45, 2.5, x => { ch.boss.bonus = x; }, () => at(30, bossSeeds) >= BOSS_TARGET);
    const bossRate = at(30, bossSeeds);
    out[ch.id] = { bonus, boss, minis };
    console.log(`chương ${ch.id} (mẫu ngày ${ref.day}): cấp ${ch.enemy.level.join('-')}, sao ${ch.enemy.star.join('-')}, bonus ${bonus} ` +
      `(ải thường khó nhất thắng ${Math.round(normalRate * 100)}%), boss nhỏ ${minis.join(', ')}, boss chương ${boss} (thắng ${Math.round(bossRate * 100)}%)`);
  }
  console.log(JSON.stringify(out));
  return 0;
}
