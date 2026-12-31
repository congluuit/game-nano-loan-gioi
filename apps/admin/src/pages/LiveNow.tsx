// Khối "Đang chạy lúc này" ở đầu trang Sự kiện: mỗi sự kiện đang chạy nói rõ nó làm gì (tăng thưởng, cách lấy điểm, mốc thưởng,
// cửa hàng, quà đăng nhập, banner chiêu mộ đi kèm) và các banner Chiêu Mộ đang mở (tướng nổi bật, tỷ lệ, bảo đảm, giá).
// Tính bằng chính hàm của game (activeEvents, resolveBanner, weeklyBannerAt) trên nội dung đã áp live:events (applyLiveEvents),
// nên thấy đúng như người chơi thấy, kể cả lớp cố định hằng tuần và Banner Tuần bị đè tay.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  activeEvents,
  applyLiveEvents,
  bannerOpen,
  defaultContent,
  eventFeaturedUr,
  resolveBanner,
  weeklyBannerAt,
  withFeatured,
  type ActiveEvent,
  type GameContent,
  type LiveConfig
} from '@nxt/core';
import {
  eventTextOf,
  eventsTextOf,
  heroes,
  isRepeatWeekly,
  isWeeklyEvent,
  items,
  shopById,
  shopTextOf,
  type BannerDef,
  type EventBoost,
  type EventPointRule
} from '@nxt/data';
import { eventImg, heroImg } from '../art';
import { fmtNum, fmtTime, itemName } from '../format';
import { ItemIcon, RewardChips } from '../ui';

const KIND_NAME: Record<string, string> = { points: 'Tích điểm', milestone: 'Mốc', shop: 'Cửa hàng', login: 'Đăng nhập', double: 'Tăng thưởng' };
const BANNER_KIND: Record<string, string> = { standard: 'Thường trực', limited: 'Giới hạn', faction: 'Phe', common: 'Thường', weekly: 'Banner Tuần' };

const eventName = (id: string) => eventTextOf(id).name || id;
const heroName = (id: string) => heroes[id]?.name ?? id;
const shopName = (id: string) => shopTextOf(id).name || id;
const pct = (x: number) => `${+(x * 100).toFixed(2)}%`;

function goodName(shop: string, good: string): string {
  const g = shopById[shop]?.pool.find(x => x.id === good);
  if (!g) return good;
  if (g.item) return `${itemName(g.item)} x${fmtNum(g.qty)}`;
  if (g.shard) return `Mảnh ${g.shard} ngẫu nhiên x${fmtNum(g.qty)}`;
  return good;
}

/** "còn 3 ngày 4 giờ", "còn 25 phút". */
function left(ms: number): string {
  if (ms <= 0) return 'đã hết';
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `còn ${d} ngày${h ? ` ${h} giờ` : ''}`;
  if (h > 0) return `còn ${h} giờ ${m % 60} phút`;
  return `còn ${m} phút`;
}

function boostText(b: EventBoost): string {
  const t = eventsTextOf();
  switch (b.kind) {
    case 'drop':
      return `Rơi đồ gấp ${b.mult} ${t.boostTargets?.[b.target] ?? b.target}`;
    case 'shop_discount':
      return `${shopName(b.shop)}: giảm thêm ${b.pct}%`;
    case 'shop_free_refresh':
      return `${shopName(b.shop)}: làm mới miễn phí ${b.count} lần`;
    case 'puzzle_reward':
      return `Thưởng câu đố trận pháp gấp ${b.mult}`;
    case 'points_mult':
      return `Điểm ${eventName(b.event)} gấp ${b.mult}`;
    case 'shop_extra':
      return `${shopName(b.shop)}: ${b.good ? goodName(b.shop, b.good) : 'mọi món có giới hạn'} thêm ${b.extra} suất mua mỗi kỳ`;
    case 'currency_mult':
      return `${itemName(b.item)} nhận gấp ${b.mult}`;
    case 'pet_nest':
      return `Ổ Linh Thú sinh Linh Thực gấp ${b.mult}`;
    case 'formation':
      return `${b.formation ?? 'Trận pháp của tuần'} mạnh thêm ${Math.round(b.pct * 100)}% trong trận PvE`;
  }
}

