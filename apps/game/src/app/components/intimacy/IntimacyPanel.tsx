// Độ thân mật tướng: tên bậc, thanh điểm tới bậc kế, nút nhận quà bậc, câu thoại các bậc (bậc chưa mở hiện
// khóa), mẩu tiểu sử mở ở bậc 2 và 4, ba món quà tặng kèm giá và điểm, lượt tặng còn hôm nay, dòng nhắc điểm từ trận thắng.
// Số liệu ở @nxt/data intimacy.ts (intimacyData, intimacyText), xem ở intimacyView của @nxt/core. Lệnh intimacy_gift, intimacy_claim
// chạy bằng dispatch thường của store; thưởng bậc hiện bằng showReward. Chỉ dùng cho tướng đã sở hữu (chưa có thì không vẽ gì).
// Dùng ở trang tướng Thiên Thư Lục (variant night, nền tối) và tờ giấy "Thân mật" ở màn Tướng chi tiết (variant paper).
// data-testid: intimacy-panel, intimacy-gift-<giftId>, intimacy-claim, intimacy-line-<n>, intimacy-bio-<n>, intimacy-msg.
import { useState } from 'react';
import { defaultContent, intimacyView, shardItem } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { intimacyData, intimacyReward, intimacyText } from '@nxt/data';
import type { IntimacyGift } from '@nxt/data';
import { gameNow, selState, useGame } from '../../store';
import { Bar, Button, fmt } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { itemName } from '../HeroCost';
import './intimacy.css';

/** Tên vật phẩm cho người chơi; vàng luôn gọi Đồng Xu Vàng. */
const costName = (item: string) => (item === 'vang' ? 'Đồng Xu Vàng' : itemName(item));

function missingOf(state: PlayerState, gift: IntimacyGift): string | null {
  for (const c of gift.cost) if ((state.items[c.item] ?? 0) < c.qty) return costName(c.item);
  return null;
}

export function IntimacyPanel({ heroId, variant = 'night' }: { heroId: string; variant?: 'night' | 'paper' }) {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const showReward = useGame(s => s.showReward);
  const [msg, setMsg] = useState<string | null>(null);
  if (!state.heroes[heroId]) return null;

  const d = intimacyData;
  const v = intimacyView(state, heroId, gameNow(), defaultContent());
  const text = intimacyText(heroId);
  const maxLevel = d.levels.length;
  const nextClaim = v.claimable ? v.claimed + 1 : 0;
  const claimReward = nextClaim ? intimacyReward(nextClaim, heroId, shardItem) : [];
  const progress = v.next === null ? 1 : (v.exp - v.base) / Math.max(1, v.next - v.base);

  const gift = (g: IntimacyGift) => {
    if (v.giftsLeft <= 0) { setMsg(`Hôm nay tặng đủ ${d.giftsPerDay} lần rồi, mai quay lại nhé`); return; }
    const miss = missingOf(state, g);
    if (miss) { setMsg(`Thiếu ${miss} để mua ${g.name}`); return; }
    const r = dispatch({ kind: 'intimacy_gift', heroId, gift: g.id });
    setMsg(r.ok ? `Đã tặng ${g.name}, thân thêm ${g.points} điểm` : r.error);
  };

  const claim = () => {
    const r = dispatch({ kind: 'intimacy_claim', heroId });
    if (r.ok) { setMsg(null); showReward(r.result.reward); }
    else setMsg(r.error);
  };

  return (
    <div className={`itm itm-${variant}`} data-testid="intimacy-panel">
      <div className="itm-head">
        <span className="itm-lv num">{v.level}</span>
        <span className="min-w-0 flex-1">
          <span className="itm-name">{d.names[v.level] ?? ''}</span>
          <span className="itm-sub num">
            {v.next === null ? `${fmt(v.exp)} điểm, đã thân hết mức` : `${fmt(v.exp)}/${fmt(v.next)} điểm tới ${d.names[v.level + 1] ?? `bậc ${v.level + 1}`}`}
          </span>
        </span>
      </div>
      <Bar value={progress} kind="gold" className="itm-bar h-2.5" />

      {nextClaim > 0 && (
        <div className="itm-claim">
          <span className="min-w-0 flex-1 text-[12px] font-bold">Quà bậc {nextClaim}, {d.names[nextClaim]}</span>
          <span className="flex shrink-0 gap-1">{claimReward.map(r => <ItemIcon key={r.item} item={r.item} qty={r.qty} size={34} showQty />)}</span>
          <Button tone="gold" size="sm" sfx="reward" className="shrink-0" onClick={claim} data-testid="intimacy-claim">Nhận</Button>
        </div>
      )}

      <div className="itm-k">Tâm sự</div>
      <ul className="itm-lines">
        {Array.from({ length: maxLevel }, (_, i) => {
          const n = i + 1;
          const open = v.level >= n;
          return (
            <li key={n} className={`itm-line ${open ? '' : 'is-locked'}`} data-testid={`intimacy-line-${n}`}>
              <span className="itm-line-k num">{n}</span>
              {open
                ? <span className="min-w-0 flex-1">{text.lines[i] ?? 'Câu này tướng còn đang nghĩ, ghé lại sau.'}</span>
                : <span className="min-w-0 flex-1">Bậc {n}, {d.names[n]}</span>}
            </li>
          );
        })}
      </ul>

      <div className="itm-k">Chuyện riêng</div>
      <div className="itm-bios">
        {d.bioLevels.map((lv, i) => {
          const open = v.level >= lv;
          return (
            <p key={lv} className={`itm-bio ${open ? '' : 'is-locked'}`} data-testid={`intimacy-bio-${i + 1}`}>
              {open ? (text.bios[i] ?? 'Tướng chưa chịu kể, chắc còn ngại.') : `Thân tới bậc ${lv}, ${d.names[lv]}, mới chịu kể.`}
            </p>
          );
        })}
      </div>

      <div className="itm-k flex items-baseline justify-between gap-2">
        <span>Tặng quà</span>
        <span className="itm-left num">Còn {v.giftsLeft}/{d.giftsPerDay} lượt hôm nay</span>
      </div>
      <div className="itm-gifts">
        {d.gifts.map(g => (
          <button key={g.id} type="button" className="itm-gift" disabled={v.giftsLeft <= 0} onClick={() => gift(g)} data-testid={`intimacy-gift-${g.id}`}>
            <span className="itm-gift-name">{g.name}</span>
            <span className="itm-gift-pts num">+{g.points} điểm</span>
            <span className="itm-gift-cost num">
              {g.cost.map(c => (
                <span key={c.item} className="inline-flex items-center gap-0.5" title={costName(c.item)}>
                  <ItemIcon item={c.item} size={20} detail={false} />{fmt(c.qty)}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      {msg && <div className="itm-msg" data-testid="intimacy-msg">{msg}</div>}
      <p className="itm-note num">
        Thắng trận cùng tướng cũng tăng thân mật, tối đa {d.battleDailyCap} điểm mỗi ngày. Hôm nay được {v.battleToday}/{d.battleDailyCap}.
      </p>
    </div>
  );
}
