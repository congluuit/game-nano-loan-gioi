// Phòng Nhân Sự: công dụng cho tướng R. Luật ở @nxt/core reducers/retire.ts, số ở @nxt/data retire.json.
//   - RetirePanel: tấm mở từ màn Tướng. Hai tab: Mảnh thừa (phân rã hàng loạt, mặc định chọn hết phần thừa) và Cho nghỉ việc (chọn
//     nhiều tướng R, tướng đang dùng hiện lý do và không chọn được). Hàng đầu: Trợ Cấp đang có, nút nhận thưởng đủ sao, nút Đổi hàng
//     (mở Phòng Nhân Sự ở Cửa hàng). Mọi thao tác có khung xác nhận ghi rõ số nhận.
//   - RetireHeroBox: ô nhỏ ở tab Thức tỉnh của màn Tướng chi tiết cho một tướng R.
// Màn không tự kiểm luật: lý do chặn lấy từ retireView, lệnh gửi lên core, lỗi của core hiện ở Toast.
import { useMemo, useRef, useState } from 'react';
import { defaultContent, rCollectable, retireView } from '@nxt/core';
import type { RetireRow } from '@nxt/core';
import { content, itemDef, retireData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, selState, useGame } from '../../store';
import { Button, Modal, Segmented, Toast, fmt, uiSfx } from '../ui';
import type { ToastHandle } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { Portrait } from '../Portrait';
import { StarRow } from '../StarRow';
import './retire.css';

const CUR = retireData.currency;
type Tab = 'shards' | 'heroes';
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

/** Dữ liệu chung của Phòng Nhân Sự theo state hiện tại. */
function useRetire() {
  const state = useGame(selState);
  const c = defaultContent();
  const rows = useMemo(() => retireView(state, gameNow(), c), [state.heroes, state.items, state.lineups, state.expeditions.runs, state.resonance, state.friends, state.maze, state.codex]);
  const collect = useMemo(() => rCollectable(state, c), [state.heroes, state.codex]);
  return { state, rows, collect };
}

/** Phần thưởng nhận bằng lệnh claim_r_collection cho n tướng. */
function collectReward(n: number): Reward {
  return retireData.collection.reward.map(r => ({ item: r.item, qty: r.qty * n }));
}

function RewardLine({ reward }: { reward: Reward }) {
  return (
    <span className="rt-reward">
      {reward.map(r => (
        <span key={r.item} className="rt-reward-i"><ItemIcon item={r.item} size={20} /><b className="num">{fmt(r.qty)}</b></span>
      ))}
    </span>
  );
}

