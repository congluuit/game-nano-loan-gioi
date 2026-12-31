// Màn Cộng Hưởng Thiên Thư. Mở bằng openResonance của store (lối vào ở màn Tướng). Tông Giấy Mực
// Lớp riêng ở resonance.css (tiền tố rs-).
// Từ trên xuống: câu giới thiệu; biển khóa khi chưa mở; khung Năm Trụ (5 HeroCard kèm cấp, ô trống khi chưa đủ tướng) và cấp cộng
// hưởng (cấp thấp nhất Năm Trụ, chưa đủ trụ thì báo text.needPillars); lưới ô Cộng Hưởng: ô đang mở (tướng kèm cấp theo trụ và cấp
// lưu, nút Gỡ; ô trống bấm để đặt), ô khóa (mở ở chương X theo resonanceData.slots); khung luật ngắn. Bấm ô trống hay tướng trong ô
// mở bảng chọn (ResonancePicker) với các tướng trong view.candidates, chọn là đặt (resonance_set), có nút Gỡ khi ô có người.
// Dữ liệu: resonanceView(state, { now: gameNow(), content }) của @nxt/core; chữ resonanceTextOf, số ô resonanceData của @nxt/data.
// Lệnh resonance_set { slot, heroId | null }; lỗi hiện bằng Toast. Âm: resonanceSfx.place, remove.
// data-testid: resonance, resonance-lock, resonance-level, resonance-pillar-<i>, resonance-need-pillars, resonance-slot-<i>,
// resonance-locked-<i>, resonance-remove-<i>, resonance-picker, resonance-pick-<heroId>, resonance-picker-remove.
// Năm Trụ và ô Cộng Hưởng hiện chân dung vuông trong khung bậc có VFX theo sao (HeroPortraitFrame),
// sao trên bệ khung, như hàng "Đang cộng hưởng" của ảnh tham khảo; bảng chọn giữ HeroCard.
import { useMemo, useRef, useState } from 'react';
import { defaultContent, resonanceView } from '@nxt/core';
import type { ResonanceView } from '@nxt/core';
import { content, resonanceData, resonanceTextOf } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, Modal, Toast, uiSfx, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { HeroCard } from '../components/HeroCard';
import { HeroPortraitFrame } from '../components/HeroFrame';
import { ScreenShell } from '../components/ScreenShell';
import { resonanceSfx } from '../../audio/expedition';
import './resonance.css';

const heroName = (id: string) => content.heroes[id]?.name ?? id;
/** Câu kết thúc bằng một dấu chấm, dù chữ trong text có sẵn dấu hay không. */
const sentence = (t: string) => `${t.replace(/[.!\s]+$/, '')}.`;

/** Chương mở ô thứ i (chỉ số từ 0) theo resonanceData.slots; không có mốc thì null. */
function slotChapter(i: number): number | null {
  return resonanceData.slots.find(s => s.count > i)?.chapter ?? null;
}

