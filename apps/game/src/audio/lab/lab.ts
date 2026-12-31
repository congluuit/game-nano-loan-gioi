// Trang thử âm thanh (apps/game/audio.html): nghe từng âm, chỉnh mức phối, xem dạng sóng và phổ,
// nghe nhạc nền, chạy một trận sim thật chỉ có tiếng, "bão đòn" để thử giới hạn giọng; thêm Chiêu Mộ, kiểu trúng
// đòn mới, tiếng bắn đạn và sự kiện trận; thêm Cửa hàng và Phó bản; thêm Tinh Anh, Tháp và Câu đố; thêm Giữ Cổng; thêm Săn Boss; thêm Đấu trường; thêm Mùa 2.
import { Battle, TICK } from '@nxt/sim';
import type { BattleInput, Hit, Rarity, SimEvent, UnitInput } from '@nxt/sim';
import { content, DEFAULT_LINEUP, MAX_STAGE, stageDef } from '@nxt/data';
import { audio, MAX_VOICES } from '../engine';
import { BattleSfx, HIT_FAMILY, playHitType, SHOT_SOUND } from '../battleSfx';
import { gachaSfx } from '../gacha';
import { dungeonSfx, shopSfx } from '../shop';
import { eliteSfx } from '../elite';
import { puzzleSfx, towerSfx } from '../tower';
import { GATE_WAVES, gateSfx } from '../gate';
import { BOSS_VOICE, bossSfx } from '../boss';
import { arenaSfx, rankHitAt } from '../arena';
import { artifactSfx, expeditionSfx, resonanceSfx, TRANSCEND_ROLL_LEN, transcendSfx } from '../expedition';
import { cinemaSfx, FLAWLESS_HIT_AT, REC_START_LEN } from '../cinema';
import { eventSfx as evSfxP16, PASS_BIG_FROM, PASS_CLAIM_CAP, passSfx, topupSfx, VIP_BIG_FROM, VIP_MAX } from '../events';
import { homeSfx, noticeSfx, PIN_STEPS, pinPlan, titleSfx } from '../home';
import { adStuntSfx, battleTrack, ongTaoSfx, phaseVoice, SEASON2_CHAPTER_MUSIC, SKILL_SOUND } from '../season2';
import type { TrackId } from '../music';
import type { HitType, ProjectileKind } from '../../battle/vfx/types';
import { GROUP_LABELS, SOUND_IDS, SOUNDS } from '../sounds';
import type { SoundGroup, SoundId } from '../sounds';
import { installUiSounds } from '../ui';
import { drawSound } from './spectrum';
import { encodeWav } from './wav';

const LAB_KEY = 'nxt-audio-lab';
audio.init();
installUiSounds();

// DOM nhỏ gọn

type Attrs = Record<string, string | number | boolean | ((e: Event) => void)>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (k === 'class') el.className = String(v);
    else if (typeof v === 'boolean') { if (v) el.setAttribute(k, ''); }
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) el.append(c);
  return el;
}
const app = document.getElementById('app')!;

// Trạng thái chung

let speed = 1;
let manualSlow = 1;
const overrides: Record<string, number> = (() => {
  try { return JSON.parse(localStorage.getItem(LAB_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
})();
for (const [id, db] of Object.entries(overrides)) audio.setOverride(id, db);
const saveOverrides = () => { try { localStorage.setItem(LAB_KEY, JSON.stringify(overrides)); } catch { /* bỏ qua */ } };

// Đầu trang, trạng thái

const lock = h('span', { id: 'lock' }, 'Chạm hoặc bấm bất kỳ đâu để bật âm thanh.');
const status = h('div', { id: 'status' }, 'Đang sinh âm...');
const meterBar = h('div');
app.append(
  h('h1', {}, 'Phòng thử âm thanh'),
  h('p', { class: 'note' }, 'Mọi âm và nhạc ở đây được sinh bằng code lúc nạp (không có file âm thanh). Mức phối chỉnh ở đây chỉ lưu trong trình duyệt này; muốn giữ thì bấm "Sao chép mức phối" rồi dán vào sounds.ts.'),
  lock,
  h('div', { class: 'panel' }, status, h('div', { class: 'row', style: 'margin-top:6px' }, h('span', { class: 'note', style: 'margin:0' }, 'Giọng đang kêu'), h('div', { id: 'meter' }, meterBar)))
);

setInterval(() => {
  const s = audio.stats;
  const ctx = audio.ctx;
  lock.textContent = audio.running ? `Âm thanh đang chạy (${ctx?.sampleRate} Hz, độ trễ ${Math.round(((ctx?.baseLatency ?? 0) + ((ctx as AudioContext & { outputLatency?: number })?.outputLatency ?? 0)) * 1000)} ms).` : 'Chạm hoặc bấm bất kỳ đâu để bật âm thanh.';
  status.textContent =
    `Sinh âm: ${s.ready}/${s.total} xong${s.loadMs ? ` sau ${Math.round(s.loadMs)} ms` : ''}, tổng công sinh ${Math.round(s.genMs)} ms (trong worker), PCM trong RAM ${(s.bytes / 1048576).toFixed(2)} MB, file âm tải về 0 byte\n` +
    `Giọng: đang kêu ${audio.voiceCount}, đỉnh ${s.peak}, trần ${MAX_VOICES} | đã phát ${s.played}, gộp vì trùng ${s.merged}, bỏ vì đầy ${s.dropped}, cắt giọng cũ ${s.stolen}, chưa sinh kịp ${s.missing}\n` +
    `Tốc độ x${speed}, slow-mo ${manualSlow}${demo ? ` | Trận: ${demo.battle.time.toFixed(1)} s, ${demo.events} sự kiện${demo.battle.done ? ', đã xong' : ''}` : ''}`;
  meterBar.style.width = `${Math.min(100, (audio.voiceCount / MAX_VOICES) * 100)}%`;
}, 200);

// Cài đặt, tốc độ

function toggleGroup(values: number[], current: () => number, set: (v: number) => void, label: (v: number) => string) {
  const btns = values.map(v => h('button', { class: 'small', onclick: () => { set(v); paint(); } }, label(v)));
  const paint = () => btns.forEach((b, i) => b.classList.toggle('on', values[i] === current()));
  paint();
  return btns;
}

const settingsPanel = h('div', { class: 'panel' }, h('h2', {}, 'Cài đặt và tốc độ'));
const st = audio.settings;
const chkMusic = h('input', { type: 'checkbox', checked: st.music, onchange: () => audio.setSettings({ music: chkMusic.checked }) });
const chkSfx = h('input', { type: 'checkbox', checked: st.sfx, onchange: () => audio.setSettings({ sfx: chkSfx.checked }) });
const volMusic = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: st.musicVol, oninput: () => audio.setSettings({ musicVol: Number(volMusic.value) }) });
const volSfx = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: st.sfxVol, oninput: () => audio.setSettings({ sfxVol: Number(volSfx.value) }) });
const applyTime = () => audio.setTime(speed, manualSlow);
settingsPanel.append(
  h('div', { class: 'row' },
    h('label', {}, chkMusic, 'Nhạc'), h('label', {}, volMusic),
    h('label', {}, chkSfx, 'Âm hiệu ứng'), h('label', {}, volSfx)),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('span', { class: 'note', style: 'margin:0' }, 'Tốc độ trận'),
    ...toggleGroup([1, 2, 3], () => speed, v => { speed = v; applyTime(); }, v => `x${v}`),
    h('span', { class: 'note', style: 'margin:0 0 0 12px' }, 'Slow-mo'),
    ...toggleGroup([1, 0.4, 0.25, 0.12], () => manualSlow, v => { manualSlow = v; applyTime(); }, v => (v === 1 ? 'Tắt' : String(v)))),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Âm trận đi theo tốc độ và slow-mo (trầm xuống khi chậm), nhạc bị lọc thấp khi slow-mo. Âm giao diện và nhạc thắng thua đứng yên.')
);
app.append(settingsPanel);

