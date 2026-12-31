// Thẻ một sự kiện ở màn Sự kiện. Tông Giấy Mực (kit), lớp riêng ở event-card.css
// (tiền tố evc-). Màn Events lo dữ liệu (eventsView), lệnh và đồng hồ; thẻ chỉ vẽ và gọi lại.
// Đầu thẻ: banner art (public/ui/events/manifest.json theo khóa def.art; chưa có ảnh thì vẽ nền chữ bút lông trên giấy và dấu son
// theo loại), đồng hồ còn lại (hay "nhận nốt" khi vừa hết, "mở sau" khi sắp mở), chấm đỏ khi có quà, nhãn tăng thưởng. Bấm đầu thẻ
// để mở, thu thân thẻ. Thân thẻ ghép các phần theo def, thứ tự và độ nổi theo kind:
//   points: thanh điểm và hàng mốc; milestone: đường mốc ngang (nút tròn trên thanh); login: lưới ô ngày; shop: món, lượt còn,
//   xu đang có; double: bảng tăng thưởng to ở đầu. Phần chung: cách lấy điểm và nút Đi tới theo nguồn điểm.
// Mốc có pick mở bảng chọn tướng (EventPickModal). Vừa hết (live false): chỉ nhận mốc đã đạt, ẩn đăng nhập và cửa hàng.
// data-testid: event-<id>, event-head-<id>, event-claim-<id>-<i>, event-login-<id>, event-buy-<id>-<good>, event-go-<id>,
// event-upcoming-<id>, event-pick, event-pick-<heroId>, event-pick-ok.
// Mốc, món hiện resolved của view (đã cộng mảnh UR nổi bật của tuần, có tên tướng); cửa hàng xu tuần ghi chú xu dư
// thành vàng (events.weeklyCoin); clock false ẩn đồng hồ riêng khi thẻ nằm trong nhóm "Tuần này" (màn có đồng hồ chung).
// Bản lễ hằng năm (def.holiday): chữ theo id bản trải, thiếu thì theo id lễ (eventText); art theo def.art, thiếu
// thì khóa id lễ trong manifest, chưa có ảnh thì nền chữ dấu "Lễ"; cửa hàng xu lễ ghi xu dư đổi vàng (def.coinGold). Sự kiện có
// chuỗi Nhập Môn (run.chain): phần chain đứng đầu thân (components/LaunchChain.tsx), banner chưa có art thì hiện tranh UR của tuần.
// data-testid thêm: event-holiday-<id>, event-coin-note-<id> (cả xu lễ).
// run.locked (tính năng chưa mở) thì thẻ mờ (is-gated), dấu "Mở ở ải .." trên banner (event-locked-<id>),
// câu events.locked (có {label}) đầu thân (event-locked-note-<id>), thân chỉ xem: không nút nhận, không Đi tới, không chấm đỏ. Boss Sự Kiện (def.boss) đứng đầu thân,
// Đua Top (def.board) sau phần mốc; hai khối do components/event-extra vẽ. Chữ boost currency_mult, pet_nest theo events.vi.json.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, eventFormationBoost } from '@nxt/core';
import type { EventGoodView, EventMilestoneView, EventRunView } from '@nxt/core';
import { gameNow } from '../store';
import { content, eventsData, eventsTextOf, eventTextOf, gacha, isEventGameKind, itemDef, shopById, shopTextOf } from '@nxt/data';
import type { EventBoost, EventDef, EventKind, Reward } from '@nxt/data';
import { Button, Modal, short, uiSfx } from './ui';
import { HeroCard } from './HeroCard';
import { ItemIcon } from './ItemIcon';
import { Portrait } from './Portrait';
import { RedDot } from './RedDot';
import { LaunchChain, LaunchUrArt } from './LaunchChain';
import type { ChainGo } from './LaunchChain';
import { EventBoardPanel } from './event-extra/EventBoardPanel';
import { EventBossPanel } from './event-extra/EventBossPanel';
import { t as t2 } from '../../i18n';
import { useGame } from '../store';
import './event-card.css';
import { assetUrl } from '../../assets/url';

// Ảnh banner
let manifest: Promise<Record<string, string>> | null = null;
const known: Record<string, string> = {};

