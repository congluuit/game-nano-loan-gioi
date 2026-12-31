// VFX Lab, chế độ Linh Thú (mở bằng nút Linh Thú đầu bảng hay vfx.html?mode=pet&pet=<id>&tab=anim|skill).
// File này chỉ dựng khung: chọn Linh Thú, hai tab, rồi giao sân khấu và bảng cho từng tab:
//   - Động tác (pet-anims-panel.ts): con rối Linh Thú to giữa sân và cỡ thật trong trận, nút idle, enter, cast, win,
//     lose, happy, tốc độ chậm, khung xương, so mượt.
//   - Chiêu trong trận (pet-skill-panel.ts): BattleView thật có Linh Thú hai phe, phát chiêu lặp, chỉnh timeline,
//     chép JSON vào battle/vfx/skills/pets.json, soát texture trắng tô ramp.
// Mỗi tab trả { destroy } và tự dọn sân khấu của mình khi đổi tab, đổi Linh Thú hay về chế độ Tướng.
import type { Application } from 'pixi.js';
import { content, petData } from '@nxt/data';
import { mountPetAnims } from './pet-anims-panel';
import { mountPetSkill } from './pet-skill-panel';

export interface PetLabHost {
  app: Application;
  panel: HTMLElement;
  /** Hàng chọn chế độ Tướng, Linh Thú của main.ts. */
  modeRow: () => HTMLElement;
  initialPet: string | null;
  /** Dừng hẳn vòng rAF (Pixi và GSAP) hay chạy tiếp; bước n khung 1/60 giây khi đang dừng. */
  pause: (on: boolean) => void;
  step: (n: number) => void;
  isPaused: () => boolean;
}

/** Bảng con của một tab: sân khấu đặt vào app.stage, nút vào el. */
export interface PetPanelHost {
  app: Application;
  el: HTMLElement;
  petId: string;
  pause: (on: boolean) => void;
  step: (n: number) => void;
  isPaused: () => boolean;
}

type Tab = 'anim' | 'skill';

export function mountPetLab(host: PetLabHost): { destroy(): void } {
  const q = new URLSearchParams(location.search);
  let pet = host.initialPet && petData.pets[host.initialPet] ? host.initialPet : petData.order[0]!;
  let tab: Tab = q.get('tab') === 'skill' ? 'skill' : 'anim';
  let sub: { destroy(): void } | null = null;
  const body = document.createElement('div');

  const remember = () => {
    const p = new URLSearchParams(location.search);
    p.set('mode', 'pet'); p.set('pet', pet); p.set('tab', tab);
    history.replaceState(null, '', `${location.pathname}?${p}`);
  };

  function render() {
    sub?.destroy();
    sub = null;
    host.panel.replaceChildren();
    const h1 = document.createElement('h1');
    h1.textContent = 'VFX Lab: Linh Thú';
    host.panel.append(h1, host.modeRow());

    const row = document.createElement('div');
    row.className = 'row';
    for (const id of petData.order) {
      const d = petData.pets[id]!;
      const b = document.createElement('button');
      b.textContent = `${d.name} (${content.factions[d.faction]?.name ?? d.faction})`;
      if (id === pet) b.className = 'on';
      b.onclick = () => { pet = id; remember(); render(); };
      row.append(b);
    }
    host.panel.append(row);

    const tabs = document.createElement('div');
    tabs.className = 'row';
    for (const [t, label] of [['anim', 'Động tác'], ['skill', 'Chiêu trong trận']] as Array<[Tab, string]>) {
      const b = document.createElement('button');
      b.textContent = label;
      if (t === tab) b.className = 'on';
      b.onclick = () => { tab = t; remember(); render(); };
      tabs.append(b);
    }
    host.panel.append(tabs);

    body.replaceChildren();
    host.panel.append(body);
    const ph: PetPanelHost = { app: host.app, el: body, petId: pet, pause: host.pause, step: host.step, isPaused: host.isPaused };
    sub = tab === 'anim' ? mountPetAnims(ph) : mountPetSkill(ph);
  }

  remember();
  render();
  return {
    destroy() {
      sub?.destroy();
      sub = null;
      host.panel.replaceChildren();
    }
  };
}
