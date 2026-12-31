// Thẻ đối thủ Đấu trường và huy hiệu dải dùng chung cho màn Đấu trường, khung kết quả (bậc thang).
// Thẻ: số hạng của ghế bút lông lớn bên trái, tên, dấu Người chơi khi kind 'player', lực chiến so với ta bằng chữ và màu
// (yếu hơn ngọc, ngang ngà, mạnh hơn son; không mũi tên hay icon ký tự), 5 chân dung đội, nút Khiêu chiến, dòng "Thắng thì ngồi
// hạng N, leo M hạng"; ô cuối là nhảy cóc: viền son, nhãn jump.label và thưởng thêm (arenaData.seats.jump), câu đối thủ nói.
// Huy hiệu dải: ảnh của art-arena (public/ui/arena/manifest.json, khóa rank_<id>; id dải trùng id hạng cũ); chưa có hay lỗi thì
// dấu chữ tên dải trong vòng son. Lớp CSS ở screens/arena.css (tiền tố ar-).
// Nhớ hạng lúc khiêu chiến (noteArenaStart, arenaStartOf): màn Đấu trường và khung kết quả (Khiêu chiến tiếp) ghi hạng, kỷ lục
// trước trận để khung kết quả so với hạng sau trận mà không cần meta riêng.
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { arenaData, arenaRankName, arenaTextOf, seatBand, seatBandIndex } from '@nxt/data';
import type { ArenaBandDef, ArenaSeatFoe } from '@nxt/data';
import { Button, fmt, Portrait, FitText, short } from './ui';
import { ClimbTag } from './TicketTag';
import { ItemIcon } from './ItemIcon';
import { PowerNumber } from './PowerNumber';
import { PetBadge } from './pet/PetBadge';
import { MultiFoeRows } from './multi/MultiPanels';
import { HeroPortraitFrame } from './HeroFrame';
import { frameTierOfUnit, rarityOfUnit } from '../rarity';
import '../screens/arena.css';
import { assetMap, assetUrl } from '../../assets/url';