// Nhạc

let intensity = 0;
const btnIntensity = h('button', { class: 'small', onclick: () => { intensity = intensity ? 0 : 1; audio.setMusicIntensity(intensity); btnIntensity.classList.toggle('on', intensity > 0); } }, 'Cường độ cao (sáo, hi-hat dồn)');
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Nhạc nền'),
  h('div', { class: 'row' },
    h('button', { onclick: () => audio.music('home', true) }, 'Màn Nhà: Thành Thiên Thư'),
    h('button', { onclick: () => audio.music('title', true) }, 'Màn chào: Mây Núi'),
    h('button', { onclick: () => audio.music('maze', true) }, 'Mê Cung: Lối Rẽ'),
    h('button', { onclick: () => audio.music('guildwar', true) }, 'Bang chiến: Trống Thành'),
    h('button', { onclick: () => audio.music('summit', true) }, 'Giải Đỉnh Cao: Đỉnh Mây Tranh Hùng'),
    h('button', { onclick: () => audio.music('lofi', true) }, 'Bài cũ: Trà Đá Lo-fi'),
    h('button', { onclick: () => audio.music('battle', true) }, 'Trận: Loạn Thế'),
    h('button', { onclick: () => audio.music('tatnien', true) }, 'Trận chương 11 tới 15: Tất Niên Lăng Tiêu'),
    h('button', { onclick: () => audio.music(null) }, 'Tắt nhạc'),
    btnIntensity),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Nhạc trận: trống cái, 808, đàn tranh, mõ; sáo và hi-hat dồn vào sau tuyệt kỹ đầu tiên. Màn Nhà và màn chào: Rê ngũ cung, không trống, nền ngân sine, đàn tranh thưa, sáo trúc, chuông gió, gió núi lặp; màn chào chậm hơn, quanh nốt Si, có chiêng xa. Bài lo-fi cũ chỉ còn ở đây.')
));

// Trận thật chỉ có tiếng

interface Demo { battle: Battle; sfx: BattleSfx; events: number; raf: number; stopped: boolean }
let demo: Demo | null = null;
const stageSel = h('select');
for (let i = 1; i <= MAX_STAGE; i++) stageSel.append(h('option', { value: i }, `Ải ${stageDef(i).label}${stageDef(i).boss ? ' (boss)' : ''}`));

function stopDemo() {
  if (!demo) return;
  demo.stopped = true;
  cancelAnimationFrame(demo.raf);
  demo.sfx.dispose();
  demo = null;
}

/**
 * Chạy sim như BattleView (TICK cố định, slow-mo cut-in, slow-mo đòn chót) nhưng không vẽ gì. Không truyền input thì đánh ải đang
 * chọn với đội mặc định; nhạc theo khóa music của chương, chương 11 tới 15 theo đề xuất SEASON2_CHAPTER_MUSIC.
 */
function runDemo(custom?: BattleInput, track?: TrackId) {
  stopDemo();
  const n = Number(stageSel.value);
  const sd = stageDef(n);
  const input: BattleInput = custom ?? { seed: (Date.now() >>> 0) ^ 0x9e37, left: { units: DEFAULT_LINEUP.map(u => ({ ...u, level: Math.max(1, n) })) }, right: sd.team, modifiers: sd.modifiers };
  const battle = new Battle(input, content);
  const sfx = new BattleSfx(content, battle, undefined, { music: track ?? battleTrack(SEASON2_CHAPTER_MUSIC[sd.chapter.id] ?? sd.chapter.music) });
  const d: Demo = { battle, sfx, events: 0, raf: 0, stopped: false };
  demo = d;
  let acc = 0, last = performance.now(), slow = 1, slowUntil = 0, busyUntil = 0, lastFull = -1e9, ended = false;
  const seen = new Set<string>();
  const slowMo = (f: number, ms: number, now: number) => { slow = Math.min(slow, f); slowUntil = Math.max(slowUntil, now + ms); };
  const side = new Map(battle.units.map(u => [u.uid, u.side]));
  const onEvent = (e: SimEvent, now: number) => {
    d.events++;
    sfx.event(e);
    if (e.t === 'attack' && e.ult) {
      const busy = now < busyUntil;
      const first = side.get(e.actor) === 0 && !seen.has(e.actor) && !busy && now - lastFull > 3000;
      if (first) seen.add(e.actor);
      if (busy) return;
      if (first) { busyUntil = now + 1100; lastFull = now; slowMo(0.12, 1000, now); sfx.cutIn('full'); }
      else { busyUntil = now + 500; slowMo(0.4, 350, now); sfx.cutIn('banner'); }
    }
    if (e.t === 'end') slowMo(0.25, 800, now);
  };
  const frame = (now: number) => {
    if (d.stopped) return;
    const real = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (slowUntil && now >= slowUntil) { slow = 1; slowUntil = 0; }
    const dt = real * speed * slow * manualSlow;
    if (!battle.done) {
      acc += dt;
      while (acc >= TICK && !battle.done) { for (const e of battle.step()) onEvent(e, now); acc -= TICK; }
    }
    sfx.update(dt, speed, slow * manualSlow);
    if (battle.done && !ended) {
      ended = true;
      setTimeout(() => { if (!d.stopped) sfx.result(battle.winner === 0); }, 1900 / speed);
    }
    d.raf = requestAnimationFrame(frame);
  };
  d.raf = requestAnimationFrame(frame);
}

/** 200 đòn ngẫu nhiên trong 2 giây qua đúng BattleSfx, để nghe giới hạn giọng và giảm âm lượng khi đông. */
function storm() {
  const battle = new Battle({ seed: 7, left: { units: DEFAULT_LINEUP }, right: stageDef(10).team }, content);
  const sfx = new BattleSfx(content, battle);
  const heroes = Object.values(content.heroes);
  const units = battle.units;
  const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
  let t = 0;
  for (let i = 0; i < 200; i++) {
    t += Math.random() * 20;
    setTimeout(() => {
      const actor = pick(units);
      const hero = pick(heroes);
      const ult = !!hero.ultimate && Math.random() < 0.05;
      const skill = (ult && hero.ultimate) || hero.basic;
      const hits: Hit[] = [];
      const n = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const r = Math.random();
        const target = pick(units).uid;
        if (r < 0.1) hits.push({ target, kind: 'dodge' });
        else hits.push({ target, kind: 'damage', amount: 100, crit: r > 0.82, counter: false, hp: 1, rage: 0, died: r > 0.97, revived: false });
      }
      sfx.event({ t: 'impact', time: 0, actor: actor.uid, skill: skill.id, ult, hits });
    }, t);
  }
  setTimeout(() => sfx.update(0, speed, manualSlow), 0);
}

/** Thử đường nạp file: ghép ba âm đã sinh thành một WAV, nạp lại bằng loadSprite như gói âm thật. */
async function spriteTest() {
  const ids: SoundId[] = ['ui_confirm', 'hit_blunt', 'crit'];
  const parts = ids.map(id => audio.buffers(id)[0]).filter((b): b is AudioBuffer => !!b);
  if (parts.length !== ids.length) { spriteNote.textContent = 'Âm chưa sinh xong, thử lại sau.'; return; }
  const sr = parts[0]!.sampleRate, gap = Math.round(sr * 0.1);
  const total = parts.reduce((n, b) => n + b.length + gap, 0);
  const pcm = new Float32Array(total);
  const entries: Record<string, { at: number; dur: number }> = {};
  let off = 0;
  parts.forEach((b, i) => {
    pcm.set(b.getChannelData(0), off);
    entries[`sprite_${ids[i]}`] = { at: off / sr, dur: b.length / sr };
    off += b.length + gap;
  });
  const url = URL.createObjectURL(encodeWav(pcm, sr));
  await audio.loadSprite(url, entries);
  URL.revokeObjectURL(url);
  Object.keys(entries).forEach((id, i) => setTimeout(() => audio.play(id), i * 450));
  spriteNote.textContent = `Đã nạp sprite ${(pcm.length * 2 / 1024).toFixed(0)} KB WAV, phát ${Object.keys(entries).join(', ')}.`;
}
const spriteNote = h('span', { class: 'note', style: 'margin:0' });