function ruleText(r: EventPointRule, content: GameContent): string {
  const t = eventsTextOf();
  const f = r.filter ?? {};
  let base = t.rules?.[r.event] ?? r.event;
  if (r.event === 'gacha_pulled' && typeof f['banner'] === 'string') base = `Mỗi lượt quay ${content.gacha.banners.find(b => b.id === f['banner'])?.name ?? f['banner']}`;
  else if (r.event === 'ticket_spent' && typeof f['item'] === 'string') base = `Mỗi ${itemName(f['item'])} đã dùng`;
  const rest = Object.entries(f).filter(([k]) => !(k === 'banner' && r.event === 'gacha_pulled') && !(k === 'item' && r.event === 'ticket_spent'));
  const extra = rest.length
    ? ` (${rest.map(([k, v]) => (k === 'first' && v === true ? 'lần đầu' : k === 'win' && v === true ? 'chỉ tính thắng' : `${k}: ${String(v)}`)).join(', ')})`
    : '';
  return `${base}${extra}`;
}

/** Điểm luật của sự kiện id đang được nhân (boost points_mult của sự kiện khác cùng chạy). */
function pointsMult(id: string, runs: ActiveEvent[]): number {
  let m = 1;
  for (const r of runs) for (const b of r.def.boosts ?? []) if (b.kind === 'points_mult' && b.event === id) m *= b.mult;
  return m;
}

function HeroTag({ id, note }: { id: string; note?: string }) {
  return (
    <span className="hero-tag">
      <img src={heroImg(id)} alt="" loading="lazy" onError={e => (e.currentTarget.style.visibility = 'hidden')} />
      <span>
        <b>{heroName(id)}</b>
        <small className="muted">
          {' '}
          {heroes[id]?.rarity ?? ''}
          {note ? `, ${note}` : ''}
        </small>
      </span>
    </span>
  );
}

function Block({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="ev-block" open={open}>
      <summary>{title}</summary>
      <div className="ev-block-body">{children}</div>
    </details>
  );
}

function scheduleLabel(r: ActiveEvent, content: GameContent): string {
  if (isRepeatWeekly(r.def)) return 'Hằng tuần (lớp cố định)';
  if (isWeeklyEvent(r.def)) return content.events.weekly.rotation.includes(r.def.id) ? 'Sự kiện xoay của tuần' : 'Theo tuần';
  return 'Theo ngày cố định';
}

