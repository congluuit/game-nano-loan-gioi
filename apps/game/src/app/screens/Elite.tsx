// Tab Tinh Anh của màn Chiến dịch. Campaign.tsx đổi chương (Trước, Sau) và truyền eliteView vào đây.
// Từ trên xuống: câu đùa chương, hàng vé (còn trên trần) và tổng sao chương, thanh rương 3, 6, 9 sao (rương đủ sao bấm là nhận
// qua claim_elite_chest, chưa đủ hay đã nhận thì xem trước), bảng luật biến đổi của chương (modifierText), 3 thẻ ải EliteStage
// (mở rộng một thẻ). Đánh: startElite của store (BattleScreen nhánh Tinh Anh gửi elite_win). Càn quét x1, x3: hộp xác nhận rồi
// elite_sweep, popup thưởng. Chương chưa mở Tinh Anh hiện lý do khóa, vẫn xem được luật và ải. Chữ từ eliteTextOf, số từ dữ liệu.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, heroStatus, sweepLock } from '@nxt/core';
import type { EliteChapterView, EliteStageView, EliteView } from '@nxt/core';
import { content, eliteTextOf, itemDef, modifierText } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { Bar, Button, fmt, Modal, Panel, short, Toast, uiSfx, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { EliteStage } from '../components/EliteStage';
import type { EliteShardInfo } from '../components/EliteStage';
import { ItemIcon } from '../components/ItemIcon';
import { StarRow } from '../components/StarRow';
import { eliteSfx } from '../../audio/elite';
import './elite.css';
import { assetUrl } from '../../assets/url';

const CHEST_CLOSED = assetUrl('/ui/quests/chest_closed.webp');
const CHEST_OPEN = assetUrl('/ui/quests/chest_open.webp');

const HOUR = 3600000;
const DAY = 24 * HOUR;

/** Mili giây tới hết tuần game (mốc reset ngày của thứ Hai kế tiếp), cùng cách tính với màn Nhiệm vụ. */
function weekLeftMs(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR;
  const day = DAY - (((shifted % DAY) + DAY) % DAY);
  const dow = (new Date(shifted).getUTCDay() + 6) % 7; // thứ Hai là 0
  return (6 - dow) * DAY + day;
}

function duration(ms: number): string {
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60000);
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${Math.max(1, m)} phút`;
}

/** Câu thứ n (vòng lại) của một danh sách chữ; rỗng thì không có câu. */
const lineAt = (list: readonly string[], n: number) => (list.length ? list[Math.abs(n) % list.length] : undefined);

/** Thẻ nên mở rộng khi vào chương: ải kế, rồi ải mở chưa đủ 3 sao, rồi ải đầu. */
function defaultPick(c: EliteChapterView, next: string | null): string {
  return c.stages.find(s => s.id === next)?.id ?? c.stages.find(s => s.open && s.stars < 3)?.id ?? c.stages[0]?.id ?? '';
}

export function EliteTab({ chapter, view }: { chapter: number; view: EliteView }) {
  const state = useGame(selState);
  const { startElite, dispatch, dispatchAsync, showReward } = useGame.getState();
  const toast = useRef<ToastHandle>(null);
  const text = eliteTextOf();
  const c = view.chapters.find(x => x.chapter === chapter);

  const [picked, setPicked] = useState<{ chapter: number; id: string } | null>(null);
  const pick = c ? (picked?.chapter === chapter ? picked.id : defaultPick(c, view.next)) : '';
  const [chestView, setChestView] = useState<number | null>(null);
  const [sweepAsk, setSweepAsk] = useState<{ id: string; count: number } | null>(null);
  /** Đang chờ máy chủ quét (mảnh tướng rơi do server quay). */
  const [sweeping, setSweeping] = useState(false);

  // Đồng hồ tới tuần sau (đổi tướng rơi mảnh), cập nhật mỗi phút.
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 60000); return () => clearInterval(t); }, []);
  const weekLeft = duration(weekLeftMs(now));

  const power = useMemo(() => teamPower(lineupInput(state), content), [state.lineups.campaign, state.heroes, state.equipment]);
  const enemyPowers = useMemo(() => new Map((c?.stages ?? []).map(s => [s.id, teamPower(s.full.team.units, content)])), [chapter]);

  if (!view.unlocked) {
    return (
      <div className="flex-1 px-3 pt-2" data-testid="elite-tab">
        <Panel className="el-locked px-4 py-5 text-center">
          <div className="title-brush text-[28px] text-son">{text.name}</div>
          <p className="mt-1 text-[13px] leading-snug text-cream/85">{text.tagline}</p>
          <div className="mt-3 text-[14px] font-extrabold text-lose">{view.lock}</div>
        </Panel>
      </div>
    );
  }
  if (!c) return <div className="flex-1 px-3 py-6 text-center text-[13px] font-bold text-muted" data-testid="elite-tab">Chương này chưa có bản Tinh Anh.</div>;

  const quip = text.chapters[String(chapter)]?.quip;
  const shardOf = (s: EliteStageView): EliteShardInfo | null => {
    if (!s.hero) return null;
    const st = heroStatus(state, s.hero, defaultContent(), now);
    if (!st) return null;
    if (!st.owned) {
      const need = st.unlockCost.find(x => x.item === `manh_${s.hero}`)?.qty ?? null;
      return { own: state.items[`manh_${s.hero}`] ?? 0, need, owned: false };
    }
    return { own: st.starCost?.own ?? state.items[`manh_${s.hero}`] ?? 0, need: st.starCost?.shards ?? null, owned: true };
  };

  const toggle = (s: EliteStageView) => {
    if (pick === s.id) return;
    setPicked({ chapter, id: s.id });
    if (s.open) eliteSfx.rule();
    requestAnimationFrame(() => {
      document.querySelector(`[data-testid="elite-stage-${s.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };
  const fight = (s: EliteStageView) => {
    if (!s.open) { toast.current?.show(s.lock); return; }
    if (view.tickets <= 0) { toast.current?.show(text.noTicket); return; }
    eliteSfx.enter();
    startElite(s.id);
  };
  const eliteSweepLock = sweepLock(state, 'elite', defaultContent());
  const askSweep = (s: EliteStageView, count: number) => {
    if (view.tickets < count) { toast.current?.show(text.noTicket); return; }
    setSweepAsk({ id: s.id, count });
  };
  const doSweep = async () => {
    if (!sweepAsk || sweeping) return;
    setSweeping(true);
    const r = await dispatchAsync({ kind: 'elite_sweep', elite: sweepAsk.id, count: sweepAsk.count });
    setSweeping(false);
    setSweepAsk(null);
    if (!r.ok) { toast.current?.show(r.error); return; }
    eliteSfx.sweep(sweepAsk.count);
    showReward(r.result.reward, r.result.equips);
    const line = lineAt(text.sweep, view.tickets + sweepAsk.count + chapter);
    if (line) toast.current?.show(line);
  };
  const onChest = (index: number) => {
    const ch = c.chests[index];
    if (!ch) return;
    if (!ch.ready) { uiSfx(); setChestView(index); return; }
    const r = dispatch({ kind: 'claim_elite_chest', chapter, index });
    if (!r.ok) { toast.current?.show(r.error); return; }
    eliteSfx.chest();
    showReward(r.result.reward, r.result.equips);
  };

  const viewChest = chestView !== null ? c.chests[chestView] : undefined;
  const sweepStage = sweepAsk ? c.stages.find(s => s.id === sweepAsk.id) : undefined;
  const ticketName = itemDef(view.ticket).name;

  return (
    <div className="el-tab no-scrollbar" data-testid="elite-tab">
      {quip && <p className="el-quip mb-1 text-center text-[12px] italic leading-snug">{quip}</p>}

      {/* Vé và tổng sao chương */}
      <div className="el-bar panel">
        <div className="el-bar-cell" data-testid="elite-tickets">
          <ItemIcon item={view.ticket} size={30} />
          <span className="min-w-0 leading-tight">
            <FitText className="block text-[10.5px] font-bold text-muted">{ticketName}</FitText>
            <span className="block text-[15px] font-extrabold"><span className={`num ${view.tickets > 0 ? 'text-gold' : 'text-lose'}`}>{view.tickets}</span><span className="text-muted"> / {view.cap}</span></span>
          </span>
        </div>
        <div className="el-bar-cell justify-end" data-testid="elite-stars">
          <StarRow star={1} max={1} size={26} />
          <span className="leading-tight">
            <span className="block text-[10.5px] font-bold text-muted">Sao chương</span>
            <span className="block text-[15px] font-extrabold"><span className="num text-gold">{c.stars}</span><span className="text-muted"> / {c.maxStars}</span></span>
          </span>
        </div>
      </div>

      {/* Thanh rương sao */}
      <div className="el-track" data-testid="elite-chests">
        <div className="el-track-bar"><Bar value={c.stars / Math.max(1, c.maxStars)} kind="gold" className="h-3" /></div>
        {c.chests.map(ch => {
          const st = ch.claimed ? 'is-claimed' : ch.ready ? 'is-ready' : 'is-locked';
          return (
            <button key={ch.index} type="button" data-sfx="none" className={`el-chest ${st}`} style={{ left: `${(ch.stars / c.maxStars) * 100}%` }}
              onClick={() => onChest(ch.index)} data-testid={`elite-chest-${ch.index}`} aria-label={`${text.chest} ${ch.stars} sao`}>
              <span className="el-chest-glow" />
              <img src={ch.claimed ? CHEST_OPEN : CHEST_CLOSED} alt="" draggable={false} className="el-chest-img" />
              <span className="el-chest-at num"><StarRow star={1} max={1} size={10} />{ch.stars}</span>
            </button>
          );
        })}
      </div>

      {/* Luật biến đổi của chương */}
      <div className="el-rules panel" data-testid="elite-rules">
        <div className="el-rules-h">Luật biến đổi</div>
        {c.def.modifiers.map((m, i) => {
          const t = modifierText(m);
          return (
            <div key={i} className="el-rule">
              <span className="el-rule-name">{t.name}</span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block text-[12.5px] font-bold">{t.desc}</span>
                {t.quip && <span className="block text-[11.5px] italic text-muted">{t.quip}</span>}
              </span>
            </div>
          );
        })}
      </div>

      {!c.open && <div className="el-chapter-lock" data-testid="elite-chapter-lock">{c.lock} để mở Tinh Anh chương {chapter}</div>}

      {c.stages.map(s => (
        <EliteStage key={s.id} stage={s} expanded={pick === s.id} isNext={view.next === s.id} power={power} enemyPower={enemyPowers.get(s.id) ?? 0}
          tickets={view.tickets} shard={pick === s.id ? shardOf(s) : null} weekLeft={weekLeft}
          onToggle={() => toggle(s)} onFight={() => fight(s)} onSweep={n => askSweep(s, n)} sweepLock={eliteSweepLock} />
      ))}

      {/* Câu hết vé, câu càn quét dài hơn bề ngang máy: cho chip xuống dòng. */}
      <Toast ref={toast} className="top-44 [&>div]:text-[15px]" />

      {viewChest && (
        <Modal onClose={() => setChestView(null)} testId="elite-chest-preview">
          <Panel tone="gold" corners title={`${text.chest} ${viewChest.stars} sao`} className="px-4 pb-4 text-center">
            <img src={viewChest.claimed ? CHEST_OPEN : CHEST_CLOSED} alt="" draggable={false} className={`mx-auto w-24 ${viewChest.claimed ? 'opacity-60' : ''}`} />
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {viewChest.reward.map(r => (
                <span key={r.item} className="el-reward-cell"><ItemIcon item={r.item} qty={r.qty} size={32} /><span className="num text-[14px]">{short(r.qty)}</span></span>
              ))}
            </div>
            <p className="mt-2 text-[13px] font-bold text-muted">
              {viewChest.claimed ? 'Đã nhận rương này.' : <>Cần <span className="num text-gold">{viewChest.stars}</span> sao trong chương, đang có <span className="num text-cream">{c.stars}</span>.</>}
            </p>
            <Button block className="mt-3" sfx="back" onClick={() => setChestView(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}

      {sweepAsk && sweepStage && (
        <Modal onClose={() => setSweepAsk(null)} testId="elite-sweep-modal">
          <Panel tone="gold" corners title={`Càn quét x${sweepAsk.count}`} className="px-4 pb-4 text-center">
            <div className="text-[15px] font-extrabold">Tinh Anh {sweepStage.id}</div>
            <div className="well mt-2 flex items-center justify-center gap-1.5 py-2 text-[14px] font-extrabold">
              Tốn <ItemIcon item={view.ticket} size={26} /><span className="num text-gold">{sweepAsk.count}</span>
              <span className="text-[12px] font-bold text-muted">(còn {view.tickets})</span>
            </div>
            <div className="mt-2 text-[10px] font-extrabold uppercase tracking-wider text-muted">Thưởng dự kiến</div>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {sweepStage.full.def.reward.map(r => (
                <span key={r.item} className="el-reward-cell"><ItemIcon item={r.item} qty={r.qty * sweepAsk.count} size={30} /><span className="num text-[13px]">{short(r.qty * sweepAsk.count)}</span></span>
              ))}
              {sweepStage.hero && (
                <span className="el-reward-cell">
                  <ItemIcon item={`manh_${sweepStage.hero}`} size={30} />
                  <span className="num text-[13px]">
                    {fmt(sweepStage.full.def.shards.qty * sweepAsk.count)}{sweepStage.full.def.shards.chance < 1 ? ` (${Math.round(sweepStage.full.def.shards.chance * 100)}%)` : ''}
                  </span>
                </span>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button sfx="back" onClick={() => setSweepAsk(null)}>Hủy</Button>
              <Button tone="ngoc" disabled={sweeping} onClick={() => void doSweep()} data-testid="elite-sweep-confirm">{sweeping ? 'Đang quét' : 'Càn quét'}</Button>
            </div>
          </Panel>
        </Modal>
      )}
    </div>
  );
}