function loadManifest(): Promise<Record<string, string>> {
  manifest ??= fetch(assetUrl('/ui/events/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then((m: unknown) => {
      if (m && typeof m === 'object') for (const [k, v] of Object.entries(m)) if (typeof v === 'string') known[k] = assetUrl(v);
      return known;
    })
    .catch(() => known);
  return manifest;
}

/** Đường ảnh banner theo khóa art; null khi manifest chưa có (vẽ nền chữ). Cột banner màn Nhà cũng dùng (khóa <art>_tall). */
export function useEventArt(key: string | undefined): string | null {
  const [src, setSrc] = useState<string | null>(() => (key ? known[key] ?? null : null));
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void loadManifest().then(m => { if (alive) setSrc(m[key] ?? null); });
    return () => { alive = false; };
  }, [key]);
  return src;
}

// Chữ của sự kiện
/**
 * Chữ của sự kiện: theo id; bản lễ hằng năm (id `<lễ>_<năm>`) chưa có chữ riêng thì theo id lễ. hero: UR của lượt (run.featured)
 * điền vào chỗ {hero} (sự kiện ra mắt "Ra Mắt {hero}"); không có thì "tướng mới". Sự kiện admin tạo chưa có chữ trong
 * text/events.vi.json thì dùng tên, mô tả admin nhập (def.text).
 */
export function eventText(def: EventDef, hero?: string | null) {
  let t = eventTextOf(def.id, def);
  if (def.holiday && t.name === def.id) {
    const h = eventTextOf(def.holiday);
    if (h.name !== def.holiday) t = h;
  }
  const name = hero ? content.heroes[hero]?.name ?? hero : 'tướng mới';
  const put = (x: string) => x.replace(/\{hero\}/g, name);
  return { ...t, name: put(t.name), desc: put(t.desc) };
}

/**
 * Tên gọi riêng của mốc điểm theo chữ sự kiện (EventTextEntry.milestone, lễ Ông Táo "Trang báo cáo {n}",
 * {n} đếm từ 1). Sự kiện không đặt tên mốc thì null, thẻ giữ cách hiện số điểm như cũ.
 */
export function milestoneName(run: EventRunView, m: EventMilestoneView): string | null {
  const tpl = eventText(run.def).milestone;
  return tpl ? tpl.replace(/\{n\}/g, String(m.index + 1)) : null;
}

// Chữ nhỏ
/** Đếm ngược: từ 1 ngày ghi "2 ngày 05 giờ", dưới 1 ngày ghi giờ:phút:giây. */
export function eventClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return d > 0 ? `${d} ngày ${p(h)} giờ` : `${p(h)}:${p(m)}:${p(x)}`;
}

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));

/** Chữ mẫu có chỗ {key} thì điền, không có thì nối " ở <tên>" (nhãn boost nhắm một sự kiện hay một cửa hàng). */
const fillAt = (t: string, n: number, key: string, name: string) =>
  t.includes(`{${key}}`) ? fill(t, { n, [key]: name }) : `${fill(t, { n })} ở ${name}`;

/** "Quầy Phù" hay "Quầy Phù (1 Phù Thiên Thư)" khi boost nhắm một món: hai boost cùng cửa hàng không trùng chữ. */
function shopGoodName(shop: string, good: string | undefined): string {
  if (shop === '*') return 'mọi cửa hàng';
  const name = shopTextOf(shop).name || shop;
  const g = good ? shopById[shop]?.pool.find(x => x.id === good) : undefined;
  const item = g?.item ? itemName(g.item) : '';
  return item ? `${name} (${g!.qty} ${item})` : name;
}

/** Tên trận pháp chỉ định của boost formation; không ghi formation thì là trận pháp của tuần này (core eventFormationBoost). */
function formationName(id: string | undefined): string {
  const gc = defaultContent();
  const fid = id ?? eventFormationBoost(gameNow(), gc)?.formation;
  return gc.sim.formations.find(f => f.id === fid)?.name ?? 'Trận pháp chỉ định';
}

