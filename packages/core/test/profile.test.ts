// set_profile (đổi tên, chân dung, khung), set_settings, dữ liệu profile.json, save v15 thiếu cài đặt mới.
import { describe, expect, it } from 'vitest';
import { cleanName, nameError, profileData, RENAME_SEEN, validateProfile } from '@nxt/data';
import type { ProfileData } from '@nxt/data';
import { defaultContent, freshState, migrate } from '../src';
import type { PlayerState } from '../src';
import { renameIsFree, setProfile, START_NAME_SEEN } from '../src/reducers/profile';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const content = defaultContent();
const COST = profileData.rename.cost.find(c => c.item === 'kimcuong')!.qty;

/** Mọi khóa danh hiệu có thể có: `<id>:<chỉ số bậc>` của bậc có title. */
const ALL_TITLES = content.quests.achievements.flatMap(a => a.tiers.flatMap((t, i) => (t.title ? [`${a.id}:${i}`] : [])));

const frameWith = (pred: (f: ProfileData['frames'][number]) => boolean) => profileData.frames.find(pred)!;

describe('profile.json', () => {
  it('hợp lệ: khung đầu mở sẵn, giá đổi tên là vật phẩm có thật, danh hiệu khung có thật', () => {
    expect(validateProfile(profileData, Object.keys(content.items), ALL_TITLES)).toEqual([]);
  });

  it('bắt lỗi dữ liệu hỏng', () => {
    const bad: ProfileData = {
      langs: ['en'], langsSoon: ['en'],
      rename: { min: 5, max: 2, cost: [{ item: 'khong_co', qty: 0 }] },
      greetings: [], flags: [], frames: [{ id: 'A', name: '', desc: '', unlock: { stage: 3 } }, { id: 'A', name: 'x', desc: '', unlock: { title: 'a_khong:9', vip: 0 } }]
    };
    const errs = validateProfile(bad, Object.keys(content.items), ALL_TITLES);
    expect(errs.length).toBeGreaterThanOrEqual(8);
  });
});

describe('tên', () => {
  it('cắt và gộp khoảng trắng, đếm theo ký tự', () => {
    expect(cleanName('  Lữ   Bố \n ')).toBe('Lữ Bố');
    expect(nameError('A')).not.toBeNull();
    expect(nameError('Ab')).toBeNull();
    expect(nameError('x'.repeat(profileData.rename.max))).toBeNull();
    expect(nameError('x'.repeat(profileData.rename.max + 1))).not.toBeNull();
    // Chữ Việt dựng sẵn (NFC) mỗi chữ là một ký tự.
    expect(nameError('Đ'.repeat(profileData.rename.max))).toBeNull();
    expect(nameError('ab\u0000c')).not.toBeNull();
  });
});

describe('name_start (màn nhập tên trước tutorial)', () => {
  it('đặt tên một lần, không tiêu lượt đổi tên miễn phí, nhận cả tên trùng tên mặc định', () => {
    const { state, ctx } = setup({ fresh: true });
    const r = mustOk(state, { kind: 'name_start', name: '  Lữ Bố   Đi Chợ ' }, ctx);
    expect(r.state.profile.name).toBe('Lữ Bố Đi Chợ');
    expect(r.state.story.seen).toContain(START_NAME_SEEN);
    expect(renameIsFree(r.state)).toBe(true);
    expect(mustFail(r.state, { kind: 'name_start', name: 'Tên Khác' }, ctx)).toMatch(/Đã đặt tên/);
    const same = mustOk(state, { kind: 'name_start', name: state.profile.name }, ctx);
    expect(same.state.profile.name).toBe(state.profile.name);
  });

  it('từ chối tên sai luật và sai kiểu', () => {
    const { state, ctx } = setup({ fresh: true });
    mustFail(state, { kind: 'name_start', name: 'A' }, ctx);
    mustFail(state, { kind: 'name_start', name: 'x'.repeat(profileData.rename.max + 1) }, ctx);
    mustFail(state, { kind: 'name_start', name: 5 as unknown as string }, ctx);
  });
});

