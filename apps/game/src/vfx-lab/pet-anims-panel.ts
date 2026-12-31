// VFX Lab, Linh Thú, tab Động tác. Sân khấu: con rối to giữa sân (soát khớp, mảnh, lò xo) và một con cỡ
// thật trong trận (PET_HEIGHT theo tỉ lệ sân 720x1280 đang hiện, cạnh vạch cao một tướng HERO_HEIGHT để so cỡ). Bảng: nút từng động
// tác, windup chỉnh được, lặp cast, đổi động tác dồn dập (soát hòa trộn), tốc độ x1, x0.5, x0.25, khung xương và castPoint, dừng và
// bước khung qua host.pause, host.step. Lúc nhả chiêu có vòng sáng ở castPoint và dòng ghi thời điểm nhả so với windup.
import { Container, Graphics, Text } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { petData } from '@nxt/data';
import { ensurePetArt, hasPetArt, PET_HEIGHT, PetView } from '../battle/pet/PetView';
import type { PetAnim } from '../battle/pet/PetView';
import { HERO_HEIGHT } from '../battle/layout';
import type { PetPanelHost } from './pet-lab';

const ANIMS: Array<[PetAnim, string]> = [['idle', 'Nghỉ'], ['enter', 'Xuất hiện'], ['cast', 'Tung chiêu'], ['win', 'Thắng'], ['lose', 'Thua'], ['happy', 'Vui']];
const SPEEDS = [1, 0.5, 0.25];

