// Chiêu Siêu Việt, kỹ năng thứ 4 của UR: icon, thẻ ở tab Chiêu, bảng chi tiết khi bấm.
// Dữ liệu ở HeroDef.transcend (TranscendSkillDef: tên hai dòng name và sub, cooldown, first); không ghi cooldown, first thì lấy
// progression.transcendSkill. Icon khóa `<heroId>_transcend` trong public/ui/skills/manifest.json như icon chiêu cũ; chưa có ảnh
// thì chữ viết tắt trên nền màu chiêu. Bảng chi tiết cùng kiểu SkillDetail (hiệu ứng dịch từ dữ liệu bằng skillText.ts).
// Tướng UR thật có chiêu thứ 4 tên "Thiên Mệnh" mở từ 1 sao (cùng trường transcend), không có khóa
// Siêu Việt; mỗi bậc Siêu Việt của UR giảm hồi Thiên Mệnh FATE_CD_STEP giây (fateCooldown).
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { TranscendSkillDef } from '@nxt/sim';
import { content } from '@nxt/data';
import { Button, Modal, Panel, uiSfx } from './ui';
import { factionColor, initials } from './Portrait';
import { inkTint as iconTint } from './EquipCard';
import { effectsText, STATUS_GLOSSARY, statusesIn } from './skillText';
import { PaperSheet, SheetHead } from './SkillDetail';
import './hero-extra.css';
import { assetUrl } from '../../assets/url';

let manifest: Promise<Set<string>> | null = null;
let known: Set<string> | null = null;

