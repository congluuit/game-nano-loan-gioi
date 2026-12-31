// Màn lật thẻ chiêu mộ bằng DOM (ưu tiên 7), thay CardReveal Pixi trên màn Chiêu Mộ.
// Nhịp quay 10 (quay 1 cùng nhịp cho một thẻ to giữa màn):
//   0 đến 0,15 giây   đen hẳn.
//   0,15 đến 0,5      nền lật thẻ (public/ui/cards/bg_summon.webp) hiện dần, thẻ hiện như tờ giấy trắng ở vị trí rải so le
//                     (3 cột 3, 4, 3 thẻ, cột giữa lệch nửa nhịp), thứ tự hiện xáo để không chạy theo hàng.
//   0,5 trở đi        từng thẻ "rửa ảnh" lệch nhau 0,1 giây: giấy trắng, nét chì (SVG filter trên chính thẻ: bỏ màu, lấy cạnh,
//                     đảo thành nét mực trên nền giấy), rồi màu đầy đủ. Thẻ SSR, UR không rửa mà cháy thành thẻ úp (SealBack
//                     ở SummonFx.tsx: art bùa Thiên Thư, lửa thủy mặc liếm), rung nhẹ, chờ chạm.
//   Chạm thẻ cháy     0 đến 0,56 giây: lửa bùng, tờ thẻ cháy rụi từ mép vào, nét mực đen cong như móng vuốt bung ra, mảnh giấy
//                     cháy bay. Rồi cắt sang lộ tướng.
//   Lộ tướng          hào quang sau tranh (RevealHalo: tia kim nhũ, vòng mây cuộn, bụi bay), tướng đứng idle toàn thân giữa hào
//                     quang (art idle riêng, LivingSplash, hơi trượt vào; chưa có art idle thì tranh phẳng LivingArt toàn màn, mép
//                     tan vào hào quang), sóng mây ngà và mực đen quét lên từ góc dưới trái (0,15),
//                     chữ bậc thư pháp dập vào (0,3), icon chiêu xếp vòng cung lần lượt (0,38, cách 0,08), con rối ở chân (0,45),
//                     tên thư pháp (0,55), câu đùa trên dải mực (0,65). Chạm trước 1 giây là tua tới cuối, chạm sau là đóng.
//   Xong              bàn thẻ đã lộ hết, nút Xác Nhận và Quay thêm.
// Chạm bàn thẻ lúc đang rửa ảnh là tua (mọi thẻ thường lộ ngay). Nút Lật Hết đốt lần lượt mọi thẻ cháy còn lại.
// Giảm chuyển động (useStillMotion): bỏ đen, rửa ảnh, rung, lửa động, sóng, đốt; lộ tướng hiện thẳng trạng thái cuối, hào quang tĩnh.
// Nhãn bậc (TIER_LABEL) giữ R, SR, SSR, UR như thẻ tướng và mọi nơi khác.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { content, progression, ROLE_NAMES } from '@nxt/data';
import { HeroCard } from './HeroCard';
import { JadeButton, SealButton, StoneButton } from './GameButtons';
import { SkillIcon } from './SkillIcon';
import type { SkillSlot } from './SkillIcon';
import { SkillDetail } from './SkillDetail';
import { useGame } from '../store';
import { LivingArt } from './LivingArt';
import { InkSweep, StampText, useStillMotion } from './InkSweep';
import { splashUrl, useHasSplash } from './HeroSplash';
import { LivingSplash, loadIdleIds, useHasIdle } from './LivingSplash';
import { SealBack, RevealHalo, HaloFront, BURN_MS } from './SummonFx';
import { gachaSfx } from '../../audio/gacha';
import { gachaLine } from '../../story/barks';
import type { RarityTier } from '../rarity';
import type { Rarity } from '@nxt/sim';
import './summon-reveal.css';
import { frameTierFrom } from '../rarity';
import type { FrameTier } from '../rarity';

