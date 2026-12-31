// Đọc deep link của vỏ native. Nút Back và splash chỉ thử được trên máy (mục Thử).
import { describe, expect, it } from 'vitest';
import { APP_LINK_HOSTS, parseDeepLink } from './app-native';
import { NATIVE_OAUTH_RETURN, oauthReturnTo } from '../net/account';

describe('parseDeepLink', () => {
  const host = APP_LINK_HOSTS[0]!;

  it('mở màn bằng scheme riêng, có hay không có open/', () => {
    expect(parseDeepLink('nxt://mail')).toEqual({ kind: 'screen', screen: 'mail' });
    expect(parseDeepLink('nxt://open/shop')).toEqual({ kind: 'screen', screen: 'shop' });
    expect(parseDeepLink('NXT://Events')).toEqual({ kind: 'screen', screen: 'events' });
  });

  it('App Links https chỉ nhận tên miền của game', () => {
    expect(parseDeepLink(`https://${host}/pass`)).toEqual({ kind: 'screen', screen: 'pass' });
    expect(parseDeepLink(`https://${host}/open/quests?x=1`)).toEqual({ kind: 'screen', screen: 'quests' });
    expect(parseDeepLink('https://example.com/mail')).toBeNull();
    expect(parseDeepLink('http://' + host + '/mail')).toBeNull();
  });

  it('màn lạ hay màn cần tham số thì chỉ mở app', () => {
    expect(parseDeepLink('nxt://battle')).toEqual({ kind: 'open' });
    expect(parseDeepLink('nxt://')).toEqual({ kind: 'open' });
    expect(parseDeepLink(`https://${host}/`)).toEqual({ kind: 'open' });
  });

  it('link quay về OAuth, thanh toán thì tải lại kèm đúng tham số đó', () => {
    expect(parseDeepLink('nxt://open?oauth=abc&utm=1')).toEqual({ kind: 'reload', search: '?oauth=abc' });
    expect(parseDeepLink(`https://${host}/account?oauth_error=denied`)).toEqual({ kind: 'reload', search: '?oauth_error=denied' });
    expect(parseDeepLink('nxt://topup?pay=ord_1')).toEqual({ kind: 'reload', search: '?pay=ord_1' });
  });

  it('tên miền App Links là production', () => {
    expect(APP_LINK_HOSTS).toEqual(['game.example.com']);
    expect(parseDeepLink('https://game.example.com/open/mail')).toEqual({ kind: 'screen', screen: 'mail' });
    expect(parseDeepLink('https://play.nanoxeptran.vn/open/mail')).toBeNull();
  });

  it('OAuth trên native: returnTo là nxt://open/account, link quay về kèm ticket thì tải lại với ?oauth=', () => {
    expect(oauthReturnTo(true)).toBe('nxt://open/account');
    expect(NATIVE_OAUTH_RETURN).toBe('nxt://open/account');
    // Server (apps/api auth/oauth/routes.ts backTo) gắn ?oauth=<ticket> hoặc ?oauth_error=<mã> vào returnTo.
    const back = new URL(NATIVE_OAUTH_RETURN);
    back.searchParams.set('oauth', 'Tk_9-abcDEF0123456789xyz');
    expect(back.toString()).toBe('nxt://open/account?oauth=Tk_9-abcDEF0123456789xyz');
    expect(parseDeepLink(back.toString())).toEqual({ kind: 'reload', search: '?oauth=Tk_9-abcDEF0123456789xyz' });
    expect(parseDeepLink('nxt://open/account?oauth_error=denied')).toEqual({ kind: 'reload', search: '?oauth_error=denied' });
    expect(parseDeepLink('https://game.example.com/open/account?oauth=abc')).toEqual({ kind: 'reload', search: '?oauth=abc' });
    // Không có ticket thì chỉ mở màn Tài khoản.
    expect(parseDeepLink(NATIVE_OAUTH_RETURN)).toEqual({ kind: 'screen', screen: 'account' });
  });

  it('chuỗi hỏng trả null', () => {
    expect(parseDeepLink('not a url')).toBeNull();
    expect(parseDeepLink('')).toBeNull();
  });
});
