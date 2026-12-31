// Giao diện DOM nằm đè lên canvas: thanh trên, dải quảng cáo giả, bong bóng thoại, màn kết quả. Dùng DOM vì chữ tiếng
// Việt có dấu nét hơn và không phải nạp font bitmap. Hộp giao diện có kích thước thiết kế 407x812 (khung hiển thị), co giãn bằng transform
// theo đúng tỉ lệ của khung chơi nên tọa độ bong bóng là tọa độ thế giới cộng 16.
import { UI_TEXT } from './text';

const CSS = `
.mg-ui{position:absolute;left:0;top:0;width:407px;height:812px;transform-origin:0 0;pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#f4f1ff;-webkit-user-select:none;user-select:none}
.mg-ui *{box-sizing:border-box}
.mg-btn{pointer-events:auto;border:3px solid #14101c;border-radius:14px;padding:9px 14px;font:800 15px/1 inherit;font-family:inherit;color:#14101c;background:#ffc83a;box-shadow:0 4px 0 #14101c;cursor:pointer;touch-action:manipulation}
.mg-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #14101c}
.mg-btn.alt{background:#7cfff2}
.mg-btn.ghost{background:#2b2350;color:#f4f1ff}
.mg-btn.big{font-size:19px;padding:14px 22px;border-radius:18px}
.mg-top{position:absolute;left:14px;right:14px;top:calc(10px + var(--mg-safe,0px));display:flex;align-items:center;gap:8px}
.mg-level{font-weight:900;font-size:15px;background:#14101c;border:2px solid #8b6bff;border-radius:10px;padding:7px 9px;white-space:nowrap}
.mg-goal{flex:1;background:#14101c;border:2px solid #ffc83a;border-radius:10px;padding:4px 8px;min-width:0}
.mg-goal-row{display:flex;justify-content:space-between;font-weight:800;font-size:13px}
.mg-bar{height:7px;background:#2b2350;border-radius:4px;margin-top:3px;overflow:hidden}
.mg-bar i{display:block;height:100%;width:0;background:#ffc83a;transition:width .15s}
.mg-top .mg-btn{padding:8px 10px;font-size:13px;border-radius:11px}
.mg-toast{position:absolute;left:24px;right:24px;top:calc(62px + var(--mg-safe,0px));text-align:center;background:rgba(20,16,28,.88);border:2px solid #8b6bff;border-radius:14px;padding:8px 12px;font-weight:700;font-size:14px;line-height:1.35;opacity:0;transition:opacity .25s}
.mg-toast b{display:block;font-size:17px;color:#ffc83a;margin-bottom:2px}
.mg-toast.on{opacity:1}
.mg-ad{position:absolute;left:0;right:0;top:calc(14px + var(--mg-safe,0px));text-align:center;opacity:0;transition:opacity .3s}
.mg-ad.on{opacity:1}
.mg-adtag{display:inline-block;background:#ff5470;color:#fff;font-weight:900;font-size:11px;letter-spacing:.08em;text-transform:uppercase;padding:3px 8px;border:2px solid #14101c;border-radius:6px}
.mg-adhead{margin:6px 16px 0;font-weight:900;font-size:22px;line-height:1.1;color:#fff36b;text-shadow:3px 3px 0 #14101c,-2px -2px 0 #14101c,2px -2px 0 #14101c,-2px 2px 0 #14101c;animation:mg-wob .6s ease-in-out infinite alternate}
.mg-adsub{margin-top:4px;font-weight:800;font-size:14px;color:#fff;text-shadow:2px 2px 0 #14101c}
@keyframes mg-wob{from{transform:rotate(-2deg) scale(1)}to{transform:rotate(2deg) scale(1.05)}}
.mg-bubble{position:absolute;width:250px;transform:translate(-50%,-100%);background:#fff;color:#14101c;border:3px solid #14101c;border-radius:16px;padding:10px 12px 8px;font-weight:800;font-size:16px;line-height:1.3;box-shadow:0 5px 0 #14101c;display:none;pointer-events:none}
.mg-bubble:after{content:"";position:absolute;left:50%;bottom:-14px;margin-left:-10px;border:10px solid transparent;border-top-color:#14101c;border-bottom:0}
.mg-bubble small{display:block;margin-top:6px;font-size:11px;font-weight:700;color:#8b6bff;text-align:right}
.mg-bubble.on{display:block;animation:mg-pop .18s ease-out}
.mg-name{display:block;font-size:12px;font-weight:900;color:#ff5470;margin-bottom:2px}
@keyframes mg-pop{from{transform:translate(-50%,-100%) scale(.7)}to{transform:translate(-50%,-100%) scale(1)}}
.mg-dim{position:absolute;inset:0;background:rgba(8,6,16,.55);opacity:0;transition:opacity .3s}
.mg-dim.on{opacity:1}
.mg-panel{position:absolute;left:28px;right:28px;top:250px;background:#1a1640;border:3px solid #14101c;outline:2px solid #8b6bff;border-radius:22px;padding:20px 18px 18px;text-align:center;display:none;pointer-events:auto;box-shadow:0 8px 0 #14101c}
.mg-panel.on{display:block;animation:mg-pop2 .22s ease-out}
@keyframes mg-pop2{from{transform:scale(.8);opacity:0}to{transform:scale(1);opacity:1}}
.mg-panel h2{margin:0;font-size:30px;font-weight:900;color:#ffc83a;text-shadow:3px 3px 0 #14101c}
.mg-panel.lose h2{color:#ff5470}
.mg-panel p{margin:8px 0 0;font-weight:700;font-size:15px;line-height:1.35}
.mg-stars{display:flex;justify-content:center;gap:8px;margin:12px 0 4px}
.mg-star{width:42px;height:42px;background:#14101c;clip-path:polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)}
.mg-star i{display:block;width:100%;height:100%;background:#3a2f78;clip-path:polygon(50% 12%,58% 39%,86% 39%,63% 55%,72% 82%,50% 66%,28% 82%,37% 55%,14% 39%,42% 39%)}
.mg-star.on i{background:#ffc83a}
.mg-row{display:flex;gap:10px;justify-content:center;margin-top:16px;flex-wrap:wrap}
.mg-cta{margin-top:14px}
.mg-cta small{display:block;margin-top:8px;font-size:12px;font-weight:600;color:#c9c2f0}
.mg-fps{position:absolute;right:8px;bottom:8px;font:700 11px monospace;background:rgba(0,0,0,.6);padding:3px 6px;border-radius:5px;color:#7cfff2}
`;

