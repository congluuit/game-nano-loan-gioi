// Chạy bot 30 ngày cho ba hồ sơ và in bảng ngày N. Vòng tuần (Banner Tuần, Tích Quay, Tích
// Tiêu, Đổi Thưởng, Nhập Môn, lễ, Ấn Thiên Mệnh), nhiều ngày bắt đầu, cột UR có, Ấn có, tóm tắt mỗi tuần.
// Chạy: pnpm simulate [--days 30] [--profile f2p|monthly|mid] [--seed 1] [--seeds 1,2,3] [--start 2026-11-16,2027-02-03] [--all]
//   [--gate 210] [--income] [--brief] [--hoard 7] [--legacy-events] [--legacy-modes]
// --all in mọi ngày thay vì chỉ ngày mốc 1, 3, 7, 14, 30 (và mỗi 7 ngày sau đó); --income in thu nhập cả kỳ theo nguồn và kim cương
// tiêu theo lệnh; --start là ngày bắt đầu (05:00 giờ Việt Nam, người chơi mới tinh), mặc định (BOT_START); --seeds chạy
// nhiều seed; --gate N giả lập cổng mở Banner Tuần ở ải N (đề xuất, core chưa có); --brief chỉ in dòng tóm tắt (ngày có UR đầu, ngày Ấn đủ Thăng UR, ngày Thăng UR, kim cương kiếm từng tuần).
// Dòng tóm tắt có ngày mở Binh Khí đầu và Tinh Hồn kiếm theo tuần; --weapon-est me_cung,bang_chien chọn tiệm ước lượng
// (chế độ bot chưa chơi), --weapon-est none là chỉ tính nguồn bot thật sự mua.
// Cột LT sao, LT cấp, LT mảnh kiếm (Linh Thú đang mang, mảnh của con đó kiếm từ đầu); dòng tóm tắt Linh Thú (ngày có, ngày
// đủ 5 sao, mảnh con đang mang mỗi ngày từ ngày có, sao và cấp ngày 14, 30, 42); --income in thêm mảnh Linh Thú theo nguồn và lượt mua
// Tiệm Đấu Trường. Nhiều seed thì cuối mỗi hồ sơ in dòng gộp ngày đủ 5 sao.
// Bot chơi đủ sự kiện (Tân Thủ, Boss Sự Kiện, Để sau của stunt), --legacy-events là bot như trước đây;
// --hoard N là người để dành kim cương N ngày trước lễ giảm giá mọi cửa hàng (Thứ Sáu Đen) rồi tiêu dồn; dòng tóm tắt có Boss Sự Kiện
// (lượt, phần trăm bào, sát thương mỗi ngày), điểm sự kiện mỗi ngày của lượt có máu chung theo điểm (Gỡ Quảng Cáo), ngày giảm giá.
// Nhóm B: bot chơi thêm Tháp Phe, Giữ Cổng, Mê Cung, Đi Công Tác, Cộng Hưởng, Bảo Vật (bot.ts đầu file); cột T.Phe (tổng
// tầng Tháp Phe), Cổng (lượt Giữ Cổng), MC (tầng Mê Cung tuần đang chạy), dòng tóm tắt chế độ; --legacy-modes là bot như trước đó.
import { BOT_START, PET_STARTER, simulateDays, type BotDayRow, type BotProfile, type BotRun } from '../packages/core/test/bot/bot';

const PROFILES: BotProfile[] = ['f2p', 'monthly', 'mid'];
const MILESTONES = [1, 3, 7, 14, 30];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const COLS: { head: string; get: (r: BotDayRow) => string | number }[] = [
  { head: 'ngày', get: r => r.day },
  { head: 'ải', get: r => r.stage },
  { head: 'chương', get: r => r.chapter },
  { head: 'lực chiến', get: r => r.power },
  { head: 'KC có', get: r => r.diamonds },
  { head: 'KC kiếm', get: r => r.diamondsEarned },
  { head: 'KC tiêu', get: r => r.diamondsSpent },
  { head: 'vàng', get: r => r.gold },
  { head: 'tướng', get: r => r.heroes },
  { head: 'SSR', get: r => r.ssr },
  { head: 'UR có', get: r => r.ur },
  { head: 'thăng', get: r => r.ascended },
  { head: 'cấp', get: r => r.topLevel },
  { head: 'sao', get: r => r.topStar },
  { head: 'bậc đồ', get: r => r.equipTier },
  { head: 'tháp', get: r => r.towerFloor },
  { head: 'đấu trường', get: r => r.arenaPoints },
  { head: 'phù', get: r => r.tickets },
  { head: 'phù kiếm', get: r => r.ticketsEarned },
  { head: 'quay tuần', get: r => r.weeklyPulls },
  { head: 'Binh Khí', get: r => r.weapon },
  { head: 'Tinh Hồn', get: r => r.weaponMat },
  { head: 'Ấn có', get: r => r.an },
  { head: 'Ấn kiếm', get: r => r.anEarned },
  { head: 'LT sao', get: r => r.petStar },
  { head: 'LT cấp', get: r => r.petLevel },
  { head: 'LT mảnh kiếm', get: r => r.petShardsEarned },
  { head: 'T.Phe', get: r => r.factionFloors },
  { head: 'Cổng', get: r => r.gateRuns },
  { head: 'MC', get: r => r.mazeCleared },
  { head: 'thua', get: r => r.losses }
];