app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Thử trong trận'),
  h('div', { class: 'row' },
    stageSel,
    h('button', { onclick: () => runDemo() }, 'Chạy trận thật (chỉ có tiếng)'),
    h('button', { onclick: () => { if (demo) { demo.battle.runToEnd(); demo.sfx.stop(); } } }, 'Bỏ qua'),
    h('button', { onclick: stopDemo }, 'Dừng'),
    h('button', { onclick: storm }, 'Bão đòn: 200 đòn trong 2 giây')),
  h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'small', onclick: () => void spriteTest() }, 'Thử nạp sprite từ file WAV'), spriteNote),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Trận thật chạy đúng sim và đội hình mặc định, mô phỏng slow-mo của cut-in và đòn chót giống BattleView. Đổi tốc độ x1 x2 x3 ở trên trong lúc trận chạy để nghe khác biệt.')
));

// Chiêu Mộ, kiểu trúng đòn mới, đạn, sự kiện trận

const later = (ms: number, fn: () => void) => setTimeout(fn, ms);
const RARITY_LABEL: Record<Rarity, string> = { R: 'R', SR: 'SR', SSR: 'SSR', UR: 'UR' };

/** Diễn lại đúng thứ tự CardReveal sẽ gọi: bấm quay, thẻ bay lần lượt, lật từng thẻ, SSR gồng rồi nổ, đóng. */
function gachaRun(count: 1 | 10, forceSsr: boolean) {
  const cards: Rarity[] = Array.from({ length: count }, () => {
    const r = Math.random();
    return r < 0.06 ? 'SSR' : r < 0.3 ? 'SR' : 'R';
  });
  if (forceSsr) cards[count - 1] = 'SSR';
  if (count === 10 && !cards.some(c => c !== 'R')) cards[4] = 'SR';
  gachaNote.textContent = `Thẻ: ${cards.map(c => RARITY_LABEL[c]).join(' ')}`;
  gachaSfx.pull(count);
  const t0 = count === 10 ? 700 : 450;
  cards.forEach((_, i) => later(t0 + i * 90, () => gachaSfx.fly(i)));
  let t = t0 + cards.length * 90 + 900;
  for (const c of cards) {
    later(t, () => gachaSfx.flip(c));
    if (c === 'SSR') { later(t - 410, () => gachaSfx.charge()); later(t, () => gachaSfx.ssr()); t += 2600; } else t += c === 'SR' ? 650 : 280;
  }
  later(t + 600, () => gachaSfx.done());
}
const gachaNote = h('span', { class: 'note', style: 'margin:0' });
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Chiêu Mộ (gachaSfx)'),
  h('div', { class: 'row' },
    h('button', { 'data-sfx': 'none', onclick: () => gachaRun(1, false) }, 'Quay 1 lượt'),
    h('button', { 'data-sfx': 'none', onclick: () => gachaRun(10, false) }, 'Quay 10 lượt'),
    h('button', { 'data-sfx': 'none', onclick: () => gachaRun(10, true) }, 'Quay 10 lượt có SSR'),
    gachaNote),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gachaSfx.pull(1) }, 'pull(1)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gachaSfx.pull(10) }, 'pull(10)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => { for (let i = 0; i < 10; i++) later(i * 90, () => gachaSfx.fly(i)); } }, 'fly(0..9)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gachaSfx.flip('R') }, "flip('R')"),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gachaSfx.flip('SR') }, "flip('SR')"),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gachaSfx.charge() }, 'charge()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => { gachaSfx.charge(); later(410, () => { gachaSfx.flip('SSR'); gachaSfx.ssr(); }); } }, "charge(), rồi flip('SSR') cùng ssr()"),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gachaSfx.done() }, 'done()')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Chuỗi quay giả lập thứ tự gọi của CardReveal: thẻ bay cách nhau 90 ms, cao độ đi lên theo ngũ cung; SSR lấy đà 0,41 giây (charge) rồi lật và nổ cùng lúc.')
));

const RARITY_NAMES = ['', 'bậc 1', 'bậc 2', 'bậc 3', 'bậc 4', 'bậc 5'];
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Cửa hàng và Phó bản (shopSfx, dungeonSfx)'),
  h('div', { class: 'row' },
    ...[1, 2, 3, 4, 5].map(r => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.buy(1, r) }, `buy(1, ${r}) ${RARITY_NAMES[r]}`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.buy(5, 1) }, 'buy(5, 1)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.buy(10, 1) }, 'buy(10, 1)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.buy(10, 4) }, 'buy(10, 4)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.deny() }, 'deny()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.refresh() }, 'refresh()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => shopSfx.tab() }, 'tab()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => { for (let i = 0; i < 4; i++) later(i * 160, () => shopSfx.tab()); } }, 'tab() bốn lần liền')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[1, 3, 10, 30].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => dungeonSfx.sweep(n) }, `sweep(${n})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => dungeonSfx.ticket() }, 'ticket()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => dungeonSfx.enter() }, 'enter()')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Bậc hiếm 3, 4 thêm lớp lấp lánh (bậc 4 cao hơn 4 nửa cung), bậc 5 thêm mưa chuông vàng và hạ nhạc nhẹ. Từ 2 lượt đổi sang tiếng đổ cả túi tiền, từ 10 lượt trầm hơn. Càn quét kêu tối đa 10 nhịp cách nhau 70 ms rồi tiếng xong; xem thanh Giọng đang kêu ở đầu trang.')
));

/** Ba sao hiện lần lượt cách nhau 0,35 giây như màn kết quả; got là số sao đạt. */
function starsRun(got: number) {
  for (let n = 1; n <= 3; n++) later((n - 1) * 350, () => eliteSfx.star(n, n <= got));
}
/** Giả lập một vòng câu đố: bấm Thử, rồi 1,2 giây sau màn Câu đố mở lại với kết quả. */
function puzzleRun(solved: boolean) {
  const before = { id: 'lab', attempts: 3, solved: false };
  puzzleSfx.submit(before);
  later(1200, () => puzzleSfx.seen({ id: 'lab', attempts: 4, solved }));
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Tinh Anh (eliteSfx)'),
  h('div', { class: 'row' },
    ...[1, 2, 3].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => eliteSfx.star(n) }, `star(${n})`)),
    ...[1, 2, 3].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => eliteSfx.star(n, false) }, `star(${n}, false)`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[3, 2, 1].map(g => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => starsRun(g) }, `Màn kết quả ${g} sao`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => eliteSfx.chest() }, 'chest()'),
    ...[1, 3, 9].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => eliteSfx.sweep(n) }, `sweep(${n})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => eliteSfx.rule() }, 'rule()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => eliteSfx.enter() }, 'enter()')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Sao đạt cao dần Rê, Fa thăng, La; sao thứ ba đạt thêm chuỗi chuông lấp lánh; sao không đạt là tiếng tắt nhẹ. Càn quét cùng nhịp phó bản thường (70 ms, tối đa 10 nhịp) nhưng là tiếng kiếm. Bảng luật là hai nốt mềm đi xuống, không còi.')
));