export function boostLabel(b: EventBoost): string {
  const text = eventsTextOf();
  const t = text.boosts[b.kind];
  switch (b.kind) {
    case 'drop': return `${fill(t, { n: b.mult })} ${text.boostTargets?.[b.target] ?? b.target}`;
    case 'shop_discount': return fill(t, { n: b.pct });
    case 'shop_free_refresh': return fill(t, { n: b.count });
    case 'puzzle_reward': return fill(t, { n: b.mult });
    case 'points_mult': return fillAt(t, b.mult, 'event', eventTextOf(b.event).name || b.event);
    case 'shop_extra': return fillAt(t, b.extra, 'shop', shopGoodName(b.shop, b.good));
    case 'currency_mult': return fill(t, { item: itemName(b.item) || b.item, n: b.mult });
    case 'pet_nest': return fill(t, { n: b.mult });
    case 'formation': return fill(t ?? '{name} mạnh thêm {n}%', { name: formationName(b.formation), n: Math.round(b.pct * 100) });
  }
}

/** Chữ dấu thẻ khóa: events.vi.json locked có {label} (unlockLabel, "Mở ở ải 75"); thiếu chữ thì hiện thẳng label. */
export function lockedLabel(t: string | undefined, label: string): string {
  return t && t.includes('{label}') ? fill(t, { label }) : label;
}

export function ruleLabel(event: string, filter?: Readonly<Record<string, string | number | boolean>>): string {
  const text = eventsTextOf();
  if (event === 'gacha_pulled' && typeof filter?.['banner'] === 'string') {
    // Có tên banner (Banner Tuần, banner ra mắt) thì ghi thẳng tên, không thì câu chung ruleBanner.
    const name = gacha.banners.find(x => x.id === filter['banner'])?.name;
    if (name) return `Mỗi lượt quay ${name}`;
    if (text.ruleBanner) return text.ruleBanner;
  }
  const base = text.rules?.[event] ?? event;
  // Lọc theo vật phẩm (Tích Tiêu: mỗi loại phù một mức điểm) thì ghi tên vật phẩm để hai dòng không trùng chữ.
  const item = filter?.['item'];
  return typeof item === 'string' && itemName(item) ? `${base}: ${itemName(item)}` : base;
}

/** Tên xu của cửa hàng sự kiện: tên riêng trong chữ sự kiện, không có thì tên vật phẩm. */
export function currencyName(def: EventDef): string {
  const c = eventText(def).currency;
  return c || (def.shop ? itemDef(def.shop.currency).name : '');
}

/** Tên vật phẩm, rỗng khi id lạ (itemDef ném lỗi). */
function itemName(id: string): string {
  try { return itemDef(id).name; } catch { return ''; }
}

/** Tên hiện cho thưởng có mảnh UR nổi bật: "Mảnh <tên tướng>"; null khi không có. */
function featuredName(featured: string | null, shards: number | undefined): string | null {
  if (!featured || !shards) return null;
  return `Mảnh ${content.heroes[featured]?.name ?? featured}`;
}

