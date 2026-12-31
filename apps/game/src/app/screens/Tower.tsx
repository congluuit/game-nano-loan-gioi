// Màn Tháp Thiên Thư (19.4b, việc 6 của 19.5). Mở bằng openTower(tab?).
// Từ trên xuống:
//   -: khung ScreenShell. Tiêu đề thư pháp là tên tháp, cạnh đó ô tiệm Trang Thiên Thư kèm số xu_thap; dòng tầng đã
//     qua (Tháp Phe thêm tuần mở). Đáy: Về tròn, hai tab Tháp chính, Tháp Phe; tab Tháp Phe có hàng năm phe (màu phe, mở hay
//     đóng hôm nay, data-testid tower-tab-<phe> như cũ) dưới dòng tầng.
//   - Cảnh đứng sẵn (components/TowerClimb, TowerScene): tranh tháp trong sương, đội tháp của mình bên trái, quái tầng đang xem
//     bên phải, con rối thở. Góc trái là bảng xếp hạng nhỏ (TowerMiniBoard, chạm mở Leaderboard; data-testid tower-board cũ
//     bỏ cùng nút Xếp hạng ở TopBar để tên tháp không xuống dòng ở 360 px), góc phải là rương mốc kế "Còn N tầng". Tháp đóng
//     hay chưa mở thì biển treo giữa cảnh.
//   - Dải tầng mỏng cuộn ngang: tầng vừa qua, tầng kế (nổi), vài tầng trên; tầng mốc có rương và "còn N", tầng boss viền son,
//     tầng bắt đầu khoảng luật mới có nhãn "Luật mới". Chạm tầng thì cảnh đổi quái và khung dưới hiện tầng đó.
//   - Khung tầng đang chọn: lực chiến hai bên (chưa xếp đội thì "Chưa xếp đội"), thưởng, rương mốc, luật, vi phạm, dải báo tự
//     leo, nút Đội hình, ô tích Tự leo, nút chính. Nút "Đánh tay" ở đầu khung vào trận đầy đủ (startTower) như trước.
// Nút chính: chưa xếp đội thì "Xếp đội Tháp"; đội hợp lệ thì "Leo tầng N" đánh một tầng ngay trên cảnh, bật Tự leo thì
// "Tự leo từ tầng N" leo liên tục; đang đánh thì "Dừng tự leo". Kết quả mỗi tầng là trận thật chạy không vẽ (TowerClimb).
// Dừng thì dải báo lý do và popup thưởng cộng dồn.
// Dữ liệu: towerView(state, { now: gameNow(), content }) của @nxt/core; tầng bất kỳ xem trước bằng towerFloorOf của @nxt/data.
// Thắng tầng ở trận đầy đủ: BattleScreen gửi tower_win và ghi towerFx; màn này chiếu TowerFloorFx (components/TowerFx.tsx).
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, lineupOf, towerView } from '@nxt/core';
import type { TowerTrackView } from '@nxt/core';
import { content, factionTowerData, ROLE_NAMES, towerData, towerFloorOf, towerTextOf } from '@nxt/data';
import type { TowerFloorDef } from '@nxt/data';
import { checkLineup, teamPower } from '@nxt/sim';
import type { LineupRule } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { Button, Pill, short, uiSfx, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { ItemIcon } from '../components/ItemIcon';
import { ShopTile } from '../components/ShopTile';
import { Leaderboard } from '../components/Leaderboard';
import { PowerTug } from '../components/PowerTug';
import { PowerNumber } from '../components/PowerNumber';
import { TowerFloorFx } from '../components/TowerFx';
import { TowerMiniBoard, TowerScene } from '../components/TowerClimb';
import type { ClimbSummary, SceneRun } from '../components/TowerClimb';
import type { ClashUnit } from '../../battle/clash/ClashStage';
import { useStillMotion } from '../components/InkSweep';
import './tower.css';
import { assetUrl } from '../../assets/url';

const COIN = 'xu_thap';
/** Dải tầng: số tầng đã qua và số tầng sắp tới quanh tầng kế. */
const BELOW = 1;
const ABOVE = 8;
const DAY_SHORT = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const DAY_LONG = ['', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy', 'Chủ Nhật'];
/** Khóa nhớ ô tích Tự leo trên máy (tiện ích riêng người xem, không vào save). */
const AUTO_KEY = 'nxt.towerAuto';

function readAuto(): boolean {
  try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; }
}
function writeAuto(on: boolean) {
  try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* chế độ riêng tư: bỏ qua */ }
}

