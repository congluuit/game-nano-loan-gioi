// Tướng đứng idle toàn thân trên bục: gần kiểu nhân vật Spine của game tham khảo mà không cần Spine.
// Art riêng cho việc này, từ tranh splash cũ (nền #00FF00), xuất bằng export.py:
//   ui/splash/idle/<id>.webp     nhân vật 640x960 có alpha, chân ở y 948 và giữa ngang (cố định cho mọi tướng)
//   ui/splash/idle/<id>_w.webp   trọng số lay (trắng là lay: tóc, dải buộc, vạt áo; mặt, thân, gót, vũ khí thẳng đứng yên)
// Chỉ vẽ nhân vật trên nền trong suốt: phông phía sau là việc của nơi gọi (Bảng Phong Thần dùng một phông chung cho cả ba
// ghế). Một canvas WebGL mỗi tướng, chung giới hạn LIVING_ART_MAX_LIVE với LivingArt. Nhân vật đặt đáy khung, gót ghim:
// thân uốn lắc từ chân lên (biên độ tăng theo chiều cao, như lò xo), thở (nửa trên nhấc lên, ngực nở ngang), đầu gật trễ
// nhịp sau thân, gió nhiễu nhân trọng số vùng.
// Đứng yên (giảm chuyển động, chất lượng thấp, quá MAX_LIVE, không có WebGL): ảnh DOM cùng bố cục.
// API:
//   <LivingSplash hero="tam" intensity={1} phase={0} onLoad={fn} />
//     Khung là div theo CSS nơi gọi; đáy khung là mặt đất. Nhân vật vừa khít chiều cao khung (contain, neo đáy giữa).
//   useHasIdle(id), loadIdleIds(): tướng nào có art idle (ui/splash/idle/idle.json).
//   benchLivingSplash(hero, w, h, frames): ms mỗi khung, như benchLivingArt.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useStillMotion } from './InkSweep';
import { useGame } from '../store';
import { assetUrl } from '../../assets/url';
import { compile, LIVING_ART_MAX_LIVE, livingArtStats, loadImage, noise, texture } from './LivingArt';
import './living-splash.css';

export interface LivingSplashProps {
  hero: string;
  intensity?: number;
  /** Lệch pha chuyển động (giây) để mấy tướng cạnh nhau không nhún cùng nhịp. */
  phase?: number;
  still?: boolean;
  className?: string;
  style?: CSSProperties;
  onLoad?: () => void;
  testId?: string;
}

const FPS = 30;
/** Chân trong ảnh idle: y 948 của 960 (export.py FOOT). */
const FOOT = 948 / 960;

export const idleUrls = (id: string) => ({
  fg: assetUrl(`/ui/splash/idle/${id}.webp`),
  w: assetUrl(`/ui/splash/idle/${id}_w.webp`)
});