// Thành phần nhỏ
function RewardRow({ reward, size = 22, className = '' }: { reward: Reward; size?: number; className?: string }) {
  return (
    <span className={`evc-reward ${className}`}>
      {reward.map(r => (
        <span key={r.item} className="evc-reward-cell" title={itemDef(r.item).name}>
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </span>
  );
}

function PickFaces({ heroes }: { heroes: readonly string[] }) {
  return (
    <span className="evc-faces">
      {heroes.map(h => <Portrait key={h} heroId={h} className="evc-face w-7 rounded-md border-2" />)}
    </span>
  );
}

/** Banner đầu thẻ: ảnh art hay nền chữ. children đè lên góc (đồng hồ, chấm đỏ). */
function Banner({ def, dim, ur, hero, children }: { def: EventDef; dim?: boolean; ur?: string | null; hero?: string | null; children?: ReactNode }) {
  const own = useEventArt(def.gameOf ? def.kind : undefined);
  const base = useEventArt(def.art ?? def.holiday);
  const src = own ?? base;
  const [bad, setBad] = useState(false);
  const t = eventText(def, hero);
  const showImg = !!src && !bad;
  const seal = def.holiday ? 'Lễ' : def.launch || def.chain ? 'Ra mắt' : eventsTextOf().kindSeal?.[def.kind] ?? def.kind;
  return (
    <span className={`evc-banner evc-k-${def.kind} ${showImg ? 'has-art' : 'is-ink'} ${dim ? 'is-dim' : ''} ${def.holiday ? 'is-holiday' : ''}`}
      data-testid={def.holiday ? `event-holiday-${def.id}` : undefined}>
      {showImg ? (
        <>
          <img src={src} alt="" draggable={false} className="evc-art" onError={() => setBad(true)} />
          {/* Sương trôi nhẹ trên tranh sự kiện (tắt khi sự kiện đã hết). */}
          {!dim && <span className="evc-mist" aria-hidden="true" />}
        </>
      ) : (
        <span className="evc-ink" aria-hidden>
          <span className="evc-ink-wash" />
          {ur ? <LaunchUrArt heroId={ur} className="evc-ur-art" /> : <span className="evc-seal font-brush">{seal}</span>}
        </span>
      )}
      <span className="evc-name title-brush">{t.name}</span>
      {children}
    </span>
  );
}

// Phần thân
/** Điểm, mốc kế và thanh điểm tới mốc cao nhất có vạch ở các mốc (track false khi đường mốc đã vẽ thanh). */
function PointsBar({ run, track = true }: { run: EventRunView; track?: boolean }) {
  const max = run.milestones.at(-1)?.at ?? 1;
  const pct = Math.min(1, run.points / max);
  const next = run.milestones.find(m => !m.reached);
  const text = eventsTextOf();
  return (
    <div className="evc-pts">
      <div className="evc-pts-head">
        <span className="font-brush text-[15px]">{text.points}</span>
        <span className="num text-[17px] font-extrabold text-son-deep" data-testid={`event-points-${run.def.id}`}>{short(run.points)}</span>
        <span className="ml-auto text-[11px] font-bold text-muted">
          {next
            ? <>{milestoneName(run, next) ? `${milestoneName(run, next)} cần` : 'Mốc kế'} <b className="num text-inkbrown">{short(next.at)}</b>, thiếu <b className="num text-inkbrown">{short(next.at - run.points)}</b></>
            : 'Đã đủ mọi mốc'}
        </span>
      </div>
      {track && <span className="evc-track">
        <span className="evc-track-fill" style={{ transform: `scaleX(${pct.toFixed(4)})` }} />
        {run.milestones.map(m => (
          <span key={m.index} className={`evc-tick ${m.reached ? 'is-on' : ''}`} style={{ left: `${(m.at / max) * 100}%` }} />
        ))}
      </span>}
    </div>
  );
}

interface ClaimFns {
  onClaim: (m: EventMilestoneView) => void;
  /** Thẻ khóa (run.locked): chỉ xem, không nút nhận. */
  ro?: boolean;
}

function ClaimButton({ run, m, onClaim, compact, ro }: ClaimFns & { run: EventRunView; m: EventMilestoneView; compact?: boolean }) {
  const text = eventsTextOf();
  if (m.claimed) return <span className="evc-done font-brush">{text.claimed}</span>;
  if (!m.reached || ro) return compact ? null : <span className="evc-wait num">{short(m.at)}</span>;
  return (
    <Button tone="gold" size="sm" sfx="none" className={compact ? 'evc-claim-sm' : ''} onClick={() => onClaim(m)} data-testid={`event-claim-${run.def.id}-${m.index}`}>
      {m.pick?.length ? 'Chọn' : text.claim}
    </Button>
  );
}

/** Hàng mốc dọc (kind points, double, shop). */
function MilestoneRows({ run, onClaim, ro }: ClaimFns & { run: EventRunView }) {
  return (
    <div className="evc-rows">
      {run.milestones.map(m => (
        <div key={m.index} className={`paper-well evc-row ${m.claimed ? 'is-claimed' : m.reached ? 'is-ready' : ''}`}>
          <span className="evc-at"><span className="num">{short(m.at)}</span><span className="evc-at-u">điểm</span></span>
          <span className="min-w-0 flex-1">
            {milestoneName(run, m) && <span className="evc-mile-name" data-testid={`event-mile-name-${run.def.id}-${m.index}`}>{milestoneName(run, m)}</span>}
            {m.resolved.length > 0 && <RewardRow reward={m.resolved} />}
            {featuredName(run.urLocked ? null : run.featured, m.featuredShards) && <span className="evc-ur-tag">{featuredName(run.urLocked ? null : run.featured, m.featuredShards)}</span>}
            {m.pick?.length ? <span className="evc-pickline"><span className="evc-pick-tag">{eventsTextOf().pick}</span><PickFaces heroes={m.pick} /></span> : null}
          </span>
          <ClaimButton run={run} m={m} onClaim={onClaim} ro={ro} />
        </div>
      ))}
    </div>
  );
}

/** Đường mốc ngang (kind milestone): nút tròn cách đều, thanh tô theo từng đoạn. */
function MilestoneRoad({ run, onClaim, ro }: ClaimFns & { run: EventRunView }) {
  const ms = run.milestones;
  let pos = 0, prev = 0;
  for (const m of ms) {
    if (run.points >= m.at) { pos += 1; prev = m.at; continue; }
    pos += Math.max(0, (run.points - prev) / (m.at - prev));
    break;
  }
  const frac = ms.length ? pos / ms.length : 0;
  return (
    <div className="no-scrollbar evc-road-wrap">
      <div className="evc-road" style={{ minWidth: `${ms.length * 74 + 20}px` }}>
        <span className="evc-road-line"><span className="evc-road-fill" style={{ transform: `scaleX(${Math.min(1, frac).toFixed(4)})` }} /></span>
        <span className="evc-road-start num">0</span>
        {ms.map((m, i) => (
          <span key={m.index} className={`evc-node ${m.claimed ? 'is-claimed' : m.reached ? 'is-ready' : ''}`} style={{ left: `calc(14px + (100% - 50px) * ${(i + 1) / ms.length})` }}
            title={milestoneName(run, m) ?? undefined}>
            <span className="evc-node-rw">
              {m.resolved.length > 0 ? <RewardRow reward={m.resolved} size={24} /> : null}
              {featuredName(run.urLocked ? null : run.featured, m.featuredShards) && <span className="evc-ur-tag is-sm">{featuredName(run.urLocked ? null : run.featured, m.featuredShards)}</span>}
              {m.pick?.length ? <PickFaces heroes={m.pick} /> : null}
            </span>
            <span className="evc-node-dot num">{short(m.at)}</span>
            <span className="evc-node-act"><ClaimButton run={run} m={m} onClaim={onClaim} compact ro={ro} /></span>
          </span>
        ))}
      </div>
    </div>
  );
}

function LoginGrid({ run, onLogin, ro }: { run: EventRunView; onLogin: () => void; ro?: boolean }) {
  const login = run.login!;
  const n = login.days.length;
  const lastSpan = 4 - ((n - 1) % 4);
  const text = eventsTextOf();
  return (
    <div className="evc-login">
      {login.days.map((d, i) => {
        const can = d.today && login.canClaim && !d.claimed && run.live && !ro;
        const cls = d.claimed ? 'is-claimed' : can ? 'is-today' : '';
        const span = i === n - 1 && lastSpan > 1 ? { gridColumn: `span ${lastSpan}` } : undefined;
        return (
          <button key={d.index} type="button" data-sfx="none" className={`evc-day ${cls}`} style={span} disabled={!can && !d.claimed}
            onClick={() => { if (can) onLogin(); else uiSfx(); }} data-testid={can ? `event-login-${run.def.id}` : `event-day-${run.def.id}-${d.index}`}>
            <span className="evc-day-n">{fill(text.loginDay, { n: d.index + 1 })}</span>
            <RewardRow reward={d.reward} size={26} className="evc-day-rw" />
            {d.claimed && <span className="evc-day-stamp font-brush">{text.claimed}</span>}
            {can && <span className="evc-day-cta">{text.claim}</span>}
          </button>
        );
      })}
    </div>
  );
}

function ShopGoods({ run, onBuy, ro }: { run: EventRunView; onBuy: (g: EventGoodView) => void; ro?: boolean }) {
  const shop = run.shop!;
  const text = eventsTextOf();
  const coin = eventsData.weeklyCoin;
  // Xu tuần đổi vàng sang thứ Hai; xu lễ (def.coinGold) đổi vàng khi lễ hết.
  const weeklyCoin = run.repeat && coin && coin.item === shop.currency ? coin : null;
  const coinGold = weeklyCoin ? weeklyCoin.gold : run.def.coinGold ?? 0;
  return (
    <div className="evc-shop">
      <div className="evc-shop-head">
        <span className="font-brush text-[15px]">Đổi quà</span>
        <span className="evc-wallet" data-testid={`event-wallet-${run.def.id}`} title={currencyName(run.def)}>
          <ItemIcon item={shop.currency} size={18} />
          <span className="text-[11px] font-bold text-muted">{currencyName(run.def)}</span>
          <b className="num">{short(shop.have)}</b>
        </span>
      </div>
      {coinGold > 0 && (
        <p className="evc-coin-note" data-testid={`event-coin-note-${run.def.id}`}>
          {weeklyCoin ? 'Sang thứ Hai' : 'Hết lễ'}, xu dư tự đổi thành vàng qua thư: mỗi xu <b className="num">{short(coinGold)}</b> vàng.
          {shop.have > 0 && <> Hiện có <b className="num">{short(shop.have)}</b> xu, tương đương <b className="num">{short(shop.have * coinGold)}</b> vàng.</>}
        </p>
      )}
      <div className="evc-goods">
        {shop.goods.map(g => {
          const out = g.left <= 0;
          const off = out || !g.canPay || !run.live || !!ro;
          const price = g.good.cost[0];
          const first = g.resolved[0];
          const name = featuredName(run.urLocked ? null : run.featured, g.good.featuredShards) ?? (first ? itemDef(first.item).name : g.good.id);
          return (
            <div key={g.good.id} className={`paper-well evc-good ${out ? 'is-out' : ''}`}>
              <span className="evc-good-icon">
                {g.resolved.map(r => <ItemIcon key={r.item} item={r.item} qty={r.qty} size={40} showQty />)}
              </span>
              <span className="evc-good-name">{name}</span>
              <span className="evc-good-left">Còn <b className="num">{g.left}</b>/{g.good.limit}</span>
              <Button tone={off ? 'dark' : 'gold'} size="sm" sfx="none" block className="evc-buy" onClick={() => onBuy(g)}
                data-testid={`event-buy-${run.def.id}-${g.good.id}`} data-off={off || undefined}>
                {out ? text.soldOut : price ? <><ItemIcon item={price.item} size={15} /><span className="num">{short(price.qty)}</span></> : text.buy}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BoostBoard({ boosts, big }: { boosts: readonly EventBoost[]; big: boolean }) {
  return (
    <div className={big ? `evc-boost-board ${boosts.length > 2 ? 'is-grid' : ''}` : 'evc-boost-line'}>
      {big && <span className="evc-boost-seal font-brush">Tăng thưởng</span>}
      {boosts.map((b, i) => <span key={i} className={`evc-boost ${big ? 'is-big' : ''}`}>{boostLabel(b)}</span>)}
    </div>
  );
}

function Rules({ def }: { def: EventDef }) {
  if (!def.points) return null;
  return (
    <div className="evc-rules">
      <span className="evc-rules-h">{eventsTextOf().rulesHead}</span>
      {def.points.rules.map((r, i) => (
        <span key={i} className="evc-rule">{ruleLabel(r.event, r.filter)} <b className="num text-son-deep">+{r.points}</b></span>
      ))}
    </div>
  );
}

// Thẻ
export interface EventGo { label: string; go: () => void }

export interface EventCardProps {
  run: EventRunView;
  now: number;
  open: boolean;
  /** Tính năng chưa mở: thẻ vẫn hiện, mọi nút báo khóa. */
  locked?: boolean;
  /** false: ẩn đồng hồ còn lại ở đầu thẻ (thẻ trong nhóm "Tuần này" dùng đồng hồ chung của nhóm). */
  clock?: boolean;
  go: EventGo | null;
  onToggle: () => void;
  onClaim: (m: EventMilestoneView) => void;
  onLogin: () => void;
  onBuy: (g: EventGoodView) => void;
  /** Nhận bước Nhập Môn index (event_claim step). */
  onChainClaim?: (index: number) => void;
  /** Đích nút Đi tới của bước Nhập Môn (step.goto). */
  chainGo?: (goto: string | undefined) => ChainGo | null;
}

type Part = 'boostBig' | 'boost' | 'points' | 'road' | 'login' | 'shop' | 'rules';
// Ghép: mọi loại đều có đủ khối (khối không có dữ liệu tự trả null). Trước đây kind points thiếu login, shop nên lễ
// Halloween, Ngày Độc Thân không hiện quà đăng nhập và cửa hàng xu.
const ORDER: Record<EventKind, Part[]> = {
  points: ['points', 'login', 'shop', 'rules', 'boost'],
  milestone: ['road', 'login', 'shop', 'rules', 'boost'],
  login: ['login', 'shop', 'points', 'rules', 'boost'],
  shop: ['boost', 'shop', 'login', 'points', 'rules'],
  double: ['boostBig', 'points', 'login', 'shop', 'rules'],
  loto: ['points', 'login', 'shop', 'rules', 'boost'],
  ca_ngua: ['login', 'shop', 'boost'],
  ghep_tranh: ['points', 'login', 'shop', 'rules', 'boost']
};

export function EventCard({ run, now, open, locked, clock = true, go, onToggle, onClaim, onLogin, onBuy, onChainClaim, chainGo }: EventCardProps) {
  const def = run.def;
  const t = eventText(def, run.featured);
  const text = eventsTextOf();
  const boosts = run.live ? run.boosts : [];
  const big = def.kind === 'double' && boosts.length > 0;
  // Tính năng của sự kiện chưa mở (run.locked "Mở ở ải 75"): thẻ mờ, dấu mở khóa, chỉ xem, không nút nhận, không Đi tới.
  const ro = !!run.locked;

  const part = (p: Part): ReactNode => {
    switch (p) {
      case 'boostBig': return boosts.length > 0 ? <BoostBoard key={p} boosts={boosts} big /> : null;
      case 'boost': return boosts.length > 0 ? <BoostBoard key={p} boosts={boosts} big={false} /> : null;
      case 'points':
        return run.milestones.length > 0 ? (
          <div key={p} className="evc-sec"><PointsBar run={run} /><MilestoneRows run={run} onClaim={onClaim} ro={ro} /></div>
        ) : null;
      case 'road':
        return run.milestones.length > 0 ? (
          <div key={p} className="evc-sec"><PointsBar run={run} track={false} /><MilestoneRoad run={run} onClaim={onClaim} ro={ro} /></div>
        ) : null;
      case 'login': return run.login && run.live ? <div key={p} className="evc-sec"><LoginGrid run={run} onLogin={onLogin} ro={ro} /></div> : null;
      case 'shop': return run.shop && run.live ? <div key={p} className="evc-sec"><ShopGoods run={run} onBuy={onBuy} ro={ro} /></div> : null;
      case 'rules': return run.live ? <Rules key={p} def={def} /> : null;
    }
  };

  return (
    // Thẻ có quà chờ nhận (chấm đỏ) thì viền thở.
    <div className={`panel evc evc-k-${def.kind} ${run.live ? '' : 'is-ended'} ${open ? 'is-open' : ''} ${locked ? 'is-locked' : ''} ${ro ? 'is-gated' : ''} ${run.claimable > 0 && !ro ? 'evc-hot fx-breathe' : ''}`}
      data-testid={`event-${def.id}`} data-kind={def.kind} data-live={run.live || undefined} data-open={open || undefined}
      data-locked={ro || undefined}>
      <button type="button" className="evc-head" data-sfx="none" onClick={() => { uiSfx(); onToggle(); }} data-testid={`event-head-${def.id}`} aria-expanded={open}>
        <Banner def={def} dim={!run.live} ur={run.chain ? run.featured : null} hero={run.featured}>
          {(clock || !run.live) && (
            <span className={`evc-time ${run.live ? '' : 'is-ended'}`}>
              {run.live ? fill(text.endsIn, { time: eventClock(run.endAt - now) }) : text.ended}
            </span>
          )}
          {big && !open && !ro && <span className="evc-boost-flag font-brush">{boostLabel(boosts[0]!)}</span>}
          {ro && <span className="evc-lockstamp font-brush" data-testid={`event-locked-${def.id}`}>{run.locked}</span>}
          <RedDot on={run.claimable > 0 && !ro} className="right-1.5 top-1.5" testId={`event-dot-${def.id}`} />
        </Banner>
        <span className="evc-sub">
          <span className="min-w-0 flex-1">{t.desc}</span>
          {run.claimable > 0 && !ro && <span className="evc-count num">{run.claimable} quà</span>}
          <span className={`evc-chev ${open ? 'is-open' : ''}`} aria-hidden />
        </span>
      </button>
      {open && (
        <div className="paper evc-body animate-rise">
          {run.chain && (
            <div className="evc-sec">
              <LaunchChain run={run} live={run.live} locked={locked || ro} rule={ruleLabel} goOf={g => chainGo?.(g) ?? null}
                onClaim={i => onChainClaim?.(i)} />
            </div>
          )}
          {ro && <p className="evc-note evc-lock-note" data-testid={`event-locked-note-${def.id}`}>{lockedLabel(text.locked, run.locked!)}</p>}
          {!ro && def.boss && <EventBossPanel run={run} />}
          {ORDER[def.kind].map(part)}
          {!ro && run.live && isEventGameKind(def.kind) && (
            <Button tone="ngoc" size="md" block className="mt-1" onClick={() => useGame.getState().openEventGame(def.id)} data-testid={`event-play-${def.id}`}>
              {t2(`event_games.ui.open.${def.kind}`)}
            </Button>
          )}
          {!ro && def.board && <EventBoardPanel run={run} />}
          {!run.live && run.claimable === 0 && !ro && <p className="evc-note">Đã nhận hết quà của lượt này.</p>}
          {go && run.live && !ro && (
            <Button tone="ngoc" size="sm" block sfx="none" className="mt-2" onClick={() => { uiSfx(); go.go(); }} data-testid={`event-go-${def.id}`}>
              {text.goTo} {go.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Thẻ sự kiện sắp mở: mờ, chỉ banner, đồng hồ mở sau và câu giới thiệu. */
export function UpcomingCard({ def, startAt, now }: { def: EventDef; startAt: number; now: number }) {
  const t = eventText(def);
  return (
    <div className="panel evc is-upcoming" data-testid={`event-upcoming-${def.id}`}>
      <Banner def={def} dim>
        <span className="evc-time is-soon">{fill(eventsTextOf().startsIn, { time: eventClock(startAt - now) })}</span>
      </Banner>
      <span className="evc-sub"><span className="min-w-0 flex-1">{t.desc}</span></span>
    </div>
  );
}

/** Bảng chọn tướng của mốc có pick: chân dung từng tướng, tướng đã có thì ghi ra mảnh. */
export function EventPickModal({ heroes, owned, onClose, onPick }: {
  heroes: readonly string[]; owned: (id: string) => boolean; onClose: () => void; onPick: (id: string) => void;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const text = eventsTextOf();
  return (
    <Modal onClose={onClose} testId="event-pick">
      <div className="panel frame-corners evc-pickbox mt-3 px-2.5 pb-2.5 pt-6">
        <div className="ribbon">{text.pick}</div>
        <p className="evc-pick-hint">Chọn một tướng. Đã có tướng đó thì nhận mảnh như chiêu mộ trùng.</p>
        <div className="evc-pick-grid">
          {heroes.map(id => (
            <div key={id} className="evc-pick-item">
              <HeroCard heroId={id} size="grid" selected={sel === id} badge={owned(id) ? 'Đã có' : undefined}
                onClick={() => { uiSfx(); setSel(id); }} testId={`event-pick-${id}`} />
            </div>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-[1fr_2fr] gap-2">
          <Button sfx="back" onClick={onClose}>Đóng</Button>
          <Button tone={sel ? 'gold' : 'dark'} sfx="none" disabled={!sel} onClick={() => sel && onPick(sel)} data-testid="event-pick-ok">
            {sel ? `Nhận ${content.heroes[sel]?.name ?? sel}` : 'Chạm một tướng'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
