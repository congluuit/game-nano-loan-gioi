// Tab Nuôi của màn Linh Thú: chỉ số (cấp trên trần, Công, lực chiến), hàng nút Lên 1, Lên 10, Tối đa kèm
// giá Linh Thực và vàng, thanh mảnh và nút Lên sao, nút Mang theo; chiêu (tên, câu phụ, câu hiệu ứng dựng từ dữ liệu, nhịp tung);
// bảng nâng theo sao (nâng chiêu và hào quang, đã có sáng, kế tiếp có nhãn). Linh Thú chưa có thì hiện xem trước ở 1 sao, thanh
// mảnh tới mốc mở, nút Mở và Đi ấp trứng. Mọi số từ components/pet/model.ts (data pets.ts), lệnh do màn gửi.
import type { PlayerState } from '@nxt/core';
import { factions } from '@nxt/data';
import { fmt, GoldButton, JadeButton, StoneButton } from '../ui';
import { Coin } from '../kit';
import { ItemIcon } from '../ItemIcon';
import { StarRow } from '../StarRow';
import { effectsText } from '../skillText';
import type { PetCardView } from './model';
import { levelPlan, levelsToCap, MAX_STAR, milestones } from './model';
import { pt } from './text';
import { itemName } from '../HeroCost';

export interface FeedActions {
  onLevel: (levels: number) => void;
  onStar: () => void;
  onEquip: () => void;
  onUnlock: () => void;
  onHatch: () => void;
  busy?: boolean;
}

/** Hai số Công, lực chiến làm tròn kiểu Việt. */
const n = (v: number) => fmt(Math.round(v));

function Cost({ food, gold, foodItem, short }: { food: number; gold: number; foodItem: string; short?: { food: boolean; gold: boolean } }) {
  return (
    <span className="pet-cost">
      <span className={short?.food ? 'is-short' : ''}><ItemIcon item={foodItem} size={16} detail={false} />{fmt(food)}</span>
      <span className={short?.gold ? 'is-short' : ''}><Coin className="w-4" />{gold >= 1e5 ? `${Math.round(gold / 1000)}K` : fmt(gold)}</span>
    </span>
  );
}

function LevelButton({ label, plan, onClick, disabled, testId }: {
  label: string; plan: ReturnType<typeof levelPlan>; onClick: () => void; disabled?: boolean; testId: string;
}) {
  const shown = plan.levels > 0 ? { food: plan.food, gold: plan.gold } : plan.next ?? { food: 0, gold: 0 };
  const short = plan.levels > 0 ? undefined : { food: plan.block === 'food', gold: plan.block === 'gold' };
  return (
    <div className="pet-lv-cell">
      <JadeButton size="sm" sfx="none" className={`w-full ${plan.levels > 0 ? '' : 'is-dim'}`} disabled={disabled} onClick={onClick} data-testid={testId}>{label}</JadeButton>
      {!disabled && <Cost food={shown.food} gold={shown.gold} foodItem={plan.foodItem} short={short} />}
    </div>
  );
}

