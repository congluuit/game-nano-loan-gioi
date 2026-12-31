// Chấm đỏ: tính từ state cho NavBar và màn Nhà. Mỗi nguồn là một hàm thuần của @nxt/core, ở đây chỉ gom lại.
// Tướng: tướng trong đội lên cấp hay đột phá được, hoặc tướng bất kỳ lên sao, thức tỉnh, mở khóa được.
import { useMemo } from 'react';
import {
  arenaView, bossView, chapterStatus, comebackView, defaultContent, dungeonView, eliteView, eventsView, expeditionView, gateView, heroStatus, isUnlocked, lineupOf,
  dormBoard, dormView, duelView, endlessView, fortuneView, loginStatus, mailUnclaimed, marketCarriers, marketView, mazeView, passView, puzzleView, questBoard, topupView, towerView
} from '@nxt/core';
import type { GameContent, PlayerState } from '@nxt/core';
import { CHAPTERS, content, heroOrder } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { apiEnabled } from '../net/api';
import { clientServerExt } from '../net/role';
import { freePulls, gameNow, lineupInput, useGame } from './store';

export interface RedDots {
  heroes: boolean;
  summon: boolean;
  /** Số việc nhận được ở màn Nhiệm vụ (0 khi chưa mở khóa). */
  quests: number;
  /** Số thư còn quà. */
  mail: number;
  login: boolean;
  /** Thử Thách Trận Pháp đã mở và hôm nay chưa giải. */
  puzzle: boolean;
  /** Tinh Anh: có rương sao chờ nhận, hoặc còn vé mà có ải mở chưa 3 sao. */
  elite: boolean;
  /** Giữ Cổng: còn vé và có độ khó đánh được. */
  gate: boolean;
  /** Săn Boss: còn vé, có đội và boss hôm nay chưa gục. */
  boss: boolean;
  /** Đấu trường: còn vé và đánh được, hoặc mùa cũ chưa chốt (thư thưởng mùa chờ gửi). */
  arena: boolean;
  /** Đi Công Tác: có lượt xong chờ nhận, hoặc còn ô trống và còn đơn chưa nhận hôm nay. */
  expedition: boolean;
  /** Sự kiện: số mốc, ô đăng nhập nhận được ngay (0 khi chưa mở). */
  events: number;
  /** Pass Mùa: có ô nhận được. */
  pass: boolean;
  /** Nạp: Nạp Đầu chờ nhận, kim cương ngày Thẻ Tháng, mốc Quỹ, quà VIP. */
  topup: boolean;
  /** Tháp: tháp chính hay Tháp Phe mở hôm nay có tầng kế đánh được mà lực đội tháp không thấp hơn lực tầng. */
  tower: boolean;
  endless: boolean;
  /** Giải Cân Não: còn vé mà chưa vào lượt, hoặc có mốc tuần chờ nhận. */
  duel: boolean;
  /** Chợ Phiên: có kiện chờ nhận, hoặc còn kiện chưa giao mà còn tướng rảnh. */
  market: boolean;
  /** Khu Tập Thể: có ca xong chờ thu. */
  dorm: boolean;
  /** Mê Cung: mốc Thám Hiểm chờ nhận. */
  maze: boolean;
  /** Xin Xăm: còn lượt hoặc quẻ chưa chọn lộc. */
  fortune: boolean;
  /** Phó bản: phó bản đã mở còn vé (lượt đánh) trong ngày. */
  dungeons: boolean;
  /** Chiến dịch: rương chương chờ nhận ở chương bất kỳ. */
  chapter: boolean;
}

/** Chấm đỏ Đi Công Tác tại mốc now (màn Nhà gọi mỗi giây để lượt vừa xong sáng ngay). */
export function expeditionDot(state: PlayerState, now: number): boolean {
  const c = defaultContent();
  if (!isUnlocked('expedition', state, c)) return false;
  const v = expeditionView(state, { now, content: c });
  return v.ready > 0 || (v.used < v.slots && v.board.some(o => !o.taken));
}

