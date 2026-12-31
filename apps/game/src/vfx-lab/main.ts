// VFX Lab (trang dev, http://localhost:5190/vfx.html): chọn tướng, chọn chiêu, chỉnh tham số, phát lặp, có HUD FPS và
// draw call. Dựng đúng BattleView của trận (sim đứng yên, Lab giả sự kiện attack và impact) nên thứ chỉnh ở đây là thứ
// chạy trong trận. Dữ liệu chỉnh xong bấm "Chép JSON" rồi dán vào battle/vfx/skills.json.
// Soát từng khung: bấm Dừng rồi Bước (hoặc window.__lab.step(n)); cách này chạy được cả khi tab chạy nền và rAF ngừng.
// Đầu bảng có hai chế độ Tướng và Linh Thú (?mode=pet&pet=<id>). Tướng chọn theo nhóm bậc UR, SSR, SR, R rồi Quái;
// Linh Thú giao cho vfx-lab/pet-lab.ts (động tác ở pet-anims-panel.ts, chiêu trong trận ở pet-skill-panel.ts).
import gsap from 'gsap';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Application, Ticker } from 'pixi.js';
import { comboList, content, heroOrder, monsterOrder, skinData, skinDef, skinsOfHero, skinTextOf } from '@nxt/data';
import { Battle } from '@nxt/sim';
import type { BattleInput, TranscendSkillDef } from '@nxt/sim';
import { getApp, loadBattleBg } from '../battle/host';
import { hasArt } from '../battle/puppet/rigs';
import { splashHas } from '../battle/UltStrip';
import { BattleView } from '../battle/BattleView';
import { comboVfxKey } from '../battle/ComboCutin';
import { startPerf } from '../battle/perf';
import { animFor, projectileFor, setSkillVfx, skillVfx, skinSkillKey, skinVfxKey } from '../battle/vfx/library';
import { PROJECTILE_KINDS } from '../battle/vfx/Projectiles';
import { DEFAULT_DRAGON, Dragon } from '../battle/vfx/Dragon';
import type { DragonOpts } from '../battle/vfx/Dragon';
import { atlasSource } from '../battle/vfx/atlas';
import { FxStage } from '../battle/vfx/FxStage';
import type { FxEvent, HitType, ProjectileKind, ProjectileSpec, SkillVfx, TrailStyle } from '../battle/vfx/types';
import { audio, playHitType, playShot } from '../audio';
import { mountPetLab } from './pet-lab';

type Move = 'ult' | 'basic' | 'tc' | 'combo' | HitType | 'dash' | 'knockback' | `fx:${string}` | `shot:${string}` | 'showcase'
  // Tuyệt kỹ pha sau của boss (phases[n - 1].ultimate) và VFX chuyển pha (pha 0 là pha mở màn).
  | `pult:${number}` | `phase:${number}`;
type Layout = 'cluster' | 'column';

const params = new URLSearchParams(location.search);
// VFX v2: ?v2=0 tắt để so trước sau.
FxStage.v2On = params.get('v2') !== '0';
const state = {
  /** Chế độ Lab: tướng hay Linh Thú. */
  mode: (params.get('mode') === 'pet' ? 'pet' : 'hero') as 'hero' | 'pet',
  hero: params.get('hero') ?? 'lu_bo',
  target: params.get('target') ?? 'tao_thao',
  targets: Number(params.get('targets') ?? 3),
  allies: Number(params.get('allies') ?? 2),
  layout: (params.get('layout') ?? 'cluster') as Layout,
  move: (params.get('move') ?? 'ult') as Move,
  crit: false,
  cutin: params.get('cutin') === '1',
  /** Cặp Hợp Kích đang thử (id trong combos.json); người kia đứng làm đồng minh đầu. */
  combo: params.get('combo') ?? '',
  loop: params.get('loop') !== '0',
  slow: Number(params.get('slow') ?? 1),
  dragon: params.get('dragon') === '1',
  atlas: false,
  /** Trận thật 5v5 toàn tướng đánh xa (đo ngân sách draw call, hạt). */
  battle: params.get('battle') === 'ranged',
  /** Trận thật có tướng UR (Siêu Việt) phe ta, để xem vòng hồi chiêu và chiêu thứ 4 do sim tung. */
  urBattle: params.get('battle') === 'tc',
  /** Bậc Siêu Việt của tướng ra chiêu (0 là chưa; từ 1 có chiêu thứ 4, chỉ SSR). */
  tc: Number(params.get('tc') ?? 0),
  /** Nền chương (bg/ch01.webp...) để soát nét mực tông Giấy Mực trên nền thật; trống là nền vẽ bằng code. */
  bg: params.get('bg') ?? '',
  /** Bắn thử: số viên, độ tỏa, cỡ. */
  shot: { count: 1, spread: 24, size: 1 },
  /** Trang phục của tướng ra chiêu (id trong skins.json); trống là hình gốc. Skin không thuộc tướng thì bỏ qua. */
  skin: params.get('skin') ?? ''
};

/** Skin đang chọn nếu thuộc tướng ra chiêu, không thì null (hình gốc). */
function heroSkin(): string | null {
  return state.skin && skinDef(state.skin)?.heroId === state.hero ? state.skin : null;
}

/** Tướng đánh xa theo sim (isMelee của sim không xuất ra ngoài nên hỏi thẳng một trận một người). */
const RANGED = Object.values(content.heroes).filter(h => {
  try { return !new Battle({ seed: 1, left: { units: [{ heroId: h.id, level: 1, cell: 4 }] }, right: { units: [{ heroId: h.id, level: 1, cell: 4 }] } }, content).units[0]!.melee; }
  catch { return false; }
}).map(h => h.id);

