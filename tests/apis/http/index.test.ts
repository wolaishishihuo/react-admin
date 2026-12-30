import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deferred } from '../../helpers/deferred';

const { mockMessageError } = vi.hoisted(() => ({
  mockMessageError: vi.fn()
}));

vi.mock('@/hooks/useMessage', () => ({
  message: {
    error: mockMessageError
  }
}));

import http, { clearAuthSession } from '@/apis/http';
import { LOGIN_URL } from '@/config';
import { getStorageKey } from '@/config/storage';
import { ResultEnum } from '@/constants';
import { useAuthStore, useGlobalStore, useTabsStore, useUserStore } from '@/stores';

function make401(config: InternalAxiosRequestConfig) {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
    config,
    data: { code: ResultEnum.OVERDUE, msg: 'Unauthorized' },
    headers: {},
    status: 401,
    statusText: 'Unauthorized'
  });
}

function makeResponse(config: InternalAxiosRequestConfig, data: unknown) {
  return {
    config,
    data,
    headers: {},
    status: 200,
    statusText: 'OK'
  };
}

function makeOk(config: InternalAxiosRequestConfig, data: unknown) {
  return makeResponse(config, { code: ResultEnum.SUCCESS, data, msg: 'ok' });
}

function mockJsonResponse(data: unknown) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json;charset=UTF-8' });
  http.service.defaults.adapter = async config => makeResponse(config, config.responseType === 'blob' ? blob : data);
  return blob;
}