function EventCard({ r, runs, content, now }: { r: ActiveEvent; runs: ActiveEvent[]; content: GameContent; now: number }) {
  const def = r.def;
  const text = eventTextOf(def.id, def);
  const img = eventImg(def.id);
  const featured = eventFeaturedUr(r, content);
  const mult = pointsMult(def.id, runs);
  const banner = def.banner ? content.gacha.banners.find(b => b.id === def.banner) : undefined;
  const ms = def.points?.milestones ?? [];
  const currency = def.shop?.currency;
  return (
    <article className="ev-card">
      <div className="ev-head">
        {img ? <img className="ev-art" src={img} alt="" loading="lazy" onError={e => (e.currentTarget.style.display = 'none')} /> : null}
        <div className="ev-title">
          <h3>
            {text.name} <span className="tag">{KIND_NAME[def.kind] ?? def.kind}</span>
            {def.serverOnly && <span className="tag warn">Chỉ server cộng điểm</span>}
          </h3>
          <div className="muted small">
            {scheduleLabel(r, content)}. {fmtTime(r.startAt)} tới {fmtTime(r.endAt)}, <b>{left(r.endAt - now)}</b>
          </div>
          <div className="mono muted small">
            {def.id} | lượt {r.run}
          </div>
          {text.desc && <p className="ev-desc">{text.desc}</p>}
        </div>
      </div>

      {(def.boosts?.length ?? 0) > 0 && (
        <div className="ev-section">
          <h4>Tăng thưởng đang bật</h4>
          <ul className="ev-list">
            {def.boosts!.map((b, i) => (
              <li key={i}>{boostText(b)}</li>
            ))}
          </ul>
        </div>
      )}

      {(banner || def.hero || featured) && (
        <div className="ev-section">
          <h4>Chiêu mộ đi kèm</h4>
          <div className="row">
            {banner && (
              <span>
                {/^banner/i.test(banner.name) ? '' : 'Banner '}
                <b>{banner.name}</b> <small className="mono muted">{banner.id}</small>
              </span>
            )}
            {def.hero && <HeroTag id={def.hero} note="tướng ra mắt" />}
            {featured && <HeroTag id={featured} note="UR nổi bật tuần này, mốc và món tặng mảnh tướng này" />}
          </div>
        </div>
      )}

      {def.points && (
        <Block title={`Cách lấy điểm${mult > 1 ? ` (đang gấp ${mult})` : ''}`} open>
          <ul className="ev-list">
            {def.points.rules.map((x, i) => (
              <li key={i}>
                {ruleText(x, content)}: <b>+{fmtNum(x.points * mult)}</b> điểm{mult > 1 ? <span className="muted"> (gốc {fmtNum(x.points)})</span> : null}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {ms.length > 0 && (
        <Block title={`Mốc thưởng: ${ms.length} mốc, tới ${fmtNum(ms[ms.length - 1]!.at)} điểm`}>
          <div className="table-wrap">
            <table className="table ev-table">
              <tbody>
                {ms.map((m, i) => (
                  <tr key={i}>
                    <td className="nowrap">
                      <b>{fmtNum(m.at)}</b> điểm
                    </td>
                    <td>
                      <RewardChips value={withFeatured(m.reward, m.featuredShards, featured)} size={24} />
                      {m.featuredShards && !featured ? <small className="muted"> cộng {m.featuredShards} mảnh UR nổi bật (tuần này chưa có Banner Tuần)</small> : null}
                      {m.pick && (
                        <div className="row small">
                          <span className="muted">Chọn một tướng:</span>
                          {m.pick.map(h => (
                            <HeroTag key={h} id={h} />
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
      )}

      {def.login && def.login.length > 0 && (
        <Block title={`Quà đăng nhập: ${def.login.length} ngày`}>
          <div className="table-wrap">
            <table className="table ev-table">
              <tbody>
                {def.login.map((rw, i) => (
                  <tr key={i}>
                    <td className="nowrap">Ngày {i + 1}</td>
                    <td>
                      <RewardChips value={rw} size={24} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
      )}

      {def.shop && (
        <Block title={`Cửa hàng: ${def.shop.goods.length} món, trả bằng ${eventTextOf(def.id).currency || itemName(currency!)}`}>
          <div className="table-wrap">
            <table className="table ev-table">
              <thead>
                <tr>
                  <th>Nhận</th>
                  <th>Giá</th>
                  <th>Lượt mỗi lượt chạy</th>
                </tr>
              </thead>
              <tbody>
                {def.shop.goods.map(g => (
                  <tr key={g.id}>
                    <td>
                      <RewardChips value={withFeatured(g.reward, g.featuredShards, featured)} size={24} />
                    </td>
                    <td>
                      <RewardChips value={g.cost} size={24} />
                    </td>
                    <td>{g.limit || 'không giới hạn'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>
      )}
    </article>
  );
}

function BannerRow({ b, content, now, runs }: { b: BannerDef; content: GameContent; now: number; runs: ActiveEvent[] }) {
  const wk = b.kind === 'weekly' ? weeklyBannerAt(now, content) : null;
  const tied = runs.filter(r => r.def.banner === b.id || r.def.points?.rules.some(x => x.filter?.['banner'] === b.id));
  const rates = (['R', 'SR', 'SSR', 'UR'] as const).filter(k => (b.rates[k] ?? 0) > 0);
  return (
    <tr>
      <td>
        <b>{b.name}</b> <span className="tag">{BANNER_KIND[b.kind] ?? b.kind}</span>
        <div className="mono muted small">{b.id}</div>
        {b.end && <div className="small">Hết {fmtTime(Date.parse(b.end))}, {left(Date.parse(b.end) - now)}</div>}
        {tied.length > 0 && <div className="small muted">Sự kiện tính lượt quay: {tied.map(r => eventTextOf(r.def.id, r.def).name).join(', ')}</div>}
      </td>
      <td>
        <div className="stack tight">
          {b.kind === 'weekly' && wk && (
            <>
              <HeroTag id={wk.ur} note="UR nổi bật" />
              <HeroTag id={wk.ssr} note="SSR tăng tỷ lệ" />
              {wk.overridden && <span className="tag warn">Tuần này admin đè tay</span>}
            </>
          )}
          {b.kind === 'limited' && b.featured && <HeroTag id={b.featured} note={`chiếm ${pct(b.featuredShare ?? 0)} số SSR ra`} />}
          {b.kind !== 'weekly' && b.kind !== 'limited' && <span className="muted">Không có tướng nổi bật</span>}
          {b.kind === 'weekly' && b.featuredShare ? <small className="muted">Tướng nổi bật chiếm {pct(b.featuredShare)} số ra cùng bậc</small> : null}
        </div>
      </td>
      <td className="small">
        {rates.map(k => (
          <div key={k}>
            {k} {pct(b.rates[k] ?? 0)}
          </div>
        ))}
      </td>
      <td className="small">
        {b.srEvery ? <div>SR trở lên mỗi {b.srEvery} lượt</div> : null}
        {b.ssrPity ? <div>Chắc SSR ở lượt {b.ssrPity}{b.softFrom ? `, tăng dần từ lượt ${b.softFrom}` : ''}</div> : null}
        {b.urPity ? <div>Chắc UR ở lượt {b.urPity}{b.urSoftFrom ? `, tăng dần từ lượt ${b.urSoftFrom}` : ''}</div> : null}
        {b.pityGroup ? <div className="muted">Nhóm pity {b.pityGroup}</div> : <div className="muted">Không có pity</div>}
        {b.wish && <div className="muted">Tích Ước Nguyện</div>}
      </td>
      <td className="small">
        <div className="row">
          <ItemIcon id={b.cost.ticket} size={24} />
          <span>1 {itemName(b.cost.ticket)}</span>
        </div>
        {b.cost.gem ? <div>hoặc {fmtNum(b.cost.gem)} {items['kimcuong']?.name ?? 'kim cương'}</div> : null}
        {b.freeDaily ? <div>Miễn phí {b.freeDaily} lượt mỗi ngày</div> : null}
      </td>
    </tr>
  );
}

export function LiveNow({ live }: { live: LiveConfig }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const content = useMemo(() => applyLiveEvents(defaultContent(), live.events), [live.events]);
  const runs = activeEvents(now, content);
  const wk = weeklyBannerAt(now, content);
  const banners = content.gacha.banners
    .filter(b => bannerOpen(b, now) && (b.kind !== 'weekly' || wk))
    .map(b => resolveBanner(b, now, content));

  return (
    <section className="card">
      <div className="row spread">
        <div>
          <h2>Đang chạy lúc này</h2>
          <small className="muted">
            {runs.length} sự kiện, {banners.length} banner chiêu mộ đang mở. Tính như game thấy, từ dữ liệu cộng live:events. Giờ VN {fmtTime(now)}.
          </small>
        </div>
        <a className="btn" href="#weekly">
          Lịch 10 tuần tới
        </a>
      </div>
      {runs.length === 0 && <p className="muted">Không có sự kiện nào đang chạy.</p>}
      <div className="ev-grid">
        {runs.map(r => (
          <EventCard key={r.run} r={r} runs={runs} content={content} now={now} />
        ))}
      </div>

      <h3 className="ev-banners-head">Chiêu Mộ đang mở</h3>
      <div className="table-wrap">
        <table className="table ev-banners">
          <thead>
            <tr>
              <th>Banner</th>
              <th>Tướng nổi bật</th>
              <th>Tỷ lệ</th>
              <th>Bảo đảm</th>
              <th>Giá một lượt</th>
            </tr>
          </thead>
          <tbody>
            {banners.map(b => (
              <BannerRow key={b.id} b={b} content={content} now={now} runs={runs} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