function loadManifest() {
  manifest ??= fetch(assetUrl('/ui/skills/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((keys: string[]) => (known = new Set(keys)))
    .catch(() => (known = new Set<string>()));
  return manifest;
}

export const transcendIconKey = (heroId: string) => `${heroId}_transcend`;

function useHasIcon(key: string) {
  const [has, setHas] = useState<boolean | undefined>(() => known?.has(key));
  useEffect(() => {
    let alive = true;
    void loadManifest().then(k => { if (alive) setHas(k.has(key)); });
    return () => { alive = false; };
  }, [key]);
  return has;
}

export function transcendSkillOf(heroId: string): TranscendSkillDef | undefined {
  return content.heroes[heroId]?.transcend;
}

/** Giây hồi và giây tung lần đầu (dữ liệu chiêu, không có thì progression.transcendSkill). */
export function transcendTiming(s: TranscendSkillDef) {
  const p = content.progression.transcendSkill;
  return { cooldown: s.cooldown ?? p?.cooldown ?? 12, first: s.first ?? p?.first ?? 6, unlock: p?.unlock ?? 1 };
}

const sec = (n: number) => n.toLocaleString('vi-VN');

/** Giây hồi Thiên Mệnh giảm theo mỗi bậc Siêu Việt của UR, đọc từ progression.json transcendSkill.urCut. */
export const FATE_CD_STEP = content.progression.transcendSkill?.urCut ?? 0;

export const isFateHero = (heroId: string) => content.heroes[heroId]?.rarity === 'UR';

/** Giây hồi Thiên Mệnh của UR ở bậc Siêu Việt level (tối thiểu 1 giây). */
export function fateCooldown(s: TranscendSkillDef, level: number) {
  return Math.max(1, transcendTiming(s).cooldown - FATE_CD_STEP * Math.max(0, level));
}

/** Ô icon chiêu thứ 4: khung như tuyệt kỹ, viền ngoài son đỏ của UR. */
export function TranscendIcon({ heroId, size = 52, locked, className = '' }: { heroId: string; size?: number; locked?: boolean; className?: string }) {
  const s = transcendSkillOf(heroId);
  const has = useHasIcon(transcendIconKey(heroId));
  return (
    <div className={`skill-icon skill-icon-ultimate hx-tc-icon ${locked ? 'grayscale' : ''} ${className}`}
      style={{ '--sc': iconTint(s?.color || factionColor(heroId)), width: size, height: size } as CSSProperties} title={s?.name} aria-label={s?.name}>
      {has
        ? <img src={assetUrl(`/ui/skills/${transcendIconKey(heroId)}.webp`)} alt="" draggable={false} />
        : has === false && <span className="skill-icon-initials">{initials(s?.name ?? '?')}</span>}
    </div>
  );
}

/** Màu chiêu là màu neon của VFX: trên giấy pha với nâu mực (như SkillCard ở HeroDetail). */
const inkTint = (c?: string) => (c ? `color-mix(in srgb, ${c} 45%, var(--color-inkbrown))` : undefined);

/**
 * Thẻ chiêu thứ 4 ở tab Chiêu và phần Siêu Việt. open: bậc Siêu Việt đã đủ mở chiêu (UR luôn mở). level: bậc Siêu Việt hiện tại.
 * asFate (tab Thăng UR): SSR xem chiêu thứ 4 dưới dạng Thiên Mệnh, chưa thăng thì ghi "mở khi thăng"; cooldown đè giây hồi.
 */
export function TranscendSkillCard({ heroId, open, level = 0, onOpen, asFate = false, cooldown }: { heroId: string; open: boolean; level?: number; onOpen: () => void; asFate?: boolean; cooldown?: number }) {
  const s = transcendSkillOf(heroId);
  const fate = isFateHero(heroId) || asFate;
  if (!s) {
    return (
      <div className="paper-well px-2.5 py-2 text-[12px] italic text-inkmuted" data-testid="hd-skill-transcend">
        {fate ? 'Chiêu Thiên Mệnh' : 'Chiêu Siêu Việt'} của tướng này còn đang được viết. Tướng tạm luyện thêm vài năm.
      </div>
    );
  }
  const t = transcendTiming(s);
  const cd = cooldown ?? (fate ? fateCooldown(s, level) : t.cooldown);
  if (isFateHero(heroId)) open = true;
  return (
    <button type="button" className={`paper-well hx-tc-card block w-full px-2.5 py-1.5 text-left active:translate-y-0.5 ${open ? 'is-open' : 'opacity-80'}`}
      data-sfx="none" data-testid="hd-skill-transcend" onClick={() => { uiSfx(); onOpen(); }}>
      <div className="flex gap-2.5">
        <TranscendIcon heroId={heroId} size={52} locked={!open} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-inkmuted">
            {fate ? `Thiên Mệnh${open ? '' : ' (mở khi thăng)'}` : `Chiêu Siêu Việt${open ? '' : ` (mở ở Siêu Việt ${t.unlock})`}`}
          </div>
          <div className="title-brush-ink text-[19px]" style={{ color: inkTint(s.color) }}>{s.name}</div>
          {s.sub && <div className="text-[12px] italic leading-snug text-inkmuted">"{s.sub}"</div>}
          <div className="mt-0.5 text-[11px] font-bold text-son-deep">Tự tung mỗi <span className="num">{sec(cd)}</span> giây, không cần nộ</div>
        </div>
        <span className="chip chip-paper shrink-0 self-center !px-2 text-[11px]">Chi tiết</span>
      </div>
    </button>
  );
}

/** Tô số (kể cả phần trăm, giây) và tên trạng thái trong ngoặc vuông, như bảng chi tiết chiêu. */
function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]|(\d+(?:,\d+)?%?)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<b key={m.index} className="rounded bg-ngoc/25 px-1 font-extrabold text-ngoc-deep">{m[1]}</b>);
    else out.push(<b key={m.index} className="font-extrabold text-son-deep">{m[2]}</b>);
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export function TranscendSkillDetail({ heroId, open, level, onClose, sheet }: { heroId: string; open: boolean; level: number; onClose: () => void; sheet?: boolean }) {
  const s = transcendSkillOf(heroId);
  if (!s) return null;
  const t = transcendTiming(s);
  const fate = isFateHero(heroId);
  if (fate) open = true;
  const cd = fate ? fateCooldown(s, level) : t.cooldown;
  const lines = effectsText(s.effects);
  const timing = `Tự tung lần đầu ở giây ${sec(t.first)}, rồi cứ ${sec(cd)} giây một lần. Không cần nộ, không trừ nộ, chạy song song với tuyệt kỹ. Bị choáng hay câm lặng thì chờ.`
    + (fate ? ` Mỗi bậc Siêu Việt giảm hồi ${sec(FATE_CD_STEP)} giây${level > 0 ? `, đang Siêu Việt ${level}` : ''}.` : '');
  const terms = statusesIn(lines);
  const body = (
    <div className="paper mt-3 space-y-1.5 px-2 py-2">
      <div className={`paper-well flex gap-2 px-2 py-1.5 ${open ? '' : 'opacity-60'}`} data-testid="skill-levels">
        <span className={`h-fit shrink-0 rounded-md border-2 border-outline px-1.5 py-0.5 text-[10px] font-extrabold ${open ? 'bg-ngoc text-outline' : 'bg-paper-3 text-inkbrown'}`}>
          {fate ? '1 sao' : `Siêu Việt ${t.unlock}`}
        </span>
        <div className="min-w-0 space-y-0.5 text-[12px] font-semibold leading-snug">
          {lines.map((l, i) => <div key={i}><Rich text={l} /></div>)}
        </div>
      </div>
      <div className="text-[11px] font-semibold leading-snug text-inkmuted"><Rich text={timing} /></div>
      {!open && (
        <div className="text-[11px] font-extrabold text-son-deep">
          {level > 0 ? `Đang Siêu Việt ${level}, cần ${t.unlock}.` : `Mở khi Siêu Việt ${t.unlock}: tướng SSR 10 sao, đổ Tinh Thể Siêu Việt.`}
        </div>
      )}
      {terms.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5" data-testid="skill-terms">
          {terms.map(k => (
            <div key={k} className="paper-well px-2 py-1">
              <div className="title-brush-ink text-[14px] text-ngoc-deep">{k}</div>
              <div className="text-[11px] leading-snug">{STATUS_GLOSSARY[k]}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  if (sheet) {
    return (
      <PaperSheet onClose={onClose} testId="skill-detail">
        {close => (
          <>
            <SheetHead icon={<TranscendIcon heroId={heroId} size={56} locked={!open} />} name={s.name} color={s.color ?? 'var(--color-ur)'}
              kind={fate ? 'Thiên Mệnh' : 'Siêu Việt'} kindColor="var(--color-son)" sub={s.sub} onClose={close} />
            <div className="psheet-body no-scrollbar">{body}</div>
          </>
        )}
      </PaperSheet>
    );
  }
  return (
    <Modal onClose={onClose} testId="skill-detail">
      <Panel className="max-h-[78vh] overflow-y-auto px-3 py-3">
        <div className="flex gap-3">
          <TranscendIcon heroId={heroId} size={64} locked={!open} />
          <div className="min-w-0 flex-1">
            <div className="title-brush text-[23px]" style={{ color: `color-mix(in srgb, ${s.color ?? 'var(--color-ur)'} 55%, var(--color-cream))` }}>{s.name}</div>
            <span className="chip mt-1 px-2 py-0.5 text-[10px] uppercase tracking-wider text-son">{fate ? 'Thiên Mệnh' : 'Siêu Việt'}</span>
            {s.sub && <div className="mt-1 text-[12px] italic leading-snug text-paper-2">"{s.sub}"</div>}
          </div>
        </div>
        {body}
        <div className="mt-3 flex justify-end">
          <Button tone="dark" size="sm" sfx="back" onClick={onClose}>Đóng</Button>
        </div>
      </Panel>
    </Modal>
  );
}