let manifest: Promise<Set<string>> | null = null;
let known: Set<string> | null = null;
export function loadIdleIds() {
  manifest ??= fetch(assetUrl('/ui/splash/idle/idle.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((ids: string[]) => (known = new Set(ids)))
    .catch(() => (known = new Set<string>()));
  return manifest;
}

/** true khi tướng có art idle, false khi chưa, undefined khi manifest chưa tải xong. */
export function useHasIdle(id: string) {
  const [has, setHas] = useState<boolean | undefined>(() => known?.has(id));
  useEffect(() => {
    let alive = true;
    void loadIdleIds().then(k => { if (alive) setHas(k.has(id)); });
    return () => { alive = false; };
  }, [id]);
  return has;
}

// WebGL

const VS = `attribute vec2 p;
varying vec2 v;
void main() { v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `precision mediump float;
varying vec2 v;
uniform sampler2D u_fg;
uniform sampler2D u_w;
uniform sampler2D u_noise;
uniform vec4 u_fr;
uniform float u_ia;
uniform float u_foot;
uniform float u_t;
uniform float u_amp;
uniform float u_breath;
uniform float u_sway;
uniform float u_nod;
void main() {
  // Tọa độ ảnh idle, h là chiều cao tính từ gót (0) tới đỉnh ảnh (1).
  vec2 f = (v - u_fr.xy) / (u_fr.zw - u_fr.xy);
  float h = clamp((u_foot - f.y) / u_foot, 0.0, 1.0);
  vec2 q = f;
  q.x -= u_sway * pow(h, 1.6) / u_ia;
  q.x -= u_nod * smoothstep(0.76, 0.92, h) / u_ia;
  q.y += u_breath * smoothstep(0.32, 1.0, h) * u_foot;
  float chest = exp(-pow((h - 0.66) / 0.13, 2.0));
  q.x = 0.5 + (q.x - 0.5) / (1.0 + u_breath * 1.4 * chest);
  float w = texture2D(u_w, q).r;
  vec2 nuv = vec2(q.x * u_ia, q.y) * 1.3;
  vec2 n1 = texture2D(u_noise, nuv + vec2(u_t * 0.03, -u_t * 0.045)).rg - 0.5;
  vec2 n2 = texture2D(u_noise, nuv * 2.4 + vec2(-u_t * 0.055, -u_t * 0.02)).rg - 0.5;
  vec2 d = (n1 + n2 * 0.5) * vec2(1.0, 0.45) * u_amp * w;
  d.x += sin(u_t * 1.4 + q.y * 7.0) * u_amp * 0.35 * w;
  vec2 fq = q + d;
  vec4 fg = texture2D(u_fg, clamp(fq, 0.0, 1.0));
  if (fq.x < 0.0 || fq.x > 1.0 || fq.y < 0.0 || fq.y > 1.0) fg = vec4(0.0);
  gl_FragColor = fg;
}`;

interface Gl {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
  tex: WebGLTexture[];
}

const UNIFORMS = ['u_fg', 'u_w', 'u_noise', 'u_fr', 'u_ia', 'u_foot', 'u_t', 'u_amp', 'u_breath', 'u_sway', 'u_nod'];

interface Imgs { fg: HTMLImageElement; w: HTMLImageElement }

function setup(canvas: HTMLCanvasElement, im: Imgs): Gl | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
  if (!gl) return null;
  try {
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const tex: WebGLTexture[] = [];
    const up = (unit: number, src: TexImageSource | null, fill: number[]) => {
      tex.push(texture(gl, unit, false));
      if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(fill));
    };
    up(0, im.fg, [0, 0, 0, 0]);
    up(1, im.w, [0, 0, 0, 255]);
    tex.push(texture(gl, 2, true));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 128, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, noise());
    const u: Gl['u'] = {};
    for (const n of UNIFORMS) u[n] = gl.getUniformLocation(prog, n);
    ['u_fg', 'u_w', 'u_noise'].forEach((n, i) => gl.uniform1i(u[n]!, i));
    return { gl, prog, u, tex };
  } catch {
    return null;
  }
}

function loadAll(hero: string): Promise<Imgs> {
  const l = idleUrls(hero);
  return Promise.all([loadImage(l.fg), loadImage(l.w)]).then(([fg, w]) => ({ fg, w }));
}

/** Ô nhân vật trong khung (phần của khung): vừa khít chiều cao, neo đáy giữa; khung hẹp hơn thì vừa khít bề ngang. */
function figureRect(av: number, ai: number): [number, number, number, number] {
  if (ai <= av) { const fw = ai / av; return [0.5 - fw / 2, 0, 0.5 + fw / 2, 1]; }
  const fh = av / ai;
  return [0, 1 - fh, 1, 1];
}

/** Đặt uniform hình học cho khung w x h điểm ảnh. */
function layout(g: Gl, im: Imgs, w: number, h: number) {
  const { gl, u } = g;
  gl.viewport(0, 0, w, h);
  const av = w / h, ai = im.fg.naturalWidth / im.fg.naturalHeight;
  const r = figureRect(av, ai);
  gl.uniform4f(u.u_fr!, r[0], r[1], r[2], r[3]);
  gl.uniform1f(u.u_ia!, ai);
  gl.uniform1f(u.u_foot!, FOOT);
}

/** Tham số chuyển động ở giây t. */
function motion(g: Gl, t: number, k: number) {
  const { gl, u } = g;
  const tau = Math.PI * 2;
  const br = 0.5 - 0.5 * Math.cos((t / 3.4) * tau);
  gl.uniform1f(u.u_t!, t);
  gl.uniform1f(u.u_amp!, 0.013 * k);
  gl.uniform1f(u.u_breath!, 0.011 * k * br);
  gl.uniform1f(u.u_sway!, 0.014 * k * Math.sin((t / 6.8) * tau));
  gl.uniform1f(u.u_nod!, 0.006 * k * Math.sin((t / 3.4) * tau - 1.1));
}

/** Đo chi phí (công cụ dev): như benchLivingArt, cận trên vì có đọc lại một điểm ảnh mỗi khung. */
export async function benchLivingSplash(hero: string, w = 390, h = 600, frames = 60): Promise<number> {
  const im = await loadAll(hero);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = setup(c, im);
  if (!g) return -1;
  layout(g, im, w, h);
  const px = new Uint8Array(4);
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    motion(g, i / FPS, 1);
    g.gl.drawArrays(g.gl.TRIANGLE_STRIP, 0, 4);
    g.gl.readPixels(0, 0, 1, 1, g.gl.RGBA, g.gl.UNSIGNED_BYTE, px);
  }
  const ms = (performance.now() - t0) / frames;
  g.gl.getExtension('WEBGL_lose_context')?.loseContext();
  return ms;
}

// Thành phần

export function LivingSplash({ hero, intensity = 1, phase = 0, still, className = '', style, onLoad, testId }: LivingSplashProps) {
  const auto = useStillMotion();
  const high = useGame(s => s.state.settings.quality === 'high');
  const calm = still ?? auto;
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const loadRef = useRef(onLoad);
  loadRef.current = onLoad;

  useEffect(() => {
    setLive(false);
    if (calm || intensity <= 0) return;
    if (livingArtStats.live >= LIVING_ART_MAX_LIVE) { livingArtStats.fallback++; return; }
    let dead = false, shown = false, g: Gl | null = null, im: Imgs | null = null, raf = 0, last = 0, t0 = 0, visible = true;
    let io: IntersectionObserver | null = null, ro: ResizeObserver | null = null;
    livingArtStats.live++;

    const size = () => {
      const c = cv.current, b = box.current;
      if (!c || !b || !g || !im) return;
      const dpr = Math.min(window.devicePixelRatio || 1, high ? 2 : 1.5);
      const w = Math.max(1, Math.round(b.clientWidth * dpr)), h = Math.max(1, Math.round(b.clientHeight * dpr));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      layout(g, im, w, h);
    };

    const frameFn = (now: number) => {
      raf = 0;
      if (dead || !g || !visible || document.hidden) return;
      raf = requestAnimationFrame(frameFn);
      if (now - last < 1000 / FPS - 2) return;
      last = now;
      if (!t0) t0 = now;
      const a = performance.now();
      motion(g, (now - t0) / 1000 + phase, intensity);
      g.gl.clearColor(0, 0, 0, 0);
      g.gl.clear(g.gl.COLOR_BUFFER_BIT);
      g.gl.drawArrays(g.gl.TRIANGLE_STRIP, 0, 4);
      livingArtStats.frames++;
      livingArtStats.cpuMs += performance.now() - a;
      if (!shown) { shown = true; setLive(true); }
    };
    const kick = () => { if (!raf && !dead && visible && !document.hidden) raf = requestAnimationFrame(frameFn); };
    const onVis = () => kick();

    void loadAll(hero).then(images => {
      if (dead || !cv.current) return;
      im = images;
      g = setup(cv.current, images);
      if (!g) { livingArtStats.fallback++; return; }
      cv.current.addEventListener('webglcontextlost', () => { g = null; setLive(false); }, { once: true });
      size();
      ro = new ResizeObserver(() => size());
      if (box.current) ro.observe(box.current);
      io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); kick(); });
      if (box.current) io.observe(box.current);
      document.addEventListener('visibilitychange', onVis);
      kick();
    }, () => undefined);

    return () => {
      dead = true;
      livingArtStats.live--;
      if (raf) cancelAnimationFrame(raf);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      if (g) {
        for (const t of g.tex) g.gl.deleteTexture(t);
        g.gl.deleteProgram(g.prog);
        g.gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      g = null;
    };
  }, [hero, intensity, phase, calm, high]);

  const l = idleUrls(hero);
  return (
    <div ref={box} className={`living-splash ${live ? 'is-live' : ''} ${className}`} style={style} data-testid={testId} data-living={live ? 'gl' : 'still'}>
      <img className="living-splash-fg" src={l.fg} alt="" draggable={false} onLoad={() => loadRef.current?.()} />
      {!calm && <canvas key={`${hero}|${intensity}|${phase}|${high}`} ref={cv} className="living-splash-cv" aria-hidden />}
    </div>
  );
}
