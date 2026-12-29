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

import { clearAuthSession } from '@/apis/http';
import { createQueryClient } from '@/apis/query';
import RouterProvider from '@/routers';
import { useAuthStore, useTabsStore, useUserStore } from '@/stores';

function renderRouter() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AppProvider>
        <RouterProvider />
      </AppProvider>
    </QueryClientProvider>
  );
}

describe('RouterProvider router lifecycle', () => {
  beforeEach(() => {
    disposeSpies.length = 0;
    window.history.replaceState(null, '', '#/home/index');
    useUserStore.setState({ token: '', refreshToken: '' });
    useAuthStore.setState({ authMenuList: [], flatMenuList: [], showMenuList: [], authButtons: [] });
    useTabsStore.setState({ tabsList: [] });
  });

  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute('style');
    document.documentElement.classList.remove('dark');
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