/** Ngày mở kế tiếp sau hôm nay (thứ ISO) và còn mấy ngày; days rỗng thì null. */
function nextOpenDay(days: readonly number[], today: number): { day: number; wait: number } | null {
  for (let wait = 1; wait <= 7; wait++) {
    const day = ((today - 1 + wait) % 7) + 1;
    if (days.includes(day)) return { day, wait };
  }
  return null;
}

/** Câu ngắn cho một luật đội hình. */
function ruleLabel(r: LineupRule): string {
  const faction = (id: string) => content.factions[id]?.name ?? id;
  switch (r.kind) {
    case 'requireFormation': return `Bắt buộc ${content.formations.find(f => f.id === r.id)?.name ?? r.id}`;
    case 'banRole': return `Cấm tướng ${(ROLE_NAMES[r.role] ?? r.role).toLowerCase()}`;
    case 'banFaction': return `Cấm phe ${faction(r.faction)}`;
    case 'maxHeroes': return `Tối đa ${r.n} tướng`;
    case 'onlyFaction': return `Chỉ tướng phe ${faction(r.faction)}`;
  }
}

/** Khoảng luật chứa một tầng: tầng đầu, tầng cuối (theo số tầng thật), tên, luật. Tầng không thuộc khoảng nào là khoảng tự do. */
interface Band { from: number; to: number | null; name: string; rules: LineupRule[]; index: number }

/** Chỉ số khoảng của tháp chính chứa tầng floor (quay vòng trong repeat như towerRulesAt), -1 khi không có luật. */
function mainBandAt(floor: number): { index: number; offset: number } {
  const d = towerData;
  const last = Math.max(0, ...d.bands.map(b => b.to));
  const { from, to } = d.repeat;
  const f = floor > last && to >= from && from >= 1 ? from + ((floor - last - 1) % (to - from + 1)) : floor;
  const index = d.bands.findIndex(b => f >= b.from && f <= b.to);
  return { index, offset: index >= 0 ? f - d.bands[index]!.from : 0 };
}

/** Khoảng của tầng floor ở tháp t và khoảng ngay sau đó (null khi không còn). */
function bandsAround(t: TowerTrackView, floor: number): { cur: Band; next: Band | null } {
  const text = towerTextOf();
  if (t.faction) {
    const max = t.maxFloor ?? factionTowerData.floors;
    return { cur: { from: 1, to: max, name: text.factions[t.faction]?.name ?? t.faction, rules: [{ kind: 'onlyFaction', faction: t.faction }], index: 0 }, next: null };
  }
  const make = (f: number): Band => {
    const { index, offset } = mainBandAt(f);
    if (index < 0) {
      // Khoảng tự do: từ tầng ngay sau khoảng có luật trước đó tới tầng ngay trước khoảng có luật kế tiếp.
      let from = f;
      while (from > 1 && mainBandAt(from - 1).index < 0) from--;
      let to = f;
      while (to < f + 400 && mainBandAt(to + 1).index < 0) to++;
      return { from, to, name: 'Tầng tự do', rules: [], index };
    }
    const from = f - offset;
    const b = towerData.bands[index]!;
    return { from, to: from + (b.to - b.from), name: text.bands[index] || `Tầng ${b.from} đến ${b.to}`, rules: b.rules, index };
  };
  const cur = make(floor);
  return { cur, next: cur.to !== null ? make(cur.to + 1) : null };
}