export interface PanelButton { label: string; kind?: 'alt' | 'ghost' | 'big'; onClick: () => void }

export class MiniUI {
  readonly root = document.createElement('div');
  private levelEl: HTMLElement;
  private goalLabel: HTMLElement;
  private goalNum: HTMLElement;
  private bar: HTMLElement;
  private toastEl: HTMLElement;
  private adEl: HTMLElement;
  private bubbleEl: HTMLElement;
  private dimEl: HTMLElement;
  private panelEl: HTMLElement;
  private fpsEl: HTMLElement | null = null;
  readonly hintBtn: HTMLButtonElement;
  readonly restartBtn: HTMLButtonElement;
  readonly exitBtn: HTMLButtonElement | null;
  private toastTimer = 0;
  private style: HTMLStyleElement;

  constructor(host: HTMLElement, opts: { exit: boolean; fps: boolean }) {
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    const r = this.root;
    r.className = 'mg-ui';
    r.innerHTML = `
      <div class="mg-top">
        ${opts.exit ? `<button class="mg-btn ghost" data-k="exit">${UI_TEXT.exit}</button>` : ''}
        <div class="mg-level"></div>
        <div class="mg-goal"><div class="mg-goal-row"><span></span><b></b></div><div class="mg-bar"><i></i></div></div>
        <button class="mg-btn alt" data-k="hint">${UI_TEXT.hint}</button>
        <button class="mg-btn" data-k="restart">${UI_TEXT.restart}</button>
      </div>
      <div class="mg-ad"><span class="mg-adtag">${UI_TEXT.adTag}</span><div class="mg-adhead"></div><div class="mg-adsub"></div></div>
      <div class="mg-toast"></div>
      <div class="mg-dim"></div>
      <div class="mg-bubble"></div>
      <div class="mg-panel"></div>`;
    const q = <T extends HTMLElement>(s: string) => r.querySelector(s) as T;
    this.levelEl = q('.mg-level');
    this.goalLabel = q('.mg-goal-row span');
    this.goalNum = q('.mg-goal-row b');
    this.bar = q('.mg-bar i');
    this.toastEl = q('.mg-toast');
    this.adEl = q('.mg-ad');
    this.bubbleEl = q('.mg-bubble');
    this.dimEl = q('.mg-dim');
    this.panelEl = q('.mg-panel');
    this.hintBtn = q('[data-k=hint]');
    this.restartBtn = q('[data-k=restart]');
    this.exitBtn = opts.exit ? q<HTMLButtonElement>('[data-k=exit]') : null;
    if (opts.fps) {
      this.fpsEl = document.createElement('div');
      this.fpsEl.className = 'mg-fps';
      r.appendChild(this.fpsEl);
    }
    host.appendChild(r);
  }

