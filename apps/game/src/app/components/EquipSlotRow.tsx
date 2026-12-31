// Hàng trang bị ở màn Tướng chi tiết: 4 ô Vũ Khí, Giáp, Mũ, Giày theo EQUIP_SLOTS, ô trống có chữ tên ô, ô có món dùng
// EquipCard; bộ đang có món hiện dưới hàng (2 món, 4 món, mờ khi chưa đủ); nút Mặc tốt nhất (equip_best), Tháo hết (unequip_all).
// Chạm một ô: useGame.openEquipment({ heroId, slot }) mở Kho ở chế độ chọn món cho ô đó.
// Lực chiến ở thẻ tướng tự đổi vì store cộng heroGear vào soloInput và lineupInput; dải lực chiến báo phần đổi.
// Bare bỏ khung Panel (tab Trang bị viết thẳng lên nền tranh tối), tên ô không viền.
import { useMemo, useRef } from 'react';
import { defaultContent, heroGear } from '@nxt/core';
import { EQUIP_SLOTS, equipSetById } from '@nxt/data';
import type { EquipSlot } from '@nxt/data';
import { useGame } from '../store';
import { equipSfx } from '../../audio/equip';
import { Button, Panel, Toast, uiSfx, FitText } from './ui';
import type { ToastHandle } from './ui';
import { EquipCard, inkTint, setColor, slotName } from './EquipCard';

export function EquipSlotRow({ heroId, slots = EQUIP_SLOTS as EquipSlot[], bare = false }: { heroId: string; slots?: EquipSlot[]; bare?: boolean }) {
  const state = useGame(s => s.state);
  const dispatch = useGame(s => s.dispatch);
  const openEquipment = useGame(s => s.openEquipment);
  const toast = useRef<ToastHandle>(null);
  const hero = state.heroes[heroId];
  const gear = useMemo(() => heroGear(state, heroId, defaultContent()), [state, heroId]);
  if (!hero) return null;

  const worn = EQUIP_SLOTS.map((_, i) => {
    const id = hero.equip[i];
    const eq = id ? state.equipment[id] : undefined;
    return eq && eq.owner === heroId ? eq : undefined;
  });
  const wearing = worn.filter(Boolean).length;

  // Phần lực chiến tăng giảm do dải lực chiến (PowerLayer ở App) nói; toast chỉ giữ câu đùa.
  const powerShift = (run: () => boolean, label: string) => {
    if (!run()) return;
    toast.current?.show(label, 1800);
  };
  const best = () => powerShift(() => {
    const r = dispatch({ kind: 'equip_best', heroId });
    if (!r.ok) { toast.current?.show(r.error, 2400); return false; }
    equipSfx.equip();
    return true;
  }, 'Đã mặc đồ xịn nhất');
  const clear = () => powerShift(() => {
    const r = dispatch({ kind: 'unequip_all', heroId });
    if (!r.ok) { toast.current?.show(r.error, 2400); return false; }
    equipSfx.unequip();
    return true;
  }, 'Tháo sạch, giờ đánh bằng niềm tin');

  const inner = (
    <>
      <div className="eq-row-slots" data-testid="hd-equip-row">
        {slots.map(slot => {
          const i = EQUIP_SLOTS.indexOf(slot);
          const eq = worn[i];
          const open = () => { uiSfx(); openEquipment({ heroId, slot }); };
          return (
            <div key={slot} className="eq-row-slot">
              {eq
                ? <EquipCard eq={eq} size={72} hideOwner onClick={open} testId={`hd-equip-${slot}`} />
                : (
                  <button type="button" className="eq-empty" data-sfx="none" data-testid={`hd-equip-${slot}`} onClick={open}>
                    <span><span className="eq-empty-plus" />{slotName(slot)}</span>
                  </button>
                )}
              <FitText className="eq-row-label">{eq ? slotName(slot) : 'Trống'}</FitText>
            </div>
          );
        })}
      </div>

      {gear.sets.length > 0 && (
        <div className="paper mt-2 space-y-1 px-2 py-1.5" data-testid="hd-equip-sets">
          {gear.sets.map(({ id, count }) => {
            const s = equipSetById[id];
            if (!s) return null;
            return (
              <div key={id}>
                <div className="font-display text-[13px] leading-tight" style={{ color: inkTint(setColor(id)) }}>
                  Bộ {s.name} <span className="num text-[11px] text-muted">{count}/4</span>
                </div>
                <div className={`eq-set-line ${count >= 2 ? '' : 'is-off'}`}><span className="eq-set-count">2 món</span><span>{s.two.desc}</span></div>
                <div className={`eq-set-line ${count >= 4 ? '' : 'is-off'}`}><span className="eq-set-count">4 món</span><span>{s.four.desc}</span></div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-2 flex gap-2">
        <Button tone="ngoc" size="sm" className="flex-1" sfx="none" onClick={best} data-testid="hd-equip-best">Mặc tốt nhất</Button>
        <Button tone="dark" size="sm" className="flex-1" disabled={wearing === 0} onClick={clear} data-testid="hd-equip-clear">Tháo hết</Button>
      </div>
      {/* Cường hóa cả các món đang mặc một lần (enhance_hero), lên đều từng cấp qua các ô. */}
      <div className="mt-1.5 flex gap-2">
        {[1, 5].map(n => (
          <Button key={n} tone="ngoc" size="sm" className="flex-1" sfx="none" disabled={wearing === 0} data-testid={`hd-equip-enhance${n}`}
            onClick={() => {
              const r = dispatch({ kind: 'enhance_hero', heroId, times: n });
              if (!r.ok) { toast.current?.show(r.error, 2400); return; }
              equipSfx.enhance(1, false);
              toast.current?.show(`Cường hóa cả bộ thêm ${String(r.result.meta?.['levels'] ?? 0)} cấp`, 1800);
            }}>{n === 1 ? 'Cường hóa cả bộ +1' : 'Cả bộ +5'}</Button>
        ))}
      </div>
      <Toast ref={toast} className="top-8" />
    </>
  );
  return bare ? <div className="eq-row-bare relative">{inner}</div> : <Panel title="Trang bị" className="relative p-2.5">{inner}</Panel>;
}
