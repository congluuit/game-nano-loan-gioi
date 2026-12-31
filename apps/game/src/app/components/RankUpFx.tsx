// Hiệu ứng lên hạng Đấu trường (gom về khuôn Ceremony ưu tiên 5).
// ui-arena chiếu ở màn kết quả khi arena_submit báo rankUp. Chạy trên nền lễ chung: chữ "Lên Hạng" dập rồi thu lên, khối
// nội dung hiện từ dưới mây gồm huy hiệu cũ (nhỏ, nhạt) qua mũi tên tới huy hiệu mới đóng dấu xuống (rung nhẹ, giọt mực,
// vòng enso), tên hạng bút lông, câu đùa lên hạng. Hạng càng cao càng nhiều giọt mực, từ Vàng thêm vòng son thứ hai.
// Huy hiệu đọc từ public/ui/arena/manifest.json (khóa rank_<id>, giá trị là đường dẫn ảnh hoặc manifest là mảng khóa thì
// /ui/arena/<khóa>.webp); chưa có ảnh thì vòng son có chữ tên hạng.
// Chạm trong lúc chiếu thì nhảy tới cảnh cuối, chạm lần nữa (hay chạm sau khi chiếu xong) thì đóng; autoClose (ms, tùy chọn)
// thì tự đóng. onDone gọi đúng một lần. Gọi arenaSfx.rankUp(chỉ số hạng mới) một lần, hẹn giờ để tiếng nện (rankHitAt) trùng lúc
// huy hiệu mới chạm giấy; chạm bỏ qua trước đó thì gọi ngay. Giữ props cũ nên BattleResult và arena-lab không phải đổi.
// DOM và CSS (ceremony.css cho khuôn, arena-fx.css phần rufx- cho huy hiệu). Giảm chuyển động: không dập, không giọt.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { arenaData, arenaRankName, arenaTextOf } from '@nxt/data';
import { arenaSfx, rankHitAt } from '../../audio/arena';
import { inkBlob, inkDrops } from './arenaInk';
import { Ceremony, CeremonyItem, CeremonySwap } from './Ceremony';
import './arena-fx.css';
import { assetUrl } from '../../assets/url';

export interface RankUpFxProps {
  /** Id hạng cũ và hạng mới (arenaData.ranks). */
  from: string;
  to: string;
  onDone: () => void;
  /** Tự đóng sau bấy nhiêu ms kể từ lúc bắt đầu chiếu; không ghi thì chờ chạm. */
  autoClose?: number;
}

/** Thời gian phần chiếu (ms), khớp CEREMONY_MS và arena-fx.css; sau đó giữ cảnh cuối chờ chạm. */
export const RANKUP_MS = { intro: 1500, reduced: 420, out: 260 } as const;

/** Lúc huy hiệu mới chạm giấy (ms, khớp rufx-stamp: khối nội dung hiện ở 1000, dấu rơi thêm 120 rồi chạm sau 220). */
const STAMP_AT = { full: 1340, reduced: 200 } as const;

/** Màu kim loại trầm theo hạng (không chói), dùng cho vòng huy hiệu thay thế, giọt mực và màu nhấn màn lễ. */
const RANK_TONE: Record<string, string> = {
  dong: '#a0663a',
  bac: '#8d918c',
  vang: '#b8892f',
  bachkim: '#6f9a93',
  kimcuong: '#5d7598',
  thienthu: '#a8402f'
};

let badgeMap: Promise<Record<string, string>> | null = null;

/** Đọc manifest huy hiệu một lần (rank_<id> tới đường dẫn ảnh). Lỗi hay rỗng thì trả bảng rỗng. */
function loadBadgeMap() {
  badgeMap ??= fetch(assetUrl('/ui/arena/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then((m: unknown) => {
      const out: Record<string, string> = {};
      if (Array.isArray(m)) for (const k of m) if (typeof k === 'string') out[k] = assetUrl(`/ui/arena/${k}.webp`);
      if (m && typeof m === 'object' && !Array.isArray(m)) {
        for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
          const src = typeof v === 'string' ? v : (v as { src?: string; file?: string } | null)?.src ?? (v as { file?: string } | null)?.file;
          if (typeof src === 'string') out[k] = assetUrl(src.startsWith('/') ? src : `/ui/arena/${src}`);
        }
      }
      return out;
    })
    .catch(() => ({}));
  return badgeMap;
}

const loadImage = (src: string) => new Promise<void>(res => { const im = new Image(); im.onload = im.onerror = () => res(); im.src = src; });

/** Nạp sẵn manifest và ảnh huy hiệu (màn Đấu trường gọi khi mở để hiệu ứng không phải chờ). */
export async function preloadRankBadges() {
  const m = await loadBadgeMap();
  await Promise.all(Object.values(m).map(loadImage));
  return m;
}

