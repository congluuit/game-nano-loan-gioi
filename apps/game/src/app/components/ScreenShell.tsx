// Khung màn con dùng chung: đỉnh là TopHud gọn (chỉ tiền), tiêu đề thư pháp viết lên tranh ở góc
// trên trái (không ribbon, không panel); đáy là hàng 90px gồm nút Về tròn 52px bên trái, tab con dạng viên tối (chọn thì ngọc)
// ở giữa, nút hành động chính bên phải. Mọi thứ người chơi bấm nằm ở nửa dưới màn, đỉnh chỉ để thông tin.
// Về mặc định quay lại tab vừa rời (store.tabFrom: Nhà hoặc Chiến), màn mở từ màn khác truyền backTo hoặc onBack.
// Thay TopBar + NavBar/thanh đáy riêng của từng màn con bằng khung này.
// Tiêu đề viết hiện (fx-brush-in), tab con có vệt loang và nảy khi chọn
// (motion.css), prop ambient cho nền động: 'mist' sương trôi mờ cả màn, 'season' thêm hạt mùa thưa như màn Nhà.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { ItemId } from '@nxt/data';
import { BackButton } from './GameButtons';
import { FitText } from './FitText';
import { RedDot } from './RedDot';
import { TopHud } from './TopHud';
import { useGame } from '../store';
import type { Screen } from '../store';
import { uiSfx } from './kit';
import { currentScene, mountAmbient, watchScene } from '../../ambient';
import './screen-shell.css';

export interface ShellTab {
  id: string;
  label: string;
  dot?: boolean;
  /** testId riêng cho chấm đỏ của tab (test cũ như `campaign-tab-elite-dot`). */
  dotTestId?: string;
  disabled?: boolean;
  testId?: string;
  className?: string;
}

export interface ScreenShellProps {
  /** Tiêu đề thư pháp viết lên tranh; bỏ trống thì không có hàng tiêu đề. */
  title?: ReactNode;
  /** Tiền tệ hiện ở đỉnh (mặc định BAR_ITEMS của CurrencyBar). */
  show?: readonly ItemId[];
  /** Màn quay về; không truyền thì về tab vừa rời (Nhà hoặc Chiến). */
  backTo?: Screen;
  onBack?: () => void;
  /** Ẩn nút Về (màn gốc). */
  noBack?: boolean;
  /** Tab con ở đáy; tab là id đang chọn. */
  tabs?: readonly ShellTab[];
  tab?: string;
  onTab?: (id: string) => void;
  /** Nút hành động chính bên phải hàng đáy (một nút ảnh GameButtons). */
  action?: ReactNode;
  /** Hàng nút chính riêng, nằm ngay trên hàng Về và tab (màn có từ 4 tab hoặc cụm nút rộng như Lên cấp ở chi tiết tướng). */
  actionRow?: ReactNode;
  /** testId của nút Về (mặc định `shell-back`; màn cũ có test riêng truyền tên cũ). */
  backTestId?: string;
  /** Thuộc tính thêm cho phần tử gốc (data-theme, data-tutorial...). */
  rootProps?: Record<string, string | undefined>;
  /** Phần tử nhỏ bên phải hàng tiêu đề (nút trợ giúp, chia sẻ). */
  right?: ReactNode;
  /** Nội dung. Mặc định khung tự cuộn dọc; scroll=false thì màn tự quản cuộn (nội dung là cột flex-1 min-h-0). */
  scroll?: boolean;
  className?: string;
  bodyClassName?: string;
  testId?: string;
  /**
   * Nền động: 'mist' một lớp sương trôi rất chậm cả màn (fx-mist-layer, đậm 0,18); 'season' thêm hạt mùa và giờ
   * thưa (mountAmbient mật độ 0,4, như màn Nhà). Mặc định 'none'. Đứng yên khi Giảm chuyển động, chất lượng Thấp không có hạt.
   */
  ambient?: 'mist' | 'season' | 'none';
  children?: ReactNode;
}

/**
 * Nút Về tròn 52px của màn gốc (Tướng, Chiến, Xếp trận, Chiêu Mộ; store.ROOT_SCREENS): cùng kiểu, cùng góc dưới trái như nút Về
 * của khung này, để mọi màn bấm Về ở một chỗ. Mặc định về chỗ vừa rời (store.backRoot).
 */
