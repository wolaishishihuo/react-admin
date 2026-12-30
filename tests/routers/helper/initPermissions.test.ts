import { afterEach, describe, expect, it, vi } from 'vitest';

const { mockGetCurrentUser, mockGetAuthMenuList, mockNotifyWarning } = vi.hoisted(() => ({
  mockGetCurrentUser: vi.fn(),
  mockGetAuthMenuList: vi.fn(),
  mockNotifyWarning: vi.fn()
}));

vi.mock('@/apis/modules/user', () => ({
  fetchGetCurrentUser: mockGetCurrentUser
}));

vi.mock('@/apis/modules/login', () => ({
  fetchGetAuthMenuList: mockGetAuthMenuList
}));

vi.mock('@/hooks/useMessage', () => ({
  notification: {
    warning: mockNotifyWarning
  }
}));

import { clearAuthSession } from '@/apis/http';
import { getStorageKey } from '@/config/storage';
import { initPermissions } from '@/routers/helper/initPermissions';
import { useAuthStore, useTabsStore, useUserStore } from '@/stores';

import { deferred } from '../../helpers/deferred';

describe('initPermissions', () => {
  afterEach(() => {
    useTabsStore.setState({ tabsList: [] });
    useUserStore.setState({ token: '', refreshToken: '', userInfo: { name: '' } });
    useAuthStore.setState({ authMenuList: [], showMenuList: [], flatMenuList: [], authButtons: [] });
    vi.resetAllMocks();
  });

  it('stores all returned backend menus without hardcoded template whitelist filtering', async () => {
    mockGetCurrentUser.mockResolvedValueOnce({ name: 'alice', buttons: ['order:create'] });
    mockGetAuthMenuList.mockResolvedValueOnce([
      { path: '/order/list', meta: { key: 'order', title: '订单管理' } },
      { path: '/fleet/overview', meta: { title: '车队概览' } }
    ]);

    useUserStore.setState({ token: 'token-1', refreshToken: 'refresh-1' });
    await initPermissions('token-1');

    expect(useUserStore.getState().userInfo.name).toBe('alice');
    expect(useAuthStore.getState().authButtons).toEqual(['order:create']);
    expect(useAuthStore.getState().authMenuList.map(item => item.path)).toEqual(['/order/list', '/fleet/overview']);
  });

  it('keeps only authorized layout tabs and reconciles titles and pinned query variants', async () => {
    mockGetCurrentUser.mockResolvedValueOnce({ name: 'alice' });
    mockGetAuthMenuList.mockResolvedValueOnce([
      { path: '/home/index', element: '/home/index', meta: { title: '首页', isAffix: true } },
      { path: '/full', element: '/home/index', meta: { isFull: true } },
      { path: '/dir', redirect: '/home/index' }
    ]);
    useUserStore.setState({ token: 'token' });
    useTabsStore.setState({
      tabsList: ['/removed', '/full', '/dir', '/HOME/INDEX', '/home/index', '/home/index/?id=1'].map(path => ({
        path,
        title: '旧标题',
        icon: '',
        closable: false
      }))
    });
    await initPermissions('token');
    expect(useTabsStore.getState().tabsList).toMatchObject([
      { path: '/home/index', title: '首页', closable: false },
      { path: '/home/index?id=1', title: '首页', closable: true }
    ]);
  });

  it('resets auth state and rejects when menu list is empty', async () => {
    mockGetCurrentUser.mockResolvedValueOnce({ name: 'empty-user', buttons: ['any'] });
    mockGetAuthMenuList.mockResolvedValueOnce([]);

    useUserStore.setState({ token: 'token-empty', refreshToken: 'refresh-empty' });
    useTabsStore.setState({ tabsList: [{ title: '旧标签', path: '/other', icon: '', closable: true }] });
    await expect(initPermissions('token-empty')).rejects.toThrow('No permission');

    expect(mockNotifyWarning).toHaveBeenCalledOnce();
    expect(useTabsStore.getState().tabsList).toEqual([]);
    expect(useUserStore.getState().token).toBe('');
    expect(useUserStore.getState().userInfo.name).toBe('');
    expect(useAuthStore.getState().authButtons).toEqual([]);
    expect(useAuthStore.getState().authMenuList).toEqual([]);
  });

  it('does not reuse permission requests across logins with the same token', async () => {
    const stale = deferred<{ name: string; buttons: string[] }>();
    mockGetCurrentUser.mockReturnValueOnce(stale.promise).mockResolvedValueOnce({ name: 'current', buttons: [] });
    mockGetAuthMenuList.mockResolvedValue([{ path: '/home/index' }]);
    useUserStore.setState({ token: 'reused' });
    const previous = initPermissions('reused');
    clearAuthSession();
    useUserStore.setState({ token: 'reused' });
    const current = initPermissions('reused');
    stale.resolve({ name: 'previous', buttons: ['stale'] });
    await expect(Promise.all([previous, current])).resolves.toEqual([false, true]);
    expect(useUserStore.getState().userInfo.name).toBe('current');
    expect(useAuthStore.getState().authButtons).toEqual([]);
  });

  it('does not write the old user or permissions over a remote login before its storage event', async () => {
    const oldUser = deferred<{ name: string; buttons: string[] }>();
    mockGetCurrentUser.mockReturnValueOnce(oldUser.promise);
    mockGetAuthMenuList.mockResolvedValue([{ path: '/previous', element: '/home/index' }]);
    useUserStore.getState().setTokens('shared-token', 'refresh');
    const previous = initPermissions('shared-token');
    const key = getStorageKey('user');
    const next = JSON.stringify({
      version: 1,
      state: { sessionId: 'new-login', token: 'shared-token', refreshToken: 'refresh', userInfo: { name: 'Bob' } }
    });
    localStorage.setItem(key, next);
    oldUser.resolve({ name: 'Alice', buttons: ['previous'] });
    await expect(previous).resolves.toBe(false);
    expect(useAuthStore.getState()).toMatchObject({ authButtons: [], authMenuList: [] });
    expect(useUserStore.getState().userInfo.name).toBe('Bob');
    expect(localStorage.getItem(key)).toBe(next);
  });

  it('discards stale permission responses when account switches mid-flight', async () => {
    const userReqA = deferred<{ name: string; buttons: string[] }>();
    const menuReqA = deferred<Array<{ path: string; meta: { key: string; title: string } }>>();

    mockGetCurrentUser.mockReturnValueOnce(userReqA.promise);
    mockGetAuthMenuList.mockReturnValueOnce(menuReqA.promise);

    useUserStore.setState({ token: 'token-A', refreshToken: 'refresh-A', userInfo: { name: '' } });
    const pendingA = initPermissions('token-A');

    useUserStore.setState({ token: 'token-B', refreshToken: 'refresh-B', userInfo: { name: 'user-B' } });
    useAuthStore.getState().setAuthButtons(['b:only']);

    userReqA.resolve({ name: 'user-A', buttons: ['a:stale'] });
    menuReqA.resolve([{ path: '/home/index', meta: { key: 'home', title: '首页' } }]);
    await pendingA;

    expect(useUserStore.getState().token).toBe('token-B');
    expect(useUserStore.getState().userInfo.name).toBe('user-B');
    expect(useAuthStore.getState().authButtons).toEqual(['b:only']);
  });

  it('does not clear new session token when a stale permission request rejects', async () => {
    const userReqA = deferred<{ name: string; buttons: string[] }>();
    const menuReqA = deferred<Array<{ path: string; meta: { key: string; title: string } }>>();

    mockGetCurrentUser.mockReturnValueOnce(userReqA.promise);
    mockGetAuthMenuList.mockReturnValueOnce(menuReqA.promise);

    useUserStore.setState({ token: 'token-A', refreshToken: 'refresh-A' });
    const pendingA = initPermissions('token-A');

    useUserStore.setState({ token: 'token-B', refreshToken: 'refresh-B', userInfo: { name: 'user-B' } });

    userReqA.reject(new Error('canceled'));
    await expect(pendingA).rejects.toThrow('canceled');

    expect(useUserStore.getState().token).toBe('token-B');
    expect(useUserStore.getState().refreshToken).toBe('refresh-B');
    expect(useUserStore.getState().userInfo.name).toBe('user-B');
  });

  it('keeps a remote renewal if the old permission request fails before the storage event', async () => {
    const user = deferred<{ name: string; buttons: string[] }>();
    mockGetCurrentUser.mockReturnValueOnce(user.promise);
    mockGetAuthMenuList.mockResolvedValue([]);
    useUserStore.getState().setTokens('old', 'refresh');
    const pending = initPermissions('old');
    const key = getStorageKey('user');
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.state.token = 'renewed';
    localStorage.setItem(key, JSON.stringify(saved));
    user.reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(useUserStore.getState().token).toBe('renewed');
    expect(localStorage.getItem(key)).toBe(JSON.stringify(saved));
  });
});