app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Tháp và Câu đố (towerSfx, puzzleSfx)'),
  h('div', { class: 'row' },
    ...[1, 2, 3, 5, 9].map(f => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => towerSfx.floor(f, false) }, `floor(${f})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => { for (let f = 1; f <= 9; f++) later((f - 1) * 1300, () => towerSfx.floor(f, false)); } }, 'Leo tầng 1 tới 9'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => towerSfx.floor(10, true) }, 'floor(10, mốc)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => towerSfx.floor(10, true, true) }, 'floor(10, mốc, giảm chuyển động)')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => puzzleRun(true) }, 'Thử rồi giải được'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => puzzleRun(false) }, 'Thử rồi chưa giải')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Lên tầng cao thêm một nửa cung mỗi tầng, về gốc sau tầng mốc. Tầng mốc: gió rơi, rương nện sàn ở 0,5 giây và rung, bật mở ở 0,88 giây như hiệu ứng TowerFx. Câu đố: tiếng nộp khi bấm Thử, kết quả kêu khi màn Câu đố mở lại.')
));

/** Giả lập n quái cùng đánh Cổng trong sec giây (mỗi con một đòn mỗi 0,9 giây, lệch pha): nghe bộ giới hạn tiếng trúng đòn. */
function gateSwarm(n: number, sec = 4, frac = 0.8) {
  for (let u = 0; u < n; u++) for (let t = (u * 0.9) / n; t < sec; t += 0.9) later(t * 1000, () => gateSfx.gateHit(frac));
}
/** Một lượt Giữ Cổng rút gọn: vào trận, mười sóng (sóng 5 và 10 là boss), dọn sóng, rồi Cổng vỡ hoặc kỷ lục mới. */
function gateRun(lose: boolean) {
  gateSfx.enter();
  let t = 1.6;
  for (let w = 1; w <= GATE_WAVES; w++) {
    const boss = w === 5 || w === GATE_WAVES;
    later(t * 1000, () => gateSfx.horn(w, boss));
    t += boss ? (w === GATE_WAVES ? 3.4 : 2.8) : 1.6;
    if (lose && w === 3) {
      gateSwarm(12, 1.5, 0.5); later(t * 1000 + 300, () => gateSfx.crack(2));
      later(t * 1000 + 1600, () => gateSfx.gateBroken());
      return;
    }
    gateSwarm(6, 0.8);
    t += 0.9;
    later(t * 1000, () => gateSfx.waveClear());
    t += 0.5;
  }
  later(t * 1000 + 300, () => gateSfx.record());
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Giữ Cổng (gateSfx)'),
  h('div', { class: 'row' },
    ...[1, 3, 6, 9].map(w => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.horn(w) }, `horn(${w})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.horn(5, true) }, 'horn(5, boss)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.horn(10, true) }, 'horn(10, boss, chiêng)')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.gateHit() }, 'gateHit()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.gateHit(0.2) }, 'gateHit(0,2) sắp vỡ'),
    ...[3, 18].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSwarm(n) }, `${n} quái đánh 4 giây`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.crack(1) }, 'crack(1)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.crack(2) }, 'crack(2)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.gateBroken() }, 'gateBroken()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.waveClear() }, 'waveClear()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.enter() }, 'enter()'),
    ...[0, 1, 2].map(d => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.pick(d) }, `pick(${d})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateSfx.record() }, 'record()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateRun(false) }, 'Lượt rút gọn: thắng, kỷ lục'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => gateRun(true) }, 'Lượt rút gọn: vỡ Cổng ở sóng 3')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Sóng thường là tù và trầm, cao dần nửa cung sau mỗi hai sóng. Sóng boss: trống dồn rồi tù và hai lần; sóng 10 trầm hơn một cung và thêm chiêng lớn. Cổng trúng đòn kêu tối đa một tiếng mỗi 0,16 giây, cao độ luân phiên, càng dồn càng nhỏ; xem thanh Giọng đang kêu ở đầu trang khi bấm 18 quái.')
));

/** Một tuyệt kỹ boss trúng cả đội n lần liền (mỗi lần 5 tướng trúng sát nhau, các lần cách gap giây): nghe bộ giới hạn. */
function bossSlams(n: number, gap: number) {
  for (let k = 0; k < n; k++) for (let u = 0; u < 5; u++) later((k * gap + u * 0.04) * 1000, () => bossSfx.slam());
}
/** Đếm 10 giây cuối ở tốc độ trận speed (một giây trận là 1 / speed giây thật), rồi hết giờ hoặc boss gục ở giây kill. */
function bossCountdown(speed: number, end: 'timeUp' | 'kill' | null, killAt = 0) {
  for (let s = 10; s >= 1; s--) {
    if (end === 'kill' && s < killAt) break;
    later(((10 - s) / speed) * 1000, () => bossSfx.countdown(s));
  }
  if (end === 'timeUp') later((10 / speed) * 1000, () => bossSfx.timeUp());
  if (end === 'kill') later(((10 - killAt) / speed + 0.15) * 1000, () => bossSfx.kill());
}
/** Một lượt Săn Boss rút gọn: vào trận, boss xuất hiện, đòn lớn, mốc 10, 20, 30%, sang pha, nổi điên, rồi gục hoặc hết giờ. */
function bossRun(id: string, kill: boolean) {
  bossSfx.enter();
  later(1600, () => bossSfx.appear(id));
  later(4300, () => bossSlams(1, 0));
  later(5200, () => bossSfx.milestone(0));
  later(6200, () => bossSfx.milestone(1));
  later(7000, () => bossSfx.phase(2, false));
  later(9000, () => bossSfx.milestone(2));
  later(9800, () => bossSlams(2, 1.2));
  later(12500, () => bossSfx.phase(3, true));
  later(16000, () => bossCountdown(2, kill ? 'kill' : 'timeUp', 6));
  later(kill ? 23000 : 24500, () => bossSfx.record());
}
const bossIds = Object.keys(BOSS_VOICE);
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Săn Boss (bossSfx)'),
  h('div', { class: 'row' },
    ...bossIds.map(id => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.appear(id) }, `appear(${id})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.appear('boss_la') }, 'appear(boss lạ)')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.enter() }, 'enter()'),
    ...[2, 3].map(p => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.phase(p, false) }, `phase(${p})`)),
    ...bossIds.slice(0, 3).map(id => h('button', {
      class: 'small', 'data-sfx': 'none', onclick: () => { bossSfx.appear(id); later(3200, () => bossSfx.phase(3, true)); }
    }, `nổi điên (${id})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.slam() }, 'slam()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSlams(1, 0) }, 'Tuyệt kỹ trúng 5 tướng'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSlams(6, 0.35) }, '6 tuyệt kỹ liền (0,35 giây)')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[0, 1, 2, 3, 4, 5].map(i => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.milestone(i) }, `milestone(${i})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2, 3, 4, 5].forEach(i => later(i * 900, () => bossSfx.milestone(i))) }, 'Qua cả 6 mốc')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[10, 6, 3, 1].map(s => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.countdown(s) }, `countdown(${s})`)),
    ...[1, 3].map(sp => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossCountdown(sp, 'timeUp') }, `Đếm 10 giây x${sp}, hết giờ`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossCountdown(1, 'kill', 4) }, 'Đếm rồi gục ở giây 4'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.timeUp() }, 'timeUp()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.kill() }, 'kill()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossSfx.record() }, 'record()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossRun('ho_canh_duong_cuong', true) }, 'Lượt rút gọn: Hổ gục, kỷ lục'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => bossRun('yeu_quai_giat_lag', false) }, 'Lượt rút gọn: Giật Lag, hết giờ')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Mỗi boss có tiếng riêng vào đúng lúc nện trống xuất hiện: hổ gầm, yêu quái gầm giật lag, Chằn Tinh gầm khàn có tiếng phì, Đại Bàng Tinh đập cánh và kêu, Xe Kéo Ngược bánh gỗ lăn lùi, Chốt Rút rút chốt kéo ghế, Thằng Đếm Người mõ đếm. Pha cuối nổi điên chen lại tiếng riêng (trầm hơn) sau khi chạy appear của boss đó. Đòn lớn kêu tối đa một tiếng mỗi 0,6 giây dù trúng cả 5 tướng. Mõ đếm: 10 đến 7 một tiếng, 6 đến 4 hai, 3 đến 1 ba tiếng dồn, cao dần; boss gục hay hết giờ thì dừng gõ.')
));

