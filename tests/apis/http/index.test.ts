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

function makeOk(config: InternalAxiosRequestConfig, data: unknown) {
  return {
    config,
    data: { code: ResultEnum.SUCCESS, data, msg: 'ok' },
    headers: {},
    status: 200,
    statusText: 'OK'
  };
}

describe('RequestHttp 401 & cancellation lifecycle', () => {
  const originalAdapter = http.service.defaults.adapter;
  const originalRefreshAdapter = http.refreshService.defaults.adapter;
  let navigateSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    navigateSpy = vi.fn();
    window.$navigate = navigateSpy as unknown as typeof window.$navigate;
    mockMessageError.mockReset();

    useUserStore.setState({ token: 'old-token', refreshToken: 'valid-refresh' });
    useAuthStore.setState({
      authMenuList: [{ path: '/home/index' }],
      flatMenuList: [{ path: '/home/index' }],
      showMenuList: [{ path: '/home/index' }],
      authButtons: ['sys:user:create']
    });
    useTabsStore.setState({
      tabsList: [{ icon: 'ri:home-line', title: '首页', path: '/home/index', closable: false }]
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState(null, '', '/');
    delete window.$navigate;
    http.service.defaults.adapter = originalAdapter;
    http.refreshService.defaults.adapter = originalRefreshAdapter;
    http.cancelAllRequests();
  });

  it.each(['hash', 'history'])('restores the %s address only for expired sessions', async mode => {
    vi.stubEnv('VITE_ROUTER_MODE', mode);
    const from = '/system/accountManage?id=42#profile';
    window.history.replaceState(null, '', mode === 'hash' ? '/#' + from : from);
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

  it.each([
    { code: 200, data: { accessToken: '  ' } },
    { code: 401, data: { accessToken: 'invalid' } }
  ])('rejects invalid refresh responses without replaying the request: %j', async data => {
    const send = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw make401(config);
    });
    http.service.defaults.adapter = send;
    http.refreshService.defaults.adapter = async config => ({ ...makeOk(config, null), data });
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

  it('rejects business error codes with an Error instance preserving code', async () => {
    http.service.defaults.adapter = async config => ({
      config,
      data: { code: 40001, data: null, msg: '参数不合法' },
      headers: {},
      status: 200,
      statusText: 'OK'
    });

    await expect(http.get('/bad-biz')).rejects.toMatchObject({
      name: 'ApiError',
      message: '参数不合法',
      code: 40001
    });
    expect(mockMessageError).toHaveBeenCalledWith('参数不合法');
  });

  it('rejects JSON error Blobs on download while allowing ordinary JSON file downloads', async () => {
    http.service.defaults.adapter = async config => {
      if (config.url === '/export-fail') {
        return {
          config,
          data: new Blob([JSON.stringify({ code: 500, msg: '导出数量超限' })], { type: 'application/json' }),
          headers: {},
          status: 200,
          statusText: 'OK'
        };
      }
      return {
        config,
        data: new Blob([JSON.stringify([{ id: 1 }])], { type: 'application/json' }),
        headers: {},
        status: 200,
        statusText: 'OK'
      };
    };

    await expect(http.download('/export-fail')).rejects.toThrow('导出数量超限');
    expect(mockMessageError).toHaveBeenCalledWith('导出数量超限');

    const okBlob = await http.download('/export-json-file');
    expect(okBlob).toBeInstanceOf(Blob);
    expect(okBlob.type).toBe('application/json');
  });

  it('uses backend msg for 4xx errors but hides raw backend msg on 5xx errors', async () => {
    http.service.defaults.adapter = async config => {
      if (config.url === '/client-err') {
        throw new AxiosError('Bad Request', 'ERR_BAD_REQUEST', config, undefined, {
          config,
          data: { msg: '手机号已存在' },
          headers: {},
          status: 400,
          statusText: 'Bad Request'
        });
      }
      throw new AxiosError('Internal Server Error', 'ERR_BAD_RESPONSE', config, undefined, {
        config,
        data: { msg: 'java.sql.SQLException: internal stack' },
        headers: {},
        status: 500,
        statusText: 'Internal Server Error'
      });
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
