// Bộ máy âm thanh: Web Audio trực tiếp, không thư viện ngoài (so sánh với Howler.js).
// Đồ thị: âm hiệu ứng vào bus sfx (âm lượng), qua bộ nén, vào master, qua bộ chặn đỉnh rồi ra loa.
// Nhạc vào bus music, qua lọc thấp (slow-mo), qua gain né (duck), qua âm lượng nhạc rồi vào master.
// Nhạc gửi một phần sang delay có phản hồi làm vang, vang quay lại bus music.
// Chống dồn: giới hạn số âm cùng lúc (toàn cục và từng âm), gộp âm trùng quá sát, càng đông càng nhỏ, cắt âm ưu tiên thấp.
import { GEN_ORDER, SOUNDS } from './sounds';
import type { SoundId, SoundMeta } from './sounds';
import { MusicPlayer, SONGS } from './music';
import type { TrackId } from './music';
import type { GenResult } from './gen';
import type { SynthBatch } from './synth.worker';
import type { SoundGroup } from './sounds';

export type AnySound = SoundId | (string & {});
export interface PlayOpts {
  /** Nhân thêm vào mức phối của âm. */
  gain?: number;
  /** Nhân thêm vào tốc độ phát (cao độ). */
  rate?: number;
  /** -1 trái, 1 phải. */
  pan?: number;
  /** Phát trễ (giây thật). */
  delay?: number;
  /** Chọn đúng một biến thể (trang thử dùng), không truyền thì luân phiên ngẫu nhiên. */
  variant?: number;
}
export interface AudioSettings { music: boolean; sfx: boolean; musicVol: number; sfxVol: number }
export interface AudioStats {
  played: number; dropped: number; merged: number; stolen: number; missing: number;
  voices: number; peak: number; ready: number; total: number; genMs: number; loadMs: number; bytes: number;
}

interface Voice { id: string; src: AudioBufferSourceNode; g: GainNode; out: AudioNode; pri: number; t0: number; end: number; base: number; follow?: 'sim' | 'speed' }
interface Graph { sfx: GainNode; music: GainNode; lp: BiquadFilterNode; duck: GainNode; vol: GainNode; send: GainNode; out: AudioNode }
interface Custom { meta: SoundMeta; buf: AudioBuffer; at: number; dur: number }

const KEY = 'nxt-audio';
const DEFAULTS: AudioSettings = { music: true, sfx: true, musicVol: 0.6, sfxVol: 0.9 };
const MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
/** Trần số âm cùng lúc. Trận 10 tướng ở x3 có thể bắn 60 sự kiện mỗi giây, tai người cũng không tách được nhiều hơn thế. */
export const MAX_VOICES = MOBILE ? 16 : 28;
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'keydown', 'click'] as const;
const dbGain = (db: number) => Math.pow(10, db / 20);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const clamp01 = (x: number) => (Number.isFinite(x) ? clamp(x, 0, 1) : 1);

/**
 * Nhóm âm chỉ dùng ở màn riêng, không cần lúc mở app: nạp sau lô đầu (lúc rảnh, hoặc khi vào màn theo SCREEN_GROUPS).
 * Âm giao diện, đòn đánh, nhạc cụ, Chiêu Mộ, kho đồ, màn Nhà, Linh Thú, Siêu Việt (đánh trong trận thường) vẫn nạp ngay.
 */
export const DEFER_GROUPS: readonly SoundGroup[] = ['maze', 'guildwar', 'summit', 'boss', 'gate', 'arena', 'expedition', 'tower', 'cinema', 'event'];

/** Màn nào cần nhóm hiếm nào (khóa là Screen của store). */
export const SCREEN_GROUPS: Record<string, readonly SoundGroup[]> = {
  maze: ['maze'], guild_war: ['guildwar'], summit: ['summit', 'cinema'], boss: ['boss'], guild: ['boss', 'guildwar'],
  gate: ['gate'], arena: ['arena'], expedition: ['expedition'], tower: ['tower'], puzzle: ['tower'],
  events: ['event'], pass: ['event'], topup: ['event'], modes: ['boss', 'gate', 'arena', 'tower', 'expedition'], battle: ['boss']
};