/** Bậc VFX khung của thẻ lộ ra theo sao khởi điểm của bậc (R, SR, SSR không VFX; UR bậc 4). */
const revealFrame = (r: 'R' | 'SR' | 'SSR' | 'UR'): FrameTier => frameTierFrom(r, { star: progression.starStart[r] });

/** Một thẻ cần lật, lấy thẳng từ result.gacha của lệnh gacha_pull. */
export interface RevealCard {
  heroId: string;
  /** Bậc dữ liệu của tướng, có UR. */
  rarity: Rarity;
  isNew: boolean;
  /** Mảnh nhận vì trùng; 0 khi tướng mới. */
  shards: number;
  featured: boolean;
}

/**
 * Nhãn bậc hiển thị trên chữ dập và thẻ cháy: giữ đúng R, SR, SSR, UR cho thống nhất với khung thẻ tướng, lưới tướng,
 * lịch sử chiêu mộ (bỏ đề xuất Khá, Giỏi, Xuất Sắc, Siêu Việt).
 */
export const TIER_LABEL: Record<RarityTier, string> = { R: 'R', SR: 'SR', SSR: 'SSR', UR: 'UR' };

/** Thẻ phải chạm mới lộ (thẻ cháy). */
const isRare = (r: RarityTier) => r === 'SSR' || r === 'UR';

const BLACK_MS = 150;
const BG_MS = 350;
/** Thẻ hiện thành giấy trắng cách nhau (ms), rửa ảnh bắt đầu sau khi nền hiện, lệch nhau 100 ms, mỗi thẻ 800 ms. */
const APPEAR_STEP = 40;
const DEV_START = 350;
const DEV_STEP = 100;
const DEV_MS = 800;
const BURST_MS = BURN_MS;
/** Lộ tướng: chạm trước mốc này là tua, sau là đóng. */
const CUT_READY_MS = 1000;
/** Thứ tự hiện của 10 ô (xáo cố định cho đều tay). */
const ORDER = [4, 0, 7, 2, 9, 5, 1, 8, 3, 6];
const TILT = [-2.4, 1.6, -1.1, 2.2, -1.8, 0.8, -0.6, 1.9, -2, 1.2];

interface Slot { x: number; y: number; w: number; rot: number }

/** Vị trí thẻ (tâm, px) trong khung w x h. 10 thẻ: cột trái 3, giữa 4, phải 3, cột bên nằm giữa các hàng cột giữa. */
export function revealSlots(n: number, w: number, h: number): Slot[] {
  const A = 360 / 520;
  const top = 64, bottom = 120;
  const ah = Math.max(200, h - top - bottom);
  if (n <= 1) {
    const ch = Math.min(ah * 0.78, (w * 0.6) / A, 560);
    return [{ x: w / 2, y: top + ah * 0.46, w: ch * A, rot: -1.2 }];
  }
  const step = ah / 4;
  const cw = Math.min(step * 0.92 * A, w * 0.27);
  const cols: Array<{ x: number; ys: number[] }> = [
    { x: w * 0.2, ys: [1, 2, 3].map(k => top + step * k + step * 0.06) },
    { x: w * 0.5, ys: [0, 1, 2, 3].map(k => top + step * (k + 0.5)) },
    { x: w * 0.8, ys: [1, 2, 3].map(k => top + step * k - step * 0.1) }
  ];
  const out: Slot[] = [];
  for (const c of cols) for (const y of c.ys) out.push({ x: c.x, y, w: cw, rot: TILT[out.length % TILT.length]! });
  return out.slice(0, n);
}

// Hình vẽ bằng code

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const f1 = (n: number) => Math.round(n * 10) / 10;

/** Mép sóng mây: đi lên từ trái sang phải, gợn nhẹ. Khung 600 x 420. */
const edgeY = (x: number) => 338 - x * 0.46 + 14 * Math.sin(x * 0.021 + 0.8);

