// VFX Lab, Linh Thú, tab Chiêu trong trận. Dựng BattleView thật với Linh Thú đang
// chọn ở cả hai phe (TeamInput.pet) và năm tướng mỗi bên đứng đúng ô của sim; sim đứng yên, Lab giả petCast và petImpact qua
// view.labPetCast nên đi đúng đường xử lý của trận (bóng linh thể, timeline, số bay, khiên, vòng hồi chiêu).
// Nút: phe tung, phát, lặp, chí mạng, tốc độ chậm, dừng và bước khung (host.pause, host.step), ô JSON dữ liệu VFX của chiêu
// (battle/vfx/skills/pets.json) áp dụng ngay và chép; nút Trận thật chạy sim thật có Linh Thú hai phe (hết trận dựng lại).
// Script soát: window.__petLab { view, cast(side), pause, step }.
import type { Ticker } from 'pixi.js';
import { content, heroOrder, petData } from '@nxt/data';
import type { BattleInput } from '@nxt/sim';
import { BattleView } from '../battle/BattleView';
import { hasArt } from '../battle/puppet/rigs';
import { setSkillVfx, skillVfx } from '../battle/vfx/library';
import { petFxReady } from '../battle/vfx/custom/pets';
import type { SkillVfx } from '../battle/vfx/types';
import type { PetPanelHost } from './pet-lab';

const q = new URLSearchParams(location.search);
const state = {
  side: (q.get('side') === '1' ? 1 : 0) as 0 | 1,
  loop: q.get('loop') !== '0',
  crit: false,
  slow: Number(q.get('slow') ?? 1),
  real: q.get('battle') === 'pet',
  star: Number(q.get('star') ?? 5)
};

/** Mười tướng có hình (5 mỗi phe) theo thứ tự màn Tướng, đứng ô trước, giữa, sau. */
function teams(): [string[], string[]] {
  const ids = heroOrder.filter(id => hasArt(id) && content.heroes[id]?.rarity !== 'UR');
  return [ids.slice(0, 5), ids.slice(5, 10)];
}
const CELLS = [0, 1, 2, 4, 7];

