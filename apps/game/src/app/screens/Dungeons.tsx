// Màn Phó bản tài nguyên. Mở bằng openDungeons(id?) của store.
// Khung ScreenShell, ba phó bản là ba tab ở đáy (chấm đỏ khi còn vé), tranh thẻ (public/ui/dungeons/card_<id>.webp)
// của phó bản đang chọn phủ nửa trên màn dưới tiêu đề. Trước đầu màn là 3 thẻ phó bản có tranh. Dưới thẻ: mô tả, hàng vé
// (Mua vé có hộp xác nhận giá và lượt còn, Càn quét hết vé ở bậc cao nhất đã thắng). Giữa: 12 bậc; bậc đang chọn mở rộng
// thành khung xem trước đội địch (dungeonTeam), lực chiến hai bên, nút Đánh và Càn quét x1. Mở màn thì cuộn tới bậc kế.
// Dữ liệu: dungeonView(state, id, { now: gameNow(), content }) của @nxt/core; lệnh dungeon_sweep, buy_ticket.
// Đánh: startDungeon(id, tier) của store vào BattleScreen (nhánh phó bản), thắng thì BattleScreen gửi dungeon_win.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, dungeonView, sweepLock, unlockLabel } from '@nxt/core';
import type { DungeonTierView, DungeonView } from '@nxt/core';
import { content, dungeonTeam, dungeonTextOf, itemDef } from '@nxt/data';
import type { DungeonTierDef } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { DayRuleNote } from '../components/DayRuleNote';
import { Button, Modal, Panel, Pill, Portrait, short, Toast, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { useAttnMotionOff } from '../attn';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { TicketTag } from '../components/TicketTag';
import { StarRow } from '../components/StarRow';
import { PowerTug } from '../components/PowerTug';
import { dungeonSfx } from '../../audio/shop';
import './dungeons.css';
import { assetUrl } from '../../assets/url';

const GEM = 'kimcuong';

/** Tranh thẻ phó bản; thiếu ảnh thì thẻ chỉ còn nền màu. */
const cardArt = (id: string) => assetUrl(`/ui/dungeons/card_${id}.webp`);

/** Bậc kế: bậc mở đầu tiên chưa thắng; thắng hết thì bậc cuối; chưa mở bậc nào thì bậc 1. */
function nextTier(v: DungeonView): number {
  return v.tiers.find(t => t.open && !t.cleared)?.tier ?? (v.topTier > 0 ? v.topTier : 1);
}

/** Thưởng xem trước một bậc: món cố định, món có xác suất (ghi phần trăm), trang bị. */
function TierReward({ def, size = 26 }: { def: DungeonTierDef; size?: number }) {
  return (
    <div className="dg-reward">
      {def.reward.map(r => (
        <span key={r.item} className="dg-reward-cell">
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
      {def.drops?.map(d => (
        <span key={`d-${d.item}`} className="dg-reward-cell is-chance">
          <ItemIcon item={d.item} qty={d.qty} size={size} />
          <span className="num">{Math.round(d.chance * 100)}%</span>
        </span>
      ))}
      {def.equips && (
        <span className="dg-reward-equip">
          <span className="num">{def.equips.count}</span> trang bị T{def.equips.tier}
        </span>
      )}
    </div>
  );
}

export function Dungeons() {
  const state = useGame(selState);
  const focus = useGame(s => s.dungeonFocus);
  const { dispatch, showReward, openDungeons, startDungeon } = useGame.getState();
  const toast = useRef<ToastHandle>(null);
  const list = useRef<HTMLDivElement>(null);
  const still = useAttnMotionOff();
  const c = useMemo(() => defaultContent(), []);
  const now = gameNow();
  const views = c.dungeons.dungeons.map(d => dungeonView(state, d.id, { now, content: c })!);
  const view = views.find(v => v.def.id === focus) ?? views[0]!;
  const text = dungeonTextOf(view.def.id);
  const ticketDef = itemDef(view.ticket);
  const cap = ticketDef.cap ?? 0;

  // Bậc đang mở rộng: đổi phó bản thì về bậc kế của phó bản đó.
  const [picked, setPicked] = useState<{ id: string; tier: number }>(() => ({ id: view.def.id, tier: nextTier(view) }));
  const tier = picked.id === view.def.id ? picked.tier : nextTier(view);
  const next = nextTier(view);
  const [buyOpen, setBuyOpen] = useState(false);
  /** Đang chờ máy chủ quét (rơi đồ do server quay): khóa nút quét. */
  const [sweeping, setSweeping] = useState(false);

  const power = useMemo(() => teamPower(lineupInput(state), content), [state.lineups.campaign, state.heroes, state.equipment]);
  const enemies = useMemo(() => dungeonTeam(view.def.id, tier).units, [view.def.id, tier]);
  const enemyPower = useMemo(() => teamPower(enemies, content), [enemies]);

  // Mở màn và đổi phó bản: cuộn danh sách tới bậc kế (đặt gần đầu khung, chừa chỗ cho khung mở rộng).
  // .dg-list có position relative nên offsetTop của hàng tính từ đầu danh sách.
  useLayoutEffect(() => {
    const box = list.current;
    const el = box?.querySelector<HTMLElement>(`[data-tier="${next}"]`);
    if (box && el) box.scrollTop = Math.max(0, el.offsetTop - 8);
  }, [view.def.id]);

  const switchDungeon = (id: string) => {
    if (id === view.def.id) return;
    openDungeons(id);
  };
  const pick = (t: DungeonTierView) => {
    setPicked({ id: view.def.id, tier: t.tier });
    // Khung mở rộng làm hàng cao lên: đợi một khung hình rồi kéo cả khung vào tầm nhìn.
    requestAnimationFrame(() => {
      list.current?.querySelector<HTMLElement>(`[data-tier="${t.tier}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };

  const fight = (t: DungeonTierView) => {
    if (!t.open) { toast.current?.show(t.lock); return; }
    if (view.tickets <= 0) { setBuyOpen(true); return; }
    dungeonSfx.enter();
    startDungeon(view.def.id, t.tier);
  };
  const vipLock = sweepLock(state, 'dungeon', defaultContent());
  const sweep = async (t: number, count: number) => {
    if (sweeping) return;
    if (count <= 0 || view.tickets <= 0) { setBuyOpen(true); return; }
    setSweeping(true);
    const r = await useGame.getState().dispatchAsync({ kind: 'dungeon_sweep', dungeon: view.def.id, tier: t, count });
    setSweeping(false);
    if (!r.ok) { toast.current?.show(r.error); return; }
    dungeonSfx.sweep(count);
    showReward(r.result.reward, r.result.equips);
    const lines = text.sweep;
    if (lines.length > 0) toast.current?.show(lines[(t + count + view.tickets) % lines.length]!);
  };
  const buyTicket = () => {
    const r = dispatch({ kind: 'buy_ticket', item: view.ticket });
    if (!r.ok) { toast.current?.show(r.error); return; }
    dungeonSfx.ticket();
    setBuyOpen(false);
    toast.current?.show(`+1 ${ticketDef.name}`);
  };

  const gems = state.items[GEM] ?? 0;

  return (
    <ScreenShell className="night-bg dg-shell" scroll={false} testId="dungeons"
      title={text.name}
      tabs={views.map(v => ({
        id: v.def.id, label: dungeonTextOf(v.def.id).name, testId: `dungeon-tab-${v.def.id}`, dot: v.unlocked && v.tickets > 0
      }))}
      tab={view.def.id} onTab={switchDungeon}>
      {/* Ba thẻ phó bản thành ba tab ở đáy; tranh thẻ của phó bản đang chọn phủ nửa trên màn, tên phó bản là tiêu đề
          thư pháp viết lên tranh. Thiếu tranh thì chỉ còn nền màu của phó bản. */}
      <div className={`dg-hero dg-tint-${view.def.id} ${view.unlocked ? '' : 'is-locked'}`} aria-hidden>
        <img key={view.def.id} src={cardArt(view.def.id)} alt="" draggable={false} onError={e => { e.currentTarget.style.display = 'none'; }} />
        {/* Sương tràn ra từ cửa hang, hai dải trôi ngang và phồng ra ở đáy tranh. */}
        {view.unlocked && !still && <><span className="dg-fog" /><span className="dg-fog is-2" /></>}
      </div>

      {/* Mô tả và hàng vé */}
      <div className="px-3 pt-2">
        <p className="dg-desc text-[12px] leading-snug text-cream">{text.desc}</p>
        {/* Luật ngày của Phó bản (xoay theo thứ). */}
        {view.unlocked && <DayRuleNote mode="dungeon" className="mt-1.5" />}
        {view.unlocked ? (
          <div className={`dg-ticketbar panel mt-1.5${view.tickets > 0 && !still ? ' is-ready fx-breathe' : ''}`} data-testid="dungeon-tickets">
            <ItemIcon item={view.ticket} size={30} />
            <div className="min-w-0 flex-1 leading-tight">
              <FitText as="div" className="text-[11px] font-bold text-muted">{ticketDef.name}</FitText>
              <div className="text-[15px] font-extrabold"><span className="num text-gold">{view.tickets}</span><span className="text-muted"> / {cap}</span></div>
            </div>
            <Button size="sm" tone="ngoc" onClick={() => setBuyOpen(true)} data-testid="dungeon-buy">Mua vé</Button>
            <Button size="sm" tone="gold" disabled={sweeping || !!vipLock || view.topTier <= 0 || view.tickets <= 0}
              onClick={() => void sweep(view.topTier, view.tickets)} data-testid="dungeon-sweep-all">
              {vipLock || (sweeping ? 'Đang quét' : 'Càn quét hết')}
            </Button>
          </div>
        ) : (
          <div className="dg-ticketbar panel mt-1.5 justify-center text-[13px] font-bold text-muted">{unlockLabel(view.def.feature, c)}</div>
        )}
      </div>

      {/* 12 bậc */}
      <div ref={list} className="dg-list no-scrollbar" data-testid="dungeon-tiers">
        {view.tiers.map(t => {
          const isNext = t.tier === next && t.open && !t.cleared;
          const on = t.tier === tier;
          const name = text.tiers[t.tier - 1];
          return (
            <div key={t.tier} data-tier={t.tier} data-testid={`dungeon-tier-${t.tier}`}
              className={`dg-tier ${t.cleared ? 'is-cleared' : ''} ${isNext ? 'is-next' : ''} ${t.open ? '' : 'is-locked'} ${on ? 'is-on' : ''}`}>
              <button type="button" className="dg-tier-head" onClick={() => pick(t)} aria-expanded={on}>
                <span className="dg-tier-n font-display">{t.tier}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <FitText className="text-[14px] font-extrabold">{name || `Bậc ${t.tier}`}</FitText>
                    {t.cleared && <Pill color="var(--color-ngoc)">Đã thắng</Pill>}
                    {isNext && <Pill color="var(--color-son)">Bậc kế</Pill>}
                  </span>
                  {t.lock
                    ? <span className="dg-lock">{t.lock}</span>
                    : <TierReward def={t.def} size={22} />}
                </span>
              </button>

              {on && (
                <div className="dg-tier-body">
                  {t.lock && <TierReward def={t.def} size={22} />}
                  <div className="dg-enemies" data-testid="dungeon-enemies">
                    {enemies.map(u => (
                      <div key={u.cell} className="dg-enemy">
                        <Portrait heroId={u.heroId} flip>
                          <span className="dg-enemy-lv num">{u.level}</span>
                        </Portrait>
                        <span className="dg-enemy-star num"><StarRow star={1} max={1} size={10} />{u.star ?? 1}</span>
                      </div>
                    ))}
                  </div>
                  <PowerTug ours={power} theirs={enemyPower} className="mt-1.5" testId="dungeon-tug" />
                  <div className="mt-2 grid grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] gap-2">
                    <Button tone="son" shine={t.open} disabled={!t.open} onClick={() => fight(t)} data-testid="dungeon-fight" data-tutorial="dungeon-fight">
                      Đánh<TicketTag item={view.ticket} />
                    </Button>
                    <Button tone="gold" disabled={!t.cleared || sweeping || !!vipLock} onClick={() => void sweep(t.tier, 1)} data-testid="dungeon-sweep">
                      {vipLock || 'Quét x1'}
                    </Button>
                  </div>
                  {!t.cleared && t.open && <div className="mt-1 text-center text-[11px] font-bold text-muted">Thắng bậc này một lần để mở càn quét</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Toast ref={toast} className="top-40" />

      {buyOpen && (
        <Modal onClose={() => setBuyOpen(false)} testId="dungeon-buy-modal">
          <Panel tone="ngoc" title="Mua vé" className="px-4 pb-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <ItemIcon item={view.ticket} size={52} />
              <div className="text-left leading-tight">
                <div className="text-[15px] font-extrabold">{ticketDef.name}</div>
                <div className="text-[12px] font-bold text-muted">Đang có <span className="num text-gold">{view.tickets}</span> vé</div>
              </div>
            </div>
            {view.tickets <= 0 && <p className="mt-2 text-[13px] font-bold text-lose">Hết vé rồi. Mua thêm để đánh tiếp.</p>}
            {view.buyCost ? (
              <>
                <div className="well mt-3 flex items-center justify-center gap-1.5 py-2 text-[14px] font-extrabold">
                  Giá <ItemIcon item={view.buyCost.item} size={24} /><span className="num text-ngoc">{view.buyCost.qty}</span>
                </div>
                <p className="mt-1.5 text-[12px] font-bold text-muted">
                  Còn <span className="num text-cream">{view.buyLeft}</span> lượt mua hôm nay. Có <span className="num text-cream">{short(gems)}</span> kim cương.
                </p>
                {gems < view.buyCost.qty && <p className="mt-1 text-[12px] font-bold text-lose">Không đủ kim cương</p>}
              </>
            ) : (
              <p className="mt-3 text-[13px] font-bold text-muted">Hết lượt mua hôm nay. Mai quay lại, vé tự phát thêm.</p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button sfx="back" onClick={() => setBuyOpen(false)}>Hủy</Button>
              <Button tone="gold" disabled={!view.buyCost || gems < view.buyCost.qty} onClick={buyTicket} data-testid="dungeon-buy-confirm">Mua 1 vé</Button>
            </div>
          </Panel>
        </Modal>
      )}
    </ScreenShell>
  );
}