// Manifest huy hiệu: khóa rank_<id> tới đường dẫn ảnh. Đọc một lần, lỗi hay rỗng thì dùng dấu chữ.
let artPromise: Promise<Record<string, string>> | null = null;
function arenaArt(): Promise<Record<string, string>> {
  artPromise ??= fetch(assetUrl('/ui/arena/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then(j => (j && typeof j === 'object' ? assetMap(j as Record<string, unknown>) : {}))
    .catch(() => ({}));
  return artPromise;
}

/** Đường dẫn ảnh khóa key của manifest (rank_<id>, bg), chưa có thì null. */
export function useArenaArt(key: string): string | null {
  const [map, setMap] = useState<Record<string, string> | null>(null);
  useEffect(() => { let live = true; void arenaArt().then(m => { if (live) setMap(m); }); return () => { live = false; }; }, []);
  const src = map?.[key];
  return typeof src === 'string' && src ? src : null;
}

/** Đường dẫn ảnh huy hiệu hạng id, chưa có thì null. */
export const useRankArt = (id: string) => useArenaArt(`rank_${id}`);

/** Huy hiệu dải (hay hạng cũ) id cỡ size px: ảnh art-arena, không có thì tên bút lông trong vòng son. */
export function RankBadge({ id, size = 72, className = '', testId }: { id: string; size?: number; className?: string; testId?: string }) {
  const src = useRankArt(id);
  const [broken, setBroken] = useState<string | null>(null);
  const art = src && broken !== src ? src : null;
  const name = arenaRankName(id);
  const tier = Math.max(0, arenaData.ranks.findIndex(r => r.id === id));
  return (
    <span className={`ar-badge ${art ? '' : 'is-seal'} ${className}`} style={{ width: size, height: size, fontSize: size * 0.24 }}
      data-testid={testId} data-rank={id} data-tier={tier}>
      {art
        ? <img src={art} alt={name} width={size} height={size} draggable={false} decoding="async" onError={() => setBroken(art)} />
        : <span className="ar-seal font-brush">{name}</span>}
    </span>
  );
}

/** Số hạng để hiện: 0 (chưa vào) là "Ngoài bảng". */
export const seatLabel = (rank: number) => (rank > 0 ? fmt(rank) : 'Ngoài bảng');

/** Hạng coi như số để so: 0 (chưa vào, ngoài bảng) đứng sau mọi ghế. */
export const seatNum = (rank: number) => (rank > 0 ? rank : arenaData.seats.size + 1);

/**
 * Vị trí trong dải của hạng rank: pct là phần đã leo trong dải (dải cao nhất thì đầy), next là dải kế, need là số hạng còn phải
 * leo để vào dải kế (0 khi ở dải cao nhất). Ngoài bảng thì need tính tới ghế cuối bảng.
 */
export function bandProgress(rank: number): { band: ArenaBandDef; next: ArenaBandDef | null; need: number; pct: number } {
  const bands = arenaData.seats.bands;
  const i = seatBandIndex(rank);
  const band = seatBand(rank);
  const next = i > 0 ? bands[i - 1]! : null;
  if (!next) return { band, next, need: 0, pct: 1 };
  const r = seatNum(rank);
  const need = Math.max(1, r - next.maxRank);
  // Dải ngoài bảng không có đáy: thanh coi như mới chớm.
  if (!(band.maxRank > 0)) return { band, next, need, pct: 0.04 };
  const span = band.maxRank - next.maxRank;
  return { band, next, need, pct: Math.min(1, Math.max(0.04, (band.maxRank - r + 1) / span)) };
}

/** So lực chiến đối thủ với ta: chữ và lớp màu. Lệch dưới 5% là ngang. */
export function powerCompare(enemy: number, mine: number): { text: string; cls: string } {
  if (!(mine > 0)) return { text: '', cls: '' };
  const pct = Math.round((enemy / mine - 1) * 100);
  if (Math.abs(pct) < 5) return { text: 'ngang ta', cls: 'is-even' };
  return pct < 0 ? { text: `yếu hơn ta ${-pct}%`, cls: 'is-weak' } : { text: `mạnh hơn ta ${pct}%`, cls: 'is-strong' };
}

// Hạng lúc khiêu chiến

export interface ArenaStart { rank: number; bestRank: number; at: number }
let started: ArenaStart | null = null;

/** Ghi hạng, kỷ lục trước trận (gọi ngay trước startArena). */
export function noteArenaStart(rank: number, bestRank: number) { started = { rank, bestRank, at: Date.now() }; }

/** Hạng trước trận đã ghi (null nếu chưa ghi hay đã quá một giờ). */
export function arenaStartOf(): ArenaStart | null {
  return started && Date.now() - started.at < 3600000 ? started : null;
}

// Thẻ

export interface OpponentCardProps {
  foe: ArenaSeatFoe;
  /** Hạng của ta (0 là ngoài bảng). */
  myRank: number;
  /** Lực chiến đội tấn công của ta (ArenaView.power). */
  power: number;
  /** Ô cuối của bộ (nhảy cóc). */
  jump: boolean;
  /** Bấm được Khiêu chiến (ArenaView.canFight); false thì nút xám nhưng vẫn bấm để Arena báo lý do. */
  ready: boolean;
  onFight: (slot: number) => void;
}

export function OpponentCard({ foe: o, myRank, power, jump, ready, onFight }: OpponentCardProps) {
  const text = arenaTextOf();
  const cmp = powerCompare(o.power, power);
  const climb = Math.max(0, seatNum(myRank) - o.rank);
  const bonus = arenaData.seats.jump;
  return (
    // Thẻ lật nhẹ khi hiện (Arena đổi key khi Làm mới nên thẻ mới lật lại), lệch nhịp theo ô.
    <div className={`ar-opp ar-opp-flip panel ${jump ? 'is-jump' : ''} ${o.kind === 'player' ? 'is-player' : ''}`} data-testid={`arena-opponent-${o.slot}`}
      data-power={o.power} data-rank={o.rank} data-kind={o.kind} style={{ '--slot': o.slot } as CSSProperties}>
      {jump && <span className="ar-jump-tag font-brush" data-testid={`arena-jump-${o.slot}`}>{text.jump.label}</span>}
      <div className="ar-opp-head">
        <span className="ar-opp-seat" data-testid={`arena-seat-${o.slot}`}>
          <span className="ar-opp-seat-k">Hạng</span>
          <b className="num">{fmt(o.rank)}</b>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <FitText className="ar-opp-name">{o.name}</FitText>
            {o.kind === 'player' && <span className="ar-real-tag is-inline" data-testid={`arena-real-${o.slot}`}>Người chơi</span>}
          </span>
          <span className="ar-opp-power">
            <PowerNumber value={o.power} size="sm" compact glyph="sword" target={false} className="is-foe" testId={`arena-power-${o.slot}`} />
            {cmp.text && <span className={`ar-cmp ${cmp.cls}`} data-testid={`arena-compare-${o.slot}`}>{cmp.text}</span>}
            {o.pet && <PetBadge pet={o.pet} size="sm" testId={`arena-pet-${o.slot}`} />}
          </span>
        </span>
      </div>
      <div className="ar-opp-body">
        <div className="ar-opp-team">
          {o.team.map(u => (
            <HeroPortraitFrame key={u.heroId} heroId={u.heroId} flip className="ar-opp-face hf-sm" frame={frameTierOfUnit(u)} rarity={rarityOfUnit(u)} />
          ))}
        </div>
        <div className="ar-opp-act">
          {/* Còn vé (đánh được) thì vệt sáng fx-shine của motion-kit lướt qua nút, lệch pha theo ô. */}
          <Button tone={ready ? 'son' : 'dark'} size="sm" sfx="none" onClick={() => onFight(o.slot)} data-testid={`arena-fight-${o.slot}`}
            className={ready ? 'fx-shine' : ''} style={ready ? { '--shine-delay': `${0.6 + o.slot * 0.5}s` } as CSSProperties : undefined}>
            Khiêu chiến<span data-testid={`arena-stake-${o.slot}`} className="contents"><ClimbTag n={fmt(climb)} /></span>
          </Button>
        </div>
      </div>
      {o.extra && <MultiFoeRows extra={o.extra} />}
      {jump && bonus.length > 0 && (
        <div className="ar-jump-bonus" data-testid={`arena-jump-bonus-${o.slot}`}>
          <span className="min-w-0 flex-1">{text.jump.hint}</span>
          {bonus.map(r => (
            <span key={r.item} className="ar-mail-cell"><ItemIcon item={r.item} size={18} /><span className="num">+{short(r.qty)}</span></span>
          ))}
        </div>
      )}
      {o.line && <div className="ar-opp-line" data-testid={`arena-line-${o.slot}`}>"{o.line}"</div>}
    </div>
  );
}
