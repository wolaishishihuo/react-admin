import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { App as AppProvider } from 'antd';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { disposeSpies } = vi.hoisted(() => ({
  disposeSpies: [] as ReturnType<typeof vi.fn>[]
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  const wrapRouter = <T extends { dispose: () => void }>(router: T): T => {
    const originalDispose = router.dispose.bind(router);
    const spy = vi.fn(() => originalDispose());
    router.dispose = spy;
    disposeSpies.push(spy);
    return router;
  };
  return {
    ...actual,
    createBrowserRouter: (...args: Parameters<typeof actual.createBrowserRouter>) =>
      wrapRouter(actual.createBrowserRouter(...args)),
    createHashRouter: (...args: Parameters<typeof actual.createHashRouter>) => wrapRouter(actual.createHashRouter(...args))
  };
});

vi.mock('@/layouts', async () => ({ default: (await import('react-router-dom')).Outlet }));
vi.mock('@/views/home/index', () => ({ default: () => <div>home-page</div> }));

vi.mock('@/routers/helper/initPermissions', () => ({
  initPermissions: vi.fn(async () => {})
}));

vi.mock('@/views/login/index', () => ({ default: () => <div>login-page</div> }));

import http, { clearAuthSession } from '@/apis/http';
import { createQueryClient } from '@/apis/query';
import { getStorageKey } from '@/config/storage';
import RouterProvider from '@/routers';
import { initPermissions } from '@/routers/helper/initPermissions';
import { useAuthStore, useTabsStore, useUserStore } from '@/stores';

function renderRouter(client = createQueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <AppProvider>
        <RouterProvider />
      </AppProvider>
    </QueryClientProvider>
  );
}

