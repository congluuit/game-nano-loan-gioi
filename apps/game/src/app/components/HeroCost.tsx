// Mảnh dùng chung của màn Tướng chi tiết và các bảng con (Bảo Vật, Siêu Việt): ô chi phí, dòng "Thiếu X" kèm nút Đi lấy, nút giữ để lặp.
// Tách khỏi HeroDetail.tsx ở để ArtifactPanel, TranscendPanel dùng lại; mọi chi phí vẫn lấy từ hàm trạng thái của @nxt/core.
// CostTag (giá gọn dưới nút chính), GoGetMini (Đi lấy gọn), maxPlan (xem trước Lên max).
import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { defaultContent, itemSources, levelBlock, levelCost } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { content, itemDef, MAIN_TOWER, parseEliteId } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { Button, fmt, short } from './ui';
import { ItemIcon } from './ItemIcon';
import './hero-upgrade.css';

export interface Missing { item: string; need: number; have: number }

export const haveOf = (state: PlayerState, item: string) => state.items[item] ?? 0;
export const missingOf = (state: PlayerState, cost: Reward | null): Missing[] =>
  (cost ?? []).map(c => ({ item: c.item, need: c.qty, have: haveOf(state, c.item) })).filter(m => m.have < m.need);
export const itemName = (item: string) => { try { return itemDef(item).name; } catch { return item; } };
/** Vật phẩm có trong items.json (tướng sự kiện không có mảnh riêng). */
export const isItem = (item: string) => { try { itemDef(item); return true; } catch { return false; } };

let retireWanted = false;
/** Đi lấy Trợ Cấp mở màn Tướng kèm bảng Phòng Nhân Sự; màn Tướng gọi hàm này một lần lúc mở. */
export function takeRetireRequest(): boolean {
  const w = retireWanted;
  retireWanted = false;
  return w;
}

/**
 * "Đi lấy": mở nơi lấy được vật phẩm theo itemSources của @nxt/core (phó bản, cửa hàng, treo máy ở màn Nhà,
 * Chiêu Mộ, Nhiệm vụ). Nguồn đầu tiên là nguồn đã mở khóa nếu có; màn đích tự ghi lý do khi còn khóa.
 * Mảnh tướng có ải Tinh Anh đã mở đang rơi tuần này thì đi thẳng tới chương đó thay vì Chiêu Mộ.
 * Nguồn Đi Công Tác mở màn expedition.
 * nguồn Bang chiến (Huy Chương Bang Chiến) mở màn Bang chiến; chưa có bang thì mở màn Bang để tìm bang.
 */