function table(rows: BotDayRow[]): string {
  const cells = [COLS.map(c => c.head), ...rows.map(r => COLS.map(c => String(c.get(r))))];
  const width = COLS.map((_, i) => Math.max(...cells.map(row => row[i]!.length)));
  return cells.map(row => row.map((v, i) => v.padStart(width[i]!)).join('  ')).join('\n');
}

/** Mốc ms 05:00 giờ Việt Nam của ngày YYYY-MM-DD. */
function startOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!, 5 - 7, 0, 0);
}

/** Kim cương kiếm theo tuần chơi (ngày 1 tới 7 là tuần 1). */
function weeklyGems(run: BotRun): number[] {
  const out: number[] = [];
  for (const r of run.rows) out[Math.floor((r.day - 1) / 7)] = (out[Math.floor((r.day - 1) / 7)] ?? 0) + r.diamondsEarned;
  return out;
}

const week = (day: number | null) => (day === null ? 'chưa' : `ngày ${day} (tuần ${Math.ceil(day / 7)})`);

/** Dòng tóm tắt Linh Thú: ngày có, ngày đủ 5 sao, mảnh con đang mang mỗi ngày, sao và cấp ở các ngày mốc. */
function petLine(run: BotRun): string {
  const last = run.rows.at(-1)!;
  const span = run.petDay === null ? 0 : last.day - run.petDay + 1;
  const perDay = span > 0 ? (last.petShardsEarned / span).toFixed(2) : '0';
  const at = [14, 30, 42, 60].filter(d => d <= last.day).map(d => {
    const r = run.rows[d - 1]!;
    return `ngày ${d} ${r.petStar} sao cấp ${r.petLevel}`;
  });
  return `Linh Thú ${PET_STARTER}: có ${week(run.petDay)}; đủ 5 sao ${week(run.petMaxStarDay)}; mảnh con đang mang ${perDay} mỗi ngày (${last.petShardsEarned} trong ${span} ngày); ${at.join(', ')}`;
}

/** Boss Sự Kiện theo lượt, điểm mỗi ngày của sự kiện máu chung theo điểm, ngày giảm giá có lời. */
function eventLines(run: BotRun): string[] {
  const out: string[] = [];
  const by = new Map<string, BotRun['bossHits']>();
  for (const h of run.bossHits) by.set(h.event, [...(by.get(h.event) ?? []), h]);
  for (const [ev, hs] of by) {
    const pct = hs.map(h => h.pct);
    const days = new Set(hs.map(h => h.day)).size;
    out.push(`Boss Sự Kiện ${ev}: ${hs.length} lượt, phần trăm ${Math.min(...pct)} tới ${Math.max(...pct)} (trung bình ${(pct.reduce((a, b) => a + b, 0) / pct.length).toFixed(1)}), sát thương ${Math.round(hs.reduce((a, h) => a + h.damage, 0) / days / 1e4) / 100} triệu mỗi ngày`);
  }
  for (const [k, xs] of Object.entries(run.eventPoints)) {
    if (!k.startsWith('go_quang_cao@')) continue;
    out.push(`điểm ${k.split('@')[0]} cuối từng ngày: ${xs.map(x => x.points).join(', ')} (${Math.round(xs.at(-1)!.points / xs.length)} mỗi ngày)`);
  }
  for (const r of run.rows) if (r.saleSaved > 0) out.push(`ngày ${r.day} giảm giá: tiêu ở cửa hàng ${r.gemShopPaid}, lời ${r.saleSaved}`);
  return out;
}