export function mountPetAnims(host: PetPanelHost): { destroy(): void } {
  const { app, el, petId } = host;
  let dead = false;
  let cleanup: (() => void) | null = null;
  const note = document.createElement('div');
  note.className = 'note';
  note.textContent = 'Đang nạp art...';
  el.append(note);

  void ensurePetArt([petId]).then(() => {
    if (dead) return;
    if (!hasPetArt(petId)) {
      note.textContent = `${petData.pets[petId]?.name ?? petId} chưa có rig (public/pets/${petId}/pet.json). Dựng bằng tools/pet/build_pet.py.`;
      return;
    }
    note.remove();
    cleanup = mount();
  });

  function mount() {
    const scene = new Container();
    const bg = new Graphics();
    const big = new PetView(petId, 0, { height: 300 });
    const small = new PetView(petId, 0);
    const ruler = new Graphics();
    const rings = new Graphics();
    const label = new Text({ text: '', style: { fill: 0xd8d2c0, fontSize: 13, fontFamily: 'sans-serif' } });
    scene.addChild(bg, ruler, big.root, small.root, rings, label);
    app.stage.addChild(scene);

    let anim: PetAnim = 'idle';
    let windup = petData.pets[petId]?.skill?.cast ?? 0.6;
    let speed = 1;
    let bones = false;
    let loopCast = false;
    let stress = false;
    let loopAcc = 0;
    let stressAcc = 0;
    let castAt = 0;
    let clock = 0;
    let fpsAcc = 0;
    let fpsN = 0;
    let fps = 0;
    const flashes: Array<{ v: PetView; t: number }> = [];
    let lastRelease = '';

    const layout = () => {
      const w = app.screen.width, h = app.screen.height;
      bg.clear();
      bg.rect(0, 0, w, h).fill(0x17151f);
      const gy = h * 0.62;
      bg.rect(0, gy, w, h - gy).fill(0x201d29);
      bg.moveTo(0, gy).lineTo(w, gy).stroke({ color: 0x3a3548, width: 2 });
      // Con to: chân trên vạch đất, cao 46% khung.
      const bigS = (h * 0.46) / big.height;
      big.root.scale.set(bigS);
      big.setFacing(1);
      big.root.position.set(w * 0.42, gy);
      // Con cỡ thật: tỉ lệ sân trận 720x1280 vừa khung.
      const bs = Math.min(w / 720, h / 1280);
      small.root.scale.set(bs);
      small.setFacing(1);
      const sx = w - 110 * bs - 12, sy = h - 40 * bs - 12;
      small.root.position.set(sx, sy);
      bg.roundRect(sx - 130 * bs, sy - 180 * bs, 230 * bs, 210 * bs, 8).stroke({ color: 0x3a3548, width: 1 });
      ruler.clear();
      const rx = sx - 95 * bs;
      ruler.moveTo(rx, sy).lineTo(rx, sy - HERO_HEIGHT * bs).stroke({ color: 0x8c8470, width: 2 });
      ruler.moveTo(rx - 5, sy - HERO_HEIGHT * bs).lineTo(rx + 5, sy - HERO_HEIGHT * bs).stroke({ color: 0x8c8470, width: 2 });
      ruler.moveTo(sx - 60 * bs, sy).lineTo(sx + 70 * bs, sy).stroke({ color: 0x3a3548, width: 1 });
      label.position.set(12, 34);
    };

    const play = (a: PetAnim) => {
      anim = a;
      castAt = clock;
      for (const v of [big, small]) {
        v.play(a, a === 'cast' ? {
          windup,
          onRelease: () => {
            flashes.push({ v, t: 0 });
            if (v === big) lastRelease = `nhả sau ${(clock - castAt).toFixed(3)} giây thật (windup ${windup.toFixed(2)} chia tốc độ x${speed})`;
          }
        } : {});
      }
      renderInfo();
    };

    const tick = (t: Ticker) => {
      const dt = Math.min(0.1, t.deltaMS / 1000);
      clock += dt;
      fpsAcc += t.deltaMS; fpsN++;
      if (fpsAcc >= 500) { fps = (fpsN * 1000) / fpsAcc; fpsAcc = 0; fpsN = 0; }
      if (loopCast) {
        loopAcc += dt * speed;
        if (loopAcc >= windup + 1.4) { loopAcc = 0; play('cast'); }
      }
      if (stress) {
        stressAcc += dt * speed;
        if (stressAcc >= 0.32) {
          stressAcc = 0;
          const pick = ANIMS[(Math.random() * ANIMS.length) | 0]![0];
          play(pick);
        }
      }
      big.update(dt);
      small.update(dt);
      rings.clear();
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]!;
        f.t += dt * speed;
        if (f.t > 0.4) { flashes.splice(i, 1); continue; }
        const p = f.v.castPoint();
        const k = f.v === big ? 1 : 0.4;
        rings.circle(p.x, p.y, (10 + 60 * f.t) * k).stroke({ color: 0x9fe0ff, width: 3 * k, alpha: 1 - f.t / 0.4 });
      }
      label.text = `${petData.pets[petId]?.name ?? petId}  |  ${big.anim}  |  ${fps.toFixed(0)} khung/giây${lastRelease ? `  |  ${lastRelease}` : ''}`;
    };

    // Bảng
    const box = document.createElement('div');
    el.append(box);
    const btn = (text: string, on: boolean, fn: () => void) => {
      const b = document.createElement('button');
      b.textContent = text;
      if (on) b.className = 'on';
      b.onclick = fn;
      return b;
    };
    const row = (...kids: Node[]) => { const r = document.createElement('div'); r.className = 'row'; r.append(...kids); return r; };

    function renderInfo() {
      box.replaceChildren();
      box.append(row(...ANIMS.map(([a, t]) => btn(t, a === anim, () => play(a)))));
      const wl = document.createElement('label');
      wl.textContent = `Windup ${windup.toFixed(2)} giây `;
      const wr = document.createElement('input');
      wr.type = 'range'; wr.min = '0.1'; wr.max = '1.6'; wr.step = '0.05'; wr.value = String(windup);
      wr.oninput = () => { windup = Number(wr.value); wl.firstChild!.textContent = `Windup ${windup.toFixed(2)} giây `; };
      wl.append(wr);
      box.append(row(wl));
      box.append(row(
        btn('Lặp tung chiêu', loopCast, () => { loopCast = !loopCast; stress = false; loopAcc = 0; if (loopCast) play('cast'); renderInfo(); }),
        btn('Đổi dồn dập', stress, () => { stress = !stress; loopCast = false; renderInfo(); })
      ));
      box.append(row(...SPEEDS.map(s => btn(`x${s}`, s === speed, () => { speed = s; big.timeScale = s; small.timeScale = s; renderInfo(); }))));
      box.append(row(
        btn('Khung xương', bones, () => { bones = !bones; big.showBones(bones); small.showBones(bones); renderInfo(); }),
        btn(host.isPaused() ? 'Chạy tiếp' : 'Dừng', host.isPaused(), () => { host.pause(!host.isPaused()); renderInfo(); }),
        btn('Bước 1 khung', false, () => host.step(1)),
        btn('Bước 6 khung', false, () => host.step(6))
      ));
      const n = document.createElement('div');
      n.className = 'note';
      n.textContent = 'Con to cao 46% khung; con nhỏ là cỡ thật trong trận (cạnh vạch cao một tướng). Khung xương: chấm đỏ là gốc xương, xanh là xương lò xo, cam là mốc dây đuôi, vòng xanh là castPoint, vòng lục là center. Vòng sáng hiện đúng lúc nhả chiêu.';
      box.append(n);
    }

    layout();
    app.renderer.on('resize', layout);
    app.ticker.add(tick);
    big.play('enter');
    small.play('enter');
    renderInfo();
    Object.assign(window, { __pet: { big, small, play } });

    return () => {
      app.ticker.remove(tick);
      app.renderer.off('resize', layout);
      app.stage.removeChild(scene);
      big.destroy();
      small.destroy();
      scene.destroy({ children: true });
      box.remove();
    };
  }

  return {
    destroy() {
      dead = true;
      cleanup?.();
      note.remove();
    }
  };
}