export function mountPetSkill(host: PetPanelHost): { destroy(): void } {
  const { app, el, petId } = host;
  const def = petData.pets[petId]!;
  const skillId = def.skill.id;
  let view: BattleView | null = null;
  let acc = 1e9;
  let dead = false;
  // Canvas dọc tỉ lệ sân 720 x 1280 (như điện thoại) để thấy trọn hai Linh Thú ở hai góc sân; trả lại khi rời tab.
  const prevResize = app.resizeTo;
  const fit = () => {
    const parent = app.canvas.parentElement;
    const h = parent?.clientHeight || app.screen.height;
    app.renderer.resize(Math.round(Math.min(parent?.clientWidth || 9999, h * 720 / 1280)), h);
  };
  app.resizeTo = null as unknown as typeof app.resizeTo;
  fit();
  window.addEventListener('resize', fit);

  function build() {
    view?.destroy();
    view = null;
    const [a, b] = teams();
    const pet = { petId, level: 60, star: state.star };
    const input: BattleInput = {
      seed: 45,
      left: { units: a.map((heroId, i) => ({ heroId, level: 40, cell: CELLS[i]! })), pet },
      right: { units: b.map((heroId, i) => ({ heroId, level: state.real ? 42 : 40, cell: CELLS[i]! })), pet }
    };
    const v = new BattleView(app, input, content, { onEnd: () => { if (!dead && view === v && state.real) build(); } });
    view = v;
    v.setSpeed(1);
    v.labSlow(state.slow);
    v.labCutin = false;
    if (state.real) void v.run();
    acc = 1e9;
    render();
  }

  const period = () => 2.4 / Math.max(0.05, state.slow);
  const cast = (side: 0 | 1 = state.side) => view?.labPetCast(side, { crit: state.crit });
  const tick = (t: Ticker) => {
    if (!view || state.real || !state.loop || host.isPaused()) return;
    acc += Math.min(0.1, t.deltaMS / 1000);
    if (acc >= period()) { acc = 0; cast(); }
  };
  app.ticker.add(tick);

  const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Array<Node | string>) => {
    const e = document.createElement(tag);
    Object.assign(e, props);
    for (const k of kids) e.append(k);
    return e;
  };
  const btn = (label: string, on: () => void, cls = '') => mk('button', { textContent: label, className: cls, onclick: on });
  const remember = () => {
    const p = new URLSearchParams(location.search);
    p.set('side', String(state.side)); p.set('star', String(state.star));
    if (state.real) p.set('battle', 'pet'); else p.delete('battle');
    history.replaceState(null, '', `${location.pathname}?${p}`);
  };

  const box = mk('div');
  el.append(box);

  function render() {
    box.replaceChildren();
    const sk = def.skill;
    box.append(mk('h2', { textContent: `${sk.name}: ${sk.sub ?? ''}` }));
    box.append(mk('div', { className: 'note', textContent: `${skillId}, lấy đà ${sk.cast ?? 0.5} giây, lần đầu giây ${sk.first}, hồi ${sk.cooldown} giây, màu ${sk.color}${petFxReady() ? '' : '. Chưa nạp atlas public/vfx/pets (chạy art/vfx/pets/build.py)'}` }));
    const srow = mk('div', { className: 'row' }, mk('label', { textContent: 'Phe tung' }));
    for (const [s, label] of [[0, 'ta (dưới)'], [1, 'địch (trên)']] as Array<[0 | 1, string]>) srow.append(btn(label, () => { state.side = s; remember(); render(); acc = 1e9; }, state.side === s ? 'on' : ''));
    srow.append(mk('label', { textContent: 'Sao' }));
    for (const s of [1, 3, 5]) srow.append(btn(String(s), () => { state.star = s; remember(); build(); }, state.star === s ? 'on' : ''));
    box.append(srow);
    box.append(mk('div', { className: 'row' },
      btn('Phát', () => { acc = 0; cast(); }, 'go'),
      btn(state.loop ? 'Lặp: bật' : 'Lặp: tắt', () => { state.loop = !state.loop; render(); }, state.loop ? 'on' : ''),
      btn(state.crit ? 'Chí mạng: bật' : 'Chí mạng: tắt', () => { state.crit = !state.crit; render(); }, state.crit ? 'on' : ''),
      btn(host.isPaused() ? 'Chạy tiếp' : 'Dừng', () => { host.pause(!host.isPaused()); render(); }, host.isPaused() ? 'on' : ''),
      btn('Bước 1 khung', () => host.step(1)),
      btn('Bước 6 khung', () => host.step(6))));
    const sp = mk('div', { className: 'row' }, mk('label', { textContent: 'Tốc độ' }));
    for (const f of [1, 0.5, 0.25, 0.1]) sp.append(btn(`x${f}`, () => { state.slow = f; view?.labSlow(f); render(); }, state.slow === f ? 'on' : ''));
    box.append(sp);
    box.append(mk('div', { className: 'row' }, mk('label', { textContent: 'Trận thật' }),
      btn(state.real ? 'Có Linh Thú hai phe: đang chạy' : 'Có Linh Thú hai phe', () => { state.real = !state.real; remember(); build(); }, state.real ? 'on' : ''),
      mk('span', { className: 'note', textContent: 'sim thật, Linh Thú tung theo first và cooldown, hết trận dựng lại' })));

    box.append(mk('h2', { textContent: 'Dữ liệu chiêu (JSON, gồm timelineV2)' }));
    const ta = mk('textarea', { value: JSON.stringify(skillVfx(skillId) ?? {}, null, 2), spellcheck: false });
    ta.style.minHeight = '260px';
    const err = mk('div', { id: 'err' });
    box.append(ta, err, mk('div', { className: 'row' },
      btn('Áp dụng', () => {
        try { setSkillVfx(skillId, JSON.parse(ta.value) as SkillVfx); err.textContent = ''; acc = 1e9; }
        catch (e) { err.textContent = `JSON lỗi: ${(e as Error).message}`; }
      }, 'go'),
      btn('Chép JSON', () => { void navigator.clipboard.writeText(`"${skillId}": ${ta.value}`); })));
    box.append(mk('div', { className: 'note', textContent: 'Dán vào apps/game/src/battle/vfx/skills/pets.json. Mã bóng linh thể ở battle/vfx/custom/pets.ts, art ở art/vfx/pets/.' }));
  }

  /**
   * Ảnh soát: dừng, phát một lần, bước tới từng mốc (giây tính từ petCast) rồi ghép các khung thành lưới cols cột (mỗi khung thu
   * scale), gửi PNG tới máy nhận cục bộ url (chỉ có khi soát bằng script, không thuộc repo). Trả về data URL.
   */
  async function capture(name: string, times: number[], o: { side?: 0 | 1; cols?: number; scale?: number; url?: string } = {}) {
    const cols = o.cols ?? 4, k = o.scale ?? 0.6;
    host.pause(true);
    host.step(60);
    cast(o.side ?? state.side);
    const cv = app.canvas;
    const w = Math.round(cv.width * k), h = Math.round(cv.height * k);
    const out = document.createElement('canvas');
    out.width = w * cols; out.height = h * Math.ceil(times.length / cols);
    const g = out.getContext('2d')!;
    let at = 0;
    times.forEach((t, i) => {
      const f = Math.round(t * 60);
      host.step(Math.max(0, f - at)); at = Math.max(at, f);
      g.drawImage(cv, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      g.fillStyle = '#ffffff'; g.font = `${Math.round(22 * k / 0.6)}px sans-serif`;
      g.fillText(`${t.toFixed(2)} s`, (i % cols) * w + 8, Math.floor(i / cols) * h + h - 10);
    });
    const data = out.toDataURL('image/png');
    if (o.url !== '') await fetch(`${o.url ?? 'http://127.0.0.1:5398/save'}?name=${name}`, { method: 'POST', body: data }).catch(() => undefined);
    return data.length;
  }

  build();
  Object.assign(window, { __petLab: { get view() { return view; }, cast, capture, pause: host.pause, step: host.step, rebuild: build } });
  return {
    destroy() {
      dead = true;
      app.ticker.remove(tick);
      window.removeEventListener('resize', fit);
      app.resizeTo = prevResize;
      app.resize();
      view?.destroy();
      view = null;
      box.remove();
    }
  };
}