/** Thưởng xem trước: icon và số. */
function RewardRow({ reward, size = 24 }: { reward: TowerFloorDef['reward']; size?: number }) {
  return (
    <div className="tw-reward">
      {reward.map(r => (
        <span key={r.item} className="tw-reward-cell">
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </div>
  );
}

/** Tab một tháp: màu phe, tên, mở hay đóng hôm nay. */
function TowerTab({ t, on, onPick }: { t: TowerTrackView; on: boolean; onPick: () => void }) {
  const color = t.faction ? `var(--color-${t.faction})` : 'var(--color-gold)';
  const status = !t.unlocked ? 'Khóa' : !t.open ? 'Đóng' : t.faction ? 'Mở' : `Tầng ${t.floor}`;
  const tone = !t.unlocked ? 'is-locked' : !t.open ? 'is-closed' : 'is-open';
  return (
    <button type="button" className={`tw-tab ${tone} ${on ? 'is-on' : ''}`} style={{ '--tc': color } as React.CSSProperties}
      onClick={onPick} aria-pressed={on} data-testid={`tower-tab-${t.id}`}>
      <FitText className="tw-tab-name">{t.faction ? content.factions[t.faction]?.name ?? t.faction : 'Tháp chính'}</FitText>
      <span className="tw-tab-sub">{status}</span>
    </button>
  );
}

export function Tower() {
  const state = useGame(selState);
  const tab = useGame(s => s.towerTab);
  const fx = useGame(s => s.towerFx);
  const { openTower, startTower, openFormation, openShop, setTowerFx, showReward } = useGame.getState();
  const still = useStillMotion();
  const c = useMemo(() => defaultContent(), []);
  const view = towerView(state, { now: gameNow(), content: c });
  const text = towerTextOf();
  const tracks = [view.main, ...view.factions];
  const t = tracks.find(x => x.id === tab) ?? view.main;
  const name = t.faction ? text.factions[t.faction]?.name ?? t.faction : text.name;
  const color = t.faction ? `var(--color-${t.faction})` : 'var(--color-gold)';
  const nextFloor = t.next?.floor ?? t.floor;
  const max = t.maxFloor;
  const every = t.faction ? factionTowerData.milestoneEvery : towerData.milestoneEvery;

  // Tầng đang xem: đổi tháp hoặc lên tầng thì về tầng kế.
  const [picked, setPicked] = useState<{ id: string; at: number; floor: number } | null>(null);
  const sel = picked && picked.id === t.id && picked.at === nextFloor ? picked.floor : nextFloor;
  // Bảng xếp hạng tháp (trọn đời, theo tháp chính).
  const [board, setBoard] = useState(false);
  // Đánh trên cảnh: ô tích Tự leo, lượt đang chạy (null là đứng nghỉ), cờ dừng nhẹ, dải báo khi dừng.
  const [auto, setAuto] = useState(readAuto);
  const [run, setRun] = useState<(SceneRun & { tower: string }) | null>(null);
  const stopRef = useRef(false);
  const [stopping, setStopping] = useState(false);
  const [note, setNote] = useState<ClimbSummary | null>(null);
  const [boardTick, setBoardTick] = useState(0);

  // Dải tầng (thấp lên cao).
  const lo = Math.max(1, nextFloor - BELOW);
  const hi = max !== null ? Math.min(max, nextFloor + ABOVE) : nextFloor + ABOVE;
  const floors = useMemo(() => {
    const list: TowerFloorDef[] = [];
    for (let f = lo; f <= hi; f++) {
      const def = towerFloorOf(t.id, f);
      if (def) list.push(def);
    }
    return list;
  }, [t.id, lo, hi]);
  const selDef = useMemo(() => floors.find(d => d.floor === sel) ?? towerFloorOf(t.id, sel), [floors, t.id, sel]);

  // Rương mốc kế tiếp (tầng mốc đầu tiên từ tầng kế trở lên).
  const nextMilestone = useMemo(() => {
    const f = Math.ceil(Math.max(1, nextFloor) / every) * every;
    return max !== null && f > max ? null : towerFloorOf(t.id, f);
  }, [t.id, nextFloor, every, max]);

  const lineup = lineupOf(state, t.lineup);
  const myUnits = useMemo(() => lineupInput(state, lineup), [lineup, state.heroes, state.equipment]);
  const myPower = useMemo(() => teamPower(myUnits, content), [myUnits]);
  // Lực địch là lực quy đổi của tầng (TowerFloorDef.power): đội có hồi máu bị hạ chỉ số nhưng khó ngang, nên không dùng teamPower thô.
  const enemyPower = selDef?.power ?? 0;
  const violations = useMemo(() => {
    if (!selDef || selDef.floor === t.next?.floor) return t.violations;
    const v = checkLineup(myUnits, selDef.rules, content);
    if (myUnits.length === 0) v.unshift('Chưa xếp tướng nào cho tháp này.');
    return v;
  }, [selDef, t.next?.floor, t.violations, myUnits]);
  const selBand = selDef ? bandsAround(t, selDef.floor).cur : null;

  // Hai đội trên cảnh: đội tháp theo thứ tự lineup (cùng thứ tự trong BattleLog), quái tầng đang xem.
  const left = useMemo<ClashUnit[]>(() => lineup.map(s => ({ heroId: s.heroId, cell: s.cell })), [lineup]);
  const right = useMemo<ClashUnit[]>(
    () => (selDef ? selDef.team.units.map(u => ({ heroId: u.heroId, cell: u.cell, boss: !!u.boss })) : []),
    [selDef]
  );

  // Đổi tháp, lên tầng: cuộn dải tầng tới tầng kế (đặt gần mép trái để thấy các tầng sắp tới).
  const strip = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const box = strip.current;
    const el = box?.querySelector<HTMLElement>(`[data-floor="${nextFloor}"]`);
    if (box && el) {
      const left = Math.max(0, el.offsetLeft - box.clientWidth * 0.22);
      box.scrollTo({ left, behavior: first.current ? 'auto' : 'smooth' });
    }
    first.current = false;
  }, [t.id, nextFloor]);

  const running = run !== null && run.tower === t.id;
  const pickFloor = (f: number) => {
    if (running) return;
    uiSfx();
    setPicked({ id: t.id, at: nextFloor, floor: f });
  };
  const formation = () => openFormation({ kind: 'tower', tower: t.id });
  const climb = () => {
    if (running) { stopRef.current = true; setStopping(true); return; }
    if (!t.next) return;
    if (!t.canFight) { formation(); return; }
    stopRef.current = false;
    setStopping(false);
    setNote(null);
    setPicked(null);
    setRun({ id: Date.now(), once: !auto, tower: t.id });
  };
  const toggleAuto = () => {
    uiSfx();
    const on = !auto;
    setAuto(on);
    writeAuto(on);
    if (!on && running && !run?.once) { stopRef.current = true; setStopping(true); }
  };
  const onRunStop = useCallback((s: ClimbSummary) => {
    setRun(null);
    setStopping(false);
    setNote(s.reason ? s : null);
    setBoardTick(n => n + 1);
    if (s.reward.length > 0) showReward(s.reward);
  }, [showReward]);
  const climbable = !!t.next && t.unlocked && t.open;
  const pickTower = (id: string) => { if (id !== t.id) { setRun(null); setNote(null); openTower(id); } };
  // Chấm đỏ tab Tháp Phe: tháp phe đang mở hôm nay, đánh được (cùng luật cờ tower ở redDots.ts, tính cho tháp phe).
  const factionDot = !t.faction && view.factions.some(f => f.canFight);
  const reopen = t.faction && t.unlocked && !t.open ? nextOpenDay(t.days, view.weekday) : null;
  const coins = state.items[COIN] ?? 0;
  const selTag = !selDef ? '' : selDef.floor <= t.floor ? 'Đã qua' : selDef.floor === t.next?.floor ? 'Tầng kế' : 'Sắp tới';
  const bossUnit = selDef?.boss ? selDef.team.units.find(u => u.boss) : undefined;
  const sceneLabel = !selDef ? '' : `Tầng ${selDef.floor}${selDef.floor <= t.floor ? ', đã qua' : ''}`;

  return (
    <ScreenShell className="tw-screen" scroll={false} testId="tower"
      title={<span className="tw-name" style={{ '--tc': color } as React.CSSProperties}>{name}</span>}
      right={<ShopTile item={COIN} coins={coins} onClick={() => openShop('trang_thien_thu')} testId="tower-shop" coinsTestId="tower-coins" className="tw-shop" />}
      tabs={[
        { id: 'main', label: 'Tháp chính', testId: `tower-tab-${view.main.id}` },
        { id: 'factions', label: 'Tháp Phe', testId: 'tower-tab-factions', dot: factionDot }
      ]}
      tab={t.faction ? 'factions' : 'main'}
      onTab={id => pickTower(id === 'main' ? view.main.id : (view.factions.find(f => f.unlocked && f.open) ?? view.factions[0])?.id ?? view.main.id)}>
      <div className="flex min-h-0 flex-1 flex-col" style={{ '--tc': color } as React.CSSProperties}>

      {/* Tầng đã qua, tuần mở của Tháp Phe; tab Tháp Phe có hàng năm phe (màu phe, mở hay đóng hôm nay) */}
      <div className="tw-head mx-3">
        <span className="tw-done shrink-0 text-[12px] font-bold">
          Đã qua <span className="num text-gold" data-testid="tower-floor">{t.floor}</span>{max ? <span className="num">/{max}</span> : ' tầng'}
        </span>
        {t.faction && (
          <div className="tw-week" data-testid="tower-week">
            {[1, 2, 3, 4, 5, 6, 7].map(d => (
              <span key={d} className={`tw-day ${t.days.includes(d) ? 'is-open' : ''} ${d === view.weekday ? 'is-today' : ''}`}>{DAY_SHORT[d]}</span>
            ))}
          </div>
        )}
      </div>
      {t.faction && (
        <div className="tw-tabs mt-1 px-3">
          {view.factions.map(x => <TowerTab key={x.id} t={x} on={x.id === t.id} onPick={() => pickTower(x.id)} />)}
        </div>
      )}

      {/* Cảnh đứng sẵn: đội mình bên trái, quái tầng đang xem bên phải; đánh và tự leo diễn ngay trên cảnh */}
      <TowerScene tower={t.id} left={left} right={right} floorLabel={sceneLabel} boss={!!bossUnit} run={running ? run : null}
        stopRef={stopRef} onStop={onRunStop} still={still} onFormation={formation}>
        <div className="tw-corner is-left">
          {!t.faction && <TowerMiniBoard floor={t.floor} onOpen={() => setBoard(true)} refresh={boardTick} />}
        </div>
        <div className="tw-corner is-right">
          {nextMilestone && (
            <div className="tw-goal" data-testid="tower-goal">
              <img src={assetUrl('/ui/chest.webp')} alt="" draggable={false} className="tw-goal-chest" />
              <span className="tw-goal-text">
                <span className="block">Rương tầng <span className="num">{nextMilestone.floor}</span></span>
                <b className="block">Còn <span className="num">{nextMilestone.floor - t.floor}</span> tầng</b>
              </span>
            </div>
          )}
        </div>
        {(reopen || !t.unlocked) && (
          <div className="tw-closed" data-testid="tower-closed">
            <span className="title-brush text-[20px]">{reopen ? 'Hôm nay đóng cửa' : 'Chưa mở'}</span>
            <span className="text-[11.5px] font-bold">
              {reopen ? `Mở lại ${DAY_LONG[reopen.day]}${reopen.wait === 1 ? ' (ngày mai)' : `, sau ${reopen.wait} ngày`}` : t.lock}
            </span>
          </div>
        )}
      </TowerScene>

      {/* Dải tầng mỏng cuộn ngang */}
      <div ref={strip} className="tw-strip no-scrollbar" data-testid="tower-strip">
        {floors.map(d => {
          const done = d.floor <= t.floor;
          const isNext = d.floor === t.next?.floor;
          const band = !t.faction && d.floor > 1 ? bandsAround(t, d.floor).cur : null;
          const newRules = !!band && band.from === d.floor && band.rules.length > 0;
          return (
            <button key={d.floor} type="button" data-floor={d.floor} data-testid={`tower-row-${d.floor}`} onClick={() => pickFloor(d.floor)} data-sfx="none"
              className={`tw-chip ${done ? 'is-done' : isNext ? 'is-next' : 'is-up'} ${d.boss ? 'is-boss' : ''} ${d.milestone ? 'is-milestone' : ''} ${d.floor === sel ? 'is-sel' : ''}`}>
              {newRules && <span className="tw-chip-rule">Luật mới</span>}
              <span className="tw-chip-n font-display num">{d.floor}</span>
              <span className="tw-chip-sub">
                {d.milestone
                  ? <><img src={assetUrl('/ui/chest.webp')} alt="" draggable={false} className={`tw-chip-chest ${done ? 'is-open' : ''}`} />{!done && <span className="num">còn {d.floor - t.floor}</span>}</>
                  : isNext ? 'Tầng kế' : d.boss ? 'Boss' : done ? 'Đã qua' : <PowerNumber value={d.power} size="sm" compact glyph="sword" target={false} className="is-foe tw-chip-power" />}
              </span>
            </button>
          );
        })}
        {(max === null || hi < max) && <span className="tw-strip-more">Còn nữa</span>}
      </div>

      {/* Khung tầng đang chọn */}
      {selDef ? (
        <div className={`tw-detail panel mx-2 ${selDef.boss ? 'is-boss' : ''}`} data-testid="tower-detail">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-[19px] leading-none">Tầng <span className="num">{selDef.floor}</span></span>
            <Pill color={selTag === 'Tầng kế' ? 'var(--color-son)' : selTag === 'Đã qua' ? 'var(--color-ngoc)' : 'var(--color-muted)'}>{selTag}</Pill>
            {bossUnit && <FitText className="text-[11.5px] font-extrabold text-son">Boss {bossUnit.name ?? content.heroes[bossUnit.heroId]?.name ?? ''}</FitText>}
            {!bossUnit && selBand && !t.faction && selBand.rules.length > 0 && <FitText className="text-[11px] font-extrabold text-ngoc">{selBand.name}</FitText>}
            {t.canFight && !running && (
              <button type="button" className="tw-manual" onClick={() => { uiSfx(); if (t.next) startTower(t.id, t.next.floor); }} data-sfx="none" data-testid="tower-manual">
                Đánh tay
              </button>
            )}
          </div>

          {myUnits.length > 0 ? (
            <PowerTug ours={myPower} theirs={enemyPower} className="mt-1" testId="tower-tug" />
          ) : (
            <div className="tw-noteam mt-1" data-testid="tower-noteam">
              <span className="tw-noteam-me">Chưa xếp đội</span>
              <PowerNumber value={enemyPower} size="md" className="is-foe" target={false} />
            </div>
          )}

          <div className="mt-1.5 flex items-stretch gap-2">
            <div className="tw-box min-w-0 flex-1">
              <span className="tw-box-tag">Thưởng tầng</span>
              <RewardRow reward={selDef.reward} size={22} />
            </div>
            {nextMilestone && !(selDef.milestone && selDef.floor === nextMilestone.floor) && (
              <div className="tw-box shrink-0" data-testid="tower-milestone">
                <span className="tw-box-tag">Rương tầng {nextMilestone.floor}, còn {nextMilestone.floor - t.floor} tầng</span>
                <RewardRow reward={nextMilestone.reward} size={20} />
              </div>
            )}
          </div>

          <div className="tw-rules mt-1.5" data-testid="tower-rules">
            {selDef.rules.length === 0
              ? <span className="text-muted">Tầng này không có luật, đội nào cũng được.</span>
              : <span><b className="text-gold">Luật:</b> {selDef.rules.map(ruleLabel).join(', ')}.</span>}
            {violations.length > 0
              ? violations.map(v => <div key={v} className="text-[11.5px] font-bold text-son" data-testid="tower-violation">{v}</div>)
              : selDef.floor > t.floor && <div className="text-[11.5px] font-bold text-win">Đội hiện tại hợp lệ.</div>}
            {t.lock && <div className="text-[12px] font-extrabold text-lose" data-testid="tower-lock">{t.lock}</div>}
          </div>

          {note && !running && (
            <div className={`tw-auto-note ${note.lost ? 'is-lost' : ''}`} data-testid="tower-auto-note">
              <span className="min-w-0 flex-1">
                <b>{note.cleared > 0 ? `Dừng, qua ${note.cleared} tầng.` : 'Dừng.'}</b> {note.reason}
              </span>
              <button type="button" className="tw-auto-note-x" onClick={() => setNote(null)}>Đóng</button>
            </div>
          )}
          <div className="mt-2 flex items-stretch gap-2">
            <Button size="sm" className="w-[92px] shrink-0" disabled={running} onClick={formation} data-testid="tower-lineup">Đội hình</Button>
            <button type="button" role="checkbox" aria-checked={auto} className={`tw-auto ${auto ? 'is-on' : ''}`} onClick={toggleAuto} data-sfx="none" data-testid="tower-auto">
              <span className="tw-auto-box" />
              <span className="tw-auto-label">Tự leo</span>
            </button>
            <Button tone={running ? 'dark' : t.canFight ? 'son' : 'ngoc'} shine={t.canFight && !running} block disabled={running ? stopping || !!run?.once : !climbable} onClick={climb} data-testid="tower-climb"
              className={t.canFight && !running && climbable && !still ? 'fx-shine' : ''}>
              {running ? (run?.once ? 'Đang khiêu chiến' : stopping ? 'Đang dừng' : 'Dừng tự leo')
                : !t.next ? 'Đã leo hết' : !t.unlocked ? 'Chưa mở' : !t.open ? 'Đóng cửa hôm nay'
                : myUnits.length === 0 ? 'Xếp đội Tháp'
                : t.canFight ? (auto ? `Tự leo từ tầng ${t.next.floor}` : `Leo tầng ${t.next.floor}`) : 'Sửa đội để leo'}
            </Button>
          </div>
        </div>
      ) : null}

      </div>
      {fx && <TowerFloorFx floor={fx.floor} milestone={fx.milestone} tower={fx.tower} onDone={() => setTowerFx(null)} />}
      {board && <Leaderboard board="tower" art={assetUrl('/ui/tower/stage.webp')} onClose={() => setBoard(false)} />}
    </ScreenShell>
  );
}
