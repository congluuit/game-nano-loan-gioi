// Báo cáo cân bằng: đội mặc định ở các mức cấp đánh các ải, và từng tướng so với mẫu cùng vai cùng bậc (scripts/balance-lib.ts).
// Không phải test đúng sai tuyệt đối, chỉ chặn những cấu hình làm game hỏng (ải 1 thua, trận quá dài hoặc quá ngắn).
import { describe, expect, it } from 'vitest';

declare const console: { log(...a: unknown[]): void };
import { hashSeed, heroStats, powerOf, simulateBattle } from '@nxt/sim';
import type { Content, HeroDef } from '@nxt/sim';
import { content, DEFAULT_LINEUP, stageDef } from '../src';
import { DEFAULT_CONFIG, formatOutliers, formatRows, runBalance } from '../scripts/balance-lib';
import { dayTable, NEWBIE_REFS } from '../scripts/campaign-lib';

/**
 * Ngưỡng cân bằng tướng: không tướng nào có điểm trên 75% hoặc dưới 25% so với mẫu cùng vai cùng bậc.
 * false: chỉ in danh sách lệch, không làm đỏ. Bật ở bước ghép sau khi tinh chỉnh chỉ số.
 * Bảng đầy đủ: pnpm --filter @nxt/data balance.
 */
const ENFORCE_HERO_THRESHOLDS = true;

/**
 * Tướng gốc vượt ngưỡng nhưng giữ nguyên ở để không đổi cân bằng chiến dịch đã chốt ở (đội mặc định có
 * Gia Cát Lượng, chương 1 đến 5 dùng cả ba). Đo lần ghép: gia_cat_luong 100%, thanh_giong 100%, chu_cuoi 83%.
 * (cân bằng 30 ngày) xét lại cùng đường cong sức mạnh; tướng mới không được thêm vào danh sách này.
 * thanh_giong ra khỏi danh sách: Ba Tuổi cộng dồn tối đa 3 lần, máu gốc 1800 (đo 63%).
 */
const LEGACY_EXEMPT: ReadonlySet<string> = new Set(['gia_cat_luong', 'chu_cuoi']);

/**
 * Ngưỡng đội mẫu ngày N (test 'đội mẫu ngày N đánh ải mốc'): thắng ải mốc của mình DAY_OWN, ải mốc của
 * mẫu kế tiếp không quá DAY_NEXT_MAX. Đổi chỉ số tướng, quái hay luật sim mà test đỏ thì chạy lại
 * pnpm --filter @nxt/data campaign:tune (mặc định chương 2 đến 10) rồi chép số vào chapters.json (enemy.bonus, boss.bonus,
 * miniBosses bonus); chương 1 chỉnh tay theo bảng opening. Đổi kinh tế làm bot f2p mạnh lên hay yếu đi thì đo lại đội bot
 * (`pnpm simulate`) và chỉnh NEWBIE_REFS trước.
 */
const ENFORCE_DAY_SAMPLES = true;
const DAY_OWN: [number, number] = [0.6, 0.8];
const DAY_NEXT_MAX = 0.2;

const lineupAt = (level: number) => DEFAULT_LINEUP.map(u => ({ ...u, level }));
/** Đội người mới không nạp (NEWBIE_REFS chương 2, sao khởi điểm) ở cấp level: đội người chơi mới thật sự đánh 50 ải đầu. */
const newbieAt = (level: number) => NEWBIE_REFS[1]!.lineup!.map(u => ({ heroId: u.heroId, cell: u.cell, level }));

/** Dấu vân tay 50 ải của đội mặc định ở cấp bằng địch. Bỏ sự kiện proc (chỉ để client diễn nội tại phản ứng). */
function stageFingerprint(c: Content): number {
  const parts: string[] = [];
  for (let n = 1; n <= 50; n++) {
    const s = stageDef(n);
    const log = simulateBattle({ seed: s.seed, left: { units: lineupAt(s.enemyLevel) }, right: s.team }, c);
    expect(log.inputs).toEqual([]);
    parts.push(JSON.stringify([log.winner, log.duration, log.finalHp, log.damageDealt, log.events.filter(e => e.t !== 'proc')]));
  }
  return hashSeed(...parts);
}

/**
 * Bộ chiêu gốc của mọi tướng: bỏ ultimate.upgrade, passive.awakened, passive.extra mà thêm vào dữ liệu, và transcend (UR có
 * Chiêu Thiên Mệnh từ 1 sao; đưa Tào Tháo, Ngộ Không làm địch chương 1, 2 lên UR).
 */
function bareContent(c: Content): Content {
  const bare = (h: HeroDef): HeroDef => {
    const passive = { name: h.passive.name, desc: h.passive.desc, effect: h.passive.effect };
    const { transcend: _t, ...rest } = h;
    if (!rest.ultimate) return { ...rest, passive };
    const { upgrade: _u, ...ultimate } = rest.ultimate;
    return { ...rest, ultimate, passive };
  };
  return { ...c, heroes: Object.fromEntries(Object.entries(c.heroes).map(([id, h]) => [id, bare(h)])) };
}

