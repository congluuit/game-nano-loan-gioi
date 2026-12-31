// Dò độ khó elite.json: pnpm --filter @nxt/data elite:tune [--seeds N] [--only 3-20] [--write].
// Mỗi ải: starAdd lớn nhất (từ starAdd chung xuống 0) mà mẫu tham chiếu chương (elite-lib refOf: người không nạp vừa qua trọn
// chương) còn thắng WIN_TARGET khi bonus ở sàn BONUS_FLOOR, rồi bonus lớn nhất (bước 0,01, tới HI) còn đạt WIN_TARGET (10: 75%,
// 20: 70%, 30: 65%). Tỷ lệ thắng là trung bình bốn đội refTeams (elite-lib eliteWinRate). Thắng theo bonus gần như đơn điệu nên
// tìm nhị phân, rồi lùi từng bước nếu nhiễu làm tỷ lệ tụt dưới mục tiêu. starAdd 0 mà vẫn chưa đạt thì cho bonus xuống LO.
// Bonus, starAdd ghi ở từng ải (bonus chương bỏ; starAdd bằng starAdd chung thì không ghi). Luật biến đổi của chương đã tính
// trong trận nên ải luật nặng tự nhận bonus thấp hơn.
// --write ghi vào src/elite.json (theo bố cục formatEliteJson); không có thì chỉ in.
import { readFileSync, writeFileSync } from 'node:fs';
import { ELITE_IDS, eliteData, parseEliteId } from '../src';
import type { EliteData } from '../src';
import { BONUS_FLOOR, eliteWinRate, formatEliteJson, refOf, WIN_TARGET } from './elite-lib';

declare const console: { log(...a: unknown[]): void };
declare const process: { cwd(): string };

const LO = -0.9, HI = 3;

export function main(args: string[]): number {
  const i = args.indexOf('--seeds');
  const seeds = i >= 0 ? Number(args[i + 1]) : 32;
  const o = args.indexOf('--only');
  const only = o >= 0 ? args[o + 1]!.split(',') : null;
  const d = JSON.parse(JSON.stringify(eliteData)) as EliteData;
  for (const c of d.chapters) {
    // Gộp bonus chương vào ải để dò từng ải độc lập.
    if (c.bonus) for (const s of c.stages) s.bonus = Math.round(((s.bonus ?? 0) + c.bonus) * 100) / 100;
    delete c.bonus;
  }
  for (const id of ELITE_IDS) {
    if (only && !only.includes(id)) continue;
    const p = parseEliteId(id)!;
    const st = d.chapters.find(c => c.chapter === p.chapter)!.stages.find(s => s.at === p.at)!;
    const ref = refOf(p.chapter);
    const target = WIN_TARGET[p.at] ?? 0.7;
    const rate = (b: number) => {
      st.bonus = Math.round(b * 100) / 100;
      return eliteWinRate(id, ref, seeds, d);
    };
    let add = d.starAdd;
    for (; add > 0; add--) {
      st.starAdd = add;
      if (rate(BONUS_FLOOR) >= target) break;
    }
    st.starAdd = add;
    let lo = add > 0 ? BONUS_FLOOR : LO, hi = HI;
    if (rate(lo) < target) {
      console.log(`${id}: starAdd 0, bonus ${lo} vẫn thắng dưới ${target}, cần đổi luật`);
      st.bonus = lo;
    } else if (rate(hi) >= target) {
      console.log(`${id}: starAdd ${add}, bonus ${HI} vẫn thắng từ ${target}`);
      st.bonus = HI;
    } else {
      while (hi - lo > 0.01) {
        const mid = (lo + hi) / 2;
        if (rate(mid) >= target) lo = mid;
        else hi = mid;
      }
      let b = Math.floor(lo * 100) / 100;
      while (b > LO && rate(b) < target) b = Math.round((b - 0.01) * 100) / 100;
      const won = rate(b);
      console.log(`${id} (ngày ${ref.day}): starAdd ${add}, bonus ${b}, thắng ${Math.round(won * 100)}%`);
    }
    if (st.bonus === 0) delete st.bonus;
    if (st.starAdd === d.starAdd) delete st.starAdd;
  }
  if (args.includes('--write')) {
    const file = `${process.cwd().replace(/\\/g, '/')}/src/elite.json`;
    readFileSync(file, 'utf8');
    writeFileSync(file, formatEliteJson(d));
    console.log(`đã ghi ${file}`);
  }
  return 0;
}