  layout(scale: number, offX: number, offY: number, safeTop: number) {
    this.root.style.transform = `translate(${offX}px,${offY}px) scale(${scale})`;
    this.root.style.setProperty('--mg-safe', `${Math.max(0, safeTop / scale - offY / scale)}px`);
  }

  setLevel(text: string, goalLabel: string) {
    this.levelEl.textContent = text;
    this.goalLabel.textContent = goalLabel;
  }

  setGoal(have: number, need: number) {
    this.goalNum.textContent = `${have}/${need}`;
    this.bar.style.width = `${Math.min(100, (have / need) * 100)}%`;
  }

  setHud(visible: boolean) {
    (this.root.querySelector('.mg-top') as HTMLElement).style.visibility = visible ? 'visible' : 'hidden';
  }

  toast(title: string, body: string, seconds = 2.6) {
    this.toastEl.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = title;
    this.toastEl.append(b, body);
    this.toastEl.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), seconds * 1000);
  }

  hideToast() { this.toastEl.classList.remove('on'); }

  ad(on: boolean, head = '', sub = '') {
    if (on) {
      (this.adEl.querySelector('.mg-adhead') as HTMLElement).textContent = head;
      (this.adEl.querySelector('.mg-adsub') as HTMLElement).textContent = sub;
    }
    this.adEl.classList.toggle('on', on);
  }

  bubble(text: string | null, x = 0, y = 0, name = '') {
    const el = this.bubbleEl;
    if (!text) { el.classList.remove('on'); return; }
    el.innerHTML = '';
    if (name) {
      const n = document.createElement('span');
      n.className = 'mg-name';
      n.textContent = name;
      el.appendChild(n);
    }
    el.append(text);
    const small = document.createElement('small');
    small.textContent = UI_TEXT.tapToContinue;
    el.appendChild(small);
    el.style.left = `${Math.max(140, Math.min(267, x))}px`;
    el.style.top = `${y}px`;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  dim(on: boolean) { this.dimEl.classList.toggle('on', on); }

  panel(opts: { title: string; text: string; lose?: boolean; stars?: number; buttons: PanelButton[]; cta?: PanelButton & { sub: string } } | null) {
    const p = this.panelEl;
    if (!opts) { p.classList.remove('on'); this.dim(false); return; }
    p.className = 'mg-panel' + (opts.lose ? ' lose' : '');
    p.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = opts.title;
    p.appendChild(h);
    if (opts.stars !== undefined) {
      const s = document.createElement('div');
      s.className = 'mg-stars';
      for (let i = 0; i < 3; i++) s.innerHTML += `<div class="mg-star${i < opts.stars ? ' on' : ''}"><i></i></div>`;
      p.appendChild(s);
    }
    const t = document.createElement('p');
    t.textContent = opts.text;
    p.appendChild(t);
    const row = document.createElement('div');
    row.className = 'mg-row';
    for (const b of opts.buttons) row.appendChild(button(b));
    p.appendChild(row);
    if (opts.cta) {
      const c = document.createElement('div');
      c.className = 'mg-cta';
      c.appendChild(button({ ...opts.cta, kind: 'big' }));
      const sm = document.createElement('small');
      sm.textContent = opts.cta.sub;
      c.appendChild(sm);
      p.appendChild(c);
    }
    this.dim(true);
    void p.offsetWidth;
    p.classList.add('on');
  }

  fps(text: string) { if (this.fpsEl) this.fpsEl.textContent = text; }

  destroy() {
    clearTimeout(this.toastTimer);
    this.root.remove();
    this.style.remove();
  }
}

function button(b: PanelButton) {
  const el = document.createElement('button');
  el.className = 'mg-btn' + (b.kind ? ' ' + b.kind : '');
  el.textContent = b.label;
  el.addEventListener('click', e => { e.stopPropagation(); b.onClick(); });
  return el;
}