/** Tách thứ tự sinh thành lô nạp ngay và hàng chờ nhóm hiếm, giữ nguyên thứ tự trong mỗi phần. */
export function splitOrder(order: readonly SoundId[]): { now: SoundId[]; later: SoundId[] } {
  const now: SoundId[] = [], later: SoundId[] = [];
  for (const id of order) (DEFER_GROUPS.includes(SOUNDS[id].group) ? later : now).push(id);
  return { now, later };
}

/** Chạy lúc trình duyệt rảnh (Safari chưa có requestIdleCallback thì đợi 300 ms). */
function onIdle(fn: () => void) {
  const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(fn, { timeout: 4000 });
  else setTimeout(fn, 300);
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  settings: AudioSettings = loadSettings();
  readonly stats: AudioStats = { played: 0, dropped: 0, merged: 0, stolen: 0, missing: 0, voices: 0, peak: 0, ready: 0, total: GEN_ORDER.length, genMs: 0, loadMs: 0, bytes: 0 };

  private g: Graph | null = null;
  private bank = new Map<SoundId, AudioBuffer[]>();
  private raw = new Map<SoundId, GenResult>();
  private custom = new Map<string, Custom>();
  private voices: Voice[] = [];
  private last = new Map<string, number>();
  private rr = new Map<string, number>();
  private overrides = new Map<string, number>();
  private busy = 0;
  private busyAt = 0;
  private speed = 1;
  private slow = 1;
  private player: MusicPlayer | null = null;
  private want: TrackId | null = null;
  private intensity = 0;
  private listeners = new Set<() => void>();
  private inited = false;
  private resuming = false;
  private unlockOn = false;
  private hiddenSuspended = false;
  private loading: Promise<void> | null = null;
  private decoder: BaseAudioContext | null = null;

  /** Gọi một lần lúc khởi động app: cài mở khóa âm thanh (iOS, Chrome cần một lần chạm) và bắt đầu sinh âm trong worker. */
  init() {
    if (this.inited || typeof window === 'undefined') return this;
    this.inited = true;
    this.addUnlock();
    document.addEventListener('visibilitychange', this.onVisibility);
    void this.preload();
    return this;
  }

  /** Đã mở khóa và đang chạy. */
  get running() { return this.ctx?.state === 'running'; }

  // Phát âm hiệu ứng

  /** Phát một âm. Trả false nếu bị bỏ (tắt âm, chưa mở khóa, chưa sinh xong, quá đông, trùng quá sát). */
  play(id: AnySound, o: PlayOpts = {}): boolean {
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g || !this.settings.sfx) return false;
    if (ctx.state !== 'running' && !this.resuming) return false;
    const custom = this.custom.get(id);
    const meta: SoundMeta | undefined = custom?.meta ?? (SOUNDS as Record<string, SoundMeta>)[id];
    if (!meta) return false;
    let buf: AudioBuffer;
    if (custom) buf = custom.buf;
    else {
      const list = this.bank.get(id as SoundId);
      if (!list || list.length === 0) {
        this.stats.missing++;
        // Âm nhóm hiếm chưa nạp: kéo cả nhóm lên trước để lần sau có.
        if (this.pending.includes(id as SoundId)) this.take(x => SOUNDS[x].group === meta.group);
        return false;
      }
      // Luân phiên biến thể, không lặp lại đúng biến thể vừa phát.
      let k = 0;
      if (o.variant !== undefined) k = Math.min(list.length - 1, Math.max(0, o.variant));
      else if (list.length > 1) {
        k = ((this.rr.get(id) ?? -1) + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
        this.rr.set(id, k);
      }
      buf = list[k]!;
    }
    const now = ctx.currentTime;
    const when = now + Math.max(0, o.delay ?? 0);
    const last = this.last.get(id);
    if (last !== undefined && Math.abs(when - last) < meta.cool) { this.stats.merged++; return false; }
    this.prune(now);

    let same = 0, oldest: Voice | null = null;
    for (const v of this.voices) if (v.id === id) { same++; if (!oldest || v.t0 < oldest.t0) oldest = v; }
    if (same >= meta.max && oldest) this.kill(oldest, now);
    else if (this.voices.length >= MAX_VOICES) {
      let victim: Voice | null = null;
      for (const v of this.voices) {
        if (v.pri > meta.pri) continue;
        if (!victim || v.pri < victim.pri || (v.pri === victim.pri && v.t0 < victim.t0)) victim = v;
      }
      if (!victim) { this.stats.dropped++; return false; }
      this.kill(victim, now);
    }
    this.last.set(id, when);

    // Càng nhiều âm vừa phát thì mỗi âm mới càng nhỏ; âm lớn (tuyệt kỹ, kết liễu, hạ gục) được miễn.
    this.busy = this.busy * Math.exp(-(now - this.busyAt) / 0.3) + 1;
    this.busyAt = now;
    const crowd = meta.pri >= 8 ? 1 : 1 / Math.sqrt(1 + 0.22 * Math.max(0, this.busy - 2));
    const base = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * meta.pv);
    const rate = base * this.rateFor(meta.follow);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const vg = ctx.createGain();
    vg.gain.value = dbGain(meta.db + (this.overrides.get(id) ?? 0)) * (o.gain ?? 1) * crowd;
    src.connect(vg);
    let out: AudioNode = vg;
    if (o.pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(o.pan, -1, 1);
      vg.connect(p);
      out = p;
    }
    out.connect(g.sfx);
    if (custom) src.start(when, custom.at, custom.dur);
    else src.start(when);
    const v: Voice = { id, src, g: vg, out, pri: meta.pri, t0: when, end: when + (custom?.dur ?? buf.duration) / rate, base, follow: meta.follow };
    src.onended = () => {
      this.forget(v);
      vg.disconnect();
      if (out !== vg) out.disconnect();
    };
    this.voices.push(v);
    this.stats.played++;
    this.stats.voices = this.voices.length;
    this.stats.peak = Math.max(this.stats.peak, this.voices.length);
    if (meta.pri >= 9) this.duckMusic(-5, 0.9);
    return true;
  }

  /** Dừng âm đang kêu. 'sim': chỉ âm trận (bỏ qua trận, rời trận). Không truyền: tất cả. */
  stopAll(kind?: 'sim') {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const v of [...this.voices]) if (!kind || v.follow === kind) this.kill(v, ctx.currentTime, false);
  }

  /**
   * Tốc độ trận (x1 x2 x3) và hệ số slow-mo hiện tại, gọi mỗi khung được (không đổi thì không làm gì).
   * Âm theo 'sim' trầm xuống khi slow-mo và nhanh lên rất nhẹ ở x2 x3 (nhân thẳng tốc độ thì nghe như chuột kêu);
   * nhạc bị lọc thấp trong slow-mo cho cảm giác thời gian ngưng đọng.
   */
  setTime(speed: number, slow = 1) {
    if (Math.abs(speed - this.speed) < 1e-3 && Math.abs(slow - this.slow) < 1e-3) return;
    this.speed = speed;
    this.slow = slow;
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    for (const v of this.voices) if (v.follow) v.src.playbackRate.setTargetAtTime(v.base * this.rateFor(v.follow), now, 0.04);
    const cutoff = slow < 0.95 ? 500 * Math.pow(40, slow) : 20000;
    g.lp.frequency.cancelScheduledValues(now);
    g.lp.frequency.setTargetAtTime(cutoff, now, cutoff < g.lp.frequency.value ? 0.05 : 0.3);
  }

  private rateFor(follow?: 'sim' | 'speed') {
    if (!follow) return 1;
    const sp = 1 + 0.06 * (this.speed - 1);
    return follow === 'speed' ? sp : sp * Math.max(0.55, Math.pow(this.slow, 0.3));
  }

  // Nhạc

  /** Chọn bản nhạc nền. restart: phát lại từ đầu dù đang phát đúng bài đó (vào trận mới). */
  music(id: TrackId | null, restart = false) {
    if (restart && this.player && this.player.id === id) { this.player.stop(0.6); this.player = null; }
    this.want = id;
    this.syncMusic();
  }

  /** 0..1. Nhạc trận thêm sáo và hi-hat dồn khi cường độ từ 0,5 trở lên. */
  setMusicIntensity(x: number) {
    this.intensity = x;
    if (this.player) this.player.intensity = x;
  }

  /** Hạ nhạc db (âm) trong sec giây rồi trả lại từ từ. */
  duckMusic(db: number, sec: number) {
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    g.duck.gain.cancelScheduledValues(now);
    g.duck.gain.setTargetAtTime(dbGain(db), now, 0.03);
    g.duck.gain.setTargetAtTime(1, now + sec, 0.3);
  }

  private syncMusic() {
    const target = this.settings.music ? this.want : null;
    if ((this.player?.id ?? null) === target) return;
    if (this.player) { this.player.stop(0.8); this.player = null; }
    const ctx = this.ctx, g = this.g;
    if (!target || !ctx || !g || ctx.state !== 'running') return;
    // Chưa sinh đủ nhạc cụ thì đợi, accept() gọi lại.
    if (!SONGS[target].needs.every(n => this.bank.has(n))) return;
    this.player = new MusicPlayer(ctx, g.music, g.send, id => this.bank.get(id)?.[0], target);
    this.player.intensity = this.intensity;
  }

  // Cài đặt

  setSettings(patch: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(this.settings)); } catch { /* chế độ riêng tư */ }
    this.applyVolumes();
    if (!this.settings.sfx) this.stopAll();
    this.syncMusic();
    for (const fn of this.listeners) fn();
  }
  /**
   * Âm lượng từ Settings trong save (core `settings.music`, `settings.sfx`, 0..1, mặc định 1). 1 ứng với mức phối gốc
   * (musicVol 0,6, sfxVol 0,9 như DEFAULTS), 0 là tắt hẳn. Giá trị y như đang có thì bỏ qua, gọi mỗi lần render cũng được.
   */
  setVolumes(music: number, sfx: number) {
    const m = clamp01(music), s = clamp01(sfx), cur = this.settings;
    const patch: AudioSettings = {
      music: m > 0, musicVol: m > 0 ? m * DEFAULTS.musicVol : cur.musicVol,
      sfx: s > 0, sfxVol: s > 0 ? s * DEFAULTS.sfxVol : cur.sfxVol
    };
    if (patch.music === cur.music && patch.sfx === cur.sfx && Math.abs(patch.musicVol - cur.musicVol) < 1e-6 && Math.abs(patch.sfxVol - cur.sfxVol) < 1e-6) return;
    this.setSettings(patch);
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSettings = () => this.settings;

  private applyVolumes() {
    const ctx = this.ctx, g = this.g;
    if (!ctx || !g) return;
    const now = ctx.currentTime;
    // Thanh trượt 0..1 bình phương cho gần cảm nhận độ to.
    g.sfx.gain.setTargetAtTime(this.settings.sfx ? this.settings.sfxVol ** 2 : 0, now, 0.02);
    g.vol.gain.setTargetAtTime(this.settings.musicVol ** 2, now, 0.05);
  }

  // Âm từ file (gói voice, âm CC0 tải sau)

  /**
   * Nạp một file âm (mp3, m4a, ogg, wav) làm sprite: mỗi mục là một đoạn [at, at + dur] giây trong file.
   * Sau đó play(tên mục) như âm thường. Dùng cho gói voice hoặc âm thu sẵn sau này; bộ âm hiện tại không cần.
   */
  async loadSprite(url: string, entries: Record<string, { at: number; dur: number; meta?: Partial<SoundMeta> }>) {
    const data = await (await fetch(url)).arrayBuffer();
    const ctx = this.ctx ?? (this.decoder ??= new OfflineAudioContext(1, 1, 44100));
    const buf = await ctx.decodeAudioData(data);
    for (const [id, e] of Object.entries(entries)) {
      this.custom.set(id, { buf, at: e.at, dur: e.dur, meta: { label: id, group: 'ui', db: 0, pri: 5, max: 2, cool: 0.03, pv: 0, ...e.meta } });
    }
    this.stats.bytes += buf.length * buf.numberOfChannels * 4;
  }

  // Cho trang thử

  buffers(id: SoundId) { return this.bank.get(id) ?? []; }
  setOverride(id: string, db: number) { if (db === 0) this.overrides.delete(id); else this.overrides.set(id, db); }
  getOverrides() { return Object.fromEntries(this.overrides); }
  get voiceCount() { return this.voices.length; }
  /**
   * Luồng tiếng sau bộ chặn đỉnh, cho bộ quay clip ghi kèm hình. Null khi chưa mở khóa âm thanh. Mỗi lần quay một luồng mới
   * (người quay dừng track khi xong); luồng của lần trước đã dừng hết track thì gỡ khỏi đồ thị ở lần gọi sau.
   */
  captureStream(): MediaStream | null {
    if (!this.ctx || !this.g) return null;
    for (const d of this.captures) {
      if (d.stream.getTracks().every(t => t.readyState === 'ended')) { this.g.out.disconnect(d); this.captures.delete(d); }
    }
    const dest = this.ctx.createMediaStreamDestination();
    this.g.out.connect(dest);
    this.captures.add(dest);
    return dest.stream;
  }
  private captures = new Set<MediaStreamAudioDestinationNode>();

  // Nạp

  /**
   * Nạp bộ âm trong worker, xong lô âm cần ngay (mọi nhóm trừ DEFER_GROUPS) thì resolve. Worker đọc cache IndexedDB trước
   * (cache.ts, bản dev không dùng cache để sửa công thức nghe ngay), âm chưa có mới sinh. Nhóm hiếm nạp sau: lúc rảnh từng
   * nhóm một, hoặc ngay khi vào màn cần (prepareFor) hay khi play gọi tới âm chưa có. Không có worker thì sinh dần trên luồng
   * chính, nhường khung giữa các âm.
   */
  preload(): Promise<void> {
    if (this.loading) return this.loading;
    const t0 = performance.now();
    const { now: core, later } = splitOrder(GEN_ORDER);
    this.pending = later;
    this.loading = new Promise<void>(resolve => {
      const finish = () => { this.stats.loadMs = performance.now() - t0; resolve(); };
      let worker: Worker | null = null;
      try {
        worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        worker = null;
      }
      if (!worker) { this.pending = []; void this.generateHere().then(finish); return; }
      const w = worker;
      this.worker = w;
      let first = true;
      w.onmessage = (e: MessageEvent<GenResult | { done: true; batch: number }>) => {
        if (!('done' in e.data)) { this.accept(e.data); return; }
        this.inFlight = Math.max(0, this.inFlight - 1);
        if (first) { first = false; finish(); }
        this.pumpLater();
      };
      w.onerror = () => {
        w.terminate();
        this.worker = null;
        this.pending = [];
        void this.generateHere().then(() => { if (first) { first = false; finish(); } });
      };
      this.send(core);
    });
    return this.loading;
  }

  private worker: Worker | null = null;
  /** Âm nhóm hiếm chưa gửi cho worker. */
  private pending: SoundId[] = [];
  private inFlight = 0;
  private batchNo = 0;
  private idleOn = false;

  private send(ids: SoundId[]) {
    if (!this.worker || ids.length === 0) return;
    this.inFlight++;
    const msg: SynthBatch = { ids, batch: ++this.batchNo, cache: !import.meta.env?.DEV };
    this.worker.postMessage(msg);
  }

  /** Worker rảnh: gửi nhóm hiếm kế tiếp lúc trình duyệt rảnh, hết thì tắt worker. */
  private pumpLater() {
    if (this.inFlight > 0 || this.idleOn) return;
    if (this.pending.length === 0) { this.worker?.terminate(); this.worker = null; return; }
    this.idleOn = true;
    onIdle(() => {
      this.idleOn = false;
      if (this.inFlight > 0 || this.pending.length === 0) { this.pumpLater(); return; }
      const g = (SOUNDS as Record<string, SoundMeta>)[this.pending[0]!]!.group;
      this.take(id => SOUNDS[id].group === g);
    });
  }

  /** Lấy các âm khớp điều kiện ra khỏi hàng chờ và gửi ngay (đứng sau lô đang chạy nếu có). */
  private take(match: (id: SoundId) => boolean) {
    const ids = this.pending.filter(match);
    if (ids.length === 0) return;
    this.pending = this.pending.filter(id => !match(id));
    this.send(ids);
  }

  /** Vào màn nào thì nạp trước nhóm âm của màn đó (App gọi mỗi lần đổi màn). Nhóm đã có thì không làm gì. */
  prepareFor(screen: string) {
    const groups = SCREEN_GROUPS[screen];
    if (!groups || this.pending.length === 0) return;
    this.take(id => groups.includes(SOUNDS[id].group));
  }

  private async generateHere() {
    const { generate } = await import('./gen');
    for (const id of GEN_ORDER) {
      if (this.bank.has(id) || this.raw.has(id)) continue;
      this.accept(generate(id));
      await new Promise(r => setTimeout(r, 0));
    }
  }

  private accept(r: GenResult) {
    const bufs = r.data.map(a => this.toBuffer(a, r.sr));
    if (bufs.every(b => b)) this.bank.set(r.id, bufs as AudioBuffer[]);
    else this.raw.set(r.id, r);
    this.stats.ready++;
    this.stats.genMs += r.ms;
    for (const a of r.data) this.stats.bytes += a.length * 4;
    this.syncMusic();
  }

  private toBuffer(a: Float32Array, sr: number): AudioBuffer | null {
    try {
      const b = new AudioBuffer({ length: a.length, numberOfChannels: 1, sampleRate: sr });
      b.getChannelData(0).set(a);
      return b;
    } catch {
      if (!this.ctx) return null;
      const b = this.ctx.createBuffer(1, a.length, sr);
      b.getChannelData(0).set(a);
      return b;
    }
  }

  // Mở khóa, vòng đời

  private createContext() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.g = buildGraph(ctx);
    this.applyVolumes();
    for (const r of this.raw.values()) {
      const bufs = r.data.map(a => this.toBuffer(a, r.sr));
      if (bufs.every(b => b)) this.bank.set(r.id, bufs as AudioBuffer[]);
    }
    this.raw.clear();
    ctx.onstatechange = this.onState;
  }

  private onGesture = () => {
    if (!this.ctx) this.createContext();
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state !== 'running') {
      this.resuming = true;
      ctx.resume().then(() => { this.resuming = false; this.onState(); }, () => { this.resuming = false; });
    }
    // iOS cũ chỉ mở khóa khi có một nguồn được start ngay trong sự kiện chạm.
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050);
    s.connect(ctx.destination);
    s.start(0);
  };

  private onState = () => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'running') {
      this.removeUnlock();
      this.syncMusic();
    } else if (ctx.state !== 'closed' && !document.hidden && !this.hiddenSuspended) {
      // iOS báo 'interrupted' khi có cuộc gọi, báo thức: chờ lần chạm tiếp theo để chạy lại.
      this.addUnlock();
    }
  };

  private onVisibility = () => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === 'running') { this.hiddenSuspended = true; void ctx.suspend(); }
    } else if (this.hiddenSuspended) {
      this.hiddenSuspended = false;
      ctx.resume().catch(() => this.addUnlock());
      this.addUnlock();
    }
  };

  private addUnlock() {
    if (this.unlockOn) return;
    this.unlockOn = true;
    for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, this.onGesture, { capture: true, passive: true });
  }

  private removeUnlock() {
    if (!this.unlockOn) return;
    this.unlockOn = false;
    for (const ev of UNLOCK_EVENTS) window.removeEventListener(ev, this.onGesture, { capture: true });
  }

  // Quản lý giọng

  private kill(v: Voice, now: number, stolen = true) {
    v.g.gain.cancelScheduledValues(now);
    v.g.gain.setTargetAtTime(0, now, 0.012);
    try { v.src.stop(now + 0.06); } catch { /* đã dừng */ }
    this.forget(v);
    if (stolen) this.stats.stolen++;
  }

  private forget(v: Voice) {
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
    this.stats.voices = this.voices.length;
  }

  /** Phòng khi onended không bắn (ngữ cảnh bị treo): bỏ giọng đã quá hạn. */
  private prune(now: number) {
    for (let i = this.voices.length - 1; i >= 0; i--) if (this.voices[i]!.end < now - 0.5) this.voices.splice(i, 1);
  }
}

function buildGraph(ctx: AudioContext): Graph {
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.1;
  master.connect(limiter);
  limiter.connect(ctx.destination);

  const sfx = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
  sfx.connect(comp);
  comp.connect(master);

  const music = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 20000; lp.Q.value = 0.9;
  const duck = ctx.createGain();
  const vol = ctx.createGain();
  music.connect(lp); lp.connect(duck); duck.connect(vol); vol.connect(master);

  // Vang cho nhạc bằng delay có phản hồi (rẻ hơn ConvolverNode nhiều).
  const send = ctx.createGain();
  const dl = ctx.createDelay(1);
  dl.delayTime.value = 0.33;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const dlp = ctx.createBiquadFilter();
  dlp.type = 'lowpass'; dlp.frequency.value = 2600;
  send.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(music);
  return { sfx, music, lp, duck, vol, send, out: limiter };
}

function loadSettings(): AudioSettings {
  try {
    const s = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return { ...DEFAULTS, ...(s ? (JSON.parse(s) as Partial<AudioSettings>) : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Bộ máy dùng chung cho cả app. */
export const audio = new AudioEngine();
