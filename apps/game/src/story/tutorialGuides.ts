// Tutorial v2: bước dạy tính năng sau 10 bước gốc. Mỗi bước gắn một tính năng của unlocks.json,
// hiện khi tính năng đã mở, popup mở khóa đã đóng và đủ điều kiện làm thử (ví dụ có món trong kho mới dạy mặc đồ).
// Đã xong hoặc bỏ qua thì story.seen có 'guide:<id>'. Chạy ở TutorialGuide.tsx; file này có lời, chỗ làm sáng và logic thuần.
// Tutorial linh hoạt: thêm hai bước theo tình huống chứ không theo ải mở. levelup hiện sau một trận chiến dịch thua
// khi đội còn tướng lên cấp được (thua là lúc người chơi cần học nâng tướng nhất); formation_new hiện khi có tướng chưa ra trận
// mà đội chiến dịch còn chỗ (tướng SSR vừa quay ở ải 10 không tự vào đội, ải 1-11 cần người thứ ba). Hai bước này có until:
// người chơi đã qua ải đó thì coi như đã biết, đánh dấu xem luôn.
// Người mới: Chiêu Mộ mở ở ải 4 (unlocks.json), Kho trang bị ở ải 10. Thêm ba bước gợi ý mềm theo tình huống
// cho Tinh Anh, Tháp, Đấu trường: chỉ hiện khi tính năng đã mở, còn vé (Tháp không cần vé) và người chơi chưa thử lần nào; save cũ
// đã chơi chế độ đó thì không bao giờ đủ điều kiện, mốc until chặn người chơi lâu năm.
import { arenaView, eliteView, heroAway, heroStatus, questBoard } from '@nxt/core';
import type { GameContent, PlayerState } from '@nxt/core';
import type { FeatureId } from '@nxt/data';
import type { Line } from './types';

/** Chỗ làm sáng: id `data-tutorial` hoặc bộ chọn CSS (bắt đầu bằng `[` hoặc có khoảng trắng). Lấy chỗ đầu tiên đang thấy. */
export interface SpotTarget { id: string; hint?: string }

export interface GuideStep {
  id: string;
  goal: string;
  feature: FeatureId;
  /** Màn của tính năng (Screen của store). */
  screen: string;
  /** Ở màn Nhà: làm sáng công trình để người chơi tự đi vào. */
  home: SpotTarget[];
  lines: Line[];
  /** Ở màn tính năng: làm sáng chỗ cần bấm, theo thứ tự ưu tiên. */
  targets: SpotTarget[];
  /** Đạt điều kiện rồi mà phần tử này còn trên màn (hoạt cảnh quay thẻ) thì chờ nó tắt mới đọc after. */
  waitGone?: string;
  after: Line[];
  /** Màn khác cũng tính là màn của bước (lên cấp ở cả màn Tướng và chi tiết tướng). */
  screens?: string[];
  /** Qua tới ải này (campaign.cleared) mà chưa hiện thì bỏ luôn: người chơi lâu năm không bị dạy lại việc đã biết. */
  until?: number;
}

/** Tình huống ngoài save mà bước theo tình huống cần (TutorialGuide nghe tutorialEvent): vừa thua một trận chiến dịch. */
export interface GuideCtx { lost?: boolean }

export const GUIDE_INIT = 'guide:init';
export const guideSeenId = (id: string) => `guide:${id}`;