/** Một trận Đấu trường rút gọn: khiêu chiến, màn VS, (trận bỏ qua), điểm, lên hạng nếu có. */
function arenaRun(delta: number, rank: number | null) {
  arenaSfx.enter();
  later(700, () => arenaSfx.versus());
  later(3000, () => arenaSfx.points(delta));
  if (rank != null) later(4400, () => arenaSfx.rankUp(rank));
}
const RANK_NAMES = ['Đồng', 'Bạc', 'Vàng', 'Bạch Kim', 'Kim Cương', 'Thiên Thư'];
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Đấu trường (arenaSfx)'),
  h('div', { class: 'row' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaSfx.enter() }, 'enter()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaSfx.versus() }, 'versus()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaSfx.refresh() }, 'refresh()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2].forEach(k => later(k * 350, () => arenaSfx.refresh())) }, 'Làm mới 3 lần liền'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaSfx.season() }, 'season()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[30, 40, 55, -10, -15, -20, 0].map(d => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaSfx.points(d) }, `points(${d})`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...RANK_NAMES.map((n, i) => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaSfx.rankUp(i) }, `rankUp(${i}) ${n}`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [1, 2, 3, 4, 5].forEach((i, k) => later(k * 3200, () => arenaSfx.rankUp(i))) }, 'Lên lần lượt Bạc tới Thiên Thư')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaRun(40, null) }, 'Trận rút gọn: thắng +40'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaRun(55, 1) }, 'Trận rút gọn: thắng +55, lên Bạc'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => arenaRun(-15, null) }, 'Trận rút gọn: thua -15')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, `Màn VS: dấu VS đóng xuống ở giây 0,85. Điểm cộng đi lên, cao thêm từ 35 và 50 điểm, từ 50 có chiêng nhỏ; điểm trừ đi xuống, càng trừ nhiều càng trầm, 0 điểm nhỏ nhất. Lên hạng cao dần theo hạng; từ Vàng có trống dồn trước (tiếng nện ở giây ${rankHitAt(2).toLocaleString('vi-VN')}), từ Kim Cương thêm chiêng lớn, Thiên Thư thêm chuông.`)
));

/** Chiêu Siêu Việt chen giữa tiếng đòn: n đòn chém thường, chiêu Siêu Việt ở giữa, để nghe nó có lấn tiếng đòn không. */
function castAmongHits(n: number) {
  for (let k = 0; k < n; k++) later(k * 180, () => audio.play('hit_slash'));
  later(Math.floor(n / 2) * 180 + 60, () => transcendSfx.cast());
}
/** Nâng Bảo Vật lần lượt cấp 2 tới 10, chờ lâu hơn sau mốc 5 cho đuôi chiêng tắt. */
function upgradeRun() {
  let t = 0;
  for (let lv = 2; lv <= 10; lv++) {
    later(t, () => artifactSfx.upgrade(lv));
    t += lv === 5 ? 1400 : 450;
  }
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Đi Công Tác, Cộng Hưởng, Bảo Vật, Siêu Việt'),
  h('div', { class: 'row' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => expeditionSfx.pick() }, 'pick()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2].forEach(k => later(k * 220, () => expeditionSfx.pick())) }, 'Chọn 3 tướng liền'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => expeditionSfx.send() }, 'send()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => expeditionSfx.refresh() }, 'refresh()'),
    ...[1, 2, 3, 5].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => expeditionSfx.claim(n) }, `claim(${n})`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => resonanceSfx.place() }, 'resonance.place()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => resonanceSfx.remove() }, 'resonance.remove()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => artifactSfx.unlock() }, 'artifact.unlock()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => upgradeRun() }, 'Nâng lần lượt 2 tới 10')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[2, 4, 5, 9, 10].map(lv => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => artifactSfx.upgrade(lv) }, `upgrade(${lv})`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[1, 2, 3, 4, 5].map(lv => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => transcendSfx.up(lv) }, `transcend.up(${lv})`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => transcendSfx.cast() }, 'cast()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => castAmongHits(7) }, 'cast() giữa 7 đòn chém')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, `Nhận về: 1 lượt túi quà, từ 2 lượt thêm dòng xu và đàn rải (cao dần), từ 3 lượt thêm trống, chiêng nhỏ. Bảo Vật cao dần theo cấp, cấp 5 thêm chiêng nhỏ, cấp 10 thêm trống đôi, chiêng lớn, kèn bầu. Siêu Việt bậc 1 (mở chiêu thứ 4) có trống dồn, tiếng nện ở giây ${TRANSCEND_ROLL_LEN.toLocaleString('vi-VN')}, hạ nhạc 10 dB; bậc 2 tới 5 cao dần, bậc 5 thêm chiêng lớn. Chiêu Siêu Việt trong trận ngắn, dải cao, nhỏ hơn tiếng đòn.`)
));

/** Một lượt Rạp rút gọn: vào Rạp, (quay) vài đòn và tuyệt kỹ, cuối trận caption (và "Tuyệt đối điện ảnh"), thoát hoặc quay xong rồi chia sẻ. */
function cinemaRun(record: boolean, flawless: boolean) {
  const t0 = record ? REC_START_LEN * 1000 : 0;
  if (record) cinemaSfx.recStart(); else cinemaSfx.enter();
  const t = t0 + (record ? 200 : 1600);
  for (let k = 0; k < 6; k++) later(t + k * 220, () => audio.play(k === 4 ? 'ult_impact' : 'hit_slash'));
  const endAt = t + 1900;
  if (flawless) later(endAt, () => cinemaSfx.flawless());
  later(endAt + (flawless ? 1050 : 250), () => cinemaSfx.caption());
  const after = endAt + (flawless ? 3000 : 1500);
  if (record) { later(after, () => cinemaSfx.recDone()); later(after + 1800, () => cinemaSfx.shared()); }
  else later(after, () => cinemaSfx.exit());
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Rạp chiếu, xuất clip'),
  h('div', { class: 'row' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.enter() }, 'enter()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.exit() }, 'exit()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.recStart() }, 'recStart()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.recDone() }, 'recDone()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.caption() }, 'caption()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.flawless() }, 'flawless()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaSfx.shared() }, 'shared()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => { cinemaSfx.flawless(); later(1050, () => cinemaSfx.caption()); } }, 'flawless() rồi caption() như Theater'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2].forEach(k => later(k * 900, () => (k % 2 ? cinemaSfx.exit() : cinemaSfx.enter()))) }, 'Bật tắt Rạp liền tay'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaRun(false, false) }, 'Lượt rút gọn: xem Rạp'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => cinemaRun(true, true) }, 'Lượt rút gọn: quay, tuyệt đối, chia sẻ')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, `Vào Rạp: rèm nhung kéo, máy chiếu quay lên. Bắt đầu quay: máy quay lách cách, dài ${REC_START_LEN.toLocaleString('vi-VN')} giây (máy ghi bắt đầu sau chừng này thì tiếng không lọt vào clip). "Tuyệt đối điện ảnh": nét cọ và đàn tranh rải mở đầu, dấu son và chiêng nhỏ chạm ở giây ${FLAWLESS_HIT_AT.toLocaleString('vi-VN')} (khớp hình); caption Theater hiện sau đó chừng 1,05 giây thì nhỏ lại.`)
));

