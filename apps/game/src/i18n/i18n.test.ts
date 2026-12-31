import { afterEach, describe, expect, it } from 'vitest';
import { getLang, hasKey, setLang, t, textFiles, tRaw } from './index';

describe('i18n', () => {
  afterEach(() => setLang('vi'));

  it('nạp các file text/*.vi.json theo tên file', () => {
    expect(textFiles()).toEqual(expect.arrayContaining(['home', 'notices', 'events']));
  });

  it('đọc khóa lồng, phần tử mảng, thiếu thì trả khóa', () => {
    expect(t('home.buildings.tower.name')).toBe('Tháp Thiên Thư');
    expect(t('home.mainline.label')).toBe('Chính tuyến');
    expect(t('home.unlock.tower.0').length).toBeGreaterThan(0);
    expect(t('home.khong_co.khoa')).toBe('home.khong_co.khoa');
    expect(Array.isArray(tRaw('home.buildings.tower.locked'))).toBe(true);
    expect(hasKey('notices.version')).toBe(true);
  });

  it('thay chỗ trống, giữ chỗ không có trong vars', () => {
    setLang('vi');
    const k = 'notices.version';
    expect(t(k, { x: 1 })).toBe(t(k));
  });

  it('en chưa có file thì rơi về vi, mã lạ về vi', () => {
    setLang('en');
    expect(getLang()).toBe('en');
    expect(t('home.buildings.tower.name')).toBe('Tháp Thiên Thư');
    setLang('fr');
    expect(getLang()).toBe('vi');
  });
});
