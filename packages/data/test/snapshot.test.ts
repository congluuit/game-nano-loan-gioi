// Dấu vân tay 20 trận ngẫu nhiên với 12 tướng gốc, chụp trước khi tách battle.ts thành battle/ (bước 0).
// Đây là lưới an toàn cho engine: dùng bộ chiêu gốc của 12 tướng (bỏ upgrade, awakened, extra mà thêm vào dữ liệu),
// nên thêm dữ liệu tướng không làm đổi số. Sửa engine mà số này đổi thì hoặc là lỗi, hoặc là đổi luật có chủ đích:
// khi đó chụp lại và ghi lý do ở đây.
// Chụp lại: luật giữ hậu thêm hai cách thôi giữ (người cùng cột phía trước ngã, địch không còn cận chiến).
// Chụp lại (Thánh Gióng có trần): Ba Tuổi cộng dồn tối đa 3 lần, máu gốc 1800.
// Chụp lại (SIM_VERSION 2): bỏ Math.hypot, Math.pow cho cùng bit giữa các engine, thêm bộ cấp cao (xem EXPECTED).
// Chụp lại (SIM_VERSION 3): thưởng phe theo số tướng cùng phe.
// Sự kiện proc (nội tại phản ứng kích hoạt, chỉ để client diễn) bị bỏ khỏi dấu vân tay vì không đổi trận.
import { describe, expect, it } from 'vitest';
import { hashSeed, Rng, SIM_VERSION, simulateBattle } from '@nxt/sim';
import type { Content, HeroDef, UnitInput } from '@nxt/sim';
import { content as full } from '../src';

const ORIGINAL = [
  'gia_cat_luong', 'tao_thao', 'lu_bo', 'luu_bi', 'chu_du', 'duong_tang',
  'tru_bat_gioi', 'ton_ngo_khong', 'vo_tong', 'nguy_quan_tu', 'chu_cuoi', 'thanh_giong'
];

/**
 * Bộ chiêu gốc: chỉ basic, ultimate (không upgrade), passive.effect. Bỏ cả transcend: Tào Tháo, Ngộ Không là UR nên có
 * Chiêu Thiên Mệnh từ 1 sao; bộ gốc giữ đúng 12 tướng như lúc chụp (chưa ai có chiêu thứ 4) để số chỉ đổi khi engine đổi.
 */
function bare(h: HeroDef): HeroDef {
  const passive = { name: h.passive.name, desc: h.passive.desc, effect: h.passive.effect };
  const { transcend: _t, ...rest } = h;
  if (!rest.ultimate) return { ...rest, passive };
  const { upgrade: _u, ...ultimate } = rest.ultimate;
  return { ...rest, ultimate, passive };
}
const content: Content = { ...full, heroes: Object.fromEntries(ORIGINAL.map(id => [id, bare(full.heroes[id]!)])) };

/** Cấp tướng: bộ thấp 1 tới 60 (như lúc chụp đầu), bộ cao 150 tới 220 để đi qua defK và hăng máu (chỉ chạy trên cấp 140). */
function team(rng: Rng, minLv = 1, spanLv = 60): UnitInput[] {
  const n = 3 + rng.int(3);
  const ids = [...ORIGINAL];
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const out: UnitInput[] = [];
  for (let i = 0; i < n; i++) {
    const heroId = ids.splice(rng.int(ids.length), 1)[0]!;
    const cell = cells.splice(rng.int(cells.length), 1)[0]!;
    out.push({ heroId, cell, level: minLv + rng.int(spanLv), star: 1 + rng.int(7), awakened: rng.chance(0.2), boss: rng.chance(0.1) });
  }
  return out;
}

function fingerprint(rngSeed: number, count: number, minLv: number, spanLv: number): number {
  const rng = new Rng(rngSeed);
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const seed = rng.int(1e9);
    // Trận 5 và 15 tắt tự động ở tick 1 để đi qua nhánh chờ lệnh người chơi.
    const inputs = i % 10 === 5 ? [{ kind: 'auto' as const, on: false, tick: 1 }] : undefined;
    // SIM_VERSION 3: hai phần ba số trận bật thưởng phe (TeamInput.synergy) để dấu vân tay đi qua nhánh đó.
    const log = simulateBattle({ seed, left: { units: team(rng, minLv, spanLv), synergy: i % 3 !== 0 }, right: { units: team(rng, minLv, spanLv), synergy: i % 3 === 2 }, inputs }, content);
    parts.push(JSON.stringify([log.winner, log.duration, log.finalHp, log.damageDealt, log.events.filter(e => e.t !== 'proc'), log.units, log.sides, log.inputs]));
  }
  return hashSeed(...parts);
}

/**
 * Dấu vân tay đi cặp với SIM_VERSION (packages/sim/src/version.ts). Server từ chối trận của client khác SIM_VERSION, nên dấu vân
 * tay đổi (luật trận đổi) mà quên tăng SIM_VERSION thì app cũ trên điện thoại bị server từ chối mọi trận mà không được báo cập
 * nhật. Đổi số thì sửa cả ba trường cùng lúc.
 * SIM_VERSION 2: Math.hypot đổi sang Math.sqrt, Math.pow ở defK đổi sang powDet; thêm bộ cao cấp 150 tới 220.
 * SIM_VERSION 3: thưởng phe (faction_synergy.json, TeamInput.synergy) cộng chỉ số đội đủ 3 tướng cùng phe hay Liên Quân, sides có synergies; bộ thử bật cờ ở hai phần ba số trận.
 */
const EXPECTED = { simVersion: 3, low: 3003165287, high: 1981327224 };

describe('Dấu vân tay trận (đổi luật trận phải tăng SIM_VERSION)', () => {
  it('20 trận cấp thấp và 12 trận cấp 150 tới 220 giữ nguyên log, đi cặp với SIM_VERSION', () => {
    const got = { simVersion: SIM_VERSION, low: fingerprint(3003, 20, 1, 60), high: fingerprint(4004, 12, 150, 71) };
    const changed = got.low !== EXPECTED.low || got.high !== EXPECTED.high;
    if (changed && got.simVersion === EXPECTED.simVersion) {
      throw new Error(`Dấu vân tay trận đổi (${JSON.stringify(got)}) mà SIM_VERSION vẫn là ${SIM_VERSION}. Nếu đổi luật có chủ đích: `
        + `tăng SIM_VERSION ở packages/sim/src/version.ts lên ${SIM_VERSION + 1}, ghi lý do ở đó, rồi sửa EXPECTED ở test này. `
        + 'Nếu không định đổi luật thì đây là lỗi.');
    }
    if (!changed && got.simVersion !== EXPECTED.simVersion) {
      throw new Error(`SIM_VERSION đổi thành ${SIM_VERSION} mà dấu vân tay không đổi: sửa EXPECTED.simVersion cho khớp, hoặc trả SIM_VERSION về.`);
    }
    expect(got, 'Sửa EXPECTED cho khớp dấu vân tay mới và SIM_VERSION mới').toEqual(EXPECTED);
  });
});