describe('set_profile đổi tên', () => {
  it('lần đầu miễn phí, đánh dấu story.seen, không đụng kim cương', () => {
    const { state, ctx } = setup();
    const s0 = withItems(state, { kimcuong: 0 });
    expect(renameIsFree(s0)).toBe(true);
    const r = mustOk(s0, { kind: 'set_profile', name: '  Trùm   Cuối  ' }, ctx);
    expect(r.state.profile.name).toBe('Trùm Cuối');
    expect(r.state.story.seen).toContain(RENAME_SEEN);
    expect(r.state.items['kimcuong']).toBe(0);
    expect(r.result.cost).toEqual([]);
    expect(renameIsFree(r.state)).toBe(false);
  });

  it('lần sau trừ đúng giá, thiếu thì từ chối và không âm', () => {
    const { state, ctx } = setup();
    let s = mustOk(state, { kind: 'set_profile', name: 'Lần Một' }, ctx).state;
    s = withItems(s, { kimcuong: COST - 1 });
    expect(mustFail(s, { kind: 'set_profile', name: 'Lần Hai' }, ctx)).toMatch(/kim cương/);
    s = withItems(s, { kimcuong: COST + 7 });
    const r = mustOk(s, { kind: 'set_profile', name: 'Lần Hai' }, ctx);
    expect(r.state.profile.name).toBe('Lần Hai');
    expect(r.state.items['kimcuong']).toBe(7);
    expect(r.result.cost).toEqual(profileData.rename.cost);
    expectNoNegative(r.state);
    // Đúng bằng giá thì về 0, không âm.
    const r2 = mustOk(withItems(r.state, { kimcuong: COST }), { kind: 'set_profile', name: 'Lần Ba' }, ctx);
    expect(r2.state.items['kimcuong']).toBe(0);
    expectNoNegative(r2.state);
  });

  it('từ chối tên quá ngắn, quá dài, trùng tên cũ, sai kiểu; lỗi không tốn lượt miễn phí', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'set_profile', name: ' a ' }, ctx);
    mustFail(state, { kind: 'set_profile', name: 'x'.repeat(profileData.rename.max + 1) }, ctx);
    mustFail(state, { kind: 'set_profile', name: state.profile.name }, ctx);
    mustFail(state, { kind: 'set_profile', name: 42 as unknown as string }, ctx);
    mustFail(state, { kind: 'set_profile' }, ctx);
    expect(renameIsFree(state)).toBe(true);
  });

  it('một trường sai thì cả lệnh bị từ chối, không trừ kim cương', () => {
    const { state, ctx } = setup();
    let s = mustOk(state, { kind: 'set_profile', name: 'Lần Một' }, ctx).state;
    s = withItems(s, { kimcuong: 500 });
    mustFail(s, { kind: 'set_profile', name: 'Lần Hai', frame: 'khong_co' }, ctx);
    mustFail(s, { kind: 'set_profile', name: 'Lần Hai', avatar: 'khong_co' }, ctx);
  });
});

describe('set_profile chân dung', () => {
  it('chỉ nhận tướng đã sở hữu', () => {
    const { state, ctx } = setup();
    const owned = Object.keys(state.heroes);
    const notOwned = content.heroOrder.find(id => !state.heroes[id])!;
    expect(notOwned).toBeTruthy();
    const pick = owned[owned.length - 1]!;
    const r = mustOk(state, { kind: 'set_profile', avatar: pick }, ctx);
    expect(r.state.profile.avatar).toBe(pick);
    expect(r.state.items).toEqual(state.items);
    expect(mustFail(state, { kind: 'set_profile', avatar: notOwned }, ctx)).toMatch(/sở hữu/);
    mustFail(state, { kind: 'set_profile', avatar: '__proto__' }, ctx);
  });
});

describe('set_profile khung', () => {
  const byStage = frameWith(f => f.unlock.stage !== undefined);
  const byVip = frameWith(f => f.unlock.vip !== undefined);
  const byTitle = frameWith(f => f.unlock.title !== undefined);

  it('khung mặc định và rỗng luôn chọn được', () => {
    const { state, ctx } = setup();
    expect(mustOk(state, { kind: 'set_profile', frame: profileData.frames[0]!.id }, ctx).state.profile.frame).toBe(profileData.frames[0]!.id);
    expect(mustOk(state, { kind: 'set_profile', frame: '' }, ctx).state.profile.frame).toBe('');
  });

  it('khung mở bằng ải', () => {
    const { state, ctx } = setup();
    const need = byStage.unlock.stage!;
    const below: PlayerState = { ...state, campaign: { ...state.campaign, cleared: need - 1 } };
    expect(mustFail(below, { kind: 'set_profile', frame: byStage.id }, ctx)).toMatch(/Chưa mở/);
    const at: PlayerState = { ...state, campaign: { ...state.campaign, cleared: need } };
    expect(mustOk(at, { kind: 'set_profile', frame: byStage.id }, ctx).state.profile.frame).toBe(byStage.id);
  });

  it('khung mở bằng VIP', () => {
    const { state, ctx } = setup();
    const level = ctx.content.vip.levels.find(l => l.level === byVip.unlock.vip)!;
    mustFail(withItems(state, { vip_exp: level.exp - 1 }), { kind: 'set_profile', frame: byVip.id }, ctx);
    mustOk(withItems(state, { vip_exp: level.exp }), { kind: 'set_profile', frame: byVip.id }, ctx);
  });

  it('khung mở bằng danh hiệu thành tựu', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'set_profile', frame: byTitle.id }, ctx);
    const s: PlayerState = { ...state, quests: { ...state.quests, titles: [byTitle.unlock.title!] } };
    mustOk(s, { kind: 'set_profile', frame: byTitle.id }, ctx);
  });

  it('từ chối khung không có', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'set_profile', frame: 'khong_co' }, ctx);
  });

  it('dữ liệu thay được qua tham số', () => {
    const { state, ctx } = setup();
    const data: ProfileData = { ...profileData, rename: { min: 2, max: 4, cost: [{ item: 'kimcuong', qty: 5 }] } };
    const s = mustOk(state, { kind: 'set_profile', name: 'Một' }, ctx).state;
    expect(setProfile(withItems(s, { kimcuong: 5 }), { kind: 'set_profile', name: 'Hai Ba' }, ctx, data).ok).toBe(false);
    const r = setProfile(withItems(s, { kimcuong: 5 }), { kind: 'set_profile', name: 'Hai' }, ctx, data);
    expect(r.ok && r.state.items['kimcuong']).toBe(0);
  });
});

