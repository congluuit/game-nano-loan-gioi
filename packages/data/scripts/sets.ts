// In bảng giá trị nội tại bộ 4 món đo bằng sim (cách đo ở set-lib.ts). Chạy: pnpm --filter @nxt/data exec tsx scripts/sets.ts [seeds]
import { measureSet, PROBE, setsWithPassive } from './set-lib';

const seeds = Number(process.argv[2] ?? 12);
console.log(`Bộ 4 món: margin nội tại, margin dò +${PROBE * 100}% (stat của scoreAs), margin scoreAs đang ghi; tương đương đo được (${seeds} seed mỗi đội)`);
for (const set of setsWithPassive()) {
  const t = Date.now();
  const r = measureSet(set, seeds);
  console.log(
    `${r.id.padEnd(11)} ${r.stat.padEnd(4)} ghi ${r.current.toFixed(2)}  nội tại ${r.passive.toFixed(3)}  dò ${r.probe.toFixed(3)}  scoreAs ${r.scored.toFixed(3)}  ` +
    `đo ${r.measured.toFixed(2)}  theo thắng thua ${r.byScore.toFixed(2)} (điểm ${r.winPassive.toFixed(3)}, dò ${r.winProbe.toFixed(3)})  từng đội ${JSON.stringify(r.teams)}  ${Math.round((Date.now() - t) / 1000)} giây`
  );
}
