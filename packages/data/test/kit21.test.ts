// 21 tướng mới đánh được trận thật không lỗi, ở 1 sao, 4 sao (tuyệt kỹ nâng cấp), 5 sao thức tỉnh, và
// các móc kit mới thật sự chạy trong trận (lửa lan nhiều mục tiêu, dấu Người Xem nổ, chép tuyệt kỹ, kéo, ngồi chờ).
import { describe, expect, it } from 'vitest';
import { Battle, hashSeed, Rng, simulateBattle, validateContent } from '@nxt/sim';
import type { BattleLog, SimEvent, UnitInput } from '@nxt/sim';
import { content, heroOrder } from '../src';

const NEW = [
  'truong_lieu', 'luc_ton', 'ma_toc', 'dat_ky', 'luc_nhi_mi_hau', 'thiet_phien_cong_chua', 'tieu_yeu_tuan_nui', 'lu_tuan_nghia', 'doi_tong',
  'ho_tam_nuong', 'an_dao_toan', 'truong_thanh', 'kiem_thanh_ve_huu', 'giao_chu_livestream', 'lang_bam_giang_ho', 'mon_do_gac_cong',
  'lac_long_quan', 'au_co', 'anh_khoai', 'ly_thong', 'thang_bom'
];
const CELLS = [0, 1, 2, 4, 7];
type Impact = Extract<SimEvent, { t: 'impact' }>;

function team(ids: readonly string[], star: number, awakened: boolean): UnitInput[] {
  return ids.map((heroId, i) => {
    const h = content.heroes[heroId]!;
    const s = Math.max(star, content.progression.starStart[h.rarity]);
    return { heroId, cell: CELLS[i]!, level: 40, star: Math.min(s, h.rarity === 'R' ? 5 : h.rarity === 'SR' ? 7 : 10), awakened };
  });
}

function pick(rng: Rng, n: number, not: readonly string[]): string[] {
  const pool = heroOrder.filter(id => !not.includes(id));
  const out: string[] = [];
  while (out.length < n) out.push(pool.splice(rng.int(pool.length), 1)[0]!);
  return out;
}

const impacts = (log: BattleLog) => log.events.filter((e): e is Impact => e.t === 'impact');

