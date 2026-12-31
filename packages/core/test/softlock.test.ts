// Soát kẹt tiến độ: người chơi tiêu sai hết tài nguyên vẫn có đường đi tiếp.
// Chỉ dùng lệnh thật qua apply và số đọc từ ctx.content, không chép số trong JSON để bot-tune đổi số không làm vỡ test,
// trừ khi đổi số tạo ra chỗ kẹt thật (khi đó test đỏ là đúng).
import { describe, expect, it } from 'vitest';
import { apply, idlePreview, makeCtx, resetRefund, resonanceOpen } from '../src';
import type { HeroState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms: number, dev = false) => makeCtx(NOW + ms, 42, dev);
const qty = (state: PlayerState, id: string) => state.items[id] ?? 0;
const got = (reward: { item: string; qty: number }[], id: string) => reward.filter(r => r.item === id).reduce((a, r) => a + r.qty, 0);

/** Qua lần lượt ải 1 tới n bằng win_stage (core không chạy trận, chỉ ghi kết quả). */
function clearTo(state: PlayerState, n: number): PlayerState {
  let s = state;
  for (let i = s.campaign.cleared + 1; i <= n; i++) s = mustOk(s, { kind: 'win_stage', stage: i }, ctx).state;
  return s;
}

describe('người chơi tệ nhất: tiêu sai hết tài nguyên vẫn tiến được', () => {
  it('đổ hết vàng, kinh nghiệm vào tướng ngồi dự bị, đốt kim cương; treo máy, đánh lại ải, đặt lại tướng cứu được đội chính', () => {
    const lineup = new Set(fresh.lineups.campaign.map(s => s.heroId));
    const bench = Object.keys(fresh.heroes).filter(id => !lineup.has(id));
    const main = fresh.lineups.campaign[0]!.heroId;
    expect(bench.length).toBeGreaterThan(0);

    // Qua tới ải mở nhận nhanh treo máy để có chỗ đốt kim cương.
    const quickStage = C.unlocks.features.find(f => f.id === 'idle_quick')!.stage;
    let s = clearTo(fresh, quickStage);

    // Sai lầm 1: lên cấp tối đa cho tướng dự bị cho tới khi hết vàng hay kinh nghiệm.
    const wasted: string[] = [];
    for (const id of bench) {
      const r = apply(s, { kind: 'level_up_max', heroId: id }, ctx);
      if (!r.ok) break;
      s = r.state;
      wasted.push(id);
    }
    expect(wasted.length).toBeGreaterThan(0);
    // Sai lầm 2: đốt kim cương vào nhận nhanh tới khi bị từ chối (hết kim cương hoặc hết lượt), lỗi có chữ để UI hiện.
    for (let i = 0; i < 20; i++) {
      const r = apply(s, { kind: 'quick_idle' }, ctx);
      if (!r.ok) break;
      s = r.state;
    }
    expect(mustFail(s, { kind: 'quick_idle' }, ctx)).toMatch(/kim cương|Hết lượt/);
    // Thêm: đổ nốt tài nguyên dư cho tướng dự bị đầu, tới khi đội chính không lên nổi một cấp.
    s = { ...s, items: { ...s.items, vang: 0, kinhnghiem: 0, kimcuong: 0 } };
    expect(mustFail(s, { kind: 'level_up', heroId: main }, ctx)).toBeTruthy();
    expectNoNegative(s);

    // Lối ra 1: đánh lại ải đã qua luôn có vàng.
    const replay = mustOk(s, { kind: 'win_stage', stage: s.campaign.cleared }, ctx);
    expect(got(replay.result.reward, 'vang')).toBeGreaterThan(0);
    s = replay.state;

    // Lối ra 2: treo máy nửa ngày có vàng và kinh nghiệm.
    const later = at(12 * HOUR);
    const idle = mustOk(s, { kind: 'claim_idle' }, later);
    expect(got(idle.result.reward, 'vang')).toBeGreaterThan(0);
    expect(got(idle.result.reward, 'kinhnghiem')).toBeGreaterThan(0);
    s = idle.state;

    // Lối ra 3: đặt lại tướng dự bị trả đủ 100% (lượt miễn phí trong tuần), hết lượt miễn phí và không kim cương thì từ chối có lý do,
    // sang tuần sau lại miễn phí.
    let resets = 0;
    let blocked = '';
    for (const id of wasted) {
      const h = s.heroes[id]!;
      if (h.level <= 1) continue;
      const refund = resetRefund(h.level, C.progression);
      const r = apply(s, { kind: 'reset_hero', heroId: id }, later);
      if (!r.ok) { blocked = r.error; break; }
      for (const e of refund) expect(qty(r.state, e.item) - qty(s, e.item)).toBe(e.qty);
      s = r.state;
      resets++;
    }
    expect(resets).toBeGreaterThan(0);
    const leftover = wasted.find(id => s.heroes[id]!.level > 1);
    if (leftover) {
      expect(blocked).toMatch(/kim cương/i);
      const nextWeek = at(8 * DAY);
      s = mustOk(s, { kind: 'reset_hero', heroId: leftover }, nextWeek).state;
    }

    // Đội chính lên cấp lại được và vẫn đánh tiếp ải mới.
    const before = s.heroes[main]!.level;
    s = mustOk(s, { kind: 'level_up_max', heroId: main }, later).state;
    expect(s.heroes[main]!.level).toBeGreaterThan(before);
    s = mustOk(s, { kind: 'win_stage', stage: s.campaign.cleared + 1 }, later).state;
    expectNoNegative(s);
  });
});

