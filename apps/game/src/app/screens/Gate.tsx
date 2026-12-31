// Màn Giữ Cổng Thiên Thư. Mở bằng openGate của store. Tông Giấy Mực (kit).
// Khung ScreenShell (tên Cổng là tiêu đề thư pháp, Về tròn ở đáy). Nút Đánh vẫn ở trong thẻ độ khó đang mở vì mỗi
// độ khó một nút.
// Từ trên xuống: tagline; cảnh Cổng (ảnh art-gate public/ui/gate/gate_0.webp trên nền đèn lồng, chưa mở thì mờ và có biển khóa);
// dải gỗ vé (còn trên trần, giờ phát vé mới) và nút cửa hàng Gạch Cổng (openShop('gach_cong'), kèm số xu_thuthanh); khung đội
// giữ cổng (5 HeroCard cỡ row, ô trống viền đứt, nhãn đội riêng hay "Đang dùng đội chiến dịch", nút Đội hình mở
// openFormation({ kind: 'gate' })) và lời khuyên defense (lineupAdvice nhánh defense theo sóng của độ khó đang mở; chữ lấy từ khóa
// advice của gate.vi.json nếu có, không thì chữ của advice); 3 thẻ độ khó dạng gấp mở (chạm thẻ là mở): tên, câu đùa, khóa với
// ải mở, kỷ lục điểm, 10 nấc sóng xa nhất (sóng boss tô son), khi mở thì thêm xem trước trận của tuần (boss sóng 5 và 10, quái
// thường, cấp quái, máu Cổng), bậc thưởng theo điểm (ItemIcon, bậc kỷ lục đã chạm đánh dấu) và nút Đánh; cuối là chỗ bảng xếp
// hạng tuần: chạm mở components/Leaderboard, offline bảng tự báo cần mạng.
// Dữ liệu: gateView(state, { now: gameNow(), content }) của @nxt/core; chữ gateTextOf của @nxt/data.
// Đánh: startGate(độ khó) gửi gate_start (trừ vé) rồi vào trận; hết vé báo text.noTicket bằng Toast, lỗi khác hiện chữ lỗi.
// BattleScreen nhánh Cổng gửi gate_submit khi hết trận; quay về màn này thì thẻ mở sẵn là độ khó vừa đánh (store.battleGate).
// data-testid: gate-tickets, gate-refill, gate-shop, gate-team, gate-team-label, gate-formation, gate-advice, gate-diff-<id>,
// gate-best-<id>, gate-waves-<id>, gate-lock-<id>, gate-preview-<id>, gate-rewards-<id>, gate-fight-<id>, gate-board, gate-run.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, gateView, sweepLock } from '@nxt/core';
import type { GateDifficultyView } from '@nxt/core';
import { content, gateData, gateRewardOf, gateTextOf, gateTierReward, itemDef, stageDef } from '@nxt/data';
import type { GateBattleDef, GateText } from '@nxt/data';
import { lineupAdvice } from '@nxt/sim';
import type { LineupAdvice } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { Button, fmt, Portrait, short, Toast, uiSfx, FitText } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import type { ToastHandle } from '../components/ui';
import { HeroCard } from '../components/HeroCard';
import { ItemIcon } from '../components/ItemIcon';
import { TicketTag } from '../components/TicketTag';
import { ShopTile } from '../components/ShopTile';
import { SweepButton } from '../components/SweepButton';
import { Leaderboard } from '../components/Leaderboard';
import { gateSfx } from '../../audio/gate';
import './gate.css';
import { assetUrl } from '../../assets/url';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const TEAM_SIZE = 5;
const ADVICE_SHOW = 3;
const LEVEL_LABEL: Record<LineupAdvice['level'], string> = { warn: 'Cần sửa', tip: 'Gợi ý', good: 'Chuẩn' };

/** Chữ màn có thêm khóa advice (ịch bản có thể thêm vào gate.vi.json: id lời khuyên tới một câu hoặc danh sách câu). */
type GateScreenText = GateText & { advice?: Record<string, string | string[]> };