export const GUIDES: GuideStep[] = [
  {
    id: 'levelup',
    goal: 'Vừa thua một trận chiến dịch mà đội còn tướng lên cấp được: dạy vào màn Tướng, chạm tướng, Lên cấp. Người bỏ tutorial gốc cũng học được ở đây. Đo được: không nâng tướng thì ải 1-7 thắng khoảng 25%, ải 1-9 gần như không thắng.',
    feature: 'heroes',
    screen: 'heroes',
    screens: ['hero_detail'],
    until: 40,
    home: [{ id: '[data-testid="to-heroes"]', hint: 'Chạm Tướng ở thanh đáy' }],
    lines: [
      { who: 'tts', text: 'Thua rồi sếp ạ. Không sao, đội mình chỉ đang thiếu cấp thôi.' },
      { who: 'tts', text: 'Vàng, kinh nghiệm từ treo máy dùng để lên cấp. Lên vài cấp là khác hẳn.' },
      { who: 'vo_tong', text: 'Cho tôi lên cấp đi sếp. Đánh tay không mãi cũng mỏi.' }
    ],
    targets: [
      { id: '[data-testid="hd-levelup"]', hint: 'Bấm Lên cấp, giữ để lên nhanh' },
      { id: '[data-testid="heroes-grid"] [data-testid^="hero-"]', hint: 'Chạm tướng trong đội' }
    ],
    after: [
      { who: 'tts', text: 'Thấy lực chiến tăng chưa? Nâng đều cả đội rồi quay lại đánh ải.' },
      { who: 'he_thong', text: 'Mẹo: thua ải nào thì nâng tướng hoặc đổi chỗ đứng rồi đánh lại.' }
    ]
  },
  {
    id: 'summon',
    goal: 'Ải 1-4 mở Miếu Chiêu Mộ (mở sớm vì ngày 1 đã tặng 3 phù). Dạy quay một lượt Thiên Thư bằng phù điểm danh: lượt đầu chắc SSR (banners.json firstPull); hết phù thì lượt miễn phí của banner Thường.',
    feature: 'summon',
    screen: 'summon',
    home: [{ id: 'map-summon', hint: 'Chạm Miếu Chiêu Mộ' }],
    lines: [
      { who: 'tts', text: 'Sếp ơi, Miếu Chiêu Mộ mở rồi. Đây là phòng tuyển nhân sự.' },
      { who: 'tru_bat_gioi', text: 'Tuyển thêm người đi sếp. Thêm người là bớt việc cho tôi.' },
      { who: 'tts', text: 'Sếp có Phù Thiên Thư từ quà điểm danh. Lượt đầu chắc chắn ra SSR.' }
    ],
    targets: [
      { id: '[data-testid="summon"]:has([data-testid="first-ssr"]) [data-testid="pull-1"]', hint: 'Bấm Quay 1, lượt đầu chắc SSR' },
      { id: '[data-testid="banner-thienthu"]', hint: 'Chọn banner Thiên Thư' },
      { id: '[data-testid="pull-1"]:has([data-testid="free-dot"])', hint: 'Bấm Quay 1, lượt này miễn phí' },
      { id: '[data-testid="pull-1"]', hint: 'Bấm Quay 1' }
    ],
    waitGone: '[data-testid="summon-reveal"]',
    after: [
      { who: 'tts', text: 'Nhân sự SSR đã vào biên chế. Nhớ xếp vào đội ở màn Xếp trận nhé.' },
      { who: 'vo_tong', text: 'Có người giỏi rồi thì tôi được uống rượu sớm hơn.' },
      { who: 'tts', text: 'Phù còn lại cứ quay. Từ giờ là vận may của sếp.' }
    ]
  },
  {
    id: 'formation_new',
    goal: 'Có tướng đã sở hữu chưa ra trận mà đội chiến dịch còn chỗ (thường là tướng SSR vừa quay ở ải 4): dạy vào Xếp trận, chạm thẻ tướng mới là tự vào ô hợp vai. Tướng quay không tự vào đội; Lưu Bị rời đội sau ải 5 nên người thứ ba giúp ải 6 đến 9.',
    feature: 'formation',
    screen: 'formation',
    until: 40,
    home: [{ id: '[data-testid="to-formation"]', hint: 'Chạm Xếp trận ở thanh đáy' }],
    lines: [
      { who: 'tts', text: 'Sếp có tướng mới mà chưa cho ra trận. Ngồi ghế dự bị thì không có lương.' },
      { who: 'gia_cat_luong', text: 'Đội còn chỗ trống. Thêm một người là thêm một phần thắng.' }
    ],
    targets: [
      { id: '.fm-card:not(.is-here):not([data-locked]):not([data-away]) [data-testid^="roster-"]', hint: 'Chạm tướng mới để đưa vào đội' }
    ],
    after: [
      { who: 'tts', text: 'Vào đội rồi. Tướng cận chiến tự đứng trước, tướng đánh xa đứng sau.' },
      { who: 'tts', text: 'Muốn đổi chỗ thì chạm tướng trên sân rồi chạm ô khác. Hoặc bấm Tự xếp.' }
    ]
  },
  {
    id: 'quests',
    goal: 'Ải 1-3 mở Bảng Cáo Thị. Chờ có nhiệm vụ ngày làm xong (thường là nhận treo máy, đánh trận) rồi dạy bấm Nhận.',
    feature: 'quests',
    screen: 'quests',
    home: [{ id: 'map-quests', hint: 'Chạm Bảng Cáo Thị' }, { id: '[data-testid="home-quests"]', hint: 'Chạm Nhiệm vụ' }],
    lines: [
      { who: 'tts', text: 'Bảng Cáo Thị dán việc rồi. Mỗi ngày công ty giao vài việc nhỏ.' },
      { who: 'tts', text: 'Làm xong có điểm Hoạt Động, đủ mốc thì mở rương kim cương.' },
      { who: 'gia_cat_luong', text: 'Việc ngày làm trong ngày. Tôi tính rồi, sếp làm kịp.' }
    ],
    targets: [
      { id: 'quest-claim', hint: 'Việc này xong rồi, bấm Nhận' },
      { id: '[data-testid="quests-tab-daily"]', hint: 'Mở tab việc ngày' }
    ],
    after: [
      { who: 'tts', text: 'Thấy chưa? Đánh trận, treo máy cũng tính là làm việc. Dễ tính lắm.' },
      { who: 'he_thong', text: 'Đã ghi nhận chuyên cần. Lương tháng: vẫn như cũ.' }
    ]
  },
  {
    id: 'equipment',
    goal: 'Ải 1-10 mở Kho Binh Khí. Treo máy rơi đồ từ ải 10, nên chờ kho có món chưa ai mặc rồi dạy chạm món, Mặc, chọn tướng.',
    feature: 'equipment',
    screen: 'equipment',
    home: [{ id: 'map-equipment', hint: 'Chạm Kho Binh Khí' }],
    lines: [
      { who: 'tts', text: 'Sếp ơi, treo máy vừa rơi đồ. Kho Binh Khí đang giữ giùm.' },
      { who: 'tru_bat_gioi', text: 'Đồ tốt thì mặc vào. Để trong kho thì chỉ có cái kho mạnh lên.' },
      { who: 'tts', text: 'Chạm một món, bấm Mặc, rồi chọn tướng. Ba chạm là xong.' }
    ],
    targets: [
      { id: '[data-testid="eq-hero-chooser"] [data-testid^="eq-hero-"]', hint: 'Chọn tướng mặc món này' },
      { id: 'eq-wear', hint: 'Bấm Mặc' },
      { id: '[data-testid="eq-grid"] button', hint: 'Chạm một món' }
    ],
    after: [
      { who: 'lu_bo', text: 'Đồ mới nhìn oách thật. Ai trông mập thì đó là lỗi hiển thị nhé.' },
      { who: 'tts', text: 'Đồ nhiều quá thì vào màn Tướng, bấm Mặc tốt nhất. Một chạm là đủ.' }
    ]
  },
  {
    id: 'elite',
    goal: 'Tinh Anh mở ở ải 30 (unlocks.json). Tình huống: còn vé Tinh Anh, có ải mở mà chưa thắng ải Tinh Anh nào. Dạy vào tab Tinh Anh, đánh ải kế để lấy mảnh tướng.',
    feature: 'elite',
    screen: 'campaign',
    until: 90,
    home: [{ id: '[data-testid="home-elite"]', hint: 'Chạm Phó bản tinh anh' }],
    lines: [
      { who: 'tts', text: 'Sếp ơi, phó bản Tinh Anh mở rồi. Đánh thắng là rơi mảnh tướng.' },
      { who: 'gia_cat_luong', text: 'Mỗi ải có ba điều kiện sao. Đủ sao thì quét nhanh được.' }
    ],
    targets: [
      { id: '[data-testid^="elite-fight-"]', hint: 'Bấm Đánh ải Tinh Anh' },
      { id: '[data-testid="campaign-tab-elite"]', hint: 'Mở tab Tinh Anh' }
    ],
    after: [
      { who: 'tts', text: 'Mảnh tướng gom đủ là lên sao. Vé hồi mỗi ngày, nhớ ghé.' }
    ]
  },
  {
    id: 'tower',
    goal: 'Tháp Thiên Thư mở ở ải 40. Tình huống: chưa leo tầng nào. Dạy bấm Leo tháp; Tháp không tốn vé, kẹt chiến dịch thì leo Tháp lấy thưởng.',
    feature: 'tower',
    screen: 'tower',
    until: 120,
    home: [{ id: '[data-testid="home-tower"]', hint: 'Chạm Tháp Thiên Thư' }],
    lines: [
      { who: 'tts', text: 'Tháp Thiên Thư mở rồi sếp. Leo tầng nào ăn thưởng tầng đó.' },
      { who: 'tru_bat_gioi', text: 'Leo tháp không tốn vé. Kẹt ải thì lên đây kiếm thêm.' }
    ],
    targets: [{ id: '[data-testid="tower-climb"]', hint: 'Bấm Leo tháp' }],
    after: [
      { who: 'tts', text: 'Tầng cao dần khó dần. Thua thì nâng tướng rồi quay lại leo.' }
    ]
  },
  {
    id: 'arena',
    goal: 'Đấu trường mở ở ải 75. Tình huống: còn vé mà chưa đánh trận Đấu trường nào. Dạy chọn một đối thủ và bấm Khiêu chiến.',
    feature: 'arena',
    screen: 'arena',
    until: 200,
    home: [{ id: '[data-testid="home-arena"]', hint: 'Chạm Đấu trường' }],
    lines: [
      { who: 'tts', text: 'Đấu trường mở rồi sếp. Đánh với đội của người chơi khác.' },
      { who: 'lu_bo', text: 'Cuối cùng cũng có đối thủ xứng tầm. Cho tôi ra trước.' }
    ],
    targets: [{ id: '[data-testid^="arena-fight-"]', hint: 'Chọn đối thủ, bấm Khiêu chiến' }],
    after: [
      { who: 'tts', text: 'Thắng thì lên hạng. Cuối mùa hạng càng cao quà càng to.' },
      { who: 'he_thong', text: 'Nhớ xếp đội phòng thủ. Người khác cũng đang tìm sếp đấy.' }
    ]
  },
  {
    id: 'dungeons',
    goal: 'Ải 1-15 mở Kho Bạc (phó bản tài nguyên). Dạy đánh bậc 1; thắng rồi thì giới thiệu Càn quét.',
    feature: 'dungeon_gold',
    screen: 'dungeons',
    home: [{ id: 'map-dungeons', hint: 'Chạm Kho Bạc' }],
    lines: [
      { who: 'tts', text: 'Phó bản Kho Bạc mở rồi. Đánh một trận là ôm vàng về.' },
      { who: 'tts', text: 'Mỗi ngày phát hai vé. Thua không mất vé, sếp cứ thử.' },
      { who: 'tru_bat_gioi', text: 'Lần đầu tôi thấy chỗ làm có kho cho nhân viên vào tự lấy.' }
    ],
    targets: [{ id: 'dungeon-fight', hint: 'Bấm Đánh' }],
    after: [
      { who: 'tts', text: 'Bậc nào thắng rồi thì lần sau bấm Càn quét, nhận thưởng khỏi xem.' },
      { who: 'he_thong', text: 'Càn quét: tính năng dành cho người bận. Tức là mọi người.' }
    ]
  },
  {
    id: 'counter',
    goal: 'Từ chương 2 (qua ải 30) đội địch là tướng thật có phe. Dạy vòng khắc hệ và nhãn Khắc, Bị khắc ở màn Xếp trận, nút Phe xem thưởng đủ 3, 4, 5 tướng cùng phe. Xong khi thắng thêm một ải.',
    feature: 'formation',
    screen: 'formation',
    until: 150,
    home: [{ id: '[data-testid="to-formation"]', hint: 'Chạm Xếp trận ở thanh đáy' }],
    lines: [
      { who: 'gia_cat_luong', text: 'Từ đây địch là tướng có phe. Phe khắc phe, như oẳn tù tì.' },
      { who: 'gia_cat_luong', text: 'Tam Quốc khắc Giang Hồ, Giang Hồ khắc Lương Sơn, Lương Sơn khắc Thần Ma.' },
      { who: 'gia_cat_luong', text: 'Thần Ma khắc Đất Việt, Đất Việt khắc Tam Quốc. Khắc thì đánh đau hơn.' },
      { who: 'tts', text: 'Chân tướng có nhãn Khắc hay Bị khắc. Bị khắc nhiều thì đổi người.' }
    ],
    targets: [
      { id: '[data-testid="formation-counter-note"]', hint: 'Dòng này đếm ai khắc ai' },
      { id: '[data-testid="formation-synergy-btn"]', hint: 'Nút Phe: đủ 3 tướng cùng phe được cộng' }
    ],
    after: [
      { who: 'tts', text: 'Đủ 3, 4, 5 tướng cùng phe thì được cộng. Nhiều phe thì có Liên Quân.' },
      { who: 'tts', text: 'Bấm Tự xếp thì quân sư tự tính phe và khắc hệ giùm sếp.' }
    ]
  }
];

