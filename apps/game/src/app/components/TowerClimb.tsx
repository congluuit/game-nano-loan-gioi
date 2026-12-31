// Cảnh Tháp đứng sẵn và tự leo (19.4b, việc 6 của 19.5), bảng xếp hạng tháp thu nhỏ.
// <TowerScene tower left right run stopRef onStop still onFormation>{lớp góc}</TowerScene> là nửa trên màn Tháp: tranh cảnh
// tháp trong sương, đội tháp của mình (left) đứng bên trái, quái tầng đang xem (right) đứng bên phải, tất cả thở đứng nghỉ trên
// battle/clash/ClashStage. Đổi tầng đang xem thì quái hiện mờ vào; thắng tầng thì quái tầng mới chạy vào từ mép phải. Đội trống
// thì bên trái có lời nhắc "Chưa xếp đội" và nút Xếp đội. children là các lớp nổi ở góc (bảng xếp hạng nhỏ, rương mốc).
// run khác null là một lượt đánh ngay trên cảnh (không đổi khung): run.once là một tầng (nút Leo), không thì tự leo. Mỗi tầng:
//   1. Kiểm như màn Tháp (towerView): hết tầng, khóa, tầng kế có luật khác tầng vừa qua (trừ tầng đầu của lượt), đội vi phạm
//      thì dừng và báo lý do.
//   2. Trận thật, không vẽ: start_battle (dispatchAsync, server cấp seed khi có backend), battleInputFor trên state sau lệnh,
//      simulateBattle cùng luật cùng số như trận thường.
//   3. Cảnh diễn khoảng 2 giây: mỗi bên một đòn với số sát thương thật của trận, bên thắng mừng. Giảm chuyển động thì con rối
//      đứng yên, chỉ có chữ kết quả.
//   4. submit_battle với inputs và tóm tắt của trận vừa chạy: reducer chạy lại trận, thắng thì tower_win kiểm và phát thưởng
//      như trận thường (server lệch thì meta.rejected, dừng). Thắng: chữ "Qua tầng N", câu thoại ở mốc thắng liền, nghỉ 1 giây
//      rồi quái tầng kế chạy vào. Thua: câu tự ái rồi dừng.
// Dừng nhẹ (nút Dừng, bỏ ô tích): stopRef.current = true, đánh xong tầng đang dở rồi dừng. run thành null hay gỡ component
// (rời màn) là dừng ngay, trận đang diễn dở không nộp. onStop nhận lý do (rỗng khi nút Leo thắng một tầng), số tầng đã qua
// trong lượt, thưởng cộng dồn.
// <TowerMiniBoard floor onOpen /> nổi ở góc cảnh: hạng 1, người ngay trên mình, mình (số tầng). Dữ liệu từ loadBoard('tower')
// (bảng trọn đời của máy chủ; bản dev ?mockboards=1 là dữ liệu giả, ghi "Dữ liệu thử"). Offline không có bảng thì chỉ còn
// dòng của mình và chữ "Cần mạng để xếp hạng". Tầng của mình lấy từ save nên chạy theo lúc đang leo.
// data-testid: tower-scene (data-ready), tower-scene-floor, tower-scene-empty, tower-scene-formation, tower-climb-stage,
// tower-climb-floor, tower-climb-result, tower-climb-bubble, tower-mini-board, tower-mini-row-<top|above|me>, tower-mini-gap.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, MutableRefObject, ReactNode } from 'react';
import { battleInputFor, battleStats, defaultContent, towerView } from '@nxt/core';
import type { BoardResponse, TowerTrackView } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { content, MAIN_TOWER } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { LineupRule } from '@nxt/sim';
import { gameNow, useGame } from '../store';
import { loadBoard, mockBoards } from '../../net/boards';
import { mountClash } from '../../battle/clash/ClashStage';
import type { ClashHandle, ClashUnit } from '../../battle/clash/ClashStage';
import { clashFromLog, lossLine, mergeReward, rulesKey, streakLine } from './climbPlan';
import type { ClimbLine } from './climbPlan';
import { FitText } from './FitText';
import { Button } from './kit';
import { assetUrl } from '../../assets/url';

