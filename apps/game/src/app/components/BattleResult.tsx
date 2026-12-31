// Màn kết quả trận: thắng hoặc thua, thưởng, bảng chỉ số phe ta (mở được bảng hai đội), các nút xem lại, tiếp tục, về nhà.
// Trận Tinh Anh có thêm khung sao: 3 sao hiện lần lượt cùng điều kiện đạt hay không, sao tốt nhất, mảnh tướng rơi;
// thua thì điều kiện và gợi ý (luật của trận). Trận Giữ Cổng có khung điểm: điểm, kỷ lục (kỷ lục mới đóng dấu son và
// kêu gateSfx.record một lần), sóng đã dọn, bậc thưởng; thua vẫn có thưởng theo bậc điểm nên dòng thưởng hiện cả khi thua.
// Trận Săn Boss có khung sát thương: sát thương và phần trăm của lượt, thanh cộng dồn của ngày chia nấc theo mốc (phần
// lượt này tô riêng), mốc mới đạt, kỷ lục (dấu son, bossSfx.record một lần), boss gục. Hết giờ mà boss còn đứng không gọi là thua:
// đầu khung là HẾT GIỜ; cả đội ngã mới là THẤT BẠI. Thưởng lượt hiện cả khi không gục boss.
// Trận Đấu trường (bậc thang) có khung hạng: số hạng đếm từ hạng cũ tới hạng mới (arenaSfx.points), dải trước và
// sau, thanh tới dải kế, thưởng kỷ lục; sang dải cao hơn thì chiếu RankUpFx sau khi đếm xong. Hết giờ là thua đúng luật (bên phòng thủ thắng): đầu khung vẫn
// THẤT BẠI, khung ghi rõ "Hết giờ, bên phòng thủ thắng". Thưởng lượt hiện cả khi thua; nút chính là Khiêu chiến tiếp (1 vé).
// Bảng chỉ số: khung kết quả giữ bảng gọn phe ta (gây ra, MVP); nút Chi tiết mở BattleStats phủ kín màn với hai dải đội
// (teams: tên, chân dung, cấp, lực chiến; thiếu thì lấy hồ sơ người chơi và đội trong log) và ba cột gây ra, nhận, hồi mỗi tướng.
// Màn mở có cảm xúc (UX 1 ưu tiên 8): thắng thì nền son trầm có mây, đội chạy ngang, tranh tướng gánh
// team rơi xuống kèm khói mực, chữ "Chiến Thắng" dập, nhãn dải mực "Gánh team", rồi mới hiện khung thưởng và hai nút chính; thua
// thì nền mực lạnh, đội ngồi bệt, Nâng tướng và Xếp trận to nhất. Nút phụ gom thành hàng icon nhỏ có nhãn. Chạm để tua nhịp mở.
// Popup thưởng không che tranh: màn mở chạy xong (hoặc bị tua) thì gọi onIntroDone, BattleScreen chờ nhịp đó mới showReward;
// các khung chế độ đợi popup đóng như trước (hold).
import { skinOf } from '@nxt/core';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { BattleLog } from '@nxt/sim';
import { arenaData, arenaRankName, bossData, bossMilestoneHp, bossPct, bossTextOf, content } from '@nxt/data';
import { seatBand, seatBandIndex, seatBestReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { battleStatsOf } from '../../battle/stats';
import { bestStreak, STREAK_MIN } from '../../battle/streak';
import { BattleStats } from './BattleStats';
import type { TeamBanner, Verdict } from './BattleStats';
import { Button, Coin, fmt, short, uiSfx } from './kit';
import { TicketTag } from './TicketTag';
import { GameIcon } from './GameIcon';
import { useHasSplash, splashUrl } from './HeroSplash';
import { InkLabel, StampText, useStillMotion } from './InkSweep';
import { LivingArt } from './LivingArt';
import { ItemIcon } from './ItemIcon';
import { arenaStartOf, bandProgress, noteArenaStart, RankBadge, seatLabel, seatNum } from './OpponentCard';
import { Portrait } from './Portrait';
import { RankUpFx } from './RankUpFx';
import { StarRow } from './StarRow';
import { arenaSfx } from '../../audio/arena';
import { t } from '../../i18n';
import { StageTeams } from './team/StageTeams';
import { TeamLook } from './team/TeamLook';
import type { LookUnit } from './team/TeamLook';
import { bossSfx } from '../../audio/boss';
import { eliteSfx } from '../../audio/elite';
import { gateSfx } from '../../audio/gate';
import { useGame } from '../store';
import '../screens/elite.css';
import '../screens/boss.css';
import './battle-result.css';
import { HeroPortraitFrame } from './HeroFrame';
import type { AdviceTarget, LossAdvice } from './lossAdvice';
import { frameTierOf } from '../rarity';
import { resultView, titleNameSize } from '../../battle/viewer';

/** Màn mở chạy bao lâu (ms) trước khi hiện khung thưởng và nút: thắng có tranh rơi và chữ dập, thua chỉ chữ và đội ngồi. */
const INTRO_WIN_MS = 1250;
const INTRO_LOSE_MS = 520;
/** Số tướng chạy ngang tối đa. */
const RUNNERS = 6;

/** Khung sao trận Tinh Anh: điều kiện theo thứ tự EliteStageDef.stars, lit là đạt ở trận này. */
export interface EliteStarsInfo {
  conds: { text: string; lit: boolean }[];
  /** Sao lưu trước trận và sau trận (sau trận lấy meta.best của elite_win khi có). */
  prev: number;
  best: number;
  /** Tướng rơi mảnh và số mảnh đã rơi (meta của elite_win; 0 là không rơi). */
  hero?: string;
  shards?: number;
  /** Dòng gợi ý khi thua (tên và câu của luật biến đổi). */
  hints?: string[];
}

/** Khung điểm Giữ Cổng (meta của gate_submit và score của BattleLog). */
export interface GateScoreInfo {
  score: number;
  best: number;
  record: boolean;
  waves: number;
  total: number;
  /** Bậc thưởng đạt (chỉ số trong rewards của độ khó) và số bậc. */
  tier: number;
  tiers: number;
  /** Cổng vỡ (hết máu). */
  broken: boolean;
}

/**
 * Lượt Săn Boss cho khung kết quả: lượt đã mở (boss, máu tối đa của ngày, máu lúc vào trận) và meta của boss_submit (BossSubmit
 * của BattleScreen). result null (lệnh lỗi) thì số tính lại từ BattleLog, không có mốc mới, không có kỷ lục.
 */
export interface BossFightProps {
  boss: string;
  maxHp: number;
  hp: number;
  result: { damage: number; fightPct: number; total: number; pct: number; best: number; record: boolean; milestones: number; killed: boolean } | null;
}

/**
 * Lượt Đấu trường cho khung kết quả: kết quả arena_submit (ArenaSubmit của BattleScreen: điểm cộng trừ, điểm sau, điểm trước,
 * lên hạng). result null (lệnh lỗi) thì khung chỉ ghi kết cục, không có điểm.
 */
export interface ArenaFightProps {
  result: {
    delta: number; points: number; before: number; rankUp: boolean;
    /** Hạng trước, sau trận và thưởng kỷ lục từ meta của lệnh nộp; thiếu thì khung so hạng lúc khiêu chiến với save. */
    seat?: { before: number; after: number; bestReward?: Reward };
  } | null;
  /** Đội đối thủ, để thua thì chép được. */
  foe?: { name: string; units: readonly LookUnit[]; petId?: string; power?: number };
}

export interface BattleResultProps {
  log: BattleLog;
  win: boolean;
  gold: number;
  /** Đang xem lại một trận đã nhận thưởng: chỉ hiện, không cộng thêm. */
  replay?: boolean;
  quote?: string;
  /** Câu khi thua thay cho câu chung (câu đố có câu thua riêng). */
  loseQuote?: string;
  /** Tên tính năng vừa mở khóa nhờ lần qua ải này (newlyUnlocked của @nxt/core). */
  unlocked?: string[];
  onReplay: () => void;
  /** Xem lại trận ở chế độ Rạp. Không truyền thì ẩn nút. */
  onTheater?: () => void;
  /** Xem lại ở Rạp, quay clip 9:16 rồi mở bảng chia sẻ. Không truyền (trình duyệt không quay được) thì ẩn nút. */
  onClip?: () => void;
  onHome: () => void;
  /** Chữ nút về, mặc định "Về nhà" (vào trận từ bản đồ chương thì "Về bản đồ"). */
  homeLabel?: string;
  /** Thắng: sang ải sau. Không có thì ẩn nút. */
  onNext?: () => void;
  /** Chữ nút sang ải sau, mặc định "Tiếp tục". */
  nextLabel?: string;
  /** Thua: đánh lại cùng ải với seed mới. Trận phó bản (có reward) thì hiện cả khi thắng. */
  onRetry?: () => void;
  /** Dòng nhỏ dưới tiêu đề (trận phó bản: tên phó bản và bậc). */
  heading?: string;
  /** Thưởng vật phẩm thay cho dòng vàng (trận phó bản); có thì nút Đánh lại hiện cả khi thắng. */
  reward?: Reward;
  /** Lỗi khi nhận thưởng (ví dụ hết vé), hiện thay cho dòng thưởng. */
  note?: string;
  onFormation?: () => void;
  onHeroes?: () => void;
  /** Trận Tinh Anh: khung sao và điều kiện. */
  elite?: EliteStarsInfo;
  /** Trận Giữ Cổng: khung điểm; thưởng hiện cả khi thua. */
  gate?: GateScoreInfo;
  /** Trận Săn Boss: khung sát thương; đầu khung theo kết cục (gục, hết giờ, cả đội ngã), thưởng hiện cả khi không gục. */
  boss?: BossFightProps;
  /** Trận Đấu trường: khung điểm và hạng; thưởng hiện cả khi thua, nút Đánh lại ghi Khiêu chiến tiếp. */
  arena?: ArenaFightProps;
  /** Màn mở chạy xong (hoặc người chơi chạm tua, hoặc giảm chuyển động): BattleScreen hiện popup thưởng từ nhịp này. */
  onIntroDone?: () => void;
  /** Dải đội của bảng chỉ số. Thiếu phe ta thì lấy tên và chân dung hồ sơ; thiếu phe địch thì ghi "Đội địch", chân dung boss hoặc MVP. */
  teams?: { ally?: Partial<TeamBanner>; foe?: Partial<TeamBanner> };
  /** Kết quả chưa được xác nhận (submit_battle): có thì thay dòng thưởng và ghi chú. */
  confirm?: BattleConfirm;
  /** Thua ải chiến dịch: chênh lệch lực chiến và gợi ý có nút đi thẳng tới tướng, kho hoặc Xếp trận (lossAdvice.ts). */
  advice?: LossAdvice;
  /** Ải chiến dịch vừa thua, để hiện đội qua ải này nhiều nhất. */
  topTeamsOf?: number;
  /**
   * Phía của người xem khi xem lại trận có hai người chơi (Giải Đỉnh Cao): 0 trái (mặc định), 1 phải. Chỉ số, đội chạy, MVP và
   * thắng thua lấy theo phía này; win vẫn do chỗ gọi tính theo phía đó.
   */
  side?: 0 | 1;
  /**
   * Người xem trung lập (xem lại trận người khác): tên hai bên (trái, phải). Đầu màn ghi "<tên bên thắng> thắng" trên nền trung
   * tính, đội chạy và MVP của bên thắng, không thưởng, không nút Đánh lại, Xếp trận, Nâng tướng; chỉ Xem lại, Rạp, Lưu clip, Đóng.
   */
  spectator?: { names: [string, string] };
}

/**
 * Trạng thái xác nhận kết quả trận: pending đang chờ server, rejected là server chạy lại trận ra kết quả khác (không thưởng, cho
 * đánh lại), error là lỗi mạng hay phiên hỏng (Thử lại gửi lại đúng lệnh cũ, Đánh lại mở phiên mới).
 */
export interface BattleConfirm {
  status: 'pending' | 'rejected' | 'error';
  message?: string;
  onResend?: () => void;
  onRefight?: () => void;
}

const LOSE_LINES = [
  'Thua cũng là một dạng treo máy.',
  'Đội hình rất đẹp. Chỉ là không thắng.',
  'Tướng địch cũng có gia đình, để họ thắng một lần.'
];

export function BattleResult(p: BattleResultProps) {
  const { log } = p;
  // Người xem trung lập: phe lấy làm "ta" là bên thắng, màn mở theo bố cục thắng nhưng chữ và nền trung tính.
  const view = p.spectator ? resultView(log.winner, null, p.spectator.names) : null;
  const neutral = !!view;
  const me: 0 | 1 = view ? view.side : p.side ?? 0;
  const win = view ? view.won : p.win;
  const mine = log.units.filter(u => u.side === me && !u.spawn);   // bỏ đơn vị sinh giữa trận (bù nhìn, triệu hồi, Cổng)
  // Số từng tướng (triệu hồi, bù nhìn gộp vào chủ), đã sắp theo sát thương gây ra.
  const stats = useMemo(() => battleStatsOf(log), [log]);
  const ranked = stats.sides[me];
  const top = Math.max(1, ranked[0]?.dealt ?? 0);
  const [detail, setDetail] = useState(false);
  const [foeLook, setFoeLook] = useState(false);
  const profile = useGame(s => s.state.profile);
  const owned = useGame(s => s.state.heroes);
  const alive = mine.filter(u => (log.finalHp[u.uid] ?? 0) > 0).length;
  // Liên trảm cao nhất tính lại từ log (cùng số HUD đếm sống, kể cả khi bỏ qua) và số tướng ta gục.
  const streak = useMemo(() => bestStreak(log), [log]);
  const fallen = mine.length - alive;
  // Săn Boss: kết cục theo boss gục hay không, không theo bên thắng của sim (hết giờ không gọi là thua).
  const bossEnd = p.boss ? bossOutcome(p.boss, log, alive) : null;
  const won = bossEnd ? bossEnd === 'kill' : win;
  const timeUp = bossEnd === 'timeUp';
  const bossLines = bossTextOf().result;
  const line = bossEnd
    ? pick(bossEnd === 'kill' ? bossLines.kill : bossEnd === 'lose' ? bossLines.lose : bossLines.timeUp, log.seed)
    : neutral ? p.quote : win ? p.quote : p.loseQuote ?? LOSE_LINES[log.seed % LOSE_LINES.length];
  const showReward = !neutral && (won || !!p.gate || !!p.boss || !!p.arena);
  // Đấu trường: thua mà ta còn người và trận chạy hết giờ là thua theo luật hết giờ (bên phòng thủ thắng).
  const arenaTimeUp = !!p.arena && !win && alive > 0 && log.duration >= arenaData.maxTime - 0.5;
  // Bảng hai đội luôn trái là ally, phải là foe; chữ thắng thua theo bên thắng thật (phía người xem chỉ đổi phe "ta" ở khung gọn).
  const verdict: [Verdict, Verdict] = timeUp ? [{ text: 'Hết giờ' }, { text: 'Còn đứng' }]
    : (won ? me : 1 - me) === 0 ? ['win', 'lose'] : ['lose', 'win'];
  // Hồ sơ người chơi chỉ làm dải mặc định của bên trái khi người xem là bên trái.
  const self = !neutral && me === 0;
  const ally: TeamBanner = {
    name: self ? profile.name : 'Đội trái',
    heroId: self && owned[profile.avatar] ? profile.avatar : stats.sides[0].find(r => r.uid === stats.mvp[0])?.heroId,
    ...p.teams?.ally
  };
  const foe: TeamBanner = { name: 'Đội địch', ...p.teams?.foe };

  // Màn mở: chạy xong (hoặc người chơi chạm để tua) mới hiện khung thưởng, nút, và trả popup thưởng.
  const still = useStillMotion();
  const [ready, setReady] = useState(still);
  const [fast, setFast] = useState(false);
  useEffect(() => {
    if (ready) return;
    const t = window.setTimeout(() => setReady(true), won ? INTRO_WIN_MS : INTRO_LOSE_MS);
    return () => window.clearTimeout(t);
  }, [ready]);
  // Báo xong màn mở trong layout effect: BattleScreen gọi showReward ngay trong nhịp này nên popup vào store trước khi vẽ,
  // khung chế độ không kịp chớp lên một khung rồi lại ẩn. Gọi một lần cho mỗi lần gắn màn kết quả.
  const introDone = p.onIntroDone;
  const told = useRef(false);
  useLayoutEffect(() => {
    if (!ready || told.current) return;
    told.current = true;
    introDone?.();
  }, [ready]);
  const popupOpen = useGame(s => s.reward !== null);
  const ate = useGame(s => s.mealAte);
  // Khung chế độ (sao, điểm, kỷ lục) đợi màn mở xong và popup thưởng đóng.
  const hold = !ready || popupOpen;
  const skip = () => { if (!ready) { setFast(true); setReady(true); } };

  const mvp = ranked.find(r => r.uid === stats.mvp[me]) ?? ranked[0];
  const mvpId = mvp?.heroId;
  const mvpName = mvpId ? content.heroes[mvpId]?.name ?? mvp?.name : undefined;
  const runners = ranked.slice(0, RUNNERS);
  const tone = neutral ? 'is-neutral' : won ? 'is-win' : timeUp ? 'is-timeup' : 'is-lose';
  const title = view?.title ?? (won ? 'Chiến Thắng' : timeUp ? 'Hết Giờ' : 'Thất Bại');
  // Trang phục và khung bậc lấy từ save của người xem: chỉ đúng cho tướng của chính người xem.
  const ownUnit = (side: 0 | 1) => !neutral && side === me;

  // Nút: thắng có hai nút chính (Tiếp tục hoặc Đánh lượt mới, và Về nhà); thua có Nâng tướng và Xếp trận to nhất.
  const retryLabel: ReactNode = p.boss ? <>Đánh tiếp<TicketTag item={bossData.ticket} /></> : p.arena ? <>Chiến lại<TicketTag item={arenaData.ticket} /></> : 'Đánh lại';
  const retryMain = (!won || p.boss || p.arena) && p.onRetry;
  const retryMinor = won && !p.boss && !p.arena && p.reward && p.onRetry;
  const homeBtn = <Button onClick={p.onHome} data-testid="home" className="br-btn">{p.homeLabel ?? 'Về nhà'}</Button>;

  return (
    <>
    <div className={`modal-veil br-veil ${tone} ${ready ? 'is-ready' : ''} ${fast ? 'is-fast' : ''} ${still ? 'is-still' : ''}`}
      data-testid="result" data-ready={ready} data-viewer={neutral ? 'neutral' : me} onClick={skip}>
      <div className="br-col">
        {/* Phần mở: tên MVP mờ phía sau, tranh tướng gánh team rơi xuống kèm khói mực, đội chạy ngang, chữ dập, nhãn dải mực. */}
        <div className={`br-hero ${won ? '' : 'is-short'}`}>
          {won && mvpName && <div className="br-ghost" aria-hidden>{mvpName}</div>}
          {won && mvpId && <MvpArt heroId={mvpId} own={ownUnit(me)} />}
          {won && <><span className="br-smoke l" /><span className="br-smoke r" /><span className="br-smoke l2" /><span className="br-smoke r2" /></>}
          <div className={`br-run ${won ? '' : 'is-sit'}`} aria-hidden>
            {runners.map((u, i) => (
              <span key={u.uid} className="br-runner" style={{ ['--i' as string]: i }}>
                <Portrait heroId={u.heroId} skin={ownUnit(u.side) ? skinOf(useGame.getState().state, u.heroId) : undefined} className="br-runner-face" flip={!won && i % 2 === 1} />
              </span>
            ))}
          </div>
          <StampText delay={won ? 620 : 120} className={`br-title title-brush brush-xl ${neutral ? 'is-neutral text-cream' : won ? 'text-cream' : timeUp ? 'text-cream' : 'text-lose'}`} testId="result-title">
            {view?.name ? <><span className="br-title-name" style={{ fontSize: titleNameSize(view.name) }}>{view.name}</span>{' '}<span className="br-title-verb">thắng</span></> : title}
          </StampText>
          {won && mvpName && (
            <div className="br-labels">
              <InkLabel tilt={-9} delay={820} className="br-label-main">Gánh team</InkLabel>
              <InkLabel tilt={6} delay={900} className="br-label-name">{mvpName}</InkLabel>
            </div>
          )}
        </div>

        <div className="br-body" onClick={e => { if (ready) e.stopPropagation(); }}>
          {p.heading && <div className="br-heading" data-testid="result-heading">{p.heading}</div>}
          <div className="br-meta">
            Trận {fmt(log.duration)} giây, còn đứng {alive}/{mine.length} tướng
            {p.replay && <span className="text-ngoc">. Bản xem lại</span>}
            {ate && !p.replay && <span className="text-gold" data-testid="result-meal">. {t('dorm.meal.ate')}</span>}
          </div>
          {line && <p className={`br-quote ${won ? '' : 'is-lose'}`}>"{line}"</p>}

          {won && p.unlocked && p.unlocked.length > 0 && (
            <div className="br-unlocked" data-testid="unlocked">
              <span className="text-ngoc">Mở khóa mới:</span> {p.unlocked.join(', ')}
            </div>
          )}

          {/* Khung chế độ gắn khi kết quả đã xác nhận: số đầu (điểm trước trận, sao lưu) đọc lúc gắn nên phải có meta trước. */}
          {!p.confirm && p.elite && <EliteStars info={p.elite} win={win} replay={!!p.replay} hold={hold} />}
          {!p.confirm && p.gate && <GateScore info={p.gate} replay={!!p.replay} hold={hold} />}
          {!p.confirm && p.boss && <BossScore info={p.boss} log={log} replay={!!p.replay} hold={hold} />}
          {!p.confirm && p.arena && <ArenaScore info={p.arena} win={win} timeUp={arenaTimeUp} replay={!!p.replay} hold={hold} />}

          {p.confirm && <ConfirmBox c={p.confirm} />}
          {!p.confirm && showReward && p.note && <div className="well mt-3 px-3 py-2 text-center text-[12px] font-bold text-lose" data-testid="result-note">{p.note}</div>}
          {!p.confirm && showReward && p.reward && p.reward.length > 0 && !p.note && (
            <div className="br-reward" data-testid="result-reward">
              <span className="br-reward-k">Thưởng</span>
              {p.reward.map((r, i) => (
                <span key={r.item} className="br-reward-cell" style={{ ['--i' as string]: i }}>
                  <ItemIcon item={r.item} qty={r.qty} size={30} />
                  <span className="title-brush num text-xl text-gold">+{short(r.qty)}</span>
                </span>
              ))}
              {p.replay && <span className="text-[11px] text-muted">(đã nhận)</span>}
            </div>
          )}
          {!p.confirm && won && !neutral && !p.reward && (
            <div className="br-reward">
              <span className="br-reward-k">Thưởng</span>
              <span className="br-reward-cell"><Coin className="w-8" /></span>
              <span className="br-reward-cell title-brush num text-[26px] text-gold" style={{ ['--i' as string]: 1 }}>+{fmt(p.gold)}</span>
              {p.replay && <span className="text-[11px] text-muted">(đã nhận)</span>}
            </div>
          )}

          {/* Bảng gọn phe ta trên tờ giấy sương: một hàng chân dung (sắp theo sát thương), số gây ra hoặc số hồi (tướng hồi nhiều
              hơn đánh), thanh tương đối, dấu MVP; chạm vào tờ hoặc nút Chi tiết mở bảng chỉ số hai đội. */}
          <div className="paper bst-sum mt-3 px-2.5 py-2" data-testid="result-stats" onClick={() => setDetail(true)}>
            <div className="bst-sum-head">
              <span className="bst-sum-title">{view?.name ? `Chỉ số ${view.name}` : 'Chỉ số phe ta'}</span>
              <Button size="sm" tone="ngoc" onClick={e => { e.stopPropagation(); setDetail(true); }} data-testid="result-stats-open">Chi tiết</Button>
            </div>
            <div className="bst-sum-strip">
              {ranked.map((u, i) => {
                const heal = u.healed > u.dealt;
                return (
                  <div key={u.uid} className={`bst-sum-cell animate-rise ${u.dead ? 'is-dead' : ''}`} style={{ animationDelay: `${120 + i * 70}ms` }}
                    title={u.name} data-uid={u.uid}>
                    <div className="relative">
                      {/* Chân dung phe ta trong khung bậc có VFX theo sao (tướng mượn không có trong save: không VFX). */}
                      <HeroPortraitFrame heroId={u.heroId} skin={ownUnit(u.side) ? skinOf(useGame.getState().state, u.heroId) : undefined}
                        className="bst-sum-face hf-sm" frame={ownUnit(u.side) ? frameTierOf(useGame.getState().state, u.heroId) ?? 0 : 0} />
                      {stats.mvp[me] === u.uid && <span className="bst-mvp title-brush">MVP</span>}
                    </div>
                    <span className={`num bst-sum-num ${heal ? 'is-heal' : ''}`}>{heal ? `Hồi ${short(u.healed)}` : short(u.dealt)}</span>
                    <div className={`bar ${heal ? 'bar-ngoc' : 'bar-gold'} h-[6px]`}>
                      <div className="bar-fill" style={{ transform: `scaleX(${heal ? u.healed / Math.max(1, stats.max.healed) : u.dealt / top})` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            {(streak >= STREAK_MIN || fallen > 0) && (
              <div className="bst-sum-feats" data-testid="result-feats">
                {streak >= STREAK_MIN && (
                  <span className="bst-feat" data-testid="result-streak">Liên trảm cao nhất<b className="bst-feat-n is-streak">x{streak}</b></span>
                )}
                {fallen > 0 && (
                  <span className="bst-feat" data-testid="result-fallen">Tướng gục<b className="bst-feat-n">{fallen}</b></span>
                )}
              </div>
            )}
          </div>

          {!won && p.advice && <AdviceBox advice={p.advice} />}
          {!won && p.topTeamsOf !== undefined && <StageTeams stage={p.topTeamsOf} />}
          {!won && !p.replay && p.arena?.foe && (
            <Button size="sm" tone="ngoc" block className="mt-2" onClick={() => setFoeLook(true)} data-testid="result-copy-foe">{t('team_code.beaten')}</Button>
          )}

          <div className="br-actions">
            {neutral ? (
              <div className="br-main">{homeBtn}</div>
            ) : won ? (
              <div className="br-main">
                {p.onNext
                  ? <Button tone="son" size="lg" shine onClick={p.onNext} data-testid="next-stage" className="br-btn">{p.nextLabel ?? 'Tiếp tục'}</Button>
                  : (retryMain || retryMinor) && <Button tone="son" size="lg" shine onClick={p.onRetry} data-testid="retry" className="br-btn">{retryLabel}</Button>}
                {homeBtn}
              </div>
            ) : (
              <>
                {(p.onHeroes || p.onFormation) && (
                  <div className="br-main">
                    {p.onHeroes && <Button tone="ngoc" size="lg" shine onClick={p.onHeroes} data-testid="result-heroes" className="br-btn">Nâng tướng</Button>}
                    {p.onFormation && <Button tone="ngoc" size="lg" shine={!p.onHeroes} onClick={p.onFormation} data-testid="result-formation" className="br-btn">Xếp trận</Button>}
                  </div>
                )}
                <div className="br-main is-second">
                  {retryMain && <Button tone="ngoc" onClick={p.onRetry} data-testid="retry" className="br-btn">{retryLabel}</Button>}
                  {homeBtn}
                </div>
              </>
            )}
            <div className="br-tools">
              <ToolBtn icon="replay" label="Xem lại" onClick={p.onReplay} testId="replay" />
              {p.onTheater && <ToolBtn icon="theater" label="Rạp" onClick={p.onTheater} testId="replay-theater" />}
              {p.onClip && <ToolBtn icon="clip" label="Lưu clip" onClick={p.onClip} testId="clip" />}
              {retryMinor && p.onNext && <ToolBtn icon="retry" label="Đánh lại" onClick={p.onRetry!} testId="retry" />}
              {won && !neutral && p.onFormation && <ToolBtn game="nav_formation" label="Xếp trận" onClick={p.onFormation} testId="result-formation" />}
              {won && !neutral && p.onHeroes && <ToolBtn game="nav_heroes" label="Nâng tướng" onClick={p.onHeroes} testId="result-heroes" />}
            </div>
          </div>
        </div>
      </div>
      {!ready && <div className="br-skip">Chạm để xem nhanh</div>}
    </div>
    {foeLook && p.arena?.foe && (
      <TeamLook title={t('team_code.look.title', { name: p.arena.foe.name })} units={p.arena.foe.units} petId={p.arena.foe.petId} power={p.arena.foe.power} onClose={() => setFoeLook(false)} />
    )}
    {detail && (
      <BattleStats stats={stats} ally={ally} foe={foe} verdict={verdict} replay={p.replay}
        onClose={() => setDetail(false)} onReplay={() => { setDetail(false); p.onReplay(); }} />
    )}
    </>
  );
}

/** Đi tới đích của một gợi ý thua trận. */
function goAdvice(t: AdviceTarget) {
  const g = useGame.getState();
  if (t.kind === 'hero') g.openHero(t.heroId);
  else if (t.kind === 'equip') g.openEquipment({ heroId: t.heroId, slot: t.slot });
  else g.go('formation');
}

/**
 * Khung gợi ý khi thua ải chiến dịch: dòng lực chiến ta đấu địch kèm phần thiếu, rồi từng gợi ý một dòng có nút nhỏ
 * đi thẳng tới đúng tướng, đúng ô trang bị hoặc màn Xếp trận.
 */
function AdviceBox({ advice }: { advice: LossAdvice }) {
  const gap = advice.theirs - advice.ours;
  return (
    <div className="br-advice" data-testid="result-advice">
      <div className="br-advice-power">
        <span>Lực chiến ta <b className="num text-ngoc">{short(advice.ours)}</b></span>
        <span>địch <b className="num text-lose">{short(advice.theirs)}</b></span>
        {gap > 0 && <span className="text-muted" data-testid="result-advice-gap">thiếu <b className="num text-cream">{short(gap)}</b></span>}
      </div>
      {advice.tips.map(t => (
        <div key={t.id} className="br-advice-tip" data-testid={`result-advice-${t.id}`}>
          <span className="br-advice-text">{t.text}</span>
          <Button size="sm" tone="ngoc" onClick={() => goAdvice(t.target)} data-testid={`result-advice-go-${t.id}`}>{t.label}</Button>
        </div>
      ))}
    </div>
  );
}

/** Tranh tướng gánh team: tranh ngầu nếu có (public/ui/splash) thì thở (LivingArt), chưa có thì chân dung chibi to. */
function MvpArt({ heroId, own = true }: { heroId: string; own?: boolean }) {
  const has = useHasSplash(heroId);
  return (
    <div className="br-mvp" aria-hidden>
      {has
        ? <LivingArt src={splashUrl(heroId)} intensity={1} position="50% 8%" style={{ position: 'absolute', inset: 0 }} testId="result-mvp-art" />
        : has === false && <HeroPortraitFrame heroId={heroId} className="br-mvp-face" frame={own ? frameTierOf(useGame.getState().state, heroId) ?? 0 : 0} />}
    </div>
  );
}

/** Khung xác nhận kết quả thay cho dòng thưởng: chờ (chấm nhịp), bị từ chối hoặc lỗi (chữ lỗi và nút). */
function ConfirmBox({ c }: { c: BattleConfirm }) {
  if (c.status === 'pending') {
    return (
      <div className="well mt-3 flex items-center justify-center gap-2 px-3 py-2 text-[12px] font-bold text-muted" data-testid="result-confirm" data-status="pending">
        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-ngoc" aria-hidden />
        Đang xác nhận kết quả với máy chủ
      </div>
    );
  }
  return (
    <div className="well mt-3 px-3 py-2 text-center" data-testid="result-confirm" data-status={c.status}>
      <div className="text-[12px] font-bold text-lose" data-testid="result-confirm-msg">{c.message}</div>
      {(c.onResend || c.onRefight) && (
        <div className="mt-2 flex justify-center gap-2">
          {c.onResend && <Button size="sm" tone="ngoc" onClick={c.onResend} data-testid="confirm-resend">Thử lại</Button>}
          {c.onRefight && <Button size="sm" onClick={c.onRefight} data-testid="confirm-refight">Đánh lại</Button>}
        </div>
      )}
    </div>
  );
}

type ToolIcon = 'replay' | 'theater' | 'clip' | 'retry';

/** Nét vẽ icon nút phụ (mực, nét tròn đầu), không dùng ký tự icon. */
const TOOL_PATH: Record<ToolIcon, ReactNode> = {
  replay: <><path d="M6 12a6 6 0 1 0 2-4.5" /><path d="M5 4v4h4" /></>,
  retry: <><path d="M18 12a6 6 0 1 1-2-4.5" /><path d="M19 4v4h-4" /></>,
  theater: <><path d="M4 5h16v11H4z" /><path d="M4 5c3 4 5 4 8 4s5 0 8-4" /><path d="M8 20h8" /></>,
  clip: <><path d="M4 8h11v9H4z" /><path d="M15 11l5-3v9l-5-3" /></>
};

function ToolBtn({ icon, game, label, onClick, testId }: { icon?: ToolIcon; game?: 'nav_formation' | 'nav_heroes'; label: string; onClick: () => void; testId: string }) {
  return (
    <button type="button" className="br-tool" data-testid={testId} data-sfx="none" onClick={() => { uiSfx('click'); onClick(); }}>
      <span className="br-tool-ic">
        {game
          ? <GameIcon id={game} size={26} label={label} />
          : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">{TOOL_PATH[icon!]}</svg>}
      </span>
      <span className="br-tool-k">{label}</span>
    </button>
  );
}

/** Khung điểm Giữ Cổng. Kỷ lục mới: dấu son bật lên và gateSfx.record() sau khi người chơi đóng popup thưởng (một lần). */
function GateScore({ info, replay, hold }: { info: GateScoreInfo; replay: boolean; hold: boolean }) {
  const played = useRef(false);
  const [stamp, setStamp] = useState(false);
  useEffect(() => {
    if (!info.record || hold || played.current) return;
    played.current = true;
    let fired = false;
    const t = window.setTimeout(() => { fired = true; setStamp(true); if (!replay) gateSfx.record(); }, 350);
    // Popup thưởng bật ngay sau màn mở thì hold đổi lại trước khi hẹn giờ chạy: thả cờ để lần đóng popup chạy lại.
    return () => { window.clearTimeout(t); if (!fired) played.current = false; };
  }, [hold]);
  return (
    <div className="paper relative mt-3 px-3 py-2" data-testid="gate-result" data-score={info.score} data-record={info.record}>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold text-inkmuted">Điểm giữ Cổng</div>
          <div className="title-brush-ink num text-[30px] leading-none" data-testid="gate-result-score">{fmt(info.score)}</div>
        </div>
        <div className="text-right text-[11px] font-bold leading-snug text-inkmuted">
          <div>Kỷ lục <span className="num text-inkbrown">{fmt(info.best)}</span></div>
          <div>Bậc thưởng <span className="num text-inkbrown">{info.tier + 1}/{info.tiers}</span></div>
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-1" aria-label={`Đã dọn ${info.waves} trên ${info.total} sóng`}>
        {Array.from({ length: info.total }, (_, i) => (
          <span key={i} className={`h-2 flex-1 rounded-full border border-outline ${i < info.waves ? 'bg-ngoc' : info.broken && i === info.waves ? 'bg-son' : 'bg-paper-3'}`} />
        ))}
      </div>
      <div className="mt-1 text-center text-[11px] font-bold text-inkmuted">
        Dọn <span className="num text-inkbrown">{info.waves}/{info.total}</span> sóng{info.broken ? ', Cổng vỡ' : ''}
      </div>
      {info.record && stamp && (
        <span className="absolute -right-1 -top-3 animate-pop-in rotate-[-8deg] rounded-md border-2 border-outline bg-son px-2 py-0.5 title-brush text-[14px] text-cream" data-testid="gate-result-record">
          Kỷ lục mới
        </span>
      )}
    </div>
  );
}

/** Câu thứ n (vòng lại) của một danh sách; rỗng thì không có câu. */
const pick = (lines: readonly string[], n: number) => (lines.length ? lines[Math.abs(n) % lines.length] : undefined);

/** Kết cục lượt Săn Boss: boss gục, cả đội ngã, hay hết giờ mà boss còn đứng. */
function bossOutcome(b: BossFightProps, log: BattleLog, alive: number): 'kill' | 'lose' | 'timeUp' {
  const killed = b.result ? b.result.killed : Math.round(log.score?.bossDamage ?? 0) >= b.hp;
  return killed ? 'kill' : alive === 0 ? 'lose' : 'timeUp';
}

/**
 * Thanh sát thương cộng dồn của ngày (màn Săn Boss và khung kết quả): đầy dần từ trái theo phần máu boss đã bào, chia nấc ở các
 * mốc phần trăm (bossData.milestones), nấc đã đạt tô son. before là phần đã bào trước lượt này, total là tổng sau lượt; phần giữa
 * hai số (lượt này) tô vàng đồng. Không có lượt mới thì before bằng total.
 */
export function BossDayBar({ maxHp, before, total, testId }: { maxHp: number; before: number; total: number; testId?: string }) {
  const k = (v: number) => (maxHp > 0 ? Math.min(1, Math.max(0, v / maxHp)) : 0);
  const a = k(before), b = k(total);
  return (
    <div className="bs-daybar" data-testid={testId} role="img" aria-label={`Đã bào ${bossPct(total, maxHp)}% máu boss`}>
      <div className="bs-daybar-track">
        <div className="bs-daybar-old" style={{ transform: `scaleX(${a})` }} />
        {b > a && <div className="bs-daybar-new" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />}
        {bossData.milestones.map((m, i) => (
          <span key={i} className={`bs-notch ${total >= bossMilestoneHp(m, maxHp) && maxHp > 0 ? 'is-on' : ''}`} style={{ left: `${m.pct * 100}%` }} />
        ))}
      </div>
      <div className="bs-daybar-scale">
        {bossData.milestones.map((m, i) => (
          <span key={i} className={`num ${total >= bossMilestoneHp(m, maxHp) && maxHp > 0 ? 'is-on' : ''}`} style={{ left: `${m.pct * 100}%` }}>{Math.round(m.pct * 100)}%</span>
        ))}
      </div>
    </div>
  );
}

/**
 * Khung sát thương Săn Boss. Số lấy từ meta boss_submit, lệnh lỗi thì tính lại từ BattleLog (không mốc, không kỷ lục). Mốc mới đạt
 * là các mốc vượt qua trong lượt này (tối đa meta.milestones mốc, lượt của ngày cũ không có mốc). Kỷ lục mới: dấu son bật lên và
 * bossSfx.record() sau khi người chơi đóng popup thưởng (một lần, không kêu khi xem lại).
 */
function BossScore({ info, log, replay, hold }: { info: BossFightProps; log: BattleLog; replay: boolean; hold: boolean }) {
  const played = useRef(false);
  const [stamp, setStamp] = useState(false);
  const r = info.result;
  const record = !!r?.record;
  useEffect(() => {
    if (!record || hold || played.current) return;
    played.current = true;
    let fired = false;
    const t = window.setTimeout(() => { fired = true; setStamp(true); if (!replay) bossSfx.record(); }, 350);
    // Popup thưởng bật ngay sau màn mở thì hold đổi lại trước khi hẹn giờ chạy: thả cờ để lần đóng popup chạy lại.
    return () => { window.clearTimeout(t); if (!fired) played.current = false; };
  }, [hold]);

  const text = bossTextOf();
  const damage = r ? r.damage : Math.min(info.hp, Math.round(log.score?.bossDamage ?? 0));
  const fightPct = r ? r.fightPct : bossPct(damage, info.maxHp);
  const total = r ? r.total : Math.min(info.maxHp, info.maxHp - info.hp + damage);
  const before = Math.max(0, total - damage);
  const pct = r ? r.pct : bossPct(total, info.maxHp);
  const killed = r ? r.killed : damage >= info.hp;
  // Mốc nhận theo thứ tự tăng nên mốc mới là meta.milestones mốc cao nhất đã đạt (đúng cả khi dev đặt sát thương bỏ qua mốc).
  const fresh = r && r.milestones > 0
    ? bossData.milestones.flatMap((m, i) => (total >= bossMilestoneHp(m, info.maxHp) ? [i] : [])).slice(-r.milestones)
    : [];
  const name = content.heroes[info.boss]?.name ?? info.boss;

  return (
    <div className="paper relative mt-3 px-3 py-2" data-testid="boss-result" data-damage={damage} data-record={record} data-killed={killed}>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-inkmuted">Sát thương lượt này</div>
          <div className="title-brush-ink num text-[30px] leading-none" data-testid="boss-result-damage">{fmt(damage)}</div>
        </div>
        <div className="text-right text-[11px] font-bold leading-snug text-inkmuted">
          <div><span className="num text-[15px] font-extrabold text-son-deep" data-testid="boss-result-pct">{fightPct}%</span> máu {name}</div>
          {r && <div>Kỷ lục <span className="num text-inkbrown" data-testid="boss-result-best">{fmt(r.best)}</span></div>}
        </div>
      </div>
      <div className="mt-2 flex items-baseline justify-between text-[11px] font-bold text-inkmuted">
        <span>Cộng dồn hôm nay <span className="num text-[13px] font-extrabold text-inkbrown" data-testid="boss-result-total">{pct}%</span></span>
        <span>{killed ? 'Boss đã gục' : <>Còn <span className="num text-inkbrown">{fmt(Math.max(0, info.maxHp - total))}</span> máu</>}</span>
      </div>
      <BossDayBar maxHp={info.maxHp} before={before} total={total} testId="boss-result-bar" />
      {fresh.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1" data-testid="boss-result-milestones">
          <span className="text-[11px] font-bold text-inkmuted">Mốc mới</span>
          {fresh.map(i => (
            <span key={i} className="bs-ms-chip animate-pop-in" style={{ animationDelay: `${i * 60}ms` }}>
              <b className="num">{Math.round((bossData.milestones[i]?.pct ?? 0) * 100)}%</b> {text.milestones[i] ?? ''}
            </span>
          ))}
        </div>
      )}
      {killed && (
        <span className="bs-stamp bs-stamp-kill title-brush" data-testid="boss-result-kill">Boss gục</span>
      )}
      {record && stamp && (
        <span className="absolute -right-1 -top-3 animate-pop-in rotate-[-8deg] rounded-md border-2 border-outline bg-son px-2 py-0.5 title-brush text-[14px] text-cream" data-testid="boss-result-record">
          Kỷ lục mới
        </span>
      )}
    </div>
  );
}

/** Thời gian đếm hạng Đấu trường (ms) và độ trễ trước khi đếm. */
const COUNT_MS = 900;
const COUNT_DELAY = 300;

/** Hạng trước và sau trận, thưởng kỷ lục, có sang dải khác không. */
interface SeatOutcome { before: number; after: number; climb: number; bestReward: Reward; bandUp: boolean }

/**
 * Hạng trước trận: info.result.seat (khi BattleScreen truyền), không có thì hạng đã ghi lúc khiêu chiến (noteArenaStart), không
 * có nữa thì coi như không đổi. Hạng sau trận đọc từ save lúc khung dựng (lệnh nộp đã chạy xong). Ghi lại hạng sau để Khiêu
 * chiến tiếp so đúng.
 */
function seatOutcome(info: ArenaFightProps): SeatOutcome {
  const a = useGame.getState().state.arena;
  const after = info.result?.seat?.after ?? a.rank ?? 0;
  const afterBest = a.bestRank ?? 0;
  const start = arenaStartOf();
  const before = info.result?.seat?.before ?? start?.rank ?? after;
  const oldBest = start?.bestRank ?? afterBest;
  const improved = afterBest > 0 && (oldBest === 0 || afterBest < oldBest);
  noteArenaStart(after, afterBest);
  return {
    before, after, climb: seatNum(before) - seatNum(after),
    bestReward: info.result?.seat?.bestReward ?? (improved ? seatBestReward(oldBest, afterBest) : []),
    bandUp: seatBandIndex(after) < seatBandIndex(before)
  };
}

/**
 * Khung hạng Đấu trường (bậc thang). Sau khi người chơi đóng popup thưởng: số hạng đếm từ hạng cũ tới hạng mới và kêu
 * arenaSfx.points(số hạng leo) một lần; đếm xong mà sang dải cao hơn thì chiếu RankUpFx (dải cũ, dải mới). Thưởng kỷ lục hiện ở
 * dòng riêng khi vượt kỷ lục cũ. Xem lại hiện số cuối, không đếm, không kêu, không chiếu.
 */
function ArenaScore({ info, win, timeUp, replay, hold }: { info: ArenaFightProps; win: boolean; timeUp: boolean; replay: boolean; hold: boolean }) {
  const r = info.result;
  const [o] = useState(() => (r ? seatOutcome(info) : null));
  const from = o ? seatNum(o.before) : 0;
  const to = o ? seatNum(o.after) : 0;
  const [shown, setShown] = useState(replay ? to : from);
  const [fx, setFx] = useState(false);
  const started = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!o || replay || hold || started.current) return;
    started.current = true;
    let raf = 0, done = false;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      setShown(to);
      if (o.bandUp) setFx(true);
    };
    const t = window.setTimeout(() => {
      arenaSfx.points(o.climb);
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / COUNT_MS);
        setShown(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
        if (k < 1) raf = requestAnimationFrame(step);
        else finish();
      };
      raf = requestAnimationFrame(step);
    }, COUNT_DELAY);
    // Trang chạy nền (rAF ngừng) thì vẫn chốt số và chiếu lên dải đúng giờ.
    const end = window.setTimeout(finish, COUNT_DELAY + COUNT_MS + 150);
    return () => { window.clearTimeout(t); window.clearTimeout(end); cancelAnimationFrame(raf); if (!done) started.current = false; };
  }, [hold]);

  const outcome = timeUp ? 'Hết giờ, bên phòng thủ thắng' : win ? 'Thắng đối thủ' : 'Cả đội đã ngã';
  if (!r || !o) {
    return (
      <div className="paper mt-3 px-3 py-2 text-center text-[12px] font-bold" data-testid="arena-result" data-timeup={timeUp}>
        {outcome}
        {timeUp && <div className="ar-timeup" data-testid="arena-result-timeup">Hết giờ, bên phòng thủ thắng</div>}
      </div>
    );
  }
  const shownRank = shown > arenaData.seats.size ? 0 : shown;
  const prog = bandProgress(shownRank);
  const bandFrom = seatBand(o.before).id;
  const bandTo = seatBand(o.after).id;
  const sign = o.climb > 0 ? 'is-plus' : o.climb < 0 ? 'is-minus' : 'is-zero';
  const chip = o.climb > 0 ? `Leo ${fmt(o.climb)} hạng` : o.climb < 0 ? `Tụt ${fmt(-o.climb)} hạng` : win ? 'Ghế đã đổi chủ' : 'Giữ ghế';
  return (
    <div ref={box} className="paper relative mt-3 px-3 py-2" data-testid="arena-result" data-before={o.before} data-after={o.after}
      data-climb={o.climb} data-rankup={o.bandUp} data-timeup={timeUp}>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-inkmuted">Hạng Đấu trường</div>
          <div className="ar-res-seats">
            {o.before !== o.after && <span className="ar-res-old num" data-testid="arena-result-before">{seatLabel(o.before)}</span>}
            <span className="title-brush-ink num text-[30px] leading-none" data-testid="arena-result-rank">{seatLabel(shownRank)}</span>
          </div>
          <span className={`ar-res-delta num ${sign}`} data-testid="arena-result-delta">{chip}</span>
        </div>
        <div className="ar-res-ranks" data-testid="arena-result-ranks">
          {bandFrom !== bandTo ? (
            <>
              <span className="ar-res-rank"><RankBadge id={bandFrom} size={38} />{arenaRankName(bandFrom)}</span>
              <span className="ar-res-mid">{o.bandUp ? 'lên' : 'xuống'}</span>
              <span className="ar-res-rank"><RankBadge id={bandTo} size={46} />{arenaRankName(bandTo)}</span>
            </>
          ) : (
            <span className="ar-res-rank"><RankBadge id={bandTo} size={42} />Dải {arenaRankName(bandTo)}</span>
          )}
        </div>
      </div>
      <div className="bar bar-gold mt-1.5 h-2"><div className="bar-fill" style={{ transform: `scaleX(${prog.pct})` }} /></div>
      <div className="mt-0.5 text-[10.5px] font-bold text-inkmuted">
        {prog.next ? <>Còn <span className="num text-inkbrown">{fmt(prog.need)}</span> hạng tới {arenaRankName(prog.next.id)}</> : 'Dải cao nhất'}
      </div>
      {o.bestReward.length > 0 && (
        <div className="ar-res-best" data-testid="arena-result-best">
          <span className="min-w-0 flex-1">Kỷ lục mới, hạng {fmt(o.after)}. Thưởng kỷ lục</span>
          {o.bestReward.map(x => (
            <span key={x.item} className="inline-flex items-center gap-1"><ItemIcon item={x.item} size={18} /><span className="num">{short(x.qty)}</span></span>
          ))}
        </div>
      )}
      {timeUp && <div className="ar-timeup" data-testid="arena-result-timeup">Hết giờ, bên phòng thủ thắng</div>}
      {/* RankUpFx phủ kín: dựng vào nền Modal (absolute, cỡ màn) chứ không trong khung giấy. */}
      {fx && box.current?.closest('.modal-veil') && createPortal(
        <div className="absolute inset-0 z-40" data-testid="arena-rankup">
          <RankUpFx from={bandFrom} to={bandTo} onDone={() => setFx(false)} />
        </div>,
        box.current.closest('.modal-veil')!
      )}
    </div>
  );
}

/** Nhịp hiện sao: sao đầu sau STAR_DELAY ms, mỗi sao sau cách STAR_GAP ms. */
const STAR_DELAY = 450;
const STAR_GAP = 480;

/** Khung sao Tinh Anh. Thắng: 3 sao bật lên lần lượt (eliteSfx.star), dòng điều kiện sáng theo. Thua: điều kiện xám và gợi ý. */
function EliteStars({ info, win, replay, hold }: { info: EliteStarsInfo; win: boolean; replay: boolean; hold: boolean }) {
  const [shown, setShown] = useState(win ? 0 : info.conds.length);
  // Popup thưởng hiện đè lên màn kết quả sau màn mở: đợi màn mở xong và người chơi đóng popup (hold) rồi mới hiện sao.
  const started = useRef(false);
  useEffect(() => {
    if (!win || hold || started.current) return;
    started.current = true;
    const timers = info.conds.map((c, i) => window.setTimeout(() => {
      setShown(i + 1);
      if (!replay) eliteSfx.star(i + 1, c.lit);
    }, STAR_DELAY + i * STAR_GAP));
    return () => { started.current = false; timers.forEach(t => clearTimeout(t)); };
  }, [hold]);
  const stars = info.conds.filter(c => c.lit).length;
  const done = shown >= info.conds.length;
  const hero = info.hero ? content.heroes[info.hero] : undefined;
  return (
    <div className="el-res" data-testid="elite-result" data-stars={win ? stars : 0}>
      <div className="el-res-stars">
        {info.conds.map((c, i) => (
          <span key={i} className={`el-res-star ${i < shown ? 'is-shown' : ''} ${win && c.lit ? 'is-lit' : ''}`}>
            <StarRow star={win && c.lit ? 1 : 0} max={1} size={i === 1 ? 44 : 36} />
          </span>
        ))}
      </div>
      <div className="el-res-conds">
        {info.conds.map((c, i) => {
          const lit = win && c.lit;
          return (
            <div key={i} className={`el-res-cond ${i < shown ? 'is-shown' : ''} ${lit ? 'is-lit' : ''}`} data-testid={`elite-cond-${i}`} data-lit={lit}>
              <span className="el-res-mark">{i < shown ? (lit ? 'Đạt' : 'Trượt') : ''}</span>
              <span className="min-w-0 flex-1 leading-snug">{c.text}</span>
            </div>
          );
        })}
      </div>
      {win && (
        <div className={`el-res-foot transition-opacity duration-300 ${done ? 'opacity-100' : 'opacity-0'}`}>
          <span className="inline-flex items-center gap-1">
            <span className="text-muted">Tốt nhất</span>
            <StarRow star={info.best} max={3} size={14} />
            {info.best > info.prev && !replay && <span className="el-res-new">Kỷ lục mới</span>}
          </span>
          {hero && info.hero && (info.shards ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1" data-testid="elite-result-shard">
              <Portrait heroId={info.hero} className="w-7 rounded-md border-2" />
              <span>{hero.name}</span>
              <span className="num text-gold">+{info.shards} mảnh</span>
            </span>
          )}
        </div>
      )}
      {!win && info.hints && info.hints.length > 0 && (
        <div className="el-res-hint" data-testid="elite-result-hint">
          {info.hints.map((h, i) => <div key={i}>{h}</div>)}
        </div>
      )}
    </div>
  );
}
