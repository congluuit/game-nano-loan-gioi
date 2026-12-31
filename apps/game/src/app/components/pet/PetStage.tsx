// Sân khấu Linh Thú ở màn Linh Thú: con rối sống PetView (battle/pet/PetView.ts) đứng idle
// trong canvas nhỏ. Vẽ bằng Application Pixi dùng chung của trận (battle/host.ts) như HeroIdle: gắn canvas vào khung khi hiện,
// gỡ khi đóng; canvas dùng chung không có kênh trong suốt nên tự vẽ nền: tranh vườn Linh Thú /ui/pets/bg.webp (art-pet) cắt phủ
// kín khung quanh khoảng đất trống, con thú đứng giữa sân; ảnh lỗi thì dải màu đêm pha tint của con. Bóng chân dưới con thú.
// Chạm vào thì play('happy'); cheer đổi số (lên cấp, lên sao, nhận nuôi) cũng happy. Chưa có art (hasPetArt false) thì hiện
// tranh thẻ (PetArt) thở nhẹ bằng CSS, chạm thì nhún.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Assets, Container, Graphics, Sprite } from 'pixi.js';
import type { Texture, Ticker } from 'pixi.js';
import { petDefs } from '@nxt/data';
import { acquireApp, getApp } from '../../../battle/host';
import { assetUrl } from '../../../assets/url';
import { ensurePetArt, hasPetArt, PetView } from '../../../battle/pet/PetView';
import { PetArt } from './PetArt';
import { pt } from './text';

function mix(a: number, b: number, t: number) {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const hex = (c: string | undefined) => (c ? parseInt(c.replace('#', ''), 16) : 0x9db0a8);

/** Tranh nền sân khấu (vườn núi có ổ thú, giữa trống), cũng là nền CSS ở pets.css. */
export const PET_STAGE_BG = assetUrl('/ui/pets/bg.webp');
/** Khung cắt theo chiều dọc ảnh: 0 là mép trên, 1 là mép dưới; 0,42 đặt khoảng đất trống dưới chân con thú. */
const BG_Y = 0.42;

type Mode = 'loading' | 'rig' | 'art';

export function PetStage({ petId, cheer = 0, onTap, children, className = '' }: {
  petId: string;
  /** Đổi số là bé vui một lần (lên cấp, lên sao, nhận nuôi). */
  cheer?: number;
  onTap?: () => void;
  children?: ReactNode;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<PetView | null>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const [hop, setHop] = useState(0);

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let dead = false;
    setMode('loading');
    // Giữ app trận chạy trong lúc màn này dùng (battle/host.ts acquireApp), nhả khi rời.
    const release = acquireApp();
    void ensurePetArt([petId]).catch(() => undefined).then(async () => {
      if (dead) return;
      if (!hasPetArt(petId)) { setMode('art'); return; }
      const app = await getApp();
      const bgTex = await Assets.load<Texture>(PET_STAGE_BG).catch(() => null);
      const el = host.current;
      if (dead || !el) return;
      const tint = hex(petDefs[petId]?.tint);
      const bg = new Graphics();
      const pic = bgTex ? new Sprite(bgTex) : null;
      const shadow = new Graphics().ellipse(0, 0, 70, 16).fill({ color: 0x2a241c, alpha: 0.34 });
      const pet = new PetView(petId, 0);
      pet.play('idle');
      const scene = new Container();
      scene.addChild(bg, ...(pic ? [pic] : []), shadow, pet.root);
      app.stage.addChild(scene);
      view.current = pet;

      const layout = () => {
        const w = app.screen.width, h = app.screen.height;
        const top = mix(0x1d2a2a, tint, 0.28), bottom = 0x111a19;
        bg.clear();
        for (let i = 0; i < 16; i++) bg.rect(0, (h * i) / 16, w, h / 16 + 1).fill(mix(top, bottom, i / 15));
        if (pic) {
          // Phủ kín khung (cover), canh giữa ngang, dọc theo BG_Y.
          const k = Math.max(w / pic.texture.width, h / pic.texture.height);
          pic.scale.set(k);
          pic.position.set((w - pic.texture.width * k) / 2, -(pic.texture.height * k - h) * BG_Y);
        }
        // Chân ở 80% chiều cao khung, thân cao chừng 58% khung (phần trên chừa chỗ cho tên, sao đè lên).
        const s = (h * 0.58) / pet.height;
        pet.root.scale.set(s);
        pet.setFacing(1);
        pet.root.position.set(w * 0.5, h * 0.8);
        shadow.position.set(w * 0.5, h * 0.8);
        shadow.scale.set(s);
      };
      const tick = (t: Ticker) => pet.update(t.deltaMS / 1000);

      el.appendChild(app.canvas);
      app.canvas.style.display = '';
      app.resizeTo = el;
      app.resize();
      layout();
      app.renderer.on('resize', layout);
      app.ticker.add(tick);
      setMode('rig');

      cleanup = () => {
        app.ticker.remove(tick);
        app.renderer.off('resize', layout);
        app.stage.removeChild(scene);
        view.current = null;
        pet.destroy();
        scene.destroy({ children: true });
        if (app.canvas.parentElement === el) app.canvas.remove();
        if (app.resizeTo === el) app.resizeTo = window;
      };
    });
    return () => { dead = true; cleanup?.(); release(); };
  }, [petId]);

  const happy = () => {
    if (view.current) view.current.play('happy');
    else setHop(n => n + 1);
  };

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    happy();
  }, [cheer]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`pet-stage ${className}`} data-testid="pet-stage" data-mode={mode}
      style={{ ['--pt' as string]: petDefs[petId]?.tint ?? '#9db0a8' }}
      onClick={() => { happy(); onTap?.(); }}>
      <div ref={host} className="pet-stage-canvas" />
      {mode === 'art' && (
        <div className="pet-stage-art">
          <div key={hop} className={`pet-stage-bob ${hop ? 'is-hop' : ''}`}>
            <PetArt id={petId} showName={false} className="pet-stage-card" />
          </div>
        </div>
      )}
      {children}
      <span className="pet-stage-hint">{pt('stage.tapHint')}</span>
    </div>
  );
}