/**
 * Sóng mây ngà trên thân mực đen, như video. Mây là chuỗi vòng tròn chồng nhau: vẽ cả chuỗi một lần với nét mực dày rồi một
 * lần nữa chỉ tô ngà lên trên, nên chỉ còn viền mực ở mép ngoài, các vòng liền thành một dải mây. Cuộn xoắn xám lục bên trong.
 * Sinh một lần.
 */
const WAVE_SVG = (() => {
  const r = rng(91);
  const pts: string[] = [];
  for (let x = 0; x <= 600; x += 20) pts.push(`${x} ${f1(edgeY(x) + 18 + (r() - 0.5) * 6)}`);
  const ink = `M0 420 L${pts.join(' L')} L600 420 Z`;
  const band: string[] = [];
  for (let x = 0; x <= 600; x += 20) band.push(`${x} ${f1(edgeY(x) - 18)}`);
  const bandPath = `M0 ${f1(edgeY(0) + 30)} L${band.join(' L')} L600 ${f1(edgeY(600) + 30)} Z`;
  const bumps: Array<[number, number, number]> = [];
  for (let x = -20; x < 640; x += 34 + r() * 20) bumps.push([x, edgeY(x) - 22 - r() * 12, 22 + r() * 20]);
  const circ = (fill: string, stroke: string, sw: number) =>
    bumps.map(([x, y, rad]) => `<circle cx='${f1(x)}' cy='${f1(y)}' r='${f1(rad)}' fill='${fill}' stroke='${stroke}' stroke-width='${sw}'/>`).join('');
  let curls = '';
  bumps.forEach(([x, y, rad], i) => {
    if (i % 2) return;
    const k = rad * 0.5;
    curls += `<path d='M${f1(x - k)} ${f1(y + k * 0.2)} A${f1(k)} ${f1(k)} 0 1 1 ${f1(x + k * 0.2)} ${f1(y + k)} A${f1(k * 0.5)} ${f1(k * 0.5)} 0 1 1 ${f1(x)} ${f1(y + k * 0.1)}' fill='none' stroke='#a9b0a2' stroke-width='3' stroke-linecap='round'/>`;
  });
  // Vệt lam và vệt mực nhạt trong thân mực cho có vân cọ.
  let streaks = '';
  for (let i = 0; i < 7; i++) {
    const x0 = r() * 420, y0 = edgeY(x0) + 50 + r() * 120, len = 90 + r() * 140;
    streaks += `<path d='M${f1(x0)} ${f1(y0)} q${f1(len * 0.5)} ${f1(-20 - r() * 20)} ${f1(len)} ${f1(-len * 0.36)}' stroke='${i % 2 ? '#2c403d' : '#4d6a63'}' stroke-width='${f1(4 + r() * 6)}' fill='none' stroke-linecap='round' opacity='0.7'/>`;
  }
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 420'>`
    + `<path d='${bandPath}' fill='#141c1b' stroke='#141c1b' stroke-width='10'/>${circ('#141c1b', '#141c1b', 10)}`
    + `<path d='${bandPath}' fill='#e9e4d4'/>${circ('#e9e4d4', 'none', 0)}${curls}`
    + `<path d='${ink}' fill='#101716'/>${streaks}</svg>`;
})();
const WAVE_URL = `url("data:image/svg+xml;utf8,${encodeURIComponent(WAVE_SVG)}")`;

/** Nét mực móng vuốt: nét cong thuôn nhọn bung ra quanh tâm (khung 200 x 200, tâm giữa). */
const CLAWS = (() => {
  const r = rng(17);
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + r() * 0.5;
    const r0 = 26 + r() * 10, r1 = 70 + r() * 26, bend = 0.55 + r() * 0.35;
    const p = (rad: number, da = 0) => `${f1(100 + Math.cos(a + da) * rad)} ${f1(100 + Math.sin(a + da) * rad)}`;
    // Nét: gốc dày (hai mép lệch góc), cong theo một chiều, mũi nhọn.
    d += `M${p(r0, -0.22)} Q${p((r0 + r1) / 2, bend)} ${p(r1, 0.55)} Q${p((r0 + r1) / 2, bend - 0.42)} ${p(r0, 0.22)} Z `;
  }
  return d;
})();

