// Popup nhận thưởng (mục 10 ưu tiên 4): màn phía sau tắt xuống nền mực, mảng giấy mép rách quét ngang từ trái
// (InkSweep), cảnh vẽ nhỏ ở góc trên trái (trăng thở, cành tùng, lá rơi), chữ "Nhận thưởng" thư pháp dập hai dòng lệch nhau,
// ô thưởng bật lần lượt cách 50 ms từ nhỏ phóng ra. Không có nút Nhận: chạm chỗ trống hoặc phím Escape đóng, giấy rút về trái.
// Thưởng đã được cộng vào state trước khi hiện; popup chỉ hiển thị.
// Khi đóng, mỗi ô nhấc khỏi giấy và bay về chỗ của nó (reward-fly.ts): tiền
// tệ về viên tiền ở đỉnh màn, món khác về nút Tướng hoặc mép dưới rồi mờ; viên đích nảy một nhịp. Tắt chuyển động thì đóng như cũ.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { EquipState } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { EQUIP_RARITIES, itemDef } from '@nxt/data';
import { useGame } from '../store';
import { ItemIcon } from './ItemIcon';
import { EquipCard, equipName, rarityName } from './EquipCard';
import { InkSweep, StampText, useInkClose, useStillMotion } from './InkSweep';
import { fmt, uiSfx } from './kit';
import { openItemDetail } from './itemDetailStore';
import { flyRewards, sourcesFromCells } from './reward-fly';
import './reward.css';
import { assetUrl } from '../../assets/url';

export interface RewardPopupProps {
  /** Thưởng đã cộng vào state; popup chỉ hiển thị. Rỗng thì không hiện. */
  reward: Reward;
  /** Id món trang bị mới nhận (CommandResult.equips), đã vào kho: hiện sau các vật phẩm bằng EquipCard. Có món thì popup hiện cả khi reward rỗng. */
  equips?: string[];
  title?: string;
  /** Dòng chú thích nhỏ trong ngoặc dưới lưới (việc tự động đi kèm, ví dụ tự phân tách). */
  note?: string;
  /** Chạm chỗ trống hoặc Escape, gọi sau khi giấy đã rút về. */
  onClose: () => void;
}

/** Mỗi ô bật lên cách nhau chừng này (luật 3). */
const STAGGER_MS = 50;
/** Ô đầu bật khi giấy đã quét được quá nửa. */
const FIRST_MS = 150;
/** Quá chừng này ô thì các ô sau bật cùng nhịp ô cuối, không bắt chờ. */
const STAGGER_CAP = 16;
/** Từ 12 món trở lên lưới cuộn trong dải giấy. */
const SCROLL_FROM = 12;
/** Chạm trong khoảng này sau khi mở không đóng (tránh chạm đúp từ nút vừa bấm). */
const GUARD_MS = 260;
const CORNER_SRC = assetUrl('/ui/ux/popup/corner.webp');

/** Hạng 1 đến 5 của phẩm trang bị, khớp lớp rarity-N của ô thưởng (màu tên món). */
const equipRank = (eq: EquipState) => EQUIP_RARITIES.indexOf(eq.rarity) + 1;

export function RewardPopup({ reward, equips = [], title = 'Nhận thưởng', note, onClose }: RewardPopupProps) {
  const equipment = useGame(s => s.state.equipment);
  const gear = useMemo(() => equips.flatMap(id => (equipment[id] ? [{ id, eq: equipment[id]! }] : [])), [equips, equipment]);
  if (reward.length === 0 && gear.length === 0) return null;
  return <RewardPopupInner reward={reward} gear={gear} title={title} note={note} onClose={onClose} />;
}

