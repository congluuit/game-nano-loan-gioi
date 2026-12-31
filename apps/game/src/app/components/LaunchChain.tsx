// Thẻ Nhập Môn của sự kiện ra mắt UR. Nằm trong thân EventCard khi run.chain có (EventRunView.chain của
// @nxt/core, reducers/events-chain.ts). Tông Sơn Thủy, lớp riêng ở launch-chain.css (tiền tố lc-).
// Từ trên xuống: tranh UR của tuần (splash có sẵn của tướng ở public/ui/splash, chưa có thì chân dung) kèm tên và câu "Nhập Môn";
// danh sách bước tuần tự: bước đã nhận đóng dấu, bước đang làm nổi lên có thanh đếm n/target, nút Đi tới (step.goto) và nút Nhận
// khi đủ (canClaim), bước sau mờ. Thưởng mỗi bước là resolved của view (đã cộng mảnh UR của lượt).
// Chữ bước: text của sự kiện (eventTextOf(id).steps[i] nếu kịch bản có), không có thì câu theo luật đếm (ruleLabel như EventCard).
// data-testid: launch-chain-<id>, launch-step-<id>-<i>, launch-claim-<id>-<i>, launch-go-<id>-<i>, launch-ur-<id>.
import type { CSSProperties } from 'react';
import type { EventRunView } from '@nxt/core';
import { content, eventTextOf, itemDef } from '@nxt/data';
import type { EventChainStep } from '@nxt/data';
import { Button, short, uiSfx } from './ui';
import { ItemIcon } from './ItemIcon';
import { Portrait, factionColor } from './Portrait';
import { splashUrl, useHasSplash } from './HeroSplash';
import './launch-chain.css';

export interface ChainGo { label: string; go: () => void }

/** Chữ một bước: kịch bản có thì dùng, không thì câu theo luật đếm (rule). */
function stepText(id: string, i: number, step: EventChainStep | undefined, rule: (event: string, filter?: EventChainStep['filter']) => string, vars: Record<string, string | number>): string {
  const t = eventTextOf(id) as { steps?: unknown };
  const s = Array.isArray(t.steps) ? t.steps[i] : undefined;
  const raw = typeof s === 'string' ? s
    : typeof s === 'object' && s && typeof (s as { name?: unknown }).name === 'string' ? (s as { name: string }).name : '';
  if (raw) return raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return step ? rule(step.event, step.filter) : `Bước ${i + 1}`;
}

/** Tranh UR của tuần: splash có sẵn, chưa có thì chân dung. */
export function LaunchUrArt({ heroId, className = '' }: { heroId: string; className?: string }) {
  const has = useHasSplash(heroId);
  return (
    <span className={`lc-ur ${className}`} style={{ '--lc-fc': factionColor(heroId) } as CSSProperties}>
      {has ? <img src={splashUrl(heroId)} alt="" draggable={false} className="lc-ur-img" />
        : has === false ? <Portrait heroId={heroId} className="lc-ur-face" /> : null}
    </span>
  );
}

export function LaunchChain({ run, live, locked, rule, goOf, onClaim }: {
  run: EventRunView;
  live: boolean;
  locked?: boolean;
  rule: (event: string, filter?: EventChainStep['filter']) => string;
  goOf: (goto: string | undefined) => ChainGo | null;
  onClaim: (index: number) => void;
}) {
  const chain = run.chain;
  if (!chain) return null;
  const def = run.def;
  const steps = def.chain?.steps ?? [];
  const ur = run.featured;
  const urName = ur ? content.heroes[ur]?.name ?? ur : '';
  const total = chain.steps.length;
  const done = chain.steps.filter(s => s.done).length;
  return (
    <div className="lc" data-testid={`launch-chain-${def.id}`}>
      <div className="lc-head">
        {ur && <LaunchUrArt heroId={ur} className="lc-head-art" />}
        <span className="lc-head-txt">
          <span className="lc-title font-brush">Nhập Môn</span>
          {ur && <span className="lc-ur-name" data-testid={`launch-ur-${def.id}`}>Theo chân {urName}</span>}
          <span className="lc-count">Đã xong <b className="num">{done}</b>/<span className="num">{total}</span> bước. Làm lần lượt, chưa có tướng vẫn làm được.</span>
        </span>
      </div>
      <ol className="lc-steps">
        {chain.steps.map(s => {
          const step = steps[s.index];
          const label = stepText(def.id, s.index, step, rule, { hero: urName || 'tướng mới', n: s.target, target: s.target });
          const go = s.current && !s.done ? goOf(s.goto ?? step?.goto) : null;
          const ready = s.current && chain.canClaim;
          const pct = s.target > 0 ? Math.min(1, s.n / s.target) : 0;
          const cls = s.done ? 'is-done' : s.current ? 'is-current' : 'is-later';
          return (
            <li key={s.index} className={`lc-step ${cls} ${ready ? 'is-ready' : ''}`} data-testid={`launch-step-${def.id}-${s.index}`}>
              <span className="lc-no num">{s.index + 1}</span>
              <span className="lc-main">
                <span className="lc-label">{label}</span>
                {s.current && !s.done && (
                  <span className="lc-bar">
                    <span className="lc-bar-fill" style={{ transform: `scaleX(${pct.toFixed(4)})` }} />
                    <span className="lc-bar-n num">{short(Math.min(s.n, s.target))}/{short(s.target)}</span>
                  </span>
                )}
                {s.resolved.length > 0 && (
                  <span className="lc-reward">
                    {s.resolved.map(r => (
                      <span key={r.item} className="lc-reward-cell" title={itemDef(r.item).name}>
                        <ItemIcon item={r.item} qty={r.qty} size={20} />
                        <span className="num">{short(r.qty)}</span>
                      </span>
                    ))}
                  </span>
                )}
              </span>
              <span className="lc-act">
                {s.done ? <span className="lc-stamp font-brush">Đã nhận</span>
                  : ready ? (
                    <Button tone="gold" size="sm" sfx="none" onClick={() => onClaim(s.index)} data-testid={`launch-claim-${def.id}-${s.index}`}>Nhận</Button>
                  ) : go && live && !locked ? (
                    <Button tone="ngoc" size="sm" sfx="none" onClick={() => { uiSfx(); go.go(); }} data-testid={`launch-go-${def.id}-${s.index}`}>Đi tới</Button>
                  ) : null}
              </span>
            </li>
          );
        })}
      </ol>
      {total > 0 && done === total && <p className="lc-all font-brush">Đã nhập môn xong. Sư phụ gật gù.</p>}
    </div>
  );
}