describe('RequestHttp 401 & cancellation lifecycle', () => {
  const originalAdapter = http.service.defaults.adapter;
  const originalRefreshAdapter = http.refreshService.defaults.adapter;
  let navigateSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    navigateSpy = vi.fn();
    window.$navigate = navigateSpy as unknown as typeof window.$navigate;
    mockMessageError.mockReset();

    useUserStore.setState({ token: 'old-token', refreshToken: 'valid-refresh', sessionId: 'previous' });
    useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index', meta: { title: '首页' } }]);
    useAuthStore.getState().setAuthButtons(['sys:user:create']);
    useTabsStore.setState({
      tabsList: [{ icon: 'ri:home-line', title: '首页', path: '/home/index', closable: false }]
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
    delete window.$navigate;
    http.service.defaults.adapter = originalAdapter;
    http.refreshService.defaults.adapter = originalRefreshAdapter;
    http.cancelAllRequests();
  });

  it.each([
    ['hash', '/', '/#'],
    ['history', '/', ''],
    ['history', '/system/', '/system'],
    ['history', '/sys/', ''],
    ['history', 'https://cdn.example.org/assets/', '']
  ])('restores the %s address with base %s only for expired sessions', async (mode, base, prefix) => {
    vi.stubEnv('VITE_ROUTER_MODE', mode);
    vi.stubEnv('BASE_URL', base);
    const from = '/system/accountManage?id=42#profile';
    window.history.replaceState(null, '', prefix + from);
    useUserStore.setState({ refreshToken: '' });
    useGlobalStore.setState({ maximize: true });
    http.service.defaults.adapter = async config => {
      throw make401(config);
    };
    await expect(http.get('/protected')).rejects.toThrow();
    expect(navigateSpy).toHaveBeenCalledWith(LOGIN_URL, { replace: true, state: { from } });
    expect(useGlobalStore.getState().maximize).toBe(false);
    useUserStore.setState({ token: 'next-token' });
    clearAuthSession();
    expect(navigateSpy).toHaveBeenLastCalledWith(LOGIN_URL, { replace: true });
  });

  it('refreshes token once for concurrent 401 requests and replays them with the new token', async () => {
    const seenAuthHeaders: Record<string, string[]> = { '/a': [], '/b': [] };
    let refreshCount = 0;

    http.service.defaults.adapter = async config => {
      const auth = String(config.headers.get('Authorization') ?? '');
      seenAuthHeaders[config.url!].push(auth);
      if (auth === 'Bearer old-token') {
        throw make401(config);
      }
      return makeOk(config, { url: config.url, auth });
    };

    http.refreshService.defaults.adapter = async config => {
      refreshCount += 1;
      await Promise.resolve();
      return makeOk(config, { accessToken: 'new-token', refreshToken: 'new-refresh' });
    };

    const [resA, resB] = await Promise.all([http.get('/a'), http.get('/b')]);

    expect(refreshCount).toBe(1);
    expect(resA.data).toEqual({ url: '/a', auth: 'Bearer new-token' });
    expect(resB.data).toEqual({ url: '/b', auth: 'Bearer new-token' });
    expect(seenAuthHeaders['/a']).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(seenAuthHeaders['/b']).toEqual(['Bearer old-token', 'Bearer new-token']);
  });

  it('replays a late 401 using the completed refresh without starting a second one', async () => {
    const slow = deferred<void>();
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) => makeOk(config, { access_token: 'new-token' }));
    http.refreshService.defaults.adapter = refresh;
    http.service.defaults.adapter = async config => {
      const auth = config.headers.get('Authorization');
      if (auth === 'Bearer old-token') {
        if (config.url === '/slow') await slow.promise;
        throw make401(config);
      }
      return makeOk(config, auth);
    };

    const pending = http.get('/slow');
    await http.get('/fast');
    slow.resolve();
    await expect(pending).resolves.toMatchObject({ data: 'Bearer new-token' });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('binds requests to the account that initiated them even when logout happens in the same tick', async () => {
    const sent: unknown[] = [];
    http.service.defaults.adapter = async config => {
      sent.push(config.headers.get('Authorization'));
      return makeOk(config, 'ok');
    };
    const pending = http.post('/previous/write', {});
    clearAuthSession();
    useUserStore.setState({ token: 'new-login', refreshToken: 'new-refresh' });
    await expect(pending).rejects.toSatisfy(axios.isCancel);
    expect(sent).not.toContain('Bearer new-login');
  });

  it('never replays a late response under a different login', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      useUserStore.setState({ token: 'another-login', refreshToken: 'another-refresh' });
      throw make401(config);
    });
    http.service.defaults.adapter = adapter;
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) => makeOk(config, { accessToken: 'unexpected' }));
    http.refreshService.defaults.adapter = refresh;

    await expect(http.get('/previous')).rejects.toSatisfy(axios.isCancel);
    expect(refresh).not.toHaveBeenCalled();
    expect(adapter).toHaveBeenCalledOnce();
    expect(useUserStore.getState().token).toBe('another-login');
  });

  it('keeps the next session independent of a pending refresh after logout', async () => {
    const started = deferred<void>();
    const finish = deferred<void>();
    http.service.defaults.adapter = async config => {
      if (config.headers.get('Authorization') !== 'Bearer refreshed-b') throw make401(config);
      return makeOk(config, 'ok');
    };
    http.refreshService.defaults.adapter = async config => {
      if (JSON.parse(config.data).refreshToken === 'valid-refresh') {
        started.resolve();
        await finish.promise;
        return makeOk(config, { accessToken: 'refreshed-a' });
      }
      return makeOk(config, { accessToken: 'refreshed-b' });
    };
    const previous = http.get('/previous');
    await started.promise;
    clearAuthSession();
    useUserStore.setState({ token: 'new-login', refreshToken: 'new-refresh' });
    await expect(http.get('/next')).resolves.toMatchObject({ data: 'ok' });
    finish.resolve();
    await expect(previous).rejects.toSatisfy(axios.isCancel);
    expect(useUserStore.getState().token).toBe('refreshed-b');
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it('does not replay a canceled caller or cancel the shared refresh for other requests', async () => {
    const controller = new AbortController();
    const started = deferred<void>();
    const finish = deferred<void>();
    const replayed: string[] = [];
    http.service.defaults.adapter = async config => {
      if (config.headers.get('Authorization') === 'Bearer old-token') throw make401(config);
      replayed.push(config.url!);
      return makeOk(config, 'ok');
    };
    http.refreshService.defaults.adapter = async config => {
      started.resolve();
      await finish.promise;
      return makeOk(config, { accessToken: 'current' });
    };
    const first = http.get('/canceled', undefined, { signal: controller.signal });
    const second = http.get('/active');
    await started.promise;
    controller.abort();
    finish.resolve();
    await expect(first).rejects.toSatisfy(axios.isCancel);
    await expect(second).resolves.toMatchObject({ data: 'ok' });
    expect(replayed).toEqual(['/active']);
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it.each([{ code: '200' }, { code: null }, {}])('accepts a valid refresh token response with %j', async envelope => {
    http.service.defaults.adapter = async config => {
      if (config.headers.get('Authorization') === 'Bearer old-token') throw make401(config);
      return makeOk(config, 'ok');
    };
    http.refreshService.defaults.adapter = async config =>
      makeResponse(config, { ...envelope, data: { accessToken: 'new-token' } });
    await expect(http.get('/expired')).resolves.toMatchObject({ data: 'ok' });
    expect(useUserStore.getState().token).toBe('new-token');
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it.each([
    { code: 200, data: { accessToken: '  ' } },
    { code: 0, data: { accessToken: 'invalid' } },
    { code: '0', data: { accessToken: 'invalid' } },
    { code: '2e2', data: { accessToken: 'invalid' } },
    { code: 401, data: { accessToken: 'invalid' } }
  ])('rejects invalid refresh responses without replaying the request: %j', async data => {
    const send = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw make401(config);
    });
    http.service.defaults.adapter = send;
    http.refreshService.defaults.adapter = async config => makeResponse(config, data);
    await expect(http.get('/expired')).rejects.toThrow('Refresh token failed');
    expect(send).toHaveBeenCalledOnce();
    expect(useUserStore.getState().token).toBe('');
    expect(navigateSpy).toHaveBeenCalledOnce();
  });

  it('logs out on a repeated 401 without entering a refresh loop', async () => {
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) => makeOk(config, { accessToken: 'new-token' }));
    http.refreshService.defaults.adapter = refresh;
    http.service.defaults.adapter = async config => {
      throw make401(config);
    };
    await expect(http.get('/denied')).rejects.toThrow('Unauthorized');
    expect(refresh).toHaveBeenCalledOnce();
    expect(navigateSpy).toHaveBeenCalledOnce();
    expect(useUserStore.getState().token).toBe('');
  });

  it('rejects queued 401 requests without re-sending empty-token requests when refresh fails', async () => {
    const adapterSpy = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw make401(config);
    });
    http.service.defaults.adapter = adapterSpy;

    http.refreshService.defaults.adapter = async config => {
      await Promise.resolve();
      throw make401(config);
    };

    const results = await Promise.allSettled([http.get('/home/stats'), http.get('/home/chart')]);

    expect(results.every(item => item.status === 'rejected')).toBe(true);
    // Only the initial two requests were sent; queued requests were NEVER re-sent with an empty token
    expect(adapterSpy).toHaveBeenCalledTimes(2);
    expect(useUserStore.getState().token).toBe('');
    expect(useUserStore.getState().refreshToken).toBe('');
    expect(useAuthStore.getState().authMenuList).toEqual([]);
    expect(useAuthStore.getState().authButtons).toEqual([]);
    expect(useTabsStore.getState().tabsList).toEqual([]);
    expect(navigateSpy).toHaveBeenCalledWith(LOGIN_URL, { replace: true });
    expect(mockMessageError).toHaveBeenCalledTimes(1);
    expect(mockMessageError).toHaveBeenCalledWith('登录失效！请您重新登录');
  });

  it('does not request token refresh when refreshToken is empty and notifies once across concurrent 401s', async () => {
    useUserStore.setState({ token: 'old-token', refreshToken: '' });

    const refreshSpy = vi.fn();
    http.refreshService.defaults.adapter = refreshSpy;
    http.service.defaults.adapter = async config => {
      throw make401(config);
    };

    const results = await Promise.allSettled([
      http.get('/home/stats', undefined, { silent: true }),
      http.get('/home/chart', undefined, { silent: true })
    ]);

    expect(results.every(item => item.status === 'rejected')).toBe(true);
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(useUserStore.getState().token).toBe('');
    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith(LOGIN_URL, { replace: true });
    expect(mockMessageError).toHaveBeenCalledTimes(1);
    expect(mockMessageError).toHaveBeenCalledWith('登录失效！请您重新登录');
  });

  it('skips auth refresh and error toast when skipAuthRefresh and silent are enabled', async () => {
    const refreshSpy = vi.fn();
    http.refreshService.defaults.adapter = refreshSpy;
    http.service.defaults.adapter = async config => {
      throw make401(config);
    };

    await expect(http.post('/logout', {}, { silent: true, skipAuthRefresh: true })).rejects.toThrow();

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(mockMessageError).not.toHaveBeenCalled();
    expect(useUserStore.getState().token).toBe('old-token');
  });

  it('aborts in-flight requests silently on cancelAllRequests and allows subsequent requests', async () => {
    http.service.defaults.adapter = config =>
      new Promise((resolve, reject) => {
        const signal = config.signal as AbortSignal | undefined;
        if (config.url === '/slow') {
          const onAbort = () => reject(new axios.CanceledError('aborted', undefined, config));
          if (signal?.aborted) {
            onAbort();
            return;
          }
          signal?.addEventListener('abort', onAbort, { once: true });
          return;
        }
        resolve(makeOk(config, { ok: true }));
      });

    const slowPromise = http.get('/slow');
    await Promise.resolve();
    http.cancelAllRequests();

    await expect(slowPromise).rejects.toSatisfy((err: unknown) => axios.isCancel(err));
    expect(mockMessageError).not.toHaveBeenCalled();

    const nextRes = await http.get('/after-cancel');
    expect(nextRes.data).toEqual({ ok: true });
  });

  it('propagates caller AbortSignal to axios request', async () => {
    const callerController = new AbortController();

    http.service.defaults.adapter = config =>
      new Promise((_, reject) => {
        const signal = config.signal as AbortSignal | undefined;
        const onAbort = () => reject(new axios.CanceledError('caller aborted', undefined, config));
        signal?.addEventListener('abort', onAbort, { once: true });
      });

    const reqPromise = http.get('/query-item', undefined, {
      headers: new AxiosHeaders(),
      signal: callerController.signal
    });
    await Promise.resolve();
    callerController.abort();

    await expect(reqPromise).rejects.toSatisfy((err: unknown) => axios.isCancel(err));
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it('makes clearAuthSession idempotent when already logged out', () => {
    expect(clearAuthSession()).toBe(true);
    expect(clearAuthSession()).toBe(false);

    expect(navigateSpy).toHaveBeenCalledTimes(1);
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it('can log out even when storage is full and only removals are allowed', () => {
    useGlobalStore.getState().setGlobalState('maximize', true);
    useGlobalStore.getState().setGlobalState('themeDrawerVisible', true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    expect(clearAuthSession()).toBe(true);
    expect(http.syncSession()).toBe(true);
    expect(useUserStore.getState().token).toBe('');
    expect(useGlobalStore.getState()).toMatchObject({ maximize: false, themeDrawerVisible: false });
    expect(useTabsStore.getState().tabsList).toEqual([]);
    expect(localStorage.getItem(getStorageKey('user'))).toBeNull();
    expect(navigateSpy).toHaveBeenCalledOnce();
  });

  it('does not repeatedly switch sessions when an old login cannot be upgraded', async () => {
    const key = getStorageKey('user');
    const saved = JSON.stringify({ version: 1, state: { token: 'legacy', refreshToken: 'refresh' } });
    localStorage.setItem(key, saved);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    await useUserStore.persist.rehydrate();
    expect(http.syncSession()).toBe(true);
    expect(useUserStore.getState().token).toBe('legacy');
    expect(localStorage.getItem(key)).toBe(saved);
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('does not send an old action or clear another login before the storage event arrives', async () => {
    const key = getStorageKey('user');
    const next = JSON.stringify({ version: 1, state: { token: 'new', refreshToken: 'new-refresh', sessionId: 'new' } });
    localStorage.setItem(key, next);
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => makeOk(config, 'unexpected'));
    http.service.defaults.adapter = adapter;
    const results = await Promise.allSettled([1, 2, 3].map(id => http.post('/previous/write', { id })));
    expect(results.every(result => result.status === 'rejected' && axios.isCancel(result.reason))).toBe(true);
    expect(adapter).not.toHaveBeenCalled();
    expect(localStorage.getItem(key)).toBe(next);
  });

  it('does not carry over old tabs or overwrite shared theme settings on remote login', () => {
    const key = getStorageKey('tabs');
    const globalKey = getStorageKey('global');
    const preferences = JSON.stringify({ version: 1, state: { layout: 'classic', isDark: true } });
    const newTabs = JSON.stringify({ version: 3, state: { tabsList: [] } });
    localStorage.setItem(globalKey, preferences);
    localStorage.setItem(key, newTabs);
    localStorage.setItem(getStorageKey('user'), JSON.stringify({ version: 1, state: { token: 'new', sessionId: 'other' } }));
    useTabsStore.getState().addTab({ title: '旧页面', path: '/home/index?id=1', closable: true, icon: '' });
    expect(http.syncSession()).toBe(false);
    expect(localStorage.getItem(globalKey)).toBe(preferences);
    expect(localStorage.getItem(key)).toBe(newTabs);
    expect(useTabsStore.getState().tabsList).toEqual([]);
  });

  it('ignores a logout that completes after another page signs in', () => {
    const key = getStorageKey('user');
    const next = JSON.stringify({ version: 1, state: { token: 'new', refreshToken: 'new-refresh', sessionId: 'new' } });
    localStorage.setItem(key, next);
    expect(clearAuthSession()).toBe(false);
    expect(localStorage.getItem(key)).toBe(next);
  });

  it('discards a client error read from a download after a remote login', async () => {
    const blob = new Blob([], { type: 'application/json' });
    vi.spyOn(blob, 'text').mockImplementation(async () => {
      localStorage.setItem(getStorageKey('user'), JSON.stringify({ version: 1, state: { sessionId: 'other', token: 'next' } }));
      return '{"msg":"上个会话的提示"}';
    });
    http.service.defaults.adapter = async config => {
      throw new AxiosError('Bad request', undefined, config, undefined, { ...makeResponse(config, blob), status: 400 });
    };
    await expect(http.download('/export')).rejects.toSatisfy(axios.isCancel);
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it.each(['success', 'failure'])('discards a late local refresh %s after another page renews this session', async result => {
    useUserStore.getState().setTokens('old-token', 'refresh');
    const key = getStorageKey('user');
    const stored = JSON.parse(localStorage.getItem(key)!);
    const next = JSON.stringify({ ...stored, state: { ...stored.state, token: 'remote', refreshToken: 'rotated' } });
    http.service.defaults.adapter = async config => {
      const auth = config.headers.get('Authorization');
      if (auth === 'Bearer old-token') throw make401(config);
      return makeOk(config, auth);
    };
    http.refreshService.defaults.adapter = async config => {
      localStorage.setItem(key, next);
      if (result === 'failure') throw make401(config);
      return makeOk(config, { accessToken: 'late' });
    };
    await expect(http.get('/protected')).resolves.toMatchObject({ data: 'Bearer remote' });
    expect(localStorage.getItem(key)).toBe(next);
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it('can still refresh once when Web Locks is present but access is denied', async () => {
    const request = vi.fn().mockRejectedValue(new DOMException('Storage access denied', 'SecurityError'));
    vi.stubGlobal('navigator', { locks: { request } });
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) => makeOk(config, { accessToken: 'renewed' }));
    http.refreshService.defaults.adapter = refresh;
    http.service.defaults.adapter = async config => {
      const auth = config.headers.get('Authorization');
      if (auth === 'Bearer old-token') throw make401(config);
      return makeOk(config, auth);
    };
    const responses = await Promise.all([http.get('/a'), http.get('/b')]);
    expect(responses.map(response => response.data)).toEqual(['Bearer renewed', 'Bearer renewed']);
    expect(request).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('does not retry a rejected refresh inside a granted lock', async () => {
    const request = (_name: string, _options: LockOptions, run: () => Promise<void>) => run();
    vi.stubGlobal('navigator', { locks: { request } });
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw make401(config);
    });
    http.refreshService.defaults.adapter = refresh;
    http.service.defaults.adapter = async config => {
      throw make401(config);
    };
    await expect(http.get('/protected')).rejects.toThrow('Unauthorized');
    expect(refresh).toHaveBeenCalledOnce();
    expect(navigateSpy).toHaveBeenCalledOnce();
  });

  it('uses the credentials renewed by the previous lock owner without submitting the same refresh token', async () => {
    const key = getStorageKey('user');
    const lock = vi.fn(async (_name: string, _options: LockOptions, run: () => Promise<void>) => {
      const saved = JSON.parse(localStorage.getItem(key)!);
      saved.state.token = 'from-other-tab';
      saved.state.refreshToken = 'rotated';
      localStorage.setItem(key, JSON.stringify(saved));
      await run();
    });
    vi.stubGlobal('navigator', { locks: { request: lock } });
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) => makeOk(config, { accessToken: 'unexpected' }));
    http.refreshService.defaults.adapter = refresh;
    http.service.defaults.adapter = async config => {
      const auth = config.headers.get('Authorization');
      if (auth === 'Bearer old-token') throw make401(config);
      return makeOk(config, auth);
    };
    await expect(http.get('/protected')).resolves.toMatchObject({ data: 'Bearer from-other-tab' });
    expect(lock).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    expect(useUserStore.getState().refreshToken).toBe('rotated');
  });

  it.each([{ code: 200 }, { code: '200' }, { code: ' 200 ' }, { code: null }, { id: 1 }])(
    'preserves successful JSON responses and downloads with %j',
    async data => {
      const blob = mockJsonResponse(data);
      await expect(http.get('/item')).resolves.toEqual(data);
      await expect(http.download('/export')).resolves.toBe(blob);
      expect(mockMessageError).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['application/json', '[{"id":1}]'],
    ['application/json', 'invalid JSON'],
    ['application/octet-stream', '{"code":500}']
  ])('returns the original %s file for %s', async (type, content) => {
    const blob = new Blob([content], { type });
    http.service.defaults.adapter = async config => makeResponse(config, blob);
    await expect(http.download('/export')).resolves.toBe(blob);
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it('keeps a readable error for silent requests even when the backend message is blank', async () => {
    mockJsonResponse({ code: 0, msg: '   ' });
    await expect(http.post('/logout', {}, { silent: true })).rejects.toThrow('请求失败');
    await expect(http.download('/export', {}, { silent: true })).rejects.toThrow('请求失败');
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it('discards a JSON download when the session ends while reading the file', async () => {
    const data = { code: 0, msg: '上个会话的提示' };
    const blob = mockJsonResponse(data);
    const reading = deferred<void>();
    const content = deferred<string>();
    vi.spyOn(blob, 'text').mockImplementation(() => {
      reading.resolve();
      return content.promise;
    });
    const pending = http.download('/export');
    await reading.promise;
    clearAuthSession();
    content.resolve(JSON.stringify(data));
    await expect(pending).rejects.toSatisfy(axios.isCancel);
    expect(mockMessageError).not.toHaveBeenCalled();
  });

  it.each([0, '0', '', '2e2', 401, 500, 40001])('rejects business code %j for JSON responses and downloads', async code => {
    const data = { code, data: null, msg: ' 参数不合法 ' };
    const error = { name: 'ApiError', message: '参数不合法', code, data };
    mockJsonResponse(data);
    const refresh = vi.fn();
    http.refreshService.defaults.adapter = refresh;
    await expect(http.get('/bad-biz')).rejects.toMatchObject(error);
    expect(mockMessageError).toHaveBeenCalledExactlyOnceWith(error.message);
    await expect(http.download('/export')).rejects.toMatchObject(error);
    expect(mockMessageError).toHaveBeenCalledTimes(2);
    expect(mockMessageError).toHaveBeenLastCalledWith(error.message);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(['json', 'blob'])('uses backend msg for 4xx errors and hides it on 5xx errors (%s)', async type => {
    http.service.defaults.adapter = async config => {
      const status = config.url === '/client-err' ? 400 : 500;
      const payload = { msg: status === 400 ? '手机号已存在' : 'java.sql.SQLException: internal stack' };
      const data = type === 'blob' ? new Blob([JSON.stringify(payload)], { type: 'application/json' }) : payload;
      throw new AxiosError('Failed', undefined, config, undefined, { ...makeResponse(config, data), status });
    };

    await expect(http.post('/client-err')).rejects.toThrow();
    expect(mockMessageError).toHaveBeenLastCalledWith('手机号已存在');

    await expect(http.post('/server-err')).rejects.toThrow();
    expect(mockMessageError).toHaveBeenLastCalledWith('服务异常！');
  });

  it('preserves axiosConfig.params when params argument is omitted and does not navigate to /500 on network error', async () => {
    let capturedParams: unknown;
    http.service.defaults.adapter = async config => {
      capturedParams = config.params;
      if (config.url === '/offline') {
        throw new AxiosError('Network Error', 'ERR_NETWORK', config);
      }
      return makeOk(config, { ok: true });
    };

    await http.get('/with-config-params', undefined, { params: { page: 2 } });
    expect(capturedParams).toEqual({ page: 2 });

    await expect(http.get('/offline')).rejects.toThrow();
    expect(mockMessageError).toHaveBeenCalledWith('网络错误！请您稍后重试');
    expect(navigateSpy).not.toHaveBeenCalledWith('/500');
  });
});