/** Mili giây tới lần phát vé kế (mốc reset ngày game), cùng cách tính với Tinh Anh. */
function dayLeftMs(now: number): number {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR;
  return DAY - (((shifted % DAY) + DAY) % DAY);
}

function duration(ms: number): string {
  const h = Math.floor(ms / HOUR), m = Math.floor((ms % HOUR) / 60000);
  return h > 0 ? `${h} giờ ${m} phút` : `${Math.max(1, m)} phút`;
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;

/** Xem trước trận: boss theo sóng, quái thường (thứ tự xuất hiện), khoảng cấp quái. */
function previewOf(b: GateBattleDef) {
  const bosses: { wave: number; heroId: string; level: number }[] = [];
  const mobs: string[] = [];
  let lo = Infinity, hi = 0;
  b.waves.forEach((w, i) => {
    for (const u of w.units) {
      const lv = u.level ?? 1;
      if (u.boss) { bosses.push({ wave: i + 1, heroId: u.heroId, level: lv }); continue; }
      lo = Math.min(lo, lv); hi = Math.max(hi, lv);
      if (!mobs.includes(u.heroId)) mobs.push(u.heroId);
    }
  });
  return { bosses, mobs, lo: Number.isFinite(lo) ? lo : 0, hi };
}

/** Câu cho một lời khuyên: khóa advice của gate.vi.json (chọn câu theo số vé để đổi qua ngày), không thì chữ của advice. */
function adviceText(a: LineupAdvice, text: GateScreenText, n: number): string {
  const own = a.id ? text.advice?.[a.id] : undefined;
  if (typeof own === 'string' && own) return own;
  if (Array.isArray(own) && own.length) return own[Math.abs(n) % own.length]!;
  return a.text;
}

/** 10 nấc sóng: đã dọn tô ngọc, sóng boss to hơn viền son. */
function WavePips({ count, cleared, bossWaves, testId }: { count: number; cleared: number; bossWaves: readonly number[]; testId?: string }) {
  return (
    <span className="gt-pips" data-testid={testId} aria-label={`Xa nhất sóng ${cleared} trên ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`gt-pip ${i < cleared ? 'is-on' : ''} ${bossWaves.includes(i + 1) ? 'is-boss' : ''}`} />
      ))}
    </span>
  );
}

function DiffCard({ d, index, open, featureOpen, tickets, hasTeam, onToggle, onFight, vipLock, onToast }: {
  d: GateDifficultyView; index: number; open: boolean; featureOpen: boolean; tickets: number; hasTeam: boolean; onToggle: () => void; onFight: () => void;
  /** Khóa càn quét theo VIP (sweepLock), rỗng là mở. */
  vipLock: string; onToast: (line: string) => void;
}) {
  const text = gateTextOf();
  const gd = defaultContent().gate;
  const name = text.difficulties[d.id]?.name ?? d.id;
  const desc = text.difficulties[d.id]?.desc ?? '';
  const bossWaves = gd.waves.bosses.map(b => b.wave);
  const preview = useMemo(() => (d.battle ? previewOf(d.battle) : null), [d.battle]);
  const reached = d.best > 0 ? gateRewardOf(d.def, d.best) : null;
  const reachedAt = reached ? d.def.rewards.indexOf(reached) : -1;
  const mult = d.def.scoreMult;
  // Tính năng chưa mở thì gateLock trả chữ khóa tính năng cho cả ba thẻ; thẻ hiện ải mở riêng của độ khó (không sớm hơn tính năng).
  const lockText = featureOpen ? d.lock : `Mở ở ải ${stageDef(d.def.unlockStage).label}`;
  return (
    <div className={`gt-diff gt-diff-${index} ${open ? 'is-open' : ''} ${d.open ? '' : 'is-locked'}`} data-testid={`gate-diff-${d.id}`}>
      <button type="button" className="gt-diff-head" onClick={onToggle} aria-expanded={open} data-sfx="none">
        <span className="gt-seal font-brush">{name}</span>
        <span className="min-w-0 flex-1 text-left">
          <span className="gt-diff-desc">{desc}</span>
          {d.open ? (
            <span className="gt-diff-rec">
              <span>Kỷ lục <b className="num" data-testid={`gate-best-${d.id}`}>{d.best > 0 ? fmt(d.best) : 'chưa có'}</b></span>
              <WavePips count={gd.waves.count} cleared={d.bestWaves} bossWaves={bossWaves} testId={`gate-waves-${d.id}`} />
            </span>
          ) : (
            <span className="gt-diff-lock" data-testid={`gate-lock-${d.id}`}>{lockText}</span>
          )}
        </span>
        {mult !== 1 && <span className="gt-mult num">x{String(mult).replace('.', ',')}</span>}
      </button>

      {open && (
        <div className="gt-diff-body animate-rise">
          {preview && d.battle ? (
            <div className="gt-preview" data-testid={`gate-preview-${d.id}`}>
              <div className="gt-box-tag">Tuần này kéo tới</div>
              <div className="gt-foes">
                {preview.bosses.map(b => (
                  <span key={`${b.wave}-${b.heroId}`} className="gt-foe is-boss" title={heroName(b.heroId)}>
                    <Portrait heroId={b.heroId} flip className="gt-foe-face"><span className="gt-foe-lv num">{b.level}</span></Portrait>
                    <span className="gt-foe-tag">Sóng {b.wave}</span>
                  </span>
                ))}
                <span className="gt-foe-sep" />
                {preview.mobs.slice(0, 4).map(id => (
                  <span key={id} className="gt-foe" title={heroName(id)}>
                    <Portrait heroId={id} flip className="gt-foe-face" />
                  </span>
                ))}
              </div>
              <div className="gt-facts">
                <span>Boss <b>{preview.bosses.map(b => heroName(b.heroId)).join(', ')}</b></span>
                <span>Quái cấp <b className="num">{preview.lo}</b> đến <b className="num">{preview.hi}</b></span>
                <span>Máu Cổng <b className="num">{fmt(d.battle.gate.hp)}</b></span>
              </div>
            </div>
          ) : (
            <div className="gt-preview is-empty">Mở độ khó này để xem quái và boss của tuần.</div>
          )}

          <div className="gt-rewards" data-testid={`gate-rewards-${d.id}`}>
            <div className="gt-box-tag">Thưởng theo điểm{mult !== 1 ? `, điểm nhân ${String(mult).replace('.', ',')}` : ''}</div>
            {d.def.rewards.map((t, i) => (
              <div key={t.score} className={`gt-tier ${i <= reachedAt ? 'is-reached' : ''} ${i === reachedAt ? 'is-best' : ''}`}>
                <span className="gt-tier-score">{t.score === 0 ? 'Có tham gia' : <>Từ <b className="num">{fmt(t.score)}</b></>}</span>
                <span className="gt-tier-items">
                  {(d.battle ? gateTierReward(t, d.battle.stage) : t.reward).map(r => (
                    <span key={r.item} className="gt-tier-cell" title={itemDef(r.item).name}>
                      <ItemIcon item={r.item} qty={r.qty} size={22} />
                      <span className="num">{short(r.qty)}</span>
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>

          <Button tone={tickets > 0 ? 'son' : 'dark'} block size="lg" className="mt-2" disabled={!d.open} shine={d.open && tickets > 0 && hasTeam}
            sfx="none" onClick={onFight} data-testid={`gate-fight-${d.id}`}>
            {!d.open ? 'Chưa mở' : tickets > 0 ? <>Đánh<TicketTag item={gateData.ticket} /></> : 'Hết vé hôm nay'}
          </Button>
          {/* Càn quét mọi vé còn theo kỷ lục điểm của độ khó này. */}
          {d.open && (
            <div className="mt-1.5">
              <SweepButton block testId={`gate-sweep-${d.id}`} label={`Càn quét x${tickets} theo kỷ lục`} lock={vipLock}
                why={d.best <= 0 ? 'Đánh một trận để có kỷ lục' : tickets <= 0 ? 'Hết vé hôm nay' : ''}
                cmd={{ kind: 'gate_sweep', difficulty: d.id, count: Math.max(1, tickets) }}
                onDone={m => onToast(`Càn quét ${String(m['count'] ?? 0)} lượt theo kỷ lục ${fmt(Number(m['score'] ?? 0))} điểm`)} onError={onToast} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function Gate() {
  const state = useGame(selState);
  const lastGate = useGame(s => s.battleGate?.difficulty ?? null);
  const { startGate, openFormation, openShop } = useGame.getState();
  const c = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 30000); return () => clearInterval(t); }, []);
  const view = gateView(state, { now: Math.max(now, gameNow()), content: c });
  const text = gateTextOf() as GateScreenText;
  const toast = useRef<ToastHandle>(null);
  const [board, setBoard] = useState(false);

  // Thẻ mở sẵn: độ khó vừa đánh, không thì độ khó cao nhất đã mở, không thì thẻ đầu.
  const defaultPick = (lastGate && view.difficulties.some(d => d.id === lastGate) ? lastGate : null)
    ?? [...view.difficulties].reverse().find(d => d.open)?.id ?? view.difficulties[0]?.id ?? '';
  const [picked, setPicked] = useState<string | null>(null);
  const pick = picked ?? defaultPick;
  const pickView = view.difficulties.find(d => d.id === pick);

  const team = useMemo(() => lineupInput(state, view.lineup), [view.lineup, state.heroes, state.equipment]);
  const waves = pickView?.battle?.waves ?? view.difficulties.find(d => d.battle)?.battle?.waves;
  const advice = useMemo(
    () => lineupAdvice(team, content, [], [], { mode: 'defense', ...(waves ? { waves } : {}) }),
    [team, waves]
  );
  const tip = text.tips.length ? text.tips[Math.floor(now / DAY) % text.tips.length] : '';

  const ticketName = itemDef(view.ticket).name;
  const coins = state.items[c.gate.currency] ?? 0;
  const full = view.tickets >= view.cap;
  const anyOpen = view.difficulties.some(d => d.open);

  const toggle = (id: string, index: number) => {
    // Mở thẻ độ khó kêu tiếng chọn theo độ khó (trầm dần khi khó hơn); đóng thẻ là tiếng bấm thường.
    if (pick === id) uiSfx(); else gateSfx.pick(index);
    setPicked(pick === id ? '' : id);
    requestAnimationFrame(() => {
      document.querySelector(`[data-testid="gate-diff-${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  };
  const fight = (d: GateDifficultyView) => {
    if (!d.open) { toast.current?.show(d.lock); return; }
    if (view.lineup.length === 0) { toast.current?.show('Đội giữ cổng chưa có ai. Bấm Đội hình để xếp.'); return; }
    if (view.tickets <= 0) { toast.current?.show(text.noTicket); return; }
    gateSfx.enter();
    const err = startGate(d.id);
    if (err) toast.current?.show(err);
  };

  const slots = Array.from({ length: TEAM_SIZE }, (_, i) => view.lineup[i] ?? null);

  return (
    <ScreenShell className="gt-screen" title={text.name} testId="gate" bodyClassName="px-3 pb-4">
        <p className="gt-tagline">{text.tagline}</p>

        {/* Cảnh Cổng */}
        <div className={`gt-scene ${view.unlocked ? '' : 'is-locked'}`} data-testid="gate-scene">
          <img className="gt-gate" src={assetUrl('/ui/gate/gate_0.webp')} alt="Cổng Thiên Thư" width={720} height={334} draggable={false} decoding="async" />
          {!view.unlocked && <div className="gt-lockboard" data-testid="gate-lock"><span className="font-brush text-[17px]">Cổng chưa mở</span><span>{view.lock}</span></div>}
        </div>

        {/* Vé và cửa hàng */}
        <div className="gt-bar panel">
          <div className="gt-bar-cell" data-testid="gate-ticket-box">
            <ItemIcon item={view.ticket} size={32} />
            <span className="min-w-0 leading-tight">
              <FitText className="block text-[10.5px] font-bold text-muted">{ticketName}</FitText>
              <span className="block text-[16px] font-extrabold">
                <span className={`num ${view.tickets > 0 ? 'text-gold' : 'text-lose'}`} data-testid="gate-tickets">{view.tickets}</span>
                <span className="text-muted"> / {view.cap}</span>
              </span>
              <FitText className="block text-[10.5px] font-bold text-muted" data-testid="gate-refill">
                {!view.unlocked ? 'Phát khi mở Cổng' : full ? 'Đầy vé, mai phát tiếp' : `Vé mới sau ${duration(dayLeftMs(now))}`}
              </FitText>
            </span>
          </div>
          <ShopTile item={c.gate.currency} coins={coins} onClick={() => openShop('gach_cong')} testId="gate-shop" coinsTestId="gate-coins" />
        </div>

        {view.run && (
          <div className="gt-run" data-testid="gate-run">Lượt trước bỏ dở giữa trận, vé đã dùng. Đánh lượt mới để ghi điểm.</div>
        )}

        {/* Đội giữ cổng và lời khuyên */}
        <div className="panel frame-corners-sm gt-team mt-5 px-2.5 pb-2.5 pt-5" data-testid="gate-team">
          <div className="ribbon">Đội giữ cổng</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-extrabold" data-testid="gate-team-label">
              {view.lineupKey === 'gate'
                ? <span className="text-gold">Đội riêng của Cổng</span>
                : <span className="text-muted">Đang dùng đội chiến dịch</span>}
            </span>
            <Button tone="ngoc" size="sm" onClick={() => openFormation({ kind: 'gate' })} data-testid="gate-formation">Đội hình</Button>
          </div>
          <div className="gt-cards mt-1.5">
            {slots.map((s, i) => s ? (
              <span key={s.heroId} className="gt-card">
                <HeroCard heroId={s.heroId} size="row" level={state.heroes[s.heroId]?.level} />
                <span className="gt-card-lv num">Cấp {state.heroes[s.heroId]?.level ?? 1}</span>
              </span>
            ) : (
              <button key={`empty-${i}`} type="button" className="gt-card is-empty" onClick={() => openFormation({ kind: 'gate' })} aria-label="Xếp tướng">
                <span className="gt-card-hole">Trống</span>
              </button>
            ))}
          </div>

          <div className="paper gt-advice mt-2" data-testid="gate-advice">
            <div className="gt-advice-head">
              <span className="title-brush-ink text-[15px]">Quân sư dặn</span>
            </div>
            {advice.length === 0 ? (
              <div className="gt-advice-row"><span className="gt-lv is-tip">Mẹo</span><span>{tip}</span></div>
            ) : (
              advice.slice(0, ADVICE_SHOW).map((a, i) => (
                <div key={`${a.id ?? i}-${i}`} className="gt-advice-row" data-testid={`gate-advice-${a.id ?? i}`}>
                  <span className={`gt-lv is-${a.level}`}>{LEVEL_LABEL[a.level]}</span>
                  <span>{adviceText(a, text, view.tickets + i)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Ba độ khó */}
        <div className="gt-diffs mt-3">
          {view.difficulties.map((d, i) => (
            <DiffCard key={d.id} d={d} index={i} open={pick === d.id} featureOpen={view.unlocked} tickets={view.tickets} hasTeam={view.lineup.length > 0}
              onToggle={() => toggle(d.id, i)} onFight={() => fight(d)}
              vipLock={sweepLock(state, 'gate', c)} onToast={line => toast.current?.show(line)} />
          ))}
        </div>
        {!anyOpen && view.unlocked && <div className="mt-1 text-center text-[11.5px] font-bold text-muted">Qua thêm ải chiến dịch để mở độ khó đầu tiên.</div>}

        {/* Bảng xếp hạng tuần: chạm mở Leaderboard, offline thì bảng tự báo cần mạng */}
        <button type="button" className="gt-board is-open mt-3" data-sfx="none" onClick={() => { uiSfx(); setBoard(true); }} data-testid="gate-board">
          <span className="font-brush text-[16px]">Bảng xếp hạng tuần</span>
          <span className="text-[11.5px] font-bold">Kỷ lục điểm cao nhất tuần của mọi người, chốt thứ Hai 05:00</span>
        </button>
      <Toast ref={toast} />
      {board && <Leaderboard board="gate" art={assetUrl('/ui/gate/gate_0.webp')} onClose={() => setBoard(false)} />}
    </ScreenShell>
  );
}