describe('RouterProvider router lifecycle', () => {
  beforeEach(() => {
    disposeSpies.length = 0;
    vi.stubEnv('VITE_ROUTER_MODE', 'hash');
    window.history.replaceState(null, '', '/#/home/index');
    useUserStore.setState({ token: '', refreshToken: '', sessionId: '' });
    useAuthStore.setState({ authMenuList: [], flatMenuList: [], showMenuList: [], authButtons: [] });
    useTabsStore.setState({ tabsList: [] });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    document.documentElement.removeAttribute('style');
    document.documentElement.classList.remove('dark');
  });

  it.each([
    ['history', '/', ''],
    ['history', '/admin/', '/admin'],
    ['history', '/tools/app/', '/tools/app'],
    ['hash', '/admin/', '/admin/#']
  ])('keeps %s navigation under %s through login and expiry', async (mode, base, prefix) => {
    vi.stubEnv('VITE_ROUTER_MODE', mode);
    vi.stubEnv('BASE_URL', base);
    const from = '/reports/Ab%2BC?q=a%2Fb#detail';
    window.history.replaceState(null, '', prefix + from);
    renderRouter();

    expect(await screen.findByText('login-page')).toBeInTheDocument();
    expect(window.location.href).toBe(window.location.origin + prefix + '/login');
    expect(window.history.state.usr.from).toBe(from);

    act(() => {
      useUserStore.getState().setTokens('valid', 'refresh');
      useAuthStore.getState().setAuthMenuList([{ path: '/reports/:id', element: '/home/index' }]);
    });
    expect(await screen.findByText('home-page')).toBeInTheDocument();
    expect(window.location.href).toBe(window.location.origin + prefix + from);

    act(() => {
      clearAuthSession('expired');
    });
    expect(await screen.findByText('login-page')).toBeInTheDocument();
    expect(window.location.href).toBe(window.location.origin + prefix + '/login');
    expect(window.history.state.usr.from).toBe(from);
  });

  it.each(['/LOGIN/', '/home/index'])(
    'uses the accessible landing page from %s even if the home redirect is broken',
    async path => {
      window.history.replaceState(null, '', '#' + path);
      useUserStore.setState({ token: 'valid-token' });
      useAuthStore.getState().setAuthMenuList([
        { path: '/home/index', redirect: '/removed' },
        { path: '/allowed', element: '/home/index' }
      ]);
      renderRouter();
      expect(await screen.findByText('home-page')).toBeInTheDocument();
      expect(window.location.hash).toBe('#/allowed');
    }
  );

  it.each(['logout', 'expired'] as const)('retains a deep link only on expiry when swapping routers after %s', async reason => {
    const from = '/home/index?report=1#detail';
    window.history.replaceState(null, '', '#' + from);
    useUserStore.setState({ token: 'valid-token' });
    useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index' }]);
    renderRouter();
    expect(await screen.findByText('home-page')).toBeInTheDocument();
    act(() => {
      clearAuthSession(reason);
    });
    expect(await screen.findByText('login-page')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/login');
    expect(window.history.state?.usr?.from).toBe(reason === 'expired' ? from : undefined);
  });

  it.each(['legacy', 'current'])('keeps a %s workspace on remote renewal and ignores delayed storage events', async version => {
    const key = getStorageKey('user');
    if (version === 'legacy') {
      localStorage.setItem(key, JSON.stringify({ version: 1, state: { token: 'first', refreshToken: 'refresh' } }));
      await useUserStore.persist.rehydrate();
    } else {
      useUserStore.getState().setTokens('first', 'refresh');
    }
    const saved = JSON.parse(localStorage.getItem(key)!);
    expect(saved.state.sessionId).toBeTruthy();
    await useUserStore.persist.rehydrate();
    expect(useUserStore.getState().sessionId).toBe(saved.state.sessionId);
    const client = createQueryClient();
    client.setQueryData(['private'], 'current');
    useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index' }]);
    renderRouter(client);
    const page = await screen.findByText('home-page');
    const signal = http.sessionSignal;
    saved.state.token = 'renewed';
    saved.state.refreshToken = 'renewed-refresh';
    localStorage.setItem(key, JSON.stringify(saved));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'other-project:user' })));
    expect(useUserStore.getState().token).toBe('first');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key, newValue: null })));
    expect(useUserStore.getState()).toMatchObject({ token: 'renewed', refreshToken: 'renewed-refresh' });
    expect(signal.aborted).toBe(false);
    expect(screen.getByText('home-page')).toBe(page);
    expect(client.getQueryData(['private'])).toBe('current');
    expect(initPermissions).not.toHaveBeenCalled();
  });

  it('drops the old workspace on remote login even if the token is reused', async () => {
    const client = createQueryClient();
    client.setQueryData(['private'], 'previous');
    useUserStore.getState().setTokens('same-token', 'refresh');
    useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index' }]);
    useAuthStore.getState().setAuthButtons(['previous']);
    renderRouter(client);
    expect(await screen.findByText('home-page')).toBeInTheDocument();
    const previous = http.sessionSignal;
    const key = getStorageKey('user');
    const next = JSON.stringify({ version: 1, state: { token: 'same-token', refreshToken: 'refresh', sessionId: 'other' } });
    localStorage.setItem(key, next);
    act(() => window.dispatchEvent(new StorageEvent('storage', { key, newValue: next })));
    expect(previous.aborted).toBe(true);
    expect(screen.queryByText('home-page')).toBeNull();
    expect(useAuthStore.getState().authButtons).toEqual([]);
    expect(client.getQueryData(['private'])).toBeUndefined();
    expect(initPermissions).toHaveBeenCalledWith('same-token');
    expect(localStorage.getItem(key)).toBe(next);
  });

  it.each(['storage', 'pageshow'])('handles a remote logout on %s without writing the session back', async event => {
    useUserStore.getState().setTokens('valid', 'refresh');
    useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index' }]);
    renderRouter();
    expect(await screen.findByText('home-page')).toBeInTheDocument();
    useTabsStore.getState().setTabsList([{ path: '/home/index', title: '首页', icon: '', closable: false }]);
    const key = getStorageKey('user');
    localStorage.removeItem(key);
    act(() => window.dispatchEvent(event === 'storage' ? new StorageEvent(event, { key }) : new Event(event)));
    expect(await screen.findByText('login-page')).toBeInTheDocument();
    expect(useAuthStore.getState().flatMenuList).toEqual([]);
    expect(useTabsStore.getState().tabsList).toEqual([]);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('stops rendering a revoked route after refreshing permissions in the same session', async () => {
    window.history.replaceState(null, '', '#/old');
    useUserStore.setState({ token: 'valid-token' });
    useAuthStore.getState().setAuthMenuList([{ path: '/old', element: '/home/index' }]);
    renderRouter();
    expect(await screen.findByText('home-page')).toBeInTheDocument();
    act(() => useAuthStore.getState().setAuthMenuList([{ path: '/new', element: '/home/index' }]));
    expect(await screen.findByText('404')).toBeInTheDocument();
    expect(screen.queryByText('home-page')).not.toBeInTheDocument();
  });

  it('disposes the previous router whenever static and dynamic routers are swapped', async () => {
    renderRouter();

    await waitFor(() => {
      expect(disposeSpies).toHaveLength(1);
    });
    expect(disposeSpies[0]).not.toHaveBeenCalled();

    // Login completes -> swaps to dynamic router and disposes old static router
    act(() => {
      useUserStore.setState({ token: 'valid-token' });
      useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index', meta: { title: '首页' } }]);
    });

    await waitFor(() => {
      expect(disposeSpies).toHaveLength(2);
      expect(disposeSpies[0]).toHaveBeenCalledTimes(1);
    });
    expect(disposeSpies[1]).not.toHaveBeenCalled();
    expect(await screen.findByText('home-page')).toBeInTheDocument();

    // Logout -> swaps back to static router and disposes old dynamic router
    act(() => {
      useUserStore.setState({ token: '' });
      useAuthStore.setState({ authMenuList: [], flatMenuList: [], showMenuList: [], authButtons: [] });
    });

    await waitFor(() => {
      expect(disposeSpies).toHaveLength(3);
      expect(disposeSpies[1]).toHaveBeenCalledTimes(1);
    });
    expect(disposeSpies[2]).not.toHaveBeenCalled();
    expect(await screen.findByText('login-page')).toBeInTheDocument();
  });

  it('does not dispose the active router on StrictMode double-invoked effects', async () => {
    const queryClient = createQueryClient();

    const { unmount } = render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <AppProvider>
            <RouterProvider />
          </AppProvider>
        </QueryClientProvider>
      </StrictMode>
    );

    await waitFor(() => {
      expect(disposeSpies.length).toBeGreaterThanOrEqual(1);
    });
    expect(disposeSpies.at(-1)).not.toHaveBeenCalled();
    for (const dispose of disposeSpies.slice(0, -1)) expect(dispose).toHaveBeenCalledOnce();

    act(() => {
      useUserStore.setState({ token: 'valid-token' });
      useAuthStore.getState().setAuthMenuList([{ path: '/home/index', element: '/home/index', meta: { title: '首页' } }]);
    });

    expect(await screen.findByText('home-page')).toBeInTheDocument();
    expect(disposeSpies.at(-1)).not.toHaveBeenCalled();
    unmount();
    for (const dispose of disposeSpies) expect(dispose).toHaveBeenCalledOnce();
  });
});