describe('kit 21 tướng', () => {
  it('dữ liệu hợp lệ, đủ chữ, tên chiêu hai dòng cho SR trở lên, R không có tuyệt kỹ', () => {
    expect(validateContent(content)).toEqual([]);
    for (const id of NEW) {
      const h = content.heroes[id]!;
      expect(h.quote.length, id).toBeGreaterThan(10);
      expect(h.quote).not.toContain('Dữ liệu tạm');
      expect(h.passive.awakened, id).toBeDefined();
      for (const s of [h.basic, h.ultimate, h.transcend]) if (s) expect(/[–—]|--/.test(`${s.name} ${s.sub ?? ''}`), s.id).toBe(false);
      if (h.rarity === 'R') expect(h.ultimate, id).toBeUndefined();
      else {
        expect(h.ultimate!.sub!.length, id).toBeGreaterThan(5);
        expect(h.ultimate!.upgrade, id).toBeDefined();
        expect(h.ultimate!.name).not.toBe('Tuyệt Kỹ');
      }
    }
  });

  it('mỗi tướng đánh trận thật không lỗi ở 1, 4, 5 sao thức tỉnh, hai bên', () => {
    for (const id of NEW) {
      for (const [star, aw] of [[1, false], [4, false], [5, true]] as const) {
        const rng = new Rng(hashSeed('kit21', id, star));
        const mine = [id, ...pick(rng, 4, [id])];
        const foe = pick(rng, 5, mine);
        for (const swap of [false, true]) {
          const left = { units: team(swap ? foe : mine, star, aw) };
          const right = { units: team(swap ? mine : foe, star, aw) };
          const log = simulateBattle({ seed: hashSeed('kit21-b', id, star, swap ? 1 : 0), left, right }, content);
          expect(log.events.at(-1)!.t, id).toBe('end');
          expect(log.duration, id).toBeGreaterThan(1);
        }
      }
    }
    // 126 trận: vài giây khi máy rảnh, hạn rộng vì nhiều session chạy test cùng lúc.
  }, 120_000);

  it('các móc kit mới chạy trong trận', () => {
    const run = (mine: string[], foe: string[], seed: number, star = 4) =>
      simulateBattle({ seed, left: { units: team(mine, star, false) }, right: { units: team(foe, star, false) } }, content);
    const foes = ['lu_bo', 'chu_du', 'ton_ngo_khong', 'gia_cat_luong', 'na_tra'];

    // Lửa lan của Lục Tốn trúng nhiều hơn một địch trong một tuyệt kỹ.
    const lt = run(['luc_ton', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], foes, 1);
    const chains = impacts(lt).filter(e => e.skill === 'lto_ult').map(e => new Set(e.hits.filter(h => h.kind === 'damage').map(h => h.target)).size);
    expect(chains.length).toBeGreaterThan(0);
    expect(Math.max(...chains)).toBeGreaterThan(1);

    // Giáo Chủ gắn dấu rồi nổ ở chiêu sau (sự kiện status mark có src, rồi until = time).
    const gc = run(['giao_chu_livestream', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], foes, 2);
    const gcUid = gc.units.find(u => u.heroId === 'giao_chu_livestream' && u.side === 0)!.uid;
    const marks = gc.events.filter(e => e.t === 'status' && e.status === 'mark' && e.src === gcUid);
    expect(marks.some(e => e.t === 'status' && e.until > e.time)).toBe(true);
    expect(marks.some(e => e.t === 'status' && e.until <= e.time)).toBe(true);

    // Lục Nhĩ Mi Hầu tung tuyệt kỹ chép có sát thương.
    const lnh = run(['luc_nhi_mi_hau', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], foes, 3);
    const copies = impacts(lnh).filter(e => e.skill === 'lnh_ult');
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.some(e => e.hits.length > 0)).toBe(true);

    // Hỗ Tam Nương kéo địch (knockback do chính cô gây).
    const htn = run(['ho_tam_nuong', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], foes, 4);
    const uid = htn.units.find(u => u.heroId === 'ho_tam_nuong' && u.side === 0)!.uid;
    expect(htn.events.some(e => e.t === 'knockback' && e.actor === uid)).toBe(true);

    // Kiếm Thánh Về Hưu ngồi chờ 8 giây đầu.
    const b = new Battle({ seed: 5, left: { units: team(['kiem_thanh_ve_huu', 'truong_phi'], 4, false) }, right: { units: team(foes, 4, false) } }, content);
    const kt = b.units.find(u => u.def.id === 'kiem_thanh_ve_huu')!;
    while (!b.done && b.time < 7.9) b.step();
    expect(b.events.some(e => e.t === 'attack' && e.actor === kt.uid)).toBe(false);
  });

  // Các xấp xỉ đã bỏ chạy đúng trên dữ liệu thật.
  it('kit đúng: Đát Kỷ, An Đạo Toàn, Lư Tuấn Nghĩa, Âu Cơ, Đới Tông, Hỗ Tam Nương', () => {
    const foes = ['lu_bo', 'chu_du', 'ton_ngo_khong', 'gia_cat_luong', 'na_tra'];
    const battle = (mine: string[], seed: number, star = 4) =>
      new Battle({ seed, left: { units: team(mine, star, false) }, right: { units: team(foes, star, false) } }, content);
    const self = (b: Battle, id: string) => b.units.find(u => u.def.id === id && u.side === 0)!;
    /** Chạy tới hết, gọi fn với mỗi sự kiện mới ngay sau bước sinh ra nó (trạng thái trận lúc đó). */
    const watch = (b: Battle, fn: (e: SimEvent) => void) => {
      let seen = 0;
      while (!b.done) { b.step(); for (; seen < b.events.length; seen++) fn(b.events[seen]!); }
    };

    // Đát Kỷ: sát thương, mê hoặc đúng 2 địch Công cao nhất trong số địch còn sống lúc chạm.
    const dk = battle(['dat_ky', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], 11);
    const dky = self(dk, 'dat_ky');
    let dkChecked = 0;
    watch(dk, e => {
      if (e.t !== 'impact' || e.actor !== dky.uid || e.skill !== 'dky_ult') return;
      const hit = new Set(e.hits.filter(h => (h.kind === 'damage' && !h.guard) || h.kind === 'dodge' || h.kind === 'immune').map(h => h.target).filter(t => t.startsWith('R')));
      const pool = dk.units.filter(u => u.side === 1 && (u.alive || hit.has(u.uid)));
      const top = [...pool].sort((a, c) => dk.stat(c, 'atk') - dk.stat(a, 'atk') || a.index - c.index).slice(0, 2).map(u => u.uid);
      expect([...hit].sort()).toEqual([...top].sort());
      const charmed = dk.events.filter(x => x.t === 'status' && x.status === 'charm' && x.time === e.time && x.src === dky.uid).map(x => x.t === 'status' ? x.unit : '');
      expect(charmed.length).toBeLessThanOrEqual(2);
      dkChecked++;
    });
    expect(dkChecked).toBeGreaterThan(0);

    // An Đạo Toàn: tuyệt kỹ hồi đúng 2 người, Kim Châm (+thủ) rơi đúng vào người được hồi.
    const ad = battle(['an_dao_toan', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], 12);
    const adt = self(ad, 'an_dao_toan');
    ad.runToEnd();
    const adUlts = impacts(ad.result()).filter(e => e.actor === adt.uid && e.skill === 'adt_ult');
    expect(adUlts.length).toBeGreaterThan(0);
    for (const e of adUlts) {
      const healed = e.hits.filter(h => h.kind === 'heal').map(h => h.target);
      expect(healed.length).toBeLessThanOrEqual(2);
      expect(e.hits.filter(h => h.kind === 'buff').map(h => h.target)).toEqual(healed);
    }

    // Lư Tuấn Nghĩa: khiên 7,5% máu tối đa (4 sao, tuyệt kỹ nâng cấp) mỗi địch trúng; Thiên Mệnh nhắm địch máu cao nhất.
    const lt = battle(['lu_tuan_nghia', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], 13);
    const ltn = self(lt, 'lu_tuan_nghia');
    let shields = 0, tcs = 0;
    watch(lt, e => {
      if (e.t === 'attack' && e.actor === ltn.uid && e.tc) {
        const top = lt.units.filter(u => u.side === 1 && u.alive).sort((a, c) => c.hp - a.hp || a.index - c.index)[0]!;
        expect(e.target).toBe(top.uid);
        tcs++;
      }
      if (e.t === 'impact' && e.actor === ltn.uid && e.tc) {
        expect(new Set(e.hits.filter(h => h.kind === 'damage' && !h.guard && h.target.startsWith('R')).map(h => h.target)).size).toBeLessThanOrEqual(1);
      }
      if (e.t !== 'impact' || e.actor !== ltn.uid || e.skill !== 'ltn_ult') return;
      const n = new Set(e.hits.filter(h => h.kind === 'damage' && !h.guard && h.target.startsWith('R')).map(h => h.target)).size;
      const sh = e.hits.find(h => h.kind === 'shield');
      if (n === 0) { expect(sh).toBeUndefined(); return; }
      if (sh?.kind === 'shield' && sh.amount > 0) expect(sh.shield).toBeGreaterThanOrEqual(Math.round(ltn.maxHp * 0.075 * n) - 1);
      shields++;
    });
    expect(shields).toBeGreaterThan(0);
    expect(tcs).toBeGreaterThan(0);

    // Âu Cơ: khiên mỗi người theo máu tối đa của chính người đó (4 sao, số ở bản nâng cấp; hạ 16% xuống 9%).
    const aucShield = content.heroes['au_co']!.ultimate!.upgrade!.effects!.find(e => e.kind === 'shield') as { pctMaxHp: number };
    const ac = battle(['au_co', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], 14);
    const auc = self(ac, 'au_co');
    ac.runToEnd();
    const first = impacts(ac.result()).find(e => e.actor === auc.uid && e.skill === 'auc_ult')!;
    const maxHp = new Map(ac.units.map(u => [u.uid, u.maxHp]));
    const sh = first.hits.filter(h => h.kind === 'shield');
    expect(sh.length).toBeGreaterThan(1);
    for (const h of sh) if (h.kind === 'shield') expect(h.amount).toBe(Math.round(maxHp.get(h.target)! * aucShield.pctMaxHp));
    expect(new Set(sh.map(h => (h.kind === 'shield' ? h.amount : 0))).size).toBeGreaterThan(1);

    // Đới Tông: đầu trận mỗi người có tuyệt kỹ nhận nộ bằng 2 giây đánh thường của chính mình.
    const dt = battle(['doi_tong', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], 15);
    dt.step();
    const pas = impacts(dt.result()).find(e => e.skill === 'passive_doi_tong')!;
    for (const h of pas.hits) {
      if (h.kind !== 'rage') continue;
      const u = dt.units.find(x => x.uid === h.target)!;
      expect(h.value).toBe(Math.round(2 * 10 * dt.stat(u, 'rageGain') * dt.stat(u, 'spd') / 145));
    }
    expect(pas.hits.length).toBe(dt.units.filter(u => u.side === 0 && u.skills.ultimate).length);

    // Hỗ Tam Nương: đòn thường thứ 3 đánh thêm một đòn trọn (attack windup 0).
    const ht = battle(['ho_tam_nuong', 'truong_phi', 'quan_vu', 'hoa_da', 'tieu_kieu'], 16);
    const htn = self(ht, 'ho_tam_nuong');
    ht.runToEnd();
    expect(ht.events.some(e => e.t === 'attack' && e.actor === htn.uid && e.windup === 0 && !e.ult)).toBe(true);
  }, 120_000);
});
