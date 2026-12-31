// Tướng trong đội hình chiến dịch "làm việc" ở rương treo máy: con rối idle đứng thành hàng, thỉnh thoảng
// làm một động tác (chặt, đập, ăn, uống, quạt...), vàng rơi khi nhận. Cả nhóm vẽ trên một canvas: Application Pixi dùng chung
// của trận (battle/host.ts) như HeroIdle, gắn canvas vào khung khi hiện, gỡ khi rời màn. Canvas không trong suốt nên tự vẽ nền.
import { useEffect, useRef } from 'react';
import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { content } from '@nxt/data';
import { acquireApp, getApp, tex } from '../../battle/host';
import { createPuppet, ensureRigs } from '../../battle/puppet/rigs';
import type { Puppet } from '../../battle/puppet/Puppet';
import type { AnimName } from '../../battle/puppet/anims';
import { assetUrl } from '../../assets/url';

/** Động tác "làm việc", tướng thứ i bắt đầu từ động tác thứ i rồi xoay vòng. */
const WORK: AnimName[] = ['chop', 'eat', 'smash', 'fan', 'drink', 'point', 'pray', 'play'];
const COIN_SRC = assetUrl('/ui/coin.webp');
/** Màu cảnh Sơn Thủy (canvas không đọc được token CSS): trời sương lam ngọc, đá mực, kim nhũ (token gold), mực (token ink). */
const SKY_TOP = 0x5d7c74, SKY_BOTTOM = 0x1b2625, FLOOR = 0x253331, FLOOR_EDGE = 0xb4c2b8, GOLD = 0xd8bb72, INK = 0x0e1413;