const HIT_LABEL: Record<HitType, string> = {
  cut: 'chém', pierce: 'đâm', blunt: 'đập', magic: 'phép', fire: 'cháy', ice: 'băng', shock: 'sét', poison: 'độc',
  water: 'nước', wind: 'gió', holy: 'thánh', dark: 'tối'
};
const KIND_LABEL: Record<ProjectileKind, string> = {
  orb: 'quả cầu', fireball: 'cầu lửa', arrow: 'mũi tên', dart: 'phi tiêu', talisman: 'lá bùa', feather: 'lông vũ', note: 'nốt nhạc',
  petal: 'cánh hoa', rock: 'đá', bottle: 'bình rượu', coin: 'đồng xu', bolt: 'tia sét', wave: 'sóng âm', blade: 'kiếm khí',
  water: 'giọt nước', leaf: 'lá', skull: 'đầu lâu', star: 'sao'
};
/** Sự kiện mẫu cho từng fx mới (nút thử trong Lab). */
const FX_SAMPLES: Array<[string, FxEvent]> = [
  ['Sét trời', { t: 0, fx: 'lightning', at: 'target', count: 2, width: 12 }],
  ['Sét phóng', { t: 0, fx: 'lightning', at: 'weapon', width: 10 }],
  ['Sét chuỗi', { t: 0, fx: 'chain', width: 9, interval: 0.08 }],
  ['Cột sáng', { t: 0, fx: 'pillar', at: 'targetFeet', width: 90, height: 380, dur: 0.8 }],
  ['Quầng', { t: 0, fx: 'aura', at: 'caster', radius: 70, dur: 1.6 }],
  ['Khiên vòm', { t: 0, fx: 'dome', at: 'caster', radius: 110, dur: 1.4 }],
  ['Đạn timeline', { t: 0, fx: 'projectile', projectile: { kind: 'fireball', size: 1.4 }, dur: 0.45 }],
  ['Mưa tên', { t: 0, fx: 'rain', at: 'targetsFeet', count: 14, radius: 140, dur: 0.6 }],
  ['Mưa lửa', { t: 0, fx: 'rain', at: 'targetsFeet', frame: 'fire', count: 8, radius: 140, dur: 0.7 }],
  ['Bóng mờ', { t: 0, fx: 'afterimage', count: 6, interval: 0.05, alpha: 0.55, dur: 0.35 }],
  ['Kiếm khí', { t: 0, fx: 'slashwave', at: 'casterCenter', length: 480, velocity: 1100 }],
  ['Chữ hài', { t: 0, fx: 'text', at: 'target', dy: -60, text: 'BÙM', size: 52, color: '#ffd23f' }]
];

const HEROES = Object.values(content.heroes);
const stageEl = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

// Âm thanh trong Lab: mở khóa ở lần bấm đầu tiên (trình duyệt chặn âm khi chưa có cử chỉ người dùng).
audio.init();

const app: Application = await getApp();
stageEl.prepend(app.canvas);
app.resizeTo = stageEl;
app.resize();

let view: BattleView | null = null;
let petLab: { destroy(): void } | null = null;
let dragon: Dragon | null = null;
const dragonOpts: DragonOpts = { ...DEFAULT_DRAGON, bounds: { ...DEFAULT_DRAGON.bounds } };
let casterUid = '';
let targetUids: string[] = [];
let loopAcc = 0;
let paused = false;
const atlasLayer = new Container();

// Dựng sân thử

function build() {
  view?.destroy();
  view = null;
  dragon = null;
  petLab?.destroy();
  petLab = null;
  if (state.mode === 'pet') {
    panel.replaceChildren();
    petLab = mountPetLab({ app, panel, modeRow, initialPet: params.get('pet'), pause: on => pause(on), step: n => step(n), isPaused: () => paused });
    return;
  }
  if (state.battle) { buildBattle(); return; }
  if (state.urBattle) { buildUrBattle(); return; }
  // UR có Chiêu Thiên Mệnh từ 1 sao, không cần bậc Siêu Việt; SSR cần bậc từ 1.
  const ur = (state.tc > 0 || isUr(state.hero)) && isSsr(state.hero);
  const left: BattleInput['left']['units'] = [{ heroId: state.hero, level: 30, cell: 4, ...(ur ? { star: 10, transcend: state.tc } : {}), ...(heroSkin() ? { skin: state.skin } : {}) }];
  // Hợp Kích: người kia của cặp đứng ô 3 thay đồng minh đầu (luôn có ít nhất một đồng minh).
  const partner = comboPartner();
  const allyHeroes = [partner ?? 'luu_bi', 'gia_cat_luong'];
  for (let i = 0; i < Math.max(state.allies, partner ? 1 : 0); i++) left.push({ heroId: allyHeroes[i % 2]!, level: 30, cell: i === 0 ? 3 : 5 });
  const right = Array.from({ length: state.targets }, (_, i) => ({ heroId: state.target, level: 30, cell: i }));
  const input: BattleInput = { seed: 7, left: { units: left }, right: { units: right } };
  view = new BattleView(app, input, content, { bg: state.bg || undefined });
  view.setSpeed(1);
  view.labSlow(state.slow);
  view.labCutin = state.cutin;
  const units = view.labUnits();
  // Sim xếp tướng theo ô, không theo thứ tự đưa vào: tìm tướng ra chiêu bằng ô 4 phe ta.
  const ci = view.battle.units.findIndex(u => u.side === 0 && u.cell === 4);
  const caster = units[ci]!;
  casterUid = caster.uid;
  const melee = view.battle.units[ci]!.melee;
  const foes = units.filter(u => u.side === 1);
  targetUids = foes.map(u => u.uid);
  const cluster: Array<[number, number]> = [[0, 0], [70, -80], [80, 85], [150, 0], [140, -150]];
  if (melee) {
    const cx = 230, cy = 760;
    view.labPlace(caster.uid, cx, cy, 1);
    units.filter(u => u.side === 0 && u.uid !== caster.uid).forEach((u, i) => view!.labPlace(u.uid, cx - 110 - i * 30, cy + (i === 0 ? -90 : 90), 1));
    foes.forEach((u, i) => {
      const [dx, dy]: [number, number] = state.layout === 'column' ? [i * 92, 0] : cluster[i % cluster.length]!;
      view!.labPlace(u.uid, cx + 92 + dx, cy + dy, -1);
    });
  } else {
    // Tướng đánh xa: đứng góc dưới trái, địch ở góc trên phải (cách chừng 600 px theo đường chéo sân dọc) để thấy đạn bay và
    // chiêu diễn trọn quãng đường, gần cự ly thật trong trận. Đồng minh đứng sau lưng, xa phía địch.
    const cx = 130, cy = 1010;
    view.labPlace(caster.uid, cx, cy, 1);
    units.filter(u => u.side === 0 && u.uid !== caster.uid).forEach((u, i) => view!.labPlace(u.uid, cx + (i === 0 ? 140 : 40), cy + (i === 0 ? 80 : 150), 1));
    const fx = 500, fy = 470;
    if (state.layout === 'column') {
      // Cột: xếp trên đường thẳng từ người ra chiêu xuyên qua mục tiêu đầu, người cuối ở mép xa.
      const d = Math.hypot(fx - cx, fy - cy), ux = (fx - cx) / d, uy = (fy - cy) / d;
      const back = (foes.length - 1) * 92;
      foes.forEach((u, i) => view!.labPlace(u.uid, fx - ux * (back - i * 92), fy - uy * (back - i * 92), -1));
    } else {
      foes.forEach((u, i) => { const [dx, dy] = cluster[i % cluster.length]!; view!.labPlace(u.uid, fx + dx, fy + dy, -1); });
    }
  }
  // Sim chưa mở chiêu Siêu Việt (dữ liệu hoặc phần sim chưa xong) thì Lab tự đặt chiêu để có vòng hồi chiêu và tra theo id.
  if (ur && !view.battle.units[ci]!.skills.transcend) view.labTc(caster.uid, tcDef(state.hero));
  // Rồng nằm trong world (cùng hệ tọa độ 720x1280), trên mọi lớp hiệu ứng.
  if (state.dragon) addDragon();
  loopAcc = 1e9;   // phát ngay
  renderPanel();
}