export function goGet(item: string) {
  const g = useGame.getState();
  const sources = itemSources(item, g.state, defaultContent(), gameNow());
  const src = sources.find(s => s.kind === 'elite' && s.unlocked && s.thisWeek) ?? sources[0];
  if (!src) return;
  if (src.kind === 'elite') g.openElite(parseEliteId(src.id)?.chapter);
  else if (src.kind === 'dungeon') g.openDungeons(src.id);
  else if (src.kind === 'shop') g.openShop(src.id);
  else if (src.kind === 'summon') g.go('summon');
  else if (src.kind === 'quests') g.go('quests');
  // Tháp Phe: mảnh tướng mở đúng tháp phe của tướng, vật phẩm chung mở tab đang chọn.
  else if (src.kind === 'tower') g.openTower(src.id === MAIN_TOWER ? MAIN_TOWER : item.startsWith('manh_') ? content.heroes[item.slice(5)]?.faction : undefined);
  else if (src.kind === 'gate') g.openGate();
  else if (src.kind === 'boss') g.openBoss();
  else if (src.kind === 'arena') g.openArena();
  else if (src.kind === 'guild_war') g.go(g.state.guild.id ? 'guild_war' : 'guild');
  else if (src.kind === 'retire') { retireWanted = true; g.go('heroes'); }
  // Kind expedition do core-expedition thêm vào ItemSourceKind; so bằng chuỗi để biên dịch được cả trước lẫn sau khi có.
  else if ((src.kind as string) === 'expedition') g.openExpedition();
  else g.go('home');
}
/** Tên nơi lấy theo loại nguồn (dòng "Cách nhận" của tướng chưa có). */
const SOURCE_NAME: Record<string, string> = {
  elite: 'Ải Tinh Anh', dungeon: 'Phó bản', shop: 'Cửa hàng', summon: 'Chiêu Mộ', quests: 'Nhiệm vụ', tower: 'Tháp',
  gate: 'Giữ Cổng', boss: 'Săn Boss', arena: 'Đấu trường', expedition: 'Đi Công Tác', idle: 'Treo máy', guild_war: 'Bang chiến', retire: 'Phòng Nhân Sự'
};
/** Các nơi lấy được vật phẩm, tên không lặp, nơi đã mở đứng trước; locked là nơi chưa mở. */
export function sourceNames(item: string): { name: string; locked: boolean }[] {
  const out: { name: string; locked: boolean }[] = [];
  if (!isItem(item)) return out;
  for (const s of itemSources(item, useGame.getState().state, defaultContent(), gameNow())) {
    const name = SOURCE_NAME[s.kind] ?? s.kind;
    const old = out.find(o => o.name === name);
    if (old) old.locked &&= !s.unlocked;
    else out.push({ name, locked: !s.unlocked });
  }
  return out.sort((a, b) => Number(a.locked) - Number(b.locked));
}
export const hasSource = (item: string) => itemSources(item, useGame.getState().state, defaultContent()).length > 0;

