// Tab Bảo Vật ở màn Tướng chi tiết: icon, tên, câu hài, riêng hay chung theo vai, cấp trên tối đa,
// chỉ số cộng ở cấp hiện tại và cấp kế, các mốc tier (đang bật, kế tiếp), nút Mở hay Nâng cấp (giữ để nâng liên tục như cường hóa),
// dòng Mảnh Bảo Vật kèm Đi lấy, biển khóa khi chưa mở tính năng hay chưa đủ sao.
// Trạng thái và chi phí lấy từ artifactStatus của @nxt/core; chữ lấy từ artifactTextOf, artifactName của @nxt/data.
// Icon: public/ui/artifacts/manifest.json (khóa id Bảo Vật tới đường dẫn ảnh); chưa có ảnh thì chữ viết tắt trên nền màu vai.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { artifactStatus, defaultContent } from '@nxt/core';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import type { Bonus } from '@nxt/sim';
import { artifactName, artifactTextOf, content, ROLE_NAMES, STAT_NAMES } from '@nxt/data';
import type { ArtifactTier } from '@nxt/data';
import { useGame } from '../store';
import { artifactSfx } from '../../audio/expedition';
import { Button, JadeButton } from './ui';
import { EnhanceFx } from './EnhanceFx';
import { initials } from './Portrait';
import { Cost, haveOf, missingOf, MissingLine, StockLine, useHold } from './HeroCost';
import './hero-extra.css';
import { assetUrl } from '../../assets/url';

// Icon

let manifest: Promise<Record<string, string>> | null = null;
let known: Record<string, string> | null = null;

function loadManifest() {
  manifest ??= fetch(assetUrl('/ui/artifacts/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then((m: unknown) => {
      // Dạng chính là { id: đường dẫn }; danh sách id thì đường dẫn mặc định /ui/artifacts/<id>.webp.
      if (Array.isArray(m)) return Object.fromEntries((m as string[]).map(id => [id, assetUrl(`/ui/artifacts/${id}.webp`)]));
      return m && typeof m === 'object' ? (m as Record<string, string>) : {};
    })
    .catch(() => ({}))
    .then(m => (known = m));
  return manifest;
}

function useArtifactIcon(id: string): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(() => (known ? known[id] ?? null : undefined));
  useEffect(() => {
    let alive = true;
    void loadManifest().then(m => { if (alive) setSrc(m[id] ?? null); });
    return () => { alive = false; };
  }, [id]);
  return src;
}

/** Màu nền ô icon: Bảo Vật riêng theo phe của tướng, Bảo Vật chung theo vai (màu bậc SR cho mọi vai, cho trầm). */
function artifactColor(hero?: string) {
  const f = hero ? content.heroes[hero]?.faction : undefined;
  return f ? `var(--color-${f})` : 'var(--color-sr)';
}

export function ArtifactIcon({ id, hero, size = 72, locked, className = '' }: { id: string; hero?: string; size?: number; locked?: boolean; className?: string }) {
  const src = useArtifactIcon(id);
  const name = artifactName(id);
  return (
    <div className={`hx-art-icon ${locked ? 'is-locked' : ''} ${className}`} style={{ '--ac': artifactColor(hero), width: size, height: size } as CSSProperties}
      title={name} aria-label={name}>
      {src
        ? <img src={src} alt="" draggable={false} />
        : src === null && <span className="hx-art-initials">{initials(name)}</span>}
    </div>
  );
}

// Mảnh nhỏ