function main(): void {
  const days = Number(arg('days') ?? 30);
  const seeds = (arg('seeds') ?? arg('seed') ?? '1').split(',').map(Number);
  const starts = (arg('start') ?? '').split(',').filter(Boolean);
  const only = arg('profile') as BotProfile | undefined;
  const all = process.argv.includes('--all');
  const brief = process.argv.includes('--brief');
  const gate = arg('gate') ? Number(arg('gate')) : undefined;
  const legacy = process.argv.includes('--legacy-events');
  const legacyModes = process.argv.includes('--legacy-modes');
  const hoard = arg('hoard') ? Number(arg('hoard')) : 0;
  const estArg = arg('weapon-est');
  const est = estArg === undefined ? undefined : estArg === 'none' ? [] : estArg.split(',').filter(Boolean);
  const t0 = Date.now();
  for (const startIso of starts.length ? starts : [null]) {
    const startAt = startIso ? startOf(startIso) : BOT_START;
    const label = startIso ?? new Date(BOT_START + 7 * 3_600_000).toISOString().slice(0, 10);
    for (const profile of only ? [only] : PROFILES) {
      const maxStarDays: string[] = [];
      for (const seed of seeds) {
        const t = Date.now();
        const run = simulateDays({
          profile, days, seed, startAt, ...(gate !== undefined ? { weeklyGate: gate } : {}), ...(est !== undefined ? { weaponEstShops: est } : {}),
          ...(legacy ? { fullEvents: false } : {}), ...(hoard ? { hoardDays: hoard } : {}), ...(legacyModes ? { legacyModes: true } : {})
        });
        const earned = run.rows.reduce((n, r) => n + r.diamondsEarned, 0);
        const sec = ((Date.now() - t) / 1000).toFixed(1);
        console.log(`\n${profile} từ ${label} (${days} ngày, seed ${seed}${gate !== undefined ? `, cổng Banner Tuần ải ${gate}` : ''}, ${sec} giây); kim cương kiếm cả kỳ ${earned}, trung bình ${Math.round(earned / days)} mỗi ngày`);
        console.log(`  UR đầu: ${week(run.firstUrDay)}; Ấn kiếm đủ Thăng UR: ${week(run.anFullDay)}; Thăng UR đầu: ${week(run.ascendDay)}`);
        console.log(`  kim cương kiếm từng tuần: ${weeklyGems(run).join(', ')}`);
        console.log(`  phù Thiên Thư kiếm cộng dồn cuối mỗi tuần: ${run.rows.filter(r => r.day % 7 === 0).map(r => r.ticketsEarned).join(', ')}`);
        console.log(`  Binh Khí đầu: ${week(run.weaponDay)}; Tinh Hồn kiếm cộng dồn cuối mỗi tuần: ${run.rows.filter(r => r.day % 7 === 0).map(r => r.weaponMatEarned).join(', ')}`);
        console.log(`  ${petLine(run)}`);
        const last = run.rows.at(-1)!;
        console.log(`  chế độ (nhóm B): Tháp Phe tổng tầng ${last.factionFloors}, Giữ Cổng ${last.gateRuns} lượt, Mê Cung tuần cuối ${last.mazeCleared} tầng, Đi Công Tác ${last.expeditions} lượt, ô Cộng Hưởng ${last.resonance}, tướng có Bảo Vật ${last.artifacts}`);
        for (const line of eventLines(run)) console.log(`  ${line}`);
        maxStarDays.push(`seed ${seed}: ${run.petMaxStarDay ?? 'chưa'}`);
        if (brief) continue;
        const rows = all ? run.rows : run.rows.filter(r => MILESTONES.includes(r.day) || r.day === days || (r.day > 30 && r.day % 7 === 0));
        console.log(table(rows));
        if (process.argv.includes('--income')) {
          for (const [item, src] of Object.entries(run.income)) {
            const parts = Object.entries(src).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`);
            console.log(`  thu ${item}: ${parts.join(', ')}`);
          }
          console.log(`  tiêu kim cương: ${Object.entries(run.gemSpend).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
          const weeks = Math.max(1, Math.ceil(days / 7));
          const arena = Object.entries(run.shopBuys).filter(([k]) => k.startsWith('danh_vong/')).map(([k, v]) => `${k.slice(10)} ${v} (${(v / weeks).toFixed(2)} mỗi tuần)`);
          console.log(`  Tiệm Đấu Trường đã mua: ${arena.join(', ') || 'không'}`);
          const pets = Object.entries(run.shopBuys).filter(([k]) => k.endsWith('/manh_linhthu') || k.endsWith('/linh_thuc')).map(([k, v]) => `${k} ${v}`);
          console.log(`  món Linh Thú đã mua: ${pets.join(', ') || 'không'}`);
        }
      }
      if (seeds.length > 1) console.log(`\n${profile}: ngày Linh Thú đủ 5 sao ${maxStarDays.join(', ')}`);
    }
  }
  console.log(`\nTổng thời gian ${((Date.now() - t0) / 1000).toFixed(1)} giây`);
}

main();