/** Trận thật 5v5 toàn tướng đánh xa, chạy sim, hết trận thì dựng trận mới (đo ngân sách). */
function buildBattle() {
  const pick = (k: number) => Array.from({ length: 5 }, (_, i) => ({ heroId: RANGED[(k + i * 3) % RANGED.length]!, level: 30, cell: [6, 7, 8, 3, 5][i]! }));
  const round = (battleRound = (battleRound + 1) % RANGED.length);
  const input: BattleInput = { seed: 11 + round, left: { units: pick(round) }, right: { units: pick(round + 7) } };
  const v = new BattleView(app, input, content, { onEnd: () => { if (view === v) build(); } });
  view = v;
  v.setSpeed(1);
  void v.run();
  renderPanel();
}
let battleRound = 0;

/**
 * Trận thật có UR: phe ta là tướng đang chọn cộng 4 SSR cùng phe (đủ thì lấy phe khác), mọi SSR Siêu Việt bậc state.tc (tối
 * thiểu 1), sao 10; phe địch 5 tướng SR cấp cao hơn chút để trận kéo dài, thấy chiêu thứ 4 tung nhiều lần. Hết trận dựng lại.
 */
function buildUrBattle() {
  const lv = Math.max(1, state.tc);
  const fac = content.heroes[state.hero]!.faction;
  const ssr = HEROES.filter(h => h.rarity === 'SSR' && h.id !== state.hero);
  const mates = [...ssr.filter(h => h.faction === fac), ...ssr.filter(h => h.faction !== fac)].slice(0, 4).map(h => h.id);
  const ids = isSsr(state.hero) ? [state.hero, ...mates] : mates.concat(ssr[4]!.id);
  const cells = [4, 3, 5, 7, 1];
  const left = ids.map((heroId, i) => ({ heroId, level: 40, cell: cells[i]!, star: 10, transcend: lv }));
  const foes = HEROES.filter(h => h.rarity === 'SR').slice(0, 5);
  const right = foes.map((h, i) => ({ heroId: h.id, level: 46, cell: cells[i]! }));
  const v = new BattleView(app, { seed: 21 + battleRound++, left: { units: left }, right: { units: right } }, content, { bg: state.bg || undefined, onEnd: () => { if (view === v) build(); } });
  view = v;
  v.setSpeed(1);
  void v.run();
  renderPanel();
}

/** Người kia của cặp Hợp Kích đang chọn, nếu tướng ra chiêu nằm trong cặp. */
function comboPartner(): string | null {
  const c = comboList.find(x => x.id === state.combo);
  if (!c || !c.heroes.includes(state.hero)) return null;
  return c.heroes[0] === state.hero ? c.heroes[1] : c.heroes[0];
}

/** Có chiêu thứ 4: SSR (Siêu Việt) hoặc UR (Thiên Mệnh). */
function isSsr(id: string) { const r = content.heroes[id]?.rarity; return r === 'SSR' || r === 'UR'; }
function isUr(id: string) { return content.heroes[id]?.rarity === 'UR'; }

/**
 * Chiêu Siêu Việt của tướng: dữ liệu (HeroDef.transcend), chưa có thì chiêu tạm dựng từ tuyệt kỹ (id _tc, tên tuyệt kỹ, dòng
 * phụ "Siêu Việt") để Lab vẫn soát được động tác và timeline trong lúc chờ dữ liệu.
 */
function tcDef(id: string): TranscendSkillDef | null {
  const h = content.heroes[id];
  if (!h || (h.rarity !== 'SSR' && h.rarity !== 'UR')) return null;
  if (h.transcend) return h.transcend;
  const u = h.ultimate;
  if (!u) return null;
  return { ...u, id: u.id.replace(/_ult$/, '_tc'), sub: 'Siêu Việt (chưa có dữ liệu)' };
}

function addDragon() {
  dragon?.destroy();
  dragon = new Dragon(dragonOpts);
  view!.fx.glow.addChild(dragon.view);
}

/** Màu chiêu đại diện của tướng: tuyệt kỹ, tướng R (không có tuyệt kỹ) thì đòn thường. */
function ultColor(id: string): string {
  const h = content.heroes[id]!;
  return (h.ultimate ?? h.basic).color;
}

/**
 * Khóa dữ liệu VFX đang sửa trong bảng (Vệt, Trúng đòn, JSON): khi chọn trang phục và chiêu có khóa <id>@<skinId> (vfx/skills/skins)
 * thì sửa khóa skin đó, không thì khóa chiêu gốc. Phát chiêu vẫn theo id gốc (BattleView tự tra khóa skin như trận thật).
 */
function vfxKey(): string | null {
  const sid = skillId(), sk = heroSkin();
  return sid && sk ? skinVfxKey(sid, sk) ?? sid : sid;
}

function skillId(): string | null {
  const h = content.heroes[state.hero]!;
  if (state.move === 'ult') return h.ultimate?.id ?? h.basic.id;
  if (state.move === 'basic') return h.basic.id;
  if (state.move === 'tc') return tcDef(state.hero)?.id ?? null;
  if (state.move === 'combo') return comboPartner() ? comboVfxKey(state.combo) : null;
  if (state.move.startsWith('pult:')) return h.phases?.[Number(state.move.slice(5)) - 1]?.ultimate?.id ?? null;
  return null;
}

/**
 * Giả sự kiện phase của sim cho tướng ra chiêu (pha n, 0 là pha mở màn) qua đúng đường xử lý của trận: băng pha, câu
 * pha, VFX chuyển pha riêng (khóa phase_<heroId>_<n>). Luật pha thật chỉ chạy trong trận (modifiers.html?boss=ban_cap_nhat_2).
 */
