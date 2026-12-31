// Màn Đi Công Tác. Mở bằng openExpedition của store. Tông Giấy Mực (kit),
// lớp riêng ở expedition.css (tiền tố ex-).
// Khung ScreenShell, Nhận hết là nút hành động ở hàng đáy cạnh Về tròn; Đổi đơn ở lại dải ô công tác.
// Từ trên xuống: tagline; biển khóa khi chưa mở; dải ô công tác (đã dùng trên tổng, ô thẻ tháng khóa khi chưa có thẻ) kèm nút Nhận hết
// và Đổi đơn (miễn phí còn, giá kim cương, hết lượt); các lượt đang đi (tên đơn, tướng, đồng hồ đếm, thanh tiến độ, thưởng, Nhận);
// bảng đơn hôm nay (tên, mô tả hài, giờ, số tướng, yêu cầu phe hay vai, thưởng thường và thưởng đủ yêu cầu; đơn đã gửi đóng dấu),
// hết đơn thì câu text.empty. Bấm đơn mở bảng chọn tướng (ExpeditionPicker): tướng đang đi, đang ở đội hình hiện mờ kèm lý do,
// nút Tự chọn lấy tướng đủ yêu cầu trước, báo đủ hay thiếu yêu cầu, Gửi đi.
// Dữ liệu: expeditionView(state, { now: gameNow(), content }) và expeditionMet của @nxt/core; chữ expeditionTextOf của @nxt/data.
// Lệnh: expedition_start, expedition_claim, expedition_claim_all, expedition_refresh; lỗi hiện bằng Toast. Âm: expeditionSfx.
// data-testid: expedition, expedition-lock, expedition-slots, expedition-claim-all, expedition-refresh, expedition-run-<id>,
// expedition-claim-<id>, expedition-offer-<i>, expedition-empty, expedition-picker, expedition-pick-<heroId>, expedition-auto,
// expedition-met, expedition-send.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { defaultContent, expeditionMet, expeditionView } from '@nxt/core';
import type { ExpeditionOfferView, ExpeditionRunView, ExpeditionView, LineupKey } from '@nxt/core';
import { content, expeditionData, expeditionMatches, expeditionTextOf, itemDef, ROLE_NAMES } from '@nxt/data';
import type { ExpeditionNeed, Reward } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Modal, short, Toast, uiSfx, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import { HeroCard } from '../components/HeroCard';
import { ItemIcon } from '../components/ItemIcon';
import { expeditionSfx } from '../../audio/expedition';
import './expedition.css';