export function PetFeed({ v, state, act }: { v: PetCardView; state: PlayerState; act: FeedActions }) {
  const atCap = v.owned && v.level >= v.cap;
  const p1 = levelPlan(state, v, 1);
  const p10 = levelPlan(state, v, 10);
  const pMax = levelPlan(state, v, levelsToCap(v));
  const lines = effectsText(v.skill.effects);
  const ms = milestones(v);
  const nextStar = ms.find(m => !m.reached)?.star;
  const fc = `var(--color-${v.def.faction})`;
  const starPct = v.need > 0 ? Math.min(1, v.shards / v.need) : 1;
  const maxStar = v.owned && v.star >= MAX_STAR;

  return (
    <div className="pet-feed" data-testid="pet-feed">
      {/* Chỉ số */}
      <div className="pet-stats panel">
        <div className="pet-stat">
          <span className="pet-stat-k">{pt('detail.level')}</span>
          <span className="pet-stat-v num" data-testid="pet-level">{v.owned ? v.level : 1}<small>/{v.cap}</small></span>
        </div>
        <div className="pet-stat">
          <span className="pet-stat-k">{pt('detail.atk')}</span>
          <span className="pet-stat-v num">{n(v.atk)}</span>
        </div>
        <div className="pet-stat">
          <span className="pet-stat-k">{pt('detail.power')}</span>
          <span className="pet-stat-v num text-gold">{n(v.power)}</span>
        </div>
        <div className="pet-stat-meta">
          <span className="pet-fac" style={{ ['--pc' as string]: fc }}>{factions[v.def.faction]?.name ?? v.def.faction}</span>
          <span className="text-muted">{pt('detail.cap', { cap: v.cap, star: v.star })}</span>
        </div>
      </div>

      {v.owned ? (
        <>
          {/* Lên cấp */}
          {atCap ? (
            <p className="pet-note" data-testid="pet-capped">{maxStar ? pt('feed.maxed') : pt('feed.capped')}</p>
          ) : (
            <div className="pet-lv-row">
              <LevelButton label={pt('feed.up1')} plan={p1} onClick={() => act.onLevel(1)} disabled={act.busy} testId="pet-up-1" />
              <LevelButton label={pt('feed.up10')} plan={p10} onClick={() => act.onLevel(10)} disabled={act.busy} testId="pet-up-10" />
              <LevelButton label={pMax.levels > 1 ? pt('feed.upMaxN', { n: pMax.levels }) : pt('feed.upMax')} plan={pMax}
                onClick={() => act.onLevel(Math.max(1, pMax.levels))} disabled={act.busy} testId="pet-up-max" />
            </div>
          )}

          {/* Lên sao và mang */}
          <div className="pet-star-row">
            <div className="pet-star-box">
              <ItemIcon item={v.shardItem} size={34} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-muted">{pt('feed.shards')}</span>
                  <span className={`num ${v.canStar ? 'text-ngoc' : ''}`} data-testid="pet-shards">{maxStar ? fmt(v.shards) : `${fmt(v.shards)}/${fmt(v.need)}`}</span>
                </div>
                <span className="pet-bar"><span style={{ transform: `scaleX(${starPct})` }} className={v.canStar ? 'is-full' : ''} /></span>
              </div>
            </div>
            <JadeButton size="sm" sfx="none" className="pet-star-btn" disabled={act.busy || maxStar} dot={v.canStar} onClick={act.onStar} data-testid="pet-star-up">
              {maxStar ? pt('feed.starMax') : pt('feed.star')}
            </JadeButton>
          </div>
          {v.active
            ? <StoneButton size="sm" className="pet-equip is-on" disabled data-testid="pet-equipped">{pt('feed.equipped')}</StoneButton>
            : <JadeButton className="pet-equip" disabled={act.busy} onClick={act.onEquip} data-testid="pet-equip">{pt('feed.equip')}</JadeButton>}
        </>
      ) : (
        <div className="pet-unlock panel">
          <div className="pet-star-box">
            <ItemIcon item={v.shardItem} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="text-muted">{itemName(v.shardItem)}</span>
                <span className={`num ${v.canUnlock ? 'text-ngoc' : ''}`} data-testid="pet-shards">{fmt(v.shards)}/{fmt(v.need)}</span>
              </div>
              <span className="pet-bar"><span style={{ transform: `scaleX(${Math.min(1, v.shards / Math.max(1, v.need))})` }} className={v.canUnlock ? 'is-full' : ''} /></span>
            </div>
          </div>
          {!v.canUnlock && <p className="pet-note">{pt('feed.unlockLack', { need: v.need })}</p>}
          <div className="flex gap-2">
            <StoneButton size="sm" className="flex-1" onClick={act.onHatch} data-testid="pet-go-hatch">{pt('feed.goHatch')}</StoneButton>
            <GoldButton size="sm" sfx="none" className="flex-1" disabled={act.busy || !v.canUnlock} dot={v.canUnlock} onClick={act.onUnlock} data-testid="pet-unlock">{pt('feed.unlock')}</GoldButton>
          </div>
        </div>
      )}

      {/* Chiêu */}
      <section className="pet-skill paper" data-testid="pet-skill">
        <div className="pet-skill-head">
          <span className="pet-skill-dot" style={{ background: v.skill.color ?? v.def.tint }} />
          <div className="min-w-0">
            <div className="title-brush-ink text-[18px] leading-tight">{v.skill.name}</div>
            {v.skill.sub && <div className="pet-skill-sub">{v.skill.sub}</div>}
          </div>
        </div>
        <ul className="pet-skill-lines">
          {lines.map((l, i) => <li key={i}>{l.replace(/\[([^\]]+)\]/g, '$1')}</li>)}
        </ul>
        <p className="pet-skill-rhythm">{pt('detail.rhythm', { first: v.skill.first, cooldown: v.skill.cooldown })}</p>
      </section>

      {/* Nâng theo sao */}
      <section className="pet-ms paper" data-testid="pet-milestones">
        <div className="title-brush-ink mb-1 text-[16px]">{pt('detail.milestones')}</div>
        {ms.map((m, i) => (
          <div key={i} className={`pet-ms-row ${m.reached ? 'is-on' : ''} ${m.star === nextStar ? 'is-next' : ''}`}>
            <span className="pet-ms-star"><StarRow star={m.star} max={m.star} size={9} /></span>
            <div className="min-w-0 flex-1">
              <div className="pet-ms-kind">
                {m.kind === 'aura' ? pt('detail.aura') : pt('detail.upgrade')}
                {m.reached && <span className="pet-ms-tag">{pt('detail.now')}</span>}
                {!m.reached && m.star === nextStar && <span className="pet-ms-tag is-next">{pt('detail.next')}</span>}
              </div>
              <div className="pet-ms-desc">{m.desc}</div>
            </div>
          </div>
        ))}
        <p className="pet-ms-hint">{pt('detail.auraHint')}</p>
      </section>

      <p className="pet-quote">{v.def.quote}</p>
    </div>
  );
}