function labPhase(n: number) {
  if (!view) return;
  const h = content.heroes[state.hero]!;
  const ph = n === 0 ? h.startPhase : h.phases?.[n - 1];
  if (!ph) return;
  view.labInject(b => b.emit({ t: 'phase', time: b.time, unit: casterUid, phase: n, name: ph.name, line: ph.line }));
}

function play() {
  if (!view || state.battle || state.urBattle) return;
  if (state.move === 'showcase') { showcase(); return; }
  if (state.move.startsWith('shot:')) { shoot(state.move.slice(5) as ProjectileKind); return; }
  if (state.move.startsWith('fx:')) { fxSample(state.move.slice(3)); return; }
  if (state.move === 'combo') {
    const partner = comboPartner();
    const pu = partner && view.labUnits().find(u => u.uid !== casterUid && view!.battle.units.find(s => s.uid === u.uid)?.def.id === partner);
    if (pu) view.labCombo(casterUid, pu.uid, state.combo, targetUids, { crit: state.crit });
    return;
  }
  if (state.move.startsWith('phase:')) { labPhase(Number(state.move.slice(6))); return; }
  const sid = skillId();
  if (sid) { view.labCast(casterUid, sid, targetUids, { crit: state.crit, tc: state.move === 'tc', ...(state.move.startsWith('pult:') ? { ult: true } : {}) }); return; }
  const units = view.labUnits();
  const caster = units.find(u => u.uid === casterUid)!.view;
  const foes = units.filter(u => targetUids.includes(u.uid)).map(u => u.view);
  const color = parseInt(ultColor(state.hero).slice(1), 16);
  if (state.move === 'dash') {
    view.fx.dash(caster.root.x - 220, caster.root.y, caster.root.x, caster.root.y, color, caster.height);
    caster.play('run');
    audio.play('dash');
    return;
  }
  if (state.move === 'knockback') {
    const t = foes[0];
    if (t) { t.flash(0.8); view.fx.knockback(t.root.x - 70, t.root.y, t.root.x, t.root.y); t.hurt(caster.root.x, caster.root.y, 2); }
    audio.play('swing', { rate: 0.8 }); audio.play('land', { delay: 0.3 });
    return;
  }
  const type = state.move as HitType;
  playHitType(type);
  if (state.crit) audio.play('crit');
  for (const t of foes) {
    t.hurt(caster.root.x, caster.root.y, 1);
    view.fx.hit(type, t, caster.root.x, caster.root.y - caster.height * 0.5, null, color, state.crit ? 1.4 : 1, state.crit);
  }
}

function heroColor() { return content.heroes[state.hero]!.basic.color; }

/** Bắn thử một kind từ mũi vũ khí tướng ra chiêu tới mục tiêu đầu (mọi tướng, kể cả cận chiến). */
function shoot(kind: ProjectileKind) {
  const units = view!.labUnits();
  const caster = units.find(u => u.uid === casterUid)!.view;
  const target = units.find(u => u.uid === targetUids[0])?.view ?? null;
  caster.play('cast');
  const spec: ProjectileSpec = { kind, count: state.shot.count, spread: state.shot.spread, size: state.shot.size };
  const from = caster.weaponTip();
  const c = target ? target.center() : { x: from.x + 300, y: from.y };
  playShot(kind);
  view!.fx.projectiles.launch(spec, { caster, target, dur: Math.hypot(c.x - from.x, c.y - from.y) / 1000, color: parseInt(heroColor().slice(1), 16) });
}

/** Bày cả 18 kind cùng lúc thành ba cột, bay từ trái sang phải, để soát hình trong một khung. */
function showcase() {
  const units = view!.labUnits();
  const caster = units.find(u => u.uid === casterUid)!.view;
  const colors = [0xff6a2a, 0x6fffd0, 0xd59cff, 0xffd23f, 0x7fd6ff, 0xff4d8d];
  PROJECTILE_KINDS.forEach((kind, i) => {
    const row = i % 6, col = Math.floor(i / 6);
    const y = 330 + row * 110, x = 80 + col * 195;
    view!.fx.projectiles.launch({ kind, arc: 0 }, { caster, from: { x, y }, to: { x: x + 165, y }, target: null, dur: 0.9, color: colors[row]!, noImpact: false });
  });
}

function fxSample(name: string) {
  const s = FX_SAMPLES.find(([n]) => n === name);
  if (!s) return;
  const ctx = view!.labCtx(casterUid, targetUids, ultColor(state.hero));
  if (!ctx) return;
  const ev = s[1];
  if (ev.fx === 'afterimage' || ev.fx === 'slashwave') ctx.caster.play('slash');
  view!.fx.fire(ev, ctx);
}

function period() {
  const s = state.move === 'combo' || state.move.startsWith('phase:') ? 4 : state.move === 'ult' || state.move === 'tc' || state.move.startsWith('fx:') || state.move.startsWith('pult:') ? 2.6 : 1.4;
  return s / Math.max(0.05, state.slow);
}

// Vòng lặp

app.ticker.add((t: Ticker) => {
  const dt = Math.min(0.1, t.deltaMS / 1000);
  if (state.loop && !paused) {
    loopAcc += dt;
    if (loopAcc >= period()) { loopAcc = 0; play(); }
  }
  dragon?.update(dt * state.slow);
});

const perf = startPerf(app, hud, {
  force: true,
  extra: () => {
    if (!view) return '';
    const s = view.labStats();
    const f = Object.entries(s.filters).filter(([, on]) => on).map(([k]) => k).join(',') || 'tắt';
    const a = audio.stats;
    return `hạt ${s.particles} (đỉnh ${s.peak}, bớt ${s.dropped})  sprite ${s.sprites}  tween ${s.tweens}  filter ${f}` + '\n' +
      `âm ${audio.running ? 'bật' : 'chờ chạm'}  giọng ${a.voices}  đã phát ${a.played}  bỏ ${a.dropped}`;
  }
});
void perf;

let gsapT = 0;
let pixiT = 0;

/** Dừng hẳn vòng rAF (Pixi và GSAP) để soát từng khung. */
function pause(on: boolean) {
  paused = on;
  if (on) { app.ticker.stop(); gsap.ticker.sleep(); gsapT = gsap.ticker.time; pixiT = app.ticker.lastTime; }
  else { gsap.ticker.wake(); app.ticker.start(); }
  renderPanel();
}

/** Bước n khung 1/60 giây khi đang dừng (tự đẩy đồng hồ GSAP và Pixi). */
function step(n = 1) {
  if (!paused) pause(true);
  for (let i = 0; i < n; i++) {
    gsapT += 1 / 60; pixiT += 1000 / 60;
    gsap.updateRoot(gsapT);
    app.ticker.update(pixiT);
  }
}