describe('set_settings', () => {
  it('ghi các trường hợp lệ, giữ trường không ghi', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, {
      kind: 'set_settings', music: 0.25, sfx: 0, quality: 'low', lang: 'vi', vibrate: false, notify: false, reduceMotion: true, skipCutin: true
    }, ctx);
    expect(r.state.settings).toEqual({ ...state.settings, music: 0.25, sfx: 0, quality: 'low', lang: 'vi', vibrate: false, notify: false, reduceMotion: true, skipCutin: true });
    const r2 = mustOk(r.state, { kind: 'set_settings', skipCutin: false }, ctx);
    expect(r2.state.settings).toEqual({ ...r.state.settings, skipCutin: false });
    expect(r2.state.items).toEqual(state.items);
  });

  it('từ chối giá trị sai, cả lệnh không ghi gì', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'set_settings' }, ctx);
    mustFail(state, { kind: 'set_settings', music: 1.5 }, ctx);
    mustFail(state, { kind: 'set_settings', sfx: -0.1 }, ctx);
    mustFail(state, { kind: 'set_settings', music: Number.NaN }, ctx);
    mustFail(state, { kind: 'set_settings', quality: 'ultra' as 'high' }, ctx);
    mustFail(state, { kind: 'set_settings', lang: 'en' }, ctx);
    mustFail(state, { kind: 'set_settings', skipCutin: 1 as unknown as boolean }, ctx);
    mustFail(state, { kind: 'set_settings', music: 0.5, reduceMotion: 'yes' as unknown as boolean }, ctx);
    mustFail(state, { kind: 'set_settings', homeSeason: 'mua_mua' }, ctx);
  });

  it('ghim mùa màn Nhà, mặc định theo lịch', () => {
    const { state, ctx } = setup();
    expect(state.settings.homeSeason).toBe('auto');
    const r = mustOk(state, { kind: 'set_settings', homeSeason: 'winter' }, ctx);
    expect(r.state.settings).toEqual({ ...state.settings, homeSeason: 'winter' });
    expect(mustOk(r.state, { kind: 'set_settings', homeSeason: 'auto' }, ctx).state.settings.homeSeason).toBe('auto');
  });
});

describe('migrate save v15 thiếu cài đặt mới', () => {
  it('nạp được, điền vibrate, notify, reduceMotion, skipCutin mặc định, giữ cài đặt cũ', () => {
    const base = freshState(NOW);
    const raw = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    raw['v'] = 15;
    raw['settings'] = { music: 0.3, sfx: 0.7, quality: 'low', lang: 'vi', speed: 3, auto: false };
    const s = migrate(raw, NOW);
    expect(s.settings).toEqual({ music: 0.3, sfx: 0.7, quality: 'low', lang: 'vi', speed: 3, auto: false, vibrate: true, notify: true, reduceMotion: false, skipCutin: false, homeSeason: 'auto' });
  });

  it('cờ sai kiểu lấy mặc định, save có cờ thì giữ', () => {
    const raw = JSON.parse(JSON.stringify(freshState(NOW))) as Record<string, unknown>;
    raw['settings'] = { ...(raw['settings'] as object), skipCutin: 'yes', reduceMotion: true };
    const s = migrate(raw, NOW);
    expect(s.settings.skipCutin).toBe(false);
    expect(s.settings.reduceMotion).toBe(true);
    raw['settings'] = { ...(raw['settings'] as object), homeSeason: 'mua_mua' };
    expect(migrate(raw, NOW).settings.homeSeason).toBe('auto');
    raw['settings'] = { ...(raw['settings'] as object), homeSeason: 'tet' };
    expect(migrate(raw, NOW).settings.homeSeason).toBe('tet');
  });

  it('hồ sơ cũ giữ tên, khung, story.seen đổi tên', () => {
    const { ctx } = setup();
    const st = mustOk(freshState(NOW), { kind: 'set_profile', name: 'Chủ Cũ' }, ctx).state;
    const s = migrate(JSON.parse(JSON.stringify(st)), NOW);
    expect(s.profile.name).toBe('Chủ Cũ');
    expect(renameIsFree(s)).toBe(false);
  });
});