export interface ClimbSummary {
  /** Câu báo lý do dừng; rỗng khi nút Leo thắng đúng một tầng (không cần dải báo). */
  reason: string;
  /** Thua thì true (màn Tháp tô son). */
  lost: boolean;
  /** Số tầng đã qua trong lượt này. */
  cleared: number;
  reward: Reward;
}

/** Một lượt đánh trên cảnh: id đổi mỗi lần bấm, once là chỉ một tầng. */
export interface SceneRun { id: number; once: boolean }

const REST_MS = 1000;
const LOSS_MS = 2000;
const STILL_MS = 900;
/** Chữ kết quả hiện chừng này rồi mờ (tw-result trong tower.css), bóng thoại hiện sau. */
const SAY_DELAY_MS = 850;

/** Khóa React cho chữ kết quả và bóng thoại (mỗi lần hiện một khóa mới để chạy lại hoạt cảnh). */
let uiSeq = 0;

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const unitsKey = (units: readonly ClashUnit[]) => units.map(u => `${u.heroId}@${u.cell}${u.boss ? 'b' : ''}`).join(',');

function trackOf(tower: string): TowerTrackView | null {
  const v = towerView(useGame.getState().state, { now: gameNow(), content: defaultContent() });
  return tower === MAIN_TOWER ? v.main : v.factions.find(t => t.id === tower) ?? null;
}

/** Trận thật của tầng floor: mở phiên rồi chạy sim không vẽ. Lỗi trả chuỗi. */
async function prepareFight(tower: string, floor: number) {
  const { dispatchAsync } = useGame.getState();
  const r = await dispatchAsync({ kind: 'start_battle', spec: { mode: 'tower', tower, floor } });
  if (!r.ok) return { error: r.error } as const;
  const session = r.state.battle.session;
  if (!session) return { error: 'Máy chủ chưa mở phiên trận' } as const;
  const c = defaultContent();
  try {
    const input = battleInputFor(r.state, session, c);
    const log = simulateBattle(input, c.sim);
    return { session, log, plan: clashFromLog(log) } as const;
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) } as const;
  }
}

/** Câu ngắn cho một luật (như ruleLabel của màn Tháp, rút gọn). */
function ruleText(r: LineupRule): string {
  const faction = (id: string) => content.factions[id]?.name ?? id;
  switch (r.kind) {
    case 'requireFormation': return `bắt buộc ${content.formations.find(f => f.id === r.id)?.name ?? r.id}`;
    case 'banRole': return 'cấm một vai tướng';
    case 'banFaction': return `cấm phe ${faction(r.faction)}`;
    case 'maxHeroes': return `tối đa ${r.n} tướng`;
    case 'onlyFaction': return `chỉ tướng phe ${faction(r.faction)}`;
  }
}

interface Bubble { line: ClimbLine; heroId: string | null; at: { x: number; y: number } | null; key: number }

/** Bóng thoại đặt ngay trên đầu người nói (không che đội; cảnh thấp thì được đè tạm lên lớp góc, bóng nằm trên lớp góc), không tràn mép; đuôi (--tail) chỉ đúng đầu. */
const BUBBLE_HALF = 108;
const BUBBLE_MIN_TOP = 64;
function bubbleStyle(at: { x: number; y: number } | null, width: number): CSSProperties | undefined {
  if (!at) return undefined;
  const x = Math.min(Math.max(at.x, BUBBLE_HALF + 6), Math.max(BUBBLE_HALF + 6, width - BUBBLE_HALF - 6));
  return { left: `${Math.round(x)}px`, top: `${Math.round(Math.max(BUBBLE_MIN_TOP, at.y))}px`, '--tail': `${Math.round(at.x - x)}px` } as CSSProperties;
}

