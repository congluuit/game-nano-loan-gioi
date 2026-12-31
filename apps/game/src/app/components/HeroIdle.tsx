// Hình tướng như trong trận cho màn Tướng chi tiết: con rối chibi (rig thật, hoặc hình nộm tô màu tướng như UnitView) đứng
// idle. Vẽ bằng Application Pixi dùng chung của trận (battle/host.ts) như màn trận và CardReveal: gắn canvas vào khung khi
// hiện, gỡ khi đóng. Canvas dùng chung không có kênh trong suốt nên tự vẽ nền màu phe giống khung tranh (hero-splash.css).
// Prop skin dựng rối của skin (rigs/<skinId>/, cùng tên xương với rig gốc), skin chưa có rig thì rối gốc của tướng.
// Prop glow dựng HeroGlow quanh rối (back sau, front trước rối trong cùng root). Không
// truyền glow thì không sáng (mặc định cũ). glow đổi tại chỗ: bậc nào tăng (vượt mốc Binh Khí, Siêu Việt, Thăng UR) thì burst()
// rồi setLook(); giảm hay chỉ đổi màu (đổi skin) thì setLook() không lóe.
import { useEffect, useRef } from 'react';
import { Container, Graphics, Sprite } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { weaponLevelOf } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { content, skinDef } from '@nxt/data';
import { acquireApp, getApp, tex } from '../../battle/host';
import { factionHex } from './Portrait';
import { createPuppet, ensureRigs, hasArt as rigHasArt } from '../../battle/puppet/rigs';
import type { Puppet } from '../../battle/puppet/Puppet';
import type { AnimName } from '../../battle/puppet/types';
import { HeroGlow } from '../../battle/vfx/HeroGlow';
import { GLOW_NONE, glowOf, hasGlow } from '../../battle/vfx/glowLook';
import type { GlowLook } from '../../battle/vfx/glowLook';
import { skinTone } from '../../battle/vfx/skinTone';
import { useGame } from '../store';

/** Bậc sáng của tướng theo save (Binh Khí, Siêu Việt, Thăng UR) và skin đang hiện (đổi màu theo tone). */
export function heroGlowLook(state: PlayerState, heroId: string, skin?: string | null): GlowLook {
  const h = state.heroes[heroId];
  const def = content.heroes[heroId];
  if (!h || !def) return GLOW_NONE;
  const own = skin && skinDef(skin)?.heroId === heroId ? skin : undefined;
  return glowOf({ heroId, weapon: weaponLevelOf(h) ?? undefined, transcend: h.transcend, ascended: h.ascended || undefined }, def, skinTone(own));
}

/** Bậc nào của b cao hơn a (vừa vượt mốc thì lóe). */
export function glowRaised(a: GlowLook, b: GlowLook): boolean {
  return b.weapon > a.weapon || b.body > a.body || (b.prism && !a.prism);
}

const REDUCED = '(prefers-reduced-motion: reduce)';
function glowOpts() {
  const s = useGame.getState().state.settings;
  const reduced = !!s.reduceMotion || (typeof matchMedia === 'function' && matchMedia(REDUCED).matches);
  return { particles: s.quality !== 'low' && !reduced, reduced };
}