/** Khung xác nhận dùng chung. */
function Confirm({ title, lines, reward, warn, okLabel, onOk, onClose, testId }: {
  title: string; lines: string[]; reward: Reward; warn?: string; okLabel: string; onOk: () => void; onClose: () => void; testId: string;
}) {
  return (
    <Modal onClose={onClose} testId={testId}>
      <div className="panel panel-ngoc p-4 text-center">
        <div className="title-brush text-2xl text-ngoc">{title}</div>
        {lines.map(l => <div key={l} className="mt-1 text-[13px] font-bold">{l}</div>)}
        <div className="mt-2 flex justify-center"><RewardLine reward={reward} /></div>
        {warn && <div className="rt-warn mt-2">{warn}</div>}
        <div className="mt-4 flex gap-2">
          <Button tone="dark" className="flex-1" sfx="back" onClick={onClose}>Thôi</Button>
          <Button tone="son" className="gb-plain flex-1" sfx="none" onClick={onOk} data-testid={`${testId}-ok`}>{okLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Lệnh và báo kết quả dùng chung. */
function useRun(toast: React.RefObject<ToastHandle | null>) {
  const dispatch = useGame(s => s.dispatch);
  const showReward = useGame(s => s.showReward);
  return (cmd: Parameters<typeof dispatch>[0]) => {
    const r = dispatch(cmd);
    if (!r.ok) { toast.current?.show(reason(r.error), 2400); return false; }
    showReward(r.result.reward);
    return true;
  };
}

const heroName = (id: string) => content.heroes[id]?.name ?? id;

export function RetirePanel({ onClose }: { onClose: () => void }) {
  const { state, rows, collect } = useRetire();
  const openShop = useGame(s => s.openShop);
  const toast = useRef<ToastHandle>(null);
  const run = useRun(toast);
  const [tab, setTab] = useState<Tab>('shards');
  const [ask, setAsk] = useState<null | 'shards' | 'heroes' | 'collect'>(null);

  const extra = rows.filter(r => r.excess > 0);
  // Mảnh thừa: mặc định chọn hết; bỏ chọn từng tướng.
  const [skipShards, setSkipShards] = useState<Set<string>>(new Set());
  const pickedShards = extra.filter(r => !skipShards.has(r.heroId));
  const shardTotal = pickedShards.reduce((a, r) => a + r.excess, 0);

  const owned = rows.filter(r => r.owned);
  const [pickHeroes, setPickHeroes] = useState<Set<string>>(new Set());
  const heroesPicked = owned.filter(r => pickHeroes.has(r.heroId) && !r.block);
  const heroTotal = heroesPicked.reduce((a, r) => a + r.heroYield, 0);

  const toggle = (set: Set<string>, id: string, upd: (s: Set<string>) => void) => {
    uiSfx();
    const n = new Set(set);
    if (n.has(id)) n.delete(id); else n.add(id);
    upd(n);
  };

  const doShards = () => {
    setAsk(null);
    if (run({ kind: 'retire_shards', shards: pickedShards.map(r => ({ heroId: r.heroId, qty: r.excess })) })) setSkipShards(new Set());
  };
  const doHeroes = () => {
    setAsk(null);
    if (run({ kind: 'retire_heroes', heroIds: heroesPicked.map(r => r.heroId) })) setPickHeroes(new Set());
  };
  const doCollect = () => { setAsk(null); run({ kind: 'claim_r_collection' }); };

  return (
    <Modal onClose={onClose} testId="retire-panel" className="rt-modal">
      <div className="panel rt-panel">
        <div className="rt-head">
          <div className="min-w-0 flex-1">
            <div className="title-brush text-2xl text-gold">Phòng Nhân Sự</div>
            <div className="text-[11px] font-bold text-muted">Tướng R nghỉ việc hay mảnh R thừa đổi ra {itemDef(CUR).name}.</div>
          </div>
          <span className="rt-have" data-testid="retire-have"><ItemIcon item={CUR} size={24} /><b className="num">{fmt(state.items[CUR] ?? 0)}</b></span>
        </div>

        <div className="rt-bar">
          <Button size="sm" tone="gold" sfx="none" disabled={collect.length === 0} onClick={() => setAsk('collect')} data-testid="retire-collect">
            {collect.length > 0 ? `Thưởng đủ sao (${collect.length})` : 'Thưởng đủ sao'}
          </Button>
          <Button size="sm" tone="ngoc" sfx="none" onClick={() => { onClose(); openShop(retireData.shop); }} data-testid="retire-shop">Đổi hàng</Button>
        </div>

        <Segmented<Tab> value={tab} onChange={setTab} testId={v => `retire-tab-${v}`}
          options={[{ value: 'shards', label: `Mảnh thừa (${extra.length})` }, { value: 'heroes', label: `Cho nghỉ việc (${owned.length})` }]} />

        {tab === 'shards' ? (
          <>
            <div className="rt-note">Mảnh vượt số còn cần để mở và lên đủ sao. Mỗi mảnh ra {retireData.perShard} {itemDef(CUR).name}.</div>
            <div className="rt-list no-scrollbar" data-testid="retire-shard-list">
              {extra.length === 0 && <div className="rt-empty">Chưa có mảnh R thừa. Tướng R nào đủ sao rồi thì mảnh trùng về đây.</div>}
              {extra.map(r => (
                <RowCard key={r.heroId} r={r} on={!skipShards.has(r.heroId)} onClick={() => toggle(skipShards, r.heroId, setSkipShards)}
                  right={<><b className="num">{fmt(r.excess)}</b><span className="rt-unit">mảnh thừa</span></>} testId={`retire-shard-${r.heroId}`} />
              ))}
            </div>
            <div className="rt-foot">
              <span className="rt-sum">Nhận <ItemIcon item={CUR} size={20} /><b className="num" data-testid="retire-shard-total">{fmt(shardTotal * retireData.perShard)}</b></span>
              <Button tone="son" className="gb-plain" sfx="none" disabled={shardTotal === 0} onClick={() => setAsk('shards')} data-testid="retire-shards-go">Phân rã</Button>
            </div>
          </>
        ) : (
          <>
            <div className="rt-note">Tướng rời hẳn, hoàn 100% cấp và thức tỉnh, mảnh đã tiêu ra Trợ Cấp. Điểm Thiên Thư Lục giảm theo.</div>
            <div className="rt-list no-scrollbar" data-testid="retire-hero-list">
              {owned.length === 0 && <div className="rt-empty">Chưa có tướng R nào.</div>}
              {owned.map(r => (
                <RowCard key={r.heroId} r={r} on={pickHeroes.has(r.heroId) && !r.block} disabled={!!r.block}
                  onClick={() => (r.block ? toast.current?.show(r.block, 2200) : toggle(pickHeroes, r.heroId, setPickHeroes))}
                  right={r.block ? <span className="rt-block">{r.block.replace(heroName(r.heroId), '').trim()}</span>
                    : <><ItemIcon item={CUR} size={16} /><b className="num">{fmt(r.heroYield)}</b></>}
                  testId={`retire-hero-${r.heroId}`} />
              ))}
            </div>
            <div className="rt-foot">
              <span className="rt-sum">Nhận <ItemIcon item={CUR} size={20} /><b className="num" data-testid="retire-hero-total">{fmt(heroTotal)}</b></span>
              <Button tone="son" className="gb-plain" sfx="none" disabled={heroesPicked.length === 0} onClick={() => setAsk('heroes')} data-testid="retire-heroes-go">
                Cho nghỉ {heroesPicked.length > 0 ? heroesPicked.length : ''}
              </Button>
            </div>
          </>
        )}

        <div className="mt-2 flex">
          <Button tone="dark" className="flex-1" sfx="back" onClick={onClose} data-testid="retire-close">Đóng</Button>
        </div>
      </div>

      {ask === 'shards' && (
        <Confirm title="Phân rã mảnh thừa?" testId="retire-confirm-shards" okLabel="Phân rã" onOk={doShards} onClose={() => setAsk(null)}
          lines={[`${fmt(shardTotal)} mảnh của ${pickedShards.length} tướng R`]} reward={[{ item: CUR, qty: shardTotal * retireData.perShard }]} />
      )}
      {ask === 'heroes' && (
        <Confirm title="Cho nghỉ việc?" testId="retire-confirm-heroes" okLabel="Cho nghỉ" onOk={doHeroes} onClose={() => setAsk(null)}
          lines={[heroesPicked.map(r => heroName(r.heroId)).join(', ')]} reward={[{ item: CUR, qty: heroTotal }]}
          warn="Tướng rời đội vĩnh viễn. Chiêu mộ lại thì là người mới, cấp 1, sao khởi điểm. Cấp và thức tỉnh được hoàn đủ." />
      )}
      {ask === 'collect' && (
        <Confirm title="Thưởng đủ sao" testId="retire-confirm-collect" okLabel="Nhận" onOk={doCollect} onClose={() => setAsk(null)}
          lines={[collect.map(heroName).join(', ')]} reward={collectReward(collect.length)} />
      )}
      <Toast ref={toast} className="top-20" />
    </Modal>
  );
}

function RowCard({ r, on, disabled, right, onClick, testId }: {
  r: RetireRow; on: boolean; disabled?: boolean; right: React.ReactNode; onClick: () => void; testId: string;
}) {
  return (
    <button type="button" data-sfx="none" className={`rt-row ${on ? 'is-on' : ''} ${disabled ? 'is-off' : ''}`} onClick={onClick} data-testid={testId}
      aria-pressed={on}>
      <span className="rt-check" aria-hidden>{on ? <span className="rt-tick" /> : null}</span>
      <Portrait heroId={r.heroId} className="rt-face" />
      <span className="rt-name">
        <span className="rt-name-t">{heroName(r.heroId)}</span>
        {r.owned ? <StarRow star={r.star} max={r.maxStar} size={11} /> : <span className="rt-unit">chưa có tướng</span>}
      </span>
      <span className="rt-right">{right}</span>
    </button>
  );
}

/** Ô Phòng Nhân Sự ở tab Thức tỉnh của màn Tướng chi tiết (chỉ tướng R). */
export function RetireHeroBox({ heroId }: { heroId: string }) {
  const { rows, collect } = useRetire();
  const toast = useRef<ToastHandle>(null);
  const run = useRun(toast);
  const [ask, setAsk] = useState<null | 'shards' | 'hero'>(null);
  const r = rows.find(x => x.heroId === heroId);
  if (!r) return null;
  const canCollect = collect.includes(heroId);
  return (
    <div className="rt-box" data-testid="hd-retire">
      <div className="hdx-paper-k">Phòng Nhân Sự</div>
      <div className="rt-box-row">
        <span className="rt-box-t">Mảnh thừa <b className="num">{fmt(r.excess)}</b></span>
        <Button size="sm" tone="son" className="gb-plain" sfx="none" disabled={r.excess === 0} onClick={() => setAsk('shards')} data-testid="hd-retire-shards">Phân rã</Button>
      </div>
      {canCollect && (
        <div className="rt-box-row">
          <span className="rt-box-t">Đủ sao, có thưởng sưu tầm</span>
          <Button size="sm" tone="gold" sfx="none" onClick={() => run({ kind: 'claim_r_collection' })} data-testid="hd-retire-collect">Nhận</Button>
        </div>
      )}
      <div className="rt-box-row">
        <span className="rt-box-t">{r.block ? r.block : <>Cho nghỉ việc, nhận <ItemIcon item={CUR} size={16} /> <b className="num">{fmt(r.heroYield)}</b></>}</span>
        <Button size="sm" tone="dark" sfx="none" disabled={!!r.block} onClick={() => setAsk('hero')} data-testid="hd-retire-hero">Cho nghỉ</Button>
      </div>
      {ask === 'shards' && (
        <Confirm title="Phân rã mảnh thừa?" testId="hd-retire-confirm-shards" okLabel="Phân rã" onClose={() => setAsk(null)}
          onOk={() => { setAsk(null); run({ kind: 'retire_shards', shards: [{ heroId, qty: r.excess }] }); }}
          lines={[`${fmt(r.excess)} mảnh ${heroName(heroId)}`]} reward={[{ item: CUR, qty: r.excess * retireData.perShard }]} />
      )}
      {ask === 'hero' && (
        <Confirm title={`Cho ${heroName(heroId)} nghỉ việc?`} testId="hd-retire-confirm-hero" okLabel="Cho nghỉ" onClose={() => setAsk(null)}
          onOk={() => { setAsk(null); run({ kind: 'retire_heroes', heroIds: [heroId] }); }}
          lines={[`${r.star} sao, mảnh đã tiêu đổi ra Trợ Cấp`]} reward={[{ item: CUR, qty: r.heroYield }]}
          warn="Tướng rời đội vĩnh viễn. Chiêu mộ lại thì là người mới, cấp 1, sao khởi điểm. Cấp và thức tỉnh được hoàn đủ." />
      )}
      <Toast ref={toast} className="top-28" />
    </div>
  );
}
