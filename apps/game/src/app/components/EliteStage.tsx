// Thẻ một ải Tinh Anh, dùng trong screens/Elite.tsx. Thu gọn: số ải, tên boss, sao lưu, lý do khóa.
// Mở rộng: 3 điều kiện sao (eliteStarText), đội địch (chân dung, cấp, sao), lực chiến ta và địch, tướng rơi mảnh tuần này (mảnh
// đang có trên mảnh cần để lên sao, thời gian tới tuần sau), thưởng lần đầu và mỗi lần, nút Đánh và Càn quét x1, x3 (khi 3 sao).
// Trạng thái từ EliteStageView của @nxt/core (eliteView); thẻ không tự gửi lệnh, màn Tinh Anh nhận onFight, onSweep.
import type { EliteStageView } from '@nxt/core';
import { content, eliteData, eliteStarText, stageDef } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { Button, fmt, Portrait, short, FitText } from './ui';
import { TicketTag } from './TicketTag';
import { ItemIcon } from './ItemIcon';
import { StarRow } from './StarRow';
import { PowerTug } from './PowerTug';

/** Mảnh của tướng rơi tuần này: đang có, cần để lên sao (null khi đã tối đa sao), chưa sở hữu thì cần để mở. */
export interface EliteShardInfo { own: number; need: number | null; owned: boolean }