// Con rối chụp thành ảnh

const puppetCache = new Map<string, Promise<string | null>>();

/** Chụp con rối (hoặc hình nộm tô màu tướng) đứng idle thành ảnh trong suốt, dùng lại theo heroId. */
function puppetShot(heroId: string): Promise<string | null> {
  let p = puppetCache.get(heroId);
  if (p) return p;
  p = (async () => {
    try {
      const [{ getApp }, { createPuppet, ensureRigs }] = await Promise.all([import('../../battle/host'), import('../../battle/puppet/rigs')]);
      const [app] = await Promise.all([getApp(), ensureRigs([heroId])]);
      const { puppet, hasArt } = createPuppet(heroId);
      const def = content.heroes[heroId];
      if (!hasArt && def) puppet.tint = parseInt(def.tint.replace('#', ''), 16);
      puppet.play('idle');
      puppet.update(0.2);
      const tex = app.renderer.generateTexture({ target: puppet, resolution: 2, antialias: true });
      const url = await app.renderer.extract.base64(tex);
      tex.destroy(true);
      puppet.destroy({ children: true });
      return url;
    } catch {
      return null;
    }
  })();
  puppetCache.set(heroId, p);
  return p;
}

// Thành phần

type Stage = 'black' | 'board' | 'done';

export interface SummonRevealProps {
  cards: RevealCard[];
  /** Đóng (Xác Nhận). */
  onClose: () => void;
  /** Quay thêm cùng số lượt; không truyền thì không có nút. */
  onAgain?: () => void;
  againLabel?: string;
}