export function TowerScene({ tower, left, right, floorLabel, boss = false, run, stopRef, onStop, still, onFormation, children }: {
  tower: string;
  /** Đội tháp đang xếp, theo thứ tự lineup (cùng thứ tự đơn vị phe ta trong BattleLog). */
  left: ClashUnit[];
  /** Quái của tầng đang xem. */
  right: ClashUnit[];
  /** Nhãn tầng đang xem lúc đứng nghỉ ("Tầng 7"). */
  floorLabel: string;
  boss?: boolean;
  run: SceneRun | null;
  stopRef: MutableRefObject<boolean>;
  onStop: (s: ClimbSummary) => void;
  still: boolean;
  onFormation: () => void;
  children?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const stageRef = useRef<ClashHandle | null>(null);
  const [ready, setReady] = useState(false);
  // Đội đang đứng trên cảnh (khóa), để đứng nghỉ chỉ dựng lại khi thật sự đổi. '' là phải dựng lại (đội vừa gục).
  const shown = useRef<[string, string]>(['', '']);
  // Sau khi thắng: quái tầng mới chạy vào thay vì hiện mờ.
  const walkNext = useRef(false);
  const [floor, setFloor] = useState<number | null>(null);
  const [result, setResult] = useState<{ win: boolean; floor: number; key: number } | null>(null);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [streak, setStreak] = useState(0);
  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;
  const teamsRef = useRef({ left, right });
  teamsRef.current = { left, right };

  // Dựng cảnh một lần (dựng lại khi đổi giảm chuyển động).
  useEffect(() => {
    let off = false;
    const el = host.current;
    if (!el) return;
    void mountClash(el, { still }).then(stage => {
      if (off) { stage.destroy(); return; }
      stageRef.current = stage;
      const { left: l, right: r } = teamsRef.current;
      stage.setTeams(l, r);
      shown.current = [unitsKey(l), unitsKey(r)];
      setReady(true);
    }, () => { if (!off) setReady(true); /* không có WebGL: cảnh trống, trận vẫn chạy, các lớp DOM vẫn dùng được */ });
    return () => {
      off = true;
      stageRef.current?.destroy();
      stageRef.current = null;
      setReady(false);
    };
  }, [still]);

  // Đứng nghỉ: đồng bộ hai đội theo props.
  const leftKey = unitsKey(left), rightKey = unitsKey(right);
  useEffect(() => {
    const stage = stageRef.current;
    if (!ready || !stage || run) return;
    if (shown.current[0] !== leftKey) { void stage.setSide(0, left, 'none'); shown.current[0] = leftKey; }
    if (shown.current[1] !== rightKey) {
      void stage.setSide(1, right, walkNext.current ? 'walk' : 'fade');
      shown.current[1] = rightKey;
    }
    walkNext.current = false;
    // left, right đi theo khóa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, leftKey, rightKey, run]);

  // Một lượt đánh.
  const runId = run?.id ?? null;
  const once = !!run?.once;
  useEffect(() => {
    if (runId === null || !ready) return;
    let off = false;
    let total: Reward = [];
    let cleared = 0;
    setStreak(0);
    setResult(null);
    const finish = (reason: string, lost = false) => {
      setFloor(null);
      if (!off) onStopRef.current({ reason, lost, cleared, reward: total });
    };
    const say = (line: ClimbLine, team: string[]) => {
      const stage = stageRef.current;
      const idx = line.speaker === 'tts' || team.length === 0 ? -1 : Math.floor(Math.random() * team.length);
      const at = idx >= 0 && stage && !still ? stage.head(0, idx) : null;
      setBubble({ line, heroId: idx >= 0 ? team[idx]! : null, at, key: ++uiSeq });
    };
    void (async () => {
      let prevRules: string | null = null;
      let streakNow = 0;
      for (;;) {
        if (off) return;
        if (stopRef.current) return finish('Sếp bấm dừng.');
        const t = trackOf(tower);
        if (!t) return finish('Không tìm thấy tháp này.');
        if (!t.next) return finish('Đã leo hết tháp này.');
        if (t.lock) return finish(t.lock);
        if (prevRules !== null && rulesKey(t.next.rules) !== prevRules && t.next.rules.length > 0) {
          return finish(`Tầng ${t.next.floor} có luật mới: ${t.next.rules.map(ruleText).join(', ')}. Sếp xem lại đội rồi leo tiếp.`);
        }
        if (!t.canFight) return finish(t.violations[0] ?? 'Đội chưa hợp lệ cho tầng kế.');
        const at = t.next.floor;
        setFloor(at);
        setResult(null);
        const fight = await prepareFight(tower, at);
        if (off) return;
        if ('error' in fight) return finish(`Tầng ${at}: ${fight.error}`);
        const { plan } = fight;
        const team = plan.left.map(u => u.heroId);
        const stage = stageRef.current;
        if (stage) {
          // Đội trên cảnh phải trùng thứ tự đơn vị trong log (chỉ số người ra đòn). Quái tầng mới chạy vào nếu chưa đứng sẵn.
          const lk = unitsKey(plan.left), rk = unitsKey(plan.right);
          if (shown.current[0] !== lk) { await stage.setSide(0, plan.left, 'none'); shown.current[0] = lk; }
          if (shown.current[1] !== rk) { await stage.setSide(1, plan.right, prevRules === null ? 'fade' : 'walk'); shown.current[1] = rk; }
          if (off) return;
          if (!still) await stage.play(plan.script);
        }
        if (still || !stage) await sleep(STILL_MS);
        if (off) return;
        const { log, session } = fight;
        const sub = await useGame.getState().dispatchAsync({
          kind: 'submit_battle', battleId: session.id, inputs: log.inputs ?? [],
          summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) }
        });
        if (off) return;
        if (!sub.ok) return finish(`Tầng ${at}: ${sub.error}`);
        if (sub.result.meta?.['rejected']) return finish(`Tầng ${at}: kết quả trận không khớp máy chủ, không nhận thưởng.`);
        const win = sub.result.meta?.['win'] === true;
        setResult({ win, floor: at, key: ++uiSeq });
        // Bên thua đã gục trên cảnh: lần đứng nghỉ tới dựng lại (đội mình) hay cho quái mới chạy vào (thắng).
        if (!win) shown.current[0] = '';
        else { shown.current[1] = ''; walkNext.current = true; }
        if (!win) {
          setStreak(0);
          // Chữ kết quả mờ đi rồi mới nói (hai thứ cùng nằm giữa cảnh).
          await sleep(SAY_DELAY_MS);
          if (off) return;
          say(lossLine(at + Date.now()), team);
          await sleep(LOSS_MS);
          return finish(`Thua tầng ${at}. Nâng đội rồi leo tiếp nhé.`, true);
        }
        cleared++;
        streakNow++;
        setStreak(streakNow);
        total = mergeReward(total, sub.result.reward);
        prevRules = rulesKey(t.next.rules);
        if (once) {
          await sleep(SAY_DELAY_MS);
          return finish('');
        }
        const line = streakLine(streakNow, at);
        if (line) {
          await sleep(SAY_DELAY_MS);
          if (off) return;
          say(line, team);
          await sleep(REST_MS + 1100);
        } else {
          await sleep(REST_MS);
        }
        // Quái tầng kế chạy vào ở vòng sau (shown.current[1] đã xóa).
      }
    })();
    return () => { off = true; };
    // Lượt đánh theo runId; tower, once, still đọc lúc bắt đầu lượt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, ready]);

  // Bóng thoại tự tắt.
  useEffect(() => {
    if (!bubble) return;
    const id = setTimeout(() => setBubble(null), 2200);
    return () => clearTimeout(id);
  }, [bubble]);

  const running = run !== null;
  return (
    <div className={`tw-scene ${still ? 'is-still' : ''} ${running ? 'is-running' : ''}`} data-testid="tower-scene" data-ready={ready ? '1' : '0'}>
      <div ref={host} className="tw-scene-canvas" />
      {/* Hai lớp mây trôi trên trời tranh (DOM đè canvas, dưới HUD và góc); tắt khi giảm chuyển động. */}
      {!still && <div className="tw-clouds" aria-hidden><span className="tw-cloud is-far" /><span className="tw-cloud is-near" /></div>}
      {running ? (
        <div className="tw-scene-hud" data-testid="tower-climb-stage">
          <span className="tw-climb-tag">{once ? 'Đang khiêu chiến' : 'Đang tự leo'}</span>
          {floor !== null && <span className="tw-climb-floor font-display" data-testid="tower-climb-floor">Tầng <span className="num">{floor}</span></span>}
          {streak >= 2 && <span className="tw-climb-streak">Thắng liền <span className="num">{streak}</span></span>}
        </div>
      ) : (
        <div className="tw-scene-hud is-idle">
          <span className="tw-climb-floor font-display" data-testid="tower-scene-floor">{floorLabel}</span>
          {boss && <span className="tw-scene-boss">Boss</span>}
        </div>
      )}
      {!running && left.length === 0 && (
        <div className="tw-scene-empty" data-testid="tower-scene-empty">
          <span className="tw-scene-empty-text">Chưa xếp đội</span>
          <Button tone="ngoc" size="sm" onClick={onFormation} data-testid="tower-scene-formation">Xếp đội</Button>
        </div>
      )}
      {children}
      {result && (
        <div key={result.key} className={`tw-climb-result title-brush ${result.win ? 'is-win' : 'is-lose'}`} data-testid="tower-climb-result">
          {result.win ? `Qua tầng ${result.floor}` : `Thua tầng ${result.floor}`}
        </div>
      )}
      {bubble && (
        <div key={bubble.key} className={`tw-bubble ${bubble.at ? '' : 'is-top'}`} data-testid="tower-climb-bubble"
          style={bubbleStyle(bubble.at, host.current?.clientWidth ?? 390)}>
          {bubble.heroId
            ? <img src={assetUrl(`/ui/avatars/${bubble.heroId}.webp`)} alt="" draggable={false} className="tw-bubble-face" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
            : <img src={assetUrl('/ui/avatars/tts.webp')} alt="" draggable={false} className="tw-bubble-face" />}
          <span className="tw-bubble-text">
            <span className="tw-bubble-who">{bubble.heroId ? content.heroes[bubble.heroId]?.name ?? '' : 'Thực Tập Sinh'}</span>
            {bubble.line.text}
          </span>
        </div>
      )}
    </div>
  );
}

// Bảng xếp hạng thu nhỏ

interface MiniRow { key: 'top' | 'above' | 'me'; rank: number | null; name: string; floor: number }

/** Ba dòng của bảng nhỏ từ bảng tháp và tầng của mình lúc này; gap là số tầng cần để vượt người ngay trên. */
export function miniRows(res: BoardResponse | null, myFloor: number): { rows: MiniRow[]; gap: number | null; above: string | null } {
  const meId = res?.me?.playerId;
  const others = res ? [...res.top, ...(res.around ?? [])].filter(e => e.playerId !== meId) : [];
  const seen = new Set<string>();
  const list = others.filter(e => (seen.has(e.playerId) ? false : (seen.add(e.playerId), true))).sort((a, b) => b.score - a.score);
  const above = [...list].reverse().find(e => e.score > myFloor) ?? null;
  const top = list[0] && list[0].score > myFloor ? list[0] : null;
  const myRank = !res ? null : above ? above.rank + 1 : myFloor > 0 ? 1 : null;
  const rows: MiniRow[] = [];
  if (top) rows.push({ key: 'top', rank: top.rank, name: top.name, floor: top.score });
  if (above && above.playerId !== top?.playerId) rows.push({ key: 'above', rank: above.rank, name: above.name, floor: above.score });
  rows.push({ key: 'me', rank: myRank, name: res?.me?.name ?? 'Bạn', floor: myFloor });
  return { rows, gap: above ? above.score + 1 - myFloor : null, above: above?.name ?? null };
}

export function TowerMiniBoard({ floor, onOpen, refresh = 0 }: { floor: number; onOpen: () => void; refresh?: number }) {
  const [res, setRes] = useState<BoardResponse | null | undefined>(undefined);
  useEffect(() => {
    let dead = false;
    void loadBoard('tower').then(r => { if (!dead) setRes(r); });
    return () => { dead = true; };
  }, [refresh]);
  const { rows, gap, above } = miniRows(res ?? null, floor);
  const mock = mockBoards();
  return (
    <button type="button" className="tw-mini" onClick={onOpen} data-testid="tower-mini-board">
      <span className="tw-mini-title">Xếp hạng tháp{mock && <span className="tw-mini-mock">Dữ liệu thử</span>}</span>
      {rows.map(r => (
        <span key={r.key} className={`tw-mini-row is-${r.key}`} data-testid={`tower-mini-row-${r.key}`}>
          <span className="tw-mini-rank num">{r.rank ?? ''}</span>
          <FitText className="tw-mini-name">{r.key === 'me' ? 'Bạn' : r.name}</FitText>
          <span className="tw-mini-floor num">{r.floor}</span>
        </span>
      ))}
      {res === null && <span className="tw-mini-note">Cần mạng để xếp hạng</span>}
      {res && gap !== null && above && <FitText className="tw-mini-gap" data-testid="tower-mini-gap">Còn {gap} tầng vượt {above}</FitText>}
    </button>
  );
}