// Bảng điều khiển

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Array<Node | string>) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  for (const k of kids) e.append(k);
  return e;
}

function select(options: Array<[string, string]>, value: string, on: (v: string) => void) {
  const s = el('select');
  for (const [v, label] of options) s.append(el('option', { value: v, textContent: label, selected: v === value }));
  s.onchange = () => on(s.value);
  return s;
}

/** Ô chọn tướng chia nhóm theo bậc (UR, SSR, SR, R) rồi Quái; trong nhóm theo thứ tự phe như màn Tướng. */
function heroSelect(value: string, on: (v: string) => void) {
  const s = el('select');
  const label = (id: string) => `${content.heroes[id]!.name}${hasArt(id) ? '' : ' (hình nộm)'}`;
  const groups: Array<[string, string[]]> = [
    ...(['UR', 'SSR', 'SR', 'R'] as const).map(r => [r, heroOrder.filter(id => content.heroes[id]?.rarity === r)] as [string, string[]]),
    ['Quái', [...monsterOrder]]
  ];
  for (const [name, ids] of groups) {
    if (!ids.length) continue;
    const g = el('optgroup', { label: `${name} (${ids.length})` });
    for (const id of ids) g.append(el('option', { value: id, textContent: label(id), selected: id === value }));
    s.append(g);
  }
  s.onchange = () => on(s.value);
  return s;
}

/** Hàng chọn chế độ Lab (Tướng, Linh Thú); pet-lab.ts cũng đặt hàng này ở đầu bảng của nó. */
function modeRow() {
  const set = (m: 'hero' | 'pet') => () => {
    if (state.mode === m) return;
    state.mode = m;
    const q = new URLSearchParams(location.search);
    if (m === 'pet') q.set('mode', 'pet'); else q.delete('mode');
    history.replaceState(null, '', `${location.pathname}?${q}`);
    build();
  };
  return el('div', { className: 'row' },
    button('Tướng', set('hero'), state.mode === 'hero' ? 'on' : ''),
    button('Linh Thú', set('pet'), state.mode === 'pet' ? 'on' : ''));
}

function setQuery(k: string, v: string) {
  const q = new URLSearchParams(location.search);
  q.set(k, v);
  history.replaceState(null, '', `${location.pathname}?${q}`);
}

function button(label: string, on: () => void, cls = '') {
  return el('button', { textContent: label, className: cls, onclick: on });
}

function slider(label: string, value: number, min: number, max: number, stepV: number, on: (v: number) => void) {
  const out = el('span', { textContent: String(value) });
  const inp = el('input', { type: 'range', min: String(min), max: String(max), step: String(stepV), value: String(value) });
  inp.oninput = () => { out.textContent = inp.value; on(Number(inp.value)); };
  return el('div', { className: 'slider' }, el('label', { textContent: label }), inp, out);
}

function currentVfx(): SkillVfx {
  const sid = vfxKey();
  return (sid && skillVfx(sid)) || {};
}

function editTrail(patch: Partial<TrailStyle>) {
  const sid = vfxKey();
  if (!sid) return;
  const v = { ...currentVfx() };
  v.trail = { ...(v.trail ?? {}), ...patch };
  setSkillVfx(sid, v);
  const ta = document.getElementById('json') as HTMLTextAreaElement | null;
  if (ta) ta.value = JSON.stringify(v, null, 2);
}

function setSkin(id: string) {
  state.skin = id;
  const q = new URLSearchParams(location.search);
  if (id) q.set('skin', id); else q.delete('skin');
  history.replaceState(null, '', `${location.pathname}?${q}`);
}

/** Lời Lab nói gần nhất (thử câu thoại theo skin). */
let lastBark = '';

/**
 * Trang phục (mục Trang phục): chọn skin cho tướng ra chiêu (đổi rối, tranh cut-in, màu tuyệt kỹ và Thiên
 * Mệnh, câu thoại), xem dải ultRamp, tình trạng art (rig, tranh), thử câu từng loại. Chọn skin của tướng khác ở ô thứ hai thì đổi
 * luôn tướng ra chiêu. Muốn so cùng tướng không mặc trong một trận thì chọn cùng tướng làm mục tiêu.
 */
function skinPanel() {
  const box = el('div');
  const mine = skinsOfHero(state.hero);
  const row = el('div', { className: 'row' }, el('label', { textContent: 'Trang phục' }));
  if (mine.length) {
    row.append(select([['', 'Hình gốc'], ...mine.map(s => [s.id, skinTextOf(s.id).name] as [string, string])], heroSkin() ?? '', v => { setSkin(v); build(); }));
  } else row.append(el('span', { className: 'note', textContent: 'tướng này chưa có trang phục' }));
  row.append(select([['', 'skin tướng khác'], ...skinData.skins.map(s => [s.id, `${skinTextOf(s.id).name} (${content.heroes[s.heroId]?.name ?? s.heroId})`] as [string, string])], '', v => {
    const d = skinDef(v);
    if (!d) return;
    state.hero = d.heroId; setQuery('hero', d.heroId); setSkin(v);
    if (state.move === 'combo' && !comboPartner()) state.move = 'ult';
    build();
  }));
  box.append(row);
  const id = heroSkin();
  if (!id) return box;
  const d = skinDef(id)!;
  const ramp = el('div', { className: 'row' }, el('label', { textContent: 'Màu tuyệt kỹ' }));
  for (const c of d.ultRamp) {
    const sw = el('span', { title: c });
    sw.style.cssText = `display:inline-block;width:26px;height:16px;border:1px solid #0e1413;background:${c}`;
    ramp.append(sw);
  }
  const status = el('span', { className: 'note', textContent: `rig ${hasArt(id) ? 'có' : 'chưa có, dùng rig gốc'}` });
  void splashHas(id).then(ok => { status.textContent += `, tranh ${ok ? 'có' : 'chưa có, cut-in dùng tranh gốc'}`; });
  ramp.append(status);
  box.append(ramp);
  // VFX riêng của skin: chiêu đang chọn chạy khóa <id>@<skinId> nếu có, không thì chiêu gốc (tuyệt kỹ, Thiên Mệnh
  // tô ultRamp). Nút tạo chép dữ liệu chiêu gốc sang khóa skin (chỉ trong Lab) để sửa ở bảng dưới rồi Chép JSON vào file skin.
  const sid = skillId();
  if (sid) {
    const key = skinVfxKey(sid, id);
    const vrow = el('div', { className: 'row' }, el('label', { textContent: 'VFX chiêu' }),
      el('span', { className: 'note', textContent: key ? `riêng của skin: ${key}` : `chưa có ${skinSkillKey(sid, id)}, ${state.move === 'basic' ? 'dùng chiêu gốc' : 'chiêu gốc tô ultRamp'}` }));
    if (!key) vrow.append(button('Tạo khóa skin từ chiêu gốc', () => { setSkillVfx(skinSkillKey(sid, id), structuredClone(skillVfx(sid) ?? {})); loopAcc = 1e9; renderPanel(); }));
    box.append(vrow);
  }
  const brow = el('div', { className: 'row' }, el('label', { textContent: 'Câu thoại' }));
  const kinds: Array<['enter' | 'ult' | 'kill' | 'down' | 'win' | 'lose', string]> = [['enter', 'Vào trận'], ['ult', 'Tuyệt kỹ'], ['kill', 'Hạ địch'], ['down', 'Bị hạ'], ['win', 'Thắng'], ['lose', 'Thua']];
  for (const [k, label] of kinds) brow.append(button(label, () => { lastBark = view?.labBark(k, casterUid) || '(loại này chưa có câu)'; renderPanel(); }));
  box.append(brow);
  if (lastBark) box.append(el('div', { className: 'note', textContent: lastBark }));
  return box;
}

