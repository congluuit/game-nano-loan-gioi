// Binh Thư: bộ đội hình gợi ý theo hạng Khởi Đầu, Trung Kỳ, Cao Thủ; đủ 5 tướng thì nhận kim cương.
// Vào từ màn Tướng (nút Binh Thư, chấm đỏ khi có bộ nhận được), về bằng nút Về tròn ở đáy (ScreenShell). Tông Sơn Thủy
// lớp riêng ở binhthu.css (tiền tố bt-).
// Mỗi bộ một thẻ: tên, câu sub, 5 chân dung (mờ khi chưa có) kèm vai, Hợp Kích của bộ, đếm "x/5", lời khuyên gập mở, nút Nhận
// (claim_team_set, phần thưởng hiện bằng RewardPopup qua store.showReward) và nút "Dùng đội này" (set_lineup đội chiến dịch theo
// ô gợi ý, chỉ khi đủ 5).
// Trạng thái bộ: teamSetStatus của @nxt/core.
// data-testid: binh-thu, bt-tier-<hạng>, bt-set-<id>, bt-count-<id>, bt-hero-<id>-<heroId>, bt-tips-<id>, bt-claim-<id>,
// bt-claimed-<id>, bt-use-<id>, bt-inuse-<id>.
import { useMemo, useRef, useState } from 'react';
import { teamSetStatus } from '@nxt/core';
import type { Slot } from '@nxt/core';
import { comboList, content, ROLE_NAMES, TEAM_SET_TIER_NAMES, teamSets } from '@nxt/data';
import type { TeamSetDef, TeamSetTier } from '@nxt/data';
import { selState, useGame } from '../store';
import { Button, Portrait, Toast, uiSfx, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import './binhthu.css';

const TIERS: TeamSetTier[] = ['khoidau', 'trungky', 'caothu'];
const comboName = (id: string) => comboList.find(c => c.id === id)?.name ?? id;

/** Đội chiến dịch đang đúng 5 tướng của bộ ở đúng ô gợi ý. */
function sameLineup(lineup: readonly Slot[], def: TeamSetDef): boolean {
  if (lineup.length !== def.heroes.length) return false;
  return def.heroes.every(h => lineup.some(s => s.heroId === h.heroId && s.cell === h.cell));
}

function SetCard({ def, owned, claimed, inUse, onClaim, onUse }: {
  def: TeamSetDef; owned: number; claimed: boolean; inUse: boolean; onClaim: () => void; onUse: () => void;
}) {
  const state = useGame(selState);
  const [open, setOpen] = useState(false);
  const total = def.heroes.length;
  const full = owned >= total;
  const claimable = full && !claimed;
  // Hàng trước (ô 0 đến 2) đứng trước, trong hàng theo số ô.
  const heroes = [...def.heroes].sort((a, b) => a.cell - b.cell);
  return (
    <div className={`panel bt-card ${claimable ? 'is-claimable' : ''} ${full ? 'is-full' : ''}`} data-testid={`bt-set-${def.id}`}>
      <div className="bt-head">
        <div className="min-w-0 flex-1">
          <FitText as="h3" className="bt-name" min={13}>{def.name}</FitText>
          <p className="bt-sub">{def.sub}</p>
        </div>
        <div className="bt-side">
          <span className={`bt-count num ${full ? 'is-full' : ''}`} data-testid={`bt-count-${def.id}`}>{owned}/{total}</span>
          <span className="bt-reward" title="Thưởng sưu tầm">
            {def.reward.map(r => <ItemIcon key={r.item} item={r.item} qty={r.qty} size={26} showQty detail={false} />)}
          </span>
        </div>
      </div>

      <div className="bt-heroes">
        {heroes.map(h => {
          const hd = content.heroes[h.heroId];
          const has = !!state.heroes[h.heroId];
          return (
            <div key={h.heroId} className={`bt-hero ${has ? '' : 'is-missing'}`} data-testid={`bt-hero-${def.id}-${h.heroId}`}>
              <Portrait heroId={h.heroId} className="bt-portrait w-full rounded-lg border-2" />
              <FitText className="bt-hname" min={8}>{hd?.name ?? h.heroId}</FitText>
              <span className="bt-role">{ROLE_NAMES[hd?.role ?? ''] ?? ''}{h.cell <= 2 ? ', trước' : ''}</span>
            </div>
          );
        })}
      </div>

      {def.combos.length > 0 && (
        <div className="bt-combos">
          <span className="bt-combo-label">Hợp Kích</span>
          {def.combos.map(id => <span key={id} className="bt-combo">{comboName(id)}</span>)}
        </div>
      )}

      <button data-sfx="none" className={`bt-tips-toggle ${open ? 'is-open' : ''}`} data-testid={`bt-tips-${def.id}`}
        onClick={() => { uiSfx(); setOpen(o => !o); }}>
        {open ? 'Ẩn lời khuyên' : 'Xem lời khuyên'}
      </button>
      {open && (
        <ul className="paper bt-tips">
          {def.tips.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}

      <div className="bt-actions">
        {claimable && <Button tone="gold" size="sm" shine sfx="none" onClick={onClaim} data-testid={`bt-claim-${def.id}`}>Nhận thưởng</Button>}
        {claimed && <span className="bt-done" data-testid={`bt-claimed-${def.id}`}>Đã nhận thưởng</span>}
        {!full && <span className="bt-need">Còn thiếu {total - owned} tướng</span>}
        {full && (inUse
          ? <span className="bt-inuse" data-testid={`bt-inuse-${def.id}`}>Đội chiến dịch đang dùng</span>
          : <Button tone="ngoc" size="sm" onClick={onUse} data-testid={`bt-use-${def.id}`} className="ml-auto">Dùng đội này</Button>)}
      </div>
    </div>
  );
}

export function BinhThu() {
  const state = useGame(selState);
  const { dispatch } = useGame.getState();
  const showReward = useGame(s => s.showReward);
  const toast = useRef<ToastHandle>(null);
  const status = useMemo(() => teamSetStatus(state), [state]);
  const byId = useMemo(() => new Map(status.map(s => [s.def.id, s])), [status]);
  const doneCount = status.filter(s => s.claimed).length;

  const claim = (def: TeamSetDef) => {
    const r = dispatch({ kind: 'claim_team_set', id: def.id });
    if (!r.ok) { uiSfx(); toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    uiSfx('reward');
    showReward(r.result.reward);
  };
  const use = (def: TeamSetDef) => {
    const r = dispatch({ kind: 'set_lineup', lineup: 'campaign', slots: def.heroes.map(h => ({ heroId: h.heroId, cell: h.cell })) });
    if (!r.ok) { toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    toast.current?.show(`Đội chiến dịch đã đổi sang ${def.name}.`);
  };

  return (
    // Khung màn con; mở từ màn Tướng nên Về quay lại Tướng.
    <ScreenShell className="bt-screen" title="Binh Thư" backTo="heroes" scroll={false}>
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" data-testid="binh-thu">
        <p className="bt-tagline">Bộ đội hình gợi ý từ người mới tới cao thủ. Gom đủ 5 tướng của một bộ thì nhận kim cương, mỗi bộ một lần.</p>
        <p className="bt-progress num">Đã nhận {doneCount}/{teamSets.length} bộ</p>
        {TIERS.map(tier => {
          const sets = teamSets.filter(s => s.tier === tier);
          if (sets.length === 0) return null;
          return (
            <section key={tier} className="bt-tier" data-testid={`bt-tier-${tier}`}>
              <h2 className="bt-tier-title">{TEAM_SET_TIER_NAMES[tier]}</h2>
              {sets.map(def => {
                const st = byId.get(def.id);
                return (
                  <SetCard key={def.id} def={def} owned={st?.owned ?? 0} claimed={!!st?.claimed}
                    inUse={sameLineup(state.lineups.campaign, def)} onClaim={() => claim(def)} onUse={() => use(def)} />
                );
              })}
            </section>
          );
        })}
      </div>
      <Toast ref={toast} />
    </ScreenShell>
  );
}