const featureStage = (g: GuideStep, content: GameContent) =>
  content.unlocks.features.find(f => f.id === g.feature)?.stage ?? 0;

/** Bước đã mở mà chưa xong, theo thứ tự GUIDES. */
export function pendingGuides(state: PlayerState, content: GameContent): GuideStep[] {
  const seen = new Set(state.story.seen);
  return GUIDES.filter(g => state.campaign.cleared >= featureStage(g, content) && !seen.has(guideSeenId(g.id)));
}

/** Bước theo tình huống mà người chơi đã qua mốc until: không còn dạy. */
const pastUntil = (g: GuideStep, state: PlayerState) => g.until !== undefined && state.campaign.cleared >= g.until;

/**
 * Bước cần đánh dấu đã xem mà không hiện.
 * Lần đầu chạy bản này (chưa có GUIDE_INIT): mọi bước đã mở, vì save cũ đã dùng các tính năng đó từ lâu. Người mới chạy lần
 * đầu ở ải 0 nên không mất bước nào. Nhảy cóc nhiều ải một lúc (dev_set_cleared, nhập save): trong các bước vừa mở chỉ giữ
 * bước của ải cao nhất. Chơi thật mỗi lần thắng qua một ải nên không bao giờ nhảy.
 */
export function guidesToSkip(state: PlayerState, content: GameContent, prevCleared: number): string[] {
  const pending = pendingGuides(state, content);
  // Người mới chạy lần đầu ở ải 0: bước mở từ ải 0 (theo tình huống) giữ lại để dạy khi gặp.
  if (!state.story.seen.includes(GUIDE_INIT)) return pending.filter(g => featureStage(g, content) > 0 || state.campaign.cleared > 0).map(g => g.id);
  const past = pending.filter(g => pastUntil(g, state)).map(g => g.id);
  if (state.campaign.cleared - prevCleared <= 1) return past;
  const fresh = pending.filter(g => featureStage(g, content) > prevCleared);
  const top = Math.max(0, ...fresh.map(g => featureStage(g, content)));
  return [...past, ...fresh.filter(g => featureStage(g, content) < top && !past.includes(g.id)).map(g => g.id)];
}