describe('Cân bằng chiến dịch', () => {
  it('trận không có lệnh người chơi giữ nguyên kết quả', () => {
    // Dấu vân tay 50 ải của đội mặc định. Đổi luật hay số cân bằng có chủ đích thì cập nhật số; đổi mà không định đổi cân bằng
    // thì đây là lỗi. Hai số:
    //   bộ chiêu gốc (bỏ upgrade, awakened, extra): 1185674557, chụp ở bước 0 khi chỉ số đổi sang công thức
    //   2 và địch có sao theo chương. Số này đổi là engine hoặc chỉ số gốc đổi.
    //   dữ liệu đầy đủ: 2079036776, chụp sau data-roster-a (8a2d7a2) và data-roster-b (cfbb69a). Khác số cũ chỉ vì
    //   tướng gốc có ultimate.upgrade và địch chương 4, 5 có từ 4 sao nên tuyệt kỹ nâng cấp bật (bỏ riêng awakened, extra không
    //   đổi số). Upgrade của Chu Du dùng dot, của Ngụy Quân Tử dùng shield: sim-status đổi cách tính hai hiệu ứng này thì số này
    //   đổi theo, chụp lại và ghi lý do.
    //   50 ải đầu của chiến dịch 10 x 30 (cấp, sao địch theo enemy của chapters.json) cho
    //   681831575 cả hai bản, vì 50 ải đầu địch chưa tới 4 sao nên tuyệt kỹ nâng cấp không bật. Hai số cũ ở trên là của thang 5 x 10.
    //   2336594661 cả hai bản (50 ải đầu vẫn dưới 4 sao). Đổi vì bộ sinh ải thật: boss
    //   nhỏ có tên riêng ở 1-10, 1-20, 2-10, 2-20 (Đại Bàng Tinh là quái), boss chương 2 là quái Yêu Quái Giật Lag, ải boss
    //   chỉ 3 hộ tống không hồi máu, mỗi vai tối đa 2 người, enemy.bonus và boss.bonus theo chương, cấp cuối chương 1 là 10.
    //   Luồng người mới: 2033722994 cả hai bản. Đổi vì chương 1 có bảng opening (số địch, cấp, Lính Quảng Cáo
    //   cho đội hai tướng khởi đầu) và quái Lính Quảng Cáo trộn vào ải thường chương 1.
    //   Cân lại chương 2 đến 10 theo đội người mới: 1984247286 cả hai bản. Đổi vì enemy.bonus và boss.bonus chương 2
    //   (ải 31 đến 50) dò lại theo NEWBIE_REFS (scripts/campaign-lib.ts).
    //   Thánh Gióng có trần: 1440569702 cả hai bản. Đổi vì Ba Tuổi cộng dồn tối đa 3 lần và máu gốc 1900 thành 1800;
    //   Thánh Gióng nằm trong pool chương 2.
    //   SIM_VERSION 2: 4240944418 bộ gốc, Math.hypot đổi sang Math.sqrt (lệch cỡ sai số làm tròn, xem snapshot.test.ts).
    expect(stageFingerprint(bareContent(content))).toBe(4240944418);
    //   Bản đầy đủ 3969066544. Tào Tháo, Ngộ Không (địch chương 1, 2) lên UR nên tung Chiêu Thiên Mệnh từ
    //   1 sao, kit Thiên Mệnh của họ đổi; bộ chiêu gốc bỏ transcend nên vẫn 1440569702 (engine không đổi).
    //   SIM_VERSION 2: bản đầy đủ 1912119718, cùng lý do với bộ gốc ở trên.
    expect(stageFingerprint(content)).toBe(1912119718);
  });

  it('đội mặc định cấp 1 thắng chắc ải 1 đến 3 (mọi hạt giống)', () => {
    for (const n of [1, 2, 3]) {
      const s = stageDef(n);
      for (let i = 0; i < 20; i++) {
        const seed = i === 0 ? s.seed : hashSeed('moi', n, i);
        const log = simulateBattle({ seed, left: { units: lineupAt(1) }, right: s.team }, content);
        expect(log.winner, `ải ${n} hạt ${i}`).toBe(0);
      }
    }
  });

  it('độ dài trận ở mức xem được', () => {
    const rows: string[] = [];
    let total = 0, battles = 0, wins = 0;
    for (let n = 1; n <= 50; n += 1) {
      const s = stageDef(n);
      // Cấp người chơi giả định theo tiến độ: bằng cấp địch. Đội người mới (trước đó đội mặc định ba SSR, nay
      // đánh chương 2 đã cân theo người mới chỉ còn khoảng 13,6 giây mỗi trận).
      const lv = s.enemyLevel;
      const log = simulateBattle({ seed: s.seed, left: { units: newbieAt(lv) }, right: s.team }, content);
      const attacks = log.events.filter(e => e.t === 'attack').length;
      const ults = log.events.filter(e => e.t === 'attack' && e.ult).length;
      total += log.duration; battles++; if (log.winner === 0) wins++;
      if (n <= 12 || n % 10 === 0) rows.push(`ải ${s.label.padEnd(5)} cấp ${String(lv).padStart(2)} ${log.winner === 0 ? 'THẮNG' : 'thua '} ${log.duration.toFixed(1).padStart(5)} giây, ${attacks} đòn, ${ults} tuyệt kỹ`);
    }
    console.log(rows.join('\n'));
    const avg = total / battles;
    console.log(`trung bình ${avg.toFixed(1)} giây mỗi trận, thắng ${wins}/${battles}`);
    expect(avg).toBeGreaterThan(15);
    expect(avg).toBeLessThan(45);
  });

  // Đội mẫu người mới không nạp theo đường cong (scripts/campaign-lib.ts NEWBIE_SAMPLES, đo theo bot f2p): mẫu
  // hết chương 1, 3, 5, 7, 10 (ngày 1, 3, 8, 15, 31) đánh ải boss chương đó. 40 hạt giống mỗi ải; tiến độ tuần tự để thấy đội
  // mẫu kẹt ở đâu. Trang bị tính chỉ số chính cộng phần bonus ngoài (dòng phụ, Lục) xấp xỉ theo bot.
  it('đội mẫu ngày N đánh ải mốc', { timeout: 180_000 }, () => {
    const rows = dayTable(40);
    console.log(rows.map(r => r.line).join('\n'));
    if (!ENFORCE_DAY_SAMPLES) return;
    for (const r of rows) {
      expect(r.own, `ngày ${r.sample.day} ải mốc của mình`).toBeGreaterThanOrEqual(DAY_OWN[0]);
      // Ngày 1 không có trần: chương 1 cân bằng tay theo bảng opening (chapters.json) cho bot ngày 1 ở quanh
      // ải 30, không dò bằng campaign-tune; mẫu ngày 1 cấp 12 có thể thắng chắc boss chương 1.
      if (r.sample.day > 1) expect(r.own, `ngày ${r.sample.day} ải mốc của mình`).toBeLessThanOrEqual(DAY_OWN[1]);
      if (r.next !== undefined) expect(r.next, `ngày ${r.sample.day} ải mốc sau`).toBeLessThanOrEqual(DAY_NEXT_MAX);
    }
  });

  // Cùng phép đo với scripts/balance.ts (tay đôi và thay người với mẫu rung chỉ số, xem balance-lib.ts), bỏ hai phép chỉ để xem.
  // Khoảng 8 giây cho 64 tướng trên máy dev; hạn rộng vì nhiều session chạy test cùng lúc.
  it('tướng không lệch ngưỡng so với mẫu cùng vai cùng bậc', { timeout: 180_000 }, () => {
    const rep = runBalance(DEFAULT_CONFIG, undefined, undefined, { extras: false });
    // Lỗi engine đã có test bất biến trong content.test.ts canh; ở đây chỉ in để biết trận nào bị bỏ khỏi phép đo.
    for (const e of rep.errors) console.log(`lỗi sim ${e.id}: ${e.count} trận, ${e.first}`);
    if (ENFORCE_HERO_THRESHOLDS) expect(rep.errors.map(e => e.id), 'sim ném lỗi trong phép đo').toEqual([]);
    console.log(formatRows(rep.rows));
    console.log(`Lệch ngưỡng ${Math.round(DEFAULT_CONFIG.low * 100)}% đến ${Math.round(DEFAULT_CONFIG.high * 100)}%: ${rep.outliers.length} tướng` +
      (ENFORCE_HERO_THRESHOLDS ? '' : ' (chưa bật ngưỡng, chỉ báo cáo)') + '\n' + formatOutliers(rep));
    if (ENFORCE_HERO_THRESHOLDS) {
      expect(rep.outliers.filter(r => !LEGACY_EXEMPT.has(r.id)).map(r => `${r.id} ${Math.round(r.score * 100)}%`)).toEqual([]);
    }
  });

  it('lực chiến mọi tướng tăng đơn điệu theo sao, cấp, thức tỉnh, Siêu Việt', () => {
    const p = content.progression;
    const pow = (id: string, g: Parameters<typeof heroStats>[1]) => powerOf(heroStats(content.heroes[id]!, g, p));
    for (const id of Object.keys(content.heroes)) {
      for (let star = 2; star <= 10; star++) expect(pow(id, { level: 50, star }), `${id} sao ${star}`).toBeGreaterThan(pow(id, { level: 50, star: star - 1 }));
      for (let level = 2; level <= 220; level++) expect(pow(id, { level, star: 5 }), `${id} cấp ${level}`).toBeGreaterThan(pow(id, { level: level - 1, star: 5 }));
      expect(pow(id, { level: 100, star: 10, awakened: true })).toBeGreaterThan(pow(id, { level: 100, star: 10 }));
      for (let t = 1; t < p.transcendMult.length; t++) {
        expect(pow(id, { level: 100, star: 10, awakened: true, transcend: t })).toBeGreaterThan(pow(id, { level: 100, star: 10, awakened: true, transcend: t - 1 }));
      }
    }
  });
});