/** Một lượt Pass Mùa rút gọn: nhận từng ô một, nhận hết nhiều ô, lên cấp. */
function passRun() {
  [0, 1, 2].forEach(k => later(k * 260, () => passSfx.claim(1)));
  later(1000, () => passSfx.claim(6));
  later(2100, () => passSfx.level());
}
/** Mua gói rồi lên VIP lần lượt 1 tới 10. */
function vipRun() {
  topupSfx.buy();
  for (let lv = 1; lv <= VIP_MAX; lv++) later(1700 + (lv - 1) * 1900, () => topupSfx.vipUp(lv));
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Sự kiện, Pass Mùa, nạp'),
  h('div', { class: 'row' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => evSfxP16.claim() }, 'event.claim()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => evSfxP16.buy() }, 'event.buy()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2, 3].forEach(k => later(k * 200, () => evSfxP16.buy())) }, 'Đổi 4 món liền'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2, 3, 4, 5, 6].forEach(k => later(k * 180, () => evSfxP16.claim())) }, 'Nhận 7 ô đăng nhập liền'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => passSfx.level() }, 'pass.level()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => topupSfx.buy() }, 'topup.buy()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => topupSfx.daily() }, 'topup.daily()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[1, 2, 3, PASS_BIG_FROM, 6, PASS_CLAIM_CAP, 30].map(n => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => passSfx.claim(n) }, `pass.claim(${n})`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...Array.from({ length: VIP_MAX }, (_, i) => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => topupSfx.vipUp(i + 1) }, `vipUp(${i + 1})`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => passRun() }, 'Lượt rút gọn: nhận ô, nhận hết, lên cấp pass'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => vipRun() }, 'Mua gói rồi VIP 1 tới 10')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, `Nhận ô pass: 1 ô phách và đàn tranh, từ 2 ô thêm dòng xu và đàn rải cao dần, từ ${PASS_BIG_FROM} ô thêm mõ và chuông nhỏ, trên ${PASS_CLAIM_CAP} ô giữ như ${PASS_CLAIM_CAP}. Lên VIP cao dần một quãng tám tới cấp 6 rồi giữ, từ cấp ${VIP_BIG_FROM} thêm trống mềm, chiêng nhỏ, khánh, cấp ${VIP_MAX} chiêng trầm hơn. Mua gói: mõ, chiêng nhỏ ấm, không trống kèn.`)
));

const PIN_DEMO = ['campaign', 'summon', 'heroes', 'shop', 'dungeon', 'tower', 'arena', 'gate'];
/** Lượt rút gọn màn chào: nhạc Mây Núi, chạm để bắt đầu, mở Bảng thông báo, lật ba tab, đóng, Vào game rồi sang nhạc màn Nhà. */
function titleRun() {
  audio.music('title', true);
  later(1200, () => titleSfx.tap());
  later(2600, () => noticeSfx.open());
  [0, 1, 2].forEach(k => later(3600 + k * 700, () => noticeSfx.tab()));
  later(6000, () => noticeSfx.close());
  later(7000, () => { titleSfx.start(); later(700, () => audio.music('home')); });
}
/** Lượt rút gọn mở khóa: popup hiện, bấm Đi tới, bản đồ cuộn, sương tan, chạm ghim vừa mở. */
function unlockRun() {
  homeSfx.unlockPopup();
  later(1800, () => homeSfx.unlock());
  later(4200, () => homeSfx.pin('tower'));
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Màn Nhà, màn chào, Bảng thông báo'),
  h('div', { class: 'row' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => homeSfx.pin() }, 'home.pin()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => homeSfx.locked() }, 'home.locked()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => homeSfx.unlockPopup() }, 'home.unlockPopup()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => homeSfx.unlock() }, 'home.unlock()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => titleSfx.tap() }, 'title.tap()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => titleSfx.start() }, 'title.start()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => noticeSfx.open() }, 'notice.open()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => noticeSfx.tab() }, 'notice.tab()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => noticeSfx.close() }, 'notice.close()')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...PIN_DEMO.map(id => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => homeSfx.pin(id) }, `pin('${id}')`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => PIN_DEMO.forEach((id, k) => later(k * 260, () => homeSfx.pin(id))) }, 'Chạm 8 ghim liền'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2, 3, 4].forEach(k => later(k * 120, () => homeSfx.locked())) }, 'Chạm dồn công trình khóa')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => titleRun() }, 'Lượt màn chào: chạm, thông báo, Vào game'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => unlockRun() }, 'Lượt mở khóa: popup, sương tan, chạm ghim')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, `Ghim: dấu triện gỗ và một nốt đàn tranh, mỗi công trình một nốt cố định trong ngũ cung Rê (${PIN_STEPS.join(', ')} nửa cung; pin('tower') là ${pinPlan('tower')[0]!.rate.toFixed(3)}). Sương tan: gió dài, chuông gió rải, đàn tranh Rê La Rê, hạ nhạc 3 dB. Vào game: gió vén mây, chiêng nhỏ, đàn rải, hạ nhạc 4 dB. Bảng thông báo: cuộn lụa trải, giấy dó lật, cuộn lại.`)
));

// Mùa 2 (chiêu riêng 5 tướng, 6 quái, pha boss, nhạc chương 11 tới 15, lễ Ông Táo, Gỡ Quảng Cáo)

const S2_HEROES = ['hang_nga', 'than_cong_bao', 'thai_bach_kim_tinh', 'ong_tao', 'dai_hiep_doi_no'];
const S2_MONSTERS = ['thien_binh_tang_ca', 'thien_tuong_cham_cong', 'thong_bao_cap_nhat', 'nien_thu', 'ong_gia_tuyet_nhai', 'ban_cap_nhat_2'];
/** Mọi chiêu có tiếng riêng của một tướng hay quái (kể cả chiêu đổi theo pha), kèm tên chiêu. */
function s2Skills(heroId: string): { id: string; name: string }[] {
  const d = content.heroes[heroId];
  if (!d) return [];
  const list = [d.basic, d.ultimate, d.transcend, ...(d.phases ?? []).flatMap(p => [p.basic, p.ultimate])];
  return list.filter((s): s is NonNullable<typeof s> => !!s && !!SKILL_SOUND[s.id]).map(s => ({ id: s.id, name: s.name }));
}
/** Nghe một chiêu như BattleSfx phát: tiếng lúc ra đòn, rồi tiếng lúc chạm sau 0,45 giây. */
function s2Skill(id: string) {
  const v = SKILL_SOUND[id];
  if (!v) return;
  if (v.cast) audio.play(v.cast, { gain: v.castGain, rate: v.castRate, pan: -0.3 });
  if (v.hit) later(v.cast ? 450 : 0, () => audio.play(v.hit!, { gain: v.hitGain, pan: 0.35 }));
}
function s2Phase(defId: string, phase: number) {
  const v = phaseVoice(defId, phase);
  if (!v) { audio.play('boss_phase'); return; }
  audio.duckMusic(-8, 1.6);
  audio.play(v.id, { rate: v.rate });
  if (v.base) audio.play('boss_phase', { gain: 0.45 });
}
const heroName = (id: string) => content.heroes[id]?.name ?? id;
const skillRow = (ids: string[]) => h('div', { class: 'row', style: 'margin-top:8px' },
  ...ids.flatMap(hid => s2Skills(hid).map(s => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => s2Skill(s.id) }, `${heroName(hid)}: ${s.name}`))));
