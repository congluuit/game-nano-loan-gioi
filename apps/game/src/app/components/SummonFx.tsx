// Thẻ cháy và hào quang cho màn lật thẻ chiêu mộ. SummonReveal gọi; CSS ở summon-fx.css.
//   <SealBack tier="SSR" burning={false} />
//     Mặt sau thẻ hiếm úp chờ chạm, phủ kín ô thẻ (khung 360 x 520 của HeroCard). Ba lớp: tờ thẻ (art back_ssr hoặc
//     back_ur, bùa Thiên Thư son hoặc sơn mài đen, có ô trống cho nhãn), lửa (art flame vẽ hai lần, bản sau lật ngang,
//     lệch nhịp, ngọn liếm bằng mặt nạ nhiễu cuộn lên), nhãn bậc chữ Latin trên ô trống. burning bật hiệu ứng đốt: lửa bùng
//     cao rồi tắt, tờ thẻ cháy rụi từ mép vào (clip-path đa giác mép răng cưa co dần, viền than hồng bằng drop-shadow).
//   <RevealHalo tier="SSR" />, <HaloFront tier="SSR" />
//     Hào quang lúc lộ tướng. RevealHalo đặt sau tranh: tia ngà kim nhũ mảnh xoay chậm (conic-gradient), vòng mây cuộn (art
//     Sheet halo) xoay ngược, bung ra trước khi tranh hiện; tranh tướng là tranh kín khung nên SummonReveal làm mép tranh tan
//     để hào quang lộ ra ở mép. HaloFront đặt trước tranh: vệt sáng ngà thưa hòa sáng (screen) lên nền tranh quanh nhân vật,
//     chừa vùng giữa, và bụi vàng nhạt bay lên. UR đổi tia sang son, vòng mây ngả son.
// Bản UR riêng: thẻ cháy lửa ngả son trầm, thêm ba tàn son, ấn son tròn viền đồng
// đóng xuống giữa thẻ lúc đốt rồi tan theo lửa, tiếng lật riêng g_flip_ur (gachaSfx.urBurst, gọi khi bắt đầu đốt). Hào quang
// thêm tia son bản rộng xoay ngược (ssf-urrays) và vòng chỉ đồng trầm; bụi trước tranh màu đồng. Không vàng chói, không
// thêm lớp lọc toàn màn.
// FeaturedChibi: con rối chibi tướng nổi bật đứng trên tranh banner màn Chiêu Mộ, canvas Pixi riêng trong suốt.
// Giảm chuyển động (.srv.is-still của SummonReveal): mọi lớp đứng ở trạng thái cuối, lửa tĩnh, hào quang tĩnh, không bụi.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Application, Container, Graphics } from 'pixi.js';
import { createPuppet, ensureRigs } from '../../battle/puppet/rigs';
import type { Puppet } from '../../battle/puppet/Puppet';
import type { AnimName } from '../../battle/puppet/types';
import type { RarityTier } from '../rarity';
import { gachaSfx } from '../../audio/gacha';
import './summon-fx.css';

/** Thời lượng đốt thẻ (ms) trước khi cắt sang lộ tướng. */
export const BURN_MS = 560;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Mép cháy: đa giác 30 đỉnh quanh tâm (50%, 30%) của ô thẻ, bán kính r (phần trăm), lệch ngẫu nhiên theo jag. Tâm lệch lên
 * nên lửa ăn từ đáy lên trước. Bốn khung cùng số đỉnh để CSS nội suy: phủ kín, ăn vào mép, còn đốm trên, tắt.
 */
function burnPoly(seed: number, r: number, jag: number) {
  const rand = rng(seed);
  const pts: string[] = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const k = r * (1 + (rand() - 0.5) * jag * 2);
    pts.push(`${(50 + Math.cos(a) * k * 1.1).toFixed(1)}% ${(30 + Math.sin(a) * k).toFixed(1)}%`);
  }
  return `polygon(${pts.join(',')})`;
}
const BURN_VARS = {
  '--b0': burnPoly(3, 100, 0.06),
  '--b1': burnPoly(5, 62, 0.22),
  '--b2': burnPoly(8, 30, 0.4),
  '--b3': burnPoly(13, 0.5, 0.4)
} as CSSProperties;

/** Tàn lửa bay lên trên thẻ cháy: vị trí ngang (%), trễ (s), độ cao bay (%). */
const EMBERS: Array<[number, number, number]> = [[30, 0, 70], [58, 0.7, 86], [44, 1.3, 62], [70, 0.35, 74]];
/** Tàn son thêm cho thẻ UR. */
const EMBERS_UR: Array<[number, number, number]> = [[22, 0.5, 80], [80, 1.0, 66], [50, 1.6, 92]];

export function SealBack({ tier, burning }: { tier: RarityTier; burning: boolean }) {
  const ur = tier === 'UR';
  // Tiếng lật UR riêng lúc bắt đầu đốt (SummonReveal gọi gachaSfx.burst() chung; âm g_flip_ur có cool nên gọi trùng không kêu đôi).
  useEffect(() => { if (burning && ur) gachaSfx.urBurst(); }, [burning, ur]);
  return (
    <span className={`ssf-seal t-${tier} ${burning ? 'is-burning' : ''}`} style={BURN_VARS} aria-hidden>
      <span className="ssf-char"><span className="ssf-paper" /></span>
      <span className="ssf-fire">
        <i className="ssf-fire-b" />
        <i className="ssf-fire-a" />
      </span>
      {EMBERS.map(([x, d, h], k) => (
        <b key={k} className="ssf-ember" style={{ left: `${x}%`, '--d': `${d}s`, '--h': `${-h}%` } as CSSProperties} />
      ))}
      {ur && EMBERS_UR.map(([x, d, h], k) => (
        <b key={`u${k}`} className="ssf-ember is-son" style={{ left: `${x}%`, '--d': `${d}s`, '--h': `${-h}%` } as CSSProperties} />
      ))}
      <span className="ssf-mark">{tier}</span>
      {ur && burning && <span className="ssf-urseal" />}
      {burning && <span className="ssf-flash" />}
    </span>
  );
}

