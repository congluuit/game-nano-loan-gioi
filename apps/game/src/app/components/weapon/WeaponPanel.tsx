// Binh Khí Bản Mệnh trong tab Bản Mệnh của màn Tướng chi tiết: icon loại vũ khí tô màu phe, tên và câu hài, cấp và
// thanh tới mốc kế, chỉ số đang cộng, ba mốc +10, +20, +30 (đạt thì sáng, chưa thì mờ, mô tả hiệu ứng), nút Rèn Binh Khí (mở),
// Rèn 1 cấp và Rèn tối đa kèm giá, biển khóa (bậc không có Binh Khí, chưa mở tính năng ở ải, chưa đủ sao), hiệu ứng và tiếng khi
// lên cấp, màn lễ khi mở và khi vượt mốc (Ceremony, số từ cấp cũ tới cấp mới, mô tả mốc). Lệnh weapon_unlock { heroId }, weapon_upgrade { heroId, levels }; số ở weaponView của @nxt/core.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { STAT_NAMES } from '@nxt/data';
import { Button } from '../ui';
import { EnhanceFx } from '../EnhanceFx';
import { Ceremony, CeremonyBigNum, CeremonyItem, CeremonyLabel } from '../Ceremony';
import { Cost, haveOf, missingOf, MissingLine, StockLine } from '../HeroCost';
import { weaponSfx } from '../../../audio/weapon';
import { weaponModel } from './model';
import type { WeaponMilestone, WeaponModel } from './model';
import { bonusLine, glowText, passiveLines, pct, weaponFlavor, weaponMilestoneDesc, weaponName, weaponTypeName, weaponUi } from './text';
import { WeaponIcon } from './WeaponIcon';

type Run = (cmd: Command, opts?: { quiet?: boolean }) => ApplyResult;

/** Câu của mốc: chữ ịch bản nếu có, không thì dựng từ hiệu ứng; mốc +20, +30 luôn kèm dòng vệt vũ khí đổi màu. */
function milestoneLines(w: WeaponModel, m: WeaponMilestone, index: number): string[] {
  const own = weaponMilestoneDesc(w.heroId, w.role, m.at);
  const lines = own ? [own.endsWith('.') ? own : `${own}.`] : [...m.bonus.map(b => `Cộng thêm ${bonusLine(b)}.`), ...m.passives.flatMap(passiveLines)];
  if (index === 1) lines.push('Vệt vũ khí trong trận đổi màu.');
  if (index === 2) lines.push('Vệt vũ khí đậm màu, dài hơn.');
  return lines;
}

// Màn lễ vượt mốc đang mở thì màn Tướng chi tiết giữ bậc sáng cũ của con rối, đóng màn lễ mới lóe và đổi bậc (để lóe
// không bị màn lễ che). Cờ chung cấp module vì WeaponPanel nằm sâu trong BanMenhPanel.
let riteOpen = false;
const riteSubs = new Set<() => void>();
function setRiteOpen(v: boolean) {
  if (riteOpen === v) return;
  riteOpen = v;
  riteSubs.forEach(f => f());
}
/** Màn lễ vượt mốc Binh Khí đang mở (đọc được ngay trong lúc render). */
export function useWeaponRiteOpen(): boolean {
  return useSyncExternalStore(cb => { riteSubs.add(cb); return () => { riteSubs.delete(cb); }; }, () => riteOpen);
}

