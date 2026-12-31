import type { CSSProperties, ReactNode } from 'react';
import { content, ROLE_NAMES } from '@nxt/data';
import { selGold, useGame } from '../store';
import type { Screen } from '../store';
import { RARITY_COLOR } from '../rarity';
import { GoldChip, uiSfx } from './kit';
import { Portrait } from './Portrait';
import { BackButton } from './GameButtons';
import { FitText } from './FitText';

export { fmt, short, Bar, Button, Coin, Dialog, ExpChip, GoldChip, Modal, Panel, Ribbon, Segmented, setBar, Tabs, Toast, uiSfx } from './kit';
export { FitText } from './FitText';
export { BackButton, CloseButton, FilterCoin, FlagTabs, GoldButton, IconTile, JadeButton, KnobButton, SealButton, StoneButton, TagIcon, UP_ICON, fitText } from './GameButtons';
export type { Tone, ToastHandle, UiSfx } from './kit';
export { Portrait, preloadPortraits, factionColor } from './Portrait';

export function TopBar({ title, back = true, backTo = 'home', onBack, right }: { title: string; back?: boolean; backTo?: Screen; onBack?: () => void; right?: ReactNode }) {
  const go = useGame(s => s.go);
  const gold = useGame(selGold);
  return (
    <div className="safe-top flex items-center gap-2 px-3 pb-2">
      {back && (
        <BackButton onClick={() => (onBack ? onBack() : go(backTo))} />
      )}
      {/* Tên màn dài thì co chữ (FitText), quá cỡ 17 px mới xuống dòng; vàng rút gọn để chừa chỗ cho tên. */}
      <FitText as="h1" className="title-brush min-w-0 flex-1 pt-1 text-[26px]" min={17}>{title}</FitText>
      {right}
      <GoldChip amount={gold} testId="gold" compact />
    </div>
  );
}

/** Thẻ tướng nhỏ: chân dung (cắt từ atlas rối nếu có), tên, độ hiếm, vai trò. */
export function HeroChip({ heroId, level, selected, dim, onClick, compact }: {
  heroId: string; level?: number; selected?: boolean; dim?: boolean; onClick?: () => void; compact?: boolean;
}) {
  const h = content.heroes[heroId]!;
  // Màu phe bản trầm của giao diện (token --color-<phe>), không dùng màu neon của factions.json.
  const fc = `var(--color-${h.faction})`;
  return (
    <button
      onClick={() => { uiSfx(); onClick?.(); }}
      data-sfx="none"
      className={`relative flex w-full items-center gap-1.5 overflow-hidden rounded-xl border-[3px] text-left transition active:translate-y-0.5 ${selected ? 'border-gold -translate-y-0.5' : 'border-outline'} ${dim ? 'opacity-45' : ''} ${compact ? 'p-0.5 pr-1' : 'p-1 pr-1.5'}`}
      style={{
        background: `linear-gradient(180deg, color-mix(in srgb, ${fc} 24%, var(--color-panel-3)), var(--color-panel) 70%)`,
        boxShadow: selected ? '0 0 0 2px var(--color-gold), 0 3px 0 var(--color-outline)' : '0 3px 0 var(--color-outline)'
      }}
    >
      <Portrait heroId={heroId} className={compact ? 'w-7 rounded-lg border-2' : 'w-9 rounded-lg border-2'} />
      <span className="min-w-0 flex-1">
        <FitText className={`font-extrabold leading-tight ${compact ? 'text-[11px]' : 'text-[13px]'}`}>{h.name}</FitText>
        <FitText className="text-[10px] leading-tight text-muted" min={9}>
          <b className={h.rarity === 'UR' ? 'ur-text' : undefined} style={h.rarity === 'UR' ? undefined : { color: RARITY_COLOR[h.rarity] }}>{h.rarity}</b> {compact ? '' : ROLE_NAMES[h.role]}{level ? ` Cấp ${level}` : ''}
        </FitText>
      </span>
    </button>
  );
}

export function Pill({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <span className="pill" style={color ? { '--pc': color } as CSSProperties : undefined}>
      {children}
    </span>
  );
}