export function RevealHalo({ tier }: { tier: RarityTier }) {
  return (
    <div className={`ssf-halo t-${tier}`} aria-hidden>
      <div className="ssf-rays" />
      {tier === 'UR' && <div className="ssf-urrays" />}
      <div className="ssf-ring" />
      {tier === 'UR' && <div className="ssf-urline" />}
    </div>
  );
}

/** Bụi kim nhũ: 14 hạt, vị trí ngang, trễ, thời lượng, cỡ cố định cho đều tay. */
const DUST = Array.from({ length: 14 }, (_, k) => {
  const r = rng(40 + k);
  return { x: 8 + r() * 84, y: 40 + r() * 50, d: r() * 4, t: 4.5 + r() * 3, s: 2 + r() * 3, dx: (r() - 0.5) * 30 };
});

/** Lớp trước tranh: vệt sáng ngà hòa sáng quanh nhân vật (chừa vùng giữa) và bụi kim nhũ. */
export function HaloFront({ tier }: { tier: RarityTier }) {
  return (
    <div className={`ssf-front t-${tier}`} aria-hidden>
      <div className="ssf-shafts" />
      <HaloDust />
    </div>
  );
}

function HaloDust() {
  return (
    <div className="ssf-dust">
      {DUST.map((p, k) => (
        <i key={k} style={{
          left: `${p.x.toFixed(1)}%`, top: `${p.y.toFixed(1)}%`, width: p.s, height: p.s,
          '--d': `${p.d.toFixed(2)}s`, '--t': `${p.t.toFixed(2)}s`, '--dx': `${p.dx.toFixed(0)}px`
        } as CSSProperties} />
      ))}
    </div>
  );
}

/**
 * Con rối chibi của tướng nổi bật đứng trên tranh banner (Chiêu Mộ: "tướng in-game ở dưới động"). Canvas Pixi riêng
 * nền trong suốt như HomeCrew (canvas trận dùng chung không trong suốt và màn lộ tướng cũng cần nó), chỉ dựng khi tướng có rig
 * thật; hình nộm thì không vẽ gì. play.n đổi thì múa động tác play.anim rồi về đứng idle. still: vẽ một khung rồi đứng yên.
 * Khung theo CSS nơi gọi (rộng, cao); chân rối ở 94% chiều cao, rối cao 82% khung.
 */
export function FeaturedChibi({ heroId, still = false, play, className = '', testId, onTap, label }: {
  heroId: string; still?: boolean; play?: { anim: AnimName; n: number }; className?: string; testId?: string;
  onTap?: () => void; label?: string;
}) {
  const host = useRef<HTMLButtonElement>(null);
  const pup = useRef<Puppet | null>(null);
  const appRef = useRef<Application | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (play && play.n > 0 && pup.current) {
      pup.current.play(play.anim);
      appRef.current?.ticker.start();
    }
  }, [play?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let dead = false;
    let app: Application | null = null;
    let ro: ResizeObserver | null = null;
    setReady(false);
    void (async () => {
      await ensureRigs([heroId]);
      if (dead) return;
      const { puppet, hasArt } = createPuppet(heroId);
      if (!hasArt) { puppet.destroy({ children: true }); return; }
      const a = new Application();
      await a.init({
        backgroundAlpha: 0, antialias: false, resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
        preference: 'webgl', powerPreference: 'low-power', width: 8, height: 8
      });
      const el = host.current;
      if (dead || !el) { a.destroy({ removeView: true }, { children: true }); puppet.destroy({ children: true }); return; }
      app = a;
      appRef.current = a;
      a.canvas.className = 'smn-chibi-cv';
      el.appendChild(a.canvas);
      const shadow = new Graphics().ellipse(0, 0, 110, 26).fill({ color: 0x0e1413, alpha: 0.42 });
      const root = new Container();
      root.addChild(shadow, puppet);
      a.stage.addChild(root);
      puppet.randomizePhase();
      puppet.play('idle');
      pup.current = puppet;
      const layout = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        a.renderer.resize(w, h);
        const s = (h * 0.82) / puppet.rigHeight;
        puppet.scale.set(s);
        shadow.scale.set(s * 1.25);
        root.position.set(w / 2, h * 0.94);
        if (still) a.render();
      };
      layout();
      ro = new ResizeObserver(layout);
      ro.observe(el);
      a.ticker.add(t => puppet.update(t.deltaMS / 1000));
      if (still) { a.ticker.stop(); puppet.update(0); a.render(); }
      setReady(true);
    })();
    return () => {
      dead = true;
      ro?.disconnect();
      pup.current = null;
      appRef.current = null;
      app?.destroy({ removeView: true }, { children: true });
    };
  }, [heroId, still]);
  return (
    <button ref={host} type="button" data-sfx="none" className={`smn-chibi ${ready ? 'is-ready' : ''} ${className}`} data-testid={testId}
      aria-label={label} onClick={onTap} />
  );
}