/** Lượt lễ Ông Táo rút gọn: mở thẻ lễ, nhận 4 xu đăng nhập, đủ hai trang báo cáo, tiễn Táo. */
function ongTaoRun() {
  ongTaoSfx.open();
  [0, 1, 2, 3].forEach(k => later(2200 + k * 160, () => ongTaoSfx.coin()));
  later(3400, () => ongTaoSfx.page());
  later(4400, () => ongTaoSfx.page());
  later(5600, () => ongTaoSfx.send());
}
/** Lượt stunt rút gọn: hộp thoại nhảy ra, bấm Để sau, thắng ba trận gỡ ba biển, cả máy chủ gỡ xong. */
function adRun() {
  adStuntSfx.popup();
  later(1300, () => adStuntSfx.later());
  [0, 1, 2].forEach(k => later(2400 + k * 1100, () => adStuntSfx.tear()));
  later(6000, () => adStuntSfx.clear());
}
/** Trận thật chương 15 (boss Bản Cập Nhật 2), đội 5 tướng mới cấp 160, nhạc Tất Niên Lăng Tiêu. */
function s2Battle() {
  const left: UnitInput[] = [
    { heroId: 'ong_tao', level: 160, cell: 0, star: 9, transcend: 5 },
    { heroId: 'dai_hiep_doi_no', level: 160, cell: 1, star: 9 },
    { heroId: 'than_cong_bao', level: 160, cell: 4, star: 9, transcend: 5 },
    { heroId: 'thai_bach_kim_tinh', level: 160, cell: 6, star: 9 },
    { heroId: 'hang_nga', level: 160, cell: 8, star: 9, transcend: 5 }
  ];
  const st = stageDef(MAX_STAGE);
  runDemo({ seed: (Date.now() >>> 0) ^ 0x51, left: { units: left }, right: st.team, modifiers: st.modifiers }, 'tatnien');
}
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Mùa 2: Thiên Đình Tất Niên'),
  h('div', { class: 'row' },
    h('button', { onclick: () => audio.music('tatnien', true) }, 'Nhạc chương 11 tới 15: Tất Niên Lăng Tiêu'),
    h('button', { onclick: () => s2Battle() }, 'Trận thật chương 15: 5 tướng mới đánh Bản Cập Nhật 2'),
    h('button', { onclick: stopDemo }, 'Dừng trận')),
  h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'note', style: 'margin:0' }, 'Chiêu 5 tướng mới')),
  skillRow(S2_HEROES),
  h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'note', style: 'margin:0' }, 'Chiêu 6 quái')),
  skillRow(S2_MONSTERS),
  h('div', { class: 'row', style: 'margin-top:8px' },
    ...[0, 1, 2, 3].map(p => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => s2Phase('ban_cap_nhat_2', p) }, `Bản Cập Nhật 2 pha ${p}`)),
    ...[1, 2].map(p => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => s2Phase('nien_thu', p) }, `Niên Thú pha ${p}`)),
    ...[1, 2].map(p => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => s2Phase('ong_gia_tuyet_nhai', p) }, `Ông Già Tuyết pha ${p}`)),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2, 3].forEach(p => later(p * 3000, () => s2Phase('ban_cap_nhat_2', p))) }, 'Bốn pha Bản Cập Nhật 2 liền')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => ongTaoSfx.open() }, 'ongTao.open()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => ongTaoSfx.coin() }, 'ongTao.coin()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2, 3, 4].forEach(k => later(k * 140, () => ongTaoSfx.coin())) }, 'Nhận 5 xu liền'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => ongTaoSfx.page() }, 'ongTao.page()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => ongTaoSfx.send() }, 'ongTao.send()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => ongTaoRun() }, 'Lượt lễ Ông Táo')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => adStuntSfx.popup() }, 'ad.popup()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => adStuntSfx.later() }, 'ad.later()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => adStuntSfx.tear() }, 'ad.tear()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => [0, 1, 2].forEach(k => later(k * 200, () => adStuntSfx.tear())) }, 'Gỡ 3 biển dồn'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => adStuntSfx.clear() }, 'ad.clear()'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => adRun() }, 'Lượt Gỡ Quảng Cáo')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Nút chiêu phát đúng như BattleSfx: tiếng lúc ra đòn rồi tiếng lúc chạm (chồng lên họ âm chung trong trận). Tiếng pha thay boss_phase; Niên Thú, Ông Già Tuyết giữ boss_phase nhỏ bên dưới. Nhạc Tất Niên: Rê trưởng ngũ cung 132 BPM, trống lân, chập chõa, phách, kèn bầu ở đoạn B; bấm "Cường độ cao" ở khung Nhạc nền để nghe lớp hi-hat, chập dồn. Chọn ải 301 tới 450 ở khung Thử trong trận cũng phát nhạc này (theo đề xuất khóa music của chương).')
));

/** Một BattleSfx thật trên trận mẫu để thử đường gọi sự kiện (tắt nhạc trận nó tự bật). */
let evSfx: { sfx: BattleSfx; uids: string[] } | null = null;
function eventSfx() {
  if (!evSfx) {
    const battle = new Battle({ seed: 3, left: { units: DEFAULT_LINEUP }, right: stageDef(5).team }, content);
    evSfx = { sfx: new BattleSfx(content, battle), uids: battle.units.map(u => u.uid) };
    audio.music(null);
  }
  return evSfx;
}
let hitUlt = false;
const btnUlt = h('button', { class: 'small', 'data-sfx': 'none', onclick: () => { hitUlt = !hitUlt; btnUlt.classList.toggle('on', hitUlt); } }, 'Là tuyệt kỹ');
const pickPan = () => Math.random() * 1.1 - 0.55;
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Kiểu trúng đòn (HitType sang họ âm)'),
  h('div', { class: 'row' },
    ...(Object.keys(HIT_FAMILY) as HitType[]).map(t => h('button', { 'data-sfx': 'none', onclick: () => playHitType(t, { ult: hitUlt, pan: pickPan() }) }, `${t} (${HIT_FAMILY[t]})`)),
    btnUlt),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Mỗi nút phát đúng như BattleSfx khi chiêu có kiểu trúng đó: âm trúng của họ, bật "Là tuyệt kỹ" thì thêm ult_impact và lớp tuyệt kỹ của họ.')
));

/** Kiểu trúng đi kèm từng loại đạn trong trang thử, để nghe cả cặp bắn và trúng. */
const DEMO_HIT: Record<ProjectileKind, HitType> = {
  orb: 'magic', fireball: 'fire', arrow: 'pierce', dart: 'pierce', talisman: 'magic', feather: 'cut', note: 'magic', petal: 'magic',
  rock: 'blunt', bottle: 'blunt', coin: 'blunt', bolt: 'shock', wave: 'wind', blade: 'cut', water: 'water', leaf: 'cut', skull: 'dark', star: 'holy'
};
let withHit = true;
const btnWithHit = h('button', { class: 'small on', 'data-sfx': 'none', onclick: () => { withHit = !withHit; btnWithHit.classList.toggle('on', withHit); } }, 'Kèm tiếng trúng');
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Tiếng bắn đạn (ProjectileKind)'),
  h('div', { class: 'row' },
    ...(Object.keys(SHOT_SOUND) as ProjectileKind[]).map(k => h('button', {
      'data-sfx': 'none',
      onclick: () => {
        const ev = eventSfx();
        ev.sfx.shot(k, ev.uids[0]);
        if (withHit) later(380, () => playHitType(DEMO_HIT[k], { pan: 0.4 }));
      }
    }, `${k} (${SHOT_SOUND[k].id})`)),
    btnWithHit),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Gọi BattleSfx.shot(kind, uid) như BattleView sẽ gọi. Kiểu trúng đi kèm chỉ để nghe thử, trận thật lấy từ dữ liệu VFX của chiêu.')
));