function Milestones({ w, flash }: { w: WeaponModel; flash: number | null }) {
  return (
    <div className="space-y-1" data-testid="wp-milestones">
      {w.milestones.map((m, i) => {
        const next = !m.reached && m.at === w.nextMilestone;
        return (
          <div key={m.at} className={`wp-ms ${m.reached ? 'is-on' : next ? 'is-next' : 'is-later'} ${flash === m.at ? 'is-pop' : ''}`}
            data-testid={`wp-ms-${m.at}`} data-reached={m.reached}>
            <span className="wp-ms-at num">+{m.at}</span>
            <div className="min-w-0 flex-1">
              <div className="wp-ms-tag">{m.reached ? weaponUi('reached', 'Đã đạt') : next ? 'Mốc kế' : weaponUi('notReached', 'Chưa đạt')}</div>
              {milestoneLines(w, m, i).map((l, k) => <div key={k} className="text-[12px] font-semibold leading-snug">{l}</div>)}
              {glowText.weapon(i) && <div className="wp-ms-glow" data-testid={`wp-ms-glow-${m.at}`}>{glowText.weapon(i)}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatBlock({ w }: { w: WeaponModel }) {
  const rows = w.nextBonus ?? w.bonus;
  return (
    <div className="paper-well space-y-0.5 px-2.5 py-1.5" data-testid="wp-stats">
      <div className="text-[10px] font-extrabold uppercase tracking-widest text-inkmuted">Đang cộng</div>
      {rows.length === 0 && <div className="text-[12px] font-bold text-inkmuted">{w.unlocked ? 'Chưa cộng chỉ số nào.' : 'Rèn Binh Khí để cộng chỉ số theo vai.'}</div>}
      {rows.map(s => {
        const cur = w.bonus.find(b => b.stat === s.stat)?.value ?? 0;
        const nx = w.nextBonus?.find(b => b.stat === s.stat)?.value;
        return (
          <div key={s.stat} className="flex items-baseline gap-2 text-[13px] font-bold">
            <span className="flex-1">{STAT_NAMES[s.stat] ?? s.stat}</span>
            <span className={`num text-[15px] font-extrabold ${cur > 0 ? 'text-gold-deep' : 'text-inkmuted'}`}>+{pct(cur)}</span>
            {nx !== undefined && <span className="num w-[78px] text-right text-[11px] text-ngoc-deep">cấp kế +{pct(nx)}</span>}
          </div>
        );
      })}
      {w.passives.length > 0 && (
        <div className="border-t border-inkmuted/30 pt-1 text-[11px] font-bold text-inkmuted">Kèm nội tại của các mốc đã đạt bên dưới.</div>
      )}
    </div>
  );
}

/** Thanh từ mốc trước tới mốc kế. */
function LevelBar({ w }: { w: WeaponModel }) {
  const to = w.nextMilestone ?? w.max;
  const from = [0, ...w.milestones.map(m => m.at)].filter(m => m < to && m <= w.level).pop() ?? 0;
  const done = w.nextMilestone === null;
  const f = done ? 1 : Math.max(0, Math.min(1, (w.level - from) / Math.max(1, to - from)));
  return (
    <div className="wp-bar-wrap" data-testid="wp-bar">
      <div className="wp-bar"><span style={{ width: `${f * 100}%` }} /></div>
      <span className="wp-bar-t num">{done ? 'Đã qua mọi mốc' : `+${w.level} tới mốc +${to}`}</span>
    </div>
  );
}

export function WeaponPanel({ heroId, state, run }: { heroId: string; state: PlayerState; run: Run }) {
  const w = useMemo(() => weaponModel(state, heroId), [state, heroId]);
  const [fx, setFx] = useState<{ key: number; lv: number } | null>(null);
  /** Màn lễ: mở Binh Khí (from null) hay vượt mốc at khi rèn từ from lên to. */
  const [cer, setCer] = useState<{ from: number | null; to: number; at: number | null } | null>(null);
  const [pop, setPop] = useState<number | null>(null);
  /** Nhịp ngắn sau màn lễ vượt mốc: dòng vũ khí sáng hiện rồi mờ dưới icon (key đổi để chạy lại hoạt ảnh). */
  const [beat, setBeat] = useState<{ key: number; text: string } | null>(null);
  const name = weaponName(heroId);
  const flavor = weaponFlavor(heroId);
  useEffect(() => () => setRiteOpen(false), []);

  const unlock = () => {
    const r = run({ kind: 'weapon_unlock', heroId });
    if (r.ok) { setFx(f => ({ key: (f?.key ?? 0) + 1, lv: 0 })); setCer({ from: null, to: 0, at: null }); weaponSfx.unlock(); }
  };
  const forge = (levels: number) => {
    const from = w.level;
    // Sẽ vượt mốc thì báo màn cha giữ bậc sáng cũ trước khi state đổi (đóng màn lễ mới lóe).
    if (w.milestones.some(m => m.at > from && m.at <= from + levels)) setRiteOpen(true);
    const r = run({ kind: 'weapon_upgrade', heroId, levels });
    if (!r.ok) { setRiteOpen(false); return; }
    const lv = r.state.heroes[heroId]?.weapon ?? from;
    // meta.milestone: mốc cao nhất vừa qua, 0 là không qua mốc (reducers/weapon.ts).
    const ms = Number(r.result.meta?.['milestone'] ?? 0);
    const at = ms > 0 ? ms : w.milestones.map(m => m.at).filter(m => m > from && m <= lv).pop() ?? 0;
    setFx(f => ({ key: (f?.key ?? 0) + 1, lv }));
    if (at) { setPop(at); setCer({ from, to: lv, at }); } else setRiteOpen(false);
    if (lv - from > 1) weaponSfx.forgeMany(from, lv); else weaponSfx.forge(lv);
  };
  const cerDone = () => {
    const at = cer?.at;
    setCer(null);
    setPop(null);
    setRiteOpen(false);
    const i = at ? w.milestones.findIndex(m => m.at === at) : -1;
    if (i >= 0 && glowText.weapon(i)) setBeat(b => ({ key: (b?.key ?? 0) + 1, text: glowText.weapon(i) }));
  };

  const missing = w.lock !== '' ? [] : !w.unlocked ? missingOf(state, w.unlockCost) : w.nextCost && w.maxLevels === 0 ? missingOf(state, w.nextCost) : [];
  const priceOf = (cost: { item: string; qty: number }[], size: number) =>
    cost.map(c => <Cost key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={size} dark />);

  return (
    <div className="space-y-2" data-testid="wp-weapon">
      {w.lockText && (
        <div className="hx-lock" data-testid="wp-lock" data-lock={w.lock}>
          <span className="hx-lock-tag">Khóa</span>
          <span className="min-w-0 flex-1">{w.lockText}</span>
        </div>
      )}

      <div className="flex gap-3">
        <div className="relative shrink-0">
          <WeaponIcon type={w.type} faction={w.faction} rarity={w.rarity} size={76} level={w.level} locked={!w.unlocked} />
          {fx && (
            <EnhanceFx key={fx.key} plus={fx.lv} onDone={() => setFx(f => (f?.key === fx.key ? null : f))} />
          )}
          {beat && (
            <span key={beat.key} className="wp-glow-beat" data-testid="wp-glow-beat"
              onAnimationEnd={() => setBeat(b => (b?.key === beat.key ? null : b))}>{beat.text}</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="title-brush-ink text-[20px] leading-tight" data-testid="wp-name">{name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            <span className="chip chip-paper !px-2 text-[11px]">{weaponTypeName(w.type)}</span>
            <span key={w.level} className={`wp-lv num ${fx ? 'animate-pop-in' : ''} ${w.level >= 20 ? 'is-glow' : ''}`} data-testid="wp-lv">
              {w.unlocked ? <>+{w.level}<span className="text-[11px] text-inkmuted">/{w.max}</span></> : 'Chưa rèn'}
            </span>
          </div>
          {flavor && <div className="mt-0.5 text-[12px] italic leading-snug text-inkmuted">"{flavor}"</div>}
        </div>
      </div>

      {w.lock !== 'rarity' && (
        <>
          <LevelBar w={w} />
          <StatBlock w={w} />
          <Milestones w={w} flash={pop} />
        </>
      )}

      {/* Mở khi đủ sao; Rèn 1 cấp và Rèn tối đa khi đã mở. Lỗi lệnh hiện Toast của màn. */}
      {w.lock === '' && !w.unlocked && (
        <Button tone="ngoc" block disabled={!w.canUnlock} sfx="none" onClick={unlock} className="gb-wide gb-row-spread" data-testid="wp-unlock">
          <span>{weaponUi('unlock', 'Rèn Binh Khí')}</span>
          <span className="ml-auto flex gap-1">{priceOf(w.unlockCost, 20)}</span>
        </Button>
      )}
      {w.lock === '' && w.unlocked && w.nextCost && (
        <div className="flex gap-2" data-testid="wp-forge-row">
          <Button tone="ngoc" className="wp-forge flex-[1.2]" sfx="none" disabled={w.maxLevels < 1} onClick={() => forge(1)} data-testid="wp-forge-1">
            <span className="wp-forge-t">Rèn +{w.level + 1}</span>
            <span className="wp-forge-c">{priceOf(w.nextCost, 16)}</span>
          </Button>
          <Button tone="dark" className="wp-forge flex-1 gb-plain" sfx="none" disabled={w.maxLevels < 2} onClick={() => forge(w.maxLevels)} data-testid="wp-forge-max">
            <span className="wp-forge-t">{weaponUi('upgradeMax', 'Rèn tối đa')}</span>
            <span className="wp-forge-s num">{w.maxLevels >= 2 ? `${w.maxLevels} cấp, tới +${w.level + w.maxLevels}` : 'chưa đủ 2 cấp'}</span>
          </Button>
        </div>
      )}
      {w.lock === '' && w.unlocked && w.maxLevels >= 2 && (
        <div className="flex flex-wrap items-center justify-end gap-1 text-[11px] font-bold text-inkmuted" data-testid="wp-forge-max-cost">
          <span>Rèn tối đa tốn</span>
          {priceOf(w.maxCost, 16)}
        </div>
      )}
      {w.unlocked && !w.nextCost && (
        <div className="paper-well px-3 py-1.5 text-center text-[13px] font-extrabold text-gold-deep" data-testid="wp-max">
          {weaponUi('max', `Đã rèn tới +${w.max}`)}.
        </div>
      )}
      <MissingLine missing={missing} />
      {cer && (
        <Ceremony title={cer.at === null ? 'Binh Khí Thức Tỉnh' : `Mốc +${cer.at}`} kicker={name} mount="screen" autoClose={3200}
          accent={cer.at === 30 ? 'var(--color-son)' : cer.at === 20 ? 'var(--color-gold)' : 'var(--color-ngoc)'}
          onDone={cerDone} testId="wp-ceremony" data={{ at: String(cer.at ?? 0) }}
          content={
            <>
              <CeremonyItem i={0}>
                <CeremonyLabel>{weaponTypeName(w.type)}</CeremonyLabel>
                <div className="wp-cer-icon"><WeaponIcon type={w.type} faction={w.faction} rarity={w.rarity} size={84} level={cer.to} /></div>
                <CeremonyBigNum from={cer.from === null ? undefined : `+${cer.from}`} to={`+${cer.to}`} />
              </CeremonyItem>
              {cer.at !== null && (
                <CeremonyItem i={1}>
                  <CeremonyLabel>Mở khóa</CeremonyLabel>
                  <div className="wp-cer-lines">
                    {milestoneLines(w, w.milestones.find(m => m.at === cer.at) ?? w.milestones[0]!, w.milestones.findIndex(m => m.at === cer.at)).map((l, i) => <div key={i}>{l}</div>)}
                    {glowText.weapon(w.milestones.findIndex(m => m.at === cer.at)) && (
                      <div className="wp-cer-glow" data-testid="wp-cer-glow">{glowText.weapon(w.milestones.findIndex(m => m.at === cer.at))}</div>
                    )}
                  </div>
                </CeremonyItem>
              )}
            </>
          } />
      )}
      {w.lock !== 'rarity' && w.lock !== 'feature' && <StockLine item={w.material} have={haveOf(state, w.material)} testId="wp-go" />}
    </div>
  );
}
