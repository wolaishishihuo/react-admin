import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import KeepAliveOutlet from '@/components/KeepAlive';
import LayoutTabs from '@/layouts/components/Tabs';
import { convertToDynamicRouterFormat } from '@/routers/helper/ConvertRouter';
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

function renderWorkspace(initialPath: string) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  const menus = useAuthStore.getState().flatMenuList;
  const [layout] = convertToDynamicRouterFormat(menus.map(menu => ({ ...menu, meta: { ...menu.meta, isKeepAlive: true } })));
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
        children: layout.children?.map(route => ({ ...route, element: <input aria-label={route.path} /> })) as RouteObject[]
      }
    ],
    { initialEntries: [initialPath] }
  );
  render(<RouterProvider router={router} />);
  return router;
}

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
    const router = renderWorkspace('/system/accountManage?id=42');
    fireEvent.change(await screen.findByLabelText('/system/accountManage'), { target: { value: 'draft' } });
    await act(() => router.navigate('/system/roleManage'));
    expect(await screen.findByLabelText('/system/roleManage')).toBeVisible();
    fireEvent.contextMenu(screen.getByText('账号管理'));
    fireEvent.click(await screen.findByText('关闭右侧'));
    await waitFor(() => expect(screen.queryByLabelText('/system/roleManage')).not.toBeInTheDocument());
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
    router.dispose();
  });

  it('shares the tab and cached draft across static path aliases but keeps query variants separate', async () => {
    const router = renderWorkspace('/SYSTEM/ROLEMANAGE/?id=AbC#section');
    fireEvent.change(await screen.findByLabelText('/system/roleManage'), { target: { value: 'unsaved' } });
    expect(screen.getByText('角色管理').closest('li')).toHaveClass('is-active');
    await act(() => router.navigate('/system/roleManage?id=AbC'));
    expect(screen.getByDisplayValue('unsaved')).toBeVisible();
    await act(() => router.navigate('/system/roleManage/?id=abc'));
    expect(screen.getByDisplayValue('unsaved')).not.toBeVisible();
    await act(() => router.navigate('/HOME/INDEX/'));
    expect(screen.getByText('首页').closest('li')).toHaveClass('is-active');
    expect(useTabsStore.getState().tabsList).toMatchObject([
      { path: '/home/index', closable: false },
      { path: '/system/roleManage?id=AbC', closable: true },
      { path: '/system/roleManage?id=abc', closable: true }
    ]);
    router.dispose();
  });

  it('keeps distinct pages when the configured path would match a different case-sensitive route', async () => {
    useAuthStore.getState().setAuthMenuList([
      { path: '/docs/:id?', caseSensitive: true, element: '/home/index', meta: { title: '详情' } },
      { path: '/docs', element: '/home/index', meta: { title: '列表' } }
    ]);
    const router = renderWorkspace('/DOCS');
    fireEvent.change(await screen.findByLabelText('/docs'), { target: { value: 'draft' } });
    await act(() => router.navigate('/docs'));
    expect(screen.getByLabelText('/docs/:id?')).toBeVisible();
    expect(screen.getByText('详情').closest('li')).toHaveClass('is-active');
    fireEvent.click(screen.getByText('列表'));
    await waitFor(() => expect(screen.getByDisplayValue('draft')).toBeVisible());
    expect(router.state.location.pathname).toBe('/DOCS');
    router.dispose();
  });

  it('keeps the landing tab when closing all from a redirect with a path alias and fragment', async () => {
    useAuthStore
      .getState()
      .setAuthMenuList([{ path: '/group', redirect: '/SYSTEM/ROLEMANAGE/?id=AbC#detail' }, ...FLAT_MENU.slice(1)]);
    const router = renderWorkspace('/system/accountManage');
    await screen.findByLabelText('/system/accountManage');
    await act(() => router.navigate('/system/roleManage?id=AbC'));
    fireEvent.contextMenu(screen.getByText('角色管理'));
    fireEvent.click(await screen.findByText('关闭所有'));
    await waitFor(() => expect(router.state.location.hash).toBe('#detail'));
    expect(useTabsStore.getState().tabsList.map(tab => tab.path)).toEqual(['/system/roleManage?id=AbC']);
    expect(screen.getByText('角色管理').closest('li')).toHaveClass('is-active');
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