function mix(a: number, b: number, t: number) {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const hex = (c: string) => parseInt(c.slice(1), 16);

interface Worker { puppet: Puppet; next: number; step: number }
interface Coin { s: Sprite; vx: number; vy: number; spin: number; life: number; bounced: boolean }

/**
 * heroIds: tướng trong đội hình (tối đa 5 đứng). burst: tăng một lần mỗi lần nhận thưởng để thả vàng rơi và cả đội ăn mừng
 * (coins là số đồng xu, theo lượng vàng nhận).
 */
export function IdleCrew({ heroIds, burst, coins = 18, className = '' }: { heroIds: string[]; burst: number; coins?: number; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const fire = useRef<((n: number) => void) | null>(null);
  const key = heroIds.slice(0, 5).join(',');

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let dead = false;
    void Promise.all([getApp(), Assets.load<Texture>(COIN_SRC).catch(() => null), ensureRigs(key ? key.split(',') : [])]).then(([app, coinTex]) => {
      const el = host.current;
      if (dead || !el) return;
      const ids = key ? key.split(',') : [];
      const bg = new Graphics();
      const glow = new Sprite(tex().glow);
      glow.anchor.set(0.5);
      glow.tint = GOLD;
      glow.alpha = 0.22;
      const floor = new Graphics();
      const crew = new Container();
      const fx = new Container();
      const workers: Worker[] = ids.map((id, i) => {
        const { puppet, hasArt } = createPuppet(id);
        const def = content.heroes[id];
        if (!hasArt && def) puppet.tint = mix(hex(def.tint), 0xffffff, 0.2);
        puppet.play('idle');
        // Lệch pha để cả đội không nhún cùng nhịp.
        puppet.update(i * 0.37);
        return { puppet, next: 1.2 + i * 0.9, step: i };
      });
      const shadows = workers.map(() => new Graphics().ellipse(0, 0, 110, 26).fill({ color: INK, alpha: 0.45 }));
      workers.forEach((w, i) => crew.addChild(shadows[i]!, w.puppet));
      const scene = new Container();
      scene.addChild(bg, glow, floor, crew, fx);
      app.stage.addChild(scene);

      let floorY = 0;
      const layout = () => {
        const w = app.screen.width, h = app.screen.height;
        // Trời sương lam ngọc chuyển xuống đá mực (tông Sơn Thủy), sàn đá có mép sương nhạt.
        const top = SKY_TOP, bottom = SKY_BOTTOM;
        bg.clear();
        for (let i = 0; i < 12; i++) bg.rect(0, (h * i) / 12, w, h / 12 + 1).fill(mix(top, bottom, i / 11));
        glow.position.set(w * 0.42, h * 0.45);
        glow.scale.set(Math.max(w, h) / 64);
        floorY = h * 0.86;
        floor.clear().rect(0, floorY, w, h - floorY).fill(FLOOR).rect(0, floorY, w, 3).fill({ color: FLOOR_EDGE, alpha: 0.4 });
        // Hàng tướng chừa phần phải cho rương (khung DOM đè lên).
        const span = w * 0.7;
        const gap = span / Math.max(1, workers.length);
        workers.forEach((wk, i) => {
          const s = (h * 0.62) / wk.puppet.rigHeight;
          wk.puppet.scale.set(s);
          wk.puppet.position.set(gap * (i + 0.5), floorY);
          shadows[i]!.scale.set(s * 1.1);
          shadows[i]!.position.set(gap * (i + 0.5), floorY);
        });
      };

      const flying: Coin[] = [];
      fire.current = (n: number) => {
        const w = app.screen.width;
        for (let i = 0; i < n; i++) {
          const s = coinTex ? new Sprite(coinTex) : new Sprite(Texture.WHITE);
          if (!coinTex) s.tint = GOLD;
          s.anchor.set(0.5);
          const size = 14 + Math.random() * 8;
          s.width = s.height = size;
          s.position.set(w * (0.05 + Math.random() * 0.7), -10 - Math.random() * 60);
          fx.addChild(s);
          flying.push({ s, vx: (Math.random() - 0.5) * 40, vy: 40 + Math.random() * 80, spin: (Math.random() - 0.5) * 8, life: 1.8 + Math.random() * 0.6, bounced: false });
        }
        for (const wk of workers) { wk.puppet.play('victory'); wk.next = 2.4; }
      };

      const tick = (t: Ticker) => {
        const dt = Math.min(0.05, t.deltaMS / 1000);
        for (const wk of workers) {
          wk.puppet.update(dt);
          wk.next -= dt;
          if (wk.next <= 0) {
            wk.puppet.play(WORK[wk.step % WORK.length]!);
            wk.step++;
            wk.next = 3.5 + Math.random() * 3;
          }
        }
        for (let i = flying.length - 1; i >= 0; i--) {
          const c = flying[i]!;
          c.vy += 600 * dt;
          c.s.x += c.vx * dt;
          c.s.y += c.vy * dt;
          c.s.rotation += c.spin * dt;
          if (!c.bounced && c.s.y >= floorY - 4) { c.s.y = floorY - 4; c.vy *= -0.35; c.vx *= 0.6; c.bounced = true; }
          else if (c.bounced && c.s.y > floorY - 4) { c.s.y = floorY - 4; c.vy = 0; c.vx *= 0.9; }
          c.life -= dt;
          if (c.life < 0.4) c.s.alpha = Math.max(0, c.life / 0.4);
          if (c.life <= 0) { c.s.destroy(); flying.splice(i, 1); }
        }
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
        fire.current = null;
        app.ticker.remove(tick);
        app.renderer.off('resize', layout);
        app.stage.removeChild(scene);
        scene.destroy({ children: true });
        if (app.canvas.parentElement === el) app.canvas.remove();
        if (app.resizeTo === el) app.resizeTo = window;
      };
    });
    return () => { dead = true; cleanup?.(); };
  }, [key]);

  // Thả vàng mỗi lần burst tăng (lần đầu gắn không thả).
  const last = useRef(burst);
  useEffect(() => {
    if (burst === last.current) return;
    last.current = burst;
    fire.current?.(coins);
  }, [burst, coins]);

  return <div ref={host} className={`absolute inset-0 ${className}`} data-testid="idle-crew" />;
}