export function RootBack({ className = '', testId = 'root-back', onClick }: { className?: string; testId?: string; onClick?: () => void }) {
  const backRoot = useGame(s => s.backRoot);
  return <BackButton className={`shell-back ${className}`} data-testid={testId} onClick={onClick ?? backRoot}>Về</BackButton>;
}

/** Hạt mùa thưa sau nội dung của khung (z -1 trong khung có isolation), đổi theo mùa và giờ. */
function useSeasonAmbient(on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const amb = mountAmbient(el, { particles: currentScene().particles, density: 0.4, zIndex: -1, className: 'shell-amb' });
    const off = watchScene(sc => amb.set(sc.particles));
    return () => { off(); amb.destroy(); };
  }, [on]);
  return ref;
}

/** Từ ngần này tab thì mỗi tab giữ bề rộng theo chữ, cả dải cuộn ngang. */
const SCROLL_TABS = 6;

/** Dải tab cuộn ngang: mờ mép phía còn tab (is-more-l, is-more-r), tab đang chọn luôn nằm trong khung. */
function useTabScroll(on: boolean, tab: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const mark = () => {
      el.classList.toggle('is-more-l', el.scrollLeft > 4);
      el.classList.toggle('is-more-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    mark();
    el.addEventListener('scroll', mark, { passive: true });
    const ro = new ResizeObserver(mark);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', mark); ro.disconnect(); };
  }, [on]);
  useEffect(() => {
    if (on) ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [on, tab]);
  return ref;
}

export function ScreenShell({
  title, show, backTo, onBack, noBack, tabs, tab, onTab, action, actionRow, backTestId = 'shell-back', rootProps, right, scroll = true,
  className = '', bodyClassName = '', testId, ambient = 'none', children
}: ScreenShellProps) {
  const rootRef = useSeasonAmbient(ambient === 'season');
  const items = useGame(s => s.state.items);
  const go = useGame(s => s.go);
  const tabFrom = useGame(s => s.tabFrom);
  const back = () => (onBack ? onBack() : go(backTo ?? tabFrom));
  const hasDock = !noBack || (tabs && tabs.length > 0) || !!action || !!actionRow;
  const many = (tabs?.length ?? 0) >= 4;
  const scrollTabs = (tabs?.length ?? 0) >= SCROLL_TABS;
  const tabsRef = useTabScroll(scrollTabs, tab);
  return (
    <div ref={rootRef} className={`shell dot-grid relative flex h-full flex-col ${ambient !== 'none' ? 'has-ambient' : ''} ${className}`} data-testid={testId} {...rootProps}>
      {ambient !== 'none' && <div className="fx-mist-layer shell-mist" aria-hidden><i /></div>}
      <TopHud items={items} compact show={show} />
      {(title || right) && (
        <div className="shell-head">
          {title && <FitText as="h1" className="shell-title title-brush fx-brush-in" min={16}>{title}</FitText>}
          {right && <div className="shell-head-right">{right}</div>}
        </div>
      )}
      <div className={`shell-body min-h-0 flex-1 ${scroll ? 'no-scrollbar overflow-y-auto' : 'flex flex-col'} ${bodyClassName}`}>{children}</div>
      {hasDock && (
        <div className={`shell-dock safe-bottom ${actionRow ? 'has-row' : ''}`}>
          {actionRow && <div className="shell-row">{actionRow}</div>}
          {!noBack && <BackButton className="shell-back" data-testid={backTestId} onClick={back}>Về</BackButton>}
          {tabs && tabs.length > 0 && (
            <div ref={tabsRef} className={`shell-tabs no-scrollbar ${many ? 'is-many' : ''} ${scrollTabs ? 'is-scroll' : ''}`} role="tablist">
              {tabs.map(t => {
                const on = t.id === tab;
                return (
                  <button key={t.id} type="button" role="tab" aria-selected={on} disabled={t.disabled} data-testid={t.testId}
                    className={`shell-tab ${on ? 'is-on' : ''} ${t.className ?? ''}`} onClick={() => { if (!on) { uiSfx(); onTab?.(t.id); } }}>
                    <FitText min={10}>{t.label}</FitText>
                    {t.dot && <RedDot className="right-0 top-0" testId={t.dotTestId} />}
                  </button>
                );
              })}
            </div>
          )}
          {action && <div className="shell-action">{action}</div>}
        </div>
      )}
    </div>
  );
}