/** Một chi phí: icon vật phẩm và số cần, đỏ khi thiếu. */
export function Cost({ item, qty, have, size = 22, dark }: { item: string; qty: number; have: number; size?: number; dark?: boolean }) {
  const short_ = have < qty;
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg px-1 ${dark ? 'bg-outline/15' : 'bg-ink/45'}`}>
      <ItemIcon item={item} qty={qty} size={size} />
      <span className={`num text-[14px] font-extrabold ${short_ ? 'text-lose' : ''}`}>{short(qty)}</span>
    </span>
  );
}

/**
 * Giá gọn trên đá mực (khu nâng cấp màn Tướng): viên icon và số cần; thiếu thì viền son, số đỏ, kèm "có X".
 * sum: viền kim nhũ cho giá gộp (xem trước Lên max).
 */
export function CostTag({ item, qty, have, sum, size = 20 }: { item: string; qty: number; have: number; sum?: boolean; size?: number }) {
  const lack = have < qty;
  return (
    <span className={`hu-cost ${lack ? 'is-short' : ''} ${sum ? 'is-sum' : ''}`} title={itemName(item)}>
      <ItemIcon item={item} size={size} />
      <span className="num">{qty >= 100000 ? short(qty) : fmt(qty)}</span>
      {lack && <span className="hu-have num">có {short(have)}</span>}
    </span>
  );
}

/** Nút "Đi lấy" gọn cho vật phẩm thiếu đầu tiên (không có nguồn thì không hiện). Cùng testid với MissingLine. */
export function GoGetMini({ missing, className = '' }: { missing: Missing[]; className?: string }) {
  const m = missing[0];
  if (!m || !hasSource(m.item)) return null;
  return (
    <Button size="sm" tone="ngoc" className={`shrink-0 ${className}`} onClick={() => goGet(m.item)}
      data-testid="hd-go-get" title={`Thiếu ${fmt(m.need - m.have)} ${itemName(m.item)}`}>Đi lấy</Button>
  );
}

/** Dòng "Thiếu X" kèm nút Đi lấy cho vật phẩm thiếu đầu tiên. */
export function MissingLine({ missing }: { missing: Missing[] }) {
  const m = missing[0];
  if (!m) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl border-2 border-lose/50 bg-lose/15 px-2 py-1 text-[12px] font-bold">
      <ItemIcon item={m.item} size={22} />
      <span className="min-w-0 flex-1 leading-snug">
        Thiếu <span className="num text-lose">{fmt(m.need - m.have)}</span> {itemName(m.item)}
        {missing.length > 1 && <span className="text-muted"> và {missing.length - 1} thứ khác</span>}
      </span>
      {hasSource(m.item) && (
        <Button size="sm" tone="ngoc" className="shrink-0" onClick={() => goGet(m.item)} data-testid="hd-go-get">Đi lấy</Button>
      )}
    </div>
  );
}

/** Dòng kho của một vật liệu trên giấy: icon, tên, số đang có, nút Đi lấy (luôn hiện khi có nguồn). */
export function StockLine({ item, have, testId }: { item: string; have: number; testId?: string }) {
  return (
    <div className="paper-well flex items-center gap-2 px-2 py-1 text-[12px] font-bold">
      <ItemIcon item={item} size={26} />
      <span className="min-w-0 flex-1 leading-snug">{itemName(item)} <span className="text-inkmuted">có</span> <span className="num">{fmt(have)}</span></span>
      {hasSource(item) && (
        <Button size="sm" tone="ngoc" className="shrink-0" onClick={() => goGet(item)} data-testid={testId}>Đi lấy</Button>
      )}
    </div>
  );
}

/**
 * Xem trước level_up_max mà không chạy lệnh: lên được tới cấp nào, bao nhiêu cấp, tốn tổng bao nhiêu (vàng, kinh nghiệm).
 * Cùng điều kiện dừng với reducer (thiếu tài nguyên, mốc đột phá, trần sao), dùng levelBlock và levelCost của @nxt/core.
 */
export function maxPlan(state: PlayerState, level: number, star: number): { level: number; levels: number; cost: Reward } {
  const p = defaultContent().progression;
  let lv = level;
  const total = new Map<string, number>();
  const left = (item: string) => haveOf(state, item) - (total.get(item) ?? 0);
  // Trần cấp cao nhất là 220, vòng lặp không quá vài trăm bước.
  while (levelBlock(lv, star, p) === 'ok') {
    const cost = levelCost(lv, p);
    if (!cost.every(c => left(c.item) >= c.qty)) break;
    for (const c of cost) total.set(c.item, (total.get(c.item) ?? 0) + c.qty);
    lv++;
  }
  return { level: lv, levels: lv - level, cost: [...total].map(([item, qty]) => ({ item, qty })) };
}

/** Giữ nút quá HOLD_DELAY thì lặp onStep mỗi HOLD_STEP tới khi onStep trả false hoặc nhả tay; nhả sớm hơn là chạm nhanh (onTap). */
export const HOLD_DELAY = 260;
export const HOLD_STEP = 120;

export function useHold(onTap: () => void, onStep: () => boolean) {
  const hold = useRef<{ timer: number; iv: number } | null>(null);
  const fns = useRef({ onTap, onStep });
  fns.current = { onTap, onStep };
  const stop = useCallback(() => {
    const cur = hold.current;
    if (!cur) return;
    clearTimeout(cur.timer);
    clearInterval(cur.iv);
    hold.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || hold.current) return;
    const cur = { timer: 0, iv: 0 };
    hold.current = cur;
    const step = () => { if (hold.current === cur && !fns.current.onStep()) stop(); };
    cur.timer = window.setTimeout(() => {
      if (hold.current !== cur) return;
      cur.timer = 0;
      step();
      if (hold.current === cur) cur.iv = window.setInterval(step, HOLD_STEP);
    }, HOLD_DELAY);
    // Nhả ngón ở đâu cũng dừng, kể cả khi nút đã bị khóa giữa chừng (nút disabled không nhận pointerup).
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (hold.current !== cur) return;
      const quickTap = cur.timer !== 0 && ev.type === 'pointerup';
      stop();
      if (quickTap) fns.current.onTap();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return { onPointerDown, stop };
}