export function redDotsOf(state: PlayerState, now: number): RedDots {
  const c = defaultContent();
  const team = new Set(state.lineups.campaign.map(s => s.heroId));
  let heroes = false;
  for (const id of heroOrder) {
    const st = heroStatus(state, id, c, now);
    if (!st) continue;
    if (st.owned ? st.canStar || st.canAwaken || (team.has(id) && (st.canLevel || st.canBreak)) : st.canUnlock) { heroes = true; break; }
  }
  return {
    heroes,
    summon: isUnlocked('summon', state, c) && freePulls(state, now) > 0,
    quests: isUnlocked('quests', state, c) ? questBoard(state, { now, content: c }).claimable.total : 0,
    mail: mailUnclaimed(state, now),
    login: isUnlocked('login', state, c) && loginStatus(state, { now, content: c }).canClaim,
    puzzle: isUnlocked('puzzle', state, c) && !puzzleView(state, { now, content: c }).solved,
    elite: eliteDot(state, now),
    gate: isUnlocked('gate', state, c) && gateView(state, { now, content: c }).difficulties.some(d => d.canFight),
    boss: isUnlocked('world_boss', state, c) && bossView(state, { now, content: c }).canFight,
    arena: isUnlocked('arena', state, c) && (v => v.canFight || v.stale)(arenaView(state, { now, content: c })),
    expedition: expeditionDot(state, now),
    events: isUnlocked('events', state, c) ? eventsView(state, { now, content: c, ext: clientServerExt() }).claimable + (comebackView(state, { now, content: c })?.claimable ?? 0) : 0,
    pass: isUnlocked('pass', state, c) && passView(state, { now, content: c }).claimable > 0,
    topup: topupView(state, { now, content: c }).claimable > 0,
    tower: towerDot(state, now, c),
    // Ải Vô Tận: đầu mùa còn đoạn đi nhanh chưa nhận.
    endless: isUnlocked('endless', state, c) && endlessView(state, { now, content: c }).sweepTo > 0,
    duel: (v => v.unlocked && ((v.tickets > 0 && !v.run) || v.milestones.some(m => m.ready)))(duelView(state, { now, content: c })),
    market: apiEnabled() && (v => v.unlocked && (v.ready > 0 || (v.slots.some(s => s.status === 'idle') && marketCarriers(state, { now, content: c }).length > 0)))(marketView(state, { now, content: c })),
    dorm: (v => v.unlocked && (v.ready > 0 || dormBoard(state, { now, content: c }).fresh > 0))(dormView(state, { now, content: c })),
    maze: isUnlocked('maze', state, c) && mazeView(state, now, c).explore.ready > 0,
    fortune: (v => v.unlocked && (v.left > 0 || v.pending !== null))(fortuneView(state, { now, content: c })),
    dungeons: c.dungeons.dungeons.some(d => (v => !!v && v.unlocked && v.tickets > 0)(dungeonView(state, d.id, { now, content: c }))),
    chapter: chapterChestDot(state, c)
  };
}

/** Tháp: chỉ báo khi leo được thật (đội hợp lệ, tầng mở) và lực đội tháp đủ lực tầng kế, để chấm không sáng mãi ở tháp vô tận. */
function towerDot(state: PlayerState, now: number, c: GameContent): boolean {
  if (!isUnlocked('tower', state, c)) return false;
  const v = towerView(state, { now, content: c });
  return [v.main, ...v.factions].some(t => t.canFight && !!t.next && teamPower(lineupInput(state, lineupOf(state, t.lineup)), content) >= t.next.power);
}

/** Rương chương chờ nhận (đã qua ải mốc mà chưa nhận) ở mọi chương có dữ liệu. */
function chapterChestDot(state: PlayerState, c: GameContent): boolean {
  for (let ch = 1; ch <= CHAPTERS.length; ch++) {
    if (chapterStatus(state, ch, c)?.chests.some(x => x.ready)) return true;
  }
  return false;
}

function eliteDot(state: PlayerState, now: number): boolean {
  const c = defaultContent();
  if (!isUnlocked('elite', state, c)) return false;
  const v = eliteView(state, { now, content: c });
  return v.chapters.some(ch => ch.chests.some(x => x.ready) || ch.stages.some(st => st.canFight && st.stars < 3));
}

/** Chấm đỏ theo state hiện tại; tính lại khi state đổi (giờ game chỉ đọc lúc đó, đủ cho chấm đỏ). */
export function useRedDots(): RedDots {
  const state = useGame(s => s.state);
  return useMemo(() => redDotsOf(state, gameNow()), [state]);
}