const RING_OUT = inkBlob(41, 50, 50, 47, 0.05, 22);
const RING_IN = inkBlob(57, 50, 50, 38.5, 0.04, 20);


function Badge({ id, src }: { id: string; src?: string }) {
  if (src) return <div className="rufx-badge"><img src={src} alt="" draggable={false} /></div>;
  const name = arenaRankName(id);
  const words = name.split(' ');
  const two = words.length > 1 && name.length > 5;
  return (
    <div className="rufx-badge" style={{ '--ru-c': RANK_TONE[id] ?? '#a8402f' } as CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="rufx-fb-disc" cx="50" cy="50" r="40" />
        <path className="rufx-fb-ring" d={`${RING_OUT} ${RING_IN}`} fillRule="evenodd" />
        <circle className="rufx-fb-rim" cx="50" cy="50" r="33" />
        {two ? (
          <>
            <text className="rufx-fb-text" x="50" y="40" fontSize="15">{words[0]}</text>
            <text className="rufx-fb-text" x="50" y="60" fontSize="15">{words.slice(1).join(' ')}</text>
          </>
        ) : (
          <text className="rufx-fb-text" x="50" y="51" fontSize="21">{name}</text>
        )}
      </svg>
    </div>
  );
}

export function RankUpFx({ from, to, onDone, autoClose }: RankUpFxProps) {
  const [badges, setBadges] = useState<Record<string, string> | null>(null);
  const idx = Math.max(0, arenaData.ranks.findIndex(r => r.id === to));
  const tone = RANK_TONE[to] ?? '#a8402f';
  const lines = arenaTextOf().rankUp;
  const line = lines.length ? lines[idx % lines.length] : '';
  const drops = inkDrops(idx * 17 + 5, 8 + idx * 2);

  // Chờ manifest huy hiệu (tối đa 500 ms, và ảnh tối đa 500 ms nữa) rồi mới bắt đầu chiếu để huy hiệu không đổi giữa chừng.
  useEffect(() => {
    let alive = true;
    const timeout = <T,>(p: Promise<T>, v: T) => Promise.race([p, new Promise<T>(r => window.setTimeout(() => r(v), 500))]);
    void timeout(loadBadgeMap(), {} as Record<string, string>).then(async m => {
      const srcs = [m[`rank_${from}`], m[`rank_${to}`]].filter((s): s is string => !!s);
      await timeout(Promise.all(srcs.map(loadImage)), []);
      if (alive) setBadges(m);
    });
    return () => { alive = false; };
  }, []);

  if (!badges) return <div className="rufx-wait" data-testid="rank-up-fx" data-rank={to} />;
  // Tiếng lên hạng có trống dồn trước tiếng nện (rankHitAt, từ Vàng): gọi sớm hơn lúc dấu chạm giấy đúng khoảng đó.
  const lead = rankHitAt(idx) * 1000;
  const name = arenaRankName(to);
  return (
    <Ceremony title="Lên Hạng" accent={tone} onDone={onDone} autoClose={autoClose} ariaLabel={`Lên hạng ${name}`}
      testId="rank-up-fx" data={{ rank: to }} style={{ '--ru-c': tone } as CSSProperties}
      cues={[{ at: Math.max(0, STAMP_AT.full - lead), reducedAt: Math.max(0, STAMP_AT.reduced - lead), run: () => arenaSfx.rankUp(idx) }]}
      content={
        <>
          <CeremonyItem i={0}>
            <CeremonySwap
              from={<div className="rufx-old"><Badge id={from} src={badges[`rank_${from}`]} /></div>}
              to={
                <div className="rufx-new">
                  <div className="rufx-new-badge"><Badge id={to} src={badges[`rank_${to}`]} /></div>
                  <svg className="rufx-ring" viewBox="0 0 100 100" aria-hidden>
                    <circle className="r1" cx="50" cy="50" r="46" pathLength={100} />
                    {idx >= 2 && <circle className="r2" cx="50" cy="50" r="42" pathLength={100} />}
                  </svg>
                  {drops.map((p, i) => (
                    <i key={i} className="rufx-drop" style={{ '--a': `${p.a}deg`, '--d': p.d, '--s': p.s, '--t': p.t } as CSSProperties} />
                  ))}
                </div>
              } />
          </CeremonyItem>
          <CeremonyItem i={1}>
            <div className={`rufx-name title-brush brush-xl${idx === arenaData.ranks.length - 1 ? ' is-top' : ''}`}>{name}</div>
          </CeremonyItem>
          {line && <CeremonyItem i={2}><div className="rufx-line">{line}</div></CeremonyItem>}
        </>
      } />
  );
}