/** Đồng hồ đếm ngược giờ:phút:giây. */
function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(x)}`;
}

/** Chữ yêu cầu: "1 tướng Đất Việt", "2 tướng Khống chế". */
export function needLabel(need: ExpeditionNeed): string {
  const what = need.faction ? content.factions[need.faction]?.name ?? need.faction : need.role ? ROLE_NAMES[need.role] : '';
  return `${need.count} tướng ${what}`;
}

/** Tên đội cho lý do không gửi được. */
function lineupName(key: LineupKey): string {
  if (key.startsWith('faction:')) {
    const f = key.slice('faction:'.length);
    return `đội Tháp Phe ${content.factions[f]?.name ?? f}`;
  }
  const names: Record<string, string> = { campaign: 'đội chiến dịch', tower: 'đội Tháp', gate: 'đội Giữ Cổng', boss: 'đội săn boss', defense: 'đội phòng thủ', attack: 'Đội tấn công 1', attack2: 'Đội tấn công 2', attack3: 'Đội tấn công 3', defense2: 'Đội phòng thủ 2', defense3: 'Đội phòng thủ 3' };
  return names[key] ?? key;
}

function missionName(id: string): string {
  return expeditionTextOf().missions[id]?.name ?? id;
}

function RewardRow({ reward, className = '' }: { reward: Reward; className?: string }) {
  return (
    <span className={`ex-reward ${className}`}>
      {reward.map(r => (
        <span key={r.item} className="ex-reward-cell" title={itemDef(r.item).name}>
          <ItemIcon item={r.item} qty={r.qty} size={20} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </span>
  );
}

/** Dấu yêu cầu của đơn: màu phe khi yêu cầu phe. */
function NeedTag({ need, met }: { need: ExpeditionNeed; met?: boolean }) {
  const style = need.faction ? { '--nc': `var(--color-${need.faction})` } as CSSProperties : undefined;
  return <span className={`ex-need ${met === undefined ? '' : met ? 'is-met' : 'is-miss'}`} style={style}>Cần {needLabel(need)}</span>;
}

function OfferCard({ offer, onOpen }: { offer: ExpeditionOfferView; onOpen: () => void }) {
  const text = expeditionTextOf();
  const t = text.missions[offer.mission];
  return (
    <button type="button" className={`paper ex-offer ${offer.taken ? 'is-taken' : ''}`} data-sfx="none" onClick={onOpen}
      data-testid={`expedition-offer-${offer.index}`} data-taken={offer.taken || undefined}>
      <span className="ex-offer-head">
        <FitText className="ex-offer-name title-brush-ink">{t?.name ?? offer.mission}</FitText>
        <span className="ex-hours num">{offer.hours} giờ</span>
      </span>
      <span className="ex-offer-desc">{t?.desc ?? ''}</span>
      <span className="ex-offer-meta">
        <span className="ex-heads">{offer.heroes} tướng</span>
        <NeedTag need={offer.need} />
      </span>
      <span className="ex-offer-rewards">
        <span className="ex-rw-line"><span className="ex-rw-tag">Thưởng</span><RewardRow reward={offer.reward} /></span>
        <span className="ex-rw-line is-met"><span className="ex-rw-tag">Đủ yêu cầu</span><RewardRow reward={offer.metReward} /></span>
      </span>
      {offer.taken && <span className="ex-stamp title-brush">Đã nhận đơn</span>}
    </button>
  );
}

function RunCard({ run, onClaim, tickets, onRush }: { run: ExpeditionRunView; onClaim: () => void; tickets: number; onRush: () => void }) {
  const total = Math.max(1, run.endsAt - run.startAt);
  const pct = run.done ? 1 : Math.min(1, Math.max(0, 1 - run.left / total));
  return (
    <div className={`panel ex-run ${run.done ? 'is-done' : ''}`} data-testid={`expedition-run-${run.id}`} data-done={run.done || undefined}>
      <div className="ex-run-head">
        <FitText className="min-w-0 flex-1 text-[14px] font-extrabold">{missionName(run.mission)}</FitText>
        {run.met && <span className="ex-run-met">Đủ yêu cầu</span>}
        <span className="ex-run-hours num">{run.hours} giờ</span>
      </div>
      <div className="ex-run-body">
        <span className="ex-run-heroes">
          {run.heroes.map(id => <HeroCard key={id} heroId={id} size="row" className="ex-run-card" />)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="ex-run-clock">
            {run.done ? <b className="text-gold">Đã về, chờ nhận</b> : <>Còn <b className="num">{clock(run.left)}</b></>}
          </span>
          <span className="ex-track"><span className="ex-track-fill" style={{ transform: `scaleX(${pct.toFixed(4)})` }} /></span>
          <RewardRow reward={run.reward} className="mt-1" />
        </span>
      </div>
      {run.done && (
        <Button tone="gold" size="sm" block className="mt-1.5" sfx="none" onClick={onClaim} data-testid={`expedition-claim-${run.id}`}>Nhận</Button>
      )}
      {!run.done && tickets > 0 && (
        <Button tone="ngoc" size="sm" block className="mt-1.5" sfx="none" onClick={onRush} data-testid={`expedition-rush-${run.id}`}>
          Gọi về ngay <span className="ex-cost"><ItemIcon item={expeditionData.rush.item} size={14} /> <span className="num">1</span></span>
        </Button>
      )}
    </div>
  );
}

interface PickRow { id: string; level: number; match: boolean; away: boolean; reason: string | null }

function ExpeditionPicker({ offer, view, onClose, onSend }: {
  offer: ExpeditionOfferView; view: ExpeditionView; onClose: () => void; onSend: (heroes: string[]) => void;
}) {
  const state = useGame(selState);
  const text = expeditionTextOf();
  const gc = useMemo(() => defaultContent(), []);
  const [picked, setPicked] = useState<string[]>([]);
  const toast = useRef<ToastHandle>(null);
  const t = text.missions[offer.mission];

  const rows: PickRow[] = useMemo(() => {
    const away = new Set(view.away);
    const list = Object.keys(state.heroes).filter(id => content.heroes[id]).map(id => {
      const busy = view.busy[id];
      const reason = away.has(id) ? text.away : busy ? `${text.busy}: ${lineupName(busy)}` : null;
      return {
        id, level: state.heroes[id]!.level, match: expeditionMatches(offer.need, [id]) > 0, away: away.has(id), reason
      };
    });
    // Gửi được và đủ yêu cầu lên đầu, rồi gửi được, cuối là tướng bận; trong nhóm cấp thấp trước (tướng dư thường cấp thấp).
    const rank = (r: PickRow) => (r.reason ? 2 : r.match ? 0 : 1);
    return list.sort((a, b) => rank(a) - rank(b) || a.level - b.level || a.id.localeCompare(b.id));
  }, [state.heroes, view.away, view.busy, offer.need, text.away, text.busy]);

  const free = rows.filter(r => !r.reason);
  const met = picked.length > 0 && expeditionMet(offer.mission, picked, gc);
  const matched = expeditionMatches(offer.need, picked);
  const full = view.used >= view.slots;
  const enough = picked.length === offer.heroes;

  const toggle = (r: PickRow) => {
    if (r.reason) { uiSfx(); toast.current?.show(<span>{content.heroes[r.id]?.name}: {r.reason.toLowerCase()}</span>); return; }
    expeditionSfx.pick();
    setPicked(p => (p.includes(r.id) ? p.filter(x => x !== r.id) : p.length >= offer.heroes ? [...p.slice(1), r.id] : [...p, r.id]));
  };
  const auto = () => {
    expeditionSfx.pick();
    const need = free.filter(r => r.match).slice(0, Math.min(offer.need.count, offer.heroes));
    const rest = free.filter(r => !need.includes(r)).slice(0, offer.heroes - need.length);
    setPicked([...need, ...rest].map(r => r.id));
  };
  const send = () => {
    if (offer.taken) { toast.current?.show('Đơn này đã nhận hôm nay.'); return; }
    if (full) { toast.current?.show('Hết ô công tác. Nhận lượt đã về để trống ô.'); return; }
    if (!enough) { toast.current?.show(`Đơn cần đúng ${offer.heroes} tướng.`); return; }
    onSend(picked);
  };

  const sendLabel = offer.taken ? 'Đơn đã nhận' : full ? 'Hết ô công tác' : enough ? text.send : `Chọn thêm ${offer.heroes - picked.length} tướng`;

  return (
    <Modal onClose={onClose} testId="expedition-picker" className="ex-picker-wrap">
      <div className="panel frame-corners ex-picker mt-3 px-2.5 pb-2.5 pt-6">
        <div className="ribbon">{t?.name ?? offer.mission}</div>
        <div className="paper ex-pick-brief">
          <div className="text-[12.5px] font-bold leading-snug">{t?.desc ?? ''}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="ex-hours num">{offer.hours} giờ</span>
            <span className="ex-heads">{offer.heroes} tướng</span>
            <NeedTag need={offer.need} met={met} />
          </div>
        </div>

        {/* Ô tướng đã chọn */}
        <div className="ex-pick-slots">
          {Array.from({ length: offer.heroes }, (_, i) => {
            const id = picked[i];
            return id ? (
              <button key={id} type="button" className="ex-pick-slot is-filled" data-sfx="none" onClick={() => { expeditionSfx.pick(); setPicked(p => p.filter(x => x !== id)); }}>
                <HeroCard heroId={id} size="row" level={state.heroes[id]?.level} />
              </button>
            ) : (
              <span key={`e${i}`} className="ex-pick-slot"><span className="ex-pick-hole">Trống</span></span>
            );
          })}
          <span className="ex-pick-status" data-testid="expedition-met" data-met={met || undefined}>
            {picked.length === 0 ? <span className="text-muted">Chạm tướng bên dưới để chọn</span>
              : met ? <span className="text-ngoc">{text.met}</span>
              : <span className="text-lose">Thiếu yêu cầu: có {matched}/{offer.need.count}</span>}
          </span>
        </div>

        <div className="ex-pick-rw">
          <span className={`ex-rw-line ${met ? 'is-dim' : ''}`}><span className="ex-rw-tag">Thưởng</span><RewardRow reward={offer.reward} /></span>
          <span className={`ex-rw-line is-met ${met ? 'is-on' : ''}`}><span className="ex-rw-tag">Đủ yêu cầu</span><RewardRow reward={offer.metReward} /></span>
        </div>

        <div className="ex-pick-bar">
          <span className="text-[11px] font-bold text-muted">Gửi được {free.length} tướng</span>
          <Button tone="ngoc" size="sm" sfx="none" onClick={auto} disabled={free.length === 0} data-testid="expedition-auto">Tự chọn</Button>
        </div>
        <div className="no-scrollbar ex-pick-list">
          {rows.map(r => (
            <div key={r.id} className={`ex-pick-item ${r.reason ? 'is-off' : ''}`}>
              <HeroCard heroId={r.id} size="row" level={r.level} selected={picked.includes(r.id)} dim={!!r.reason} away={r.away}
                badge={r.away ? undefined : r.reason ? 'Trong đội' : r.match ? 'Hợp đơn' : undefined} onClick={() => toggle(r)} testId={`expedition-pick-${r.id}`} />
              <FitText className="ex-pick-name">{content.heroes[r.id]?.name}</FitText>
              {r.reason && <span className="ex-pick-why">{r.reason}</span>}
            </div>
          ))}
          {rows.length === 0 && <p className="col-span-4 py-3 text-center text-[12px] font-bold text-muted">Chưa có tướng nào.</p>}
        </div>

        <div className="mt-2 grid grid-cols-[1fr_2fr] gap-2">
          <Button sfx="back" onClick={onClose}>Đóng</Button>
          <Button tone={enough && !full && !offer.taken ? 'ngoc' : 'dark'} sfx="none" onClick={send} data-testid="expedition-send">{sendLabel}</Button>
        </div>
      </div>
      <Toast ref={toast} className="top-6" />
    </Modal>
  );
}

export function Expedition() {
  const state = useGame(selState);
  const { dispatch, showReward } = useGame.getState();
  const gc = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  const view = expeditionView(state, { now: Math.max(now, gameNow()), content: gc });
  const text = expeditionTextOf();
  const toast = useRef<ToastHandle>(null);
  const [open, setOpen] = useState<number | null>(null);
  const ticking = view.runs.some(r => !r.done);
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  const offer = open === null ? null : view.board.find(o => o.index === open) ?? null;
  const runs = [...view.runs].sort((a, b) => Number(b.done) - Number(a.done) || a.endsAt - b.endsAt);
  const leftOffers = view.board.filter(o => !o.taken).length;
  const monthly = expeditionData.slotsMonthly;
  const canRefresh = view.refreshFree > 0 || view.refreshGem !== null;

  const openOffer = (o: ExpeditionOfferView) => {
    uiSfx();
    if (!view.unlocked) { toast.current?.show(view.lock); return; }
    if (o.taken) { toast.current?.show('Đơn này đã nhận hôm nay, chọn đơn khác.'); return; }
    setOpen(o.index);
  };
  const send = (heroes: string[]) => {
    if (open === null) return;
    const r = dispatch({ kind: 'expedition_start', offer: open, heroes });
    if (!r.ok) { toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    expeditionSfx.send();
    setOpen(null);
    setNow(gameNow());
    const met = r.result.meta?.met;
    toast.current?.show(met ? `Đã gửi đi. ${text.met.replace(/[.!\s]+$/, '')}.` : 'Đã gửi đi.');
  };
  const claim = (id: string) => {
    const r = dispatch({ kind: 'expedition_claim', run: id });
    if (!r.ok) { toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    expeditionSfx.claim(1);
    showReward(r.result.reward);
  };
  const rush = (id: string) => {
    const r = dispatch({ kind: 'expedition_rush', run: id });
    if (!r.ok) { uiSfx(); toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    expeditionSfx.claim(1);
    setNow(gameNow());
    showReward(r.result.reward);
  };
  const claimAll = () => {
    if (view.ready === 0) { uiSfx(); toast.current?.show('Chưa có lượt nào về.'); return; }
    const r = dispatch({ kind: 'expedition_claim_all' });
    if (!r.ok) { toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    const n = r.result.meta?.count;
    expeditionSfx.claim(typeof n === 'number' ? n : view.ready);
    showReward(r.result.reward);
  };
  const refresh = () => {
    if (!view.unlocked) { uiSfx(); toast.current?.show(view.lock); return; }
    const r = dispatch({ kind: 'expedition_refresh' });
    if (!r.ok) { uiSfx(); toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    expeditionSfx.refresh();
  };

  const refreshLabel = view.refreshFree > 0
    ? <>{text.refresh} <span className="ex-cost">miễn phí</span></>
    : view.refreshGem !== null
      ? <>{text.refresh} <span className="ex-cost"><ItemIcon item="kimcuong" size={14} /> <span className="num">{view.refreshGem}</span></span></>
      : 'Hết lượt đổi';

  return (
    <ScreenShell className="ex-screen" title={text.title} testId="expedition" bodyClassName="px-3 pb-4"
      action={(
        <Button tone={view.ready > 0 ? 'gold' : 'dark'} block sfx="none" onClick={claimAll} disabled={view.ready === 0} data-testid="expedition-claim-all">
          {text.claimAll}{view.ready > 0 ? <span className="ex-cost num">{view.ready}</span> : null}
        </Button>
      )}>
        <p className="ex-tagline">{text.intro}</p>

        {!view.unlocked && (
          <div className="ex-lockboard" data-testid="expedition-lock"><span className="font-brush text-[17px]">Chưa mở</span><span>{view.lock}</span></div>
        )}

        {/* Ô công tác, Nhận hết, Đổi đơn */}
        <div className="panel ex-bar" data-testid="expedition-slots" data-used={view.used} data-slots={view.slots}>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-extrabold text-muted">Ô công tác</div>
            <div className="flex items-center gap-1.5">
              <span className="text-[17px] font-extrabold"><span className="num text-gold">{view.used}</span><span className="text-muted">/{view.slots}</span></span>
              <span className="ex-pips">
                {Array.from({ length: Math.max(monthly, view.slots) }, (_, i) => (
                  <span key={i} className={`ex-pip ${i < view.used ? 'is-used' : i < view.slots ? 'is-free' : 'is-locked'}`} />
                ))}
              </span>
            </div>
            <div className="text-[10px] font-bold text-muted">
              {view.slots < monthly ? `Thẻ tháng mở ${monthly} ô` : `Thẻ tháng đang mở ${view.slots} ô`}
            </div>
          </div>
          <div className="flex flex-col items-stretch gap-1">
            <Button tone={canRefresh ? 'ngoc' : 'dark'} size="sm" sfx="none" onClick={refresh} disabled={!canRefresh || !view.unlocked} data-testid="expedition-refresh">
              {refreshLabel}
            </Button>
          </div>
        </div>

        {/* Lượt đang đi */}
        {runs.length > 0 && (
          <div className="mt-3">
            <div className="ex-h"><span className="font-brush text-[17px]">Đang công tác</span><span className="text-[10.5px] font-bold text-muted">Tướng đang đi không vào đội hình được</span></div>
            <div className="space-y-2">
              {runs.map(r => <RunCard key={r.id} run={r} onClaim={() => claim(r.id)} tickets={state.items[expeditionData.rush.item] ?? 0} onRush={() => rush(r.id)} />)}
            </div>
          </div>
        )}

        {/* Bảng đơn hôm nay */}
        <div className="mt-3">
          <div className="ex-h">
            <span className="font-brush text-[17px]">Bảng đơn hôm nay</span>
            <span className="text-[10.5px] font-bold text-muted">Còn <span className="num">{leftOffers}</span>/{view.board.length} đơn, đổi bảng lúc qua ngày</span>
          </div>
          {leftOffers === 0 && (
            <div className="paper ex-empty" data-testid="expedition-empty">{text.empty}</div>
          )}
          <div className="space-y-2">
            {/* Đơn còn nhận được lên trước, đơn đã gửi xuống cuối. */}
            {[...view.board].sort((a, b) => Number(a.taken) - Number(b.taken) || a.index - b.index).map(o => <OfferCard key={o.index} offer={o} onOpen={() => openOffer(o)} />)}
          </div>
        </div>

        <p className="ex-foot">Đơn {expeditionData.durations.map(d => d.hours).join(', ')} giờ. Đủ yêu cầu phe hay vai thì thưởng nhân {String(expeditionData.metMult).replace('.', ',')}. Thưởng chốt lúc gửi theo ải đã qua.</p>
      <Toast ref={toast} />
      {offer && <ExpeditionPicker offer={offer} view={view} onClose={() => setOpen(null)} onSend={send} />}
    </ScreenShell>
  );
}