function ResonancePicker({ slot, view, onClose, onPick, onRemove }: {
  slot: number; view: ResonanceView; onClose: () => void; onPick: (heroId: string) => void; onRemove: () => void;
}) {
  const state = useGame(selState);
  const text = resonanceTextOf();
  const current = view.slots[slot] ?? null;
  // Cấp lưu thấp lên đầu: tướng mới gacha ra lợi nhiều nhất khi đặt vào ô.
  const list = useMemo(
    () => [...view.candidates].sort((a, b) => (state.heroes[a]?.level ?? 1) - (state.heroes[b]?.level ?? 1)),
    [view.candidates, state.heroes]
  );
  return (
    <Modal onClose={onClose} testId="resonance-picker" className="rs-picker-wrap">
      <div className="panel frame-corners rs-picker mt-3 px-2.5 pb-2.5 pt-6">
        <div className="ribbon">{text.slot} {slot + 1}</div>
        <div className="paper rs-pick-brief">
          {current
            ? <>Đang có <b>{heroName(current)}</b>. Chọn tướng khác để thay, hoặc gỡ ra.</>
            : <>Tướng đặt vào nhận <b>cấp {view.level}</b> theo Năm Trụ. {sentence(text.needStar)}</>}
        </div>
        <div className="no-scrollbar rs-pick-list">
          {list.map(id => {
            const lv = state.heroes[id]?.level ?? 1;
            return (
              <div key={id} className="rs-pick-item">
                <HeroCard heroId={id} size="row" level={lv} star={state.heroes[id]?.star} onClick={() => onPick(id)} testId={`resonance-pick-${id}`} />
                <FitText className="rs-pick-name">{heroName(id)}</FitText>
                <span className={`rs-pick-lv num ${view.level > lv ? 'is-up' : ''}`}>Cấp {lv} lên {view.level}</span>
              </div>
            );
          })}
        </div>
        {list.length === 0 && <p className="paper mt-2 px-2 py-2 text-center text-[12px] font-bold">{sentence(text.needStar)} Tướng làm trụ hay đã ở ô khác không đặt được.</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button sfx="back" onClick={onClose}>Đóng</Button>
          <Button tone="dark" sfx="none" disabled={!current} onClick={onRemove} data-testid="resonance-picker-remove">{text.remove}</Button>
        </div>
      </div>
    </Modal>
  );
}

export function Resonance() {
  const state = useGame(selState);
  const { dispatch } = useGame.getState();
  const gc = useMemo(() => defaultContent(), []);
  const view = resonanceView(state, { now: gameNow(), content: gc });
  const text = resonanceTextOf();
  const toast = useRef<ToastHandle>(null);
  const [pick, setPick] = useState<number | null>(null);
  const enough = view.pillars.length >= resonanceData.pillars;
  const minPillar = enough ? Math.min(...view.pillars.map(id => state.heroes[id]?.level ?? 1)) : 0;

  const openSlot = (i: number) => {
    uiSfx();
    if (!view.unlocked) { toast.current?.show(view.lock); return; }
    if (!enough) { toast.current?.show(text.needPillars); return; }
    setPick(i);
  };
  const place = (slot: number, heroId: string) => {
    const r = dispatch({ kind: 'resonance_set', slot, heroId });
    if (!r.ok) { uiSfx(); toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    resonanceSfx.place();
    setPick(null);
    const lv = r.result.meta?.level;
    toast.current?.show(`${heroName(heroId)} nhận cấp ${typeof lv === 'number' ? lv : view.level}.`);
  };
  const removeAt = (slot: number) => {
    const r = dispatch({ kind: 'resonance_set', slot, heroId: null });
    if (!r.ok) { uiSfx(); toast.current?.show(<span className="text-lose">{r.error}</span>); return; }
    resonanceSfx.remove();
    setPick(null);
  };

  const lockedSlots = Array.from({ length: Math.max(0, view.max - view.open) }, (_, k) => view.open + k);

  return (
    // Khung màn con; mở từ màn Tướng nên Về quay lại Tướng.
    <ScreenShell className="rs-screen" title={text.title} backTo="heroes" scroll={false}>
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4" data-testid="resonance">
        <p className="rs-tagline">{text.intro}</p>

        {!view.unlocked && (
          <div className="rs-lockboard" data-testid="resonance-lock"><span className="font-brush text-[17px]">Chưa mở</span><span>{view.lock}</span></div>
        )}

        {/* Năm Trụ */}
        <div className="panel frame-corners-sm rs-pillars mt-5 px-2.5 pb-2.5 pt-5">
          <div className="ribbon">{text.pillars}</div>
          <div className="rs-pillar-row">
            {Array.from({ length: resonanceData.pillars }, (_, i) => {
              const id = view.pillars[i];
              const lv = id ? state.heroes[id]?.level ?? 1 : 0;
              return id ? (
                <span key={id} className={`rs-pillar ${enough && lv === minPillar ? 'is-min' : ''}`} data-testid={`resonance-pillar-${i}`}>
                  <HeroPortraitFrame heroId={id} stars className="rs-face hf-sm" />
                  <span className="rs-pillar-lv num">Cấp {lv}</span>
                </span>
              ) : (
                <span key={`e${i}`} className="rs-pillar is-empty" data-testid={`resonance-pillar-${i}`}><span className="rs-hole">Trống</span></span>
              );
            })}
          </div>
          <div className="rs-level" data-testid="resonance-level" data-level={view.level}>
            {enough ? (
              <>
                <span className="text-[11.5px] font-bold text-muted">{text.levelNote}</span>
                <span className="rs-level-num num">Cấp {view.level}</span>
              </>
            ) : (
              <span className="text-[12px] font-extrabold text-lose" data-testid="resonance-need-pillars">{text.needPillars} (đang có {view.pillars.length})</span>
            )}
          </div>
        </div>

        {/* Ô Cộng Hưởng */}
        <div className="mt-3">
          <div className="rs-h">
            <span className="font-brush text-[17px]">{text.slot}</span>
            <span className="text-[10.5px] font-bold text-muted">Mở <span className="num">{view.open}</span>/{view.max} ô{view.next ? `, chương ${view.next.chapter} mở ${view.next.count} ô` : ''}</span>
          </div>
          <div className="rs-grid">
            {view.slots.map((id, i) => id ? (
              <div key={i} className="rs-slot is-filled" data-testid={`resonance-slot-${i}`} data-hero={id}>
                <button type="button" className="rs-face-btn" onClick={() => openSlot(i)} aria-label={heroName(id)}>
                  <HeroPortraitFrame heroId={id} stars className="rs-face hf-sm" />
                </button>
                <FitText className="rs-slot-name">{heroName(id)}</FitText>
                <span className="rs-slot-lv num">Cấp {view.level || state.heroes[id]?.level} <span className="text-muted">lưu {state.heroes[id]?.level ?? 1}</span></span>
                <button type="button" className="rs-remove" data-sfx="none" onClick={() => removeAt(i)} data-testid={`resonance-remove-${i}`}>{text.remove}</button>
              </div>
            ) : (
              <button key={i} type="button" className="rs-slot is-empty" data-sfx="none" onClick={() => openSlot(i)} data-testid={`resonance-slot-${i}`}>
                <span className="rs-hole is-open"><span className="rs-plus">+</span>{text.place}</span>
                <span className="rs-slot-name text-muted">{text.empty}</span>
              </button>
            ))}
            {lockedSlots.map(i => {
              const ch = slotChapter(i);
              return (
                <div key={`l${i}`} className="rs-slot is-locked" data-testid={`resonance-locked-${i}`}>
                  <span className="rs-hole is-locked">{ch ? text.locked.replace('{chapter}', String(ch)) : 'Chưa mở'}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Luật ngắn */}
        <div className="paper rs-rules mt-3">
          <div className="title-brush-ink text-[15px]">Luật Cộng Hưởng</div>
          <ul>
            <li>{text.pillars} là {resonanceData.pillars} tướng cấp cao nhất không nằm trong ô. Trụ lên cấp thì cả ô lên theo.</li>
            <li>Tướng từ {view.minStar} sao đặt vào ô nhận cấp bằng trụ thấp nhất, cấp lưu của tướng giữ nguyên.</li>
            <li>Tướng trong ô không lên cấp, đột phá hay đặt lại được. Gỡ ra là về cấp lưu, không mất gì.</li>
            <li>Số ô mở theo chương: {resonanceData.slots.map(s => `${s.count} ô ở chương ${s.chapter}`).join(', ')}.</li>
          </ul>
        </div>
      </div>
      <Toast ref={toast} />
      {pick !== null && (
        <ResonancePicker slot={pick} view={view} onClose={() => setPick(null)} onPick={id => place(pick, id)} onRemove={() => removeAt(pick)} />
      )}
    </ScreenShell>
  );
}
