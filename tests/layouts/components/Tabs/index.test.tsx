import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import KeepAliveOutlet from '@/components/KeepAlive';
import LayoutTabs from '@/layouts/components/Tabs';
import type { RouteObjectType } from '@/routers/interface';
import { useAuthStore, useGlobalStore, useTabsStore } from '@/stores';

const FLAT_MENU: RouteObjectType[] = [
  {
    path: '/home/index',
    element: '/home/index',
    meta: { title: '首页', icon: 'ri:home-smile-2-line', isAffix: true, isHide: false, isFull: false }
  },
  {
    path: '/system/accountManage',
    element: '/home/index',
    meta: { title: '账号管理', icon: 'ri:apps-2-line', isAffix: false, isHide: false, isFull: false }
  },
  { path: '/system/roleManage', element: '/home/index', meta: { title: '角色管理' } }
];

describe('LayoutTabs', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    useGlobalStore.setState({ tabs: true, tabsIcon: false, maximize: false });
    useAuthStore.getState().setAuthMenuList(FLAT_MENU);
    useTabsStore.setState({ tabsList: [] });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('adds both affixed tabs and the current deep-link route on cold mount', async () => {
    const router = createMemoryRouter([{ path: '*', element: <LayoutTabs /> }], {
      initialEntries: ['/system/accountManage?id=42']
    });
    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(useTabsStore.getState().tabsList.map(item => item.path)).toEqual(['/home/index', '/system/accountManage?id=42']);
    });

    expect(screen.getByText('首页')).toBeInTheDocument();
    expect(screen.getByText('账号管理')).toBeInTheDocument();
    router.dispose();
  });

  it('keeps the selected tab, location and cached form in sync when closing from another tab', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    const router = createMemoryRouter(
      [
        {
          hydrateFallbackElement: <div />,
          element: (
            <>
              <LayoutTabs />
              <KeepAliveOutlet />
            </>
          ),
          children: [
            {
              path: '/system/accountManage',
              loader: () => ({ title: '账号管理', isKeepAlive: true }),
              element: <input aria-label='account' />
            },
            {
              path: '/system/roleManage',
              loader: () => ({ title: '角色管理', isKeepAlive: true }),
              element: <input aria-label='role' />
            }
          ]
        }
      ],
      { initialEntries: ['/system/accountManage?id=42'] }
    );
    render(<RouterProvider router={router} />);
    fireEvent.change(await screen.findByLabelText('account'), { target: { value: 'draft' } });
    await act(() => router.navigate('/system/roleManage'));
    expect(await screen.findByLabelText('role')).toBeVisible();
    fireEvent.contextMenu(screen.getByText('账号管理'));
    fireEvent.click(await screen.findByText('关闭右侧'));
    await waitFor(() => expect(screen.queryByLabelText('role')).not.toBeInTheDocument());
    expect(screen.getByDisplayValue('draft')).toBeVisible();
    expect(router.state.location).toMatchObject({ pathname: '/system/accountManage', search: '?id=42' });
    expect(screen.getByText('账号管理').closest('li')).toHaveClass('is-active');
    expect(useTabsStore.getState().tabsList.map(tab => tab.path)).toEqual(['/home/index', '/system/accountManage?id=42']);
    router.dispose();
  });

  it('only pins the base path when a fixed page is opened with a query', async () => {
    const router = createMemoryRouter([{ path: '*', element: <LayoutTabs /> }], { initialEntries: ['/home/index?from=report'] });
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(useTabsStore.getState().tabsList).toHaveLength(2));
    expect(useTabsStore.getState().tabsList).toMatchObject([
      { path: '/home/index', closable: false },
      { path: '/home/index?from=report', closable: true }
    ]);
    await act(() => router.navigate('/HOME/INDEX/'));
    await waitFor(() => expect(useTabsStore.getState().tabsList.at(-1)).toMatchObject({ path: '/HOME/INDEX/', closable: true }));
    router.dispose();
  });

  it('repairs previously pinned search variants without losing persisted tabs', async () => {
    const tabsList = ['/home/index', '/home/index?from=report'].map(path => ({ path, title: '首页', icon: '', closable: false }));
    localStorage.setItem(useTabsStore.persist.getOptions().name!, JSON.stringify({ version: 2, state: { tabsList } }));
    await useTabsStore.persist.rehydrate();
    expect(useTabsStore.getState().tabsList).toEqual([tabsList[0], { ...tabsList[1], closable: true }]);
  });

  it('uses the same title fallback as navigation, skipping directories and missing components', async () => {
    useAuthStore
      .getState()
      .setAuthMenuList([
        ...FLAT_MENU,
        { path: '/no-meta', element: '/home/index' },
        { path: '/redirect-only', redirect: '/home/index', meta: { title: '目录' } },
        { path: '/missing', element: '/removed/index', meta: { title: '已下线', isAffix: true } }
      ]);
    const router = createMemoryRouter([{ path: '*', element: <LayoutTabs /> }], { initialEntries: ['/no-meta'] });
    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(useTabsStore.getState().tabsList).toMatchObject([{ path: '/home/index' }, { path: '/no-meta', title: '/no-meta' }]);
    });

    await act(() => router.navigate('/redirect-only'));
    expect(useTabsStore.getState().tabsList).toHaveLength(2);
    await act(() => router.navigate('/missing'));

    await waitFor(() => {
      expect(useTabsStore.getState().tabsList.map(item => item.path)).toEqual(['/home/index', '/no-meta']);
    });

    router.dispose();
  });
});