const totalPulls = (s: PlayerState) => Object.values(s.gacha.pulls).reduce((a, n) => a + n, 0);
const wornCount = (s: PlayerState) => Object.values(s.equipment).filter(e => e.owner).length;
const dungeonTiers = (s: PlayerState) => Object.values(s.dungeons).reduce((a, d) => a + d.topTier, 0);

/** Tướng đội chiến dịch còn lên cấp được (đủ vàng, kinh nghiệm, chưa đụng mốc đột phá). */
function teamCanLevel(state: PlayerState, content: GameContent, now: number): boolean {
  return state.lineups.campaign.some(x => heroStatus(state, x.heroId, content, now)?.canLevel);
}

/** Bước khắc hệ hiện từ khi qua ải này: hết chương 1, địch chương 2 là tướng có phe. */
export const COUNTER_GUIDE_STAGE = 30;

/** Số tướng tối đa trên sân của đội chiến dịch (MAX_ON_FIELD của @nxt/sim). */
const FIELD_MAX = 5;

/** Tướng đã có, không đi công tác, chưa đứng trong đội chiến dịch; rỗng khi đội đã đủ người. */
export function benchHeroes(state: PlayerState): string[] {
  const on = new Set(state.lineups.campaign.map(x => x.heroId));
  if (on.size >= FIELD_MAX) return [];
  return Object.keys(state.heroes).filter(id => !on.has(id) && !heroAway(state, id));
}

