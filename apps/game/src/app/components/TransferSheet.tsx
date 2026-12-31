// Bảng Truyền Công: chọn tướng nhận, xem trước cấp và đồ hai bên, phần hoàn khi vượt trần sao,
// ô "Thay vào đội", nút xác nhận chạy lệnh hero_transfer. Màn Tướng chi tiết và Đội hình cùng dùng.
// Tấm trượt từ đáy cùng kiểu tấm lọc ở màn Tướng (nền mực mờ, panel bo góc trên). Mọi số lấy từ transferPreview của @nxt/core.
import { useMemo, useState } from 'react';
import { defaultContent, transferPreview } from '@nxt/core';
import type { ApplyResult, Command, PlayerState, TransferSide } from '@nxt/core';
import { content } from '@nxt/data';
import { heroPower, useGame } from '../store';
import { Button, fmt, short, uiSfx } from './kit';
import { Portrait } from './Portrait';
import { FitText } from './FitText';
import { CloseButton } from './GameButtons';
import { EquipCard } from './EquipCard';
import { ItemIcon } from './ItemIcon';
import { heroTier, rarityVar } from '../rarity';
import './hero-34b.css';

export interface TransferSheetProps {
  /** Tướng cho (đang xem ở màn Tướng chi tiết, hoặc tướng bị thay ra ở Đội hình). */
  from: string;
  /** Tướng nhận chọn sẵn (Đội hình truyền tướng vừa thay vào); không có thì người chơi chọn trong danh sách. */
  to?: string;
  /** Bật sẵn ô "Thay vào đội" (Đội hình để false vì đã thay rồi). */
  lineupsDefault?: boolean;
  state: PlayerState;
  run: (cmd: Command) => ApplyResult;
  onClose: () => void;
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;

/** Một bên: chân dung, cấp trước và sau, 4 ô đồ sau khi đổi, lực chiến một mình trước và sau. */
function Side({ s, state, label }: { s: TransferSide; state: PlayerState; label: string }) {
  const diff = s.powerAfter - s.powerBefore;
  return (
    <div className="ts-side" data-testid={`ts-side-${s.heroId}`}>
      <div className="flex items-center gap-1.5">
        <Portrait heroId={s.heroId} className="w-9 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-muted">{label}</div>
          <FitText className="text-[13px] font-extrabold leading-tight" min={9}>{heroName(s.heroId)}</FitText>
        </div>
      </div>
      <div className="ts-lv mt-1">
        <span className="text-muted">Cấp</span>
        <span className="num">{s.level}</span>
        <span className="text-muted">thành</span>
        <span className={`num ts-lv-to ${s.capped ? 'is-cap' : ''}`} data-testid={`ts-level-${s.heroId}`}>{s.newLevel}</span>
      </div>
      {s.capped && <div className="text-[10.5px] font-bold leading-tight text-son">Cấp tối đa {s.cap} theo sao, phần dư hoàn vào kho</div>}
      {s.talentsCleared && <div className="text-[10.5px] font-bold leading-tight text-son" data-testid={`ts-talents-${s.heroId}`}>Cấp mới chưa đủ, Thiên Phú bị gỡ hết</div>}
      <div className="ts-eq">
        {s.newEquip.map((id, i) => {
          const eq = id ? state.equipment[id] : undefined;
          return <div key={i} className="ts-eq-cell">{eq ? <EquipCard eq={eq} size={36} hideOwner /> : null}</div>;
        })}
      </div>
      <div className="mt-1 flex items-baseline gap-1 text-[11px] font-bold">
        <span className="text-muted">Lực chiến</span>
        <span className="num ml-auto">{short(s.powerAfter)}</span>
        {diff !== 0 && <span className={`num ${diff > 0 ? 'text-win' : 'text-lose'}`}>{diff > 0 ? '+' : ''}{short(diff)}</span>}
      </div>
    </div>
  );
}

export function TransferSheet({ from, to: toInit, lineupsDefault = true, state, run, onClose }: TransferSheetProps) {
  const showReward = useGame(s => s.showReward);
  const [to, setTo] = useState<string | null>(toInit ?? null);
  const [lineups, setLineups] = useState(lineupsDefault);
  const [out, setOut] = useState(false);
  const close = () => setOut(true);
  const game = defaultContent();

  // Tướng đã sở hữu trừ chính nó, lực chiến cao trước (cùng cách tính với màn Tướng).
  const list = useMemo(() => Object.keys(state.heroes)
    .filter(id => id !== from && content.heroes[id])
    .map(id => ({ id, power: heroPower(state, id) }))
    .sort((a, b) => b.power - a.power), [state, from]);
  const pv = useMemo(() => (to ? transferPreview(state, from, to, game) : null), [state, from, to, game]);

  const confirm = () => {
    if (!to || !pv?.ok) return;
    const r = run({ kind: 'hero_transfer', from, to, lineups: lineups && pv.lineups.length > 0 });
    if (!r.ok) return;
    uiSfx('confirm');
    showReward(r.result.reward);
    close();
  };

  return (
    <div className={`ts-veil ${out ? 'is-out' : ''}`} onClick={close} data-testid="transfer-sheet"
      onAnimationEnd={e => { if (out && e.target === e.currentTarget) onClose(); }}>
      <div className="ts-sheet panel" onClick={e => e.stopPropagation()}>
        <div className="mb-1 flex items-baseline gap-2">
          <span className="title-brush text-[22px] leading-none">Truyền Công</span>
          <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-muted">từ {heroName(from)}</span>
          <CloseButton data-testid="ts-close" onClick={close} />
        </div>
        <div className="text-[11.5px] leading-snug text-muted">
          Đổi chéo cấp và 4 món đồ giữa hai tướng, miễn phí. Sao, thức tỉnh, Siêu Việt, Bảo Vật giữ nguyên.
        </div>

        <div className="ts-label">Tướng nhận</div>
        <div className="ts-pick" data-testid="ts-pick">
          {list.map(({ id, power }) => {
            const t = heroTier(content.heroes[id]!, state.heroes[id]);
            return (
              <button key={id} type="button" data-sfx="none" data-testid={`ts-pick-${id}`}
                className={`ts-pick-item ${to === id ? 'is-on' : ''}`} onClick={() => { uiSfx(); setTo(id); }}>
                <Portrait heroId={id} className="w-full" style={{ boxShadow: `0 0 0 2px ${rarityVar(t)}` }} />
                <FitText className="mt-0.5 text-[10px] font-extrabold leading-tight" min={8}>{heroName(id)}</FitText>
                <div className="ts-pick-lv num">Cấp {state.heroes[id]!.level}, {short(power)}</div>
              </button>
            );
          })}
        </div>

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
          {!pv ? (
            <div className="rounded-xl bg-black/20 px-3 py-4 text-center text-[13px] text-muted">Chọn tướng nhận để xem trước.</div>
          ) : (
            <div className="space-y-2">
              {pv.from && pv.to && (
                <div className="ts-sides">
                  <Side s={pv.from} state={state} label="Tướng cho" />
                  <span className="ts-swap" aria-hidden="true" />
                  <Side s={pv.to} state={state} label="Tướng nhận" />
                </div>
              )}
              {pv.refund.length > 0 && (
                <div className="rounded-xl bg-black/20 px-2.5 py-1.5" data-testid="ts-refund">
                  <div className="text-[11.5px] font-bold text-muted">Vượt cấp tối đa của sao, hoàn vào kho</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {pv.refund.map(r => (
                      <span key={r.item} className="flex items-center gap-1 text-[12px] font-bold">
                        <ItemIcon item={r.item} qty={r.qty} size={26} />
                        <span className="num text-win">+{fmt(r.qty)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {pv.reason && <div className="ts-block" data-testid="ts-block">{pv.reason}</div>}
              {pv.ok && (
                pv.lineups.length > 0 ? (
                  <label className="ts-check" data-testid="ts-lineups">
                    <input type="checkbox" checked={lineups} onChange={e => setLineups(e.target.checked)} />
                    <span>Thay vào đội: {heroName(pv.to!.heroId)} vào chỗ {heroName(from)} ở {pv.lineups.length} đội</span>
                  </label>
                ) : <div className="ts-check text-muted">{heroName(from)} không ở đội nào cần thay.</div>
              )}
              {pv.lineupNote && <div className="text-[11.5px] font-bold text-muted">{pv.lineupNote}</div>}
            </div>
          )}
        </div>

        <div className="mt-2 flex gap-2">
          <Button tone="dark" className="flex-1" sfx="back" onClick={close}>Thôi</Button>
          <Button tone="gold" className="flex-[1.6]" sfx="none" disabled={!pv?.ok} onClick={confirm} data-testid="ts-confirm">Truyền Công</Button>
        </div>
      </div>
    </div>
  );
}