function RewardPopupInner({ reward, gear, title, note, onClose }: Omit<RewardPopupProps, 'equips'> & { title: string; gear: { id: string; eq: EquipState }[] }) {
  const n = reward.length + gear.length;
  const cols = n >= 4 ? 4 : n;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(n >= SCROLL_FROM);
  const [closing, closeInk] = useInkClose();
  const still = useStillMotion();
  const flown = useRef(false);
  /** Đóng: gom vị trí các ô đang thấy trước khi giấy rút, cho bay về đích, rồi rút giấy như cũ. */
  const close = useCallback(() => {
    if (!flown.current && !still) {
      flown.current = true;
      void flyRewards(sourcesFromCells(scrollRef.current));
    }
    closeInk();
  }, [closeInk, still]);
  const opened = useRef(performance.now());
  const [corner, setCorner] = useState(true);

  // Âm nhận thưởng lúc mở; Escape đóng.
  useEffect(() => {
    uiSfx('reward');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // Có cuộn thật hay không (phụ thuộc chiều cao màn), để bật vệt mờ đáy lưới.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => setScrollable(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);

  const tap = () => { if (performance.now() - opened.current > GUARD_MS) close(); };
  const delay = (i: number) => `${FIRST_MS + Math.min(i, STAGGER_CAP) * STAGGER_MS}ms`;
  // Tiêu đề hai dòng lệch nhau: chữ đầu một dòng, phần còn lại dòng sau.
  const [t1, ...rest] = title.split(' ');
  const t2 = rest.join(' ');
  const keep = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className={`rw-veil ${closing ? 'is-closing' : ''} ${still ? 'is-still' : ''}`} onClick={tap} data-testid="reward-popup"
      role="dialog" aria-modal="true" aria-label={title}>
      <div className="rw-stage">
        {corner && (
          <div className="rw-corner" aria-hidden>
            <span className="rw-moon-halo" />
            <img src={CORNER_SRC} alt="" draggable={false} onError={() => setCorner(false)} />
            <span className="rw-leaf l1" /><span className="rw-leaf l2" /><span className="rw-leaf l3" />
          </div>
        )}
        <InkSweep open={!closing} onClosed={onClose} className="rw-band" still={still}>
          <div className={`rw-title ${t2 ? 'is-two' : ''}`} aria-hidden>
            <StampText delay={190} className="rw-t1">{t1}</StampText>
            {t2 && <StampText delay={250} className="rw-t2">{t2}</StampText>}
          </div>
          <div className="rw-sub">{n === 1 ? 'Bạn nhận được' : `Bạn nhận được ${n} món`}</div>
          <div ref={scrollRef} className={`rw-scroll no-scrollbar ${scrollable ? 'is-scrollable' : ''}`}>
            <div className={`rw-grid cols-${cols}`} data-count={n}>
              {reward.map((r, i) => {
                const def = itemDef(r.item);
                return (
                  <div key={`${r.item}-${i}`} className={`rw-cell rarity-${def.rarity}`} style={{ animationDelay: delay(i) }}
                    onClick={e => { keep(e); openItemDetail(r.item, r.qty); }} data-testid={`reward-item-${r.item}`} data-fly-item={r.item}>
                    <ItemIcon item={r.item} qty={r.qty} size={n === 1 ? 84 : 60} detail={false} />
                    <div className="rw-name">{def.name}</div>
                    <div className="rw-qty num">x{fmt(r.qty)}</div>
                  </div>
                );
              })}
              {gear.map(({ id, eq }, j) => (
                <div key={id} className={`rw-cell rarity-${equipRank(eq)}`} style={{ animationDelay: delay(reward.length + j) }}
                  onClick={keep} data-testid={`reward-equip-${id}`} data-fly-item="equip">
                  <EquipCard eq={eq} size={n === 1 ? 84 : 60} />
                  <div className="rw-name">{equipName(eq)}</div>
                  <div className="rw-qty num">{rarityName(eq)} T{eq.tier}</div>
                </div>
              ))}
            </div>
          </div>
          {note && <div className="rw-note">({note})</div>}
        </InkSweep>
      </div>
      <div className="rw-hint" data-testid="reward-hint">Chạm chỗ trống để đóng</div>
    </div>
  );
}