/** Phần trăm một chữ số thập phân, dấu phẩy kiểu Việt (0,008 thành 0,8%). */
const pct = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString('vi-VN')}%`;
const statName = (b: Bonus) => STAT_NAMES[b.stat] ?? b.stat;

function StatRows({ def, bonus, next }: { def: { stats: Bonus[] }; bonus: Bonus[]; next: Bonus[] | null }) {
  return (
    <div className="paper-well space-y-0.5 px-2.5 py-1.5" data-testid="hd-artifact-stats">
      {def.stats.map(s => {
        const cur = bonus.find(b => b.stat === s.stat)?.value ?? 0;
        const nx = next?.find(b => b.stat === s.stat)?.value;
        return (
          <div key={s.stat} className="flex items-baseline gap-2 text-[13px] font-bold">
            <span className="flex-1">{statName(s)}</span>
            <span className={`num text-[15px] font-extrabold ${cur > 0 ? 'text-gold-deep' : 'text-inkmuted'}`}>+{pct(cur)}</span>
            {nx !== undefined && <span className="num w-[86px] text-right text-[11px] text-ngoc-deep">cấp kế +{pct(nx)}</span>}
          </div>
        );
      })}
      <div className="text-[10px] font-bold text-inkmuted">Mỗi cấp cộng {def.stats.map(s => `${statName(s)} +${pct(s.value)}`).join(', ')}.</div>
    </div>
  );
}

type TierState = 'on' | 'past' | 'next' | 'later';

function TierRow({ t, state }: { t: ArtifactTier; state: TierState }) {
  const label = state === 'on' ? 'Đang bật' : state === 'next' ? 'Mốc kế' : state === 'past' ? 'Đã thay' : 'Sau này';
  return (
    <div className={`hx-tier is-${state}`} data-testid={`hd-artifact-tier-${t.at}`}>
      <span className="hx-tier-at"><span className="text-[9px]">Cấp</span><span className="num text-[15px] leading-none">{t.at}</span></span>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-extrabold uppercase tracking-wider">{label}</div>
        <div className="text-[12px] font-semibold leading-snug">{t.desc}</div>
      </div>
    </div>
  );
}

// Bảng chính

export function ArtifactPanel({ heroId, state, run }: { heroId: string; state: PlayerState; run: (cmd: Command, opts?: { quiet?: boolean }) => ApplyResult }) {
  const st = useMemo(() => artifactStatus(state, heroId, { now: Date.now(), content: defaultContent() }), [state, heroId]);
  const [fx, setFx] = useState<{ key: number; lv: number; big: boolean } | null>(null);
  const text = artifactTextOf();

  const flash = (lv: number, big: boolean) => setFx(f => ({ key: (f?.key ?? 0) + 1, lv, big }));
  const tierAt = (lv: number) => !!st?.def.tiers.some(t => t.at === lv);

  /** Nâng một cấp; trả true khi còn nâng tiếp được và chưa chạm mốc (cho nút giữ). */
  const upgradeOnce = (quiet: boolean) => {
    const r = run({ kind: 'artifact_upgrade', heroId, times: 1 }, { quiet });
    if (!r.ok) return false;
    const lv = r.state.heroes[heroId]?.artifactLv ?? 0;
    const max = st?.max ?? 0;
    const big = tierAt(lv) || lv >= max;
    flash(lv, big);
    artifactSfx.upgrade(lv);
    // Tới mốc (màn lễ lớn) thì dừng giữ, để màn lễ chiếu trọn chứ không bị dựng lại ở lần nâng kế.
    return lv < max && !big;
  };
  const steps = useRef(0);
  const hold = useHold(() => { upgradeOnce(false); }, () => { const ok = upgradeOnce(steps.current > 0); steps.current++; return ok; });

  if (!st) {
    return <div className="paper-well px-3 py-3 text-center text-[13px] text-inkmuted">Tướng này không mang Bảo Vật. Tay không bắt giặc.</div>;
  }
  const { def, lv, max } = st;
  const flavor = text.names[def.id]?.flavor;
  const owner = def.hero ? content.heroes[def.hero]?.name : undefined;
  const nextTier = def.tiers.find(t => t.at > lv);
  const tiers = def.tiers.map(t => {
    const s: TierState = st.tier === t ? 'on' : t.at <= lv ? 'past' : t === nextTier ? 'next' : 'later';
    return { t, s };
  });
  const missing = st.block === '' ? missingOf(state, st.cost) : [];

  const unlock = () => {
    const r = run({ kind: 'artifact_unlock', heroId });
    if (r.ok) { flash(1, true); artifactSfx.unlock(); }
  };

  // Biển khóa: chưa mở tính năng (theo ải) hay tướng chưa đủ sao (chỉ khi chưa mở Bảo Vật).
  const lockText = !st.unlocked ? st.lock
    : lv === 0 && st.block && st.block !== 'Đã tối đa' ? (st.block === `Cần ${st.star} sao` ? text.locked.replace('{star}', String(st.star)) : st.block) : '';

  return (
    <div className="space-y-2" data-testid="hd-artifact">
      {lockText && (
        <div className="hx-lock" data-testid="hd-artifact-lock">
          <span className="hx-lock-tag">Khóa</span>
          <span className="min-w-0 flex-1">{lockText}</span>
        </div>
      )}

      <div className="flex gap-3">
        <div className="relative shrink-0">
          <ArtifactIcon id={def.id} hero={def.hero} size={76} locked={lv === 0} />
          {fx && <EnhanceFx key={fx.key} plus={fx.lv} big={fx.big} onDone={() => setFx(f => (f?.key === fx.key ? null : f))} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="title-brush-ink text-[20px] leading-tight" data-testid="hd-artifact-name">{artifactName(def.id)}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            <span className={`chip chip-paper !px-2 text-[11px] ${st.own ? 'text-son-deep' : 'text-ngoc-deep'}`}>
              {st.own ? `${text.own}${owner ? ` của ${owner}` : ''}` : `${text.shared}: ${ROLE_NAMES[def.role ?? ''] ?? def.role}`}
            </span>
            <span key={lv} className={`hx-art-lv num ${fx ? 'animate-pop-in' : ''}`} data-testid="hd-artifact-lv">
              Cấp {lv}<span className="text-[11px] text-inkmuted">/{max}</span>
            </span>
          </div>
          {flavor && <div className="mt-0.5 text-[12px] italic leading-snug text-inkmuted">"{flavor}"</div>}
        </div>
      </div>

      {/* Vạch cấp: mỗi ô một cấp, ô có mốc tier viền son. */}
      <div className="hx-pips" aria-hidden>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`${i < lv ? 'is-on' : ''} ${tierAt(i + 1) ? 'is-tier' : ''}`} />
        ))}
      </div>

      <StatRows def={def} bonus={st.bonus} next={st.next?.bonus ?? null} />

      <div className="space-y-1">
        {tiers.map(({ t, s }) => <TierRow key={t.at} t={t} state={s} />)}
      </div>

      {/* Nút Mở hay Nâng cấp. Nâng cấp giữ để nâng liên tục; lỗi (thiếu tài nguyên, lệnh chưa làm) hiện Toast. */}
      {st.unlocked && st.cost && (
        lv === 0 ? (
          <Button tone="ngoc" block shine={st.block === '' && st.canPay} disabled={st.block !== ''} sfx="none" onClick={unlock} data-testid="hd-artifact-unlock">
            <span>{text.unlock}</span>
            <span className="ml-auto flex gap-1">{st.cost.map(c => <Cost key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={20} dark />)}</span>
          </Button>
        ) : (
          <JadeButton sfx="none" data-testid="hd-artifact-upgrade" disabled={st.block !== ''} className="gb-wide gb-row-spread touch-none select-none"
            onPointerDown={e => { steps.current = 0; hold.onPointerDown(e); }} onContextMenu={e => e.preventDefault()}
            onClick={e => { if (e.detail === 0) upgradeOnce(false); }}>
            <span className="flex flex-col items-start leading-tight">
              <span>{text.upgrade} lên {lv + 1}</span>
              <span className="text-[10px] font-bold opacity-80">giữ để nâng liên tục</span>
            </span>
            <span className="ml-auto flex gap-1">{st.cost.map(c => <Cost key={c.item} item={c.item} qty={c.qty} have={haveOf(state, c.item)} size={20} dark />)}</span>
          </JadeButton>
        )
      )}
      {st.unlocked && !st.cost && (
        <div className="paper-well px-3 py-1.5 text-center text-[13px] font-extrabold text-gold-deep" data-testid="hd-artifact-max">{text.max}. Bảo Vật đã hết chỗ để to thêm.</div>
      )}
      {/* Nâng nhiều cấp một lần (artifact_upgrade times), dừng khi thiếu tài nguyên hay tới cấp tối đa. */}
      {st.unlocked && st.cost && lv > 0 && lv < max && (
        <div className="flex gap-2" data-testid="hd-artifact-multi">
          {[5, 10].filter(n => lv + 1 < max).map(n => (
            <Button key={n} tone="ngoc" size="sm" className="flex-1" sfx="none" disabled={st.block !== ''} data-testid={`hd-artifact-up${n}`}
              onClick={() => {
                const r = run({ kind: 'artifact_upgrade', heroId, times: n });
                if (!r.ok) return;
                const to = r.state.heroes[heroId]?.artifactLv ?? lv;
                flash(to, true);
                artifactSfx.upgrade(to);
              }}>Nâng tối đa {n} cấp</Button>
          ))}
        </div>
      )}
      <MissingLine missing={missing} />
      {st.unlocked && <StockLine item={defaultContent().artifacts.item} have={haveOf(state, defaultContent().artifacts.item)} testId="hd-artifact-go" />}
    </div>
  );
}