/** Pha hai màu 0xRRGGBB, t là phần của b. */
function mix(a: number, b: number, t: number) {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const hex = (c: string) => parseInt(c.slice(1), 16);

/**
 * play (Xem thử trang phục): chạy một động tác của rối mỗi khi n đổi (đòn thường, tuyệt kỹ, trúng đòn, thắng..), xong
 * thì về đứng idle như trong trận.
 */
export function HeroIdle({ heroId, skin, className = '', play, glow }: {
  heroId: string; skin?: string | null; className?: string; play?: { anim: AnimName; n: number };
  /** Bậc sáng (heroGlowLook). Không truyền thì không sáng. */
  glow?: GlowLook;
}) {
  const host = useRef<HTMLDivElement>(null);
  const pup = useRef<Puppet | null>(null);
  const aura = useRef<HeroGlow | null>(null);
  const look = useRef<GlowLook>(glow ?? GLOW_NONE);
  useEffect(() => { if (play && play.n > 0) pup.current?.play(play.anim); }, [play?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const lookKey = glow ? `${glow.weapon}${glow.body}${glow.prism ? 1 : 0}${glow.color}` : '';
  useEffect(() => {
    const next = glow ?? GLOW_NONE;
    const prev = look.current;
    look.current = next;
    const g = aura.current;
    if (!g) return;
    if (glowRaised(prev, next)) g.burst();
    g.setLook(next);
  }, [lookKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const own = skin && skinDef(skin)?.heroId === heroId ? skin : undefined;
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let dead = false;
    void Promise.all([getApp(), ensureRigs(own ? [own, heroId] : [heroId])]).then(([app]) => {
      const el = host.current;
      if (dead || !el) return;
      const fc = hex(factionHex(heroId));
      // Nền: màu đêm pha màu phe, quầng màu phe sau lưng, vòng sáng dưới chân.
      const bg = new Graphics();
      const glow = new Sprite(tex().glow);
      glow.anchor.set(0.5);
      glow.tint = fc;
      glow.alpha = 0.55;
      const ring = new Graphics().ellipse(0, 0, 150, 38).stroke({ color: fc, width: 6, alpha: 0.5 });
      const root = new Container();
      const shadow = new Graphics().ellipse(0, 0, 120, 30).fill({ color: 0x05040d, alpha: 0.5 });
      const { puppet, hasArt } = createPuppet(own && rigHasArt(own) ? own : heroId);
      const def = content.heroes[heroId];
      if (!hasArt && def) puppet.tint = mix(hex(def.tint), 0xffffff, 0.2);
      puppet.play('idle');
      pup.current = puppet;
      // Hào quang: luôn dựng khi có prop glow (kể cả bậc 0) để vượt mốc đầu tại chỗ vẫn lóe được; bậc 0 thì HeroGlow không vẽ gì.
      const hg = glow !== undefined || hasGlow(look.current) ? new HeroGlow(puppet, look.current, glowOpts()) : null;
      aura.current = hg;
      if (hg) root.addChild(ring, shadow, hg.back, puppet, hg.front);
      else root.addChild(ring, shadow, puppet);
      const scene = new Container();
      scene.addChild(bg, glow, root);
      app.stage.addChild(scene);

      const layout = () => {
        const w = app.screen.width, h = app.screen.height;
        // Dải dọc từ đêm pha màu phe xuống đêm thẫm, chia 16 băng cho mịn.
        const top = mix(0x1a1842, fc, 0.3), bottom = 0x120f30;
        bg.clear();
        for (let i = 0; i < 16; i++) bg.rect(0, (h * i) / 16, w, h / 16 + 1).fill(mix(top, bottom, i / 15));
        glow.position.set(w * 0.55, h * 0.36);
        glow.scale.set(Math.max(w, h) / 64 * 0.9);
        // Chân ở 64% chiều cao khung (phần dưới để chữ tên, sao, cấp đè lên), cao chừng nửa khung.
        const s = (h * 0.54) / puppet.rigHeight;
        puppet.scale.set(s);
        shadow.scale.set(s * 1.4);
        ring.scale.set(s * 1.4);
        root.position.set(w * 0.5, h * 0.64);
      };
      const tick = (t: Ticker) => {
        const dt = t.deltaMS / 1000;
        puppet.update(dt);
        hg?.update(dt);
      };

      el.appendChild(app.canvas);
      app.canvas.style.display = '';
      app.resizeTo = el;
      app.resize();
      layout();
      app.renderer.on('resize', layout);
      app.ticker.add(tick);
      const release = acquireApp();

      cleanup = () => {
        release();
        pup.current = null;
        aura.current = null;
        app.ticker.remove(tick);
        // Gỡ hào quang trước khi hủy cây (HeroGlow tự hủy back, front và pool hạt của nó).
        if (hg) { root.removeChild(hg.back, hg.front); hg.destroy(); }
        app.renderer.off('resize', layout);
        app.stage.removeChild(scene);
        scene.destroy({ children: true });
        if (app.canvas.parentElement === el) app.canvas.remove();
        if (app.resizeTo === el) app.resizeTo = window;
      };
    });
    return () => { dead = true; cleanup?.(); };
  }, [heroId, own]);
  return <div ref={host} className={`absolute inset-0 ${className}`} data-testid="hero-idle" data-skin={own} />;
}