/** Đủ điều kiện làm thử ngay chưa; chưa đủ thì bước chờ, không hiện. */
export function guideReady(g: GuideStep, state: PlayerState, content: GameContent, now: number, ctx: GuideCtx = {}): boolean {
  if (pastUntil(g, state)) return false;
  if (g.id === 'levelup') return !!ctx.lost && teamCanLevel(state, content, now);
  if (g.id === 'formation_new') return benchHeroes(state).length > 0;
  // Dạy khắc hệ khi chương 2 mở (địch là tướng có phe) và đội đã có từ 3 người.
  if (g.id === 'counter') return state.campaign.cleared >= COUNTER_GUIDE_STAGE && state.lineups.campaign.length >= 3;
  if (g.id === 'quests') {
    const b = questBoard(state, { now, content });
    return b.daily.some(q => q.done && !q.claimed && !q.locked);
  }
  if (g.id === 'equipment') return Object.values(state.equipment).some(e => !e.owner);
  if (g.id === 'elite') {
    if (Object.values(state.campaign.eliteStars).some(n => n > 0)) return false;
    const v = eliteView(state, { now, content });
    return v.unlocked && v.tickets > 0 && v.next !== null;
  }
  if (g.id === 'tower') return state.tower.floor === 0;
  if (g.id === 'arena') {
    if (state.arena.wins + state.arena.losses > 0) return false;
    const v = arenaView(state, { now, content });
    return v.unlocked && v.tickets > 0;
  }
  return true;
}

/** Bộ đếm của việc cần làm; lớn hơn mốc lúc bắt đầu bước là đã làm. */
export function guideProgress(g: GuideStep, state: PlayerState, content: GameContent, now: number): number {
  if (g.id === 'levelup') return Object.values(state.heroes).reduce((a, h) => a + h.level, 0);
  if (g.id === 'formation_new') return state.lineups.campaign.length;
  if (g.id === 'counter') return state.campaign.cleared;
  if (g.id === 'summon') return totalPulls(state);
  if (g.id === 'quests') return questBoard(state, { now, content }).daily.filter(q => q.claimed).length;
  if (g.id === 'equipment') return wornCount(state);
  if (g.id === 'dungeons') return dungeonTiers(state);
  if (g.id === 'elite') return Object.values(state.campaign.eliteStars).reduce((a, n) => a + n, 0);
  if (g.id === 'tower') return state.tower.floor;
  if (g.id === 'arena') return state.arena.wins + state.arena.losses;
  return 0;
}