type StatusEv = Extract<SimEvent, { t: 'status' }>;
const STATUS_LIST: StatusEv['status'][] = ['taunt', 'charm', 'slow', 'mark', 'burn', 'poison', 'stealth', 'immune', 'ccImmune', 'reflect', 'reduce', 'lifesteal', 'empower'];
function simEv(e: SimEvent) { eventSfx().sfx.event(e); }
const firstUid = () => eventSfx().uids[0]!;
const lastUid = () => eventSfx().uids[eventSfx().uids.length - 1]!;
const dotHit = (died: boolean, dot: 'burn' | 'poison' = 'burn'): Hit => ({ target: lastUid(), kind: 'damage', amount: 30, crit: false, counter: false, hp: 1, rage: 0, died, revived: false, dot });
app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Sự kiện trận (status, spawn, phase, wave)'),
  h('div', { class: 'row' },
    ...STATUS_LIST.map(s => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'status', time: 0, unit: lastUid(), status: s, until: 5 }) }, `status ${s}`))),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: 'dot_burn', ult: false, hits: [dotHit(false)] }) }, 'Cháy rỉ máu'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: 'dot_poison', ult: false, hits: [dotHit(false, 'poison')] }) }, 'Độc rỉ máu'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: '?', ult: false, hits: [{ target: lastUid(), kind: 'dispel', removed: ['burn'] }] }) }, 'Xóa trạng thái'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: '?', ult: false, hits: [{ target: lastUid(), kind: 'drain', value: 20, rage: 10 }] }) }, 'Mất nộ'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: '?', ult: false, hits: [{ target: firstUid(), kind: 'shield', amount: 100, shield: 100 }] }) }, 'Được khiên'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: '?', ult: false, hits: [{ target: firstUid(), kind: 'revive', hp: 100 }] }) }, 'Hồi sinh'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'impact', time: 0, actor: firstUid(), skill: '?', ult: false, hits: [{ target: lastUid(), kind: 'immune' }] }) }, 'Miễn sát thương')),
  h('div', { class: 'row', style: 'margin-top:8px' },
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'spawn', time: 0, unit: { uid: firstUid(), spawn: 'summon' } as Extract<SimEvent, { t: 'spawn' }>['unit'], x: 200, y: 600 }) }, 'Triệu hồi (spawn)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'despawn', time: 0, unit: firstUid(), reason: 'expire' }) }, 'Biến mất (despawn)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'swap', time: 0, actor: firstUid(), a: firstUid(), b: lastUid(), aTo: { x: 0, y: 0 }, bTo: { x: 0, y: 0 }, duration: 0.3 }) }, 'Đổi chỗ (swap)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'phase', time: 0, unit: lastUid(), phase: 2 }) }, 'Boss sang pha (phase)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'wave', time: 0, index: 2, total: 5 }) }, 'Sóng quái (wave)'),
    h('button', { class: 'small', 'data-sfx': 'none', onclick: () => simEv({ t: 'pulse', time: 0, source: 'gate', hits: [{ target: lastUid(), kind: 'damage', amount: 50, crit: false, counter: false, hp: 1, rage: 0, died: false, revived: false }] }) }, 'Luật trận (pulse)')),
  h('p', { class: 'note', style: 'margin:8px 0 0' }, 'Các nút gửi sự kiện sim giả vào một BattleSfx thật, nên nghe đúng như trong trận (gộp, trái phải, ưu tiên).')
));

// Danh sách âm

const canvas = h('canvas', { width: 900, height: 220 });
const caption = h('div', { class: 'note', style: 'margin:6px 0 0' }, 'Bấm một âm để xem dạng sóng (trên) và phổ theo thời gian (dưới, trục tần số log 40 Hz tới 16 kHz).');
app.append(h('div', { class: 'panel' }, h('h2', {}, 'Dạng sóng và phổ'), canvas, caption));

function show(id: SoundId, v: number) {
  const b = audio.buffers(id)[v];
  if (!b) return;
  drawSound(canvas, b.getChannelData(0), b.sampleRate);
  caption.textContent = `${SOUNDS[id].label} (${id}${audio.buffers(id).length > 1 ? `, biến thể ${v + 1}` : ''}): ${b.duration.toFixed(2)} giây, ${(b.length * 4 / 1024).toFixed(0)} KB PCM.`;
}

const exportBox = h('textarea', { readonly: true, placeholder: 'Mức phối đã chỉnh sẽ hiện ở đây.' });
const groups = new Map<SoundGroup, SoundId[]>();
for (const id of SOUND_IDS) {
  const g = SOUNDS[id].group;
  groups.set(g, [...(groups.get(g) ?? []), id]);
}
for (const [g, ids] of groups) {
  const grid = h('div', { class: 'grid' });
  for (const id of ids) {
    const meta = SOUNDS[id];
    const dbLabel = h('span', { class: 'db' });
    const paintDb = () => {
      const o = overrides[id] ?? 0;
      dbLabel.textContent = `${meta.db + o} dB`;
      dbLabel.style.color = o ? 'var(--gold)' : '';
    };
    const slider = h('input', {
      type: 'range', min: -18, max: 12, step: 1, value: overrides[id] ?? 0,
      oninput: () => {
        const v = Number(slider.value);
        if (v) overrides[id] = v; else delete overrides[id];
        audio.setOverride(id, v);
        saveOverrides();
        paintDb();
      }
    });
    paintDb();
    const play = (v?: number) => {
      if (!audio.running) return;
      const ok = audio.play(id, v === undefined ? {} : { variant: v });
      if (ok) show(id, v ?? 0);
    };
    const vbtns = h('span', { class: 'row', style: 'gap:4px' });
    const fillVariants = () => {
      const n = audio.buffers(id).length;
      vbtns.replaceChildren(...(n > 1 ? Array.from({ length: n }, (_, k) => h('button', { class: 'small', 'data-sfx': 'none', onclick: () => play(k) }, `Bản ${k + 1}`)) : []));
    };
    setTimeout(fillVariants, 1500);
    vbtns.addEventListener('mouseenter', fillVariants);
    grid.append(h('div', { class: 'snd' },
      h('div', { class: 'row', style: 'justify-content:space-between' },
        h('div', {}, h('div', { class: 'name' }, meta.label), h('div', { class: 'id' }, `${id}  ưu tiên ${meta.pri}`)),
        h('button', { 'data-sfx': 'none', onclick: () => play() }, 'Phát')),
      h('div', { class: 'row' }, slider, dbLabel, vbtns)));
  }
  app.append(h('div', { class: 'panel' }, h('h2', {}, GROUP_LABELS[g]), grid));
}

app.append(h('div', { class: 'panel' },
  h('h2', {}, 'Xuất mức phối'),
  h('div', { class: 'row' },
    h('button', {
      onclick: () => {
        const out: Record<string, number> = {};
        for (const [id, o] of Object.entries(overrides)) out[id] = SOUNDS[id as SoundId].db + o;
        exportBox.value = JSON.stringify(out, null, 2);
        void navigator.clipboard?.writeText(exportBox.value).catch(() => undefined);
      }
    }, 'Sao chép mức phối đã chỉnh'),
    h('button', { onclick: () => { for (const id of Object.keys(overrides)) { delete overrides[id]; audio.setOverride(id, 0); } saveOverrides(); location.reload(); } }, 'Về mặc định')),
  h('p', { class: 'note', style: 'margin:8px 0' }, 'Kết quả là mức db mới cho từng âm, sửa trường db tương ứng trong apps/game/src/audio/sounds.ts.'),
  exportBox
));

if (import.meta.env.DEV) (window as unknown as { __lab?: unknown }).__lab = { audio, drawSound };