describe('nguồn vô hạn ở mọi ải', () => {
  it('đánh lại bất kỳ ải nào cũng có vàng', () => {
    for (let n = 1; n <= C.maxStage; n++) {
      expect(Math.round(C.stageGold(n) * C.economy.stage.replayGoldRate), `ải ${n}`).toBeGreaterThan(0);
    }
  });

  it('treo máy ở mọi mức ải đã qua (kể cả 0) có vàng và kinh nghiệm mỗi phút', () => {
    for (let n = 0; n <= C.maxStage; n++) {
      const s = { ...fresh, campaign: { ...fresh.campaign, cleared: n } };
      const per = idlePreview(s, NOW, C).perMinute;
      expect(got(per, 'vang'), `ải ${n}`).toBeGreaterThan(0);
      expect(got(per, 'kinhnghiem'), `ải ${n}`).toBeGreaterThan(0);
    }
  });

  it('chương treo máy chưa rơi Đá Đột Phá thì địch chương đó (kể cả boss) chưa tới mốc đột phá đầu', () => {
    const p = C.progression;
    const per = C.campaign.stagesPerChapter;
    for (const ch of C.campaign.chapters) {
      const s = { ...fresh, campaign: { ...fresh.campaign, cleared: (ch.id - 1) * per + 1 } };
      const stones = got(idlePreview(s, NOW, C).perMinute, 'da_dotpha');
      if (stones > 0) continue;
      const top = ch.enemy.level[1] + C.campaign.bossLevel.chapter;
      expect(top, `chương ${ch.id} không rơi đá mà địch tới cấp ${top}`).toBeLessThan(p.breakthrough.every);
    }
  });

  it('vé phó bản hết thì sang ngày game sau được phát lại', () => {
    const s0 = clearTo(fresh, C.unlocks.features.find(f => f.id === 'dungeon_gold')!.stage);
    const drained = withItems(s0, { ve_vang: 0 });
    const r = mustOk(drained, { kind: 'claim_idle' }, at(DAY));
    expect(qty(r.state, 've_vang')).toBeGreaterThan(0);
  });
});

describe('kho trang bị đầy không chặn tiến độ', () => {
  it('treo máy vẫn nhận (món tràn đổi ra phân rã), rèn từ chối có lý do, phân rã một món là rèn lại được', () => {
    const dev = at(0, true);
    let s = clearTo(fresh, Math.max(C.idle.equip.fromStage, 10));
    while (Object.keys(s.equipment).length < s.equipBag.cap) {
      s = mustOk(s, { kind: 'dev_grant_equip', count: Math.min(200, s.equipBag.cap - Object.keys(s.equipment).length), tier: 1 }, dev).state;
    }
    const later = at(DAY);
    const idle = mustOk(s, { kind: 'claim_idle' }, later);
    expect(Object.keys(idle.state.equipment).length).toBe(s.equipBag.cap);
    expect(got(idle.result.reward, 'vang')).toBeGreaterThan(0);
    s = withItems(idle.state, { ban_ve_t1: 99, vang: 1_000_000 });
    expect(mustFail(s, { kind: 'forge', tier: 1 }, later)).toMatch(/đầy/);
    const one = Object.keys(s.equipment).find(id => s.equipment[id]!.owner === null)!;
    s = mustOk(s, { kind: 'dismantle', equipIds: [one] }, later).state;
    mustOk(s, { kind: 'forge', tier: 1 }, later);
  });
});

describe('tướng bị khóa không làm kẹt đội', () => {
  it('tướng ở ô Cộng Hưởng: lên cấp, đặt lại bị từ chối có lý do; gỡ ô luôn được rồi làm tiếp', () => {
    const R = C.resonance;
    const stage = C.unlocks.features.find(f => f.id === R.feature)!.stage;
    const ids = C.heroOrder.slice(0, R.pillars + 1);
    const heroes: Record<string, HeroState> = {};
    ids.forEach((id, i) => {
      heroes[id] = { level: i < R.pillars ? 60 : 30, star: R.minStar, awakened: false, transcend: 0, equip: [], artifactLv: 0 };
    });
    const guest = ids[R.pillars]!;
    let s: PlayerState = withItems({ ...fresh, heroes, campaign: { ...fresh.campaign, cleared: stage }, lineups: { ...fresh.lineups, campaign: [] } }, { vang: 1e7, kinhnghiem: 1e7 });
    expect(resonanceOpen(s, C)).toBeGreaterThan(0);
    s = mustOk(s, { kind: 'resonance_set', slot: 0, heroId: guest }, ctx).state;
    // Đội trống vẫn đặt tướng Cộng Hưởng vào được.
    s = mustOk(s, { kind: 'place', heroId: guest, cell: 0 }, ctx).state;
    expect(mustFail(s, { kind: 'level_up', heroId: guest }, ctx)).toMatch(/Cộng Hưởng/);
    expect(mustFail(s, { kind: 'reset_hero', heroId: guest }, ctx)).toMatch(/Cộng Hưởng/);
    s = mustOk(s, { kind: 'resonance_set', slot: 0, heroId: null }, ctx).state;
    mustOk(s, { kind: 'level_up', heroId: guest }, ctx);
    mustOk(s, { kind: 'reset_hero', heroId: guest }, ctx);
  });

  it('đội chiến dịch bị gỡ hết vẫn đặt lại được tướng sở hữu không đi công tác', () => {
    let s = fresh;
    for (const slot of fresh.lineups.campaign) s = mustOk(s, { kind: 'remove', heroId: slot.heroId }, ctx).state;
    expect(s.lineups.campaign.length).toBe(0);
    const id = Object.keys(s.heroes)[0]!;
    s = mustOk(s, { kind: 'place', heroId: id, cell: 0 }, ctx).state;
    expect(s.lineups.campaign.length).toBe(1);
  });
});