function RewardCells({ reward, size = 24 }: { reward: Reward; size?: number }) {
  return (
    <>
      {reward.map(r => (
        <span key={r.item} className="el-reward-cell">
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </>
  );
}

export function EliteStage({ stage, expanded, isNext, power, enemyPower, tickets, shard, weekLeft, onToggle, onFight, onSweep, sweepLock = '' }: {
  stage: EliteStageView;
  expanded: boolean;
  /** Ải kế nên đánh (eliteView.next). */
  isNext: boolean;
  power: number;
  enemyPower: number;
  tickets: number;
  shard: EliteShardInfo | null;
  /** Chữ thời gian tới tuần sau ("3 ngày 4 giờ"). */
  weekLeft: string;
  onToggle: () => void;
  onFight: () => void;
  onSweep: (count: number) => void;
  /** Lý do càn quét khóa theo VIP ("Mở ở VIP 2"), rỗng là mở. */
  sweepLock?: string;
}) {
  const { full } = stage;
  const def = full.def;
  const base = stageDef(full.stage);
  const bossUnit = base.team.units.find(u => u.boss);
  const bossName = bossUnit ? bossUnit.name ?? content.heroes[bossUnit.heroId]?.name ?? '' : '';
  const enemies = full.team.units.slice().sort((a, b) => Number(!!b.boss) - Number(!!a.boss));
  const hero = stage.hero ? content.heroes[stage.hero] : undefined;
  const three = stage.stars >= 3;
  const cls = `el-stage ${stage.open ? '' : 'is-locked'} ${isNext ? 'is-next' : ''} ${three ? 'is-full' : ''} ${expanded ? 'is-on' : ''}`;

  return (
    <div className={cls} data-testid={`elite-stage-${stage.id}`}>
      <button type="button" className="el-stage-head" onClick={onToggle} aria-expanded={expanded}>
        <span className={`el-stage-n title-brush ${full.chapterBoss ? 'is-boss' : ''}`}>{full.at}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <FitText className="text-[14px] font-extrabold">Ải {full.id}{bossName && <span className="text-muted">, {bossName}</span>}</FitText>
          </span>
          {stage.lock
            ? <span className="el-lock">{stage.lock}</span>
            : <span className="el-stage-sub">{isNext ? 'Ải kế' : three ? 'Đủ 3 sao, càn quét được' : stage.stars > 0 ? 'Chưa đủ 3 sao' : 'Chưa thắng'}</span>}
        </span>
        <StarRow star={stage.stars} max={3} size={18} />
      </button>

      {expanded && (
        <div className="el-stage-body">
          {/* 3 điều kiện sao */}
          <div className="el-conds" data-testid="elite-conds">
            {def.stars.map((c, i) => (
              <div key={i} className={`el-cond ${i < stage.stars ? 'is-lit' : ''}`}>
                <StarRow star={i < stage.stars ? 1 : 0} max={1} size={14} />
                <span>{eliteStarText(c)}</span>
              </div>
            ))}
          </div>

          {/* Đội địch */}
          <div className="el-enemies" data-testid="elite-enemies">
            {enemies.map(u => (
              <div key={u.cell} className={`el-enemy ${u.boss ? 'is-boss' : ''}`}>
                <Portrait heroId={u.heroId} flip>
                  <span className="el-enemy-lv num">{u.level}</span>
                </Portrait>
                <span className="el-enemy-star num"><StarRow star={1} max={1} size={10} />{u.star ?? 1}</span>
              </div>
            ))}
          </div>
          <PowerTug ours={power} theirs={enemyPower} className="mt-1.5" testId="elite-tug" />

          {/* Mảnh tướng tuần này */}
          {hero && stage.hero && (
            <div className="el-shard" data-testid="elite-shard">
              <Portrait heroId={stage.hero} className="el-shard-face" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Mảnh rơi tuần này</div>
                <FitText as="div" className="text-[14px] font-extrabold">{hero.name}</FitText>
                <div className="text-[11px] font-bold text-muted">
                  {shard && (shard.need !== null
                    ? <><span className={`num ${shard.own >= shard.need ? 'text-win' : 'text-cream'}`}>{fmt(shard.own)}</span>/{fmt(shard.need)} mảnh {shard.owned ? 'lên sao' : 'mở tướng'}</>
                    : <>Đã tối đa sao, có <span className="num text-cream">{fmt(shard.own)}</span> mảnh</>)}
                </div>
              </div>
              <div className="text-right leading-tight">
                <div className="flex items-center justify-end gap-0.5">
                  <ItemIcon item={`manh_${stage.hero}`} size={24} />
                  <span className="num text-[13px] font-extrabold text-gold">+{def.shards.qty}</span>
                </div>
                <div className="text-[10px] font-bold text-muted">
                  {def.shards.chance < 1 && <>{Math.round(def.shards.chance * 100)}% mỗi lần. </>}Đổi tướng sau {weekLeft}
                </div>
              </div>
            </div>
          )}

          {/* Thưởng */}
          <div className="el-rewards">
            {stage.stars === 0 && def.firstClear.length > 0 && (
              <div className="el-reward-row">
                <span className="el-reward-label">Lần đầu</span>
                <RewardCells reward={def.firstClear} />
              </div>
            )}
            <div className="el-reward-row">
              <span className="el-reward-label">Mỗi lần</span>
              <RewardCells reward={def.reward} />
            </div>
          </div>

          <div className="el-actions mt-2">
            <Button tone="son" shine={stage.canFight} disabled={!stage.open} onClick={onFight} data-testid={`elite-fight-${stage.id}`}>
              Đánh<TicketTag item={eliteData.ticket} />
            </Button>
            {sweepLock ? (
              <Button tone="ngoc" size="sm" disabled className="col-span-2" data-testid={`elite-sweep-lock-${stage.id}`}>Quét: {sweepLock}</Button>
            ) : (<>
              <Button tone="ngoc" size="sm" disabled={!three || tickets < 1} onClick={() => onSweep(1)} data-testid={`elite-sweep1-${stage.id}`}>Quét x1</Button>
              <Button tone="ngoc" size="sm" disabled={!three || tickets < 3} onClick={() => onSweep(3)} data-testid={`elite-sweep3-${stage.id}`}>Quét x3</Button>
            </>)}
          </div>
          {stage.open && !three && <div className="mt-1 text-center text-[11px] font-bold text-muted">Đạt 3 sao để mở càn quét</div>}
        </div>
      )}
    </div>
  );
}