function renderPanel() {
  // Chế độ Linh Thú: bảng do pet-lab.ts vẽ (pause, step vẫn gọi hàm này nên không được xóa bảng của nó).
  if (state.mode !== 'hero') return;
  panel.replaceChildren();
  panel.append(el('h1', { textContent: 'VFX Lab' }));
  panel.append(modeRow());
  panel.append(el('div', { className: 'note', textContent: 'Phím cách: phát. Dữ liệu ở apps/game/src/battle/vfx/skills.json, hướng dẫn' }));

  panel.append(el('h2', { textContent: 'Tướng và mục tiêu' }));
  panel.append(el('div', { className: 'row' },
    el('label', { textContent: 'Ra chiêu' }), heroSelect(state.hero, v => { state.hero = v; if (state.move === 'combo' && !comboPartner()) state.move = 'ult'; if (!heroSkin()) setSkin(''); build(); }),
    el('label', { textContent: 'Mục tiêu' }), heroSelect(state.target, v => { state.target = v; build(); })));
  panel.append(el('div', { className: 'row' },
    el('label', { textContent: 'Số mục tiêu' }), select([['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], String(state.targets), v => { state.targets = Number(v); build(); }),
    el('label', { textContent: 'Đồng minh' }), select([['0', '0'], ['1', '1'], ['2', '2']], String(state.allies), v => { state.allies = Number(v); build(); }),
    el('label', { textContent: 'Xếp' }), select([['cluster', 'cụm (chém lan)'], ['column', 'cột (đường thẳng)']], state.layout, v => { state.layout = v as Layout; build(); })));
  panel.append(skinPanel());

  panel.append(el('h2', { textContent: 'Chiêu' }));
  const h = content.heroes[state.hero]!;
  const pick = (m: Move) => () => { state.move = m; loopAcc = 1e9; renderPanel(); };
  const melee = !RANGED.includes(state.hero);
  const tcd = state.tc > 0 || isUr(state.hero) ? tcDef(state.hero) : null;
  const tcLabel = isUr(state.hero) ? 'Thiên Mệnh' : 'Siêu Việt';
  const moves: Array<[Move, string]> = [...(h.ultimate ? [['ult', `Tuyệt kỹ: ${h.ultimate.name}`] as [Move, string]] : []), ...(tcd ? [['tc', `${tcLabel}: ${tcd.name}`] as [Move, string]] : []), ['basic', `Đòn thường: ${h.basic.name}${melee ? '' : ' (đạn)'}`], ['dash', 'Lướt tới'], ['knockback', 'Hất văng']];
  const mrow = el('div', { className: 'row' });
  for (const [m, label] of moves) mrow.append(button(label, pick(m), state.move === m ? 'on' : ''));
  panel.append(mrow);
  // Boss có pha thì thêm tuyệt kỹ từng pha và nút chuyển pha (băng pha, câu pha, VFX phase_<heroId>_<pha> như trận thật).
  const phaseMoves: Array<[Move, string]> = [];
  (h.phases ?? []).forEach((ph, i) => { if (ph.ultimate) phaseMoves.push([`pult:${i + 1}`, `Pha ${i + 2}: ${ph.ultimate.name}`]); });
  if (h.startPhase) phaseMoves.push(['phase:0', `Chuyển pha 1: ${h.startPhase.name}`]);
  (h.phases ?? []).forEach((ph, i) => phaseMoves.push([`phase:${i + 1}`, `Chuyển pha ${i + 2}: ${ph.name}`]));
  if (phaseMoves.length) {
    const prow = el('div', { className: 'row' }, el('label', { textContent: 'Boss pha' }));
    for (const [m, label] of phaseMoves) prow.append(button(label, pick(m), state.move === m ? 'on' : ''));
    panel.append(prow);
  }
  // Chiêu Siêu Việt: chỉ SSR; bậc từ 1 mở chiêu thứ 4. Bật thì chọn luôn chiêu thứ 4 để phát lặp.
  const trow = el('div', { className: 'row' }, el('label', { textContent: 'Siêu Việt' }));
  for (const lv of [0, 1, 3, 5]) {
    trow.append(button(lv ? `bậc ${lv}` : 'tắt', () => {
      state.tc = lv;
      if (lv && isSsr(state.hero)) state.move = 'tc'; else if (state.move === 'tc') state.move = 'ult';
      build();
    }, state.tc === lv ? 'on' : ''));
  }
  trow.append(button(state.urBattle ? 'Trận thật UR: đang chạy' : 'Trận thật UR', () => { state.urBattle = !state.urBattle; state.battle = false; build(); }, state.urBattle ? 'on' : ''));
  trow.append(el('span', { className: 'note', textContent: isSsr(state.hero) ? (h.transcend ? `${h.transcend.id}, hồi ${h.transcend.cooldown ?? content.progression.transcendSkill?.cooldown ?? '?'} giây` : 'chưa có dữ liệu, dùng chiêu tạm từ tuyệt kỹ') : 'chỉ SSR, UR có chiêu thứ 4' }));
  panel.append(trow);
  // Hợp Kích: cặp có tướng đang chọn bấm là thử ngay (người kia đứng làm đồng minh đầu); chọn cặp khác ở ô dưới thì
  // đổi tướng ra chiêu sang người mở của cặp đó.
  const mine = comboList.filter(c => c.heroes.includes(state.hero));
  const crow = el('div', { className: 'row' }, el('label', { textContent: 'Hợp Kích' }));
  const pickCombo = (id: string) => () => { state.combo = id; state.move = 'combo'; setQuery('combo', id); build(); };
  for (const c of mine) {
    const other = c.heroes[0] === state.hero ? c.heroes[1] : c.heroes[0];
    crow.append(button(`${c.name} (với ${content.heroes[other]?.name ?? other})`, pickCombo(c.id), state.move === 'combo' && state.combo === c.id ? 'on' : ''));
  }
  if (!mine.length) crow.append(el('span', { className: 'note', textContent: 'tướng này không có cặp' }));
  crow.append(select([['', 'cặp khác'], ...comboList.map(c => [c.id, `${c.name}: ${c.heroes.map(id => content.heroes[id]?.name ?? id).join(' + ')}`] as [string, string])], '', id => {
    const c = comboList.find(x => x.id === id);
    if (!c) return;
    state.hero = c.heroes[0]; state.combo = c.id; state.move = 'combo';
    setQuery('hero', c.heroes[0]); setQuery('combo', c.id);
    build();
  }));
  panel.append(crow);
  const bgOpts: Array<[string, string]> = [['', 'nền code'], ...Array.from({ length: 10 }, (_, i) => { const id = String(i + 1).padStart(2, '0'); return [`bg/ch${id}.webp`, `chương ${i + 1}`] as [string, string]; })];
  panel.append(el('div', { className: 'row' }, el('label', { textContent: 'Nền' }), select(bgOpts, state.bg, v => { state.bg = v; void loadBattleBg(v || undefined).then(() => build()); })));
  const hrow = el('div', { className: 'row' }, el('label', { textContent: 'Trúng' }));
  for (const t of Object.keys(HIT_LABEL) as HitType[]) hrow.append(button(HIT_LABEL[t], pick(t), state.move === t ? 'on' : ''));
  panel.append(hrow);
  panel.append(el('div', { className: 'row' }, el('label', { textContent: 'Trận thật' }),
    button(state.battle ? '5v5 đánh xa: đang chạy' : '5v5 đánh xa', () => { state.battle = !state.battle; build(); }, state.battle ? 'on' : ''),
    el('span', { className: 'note', textContent: `${RANGED.length} tướng đánh xa` })));
  panel.append(el('div', { className: 'row' },
    button('Phát', () => { loopAcc = 0; play(); }, 'go'),
    button(state.loop ? 'Lặp: bật' : 'Lặp: tắt', () => { state.loop = !state.loop; renderPanel(); }, state.loop ? 'on' : ''),
    button(state.crit ? 'Chí mạng: bật' : 'Chí mạng: tắt', () => { state.crit = !state.crit; renderPanel(); }, state.crit ? 'on' : ''),
    button(state.cutin ? 'Cut-in: bật' : 'Cut-in: tắt', () => { state.cutin = !state.cutin; if (view) view.labCutin = state.cutin; renderPanel(); }, state.cutin ? 'on' : ''),
    button(paused ? 'Chạy tiếp' : 'Dừng', () => pause(!paused), paused ? 'on' : ''),
    button('Bước 1 khung', () => step(1)),
    button('Bước 6 khung', () => step(6))));
  const srow = el('div', { className: 'row' }, el('label', { textContent: 'Tốc độ' }));
  for (const f of [1, 0.5, 0.25, 0.1]) srow.append(button(`x${f}`, () => { state.slow = f; view?.labSlow(f); renderPanel(); }, state.slow === f ? 'on' : ''));
  panel.append(srow);

  const sid = vfxKey();
  if (sid) {
    const v = currentVfx();
    const tr = v.trail ?? {};
    panel.append(el('h2', { textContent: `Vệt vũ khí (${sid})` }));
    panel.append(slider('Độ dài (giây)', tr.life ?? 0.13, 0.04, 0.5, 0.01, x => editTrail({ life: x })));
    panel.append(slider('Chân vệt', tr.base ?? 0.38, 0, 0.9, 0.01, x => editTrail({ base: x })));
    panel.append(slider('Vượt mũi', tr.width ?? 1, 0.8, 1.6, 0.01, x => editTrail({ width: x })));
    panel.append(slider('Độ sáng', tr.alpha ?? 1, 0, 1, 0.05, x => editTrail({ alpha: x })));
    panel.append(el('h2', { textContent: 'Trúng đòn' }));
    panel.append(el('div', { className: 'row' },
      el('label', { textContent: 'Kiểu' }),
      select([['', 'theo animation hoặc đạn'], ...(Object.keys(HIT_LABEL) as HitType[]).map(t => [t, HIT_LABEL[t]] as [string, string])], v.hit ?? '', x => { const n = { ...currentVfx() }; if (x) n.hit = x as HitType; else delete n.hit; setSkillVfx(sid, n); renderPanel(); })));
    panel.append(slider('Cỡ (power)', v.power ?? (state.move === 'ult' ? 1.8 : state.move === 'tc' ? 1.4 : 1), 0.5, 3, 0.1, x => { setSkillVfx(sid, { ...currentVfx(), power: x }); }));
    panel.append(el('h2', { textContent: 'Dữ liệu chiêu (JSON, gồm timeline)' }));
    const ta = el('textarea', { id: 'json', value: JSON.stringify(v, null, 2), spellcheck: false });
    const err = el('div', { id: 'err' });
    panel.append(ta, err, el('div', { className: 'row' },
      button('Áp dụng', () => {
        try { setSkillVfx(sid, JSON.parse(ta.value) as SkillVfx); err.textContent = ''; loopAcc = 1e9; }
        catch (e) { err.textContent = `JSON lỗi: ${(e as Error).message}`; }
      }, 'go'),
      button('Chép JSON', () => { void navigator.clipboard.writeText(`"${sid}": ${ta.value}`); })));
  }

  panel.append(el('h2', { textContent: 'Đạn (ProjectileSpec)' }));
  if (sid && !melee && state.move === 'basic') {
    const v = currentVfx();
    const cur = projectileFor(h.basic, animFor(h.basic, false));
    panel.append(el('div', { className: 'row' }, el('label', { textContent: `Đạn của ${sid}` }),
      select([['', `mặc định (${KIND_LABEL[cur.kind]})`], ...PROJECTILE_KINDS.map(k => [k, KIND_LABEL[k]] as [string, string])], v.projectile?.kind ?? '', x => {
        const n = { ...currentVfx() };
        if (x) n.projectile = { ...(n.projectile ?? {}), kind: x as ProjectileKind }; else delete n.projectile;
        setSkillVfx(sid, n); loopAcc = 1e9; renderPanel();
      })));
  }
  panel.append(slider('Số viên', state.shot.count, 1, 9, 1, x => { state.shot.count = x; }));
  panel.append(slider('Độ tỏa (độ)', state.shot.spread, 0, 60, 1, x => { state.shot.spread = x; }));
  panel.append(slider('Cỡ', state.shot.size, 0.5, 2.5, 0.05, x => { state.shot.size = x; }));
  const krow = el('div', { className: 'row' }, el('label', { textContent: 'Bắn thử' }));
  for (const k of PROJECTILE_KINDS) krow.append(button(KIND_LABEL[k], pick(`shot:${k}`), state.move === `shot:${k}` ? 'on' : ''));
  krow.append(button('Bày 18 kind', pick('showcase'), state.move === 'showcase' ? 'on' : ''));
  panel.append(krow);

  panel.append(el('h2', { textContent: 'Fx mới (timeline)' }));
  const frow = el('div', { className: 'row' });
  for (const [name] of FX_SAMPLES) frow.append(button(name, pick(`fx:${name}`), state.move === `fx:${name}` ? 'on' : ''));
  panel.append(frow);
  const fxNow = state.move.startsWith('fx:') ? FX_SAMPLES.find(([n]) => n === state.move.slice(3)) : undefined;
  if (fxNow) panel.append(el('div', { className: 'note', textContent: JSON.stringify(fxNow[1]) }));

  panel.append(el('h2', { textContent: 'Rồng lửa (sinh vật có xương)' }));
  panel.append(el('div', { className: 'row' },
    button(state.dragon ? 'Rồng: bật' : 'Rồng: tắt', () => { state.dragon = !state.dragon; if (state.dragon) addDragon(); else { dragon?.destroy(); dragon = null; } renderPanel(); }, state.dragon ? 'on' : ''),
    button('Phun lửa', () => dragon?.breathe(1.2)),
    button('Bay về mục tiêu', () => { if (!dragon || !view) return; const t = view.labUnits().find(u => u.uid === targetUids[0])?.view; dragon.goTo(t ? { x: t.root.x, y: t.root.y - 70 } : null); setTimeout(() => dragon?.goTo(null), 1600); })));
  if (state.dragon) {
    panel.append(slider('Tốc độ bay', dragonOpts.speed, 80, 700, 10, x => { dragonOpts.speed = x; dragon?.tune({ speed: x }); }));
    panel.append(slider('Biên độ lượn', dragonOpts.wave, 0, 120, 2, x => { dragonOpts.wave = x; dragon?.tune({ wave: x }); }));
    panel.append(slider('Nhịp lượn (Hz)', dragonOpts.waveHz, 0.2, 3, 0.05, x => { dragonOpts.waveHz = x; dragon?.tune({ waveHz: x }); }));
    panel.append(slider('Lửa mỗi giây', dragonOpts.fireRate, 0, 200, 5, x => { dragonOpts.fireRate = x; dragon?.tune({ fireRate: x }); }));
    panel.append(slider('Số khớp', dragonOpts.segments, 12, 60, 1, x => { dragonOpts.segments = x; addDragon(); }));
    panel.append(slider('Khoảng khớp', dragonOpts.spacing, 6, 30, 1, x => { dragonOpts.spacing = x; addDragon(); }));
    panel.append(slider('Bề ngang', dragonOpts.width, 24, 110, 2, x => { dragonOpts.width = x; addDragon(); }));
    panel.append(el('div', { className: 'row' }, el('label', { textContent: 'Màu lửa' }),
      select([['ff6a2a', 'cam lửa'], ['3aa8ff', 'lam'], ['6dff9e', 'lục'], ['ff4dd8', 'hồng neon'], ['ffd23f', 'vàng kim']], dragonOpts.fire.toString(16), x => { dragonOpts.fire = parseInt(x, 16); dragon?.tune({ fire: dragonOpts.fire }); })));
  }

  panel.append(el('h2', { textContent: 'Thoại tướng (story/barks.ts)' }));
  panel.append(el('div', { className: 'row' },
    button('Vào trận', () => view?.labBark('enter')),
    button('Bị hạ', () => view?.labBark('down', targetUids[0])),
    button('Thắng', () => view?.labBark('win', casterUid)),
    button('Tuyệt kỹ có cut-in', () => { if (!view) return; state.cutin = true; view.labCutin = true; state.move = 'ult'; renderPanel(); loopAcc = 0; play(); })));

  panel.append(el('h2', { textContent: 'Soát' }));
  panel.append(el('div', { className: 'row' },
    button(state.atlas ? 'Atlas VFX: hiện' : 'Atlas VFX: ẩn', () => { state.atlas = !state.atlas; showAtlas(); renderPanel(); }, state.atlas ? 'on' : '')));
}

function showAtlas() {
  atlasLayer.removeChildren().forEach(c => c.destroy());
  if (!state.atlas) return;
  const s = new Sprite(new Texture({ source: atlasSource() }));
  const k = Math.min(app.screen.width, app.screen.height) / s.texture.width;
  s.scale.set(k);
  atlasLayer.addChild(new Graphics().rect(0, 0, s.width, s.height).fill(0x1d1838), s);
  app.stage.addChild(atlasLayer);
}

/**
 * Chụp khung để soát: bước tới từng mốc (số khung 1/60 giây tính từ lúc phát) và gửi PNG của canvas tới máy nhận cục bộ
 * (http://127.0.0.1:5199, chỉ có khi đang soát bằng script). Trả về danh sách tên file.
 */
async function capture(prefix: string, frames: number[], url = 'http://127.0.0.1:5199/save') {
  pause(true);
  step(40);              // cho con rối về nghỉ, hạt cũ tắt
  play();
  const names: string[] = [];
  let at = 0;
  for (const f of frames) {
    step(f - at); at = f;
    const data = app.canvas.toDataURL('image/png');
    const name = `${prefix}_${String(f).padStart(3, '0')}.png`;
    await fetch(`${url}?name=${name}`, { method: 'POST', body: data });
    names.push(name);
  }
  return names;
}

window.addEventListener('keydown', e => { if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'TEXTAREA') { e.preventDefault(); loopAcc = 0; play(); } });

await loadBattleBg(state.bg || undefined);
build();
Object.assign(window, { __lab: { get view() { return view; }, get dragon() { return dragon; }, get petLab() { return petLab; }, app, state, play, pause, step, build, renderPanel, capture, perf, RANGED, tcDef } });