export function SummonReveal({ cards, onClose, onAgain, againLabel }: SummonRevealProps) {
  const still = useStillMotion();
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 390, h: 760 });
  const [stage, setStage] = useState<Stage>(still ? 'board' : 'black');
  const [dev, setDev] = useState(!still);
  const [opened, setOpened] = useState<Set<number>>(() => new Set());
  const [burst, setBurst] = useState<number | null>(null);
  const [cut, setCut] = useState<number | null>(null);
  const queue = useRef<number[]>([]);
  const timers = useRef<number[]>([]);
  const later = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };
  // Tải sẵn danh sách art idle để lúc cắt sang lộ tướng biết ngay dùng tướng đứng hay tranh phẳng.
  useEffect(() => { void loadIdleIds(); }, []);

  const n = cards.length;
  const slots = useMemo(() => revealSlots(n, size.w, size.h), [n, size.w, size.h]);
  const order = useMemo(() => cards.map((_, i) => (n === 10 ? ORDER[i]! : i)), [cards, n]);
  const devEnd = BG_MS + DEV_START + (n - 1) * DEV_STEP + DEV_MS;
  const sealed = cards.map((c, i) => isRare(c.rarity) && !opened.has(i)).map((v, i) => (v ? i : -1)).filter(i => i >= 0);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Đen, rồi bàn thẻ rửa ảnh; âm giấy hiện và âm rửa theo đúng nhịp CSS.
  useEffect(() => {
    for (const c of cards) void puppetShot(c.heroId).catch(() => null);
    if (still) return;
    later(BLACK_MS, () => setStage('board'));
    cards.forEach((c, i) => {
      later(BLACK_MS + order[i]! * APPEAR_STEP + 120, () => gachaSfx.paper(order[i]!));
      later(BLACK_MS + BG_MS + DEV_START + order[i]! * DEV_STEP + 250, () => (isRare(c.rarity) ? gachaSfx.seal() : gachaSfx.develop(c.rarity)));
    });
    later(BLACK_MS + devEnd, () => setDev(false));
    return () => { for (const t of timers.current) clearTimeout(t); timers.current = []; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Hết thẻ cháy và không còn lộ tướng thì sang Xong.
  useEffect(() => {
    if (stage === 'board' && !dev && burst === null && cut === null && sealed.length === 0) setStage('done');
  }, [stage, dev, burst, cut, sealed.length]);

  const skipDev = () => {
    if (!dev) return;
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
    setStage('board');
    setDev(false);
  };

  const ignite = (i: number) => {
    if (burst !== null || cut !== null) return;
    // Thẻ UR có tiếng lật riêng g_flip_ur kể cả khi giảm chuyển động (SealBack không chạy).
    gachaSfx.burst(cards[i]?.rarity);
    if (still) { setCut(i); return; }
    gachaSfx.ignite();
    setBurst(i);
    window.setTimeout(() => { setBurst(null); setCut(i); }, BURST_MS);
  };

  const onCard = (i: number) => {
    if (dev) { skipDev(); return; }
    if (cut !== null || burst !== null) return;
    if (sealed.includes(i)) ignite(i);
  };

  const revealAll = () => {
    if (dev || cut !== null || burst !== null || !sealed.length) return;
    queue.current = sealed.slice(1);
    ignite(sealed[0]!);
  };

  const closeCut = () => {
    if (cut === null) return;
    const i = cut;
    setOpened(s => new Set(s).add(i));
    setCut(null);
    const next = queue.current.shift();
    if (next !== undefined) window.setTimeout(() => ignite(next), 220);
  };

  const hint = dev ? 'Chạm để tua' : sealed.length ? (n > 1 ? 'Thẻ cháy là hàng xịn. Chạm để đốt.' : 'Chạm để đốt') : '';

  return (
    <div ref={root} className={`srv ${still ? 'is-still' : ''} ${dev ? 'is-dev' : ''} srv-${stage} ${n > 1 ? 'is-ten' : 'is-one'}`}
      data-testid="summon-reveal" data-stage={stage} onClick={() => (dev ? skipDev() : undefined)}>
      <svg className="srv-defs" width="0" height="0" aria-hidden>
        {/* Nét chì: bỏ màu, lấy cạnh hai chiều, đảo thành nét mực đậm trên nền giấy nhạt của chính tranh. */}
        <filter id="srv-pencil" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          <feColorMatrix type="saturate" values="0" result="g" />
          <feGaussianBlur in="g" stdDeviation="0.9" result="b" />
          <feConvolveMatrix in="b" order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true" result="e1" />
          <feConvolveMatrix in="b" order="3" kernelMatrix="1 1 1 1 -8 1 1 1 1" preserveAlpha="true" result="e2" />
          <feComposite in="e1" in2="e2" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="e" />
          {/* Nén cạnh yếu (vân vải, tóc li ti), giữ đường viền lớn: nét chì thưa và mảnh. */}
          <feComponentTransfer in="e" result="es">
            <feFuncR type="gamma" amplitude="3" exponent="1.8" offset="0" />
            <feFuncG type="gamma" amplitude="3" exponent="1.8" offset="0" />
            <feFuncB type="gamma" amplitude="3" exponent="1.8" offset="0" />
          </feComponentTransfer>
          <feColorMatrix in="es" type="matrix" values="-0.85 0 0 0 1  -0.85 0 0 0 1  -0.8 0 0 0 1  0 0 0 1 0" result="ink" />
          <feComponentTransfer in="g" result="wash">
            <feFuncR type="linear" slope="0.22" intercept="0.78" />
            <feFuncG type="linear" slope="0.22" intercept="0.78" />
            <feFuncB type="linear" slope="0.22" intercept="0.76" />
          </feComponentTransfer>
          <feBlend in="ink" in2="wash" mode="multiply" />
        </filter>
      </svg>
      <div className="srv-bg" />
      <div className="srv-hint" data-testid="reveal-hint">{hint}</div>

      <div className="srv-board">
        {cards.map((c, i) => {
          const s = slots[i]!;
          const rare = isRare(c.rarity);
          const st = {
            left: s.x, top: s.y, width: s.w,
            '--rot': `${s.rot}deg`,
            '--appear': `${BLACK_MS + order[i]! * APPEAR_STEP}ms`,
            '--dev': `${BLACK_MS + BG_MS + DEV_START + order[i]! * DEV_STEP}ms`
          } as CSSProperties;
          const isSealed = sealed.includes(i);
          return (
            <button key={i} type="button" data-sfx="none" data-testid={`reveal-card-${i}`} data-rarity={c.rarity}
              className={`srv-card r-${c.rarity} ${rare ? 'is-rare' : ''} ${isSealed ? 'is-sealed' : ''} ${burst === i ? 'is-burst' : ''}`}
              style={st} onClick={e => { e.stopPropagation(); onCard(i); }}>
              <span className="srv-face"><HeroCard heroId={c.heroId} size="large" tier={c.rarity} frame={revealFrame(c.rarity)} /></span>
              {dev && !rare && <span className="srv-sketch" aria-hidden><HeroCard heroId={c.heroId} size="large" tier={c.rarity} frame={null} /></span>}
              {rare && <span className="srv-seal"><SealBack tier={c.rarity} burning={burst === i} /></span>}
              <span className="srv-paper" aria-hidden />
              {!isSealed && (c.isNew
                ? <span className="srv-tag srv-new">Mới</span>
                : c.shards > 0 && <span className="srv-tag">+{c.shards} mảnh</span>)}
              {burst === i && (
                <span className="srv-burst" aria-hidden>
                  <svg viewBox="0 0 200 200"><path d={CLAWS} fill="#0e1413" /></svg>
                  {Array.from({ length: 12 }, (_, k) => <i key={k} style={{ '--a': `${k * 30 + (k % 3) * 11}deg`, '--d': `${64 + (k % 4) * 20}px`, '--s': `${0.7 + (k % 3) * 0.3}` } as CSSProperties} />)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="srv-dock">
        {stage === 'board' && !dev && sealed.length > 0 && cut === null && burst === null && n > 1 && (
          <JadeButton className="srv-btn" sfx="none" data-testid="reveal-all" onClick={e => { e.stopPropagation(); revealAll(); }}>Lật hết</JadeButton>
        )}
        {stage === 'done' && (
          <>
            <StoneButton className="srv-btn" sfx="none" data-testid="reveal-close" onClick={e => { e.stopPropagation(); gachaSfx.done(); onClose(); }}>Xác Nhận</StoneButton>
            {onAgain && (
              <SealButton className="srv-btn" sfx="none" data-testid="reveal-again" onClick={e => { e.stopPropagation(); onAgain(); }}>{againLabel ?? 'Quay thêm'}</SealButton>
            )}
          </>
        )}
      </div>

      {cut !== null && <HeroReveal key={cut} card={cards[cut]!} still={still} onClose={closeCut} />}
    </div>
  );
}

// Lộ tướng

function HeroReveal({ card, still, onClose }: { card: RevealCard; still: boolean; onClose: () => void }) {
  const def = content.heroes[card.heroId];
  const has = useHasSplash(card.heroId);
  const idle = useHasIdle(card.heroId);
  const owned = useGame(s => s.state.heroes[card.heroId]);
  const [skill, setSkill] = useState<SkillSlot | null>(null);
  const [skip, setSkip] = useState(still);
  const [puppet, setPuppet] = useState<string | null>(null);
  const t0 = useRef(performance.now());
  const line = useMemo(() => gachaLine(card.heroId) ?? def?.quote ?? '', [card.heroId]); // eslint-disable-line react-hooks/exhaustive-deps
  const slots: SkillSlot[] = def?.ultimate ? ['basic', 'ultimate', 'passive'] : ['basic', 'passive'];

  useEffect(() => {
    let alive = true;
    void puppetShot(card.heroId).then(u => { if (alive) setPuppet(u); });
    if (still) return () => { alive = false; };
    const ts = [
      window.setTimeout(() => gachaSfx.wave(), 150),
      window.setTimeout(() => gachaSfx.stamp(), 300),
      ...slots.map((_, k) => window.setTimeout(() => gachaSfx.icon(k), 380 + k * 80)),
      window.setTimeout(() => gachaSfx.name(), 550)
    ];
    return () => { alive = false; ts.forEach(clearTimeout); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tap = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!skip && performance.now() - t0.current < CUT_READY_MS) { setSkip(true); return; }
    onClose();
  };

  if (!def) return null;
  return (
    <div className={`srv-cut ${skip ? 'is-skip' : ''} ${has || idle ? 'has-halo' : ''} ${idle ? 'is-idle' : ''}`} data-testid="hero-reveal"
      data-art={idle ? 'idle' : has ? 'art' : 'card'} onClick={tap}
      style={{ '--fc': `var(--color-${def.faction})` } as CSSProperties}>
      <RevealHalo tier={card.rarity} />
      <div className="srv-cut-art">
        {idle === undefined
          ? null
          : idle
            ? <LivingSplash hero={card.heroId} className="srv-cut-idle" intensity={1.2} still={still || undefined} />
            : has
              ? <LivingArt src={splashUrl(card.heroId)} className="srv-cut-img" intensity={1.3} position="50% 8%" />
              : has === false && <span className="srv-cut-card"><HeroCard heroId={card.heroId} size="large" tier={card.rarity} frame={revealFrame(card.rarity)} /></span>}
      </div>
      <HaloFront tier={card.rarity} />
      <div className="srv-wave" style={{ backgroundImage: WAVE_URL }} />
      <div className="srv-stamp-wrap">
        <StampText className="srv-stamp" delay={skip ? 0 : 300} style={skip ? { animation: 'none' } : undefined}>{TIER_LABEL[card.rarity]}</StampText>
      </div>
      {/* Icon chiêu bấm được (mở SkillDetail, không tua hay đóng màn). Tuyệt kỹ to hơn, viền kim nhũ, nhãn "Tuyệt kỹ". */}
      <div className="srv-skills">
        {slots.map((sl, k) => (
          <button key={sl} type="button" className={`srv-skill ${sl === 'ultimate' ? 'is-ult' : ''}`} data-testid={`reveal-skill-${sl}`}
            style={{ '--k': k, '--n': slots.length } as CSSProperties}
            aria-label={sl === 'ultimate' ? 'Tuyệt kỹ' : sl === 'basic' ? 'Đánh thường' : 'Bị động'}
            onClick={e => { e.stopPropagation(); setSkip(true); setSkill(sl); }}>
            <SkillIcon heroId={card.heroId} slot={sl} size={sl === 'ultimate' ? 60 : 46} />
            {sl === 'ultimate' && <span className="srv-skill-tag">Tuyệt kỹ</span>}
          </button>
        ))}
      </div>
      {puppet && <img className="srv-puppet" src={puppet} alt="" draggable={false} />}
      <div className="srv-name">
        <div className="srv-name-main">{def.name}</div>
        <div className="srv-name-sub">
          <span className="srv-chip" style={{ background: `var(--color-${def.faction})` }}>{content.factions[def.faction]?.name}</span>
          <span className="srv-chip srv-chip-role">{ROLE_NAMES[def.role] ?? def.role}</span>
          <span className="srv-title">{def.title}</span>
          {card.isNew ? <span className="srv-tag srv-new">Mới</span> : card.shards > 0 && <span className="srv-tag">+{card.shards} mảnh</span>}
        </div>
      </div>
      {line && (
        <InkSweep open tone="ink" delay={skip ? 0 : 650} still={skip || undefined} className="srv-line">
          <span className="srv-line-text">{line}</span>
        </InkSweep>
      )}
      <div className="srv-cut-hint">Chạm để tiếp</div>
      {/* Bảng chi tiết chiêu nằm trong màn lộ tướng; chặn chạm lan lên để đóng bảng không đóng luôn màn. */}
      {skill && (
        <div style={{ display: 'contents' }} onClick={e => e.stopPropagation()}>
          <SkillDetail heroId={card.heroId} slot={skill} st={{ star: owned?.star ?? 0, awakened: !!owned?.awakened }} onClose={() => setSkill(null)} />
        </div>
      )}
    </div>
  );
}
